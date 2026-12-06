use crate::document_core::DocumentCore;
use crate::model::style::{
    BorderFill, BorderLineType, Fill, FillType, GradientFill, ImageFill, SolidFill,
};

fn fixture() -> (DocumentCore, usize, usize) {
    let mut core = DocumentCore::new_empty();
    core.create_blank_document_native().unwrap();
    let t: serde_json::Value =
        serde_json::from_str(&core.create_table_native(0, 0, 0, 2, 2).unwrap()).unwrap();
    (
        core,
        t["paraIdx"].as_u64().unwrap() as usize,
        t["controlIdx"].as_u64().unwrap() as usize,
    )
}

fn add(core: &mut DocumentCore, border: BorderFill) -> u16 {
    core.document.doc_info.border_fills.push(border);
    core.document.doc_info.raw_stream_dirty = true;
    core.document.doc_info.border_fills.len() as u16
}

fn source(core: &DocumentCore, pi: usize, ci: usize, cell: usize) -> BorderFill {
    let value: serde_json::Value = serde_json::from_str(
        &core
            .get_cell_own_properties_native(0, pi, ci, cell)
            .unwrap(),
    )
    .unwrap();
    let id = value["borderFillId"].as_u64().unwrap() as usize;
    core.document.doc_info.border_fills[id - 1].clone()
}

#[test]
fn table_border_only_keeps_distinct_cell_brushes_and_only_requested_edge() {
    let (mut core, pi, ci) = fixture();
    let mut solid = BorderFill::default();
    solid.borders[1].line_type = BorderLineType::Dash;
    solid.borders[1].width = 9;
    solid.fill = Fill {
        fill_type: FillType::Solid,
        solid: Some(SolidFill {
            background_color: 0xaabbcc,
            pattern_color: 0xff0000,
            pattern_type: 2,
        }),
        alpha: 55,
        ..Default::default()
    };
    solid.diagonal.diagonal_type = 3;
    solid.diagonal.color = 0x123456;
    solid.attr = 2 << 2;
    let mut pattern = solid.clone();
    pattern.fill.solid.as_mut().unwrap().pattern_color = 0x0000ff;
    pattern.fill.solid.as_mut().unwrap().pattern_type = 3;
    pattern.fill.alpha = 66;
    pattern.three_d = true;
    let mut gradient = solid.clone();
    gradient.fill = Fill {
        fill_type: FillType::Gradient,
        gradient: Some(GradientFill {
            gradient_type: 2,
            angle: 45,
            center_x: 25,
            center_y: 75,
            blur: 23,
            step_center: 12,
            colors: vec![0x0000ff, 0xff0000],
            positions: vec![],
        }),
        alpha: 77,
        ..Default::default()
    };
    let mut image = solid.clone();
    image.fill = Fill {
        fill_type: FillType::Image,
        image: Some(ImageFill {
            bin_data_id: 7,
            brightness: 13,
            contrast: -17,
            effect: 2,
            ..Default::default()
        }),
        alpha: 88,
        ..Default::default()
    };
    let ids = [solid, pattern, gradient, image].map(|b| add(&mut core, b));
    for (cell, id) in core
        .get_table_mut(0, pi, ci)
        .unwrap()
        .cells
        .iter_mut()
        .zip(ids)
    {
        cell.border_fill_id = id;
    }
    let before: Vec<_> = (0..4).map(|i| source(&core, pi, ci, i)).collect();
    core.set_table_properties_native(
        0,
        pi,
        ci,
        r##"{"borderLeft":{"type":3,"width":4,"color":"#aa1144"}}"##,
    )
    .unwrap();
    for (i, old) in before.into_iter().enumerate() {
        let actual = source(&core, pi, ci, i);
        let mut expected = old;
        expected.borders[0].line_type = BorderLineType::Dot;
        expected.borders[0].width = 4;
        expected.borders[0].color = 0x4411aa;
        assert_eq!(
            serde_json::to_value(actual).unwrap(),
            serde_json::to_value(expected).unwrap(),
            "cell {i} must retain every unrequested field"
        );
    }
}

fn empty_border() -> BorderFill {
    let mut border = BorderFill::default();
    for line in &mut border.borders {
        line.line_type = BorderLineType::None;
    }
    border
}

