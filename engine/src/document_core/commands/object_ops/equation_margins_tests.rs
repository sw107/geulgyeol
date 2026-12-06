use crate::renderer::render_tree::{BoundingBox, RenderNode, RenderNodeType};
use crate::{
    document_core::DocumentCore,
    model::{
        control::Control,
        shape::{Caption, CaptionDirection},
    },
};
fn equation_boxes(node: &RenderNode, out: &mut Vec<BoundingBox>) {
    if matches!(node.node_type, RenderNodeType::Equation(_)) {
        out.push(node.bbox.clone());
    }
    for child in &node.children {
        equation_boxes(child, out);
    }
}
fn boxes(core: &DocumentCore) -> Vec<BoundingBox> {
    let mut out = vec![];
    equation_boxes(&core.build_page_render_tree(0).unwrap().root, &mut out);
    out
}
fn retained_equations<'a>(
    paragraphs: &'a [crate::model::paragraph::Paragraph],
    out: &mut Vec<&'a crate::model::control::Equation>,
) {
    for p in paragraphs {
        for c in &p.controls {
            match c {
                Control::Equation(e) => out.push(e),
                Control::Table(t) => {
                    for cell in &t.cells {
                        retained_equations(&cell.paragraphs, out);
                    }
                    if let Some(c) = &t.caption {
                        retained_equations(&c.paragraphs, out);
                    }
                }
                Control::Endnote(n) => retained_equations(&n.paragraphs, out),
                _ => {}
            }
        }
    }
}
fn child_fixture(mode: &str, positive: bool) -> DocumentCore {
    let mut source = DocumentCore::new_empty();
    source.create_blank_document_native().unwrap();
    source
        .insert_equation_native(0, 0, 0, "x", 1000, 0)
        .unwrap();
    let ci = source.document.sections[0].paragraphs[0]
        .controls
        .iter()
        .position(|c| matches!(c, Control::Equation(_)))
        .unwrap();
    source.set_equation_outer_margins_native(0,0,ci,if positive {r#"{"outerMarginLeft":300,"outerMarginRight":600,"outerMarginTop":900,"outerMarginBottom":1200}"#}else{r#"{"outerMarginLeft":0,"outerMarginRight":0}"#}).unwrap();
    let template = source.document.sections[0].paragraphs[0].clone();
    let mut core = DocumentCore::new_empty();
    core.create_blank_document_native().unwrap();
    if mode == "note" {
        core.insert_endnote_native(0, 0, 0).unwrap();
        let Control::Endnote(note) = core.document.sections[0].paragraphs[0]
            .controls
            .iter_mut()
            .find(|c| matches!(c, Control::Endnote(_)))
            .unwrap()
        else {
            unreachable!()
        };
        note.paragraphs = vec![template];
    } else {
        core.create_table_native(0, 0, 0, 1, 1).unwrap();
        let Control::Table(table) = core.document.sections[0].paragraphs[0]
            .controls
            .iter_mut()
            .find(|c| matches!(c, Control::Table(_)))
            .unwrap()
        else {
            unreachable!()
        };
        if mode == "cell" {
            table.cells[0].paragraphs = vec![template];
        } else {
            table.caption = Some(Caption {
                direction: CaptionDirection::Bottom,
                paragraphs: vec![template],
                ..Default::default()
            });
        }
        table.dirty = true;
    }
    core.document.sections[0].raw_stream = None;
    core.recompose_section(0);
    core.paginate_if_needed();
    core
}
#[test]
fn equation_outer_margins_retained_cell_note_caption_render_and_two_format_reopen() {
    for mode in ["cell", "note", "caption"] {
        let zero = child_fixture(mode, false);
        let core = child_fixture(mode, true);
        let z = boxes(&zero);
        let b = boxes(&core);
        assert_eq!(b.len(), 1, "{mode}");
        assert_eq!(z.len(), 1, "zero {mode}");
        assert!(
            (b[0].x - z[0].x - 4.0).abs() < 0.15,
            "{mode} x {:?} {:?}",
            z[0],
            b[0]
        );
        assert!((b[0].width - z[0].width).abs() < 0.01, "{mode} glyph width");
        let before = serde_json::to_string(&core.document.sections[0].paragraphs).unwrap();
        let svg = core.render_page_svg_native(0).unwrap();
        assert_eq!(
            before,
            serde_json::to_string(&core.document.sections[0].paragraphs).unwrap(),
            "read-only {mode}"
        );
        assert_ne!(
            svg,
            zero.render_page_svg_native(0).unwrap(),
            "{mode} positive margins must render"
        );
        for bytes in [
            core.export_hwp_with_adapter_snapshot().unwrap(),
            core.export_hwpx_native().unwrap(),
        ] {
            let reopened = DocumentCore::from_bytes(&bytes).unwrap();
            let r = boxes(&reopened);
            assert_eq!(r.len(), 1, "reopen {mode}");
            assert!(
                (r[0].width - b[0].width).abs() < 0.15,
                "reopen glyph {mode}"
            );
            assert!(
                (r[0].x - b[0].x).abs() < 0.15,
                "reopen glyph x {mode}: {:?} {:?}",
                b[0],
                r[0]
            );
            assert!(
                (r[0].y - b[0].y).abs() < 0.15,
                "reopen glyph y {mode}: {:?} {:?}",
                b[0],
                r[0]
            );
            let mut equations = vec![];
            for section in &reopened.document.sections {
                retained_equations(&section.paragraphs, &mut equations);
            }
            assert_eq!(equations.len(), 1);
            let e = equations[0];
            assert_eq!(
                [
                    e.common.margin.left,
                    e.common.margin.right,
                    e.common.margin.top,
                    e.common.margin.bottom
                ],
                [300, 600, 900, 1200],
                "{mode} retained margins"
            );
            assert_eq!(e.script, "x");
            assert_eq!(e.font_size, 1000);
            assert_eq!(e.baseline, 85);
            assert!(reopened.render_page_svg_native(0).unwrap().contains("<svg"));
        }
    }
}
#[test]
fn equation_outer_margins_baseline_uses_wide_intermediate_without_normalizing_invalid_imports() {
    let mut e = crate::model::control::Equation::default();
    e.common.treat_as_char = true;
    e.common.width = 1000;
    e.common.height = 30_000_000;
    e.baseline = 100;
    e.common.margin.top = 17;
    assert!(e.supports_outer_margin_editing());
    assert_eq!(e.inline_outer_baseline_hu(), 30_000_017);
    e.common.margin.left = -1;
    assert!(!e.supports_outer_margin_editing());
    assert!(!e.renders_outer_margins());
    assert_eq!(e.inline_outer_width_hu(), 1000);
    assert_eq!(e.common.margin.left, -1);
}
#[test]
fn equation_outer_margins_wrapped_text_and_multiple_controls_keep_metrics_on_their_own_rows() {
    let mut core = DocumentCore::new_empty();
    core.create_blank_document_native().unwrap();
    core.insert_text_native(0, 0, 0, &"가나다라마바사아자차".repeat(20))
        .unwrap();
    let first: serde_json::Value =
        serde_json::from_str(&core.insert_equation_native(0, 0, 5, "x", 1000, 0).unwrap()).unwrap();
    let first = first["controlIdx"].as_u64().unwrap() as usize;
    let second: serde_json::Value = serde_json::from_str(
        &core
            .insert_equation_native(0, 0, 180, "y", 1000, 0)
            .unwrap(),
    )
    .unwrap();
    let second = second["controlIdx"].as_u64().unwrap() as usize;
    core.set_equation_outer_margins_native(
        0,
        0,
        first,
        r#"{"outerMarginTop":150,"outerMarginBottom":75}"#,
    )
    .unwrap();
    core.set_equation_outer_margins_native(
        0,
        0,
        second,
        r#"{"outerMarginTop":900,"outerMarginBottom":1200}"#,
    )
    .unwrap();
    let p = &core.document.sections[0].paragraphs[0];
    let positions = p.control_utf16_positions();
    let row = |ci| {
        p.line_segs
            .iter()
            .rposition(|s| s.text_start <= positions[ci])
            .unwrap()
    };
    let firstrow = row(first);
    let secondrow = row(second);
    assert!(secondrow > firstrow);
    let Control::Equation(e) = &p.controls[second] else {
        unreachable!()
    };
    assert!(p.line_segs[secondrow].line_height >= e.common.height as i32 + 2100);
    assert!(p.line_segs[secondrow].baseline_distance >= e.common.height as i32 * 85 / 100 + 900);
    assert!(
        p.line_segs[firstrow].line_height < p.line_segs[secondrow].line_height,
        "later margins must not enlarge an earlier row"
    );
    assert_eq!(boxes(&core).len(), 2);
}
#[test]
fn equation_outer_margins_opposed_ascent_descent_share_one_text_row() {
    let mut core = DocumentCore::new_empty();
    core.create_blank_document_native().unwrap();
    core.insert_text_native(0, 0, 0, "AB").unwrap();
    let mut ids = vec![];
    for offset in [0, 1] {
        let r: serde_json::Value = serde_json::from_str(
            &core
                .insert_equation_native(0, 0, offset, "x", 1000, 0)
                .unwrap(),
        )
        .unwrap();
        let ci = r["controlIdx"].as_u64().unwrap() as usize;
        ids.push(ci);
        core.set_equation_properties_native(
            0,
            0,
            ci,
            None,
            None,
            r#"{"width":1000,"height":1000}"#,
        )
        .unwrap();
    }
    core.set_equation_outer_margins_native(0, 0, ids[0], r#"{"outerMarginTop":900}"#)
        .unwrap();
    core.set_equation_outer_margins_native(0, 0, ids[1], r#"{"outerMarginBottom":900}"#)
        .unwrap();
    let p = &core.document.sections[0].paragraphs[0];
    assert_eq!(p.line_segs.len(), 1);
    assert_eq!(
        p.line_segs[0].line_height, 2800,
        "row ascent and descent must combine across objects"
    );
    assert_eq!(p.line_segs[0].baseline_distance, 1750);
    assert_eq!(boxes(&core).len(), 2);
}

#[test]
fn equation_outer_margins_unsupported_wire_shapes_fail_closed_without_normalization() {
    for kind in [
        "locked",
        "floating",
        "line",
        "negative",
        "baseline",
        "dimension",
        "zero",
    ] {
        let mut core = DocumentCore::new_empty();
        core.create_blank_document_native().unwrap();
        let r: serde_json::Value =
            serde_json::from_str(&core.insert_equation_native(0, 0, 0, "x", 1000, 0).unwrap())
                .unwrap();
        let ci = r["controlIdx"].as_u64().unwrap() as usize;
        let Control::Equation(e) = &mut core.document.sections[0].paragraphs[0].controls[ci] else {
            unreachable!()
        };
        match kind {
            "locked" => e.common.locked = true,
            "floating" => e.common.treat_as_char = false,
            "line" => e.attr |= 1,
            "negative" => e.common.margin.left = -2,
            "baseline" => e.baseline = 0,
            "zero" => e.common.width = 0,
            _ => e.common.width = u32::MAX,
        }
        if kind == "zero" {
            assert!(!e.renders_outer_margins());
        }
        let before = core
            .get_equation_properties_native(0, 0, ci, None, None)
            .unwrap();
        assert_eq!(
            serde_json::from_str::<serde_json::Value>(&before).unwrap()["canEditOuterMargins"],
            false,
            "{kind}"
        );
        assert!(
            core.set_equation_outer_margins_native(0, 0, ci, r#"{"outerMarginLeft":1}"#)
                .is_err(),
            "{kind}"
        );
        assert_eq!(
            core.get_equation_properties_native(0, 0, ci, None, None)
                .unwrap(),
            before
        );
    }
}
