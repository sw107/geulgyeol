//! Conflicting ownership is deliberately outside the zone perimeter contract.
use crate::document_core::DocumentCore;
use crate::renderer::render_tree::{LineNode, RenderNode, RenderNodeType};

fn fixture() -> (DocumentCore, usize, usize) {
    let mut core = DocumentCore::new_empty();
    core.create_blank_document_native().unwrap();
    let made: serde_json::Value =
        serde_json::from_str(&core.create_table_native(0, 0, 0, 2, 2).unwrap()).unwrap();
    let pi = made["paraIdx"].as_u64().unwrap() as usize;
    let ci = made["controlIdx"].as_u64().unwrap() as usize;
    core.get_table_mut(0, pi, ci).unwrap().border_fill_id = 0;
    for i in 0..4 {
        core.set_cell_properties_native(0, pi, ci, i, r#"{"borderFillId":0}"#)
            .unwrap();
    }
    core.set_cell_zone_properties_native(
        0,
        pi,
        ci,
        0,
        0,
        0,
        1,
        r##"{
        "borderLeft":{"type":1,"width":0,"color":"#123456"},
        "borderRight":{"type":1,"width":3,"color":"#2468ac"},
        "borderTop":{"type":1,"width":4,"color":"#7351a9"},
        "borderBottom":{"type":1,"width":6,"color":"#13579b"},"fillType":"none"}"##,
    )
    .unwrap();
    (core, pi, ci)
}
fn lines(node: &RenderNode, out: &mut Vec<LineNode>) {
    if let RenderNodeType::Line(line) = &node.node_type {
        out.push(line.clone());
    }
    for child in &node.children {
        lines(child, out);
    }
}
fn all_lines(core: &DocumentCore) -> Vec<LineNode> {
    let mut out = Vec::new();
    lines(&core.build_page_render_tree(0).unwrap().root, &mut out);
    out
}
fn css(color: u32) -> String {
    format!(
        "#{:02x}{:02x}{:02x}",
        color & 255,
        (color >> 8) & 255,
        (color >> 16) & 255
    )
}
#[test]
fn table_zone_border_ownerless_perimeter_has_exact_colors_width_and_no_internal_edge() {
    let (core, pi, ci) = fixture();
    let before =
        serde_json::to_value(&core.document.sections[0].paragraphs[pi].controls[ci]).unwrap();
    let edges = all_lines(&core);
    assert_eq!(
        edges.len(),
        4,
        "single two-cell zone needs four outer strokes, not a repeated per-cell box"
    );
    let left = edges
        .iter()
        .find(|l| css(l.style.color) == "#123456")
        .unwrap();
    let right = edges
        .iter()
        .find(|l| css(l.style.color) == "#2468ac")
        .unwrap();
    let top = edges
        .iter()
        .find(|l| css(l.style.color) == "#7351a9")
        .unwrap();
    let bottom = edges
        .iter()
        .find(|l| css(l.style.color) == "#13579b")
        .unwrap();
    assert_eq!(
        [
            left.style.width,
            right.style.width,
            top.style.width,
            bottom.style.width
        ],
        [0.4, 0.75, 1.0, 1.5]
    );
    // Reuse the existing painter's Body-top clipping: a 1px top stroke is
    // inset by half its width plus the established 0.05px paint reservation.
    assert!((top.y1 - left.y1 - 0.55).abs() < 1e-8);
    assert_eq!((left.x1, left.x2, left.y2), (top.x1, top.x1, bottom.y1));
    assert_eq!((right.x1, right.x2, right.y1, right.y2),
        (top.x2, top.x2, left.y1, bottom.y1));
    assert_eq!(top.y1, top.y2);
    assert_eq!(bottom.y1, bottom.y2);
    assert_eq!(top.x1, bottom.x1);
    assert_eq!(top.x2, bottom.x2);
    assert!(top.x2 > top.x1 && bottom.y1 > top.y1);
    let svg = core.render_page_svg_native(0).unwrap();
    for color in ["#123456", "#2468ac", "#7351a9", "#13579b"] {
        assert!(svg.contains(color), "SVG missing {color}");
    }
    assert_eq!(
        serde_json::to_value(&core.document.sections[0].paragraphs[pi].controls[ci]).unwrap(),
        before,
        "rendering cannot rewrite ownership/geometry/source"
    );
}

#[test]
fn table_zone_border_none_is_absent_and_merged_inside_keeps_one_perimeter() {
    let (mut core, pi, ci) = fixture();
    core.merge_table_cells_native(0, pi, ci, 0, 0, 0, 1)
        .unwrap();
    // Merge retains no own brush; its full top-row span is inside the zone.
    core.set_cell_zone_properties_native(
        0,
        pi,
        ci,
        0,
        0,
        0,
        1,
        r##"{
        "borderLeft":{"type":1,"width":0,"color":"#123456"},
        "borderRight":{"type":0,"width":15,"color":"#2468ac"},
        "borderTop":{"type":0,"width":15,"color":"#7351a9"},
        "borderBottom":{"type":1,"width":6,"color":"#13579b"},"fillType":"none"}"##,
    )
    .unwrap();
    let before =
        serde_json::to_value(&core.document.sections[0].paragraphs[pi].controls[ci]).unwrap();
    let edges = all_lines(&core);
    assert_eq!(
        edges.len(),
        2,
        "None sides must not leave color/width-only strokes"
    );
    assert_eq!(
        edges.iter().map(|l| css(l.style.color)).collect::<Vec<_>>(),
        vec!["#13579b", "#123456"]
    );
    assert_eq!(
        serde_json::to_value(&core.document.sections[0].paragraphs[pi].controls[ci]).unwrap(),
        before
    );
}

