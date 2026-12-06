use crate::document_core::DocumentCore;
use crate::model::style::{Fill, FillType, GradientFill};

fn fixture() -> (DocumentCore, usize, usize) {
    let mut core = DocumentCore::new_empty();
    core.create_blank_document_native().unwrap();
    let created: serde_json::Value =
        serde_json::from_str(&core.create_table_native(0, 0, 0, 2, 2).unwrap()).unwrap();
    (
        core,
        created["paraIdx"].as_u64().unwrap() as usize,
        created["controlIdx"].as_u64().unwrap() as usize,
    )
}

fn patch(colors: [&str; 2]) -> String {
    serde_json::json!({"fillType":"gradient","gradient":{"gradientType":1,"angle":0,"colors":colors}}).to_string()
}

fn props(core: &DocumentCore, pi: usize, ci: usize, cell: usize) -> serde_json::Value {
    serde_json::from_str(
        &core
            .get_cell_own_properties_native(0, pi, ci, cell)
            .unwrap(),
    )
    .unwrap()
}

fn retained_fill(core: &DocumentCore, pi: usize, ci: usize, cell: usize) -> serde_json::Value {
    let id = props(core, pi, ci, cell)["borderFillId"].as_u64().unwrap() as usize;
    serde_json::to_value(&core.document.doc_info.border_fills[id - 1].fill).unwrap()
}