#[test]
fn table_border_each_direction_preserves_zero_none_underlay_and_zones() {
    for (direction, key) in ["borderLeft", "borderRight", "borderTop", "borderBottom"]
        .into_iter()
        .enumerate()
    {
        let (mut core, pi, ci) = fixture();
        let mut underlay = BorderFill::default();
        underlay.fill = Fill {
            fill_type: FillType::Gradient,
            gradient: Some(GradientFill {
                gradient_type: 1,
                colors: vec![0xff, 0xff0000],
                blur: 100,
                step_center: 50,
                ..Default::default()
            }),
            ..Default::default()
        };
        let table_id = add(&mut core, underlay.clone());
        let mut explicit_none = empty_border();
        explicit_none.fill = Fill {
            fill_type: FillType::None,
            solid: Some(SolidFill {
                background_color: u32::MAX,
                pattern_color: 0x123456,
                pattern_type: -1,
            }),
            alpha: 31,
            ..Default::default()
        };
        let none_id = add(&mut core, explicit_none.clone());
        core.set_cell_zone_properties_native(
            0,
            pi,
            ci,
            1,
            0,
            1,
            1,
            r##"{"fillType":"solid","fillColor":"#ccddaa"}"##,
        )
        .unwrap();
        let zones_before = {
            let table = core.get_table_mut(0, pi, ci).unwrap();
            table.border_fill_id = table_id;
            table.cells[0].border_fill_id = 0;
            table.cells[1].border_fill_id = none_id;
            table
                .zones
                .iter()
                .map(|z| {
                    (
                        z.start_row,
                        z.start_col,
                        z.end_row,
                        z.end_col,
                        z.border_fill_id,
                    )
                })
                .collect::<Vec<_>>()
        };
        if direction == 0 {
            emit_fixture(&core, "zero", pi, ci);
        }
        let none_patch =
            serde_json::json!({key:{"type":0,"width":0,"color":"#000000"}}).to_string();
        core.set_table_properties_native(0, pi, ci, &none_patch)
            .unwrap();
        assert_eq!(
            core.get_table_mut(0, pi, ci).unwrap().cells[0].border_fill_id,
            0,
            "canonical absent border must not materialize own0"
        );
        assert_eq!(
            core.get_table_mut(0, pi, ci).unwrap().cells[1].border_fill_id,
            none_id
        );
        let patch = serde_json::json!({key:{"type":3,"width":4,"color":"#aa1144"}}).to_string();
        core.set_table_properties_native(0, pi, ci, &patch).unwrap();
        let zero = source(&core, pi, ci, 0);
        let mut expected_zero = empty_border();
        expected_zero.borders[direction].line_type = BorderLineType::Dot;
        expected_zero.borders[direction].width = 4;
        expected_zero.borders[direction].color = 0x4411aa;
        assert_eq!(
            serde_json::to_value(zero).unwrap(),
            serde_json::to_value(expected_zero).unwrap(),
            "own0 must not acquire table underlay as a cell fill"
        );
        let none = source(&core, pi, ci, 1);
        explicit_none.borders[direction].line_type = BorderLineType::Dot;
        explicit_none.borders[direction].width = 4;
        explicit_none.borders[direction].color = 0x4411aa;
        assert_eq!(
            serde_json::to_value(none).unwrap(),
            serde_json::to_value(explicit_none).unwrap()
        );
        let table = core.get_table_mut(0, pi, ci).unwrap();
        assert_eq!(
            zones_before,
            table
                .zones
                .iter()
                .map(|z| (
                    z.start_row,
                    z.start_col,
                    z.end_row,
                    z.end_col,
                    z.border_fill_id
                ))
                .collect::<Vec<_>>()
        );
        let id = table.border_fill_id;
        assert_eq!(
            serde_json::to_value(&core.document.doc_info.border_fills[id as usize - 1].fill)
                .unwrap(),
            serde_json::to_value(&underlay.fill).unwrap()
        );
        let count = core.document.doc_info.border_fills.len();
        let ids_before: Vec<_> = core
            .get_table_mut(0, pi, ci)
            .unwrap()
            .cells
            .iter()
            .map(|c| c.border_fill_id)
            .collect();
        core.set_table_properties_native(0, pi, ci, &patch).unwrap();
        assert_eq!(
            core.document.doc_info.border_fills.len(),
            count,
            "repeating an equivalent edit must not allocate brushes"
        );
        assert_eq!(
            core.get_table_mut(0, pi, ci)
                .unwrap()
                .cells
                .iter()
                .map(|c| c.border_fill_id)
                .collect::<Vec<_>>(),
            ids_before
        );
    }
}

