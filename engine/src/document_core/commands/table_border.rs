//! Border-only table edits preserve each owner's brush. Explicit fill,
//! diagonal and BFID-reference requests retain the legacy full-apply path.
use std::collections::BTreeMap;

use crate::document_core::helpers::{
    border_line_type_to_u8_val, json_color, json_i32, u8_to_border_line_type,
};
use crate::document_core::DocumentCore;
use crate::error::HwpError;
use crate::model::raw_provenance::{record_digest, record_raw_permitted};
use crate::model::style::{BorderFill, BorderLine, BorderLineType};

const DIRECTIONS: [&str; 4] = ["borderLeft", "borderRight", "borderTop", "borderBottom"];
const BRUSH_REQUESTS: [&str; 14] = [
    "borderFillId",
    "fillType",
    "fillColor",
    "patternColor",
    "patternType",
    "gradient",
    "diagonalLine",
    "diagonalSlash",
    "diagonalBackSlash",
    "diagonalWidth",
    "diagonalColor",
    "centerLine",
    "fillAlpha",
    "threeD",
];

pub(super) struct PreparedTableBorders {
    table_id: u16,
    cell_ids: Vec<u16>,
    additions: Vec<BorderFill>,
}

fn empty_owner() -> BorderFill {
    let mut border = BorderFill::default();
    for line in &mut border.borders {
        line.line_type = BorderLineType::None;
    }
    border
}

fn exact_key(border: &BorderFill) -> String {
    // Includes the complete fill, diagonal, attr, three_d and retained raw
    // bytes. The general import helper's lossy dedupe is deliberately unchanged.
    serde_json::to_string(border).expect("BorderFill is an in-memory model")
}

fn patch_border(
    mut border: BorderFill,
    edges: &[Option<BorderLine>; 4],
    trusted_raw: bool,
) -> BorderFill {
    let raw = border.raw_data.take();
    let mut patched_raw = raw.filter(|raw| trusted_raw && raw.len() >= 26);
    for (direction, edge) in edges.iter().enumerate() {
        let Some(edge) = edge else { continue };
        border.borders[direction] = *edge;
        if let Some(raw) = patched_raw.as_mut() {
            // HWP's attr is two bytes, followed by four interleaved six-byte
            // type/width/COLORREF records. Do not rewrite diagonal/fill/opaque
            // trailing data or any unrequested record.
            let offset = 2 + direction * 6;
            raw[offset] = border_line_type_to_u8_val(edge.line_type);
            raw[offset + 1] = edge.width;
            raw[offset + 2..offset + 6].copy_from_slice(&edge.color.to_le_bytes());
        }
    }
    // A stale/unsealed-by-current-model raw record must not override the model.
    border.raw_data = patched_raw;
    border
}

