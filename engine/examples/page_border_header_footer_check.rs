//! Focused header/footer inclusion geometry/preservation contract; synthetic only.
use rhwp::DocumentCore;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicUsize, Ordering};
static REOPENS: AtomicUsize = AtomicUsize::new(0);
fn q(d: &DocumentCore) -> Value {
    serde_json::from_str(&d.get_page_border_fill_native(0).unwrap()).unwrap()
}
fn apply(d: &mut DocumentCore, v: Value) {
    d.set_page_border_fill_native(0, &v.to_string()).unwrap();
}
fn attrs(tag: &str, key: &str) -> f64 {
    let start = tag.find(&format!("{key}=\"")).unwrap() + key.len() + 2;
    tag[start..].split('"').next().unwrap().parse().unwrap()
}
fn geometry(d: &DocumentCore) -> ([f64; 4], [f64; 4]) {
    let svg = d.render_page_svg_native(0).unwrap();
    let lines: Vec<_> = svg
        .split('<')
        .filter(|s| s.starts_with("line ") && s.contains("stroke=\"#775533\""))
        .collect();
    assert_eq!(lines.len(), 4);
    let bg = svg
        .split('<')
        .find(|s| s.starts_with("rect ") && s.contains("fill=\"#c63412\""))
        .unwrap();
    (
        [
            attrs(lines[0], "x1"),
            attrs(lines[0], "y1"),
            attrs(lines[0], "x2"),
            attrs(lines[1], "y1"),
        ],
        [
            attrs(bg, "x"),
            attrs(bg, "y"),
            attrs(bg, "width"),
            attrs(bg, "height"),
        ],
    )
}
fn close(a: f64, b: f64) {
    assert!((a - b).abs() < 0.02, "actual {a} expected {b}");
}
fn body(d: &DocumentCore) -> Value {
    json!({"count":d.page_count(),"layout":serde_json::from_str::<Value>(&d.get_page_text_layout_native(0).unwrap()).unwrap(),"caret":serde_json::from_str::<Value>(&d.get_cursor_rect_native(0,0,2).unwrap()).unwrap(),"pageDef":serde_json::to_value(&d.document().sections[0].section_def.page_def).unwrap(),"brushes":serde_json::to_value(&d.document().doc_info.border_fills).unwrap()})
}
fn document(with_hf: bool) -> DocumentCore {
    let mut d = DocumentCore::new_empty();
    d.create_blank_document_native().unwrap();
    d.insert_text_native(0, 0, 0, "BODY🙂 unchanged").unwrap();
    let mut model = d.document().clone();
    model.sections[0].section_def.page_def.width = 59528;
    model.sections[0].section_def.page_def.height = 84188;
    model.sections[0].section_def.page_def.margin_top = 3000;
    model.sections[0].section_def.page_def.margin_header = 1200;
    model.sections[0].section_def.page_def.margin_bottom = 1800;
    model.sections[0].section_def.page_def.margin_footer = 600;
    let sd = model.sections[0].section_def.clone();
    for p in &mut model.sections[0].paragraphs {
        for c in &mut p.controls {
            if let rhwp::model::control::Control::SectionDef(s) = c {
                **s = sd.clone();
            }
        }
    }
    d.set_document(model);
    if with_hf {
        for (h, text) in [(true, "HEADER🙂"), (false, "FOOTER😀")] {
            d.create_header_footer_native(0, h, 0).unwrap();
            d.insert_text_in_header_footer_native(0, h, 0, 0, 0, text)
                .unwrap();
        }
    }
    apply(
        &mut d,
        json!({"pageVariant":"both","basis":"page","fillArea":"border","spacingLeft":150,"spacingRight":225,"spacingTop":150,"spacingBottom":300,"fillType":"solid","fillColor":"#c63412","borderLeft":{"type":1,"width":1,"color":"#775533"},"borderRight":{"type":1,"width":1,"color":"#775533"},"borderTop":{"type":1,"width":1,"color":"#775533"},"borderBottom":{"type":1,"width":1,"color":"#775533"}}),
    );
    d
}
fn main() {
    for with_hf in [false, true] {
        let mut d = document(with_hf);
        let before = body(&d);
        let before_svg = d.render_page_svg_native(0).unwrap();
        let snap = d.save_snapshot_native();
        let base = geometry(&d).0;
        close(base[1], 53.5);
        close(base[3], (84188.0 - 600.0 - 1800.0) / 75.0 + 4.0);
        if let Some(dir) = std::env::var_os("GEULGYEOL_BORDER_HF_FIXTURE_DIR") {
            std::fs::write(
                std::path::Path::new(&dir).join(if with_hf {
                    "with-hf.hwpx"
                } else {
                    "empty-hf.hwpx"
                }),
                d.export_hwpx_native().unwrap(),
            )
            .unwrap();
        }
        for (header, footer) in [(true, false), (false, true), (true, true), (false, false)] {
            apply(
                &mut d,
                json!({"pageVariant":"both","headerInside":header,"footerInside":footer}),
            );
            let (b, bg) = geometry(&d);
            close(b[0], base[0]);
            close(b[2], base[2]);
            close(b[1], base[1] - if header { 1200.0 / 75.0 } else { 0.0 });
            close(b[3], base[3] + if footer { 1800.0 / 75.0 } else { 0.0 });
            for (actual, want) in bg.into_iter().zip([b[0], b[1], b[2] - b[0], b[3] - b[1]]) {
                close(actual, want);
            }
            assert_eq!(body(&d), before, "content/layout/caret/brush unchanged");
            assert_eq!(q(&d)["supportsHeaderFooterInclusion"], true);
            let svg = d.render_page_svg_native(0).unwrap();
            let changed = d.save_snapshot_native();
            d.restore_snapshot_native(snap).unwrap();
            assert_eq!(d.render_page_svg_native(0).unwrap(), before_svg);
            d.restore_snapshot_native(changed).unwrap();
            assert_eq!(d.render_page_svg_native(0).unwrap(), svg);
            d.discard_snapshot_native(changed);
            for bytes in [
                d.export_hwp_with_adapter_snapshot().unwrap(),
                d.export_hwpx_native().unwrap(),
            ] {
                let r = DocumentCore::from_bytes(&bytes).unwrap();
                REOPENS.fetch_add(1, Ordering::Relaxed);
                assert_eq!(q(&r)["headerInside"], header);
                assert_eq!(q(&r)["footerInside"], footer);
                assert_eq!(geometry(&r), geometry(&d));
                assert_eq!(r.render_page_svg_native(0).unwrap(), svg);
            }
            let echo = d.get_page_border_fill_native(0).unwrap();
            assert_eq!(
                serde_json::from_str::<Value>(&d.set_page_border_fill_native(0, &echo).unwrap())
                    .unwrap()["changed"],
                false
            );
        }
        d.discard_snapshot_native(snap);
    }
    // Paper borders ignore inclusion; PAGE/PAPER fills stay independent of flags.
    for basis in ["paper", "page"] {
        for area in ["paper", "page", "border"] {
            let mut d = document(false);
            apply(
                &mut d,
                json!({"pageVariant":"both","basis":basis,"fillArea":area}),
            );
            let before = geometry(&d);
            apply(
                &mut d,
                json!({"pageVariant":"both","headerInside":true,"footerInside":true}),
            );
            let after = geometry(&d);
            if basis == "paper" {
                assert_eq!(before, after);
            } else if area != "border" {
                assert_eq!(before.1, after.1);
            }
            if area == "paper" {
                close(after.1[0], 0.0);
                close(after.1[1], 0.0);
                close(after.1[2], 59528.0 / 75.0);
                close(after.1[3], 84188.0 / 75.0);
            }
            if area == "page" {
                close(after.1[1], 56.0);
                close(after.1[3], (84188.0 - 600.0 - 1800.0 - 4200.0) / 75.0);
            }
            for bytes in [
                d.export_hwp_with_adapter_snapshot().unwrap(),
                d.export_hwpx_native().unwrap(),
            ] {
                let r = DocumentCore::from_bytes(&bytes).unwrap();
                REOPENS.fetch_add(1, Ordering::Relaxed);
                assert_eq!(geometry(&r), after);
            }
        }
    }
    // Independent ODD/EVEN references and first-page visibility retain existing contracts.
    let mut d = document(false);
    d.insert_page_break_native(0, 0, 15).unwrap();
    d.insert_text_native(0, 1, 0, "PAGE2").unwrap();
    apply(&mut d, json!({"pageVariant":"even","headerInside":true}));
    apply(&mut d, json!({"pageVariant":"odd","footerInside":true}));
    let even: Value =
        serde_json::from_str(&d.get_page_border_fill_variant_native(0, "even").unwrap()).unwrap();
    let odd: Value =
        serde_json::from_str(&d.get_page_border_fill_variant_native(0, "odd").unwrap()).unwrap();
    assert_eq!(even["headerInside"], true);
    assert_eq!(even["footerInside"], false);
    assert_eq!(odd["headerInside"], false);
    assert_eq!(odd["footerInside"], true);
    let first = d.render_page_svg_native(0).unwrap();
    let second = d.render_page_svg_native(1).unwrap();
    assert_ne!(first, second);
    apply(
        &mut d,
        json!({"pageVariant":"both","applyPage":"firstOnly"}),
    );
    assert_eq!(d.render_page_svg_native(0).unwrap(), first);
    assert!(!d.render_page_svg_native(1).unwrap().contains("#c63412"));
    for bytes in [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ] {
        let r = DocumentCore::from_bytes(&bytes).unwrap();
        REOPENS.fetch_add(1, Ordering::Relaxed);
        assert_eq!(r.render_page_svg_native(0).unwrap(), first);
        assert!(!r.render_page_svg_native(1).unwrap().contains("#c63412"));
    }
    // Metadata-only authoring must not create a brush or an outline on an empty slot.
    let mut d = DocumentCore::new_empty();
    d.create_blank_document_native().unwrap();
    let mut model = d.document().clone();
    model.sections[0]
        .section_def
        .page_border_fill
        .border_fill_id = 0;
    model.sections[0]
        .section_def
        .extra_page_border_fills
        .clear();
    let sd = model.sections[0].section_def.clone();
    for p in &mut model.sections[0].paragraphs {
        for c in &mut p.controls {
            if let rhwp::model::control::Control::SectionDef(s) = c {
                **s = sd.clone();
            }
        }
    }
    let empty_model = model.clone();
    d.set_document(model);
    let brushes = serde_json::to_value(&d.document().doc_info.border_fills).unwrap();
    apply(&mut d, json!({"pageVariant":"both","headerInside":true}));
    assert_eq!(q(&d)["borderFillId"], 0);
    assert_eq!(
        serde_json::to_value(&d.document().doc_info.border_fills).unwrap(),
        brushes
    );
    for patch in [
        json!({"pageVariant":"both","basis":"page","headerInside":true}),
        json!({"pageVariant":"both","basis":"page","spacingTop":100,"footerInside":true}),
        json!({"pageVariant":"both","basis":"page","fillArea":"border","headerInside":true,"footerInside":true}),
    ] {
        d.set_document(empty_model.clone());
        apply(&mut d, patch);
        assert_eq!(
            q(&d)["borderFillId"],
            0,
            "combined page metadata must not create an outline"
        );
        assert_eq!(
            serde_json::to_value(&d.document().doc_info.border_fills).unwrap(),
            brushes
        );
    }
    println!(
        "header/footer normal contract passed; {} HWP/HWPX reopens",
        REOPENS.load(Ordering::Relaxed)
    );
}
