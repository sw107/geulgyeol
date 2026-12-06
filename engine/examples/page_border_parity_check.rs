//! Focused synthetic page-border parity contract. No external fixtures.
use rhwp::DocumentCore;
use serde_json::{json, Value};
use std::io::{Cursor, Read, Write};
use std::sync::atomic::{AtomicUsize, Ordering};
static REOPENS: AtomicUsize = AtomicUsize::new(0);
fn reopen(bytes: &[u8]) -> DocumentCore {
    REOPENS.fetch_add(1, Ordering::Relaxed);
    DocumentCore::from_bytes(bytes).unwrap()
}

fn section_xml(bytes: &[u8]) -> String {
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
    let mut text = String::new();
    zip.by_name("Contents/section0.xml")
        .unwrap()
        .read_to_string(&mut text)
        .unwrap();
    text
}

fn omit_even(bytes: &[u8]) -> Vec<u8> {
    let mut source = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
    let mut out = zip::ZipWriter::new(Cursor::new(Vec::new()));
    for i in 0..source.len() {
        let mut file = source.by_index(i).unwrap();
        let mut data = Vec::new();
        file.read_to_end(&mut data).unwrap();
        if file.name() == "Contents/section0.xml" {
            let mut text = String::from_utf8(data).unwrap();
            let start = text.find("<hp:pageBorderFill type=\"EVEN\"").unwrap();
            let end = start
                + text[start..].find("</hp:pageBorderFill>").unwrap()
                + "</hp:pageBorderFill>".len();
            text.replace_range(start..end, "");
            data = text.into_bytes();
        }
        out.start_file(
            file.name(),
            zip::write::SimpleFileOptions::default().compression_method(file.compression()),
        )
        .unwrap();
        out.write_all(&data).unwrap();
    }
    out.finish().unwrap().into_inner()
}