#[test]
fn cell_gradient_zero_border_fill_preserves_no_borders_for_cell_and_table() {
    for whole_table in [false, true] {
        let (mut core, pi, ci) = fixture();
        for cell in 0..4 {
            core.set_cell_properties_native(0, pi, ci, cell, r#"{"borderFillId":0}"#)
                .unwrap();
        }
        core.get_table_mut(0, pi, ci).unwrap().border_fill_id = 0;
        let before: Vec<_> = (0..4).map(|cell| props(&core, pi, ci, cell)).collect();
        let table_before: serde_json::Value =
            serde_json::from_str(&core.get_table_properties_native(0, pi, ci).unwrap()).unwrap();
        if whole_table {
            core.set_table_linear_gradient_native(0, pi, ci, &patch(["#ff0000", "#0000ff"]))
                .unwrap();
        } else {
            core.set_cell_linear_gradient_native(0, pi, ci, 0, &patch(["#ff0000", "#0000ff"]))
                .unwrap();
        }
        for cell in 0..4 {
            let after = props(&core, pi, ci, cell);
            for key in ["borderLeft", "borderRight", "borderTop", "borderBottom"] {
                assert_eq!(before[cell][key]["type"], 0);
                assert_eq!(after[key], before[cell][key]);
            }
        }
        let after: serde_json::Value =
            serde_json::from_str(&core.get_table_properties_native(0, pi, ci).unwrap()).unwrap();
        for key in ["borderLeft", "borderRight", "borderTop", "borderBottom"] {
            assert_eq!(after[key], table_before[key]);
        }
    }
}

#[test]
fn cell_gradient_dangling_brush_references_fail_before_allocating_or_mutating() {
    for whole_table in [false, true] {
        let (mut core, pi, ci) = fixture();
        core.get_table_mut(0, pi, ci).unwrap().cells[3].border_fill_id = u16::MAX;
        let before = core.export_hwp_with_adapter_snapshot().unwrap();
        let count = core.document.doc_info.border_fills.len();
        assert_eq!(props(&core, pi, ci, 0)["supportsCellLinearGradient"], false);
        let result = if whole_table {
            core.set_table_linear_gradient_native(0, pi, ci, &patch(["#ff0000", "#0000ff"]))
        } else {
            core.set_cell_linear_gradient_native(0, pi, ci, 0, &patch(["#ff0000", "#0000ff"]))
        };
        assert!(result.is_err());
        assert_eq!(core.document.doc_info.border_fills.len(), count);
        assert_eq!(core.export_hwp_with_adapter_snapshot().unwrap(), before);
    }
}

#[test]
fn cell_gradient_single_and_merged_cell_have_svg_snapshot_and_both_format_roundtrips() {
    for merged in [false, true] {
        let (mut core, pi, ci) = fixture();
        if merged {
            core.merge_table_cells_native(0, pi, ci, 0, 0, 1, 0)
                .unwrap();
        }
        let neighbor_before = props(&core, pi, ci, 1);
        let before = core.save_snapshot_native();
        let original_svg = core.render_page_svg_native(0).unwrap();
        core.set_cell_linear_gradient_native(0, pi, ci, 0, &patch(["#ff0000", "#0000ff"]))
            .unwrap();
        let current = props(&core, pi, ci, 0);
        assert_eq!(current["supportsCellLinearGradient"], true);
        assert_eq!(current["fillType"], "gradient");
        assert_eq!(
            current["gradient"]["colors"],
            serde_json::json!(["#ff0000", "#0000ff"])
        );
        assert_eq!(props(&core, pi, ci, 1), neighbor_before);
        let expected = retained_fill(&core, pi, ci, 0);
        let changed_svg = core.render_page_svg_native(0).unwrap();
        assert!(changed_svg.contains("<linearGradient"));
        assert_ne!(changed_svg, original_svg);
        let after = core.save_snapshot_native();
        core.restore_snapshot_native(before).unwrap();
        assert_eq!(core.render_page_svg_native(0).unwrap(), original_svg);
        core.restore_snapshot_native(after).unwrap();
        assert_eq!(core.render_page_svg_native(0).unwrap(), changed_svg);
        for bytes in [
            core.export_hwp_with_adapter_snapshot().unwrap(),
            core.export_hwpx_native().unwrap(),
        ] {
            let reopened = DocumentCore::from_bytes(&bytes).unwrap();
            assert_eq!(retained_fill(&reopened, pi, ci, 0), expected);
            assert!(reopened
                .render_page_svg_native(0)
                .unwrap()
                .contains("<linearGradient"));
        }
    }
}

#[test]
fn cell_gradient_whole_table_preserves_each_cells_distinct_borders_and_diagonals() {
    let (mut core, pi, ci) = fixture();
    let source_id = props(&core, pi, ci, 1)["borderFillId"].as_u64().unwrap() as usize;
    let mut brush = core.document.doc_info.border_fills[source_id - 1].clone();
    brush.raw_data = None;
    brush.borders[0].width = 3;
    brush.borders[0].color = 0x332211;
    brush.diagonal.diagonal_type = 1;
    brush.attr |= 2 << 2;
    core.document.doc_info.border_fills.push(brush);
    let custom_id = core.document.doc_info.border_fills.len() as u16;
    core.get_table_mut(0, pi, ci).unwrap().cells[1].border_fill_id = custom_id;
    core.document.doc_info.raw_stream_dirty = true;
    core.rebuild_resolved_styles();
    let before: Vec<_> = (0..4).map(|cell| props(&core, pi, ci, cell)).collect();
    core.set_table_linear_gradient_native(0, pi, ci, &patch(["#112233", "#aabbcc"]))
        .unwrap();
    for cell in 0..4 {
        let after = props(&core, pi, ci, cell);
        assert_eq!(after["fillType"], "gradient");
        for key in [
            "borderLeft",
            "borderRight",
            "borderTop",
            "borderBottom",
            "diagonalLine",
            "diagonalSlash",
        ] {
            assert_eq!(after[key], before[cell][key], "cell {cell} retained {key}");
        }
    }
    let queried: serde_json::Value =
        serde_json::from_str(&core.get_table_properties_native(0, pi, ci).unwrap()).unwrap();
    assert_eq!(queried["fillType"], "gradient");
    assert_eq!(queried["supportsCellLinearGradient"], true);
    for bytes in [
        core.export_hwp_with_adapter_snapshot().unwrap(),
        core.export_hwpx_native().unwrap(),
    ] {
        let reopened = DocumentCore::from_bytes(&bytes).unwrap();
        for cell in 0..4 {
            assert_eq!(
                retained_fill(&reopened, pi, ci, cell),
                retained_fill(&core, pi, ci, cell)
            );
        }
    }
}

#[test]
fn cell_gradient_complex_imported_brush_is_queryable_and_survives_noop() {
    let (mut core, pi, ci) = fixture();
    let id = props(&core, pi, ci, 0)["borderFillId"].as_u64().unwrap() as usize;
    let mut brush = core.document.doc_info.border_fills[id - 1].clone();
    brush.raw_data = None;
    brush.fill = Fill {
        fill_type: FillType::Gradient,
        gradient: Some(GradientFill {
            gradient_type: 2,
            angle: 45,
            center_x: 25,
            center_y: 75,
            blur: 23,
            step_center: 12,
            colors: vec![0xff, 0x00ff00, 0xff0000],
            positions: vec![0, 30, 100],
        }),
        alpha: 123,
        ..Default::default()
    };
    core.document.doc_info.border_fills.push(brush);
    let custom_id = core.document.doc_info.border_fills.len() as u16;
    core.get_table_mut(0, pi, ci).unwrap().cells[0].border_fill_id = custom_id;
    core.document.doc_info.raw_stream_dirty = true;
    core.rebuild_resolved_styles();
    core.recompose_section(0);
    core.paginate_if_needed();
    let expected = retained_fill(&core, pi, ci, 0);
    assert_eq!(props(&core, pi, ci, 0)["fillType"], "gradient");
    core.set_cell_properties_native(
        0,
        pi,
        ci,
        0,
        &format!(r##"{{"borderFillId":{custom_id}}}"##),
    )
    .unwrap();
    assert_eq!(retained_fill(&core, pi, ci, 0), expected);
    let queried = props(&core, pi, ci, 0);
    assert_eq!(queried["gradient"]["gradientType"], 2);
    assert_eq!(queried["gradient"]["alpha"], 123);

    // A retained two-color radial/alpha brush also survives both save formats.
    // Custom multi-stop positions above are a separate read/no-op contract.
    let current_id = queried["borderFillId"].as_u64().unwrap() as usize;
    let mut retained = core.document.doc_info.border_fills[current_id - 1].clone();
    let gradient = retained.fill.gradient.as_mut().unwrap();
    gradient.colors.truncate(2);
    gradient.positions.clear();
    core.document.doc_info.border_fills.push(retained);
    let id = core.document.doc_info.border_fills.len() as u16;
    core.get_table_mut(0, pi, ci).unwrap().cells[0].border_fill_id = id;
    core.document.doc_info.raw_stream_dirty = true;
    core.rebuild_resolved_styles();
    core.recompose_section(0);
    core.paginate_if_needed();
    let expected = retained_fill(&core, pi, ci, 0);
    for bytes in [
        core.export_hwp_with_adapter_snapshot().unwrap(),
        core.export_hwpx_native().unwrap(),
    ] {
        let reopened = DocumentCore::from_bytes(&bytes).unwrap();
        assert_eq!(retained_fill(&reopened, pi, ci, 0), expected);
    }
}

#[test]
fn cell_gradient_rejects_zone_tables_and_invalid_requests_before_any_mutation() {
    for target_table in [false, true] {
        let (mut core, pi, ci) = fixture();
        core.get_table_mut(0, pi, ci)
            .unwrap()
            .zones
            .push(crate::model::table::TableZone {
                start_col: 0,
                end_col: 1,
                start_row: 0,
                end_row: 1,
                border_fill_id: 1,
            });
        let before = core.export_hwp_with_adapter_snapshot().unwrap();
        assert_eq!(props(&core, pi, ci, 0)["supportsCellLinearGradient"], false);
        let result = if target_table {
            core.set_table_linear_gradient_native(0, pi, ci, &patch(["#ff0000", "#0000ff"]))
        } else {
            core.set_cell_linear_gradient_native(0, pi, ci, 0, &patch(["#ff0000", "#0000ff"]))
        };
        assert!(result.is_err());
        assert_eq!(core.export_hwp_with_adapter_snapshot().unwrap(), before);
    }
    let (mut core, pi, ci) = fixture();
    let before = core.export_hwp_with_adapter_snapshot().unwrap();
    for invalid in [
        r##"{"fillType":"gradient"}"##,
        r##"{"fillType":"gradient","gradient":{"gradientType":1,"angle":0,"colors":["invalid","#000000"]}}"##,
    ] {
        assert!(core
            .set_cell_linear_gradient_native(0, pi, ci, 0, invalid)
            .is_err());
        assert!(core
            .set_table_linear_gradient_native(0, pi, ci, invalid)
            .is_err());
        assert_eq!(core.export_hwp_with_adapter_snapshot().unwrap(), before);
    }
}