#[test]
fn table_zone_border_unsupported_ownership_geometry_and_context_never_seed_or_mutate_edges() {
    use super::table_zone_borders::collect_ownerless_zone_borders;
    use crate::renderer::style_resolver::resolve_styles;
    let (mut core, pi, ci) = fixture();
    let table = core.get_table_mut(0, pi, ci).unwrap().clone();
    let styles = resolve_styles(&core.document.doc_info, 96.0);
    let original = serde_json::to_value(&table).unwrap();
    for case in [
        "own-none",
        "own-visible",
        "outer-visible",
        "outer-invalid",
        "multiple",
        "overlap",
        "merge-crossing",
        "hole",
        "cell-overlap",
        "span-zero",
        "span-outside",
        "zone-inverted",
        "zone-outside",
        "zone-invalid-brush",
        "spacing",
        "misaligned",
        "independent-height",
        "grid-gap",
        "grid-nan",
        "fragment",
        "nested",
        "preexisting-edge",
    ] {
        let mut t = table.clone();
        let mut x = vec![vec![0.0, 10.0, 20.0]; 2];
        let mut y = vec![0.0, 10.0, 20.0];
        let mut h = vec![vec![None; 2]; 3];
        let mut v = vec![vec![None; 2]; 3];
        match case {
            "own-none" => t.cells[0].border_fill_id = 1,
            "own-visible" => t.cells[3].border_fill_id = 3,
            "outer-visible" => t.border_fill_id = 3,
            "outer-invalid" => t.border_fill_id = u16::MAX,
            "multiple" => {
                let mut z = t.zones[0].clone();
                z.start_row = 1;
                z.end_row = 1;
                t.zones.push(z);
            }
            "overlap" => t.zones.push(t.zones[0].clone()),
            "merge-crossing" => {
                t.cells[0].row_span = 2;
                t.cells.remove(2);
            }
            "hole" => {
                t.cells.remove(3);
            }
            "cell-overlap" => t.cells.push(t.cells[0].clone()),
            "span-zero" => t.cells[0].col_span = 0,
            "span-outside" => t.cells[0].col_span = 3,
            "zone-inverted" => {
                t.zones[0].start_row = 1;
                t.zones[0].end_row = 0;
            }
            "zone-outside" => t.zones[0].end_col = 2,
            "zone-invalid-brush" => t.zones[0].border_fill_id = u16::MAX,
            "spacing" => t.cell_spacing = 1,
            "misaligned" => x[1][1] = 11.0,
            "independent-height" => {
                x.pop();
            }
            "grid-gap" => y[1] = 0.0,
            "grid-nan" => x[1][0] = f64::NAN,
            "preexisting-edge" => h[0][0] = Some(styles.border_styles[2].borders[2]),
            _ => {}
        }
        let h_before = h.clone();
        let v_before = v.clone();
        let source = serde_json::to_value(&t).unwrap();
        assert!(
            !collect_ownerless_zone_borders(
                !matches!(case, "fragment" | "nested"),
                &t,
                &styles,
                &x,
                &y,
                &mut h,
                &mut v
            ),
            "unexpected admission: {case}"
        );
        assert_eq!(serde_json::to_value(&h).unwrap(), serde_json::to_value(&h_before).unwrap(), "horizontal changed: {case}");
        assert_eq!(serde_json::to_value(&v).unwrap(), serde_json::to_value(&v_before).unwrap(), "vertical changed: {case}");
        assert_eq!(
            serde_json::to_value(&t).unwrap(),
            source,
            "source changed: {case}"
        );
    }
    assert_eq!(serde_json::to_value(&table).unwrap(), original);
}

#[test]
fn table_zone_border_actual_page_fragments_keep_the_existing_no_perimeter_path() {
    let (mut core, pi, ci) = fixture();
    core.set_table_properties_native(0, pi, ci, r#"{"pageBreak":1}"#).unwrap();
    for i in 0..4 { core.set_cell_properties_native(0, pi, ci, i, r#"{"height":60000}"#).unwrap(); }
    assert!(core.page_count() > 1, "must exercise actual split-page table layout");
    for page in 0..core.page_count() {
        let tree = core.build_page_render_tree(page).unwrap();
        let mut edges = Vec::new(); lines(&tree.root, &mut edges);
        assert!(!edges.iter().any(|line| ["#123456", "#2468ac", "#7351a9", "#13579b"].contains(&css(line.style.color).as_str())), "fragment page {page} must not gain guessed zone edges");
    }
}