fn absent_vs_explicit_even(source: &DocumentCore) {
    let absent = omit_even(&source.export_hwpx_native().unwrap());
    let mut d = reopen(&absent);
    both_apply_contract(&d);
    let before = d.save_snapshot_native();
    for stage in 0..3 {
        let query: Value =
            serde_json::from_str(&d.get_page_border_fill_variant_native(0, "even").unwrap())
                .unwrap();
        assert_eq!(query["variantPresent"], false);
        assert!(
            d.render_page_svg_native(1)
                .unwrap()
                .contains("fill=\"#334455\""),
            "BOTH+ODD-only HWPX retains BOTH fallback on even page at stage{stage}"
        );
        assert!(
            !section_xml(&d.export_hwpx_native().unwrap()).contains("pageBorderFill type=\"EVEN\""),
            "absent EVEN remains absent in HWPX"
        );
        for bytes in [
            d.export_hwp_with_adapter_snapshot().unwrap(),
            d.export_hwpx_native().unwrap(),
        ] {
            assert!(reopen(&bytes)
                .render_page_svg_native(1)
                .unwrap()
                .contains("fill=\"#334455\""));
        }
        d.set_page_border_fill_native(0, r##"{"pageVariant":"odd","spacingTop":900}"##)
            .unwrap();
        let after = d.save_snapshot_native();
        d.restore_snapshot_native(before).unwrap();
        d.restore_snapshot_native(after).unwrap();
    }
    let mut model = source.document().clone();
    model.sections[0].section_def.extra_page_border_fills[0] = Default::default();
    let canonical = model.sections[0].section_def.clone();
    for p in &mut model.sections[0].paragraphs {
        for c in &mut p.controls {
            if let rhwp::model::control::Control::SectionDef(sd) = c {
                **sd = canonical.clone();
            }
        }
    }
    let mut explicit = DocumentCore::new_empty();
    explicit.set_document(model);
    let bytes = explicit.export_hwpx_native().unwrap();
    assert!(section_xml(&bytes).contains("pageBorderFill type=\"EVEN\""));
    let mut explicit = reopen(&bytes);
    let snapshot = explicit.save_snapshot_native();
    explicit
        .set_page_border_fill_native(0, r##"{"pageVariant":"odd","spacingTop":1200}"##)
        .unwrap();
    let after = explicit.save_snapshot_native();
    for id in [snapshot, after] {
        explicit.restore_snapshot_native(id).unwrap();
        for bytes in [
            explicit.export_hwp_with_adapter_snapshot().unwrap(),
            explicit.export_hwpx_native().unwrap(),
        ] {
            let d = reopen(&bytes);
            assert!(
                !d.render_page_svg_native(1)
                    .unwrap()
                    .contains("fill=\"#334455\""),
                "explicit blank EVEN must override BOTH, not be inferred absent"
            );
        }
    }
}

fn sync_section(model: &mut rhwp::model::document::Document, index: usize) {
    let sd = model.sections[index].section_def.clone();
    for p in &mut model.sections[index].paragraphs {
        for c in &mut p.controls {
            if let rhwp::model::control::Control::SectionDef(ctrl) = c {
                **ctrl = sd.clone();
            }
        }
    }
}

fn both_apply_contract(source: &DocumentCore) {
    let mut d = DocumentCore::new_empty();
    d.set_document(source.document().clone());
    let tail = d.document().sections[0]
        .section_def
        .page_border_fill
        .clone();
    let mut model = d.document().clone();
    model.sections[0]
        .section_def
        .extra_page_border_fills
        .push(tail);
    sync_section(&mut model, 0);
    d.set_document(model);
    let before = d.save_snapshot_native();
    let original = d.export_hwp_with_adapter_snapshot().unwrap();
    let slots = d.document().sections[0]
        .section_def
        .extra_page_border_fills
        .clone();
    for no_op in ["{}", r#"{"pageVariant":"both"}"#] {
        let result: Value =
            serde_json::from_str(&d.set_page_border_fill_native(0, no_op).unwrap()).unwrap();
        assert_eq!(result["changed"], false);
        assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), original);
    }
    let no_op = d.get_page_border_fill_native(0).unwrap();
    let result: Value =
        serde_json::from_str(&d.set_page_border_fill_native(0, &no_op).unwrap()).unwrap();
    assert_eq!(
        result["changed"], false,
        "unchanged BOTH must not replace custom/absent variants"
    );
    assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), original);
    d.set_page_border_fill_native(0, r#"{"pageVariant":"both","spacingTop":1201}"#)
        .unwrap();
    let sd = &d.document().sections[0].section_def;
    for variant in &sd.extra_page_border_fills[..2] {
        assert_eq!(
            serde_json::to_value(variant).unwrap(),
            serde_json::to_value(&sd.page_border_fill).unwrap(),
            "changed BOTH applies resulting setting to each known slot"
        );
        assert!(!variant.is_absent_variant_placeholder);
    }
    assert_eq!(
        serde_json::to_value(&sd.extra_page_border_fills[2..]).unwrap(),
        serde_json::to_value(&slots[2..]).unwrap(),
        "changed BOTH retains unknown tail"
    );
    let after = d.save_snapshot_native();
    for bytes in [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ] {
        let r = reopen(&bytes);
        for variant in ["even", "odd"] {
            let q: Value =
                serde_json::from_str(&r.get_page_border_fill_variant_native(0, variant).unwrap())
                    .unwrap();
            assert_eq!(q["spacingTop"], 1201);
        }
    }
    d.restore_snapshot_native(before).unwrap();
    assert_eq!(
        d.export_hwp_with_adapter_snapshot().unwrap(),
        original,
        "undo restores all original brushes and variants exactly"
    );
    for (restored, original) in d.document().sections[0]
        .section_def
        .extra_page_border_fills
        .iter()
        .zip(&slots)
    {
        assert_eq!(
            restored.is_absent_variant_placeholder, original.is_absent_variant_placeholder,
            "undo restores absence metadata"
        );
    }
    d.restore_snapshot_native(after).unwrap();
    assert_eq!(
        d.document().sections[0].section_def.extra_page_border_fills[0].spacing_top,
        1201
    );
    d.discard_snapshot_native(before);
    d.discard_snapshot_native(after);
}