#[test]
fn table_border_mixed_fill_diagonal_and_reference_keep_legacy_full_apply_policy() {
    for mode in ["none", "diagonal", "reference", "reference-only"] {
        let (mut core, pi, ci) = fixture();
        core.set_table_properties_native(
            0,
            pi,
            ci,
            r##"{"fillType":"solid","fillColor":"#ffeecc"}"##,
        )
        .unwrap();
        core.set_cell_properties_native(
            0,
            pi,
            ci,
            1,
            r##"{"fillType":"solid","fillColor":"#ddbbff"}"##,
        )
        .unwrap();
        let own = source(&core, pi, ci, 1);
        let reference = core.get_table_mut(0, pi, ci).unwrap().cells[1].border_fill_id;
        let before: Vec<_> = core
            .get_table_mut(0, pi, ci)
            .unwrap()
            .cells
            .iter()
            .map(|c| c.border_fill_id)
            .collect();
        let mut patch = serde_json::json!({"borderLeft":{"type":3,"width":4,"color":"#aa1144"}});
        match mode {
            "none" => patch["fillType"] = "none".into(),
            "diagonal" => patch["diagonalLine"] = 2.into(),
            "reference" => patch["borderFillId"] = reference.into(),
            _ => patch = serde_json::json!({"borderFillId":reference}),
        }
        core.set_table_properties_native(0, pi, ci, &patch.to_string())
            .unwrap();
        let table = core.get_table_mut(0, pi, ci).unwrap();
        if mode == "reference-only" {
            assert_eq!(
                table
                    .cells
                    .iter()
                    .map(|c| c.border_fill_id)
                    .collect::<Vec<_>>(),
                before
            );
            continue;
        }
        assert!(
            table
                .cells
                .iter()
                .all(|c| c.border_fill_id == table.border_fill_id),
            "explicit mixed/reference request keeps existing full apply"
        );
        let current = source(&core, pi, ci, 1);
        if mode == "none" {
            assert_eq!(current.fill.fill_type, FillType::None);
        }
        if mode == "reference" {
            assert_eq!(
                current.fill.solid.unwrap().background_color,
                own.fill.solid.unwrap().background_color
            );
        }
        if mode == "diagonal" {
            assert_eq!(current.diagonal.diagonal_type, 2);
        }
    }
}

