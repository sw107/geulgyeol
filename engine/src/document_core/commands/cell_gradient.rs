//! Fill-only root table/cell authoring. Geometry, borders, diagonals, neighboring
//! cells and the general property setters keep their existing behavior.
use crate::document_core::DocumentCore;
use crate::error::HwpError;
use crate::model::style::{BorderFill, BorderLineType, Fill, FillType, GradientFill};
use crate::model::table::Table;

fn gradient_request(json: &str) -> Result<GradientFill, HwpError> {
    crate::document_core::queries::page_gradient::from_request(json)?
        .ok_or_else(|| HwpError::InvalidField("선형 그러데이션 배경이 필요합니다".into()))
}

impl DocumentCore {
    fn cell_gradient_source_valid(&self, id: u16) -> bool {
        id == 0 || usize::from(id) <= self.document.doc_info.border_fills.len()
    }

    pub(crate) fn cell_gradient_supported(&self, table: &Table) -> bool {
        table.zones.is_empty()
            && !table.cells.is_empty()
            && self.cell_gradient_source_valid(table.border_fill_id)
            && table
                .cells
                .iter()
                .all(|cell| self.cell_gradient_source_valid(cell.border_fill_id))
    }

    fn validate_cell_gradient_sources(&self, ids: &[u16]) -> Result<(), HwpError> {
        if ids.iter().all(|id| self.cell_gradient_source_valid(*id)) {
            return Ok(());
        }
        Err(HwpError::InvalidField(
            "참조된 셀 배경 정보를 찾을 수 없습니다".into(),
        ))
    }

    fn cell_gradient_brush(&mut self, source_id: u16, gradient: &GradientFill) -> u16 {
        let mut border = if source_id == 0 {
            // BFID 0 is the query/model sentinel for no borders. BorderFill's
            // general Default uses Solid lines, so it cannot represent this case.
            let mut empty = BorderFill::default();
            for line in &mut empty.borders {
                line.line_type = BorderLineType::None;
            }
            empty
        } else {
            // All source references are checked before any new brush is allocated.
            self.document.doc_info.border_fills[usize::from(source_id) - 1].clone()
        };
        border.raw_data = None;
        border.fill = Fill {
            fill_type: FillType::Gradient,
            gradient: Some(gradient.clone()),
            ..Default::default()
        };
        let fill = serde_json::to_value(&border.fill).unwrap();
        let existing = self
            .document
            .doc_info
            .border_fills
            .iter()
            .position(|candidate| {
                crate::document_core::helpers::border_fills_equal(candidate, &border)
                    && candidate.three_d == border.three_d
                    && serde_json::to_value(&candidate.fill).unwrap() == fill
            });
        if let Some(index) = existing {
            return (index + 1) as u16;
        }
        self.document.doc_info.border_fills.push(border);
        self.document.doc_info.raw_stream_dirty = true;
        self.document.doc_info.border_fills.len() as u16
    }

    fn finish_cell_gradient(&mut self, section: usize) -> Result<String, HwpError> {
        self.rebuild_resolved_styles();
        self.document.sections[section].raw_stream = None;
        self.recompose_section(section);
        self.paginate_if_needed();
        Ok("{\"ok\":true}".into())
    }

    /// Replaces only the selected cell's fill. The UI owns body/root-context
    /// checks; this flat API validates the addressed table, cell and zone state.
    pub fn set_cell_linear_gradient_native(
        &mut self,
        section: usize,
        paragraph: usize,
        control: usize,
        cell_index: usize,
        json: &str,
    ) -> Result<String, HwpError> {
        let gradient = gradient_request(json)?;
        let (source_id, sources) = {
            let table = self.get_table_mut(section, paragraph, control)?;
            if !table.zones.is_empty() {
                return Err(HwpError::InvalidField(
                    "영역별 서식이 있는 표의 그러데이션 편집은 지원하지 않습니다".into(),
                ));
            }
            let source = table
                .cells
                .get(cell_index)
                .ok_or_else(|| HwpError::InvalidField("셀 범위 초과".into()))?
                .border_fill_id;
            let sources = std::iter::once(table.border_fill_id)
                .chain(table.cells.iter().map(|cell| cell.border_fill_id))
                .collect::<Vec<_>>();
            (source, sources)
        };
        self.validate_cell_gradient_sources(&sources)?;
        let id = self.cell_gradient_brush(source_id, &gradient);
        let table = self.get_table_mut(section, paragraph, control)?;
        table.cells[cell_index].border_fill_id = id;
        table.dirty = true;
        self.finish_cell_gradient(section)
    }

    /// Applies the same gradient independently to every existing cell, keeping
    /// each cell's own borders/diagonals rather than assigning one common brush.
    pub fn set_table_linear_gradient_native(
        &mut self,
        section: usize,
        paragraph: usize,
        control: usize,
        json: &str,
    ) -> Result<String, HwpError> {
        let gradient = gradient_request(json)?;
        let (table_source, cell_sources) = {
            let table = self.get_table_mut(section, paragraph, control)?;
            if !table.zones.is_empty() {
                return Err(HwpError::InvalidField(
                    "영역별 서식이 있는 표의 그러데이션 편집은 지원하지 않습니다".into(),
                ));
            }
            if table.cells.is_empty() {
                return Err(HwpError::InvalidField(
                    "빈 표에는 그러데이션을 적용할 수 없습니다".into(),
                ));
            }
            (
                table.border_fill_id,
                table
                    .cells
                    .iter()
                    .map(|cell| cell.border_fill_id)
                    .collect::<Vec<_>>(),
            )
        };
        let sources: Vec<_> = std::iter::once(table_source)
            .chain(cell_sources.iter().copied())
            .collect();
        self.validate_cell_gradient_sources(&sources)?;
        let table_id = self.cell_gradient_brush(table_source, &gradient);
        let cell_ids: Vec<_> = cell_sources
            .into_iter()
            .map(|id| self.cell_gradient_brush(id, &gradient))
            .collect();
        let table = self.get_table_mut(section, paragraph, control)?;
        table.border_fill_id = table_id;
        for (cell, id) in table.cells.iter_mut().zip(cell_ids) {
            cell.border_fill_id = id;
        }
        table.dirty = true;
        self.finish_cell_gradient(section)
    }
}