fn missing_gradient_descriptor(source: &DocumentCore) {
    let mut d = DocumentCore::new_empty();
    d.set_document(source.document().clone());
    d.set_page_border_fill_native(0,r##"{"pageVariant":"both","fillType":"gradient","gradient":{"gradientType":1,"angle":90,"colors":["#ff0000","#0000ff"]}}"##).unwrap();
    let original = d.export_hwp_with_adapter_snapshot().unwrap();
    for request in [
        r#"{"fillType":"gradient"}"#,
        r#"{"pageVariant":"both","fillType":"gradient"}"#,
        r#"{"pageVariant":"odd","fillType":"gradient"}"#,
    ] {
        assert!(
            d.set_page_border_fill_native(0, request).is_err(),
            "missing descriptor remains invalid even on current gradient"
        );
        assert_eq!(
            d.export_hwp_with_adapter_snapshot().unwrap(),
            original,
            "invalid gradient request remains atomic"
        );
    }
    d.set_page_border_fill_native(0, r#"{"pageVariant":"both","fillType":"none"}"#)
        .unwrap();
    let original = d.export_hwp_with_adapter_snapshot().unwrap();
    for request in [
        r#"{"fillType":"gradient","fillType":"none"}"#,
        r#"{"pageVariant":"both","fillType":"gradient","fillType":"none"}"#,
    ] {
        assert!(
            d.set_page_border_fill_native(0, request).is_err(),
            "raw duplicate-kind rejection precedes no-op"
        );
        assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), original);
    }
}