impl DocumentCore {
    /// Preflight before any geometry or DocInfo mutation. Unknown positive
    /// owner references have no safe brush to clone and must not be guessed.
    pub(super) fn prepare_table_border_only(
        &mut self,
        section: usize,
        paragraph: usize,
        control: usize,
        fields: &serde_json::Map<String, serde_json::Value>,
    ) -> Result<Option<PreparedTableBorders>, HwpError> {
        if BRUSH_REQUESTS.iter().any(|key| fields.contains_key(*key))
            || !DIRECTIONS.iter().any(|key| fields.contains_key(*key))
        {
            return Ok(None);
        }
        let mut edges: [Option<BorderLine>; 4] = [None; 4];
        for (index, key) in DIRECTIONS.iter().enumerate() {
            if let Some(value) = fields.get(*key) {
                if !value.is_object() {
                    return Ok(None); // Keep the legacy policy for malformed objects.
                }
                let json = value.to_string();
                // Match the existing line-object contract; component defaults
                // and numeric casts are not a new global parser policy.
                edges[index] = Some(BorderLine {
                    line_type: u8_to_border_line_type(json_i32(&json, "type").unwrap_or(0) as u8),
                    width: json_i32(&json, "width").unwrap_or(0) as u8,
                    color: json_color(&json, "color").unwrap_or(0),
                });
            }
        }
        let (table_source, cell_sources) = {
            let table = self.get_table_mut(section, paragraph, control)?;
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
        let existing = &self.document.doc_info.border_fills;
        if sources
            .iter()
            .any(|id| *id != 0 && usize::from(*id) > existing.len())
        {
            return Err(HwpError::InvalidField(
                "참조된 표/셀 테두리 정보를 찾을 수 없습니다".into(),
            ));
        }
        let seals = self
            .document
            .doc_info
            .raw_provenance
            .as_ref()
            .map(|seal| seal.record_seals.border_fills.as_slice());
        let mut exact_ids = BTreeMap::new();
        for (index, border) in existing.iter().enumerate() {
            if border.raw_data.is_some() && !record_raw_permitted(seals, index, border) {
                // Reusing an untrusted raw-bearing record would make the
                // serializer regenerate it and discard its opaque payload.
                continue;
            }
            let id = u16::try_from(index + 1)
                .map_err(|_| HwpError::InvalidField("테두리 서식 개수 범위 초과".into()))?;
            exact_ids.entry(exact_key(border)).or_insert(id);
        }
        let mut ids = BTreeMap::new();
        let mut additions = Vec::new();
        for source_id in sources {
            if ids.contains_key(&source_id) {
                continue;
            }
            let source = if source_id == 0 {
                empty_owner()
            } else {
                existing[usize::from(source_id) - 1].clone()
            };
            let trusted_raw =
                source_id == 0 || record_raw_permitted(seals, usize::from(source_id) - 1, &source);
            let next = patch_border(source.clone(), &edges, trusted_raw);
            let key = exact_key(&next);
            let id = if key == exact_key(&source) {
                source_id // Preserve own0 and existing duplicate identities on no-op.
            } else if let Some(id) = exact_ids.get(&key) {
                *id
            } else {
                let id = u16::try_from(existing.len() + additions.len() + 1)
                    .map_err(|_| HwpError::InvalidField("테두리 서식 개수 범위 초과".into()))?;
                exact_ids.insert(key, id);
                additions.push(next);
                id
            };
            ids.insert(source_id, id);
        }
        Ok(Some(PreparedTableBorders {
            table_id: ids[&table_source],
            cell_ids: cell_sources.iter().map(|id| ids[id]).collect(),
            additions,
        }))
    }

    pub(super) fn apply_prepared_table_borders(
        &mut self,
        section: usize,
        paragraph: usize,
        control: usize,
        edit: PreparedTableBorders,
    ) -> Result<(), HwpError> {
        for border in edit.additions {
            let index = self.document.doc_info.border_fills.len();
            let digest = record_digest(&border);
            self.document.doc_info.border_fills.push(border);
            if let Some(seal) = self.document.doc_info.raw_provenance.as_mut() {
                // Only the locally constructed new record gets a fresh seal.
                // Holes are denial sentinels, never digests of unrelated records.
                if seal.record_seals.border_fills.len() <= index {
                    seal.record_seals.border_fills.resize(index + 1, [0; 32]);
                }
                seal.record_seals.border_fills[index] = digest;
            }
            self.document.doc_info.raw_stream_dirty = true;
        }
        let table = self.get_table_mut(section, paragraph, control)?;
        let changed = table.border_fill_id != edit.table_id
            || table
                .cells
                .iter()
                .zip(&edit.cell_ids)
                .any(|(cell, id)| cell.border_fill_id != *id);
        table.border_fill_id = edit.table_id;
        for (cell, id) in table.cells.iter_mut().zip(edit.cell_ids) {
            cell.border_fill_id = id;
        }
        if changed {
            table.dirty = true;
        }
        self.rebuild_resolved_styles();
        Ok(())
    }
}
