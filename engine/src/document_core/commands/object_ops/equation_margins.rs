//! Root-body inline equation outer margins. Never derives or changes glyph size.
use crate::{document_core::DocumentCore, error::HwpError, model::control::Control};

fn error() -> HwpError {
    HwpError::RenderError(
        "일반 본문의 잠기지 않은 인라인 수식 바깥 여백만 편집할 수 있습니다.".into(),
    )
}
impl DocumentCore {
    pub fn set_equation_outer_margins_native(
        &mut self,
        sec: usize,
        para: usize,
        ci: usize,
        request: &str,
    ) -> Result<String, HwpError> {
        let value: serde_json::Value = serde_json::from_str(request).map_err(|_| error())?;
        let object = value.as_object().ok_or_else(error)?;
        let keys = [
            "outerMarginLeft",
            "outerMarginRight",
            "outerMarginTop",
            "outerMarginBottom",
        ];
        if object.is_empty() || object.keys().any(|k| !keys.contains(&k.as_str())) {
            return Err(error());
        }
        let mut patch = [None; 4];
        for (i, key) in keys.iter().enumerate() {
            if let Some(value) = object.get(*key) {
                patch[i] = Some(
                    value
                        .as_u64()
                        .filter(|v| *v <= i16::MAX as u64)
                        .ok_or_else(error)? as i16,
                );
            }
        }
        let p = self
            .document
            .sections
            .get(sec)
            .and_then(|s| s.paragraphs.get(para))
            .ok_or_else(error)?;
        let eq = match p.controls.get(ci) {
            Some(Control::Equation(eq)) if eq.supports_outer_margin_editing() => eq,
            _ => return Err(error()),
        };
        let before = [
            eq.common.margin.left,
            eq.common.margin.right,
            eq.common.margin.top,
            eq.common.margin.bottom,
        ];
        if patch
            .iter()
            .zip(before)
            .all(|(new, old)| new.is_none_or(|v| v == old))
        {
            return Ok(crate::document_core::helpers::json_ok());
        }
        let p = &mut self.document.sections[sec].paragraphs[para];
        let Control::Equation(eq) = &mut p.controls[ci] else {
            unreachable!()
        };
        let m = &mut eq.common.margin;
        for (dst, value) in [&mut m.left, &mut m.right, &mut m.top, &mut m.bottom]
            .into_iter()
            .zip(patch)
        {
            if let Some(value) = value {
                *dst = value;
            }
        }
        // Parsed HWP seals detect the common-attribute change. Synthetic/unsealed
        // raw headers have no such comparison and must be regenerated.
        if eq.raw_ctrl_seal.is_none() {
            eq.raw_ctrl_data.clear();
        }
        self.document.sections[sec].raw_stream = None;
        self.reflow_paragraph(sec, para);
        self.recompose_section(sec);
        self.paginate_if_needed();
        self.invalidate_page_tree_cache();
        Ok(crate::document_core::helpers::json_ok())
    }
}