fn source_flags_and_brushes(source: &DocumentCore) {
    use base64::Engine;
    use rhwp::model::{
        bin_data::{BinData, BinDataContent, BinDataType},
        style::{Fill, FillType, GradientFill, ImageFill},
    };
    let mut model = source.document().clone();
    let both_id = model.sections[0]
        .section_def
        .page_border_fill
        .border_fill_id as usize
        - 1;
    let even_id =
        model.sections[0].section_def.extra_page_border_fills[0].border_fill_id as usize - 1;
    model.doc_info.border_fills[both_id].raw_data = None;
    model.doc_info.border_fills[both_id].fill = Fill {
        fill_type: FillType::Image,
        image: Some(ImageFill {
            bin_data_id: 1,
            ..Default::default()
        }),
        ..Default::default()
    };
    let image=base64::engine::general_purpose::STANDARD.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGxkAAAAASUVORK5CYII=").unwrap();
    model.doc_info.bin_data_list.push(BinData {
        attr: 1,
        data_type: BinDataType::Embedding,
        storage_id: 1,
        extension: Some("png".into()),
        ..Default::default()
    });
    model.bin_data_content.push(BinDataContent {
        id: 1,
        data: image.into(),
        extension: "png".into(),
    });
    model.doc_info.border_fills[even_id].raw_data = None;
    model.doc_info.border_fills[even_id].fill = Fill {
        fill_type: FillType::Gradient,
        gradient: Some(GradientFill {
            gradient_type: 2,
            angle: 45,
            center_x: 31,
            center_y: 72,
            blur: 20,
            step_center: 30,
            colors: vec![0xff, 0xff00, 0xff0000],
            positions: vec![0, 40, 100],
        }),
        alpha: 70,
        ..Default::default()
    };
    let sd = &mut model.sections[0].section_def;
    sd.hide_border = false;
    sd.hide_fill = true;
    sd.first_page_border = true;
    sd.first_page_fill = false;
    sd.flags |= 0x0110;
    sd.flags &= !0x0208;
    let tail = sd.page_border_fill.clone();
    sd.extra_page_border_fills.push(tail);
    sync_section(&mut model, 0);
    let mut d = DocumentCore::new_empty();
    d.set_document(model);
    let flags = |d: &DocumentCore| {
        let s = &d.document().sections[0].section_def;
        (
            s.hide_border,
            s.hide_fill,
            s.first_page_border,
            s.first_page_fill,
            s.flags,
        )
    };
    let brushes = |d: &DocumentCore| {
        let s = &d.document().sections[0].section_def;
        json!([
            d.document().doc_info.border_fills[s.page_border_fill.border_fill_id as usize - 1].fill,
            d.document().doc_info.border_fills
                [s.extra_page_border_fills[0].border_fill_id as usize - 1]
                .fill
        ])
    };
    both_apply_contract(&d);
    missing_gradient_descriptor(&d);
    let before_flags = flags(&d);
    let before_brushes = brushes(&d);
    let tail =
        serde_json::to_value(&d.document().sections[0].section_def.extra_page_border_fills[2])
            .unwrap();
    let baseline_hwp = brushes(&reopen(&d.export_hwp_with_adapter_snapshot().unwrap()));
    let baseline_hwpx = brushes(&reopen(&d.export_hwpx_native().unwrap()));
    assert_eq!(
        baseline_hwp, before_brushes,
        "HWP keeps exact imported stop positions"
    );
    assert_eq!(
        baseline_hwpx[1]["gradient"]["positions"],
        json!([]),
        "known baseline HWPX writer omits imported custom stop positions before parity editing"
    );
    d.set_page_border_fill_native(0, r#"{"pageVariant":"odd","spacingBottom":1250}"#)
        .unwrap();
    assert_eq!(
        flags(&d),
        before_flags,
        "unrelated parity edit retains independent first-page flags"
    );
    assert_eq!(
        brushes(&d),
        before_brushes,
        "other parity imported image and complex gradient retained"
    );
    assert_eq!(
        serde_json::to_value(&d.document().sections[0].section_def.extra_page_border_fills[2])
            .unwrap(),
        tail,
        "unknown extra tail not truncated"
    );
    for (bytes, baseline) in [
        (d.export_hwp_with_adapter_snapshot().unwrap(), baseline_hwp),
        (d.export_hwpx_native().unwrap(), baseline_hwpx),
    ] {
        let r = reopen(&bytes);
        assert_eq!(brushes(&r),baseline,"parity editing does not change other brushes relative to each format's pre-edit baseline");
        assert_eq!(flags(&r).0, false);
        assert_eq!(flags(&r).1, true);
        assert_eq!(flags(&r).2, true);
        assert_eq!(flags(&r).3, false);
    }
}

fn distinct_variant_basis(source: &DocumentCore) {
    let mut d = DocumentCore::new_empty();
    d.set_document(source.document().clone());
    d.set_page_border_fill_native(
        0,
        r##"{"pageVariant":"even","basis":"page","spacingLeft":1500,"borderLeft":{"type":1,"width":1,"color":"#776655"}}"##,
    )
    .unwrap();
    for bytes in [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ] {
        let r = reopen(&bytes);
        let even: Value = serde_json::from_str(&r.get_page_info_native(1).unwrap()).unwrap();
        let odd: Value = serde_json::from_str(&r.get_page_info_native(0).unwrap()).unwrap();
        assert!(
            (even["pageBorderLeft"].as_f64().unwrap()
                - (even["marginLeft"].as_f64().unwrap() - 20.0 - 0.5))
                .abs()
                < 0.15,
            "even page basis uses body geometry"
        );
        assert_eq!(
            odd["pageBorderLeft"],
            json!(10.0),
            "odd paper basis remains distinct"
        );
    }
}

fn section_number_boundaries(source: &DocumentCore) {
    for restart in [0, 2] {
        let mut model = source.document().clone();
        model.sections[0].paragraphs.truncate(2);
        let mut second = model.sections[0].clone();
        second.paragraphs.truncate(1);
        second.section_def.page_num = restart;
        model.sections.push(second);
        sync_section(&mut model, 1);
        let mut d = DocumentCore::new_empty();
        d.set_document(model);
        if restart != 0 {
            d.insert_new_number_native(1, 0, 0, restart).unwrap();
        }
        assert_eq!(d.page_count(), 3);
        appearance(&d);
        let last: Value = serde_json::from_str(&d.get_page_info_native(2).unwrap()).unwrap();
        assert_eq!(
            last["pageNumber"],
            if restart == 0 { json!(3) } else { json!(2) },
            "final number carries or restarts independently of physical index"
        );
        for bytes in [
            d.export_hwp_with_adapter_snapshot().unwrap(),
            d.export_hwpx_native().unwrap(),
        ] {
            appearance(&reopen(&bytes));
        }
    }
}

fn pages() -> DocumentCore {
    let mut d = DocumentCore::new_empty();
    d.create_blank_document_native().unwrap();
    d.insert_text_native(0, 0, 0, "PAGE1").unwrap();
    d.insert_page_break_native(0, 0, 5).unwrap();
    d.insert_text_native(0, 1, 0, "PAGE2").unwrap();
    d.insert_page_break_native(0, 1, 5).unwrap();
    d.insert_text_native(0, 2, 0, "PAGE3").unwrap();
    assert_eq!(d.page_count(), 3);
    d
}

fn appearance(d: &DocumentCore) {
    for p in 0..d.page_count() {
        let info: Value = serde_json::from_str(&d.get_page_info_native(p).unwrap()).unwrap();
        let even = info["pageNumber"].as_u64().unwrap() % 2 == 0;
        let expected = if even { "#123456" } else { "#abcdef" };
        let svg = d.render_page_svg_native(p).unwrap();
        assert!(
            svg.contains(if even { "#776655" } else { "#998877" }),
            "selected parity border is rendered"
        );
        assert!(
            svg.contains(&format!("fill=\"{expected}\"")),
            "page{p} uses final displayed number parity: {expected}"
        );
        assert_eq!(
            info["pageBorderLeft"],
            if even { json!(20.0) } else { json!(10.0) },
            "metadata uses the same variant geometry"
        );
    }
}

fn main() {
    let mut d = pages();
    d.set_page_border_fill_native(
        0,
        r##"{"fillType":"solid","fillColor":"#334455","basis":"paper","spacingLeft":300}"##,
    )
    .unwrap();
    let both =
        serde_json::to_value(&d.document().sections[0].section_def.page_border_fill).unwrap();
    let original = d.export_hwp_with_adapter_snapshot().unwrap();
    let before = d.save_snapshot_native();
    d.set_page_border_fill_native(0,r##"{"pageVariant":"odd","fillType":"solid","fillColor":"#abcdef","basis":"paper","spacingLeft":750,"borderLeft":{"type":1,"width":1,"color":"#998877"}}"##).unwrap();
    assert_eq!(
        serde_json::to_value(&d.document().sections[0].section_def.page_border_fill).unwrap(),
        both,
        "odd editing cannot overwrite BOTH"
    );
    let odd =
        serde_json::to_value(&d.document().sections[0].section_def.extra_page_border_fills[1])
            .unwrap();
    d.set_page_border_fill_native(0,r##"{"pageVariant":"even","fillType":"solid","fillColor":"#123456","basis":"paper","spacingLeft":1500,"borderLeft":{"type":1,"width":1,"color":"#776655"}}"##).unwrap();
    assert_eq!(
        serde_json::to_value(&d.document().sections[0].section_def.page_border_fill).unwrap(),
        both,
        "even edit retains BOTH"
    );
    assert_eq!(
        serde_json::to_value(&d.document().sections[0].section_def.extra_page_border_fills[1])
            .unwrap(),
        odd,
        "even edit retains ODD"
    );
    appearance(&d);
    let after = d.save_snapshot_native();
    for bytes in [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ] {
        appearance(&reopen(&bytes));
    }
    d.restore_snapshot_native(before).unwrap();
    assert_eq!(
        d.export_hwp_with_adapter_snapshot().unwrap(),
        original,
        "undo restores exact document"
    );
    d.restore_snapshot_native(after).unwrap();
    appearance(&d);
    absent_vs_explicit_even(&d);
    source_flags_and_brushes(&d);
    both_apply_contract(&d);
    section_number_boundaries(&d);
    distinct_variant_basis(&d);
    d.set_section_def_native(0, "{\"pageNum\":2}").unwrap();
    appearance(&d);
    let no_op = d.export_hwp_with_adapter_snapshot().unwrap();
    d.set_page_border_fill_native(0, "{\"pageVariant\":\"odd\"}")
        .unwrap();
    assert_eq!(
        d.export_hwp_with_adapter_snapshot().unwrap(),
        no_op,
        "selecting a variant alone is not a mutation"
    );
    for request in [r#"{"pageVariant":"invalid"}"#, r#"{"pageVariant":2}"#] {
        assert!(d.set_page_border_fill_native(0, request).is_err());
        assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), no_op);
    }
    println!(
        "{}",
        json!({"synthetic":true,"parity":"passed","reopen":REOPENS.load(Ordering::Relaxed),"snapshotUndoRedo":true,"GUI":false})
    );
}
