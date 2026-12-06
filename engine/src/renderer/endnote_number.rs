//! Render-only projection of an endnote's generated content number.
use super::render_tree::{RenderNode, RenderNodeType};
use super::style_resolver::ResolvedStyleSet;
use crate::error::HwpError;
use crate::model::paragraph::Paragraph;

/// The exact marker comes from the same formatter that prepends it during
/// typesetting. Never infer its extent from digits or whitespace: decorations
/// can themselves contain spaces/tabs and number formats need not be decimal.
pub(crate) fn project_small_number(
    paragraph: &mut Paragraph,
    styles: &mut ResolvedStyleSet,
    marker: &str,
) -> Result<(u32, u32), HwpError> {
    if marker.is_empty() || !paragraph.text.starts_with(&format!("{marker} ")) {
        return Err(HwpError::RenderError(
            "미주 번호의 가상 문단 범위를 확인하지 못했습니다".into(),
        ));
    }
    let source_id = paragraph.char_shape_id_at(0).unwrap_or(0) as usize;
    let mut projected = styles
        .char_styles
        .get(source_id)
        .cloned()
        .ok_or_else(|| HwpError::RenderError("미주 번호의 글자 모양이 없습니다".into()))?;
    projected.superscript = true;
    projected.subscript = false;
    let id = u32::try_from(styles.char_styles.len())
        .map_err(|_| HwpError::RenderError("미주 번호의 렌더 글자 모양이 너무 많습니다".into()))?;
    styles.char_styles.push(projected);
    // Paragraph takes character offsets and resolves its preserved UTF-16 map.
    // Its text, char_offsets and the added separating space are untouched.
    paragraph.apply_char_shape_range(0, marker.chars().count(), id);
    Ok((id, source_id as u32))
}

/// The projected style lives only in the rendering copy. Expose the original
/// document style ID in hit-test/paint metadata while retaining its drawn style.
pub(crate) fn restore_source_style_ids(node: &mut RenderNode, ids: &[(u32, u32)]) {
    if let RenderNodeType::TextRun(run) = &mut node.node_type {
        if let Some(id) = run.char_shape_id {
            if let Some((_, source)) = ids.iter().find(|(projected, _)| *projected == id) {
                run.char_shape_id = Some(*source);
            }
        }
    }
    for child in &mut node.children {
        restore_source_style_ids(child, ids);
    }
}