#[test]
fn table_border_valid_raw_keeps_opaque_hwp_bytes_and_stale_raw_never_wins_over_model() {
    for stale in [false, true] {
        let (mut core, pi, ci) = fixture();
        let mut border = BorderFill::default();
        border.fill = Fill {
            fill_type: FillType::Solid,
            solid: Some(SolidFill {
                background_color: 0xaabbcc,
                pattern_color: 0xff00,
                pattern_type: 2,
            }),
            alpha: 7,
            ..Default::default()
        };
        let mut raw = crate::serializer::doc_info::serialize_border_fill(&border);
        raw.extend_from_slice(&[0xde, 0xad, 0x9d, 0xe2, 0x71, 0xa5]);
        border.raw_data = Some(raw.clone());
        let id = add(&mut core, border);
        core.get_table_mut(0, pi, ci).unwrap().cells[0].border_fill_id = id;
        if !stale {
            emit_fixture(&core, "opaque", pi, ci);
        }
        let mut imported =
            DocumentCore::from_bytes(&core.export_hwp_with_adapter_snapshot().unwrap()).unwrap();
        let id = imported.get_table_mut(0, pi, ci).unwrap().cells[0].border_fill_id;
        let index = id as usize - 1;
        let original_raw = imported.document.doc_info.border_fills[index]
            .raw_data
            .clone()
            .unwrap();
        assert!(original_raw.ends_with(&[0xde, 0xad, 0x9d, 0xe2, 0x71, 0xa5]));
        let mut collision_id = None;
        if stale {
            imported.document.doc_info.border_fills[index].fill.alpha = 123;
        } else {
            // Same desired model/raw bytes, but no parsed/new-record seal. A
            // dedupe hit here would lose the opaque tail at HWP export.
            let mut collision = source(&imported, pi, ci, 0);
            collision.borders[1].line_type = BorderLineType::Dot;
            collision.borders[1].width = 4;
            collision.borders[1].color = 0x4411aa;
            collision.raw_data.as_mut().unwrap()[8..14]
                .copy_from_slice(&[3, 4, 0xaa, 0x11, 0x44, 0]);
            collision_id = Some(add(&mut imported, collision));
        }
        imported
            .set_table_properties_native(
                0,
                pi,
                ci,
                r##"{"borderRight":{"type":3,"width":4,"color":"#aa1144"}}"##,
            )
            .unwrap();
        let current = source(&imported, pi, ci, 0);
        if let Some(collision) = collision_id {
            assert_ne!(
                imported.get_table_mut(0, pi, ci).unwrap().cells[0].border_fill_id,
                collision,
                "a raw-bearing dedupe candidate without valid provenance cannot be reused"
            );
            let seals = &imported
                .document
                .doc_info
                .raw_provenance
                .as_ref()
                .unwrap()
                .record_seals
                .border_fills;
            assert!(!crate::model::raw_provenance::record_raw_permitted(
                Some(seals),
                collision as usize - 1,
                &imported.document.doc_info.border_fills[collision as usize - 1]
            ));
        }
        if stale {
            assert_eq!(current.fill.alpha, 123);
            assert!(
                current.raw_data.is_none(),
                "stale raw cannot be revived by this edit"
            );
            let seal = &imported
                .document
                .doc_info
                .raw_provenance
                .as_ref()
                .unwrap()
                .record_seals
                .border_fills;
            assert!(!crate::model::raw_provenance::record_raw_permitted(
                Some(seal),
                index,
                &imported.document.doc_info.border_fills[index]
            ));
        } else {
            let current_raw = current
                .raw_data
                .as_ref()
                .expect("valid raw border edit retains opaque payload");
            assert_eq!(current_raw.len(), original_raw.len());
            assert_eq!(&current_raw[..8], &original_raw[..8]);
            assert_eq!(&current_raw[14..], &original_raw[14..]);
            assert_eq!(&current_raw[8..14], &[3, 4, 0xaa, 0x11, 0x44, 0x00]);
        }
        let reopened =
            DocumentCore::from_bytes(&imported.export_hwp_with_adapter_snapshot().unwrap())
                .unwrap();
        let actual = source(&reopened, pi, ci, 0);
        assert_eq!(actual.fill.alpha, if stale { 123 } else { 7 });
        if !stale {
            assert_eq!(actual.raw_data, current.raw_data);
        }
    }
}

