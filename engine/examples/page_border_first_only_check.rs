//! Synthetic first-page visibility authoring contract; no external fixtures.
use rhwp::DocumentCore;
use serde_json::{json, Value};
use std::io::{Cursor, Read, Write};
use std::sync::atomic::{AtomicUsize, Ordering};
static REOPENS: AtomicUsize = AtomicUsize::new(0);
fn reopen(bytes: &[u8]) -> DocumentCore {
    REOPENS.fetch_add(1, Ordering::Relaxed);
    DocumentCore::from_bytes(bytes).unwrap()
}
fn sync(model: &mut rhwp::model::document::Document, i: usize) {
    let sd = model.sections[i].section_def.clone();
    for p in &mut model.sections[i].paragraphs {
        for c in &mut p.controls {
            if let rhwp::model::control::Control::SectionDef(ctrl) = c {
                **ctrl = sd.clone();
            }
        }
    }
}
fn copy(source: &DocumentCore) -> DocumentCore {
    let mut d = DocumentCore::new_empty();
    d.set_document(source.document().clone());
    d
}
fn xml(bytes: &[u8]) -> String {
    let mut z = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
    let mut s = String::new();
    z.by_name("Contents/section0.xml")
        .unwrap()
        .read_to_string(&mut s)
        .unwrap();
    s
}
fn legacy_alias(bytes: &[u8]) -> Vec<u8> {
    let mut z = zip::ZipArchive::new(Cursor::new(bytes)).unwrap();
    let mut out = zip::ZipWriter::new(Cursor::new(Vec::new()));
    for i in 0..z.len() {
        let mut f = z.by_index(i).unwrap();
        let mut b = Vec::new();
        f.read_to_end(&mut b).unwrap();
        if f.name().ends_with(".xml") {
            b = String::from_utf8(b)
                .unwrap()
                .replace("HIDE_FIRST", "HIDE_ALL")
                .into_bytes();
        }
        out.start_file(
            f.name(),
            zip::write::SimpleFileOptions::default().compression_method(f.compression()),
        )
        .unwrap();
        out.write_all(&b).unwrap();
    }
    out.finish().unwrap().into_inner()
}
fn query(d: &DocumentCore) -> Value {
    serde_json::from_str(&d.get_page_border_fill_native(0).unwrap()).unwrap()
}
fn pages() -> DocumentCore {
    let mut d = DocumentCore::new_empty();
    d.create_blank_document_native().unwrap();
    d.insert_text_native(0, 0, 0, "PAGE1").unwrap();
    d.insert_page_break_native(0, 0, 5).unwrap();
    d.insert_text_native(0, 1, 0, "PAGE2").unwrap();
    d.insert_page_break_native(0, 1, 5).unwrap();
    d.insert_text_native(0, 2, 0, "PAGE3").unwrap();
    d.set_page_border_fill_native(0,r##"{"pageVariant":"both","fillType":"solid","fillColor":"#c63412","borderLeft":{"type":1,"width":1,"color":"#775533"}}"##).unwrap();
    d
}
fn visible(d: &DocumentCore, want: &[bool]) {
    assert_eq!(d.page_count() as usize, want.len());
    for (p, want) in want.iter().enumerate() {
        let svg = d.render_page_svg_native(p as u32).unwrap();
        assert_eq!(
            svg.contains("fill=\"#c63412\""),
            *want,
            "background physicalpage{p}"
        );
        assert_eq!(
            svg.contains("stroke=\"#775533\""),
            *want,
            "border physicalpage{p}"
        );
    }
}
fn roundtrips(d: &DocumentCore, want: &[bool], mode: &str) {
    for data in [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ] {
        let r = reopen(&data);
        visible(&r, want);
        assert_eq!(query(&r)["applyPage"], mode);
    }
}
fn sections(source: &DocumentCore) {
    for variant in ["both", "even", "odd"] {
        for (mode, want) in [
            ("firstOnly", vec![true, false, true, false]),
            ("exceptFirst", vec![false, true, false, true]),
            ("all", vec![true, true, true, true]),
        ] {
            let mut model = source.document().clone();
            model.sections[0].paragraphs.truncate(2);
            model.sections.push(model.sections[0].clone());
            sync(&mut model, 0);
            sync(&mut model, 1);
            let mut d = DocumentCore::new_empty();
            d.set_document(model);
            d.insert_new_number_native(0, 0, 0, 2).unwrap();
            d.insert_new_number_native(1, 0, 0, 8).unwrap();
            d.insert_new_number_native(1, 1, 0, 1).unwrap();
            for i in [0, 1] {
                d.set_page_border_fill_native(
                    i,
                    &json!({"pageVariant":variant,"applyPage":mode}).to_string(),
                )
                .unwrap();
            }
            let info: Value = serde_json::from_str(&d.get_page_info_native(2).unwrap()).unwrap();
            assert_eq!(info["pageNumber"], 8);
            let later: Value = serde_json::from_str(&d.get_page_info_native(3).unwrap()).unwrap();
            assert_eq!(later["pageNumber"], 1);
            visible(&d, &want);
            roundtrips(&d, &want, mode);
            if variant == "both" && mode == "firstOnly" {
                if let Some(dir) = std::env::var_os("GEULGYEOL_FIRST_ONLY_FIXTURE_DIR") {
                    std::fs::write(
                        std::path::Path::new(&dir).join("section-first.hwpx"),
                        d.export_hwpx_native().unwrap(),
                    )
                    .unwrap();
                }
            }
        }
    }
}
fn preserve(source: &DocumentCore) {
    for variant in ["both", "even", "odd"] {
        let mut d = copy(source);
        d.set_page_border_fill_native(0, r#"{"pageVariant":"even","spacingLeft":500}"#)
            .unwrap();
        d.set_page_border_fill_native(0, r#"{"pageVariant":"odd","spacingLeft":700}"#)
            .unwrap();
        let mut model = d.document().clone();
        let mut tail = model.sections[0].section_def.page_border_fill.clone();
        tail.attr |= 1 << 16;
        model.sections[0]
            .section_def
            .extra_page_border_fills
            .push(tail);
        sync(&mut model, 0);
        d.set_document(model);
        let sd = d.document().sections[0].section_def.clone();
        let brushes = serde_json::to_value(&d.document().doc_info.border_fills).unwrap();
        let original = d.export_hwp_with_adapter_snapshot().unwrap();
        let before = d.save_snapshot_native();
        let full = d.get_page_border_fill_variant_native(0, variant).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&d.set_page_border_fill_native(0, &full).unwrap())
                .unwrap()["changed"],
            false
        );
        assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), original);
        d.set_page_border_fill_native(
            0,
            &json!({"pageVariant":variant,"applyPage":"firstOnly"}).to_string(),
        )
        .unwrap();
        assert_eq!(
            serde_json::to_value(&d.document().doc_info.border_fills).unwrap(),
            brushes,
            "visibility-only never allocates or changes brushes"
        );
        let after = d.save_snapshot_native();
        let changed = &d.document().sections[0].section_def;
        assert_eq!(
            serde_json::to_value(&changed.extra_page_border_fills[2]).unwrap(),
            serde_json::to_value(&sd.extra_page_border_fills[2]).unwrap()
        );
        assert_eq!(
            serde_json::to_value(&changed.page_border_fill).unwrap(),
            serde_json::to_value(&sd.page_border_fill).unwrap(),
            "visibility-only preserves BOTH brush"
        );
        assert_eq!(
            serde_json::to_value(&changed.extra_page_border_fills).unwrap(),
            serde_json::to_value(&sd.extra_page_border_fills).unwrap(),
            "visibility-only preserves every variant/tail"
        );
        d.restore_snapshot_native(before).unwrap();
        assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), original);
        let mut echo: Value =
            serde_json::from_str(&d.get_page_border_fill_variant_native(0, variant).unwrap())
                .unwrap();
        echo["applyPage"] = json!("exceptFirst");
        d.set_page_border_fill_native(0, &echo.to_string()).unwrap();
        assert_eq!(
            serde_json::to_value(&d.document().sections[0].section_def.extra_page_border_fills)
                .unwrap(),
            serde_json::to_value(&sd.extra_page_border_fills).unwrap(),
            "full same-style echo plus visibility keeps variants"
        );
        echo["hideBorder"] = json!(true);
        echo["hideFill"] = json!(true);
        echo["applyPage"] = json!("firstOnly");
        d.set_page_border_fill_native(0, &echo.to_string()).unwrap();
        assert_eq!(
            query(&d)["applyPage"],
            "firstOnly",
            "old hide flags in a full-form echo do not defeat selected visibility"
        );

        d.restore_snapshot_native(after).unwrap();
        visible(&d, &[true, false, false]);
        if variant == "both" {
            let undo = d.save_snapshot_native();
            let original = d.export_hwp_with_adapter_snapshot().unwrap();
            d.set_page_border_fill_native(
                0,
                r#"{"pageVariant":"both","applyPage":"exceptFirst","spacingTop":1234}"#,
            )
            .unwrap();
            let sd = &d.document().sections[0].section_def;
            for pbf in &sd.extra_page_border_fills[..2] {
                assert_eq!(
                    serde_json::to_value(pbf).unwrap(),
                    serde_json::to_value(&sd.page_border_fill).unwrap(),
                    "combined BOTH style+visibility retains A"
                );
            }
            roundtrips(&d, &[false, true, true], "exceptFirst");
            d.restore_snapshot_native(undo).unwrap();
            assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), original);
        } else {
            let undo = d.save_snapshot_native();
            let original = d.export_hwp_with_adapter_snapshot().unwrap();
            let sd = d.document().sections[0].section_def.clone();
            d.set_page_border_fill_native(
                0,
                &json!({"pageVariant":variant,"applyPage":"exceptFirst","spacingTop":1235})
                    .to_string(),
            )
            .unwrap();
            let changed = &d.document().sections[0].section_def;
            assert_eq!(
                serde_json::to_value(&changed.page_border_fill).unwrap(),
                serde_json::to_value(&sd.page_border_fill).unwrap()
            );
            let other = if variant == "even" { 1 } else { 0 };
            assert_eq!(
                serde_json::to_value(&changed.extra_page_border_fills[other]).unwrap(),
                serde_json::to_value(&sd.extra_page_border_fills[other]).unwrap()
            );
            roundtrips(&d, &[false, true, true], "exceptFirst");
            d.restore_snapshot_native(undo).unwrap();
            assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), original);
        }
    }
    for variant in ["even", "odd"] {
        let mut d = copy(source);
        let mut model = d.document().clone();
        model.sections[0]
            .section_def
            .extra_page_border_fills
            .clear();
        sync(&mut model, 0);
        d.set_document(model);
        let before: Value =
            serde_json::from_str(&d.get_page_border_fill_variant_native(0, variant).unwrap())
                .unwrap();
        assert_eq!(before["variantPresent"], false);
        d.set_page_border_fill_native(
            0,
            &json!({"pageVariant":variant,"applyPage":"firstOnly"}).to_string(),
        )
        .unwrap();
        let after: Value =
            serde_json::from_str(&d.get_page_border_fill_variant_native(0, variant).unwrap())
                .unwrap();
        assert_eq!(
            after["variantPresent"], false,
            "visibility-only does not create absent target"
        );
        visible(&d, &[true, false, false]);
    }
}
fn mixed_and_controls(source: &DocumentCore) {
    let mut d = copy(source);
    let mut model = d.document().clone();
    let sd = &mut model.sections[0].section_def;
    sd.hide_border = false;
    sd.hide_fill = true;
    sd.first_page_border = true;
    sd.first_page_fill = false;
    sd.flags |= 0x0110;
    sd.flags &= !0x0208;
    sync(&mut model, 0);
    d.set_document(model);
    assert_eq!(query(&d)["applyPage"], "mixed");
    let before = d.export_hwp_with_adapter_snapshot().unwrap();
    let full = d.get_page_border_fill_native(0).unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&d.set_page_border_fill_native(0, &full).unwrap()).unwrap()
            ["changed"],
        false
    );
    assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), before);
    d.set_page_border_fill_native(0, r#"{"pageVariant":"odd","spacingTop":900}"#)
        .unwrap();
    for data in [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ] {
        let r = reopen(&data);
        assert_eq!(query(&r)["applyPage"], "mixed");
        assert_eq!(query(&r)["firstPageBorder"], true);
        assert_eq!(query(&r)["hideFill"], true);
    }
    let mut d = copy(source);
    d.set_page_border_fill_native(0, r#"{"pageVariant":"both","applyPage":"exceptFirst"}"#)
        .unwrap();
    let modern = d.export_hwpx_native().unwrap();
    assert!(xml(&modern).contains("border=\"HIDE_FIRST\""));
    assert!(!xml(&modern).contains("HIDE_ALL"));
    let r = reopen(&legacy_alias(&modern));
    visible(&r, &[false, true, true]);
    assert_eq!(query(&r)["applyPage"], "exceptFirst");
    let mut d = copy(source);
    d.set_page_hide_native(0, 1, false, false, false, true, false, false)
        .unwrap();
    d.set_page_border_fill_native(0, r#"{"pageVariant":"both","applyPage":"exceptFirst"}"#)
        .unwrap();
    let source = d.export_hwp_with_adapter_snapshot().unwrap();
    for p in 0..3 {
        let svg = d.render_page_svg_native(p).unwrap();
        assert_eq!(svg.contains("fill=\"#c63412\""), p != 0);
        assert_eq!(svg.contains("stroke=\"#775533\""), p == 2);
    }
    assert_eq!(
        d.export_hwp_with_adapter_snapshot().unwrap(),
        source,
        "render projection is read-only"
    );
    for data in [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ] {
        let r = reopen(&data);
        for p in 0..3 {
            let svg = r.render_page_svg_native(p).unwrap();
            assert_eq!(svg.contains("fill=\"#c63412\""), p != 0);
            assert_eq!(svg.contains("stroke=\"#775533\""), p == 2);
        }
    }

    for request in [
        r#"{"pageVariant":"both","applyPage":"invalid"}"#,
        r#"{"applyPage":2}"#,
        r#"{"pageVariant":"both","applyPage":"firstOnly","hideBorder":2}"#,
        r#"{"pageVariant":"both","applyPage":"firstOnly","fillType":"gradient"}"#,
        r#"{"applyPage":"firstOnly","fillType":"gradient","fillType":"none"}"#,
    ] {
        assert!(d.set_page_border_fill_native(0, request).is_err());
        assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), source);
    }
}
fn placeholder_and_complex(source: &DocumentCore) {
    use rhwp::model::style::{Fill, FillType, GradientFill};
    let mut model = source.document().clone();
    model.sections[0].section_def.extra_page_border_fills[0].is_absent_variant_placeholder = true;
    sync(&mut model, 0);
    let mut d = DocumentCore::new_empty();
    d.set_document(model);
    let mut d = reopen(&d.export_hwpx_native().unwrap());
    let original = d.document().clone();
    let snapshot = d.save_snapshot_native();
    let mut request: Value =
        serde_json::from_str(&d.get_page_border_fill_variant_native(0, "even").unwrap()).unwrap();
    assert_eq!(request["variantPresent"], false);
    request["applyPage"] = json!("firstOnly");
    d.set_page_border_fill_native(0, &request.to_string())
        .unwrap();
    assert!(
        d.document().sections[0].section_def.extra_page_border_fills[0]
            .is_absent_variant_placeholder
    );
    assert_eq!(
        serde_json::to_value(&d.document().sections[0].section_def.extra_page_border_fills)
            .unwrap(),
        serde_json::to_value(&original.sections[0].section_def.extra_page_border_fills).unwrap()
    );
    assert_eq!(
        d.document().doc_info.border_fills.len(),
        original.doc_info.border_fills.len()
    );
    roundtrips(&d, &[true, false, false], "firstOnly");
    let after = d.save_snapshot_native();
    d.restore_snapshot_native(snapshot).unwrap();
    assert!(
        d.document().sections[0].section_def.extra_page_border_fills[0]
            .is_absent_variant_placeholder
    );
    d.restore_snapshot_native(after).unwrap();
    assert!(
        d.document().sections[0].section_def.extra_page_border_fills[0]
            .is_absent_variant_placeholder
    );
    let mut model = source.document().clone();
    let id = model.sections[0]
        .section_def
        .page_border_fill
        .border_fill_id as usize
        - 1;
    model.doc_info.border_fills[id].raw_data = None;
    model.doc_info.border_fills[id].fill = Fill {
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
    let mut d = DocumentCore::new_empty();
    d.set_document(model);
    let brushes = serde_json::to_value(&d.document().doc_info.border_fills).unwrap();
    let mut echo = query(&d);
    echo["applyPage"] = json!("firstOnly");
    d.set_page_border_fill_native(0, &echo.to_string()).unwrap();
    assert_eq!(serde_json::to_value(&d.document().doc_info.border_fills).unwrap(),brushes,"read-only complex gradient echo plus visibility must bypass authoring and preserve every brush");
    assert_eq!(query(&d)["applyPage"], "firstOnly");
    // A contradictory same-axis hide+first state has no single HWPX enum value.
    // Preserve it in memory/HWP and compare each HWPX reopen to its own baseline.
    let mut model = source.document().clone();
    let sd = &mut model.sections[0].section_def;
    sd.hide_border = true;
    sd.first_page_border = true;
    sd.flags |= 0x0108;
    sync(&mut model, 0);
    let mut d = DocumentCore::new_empty();
    d.set_document(model);
    let baseline = query(&reopen(&d.export_hwpx_native().unwrap()));
    d.set_page_border_fill_native(0, r#"{"pageVariant":"odd","spacingTop":901}"#)
        .unwrap();
    assert_eq!(query(&d)["firstPageBorder"], true);
    assert_eq!(query(&d)["hideBorder"], true);
    let hwp = query(&reopen(&d.export_hwp_with_adapter_snapshot().unwrap()));
    assert_eq!(hwp["firstPageBorder"], true);
    assert_eq!(hwp["hideBorder"], true);
    let hwpx = query(&reopen(&d.export_hwpx_native().unwrap()));
    for key in [
        "firstPageBorder",
        "firstPageFill",
        "hideBorder",
        "hideFill",
        "applyPage",
    ] {
        assert_eq!(
            hwpx[key], baseline[key],
            "unsupported same-axis flags keep existing format baseline"
        );
    }
}
fn main() {
    let mut d = pages();
    assert_eq!(
        query(&d)["supportsFirstPageOnly"],
        true,
        "engine must advertise supported first-only API, not UI alone"
    );
    let before = d.save_snapshot_native();
    let bytes = d.export_hwp_with_adapter_snapshot().unwrap();
    d.set_page_border_fill_native(0, r#"{"pageVariant":"both","applyPage":"firstOnly"}"#)
        .unwrap();
    assert_eq!(query(&d)["firstPageBorder"], true);
    assert_eq!(query(&d)["firstPageFill"], true);
    assert_eq!(query(&d)["hideBorder"], false);
    assert_eq!(query(&d)["hideFill"], false);
    visible(&d, &[true, false, false]);
    let after = d.save_snapshot_native();

    for data in [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ] {
        let r = reopen(&data);
        visible(&r, &[true, false, false]);
        assert_eq!(query(&r)["applyPage"], "firstOnly");
    }
    d.restore_snapshot_native(before).unwrap();
    assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), bytes);
    visible(&d, &[true, true, true]);
    d.restore_snapshot_native(after).unwrap();
    visible(&d, &[true, false, false]);
    d.insert_new_number_native(0, 1, 0, 1).unwrap();
    visible(&d, &[true, false, false]);
    d.set_page_border_fill_native(0, r#"{"pageVariant":"both","applyPage":"exceptFirst"}"#)
        .unwrap();
    visible(&d, &[false, true, true]);
    roundtrips(&d, &[false, true, true], "exceptFirst");
    d.set_page_border_fill_native(0, r#"{"pageVariant":"both","applyPage":"all"}"#)
        .unwrap();
    visible(&d, &[true, true, true]);
    roundtrips(&d, &[true, true, true], "all");
    sections(&d);
    preserve(&d);
    mixed_and_controls(&d);
    placeholder_and_complex(&d);
    println!(
        "{}",
        json!({"synthetic":true,"firstOnly":"passed","reopens":REOPENS.load(Ordering::Relaxed),"GUI":false})
    );
}