#[test]
fn table_border_paint_snapshot_and_both_formats_preserve_modeled_brushes() {
    use crate::model::bin_data::{
        BinData, BinDataBytes, BinDataCompression, BinDataContent, BinDataType,
    };
    use base64::Engine;
    let (mut core, pi, ci) = fixture();
    let png = base64::engine::general_purpose::STANDARD.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=").unwrap();
    core.document.bin_data_content.push(BinDataContent {
        id: 1,
        data: BinDataBytes::from_shared(png),
        extension: "png".into(),
    });
    core.document.doc_info.bin_data_list.push(BinData {
        data_type: BinDataType::Embedding,
        compression: BinDataCompression::NoCompress,
        storage_id: 1,
        extension: Some("png".into()),
        ..Default::default()
    });
    let mut solid = BorderFill::default();
    solid.fill = Fill {
        fill_type: FillType::Solid,
        solid: Some(SolidFill {
            background_color: 0xaabbcc,
            pattern_color: 0xff00,
            pattern_type: 2,
        }),
        alpha: 55,
        ..Default::default()
    };
    let mut gradient = solid.clone();
    gradient.fill = Fill {
        fill_type: FillType::Gradient,
        gradient: Some(GradientFill {
            gradient_type: 2,
            angle: 45,
            center_x: 25,
            center_y: 75,
            blur: 23,
            step_center: 12,
            colors: vec![0xff, 0xff0000],
            positions: vec![],
        }),
        alpha: 77,
        ..Default::default()
    };
    let mut image = solid.clone();
    image.fill = Fill {
        fill_type: FillType::Image,
        image: Some(ImageFill {
            bin_data_id: 1,
            brightness: 13,
            contrast: -17,
            ..Default::default()
        }),
        alpha: 88,
        ..Default::default()
    };
    let ids = [solid, gradient, image, empty_border()].map(|b| add(&mut core, b));
    for (cell, id) in core
        .get_table_mut(0, pi, ci)
        .unwrap()
        .cells
        .iter_mut()
        .zip(ids)
    {
        cell.border_fill_id = id;
    }
    core.rebuild_resolved_styles();
    core.recompose_section(0);
    core.paginate_if_needed();
    emit_fixture(&core, "mixed", pi, ci);
    let expected: Vec<_> = (0..4)
        .map(|i| serde_json::to_value(source(&core, pi, ci, i).fill).unwrap())
        .collect();
    // Cross-format normalization belongs to the existing serializer. Compare
    // each format to its own unedited baseline, not to guessed priorities.
    let baselines = [
        core.export_hwp_with_adapter_snapshot().unwrap(),
        core.export_hwpx_native().unwrap(),
    ]
    .map(|bytes| {
        let original = DocumentCore::from_bytes(&bytes).unwrap();
        (0..4)
            .map(|i| serde_json::to_value(source(&original, pi, ci, i).fill).unwrap())
            .collect::<Vec<_>>()
    });
    let svg = core.render_page_svg_native(0).unwrap();
    let before = core.save_snapshot_native();
    core.set_table_properties_native(
        0,
        pi,
        ci,
        r##"{"borderLeft":{"type":3,"width":4,"color":"#aa1144"}}"##,
    )
    .unwrap();
    let changed = core.render_page_svg_native(0).unwrap();
    assert_ne!(changed, svg);
    assert!(changed.contains("#aa1144"));
    for i in 0..4 {
        assert_eq!(
            serde_json::to_value(source(&core, pi, ci, i).fill).unwrap(),
            expected[i]
        );
    }
    for (bytes, baseline) in [
        core.export_hwp_with_adapter_snapshot().unwrap(),
        core.export_hwpx_native().unwrap(),
    ]
    .into_iter()
    .zip(baselines)
    {
        let reopened = DocumentCore::from_bytes(&bytes).unwrap();
        for i in 0..4 {
            assert_eq!(
                serde_json::to_value(source(&reopened, pi, ci, i).fill).unwrap(),
                baseline[i]
            );
        }
        assert!(reopened
            .render_page_svg_native(0)
            .unwrap()
            .contains("#aa1144"));
    }
    let after = core.save_snapshot_native();
    core.restore_snapshot_native(before).unwrap();
    assert_eq!(core.render_page_svg_native(0).unwrap(), svg);
    core.restore_snapshot_native(after).unwrap();
    assert_eq!(core.render_page_svg_native(0).unwrap(), changed);
}

#[test]
fn table_border_dangling_owner_is_not_guessed_or_partially_applied() {
    let (mut core, pi, ci) = fixture();
    core.get_table_mut(0, pi, ci).unwrap().cells[3].border_fill_id = u16::MAX;
    let before = core.export_hwp_with_adapter_snapshot().unwrap();
    let count = core.document.doc_info.border_fills.len();
    assert!(core
        .set_table_properties_native(
            0,
            pi,
            ci,
            r##"{"paddingLeft":123,"borderLeft":{"type":3,"width":4,"color":"#aa1144"}}"##
        )
        .is_err());
    assert_eq!(core.document.doc_info.border_fills.len(), count);
    assert_eq!(core.export_hwp_with_adapter_snapshot().unwrap(), before);
}

/// Optional proof output for the source-WASM contract; never used by product.
fn emit_fixture(core: &DocumentCore, name: &str, pi: usize, ci: usize) {
    let Some(directory) = std::env::var_os("GEULGYEOL_TABLE_BORDER_FIXTURES") else {
        return;
    };
    let directory = std::path::PathBuf::from(directory);
    std::fs::create_dir_all(&directory).unwrap();
    std::fs::write(
        directory.join(format!("{name}.json")),
        serde_json::json!({"section":0,"paragraph":pi,"control":ci}).to_string(),
    )
    .unwrap();
    std::fs::write(
        directory.join(format!("{name}.hwp")),
        core.export_hwp_with_adapter_snapshot().unwrap(),
    )
    .unwrap();
    std::fs::write(
        directory.join(format!("{name}.hwpx")),
        core.export_hwpx_native().unwrap(),
    )
    .unwrap();
}
