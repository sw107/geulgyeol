//! Synthetic endnote number rendering/roundtrip contract; no external documents.
use rhwp::{
    renderer::render_tree::{RenderNode, RenderNodeType},
    DocumentCore,
};
use serde_json::{json, Value};

fn body_note_runs(
    node: &RenderNode,
    para: usize,
    style_count: usize,
    out: &mut Vec<(String, usize, bool)>,
) {
    if let RenderNodeType::TextRun(run) = &node.node_type {
        if run.para_index == Some(para) {
            assert!(
                run.char_shape_id
                    .is_none_or(|id| (id as usize) < style_count),
                "render-only style IDs must not escape as document style references"
            );
            if let Some(start) = run.char_start {
                out.push((run.text.clone(), start, run.style.superscript));
            }
        }
    }
    for child in &node.children {
        body_note_runs(child, para, style_count, out);
    }
}

fn note_number_small(d: &DocumentCore, marker: &str, small: bool) {
    let tree = d.build_page_render_tree(0).unwrap();
    let mut runs = Vec::new();
    body_note_runs(
        &tree.root,
        d.document().sections[0].paragraphs.len(),
        d.document().doc_info.char_shapes.len(),
        &mut runs,
    );
    assert!(!runs.is_empty(), "synthetic endnote must be rendered");
    let mut checked = 0;
    for (text, start, superscript) in runs {
        for (offset, ch) in text.chars().enumerate() {
            let index = start + offset;
            if index < marker.chars().count() {
                assert_eq!(
                    Some(ch),
                    marker.chars().nth(index),
                    "number prefix is exact"
                );
                assert_eq!(superscript, small, "only note content number changes size");
                if !ch.is_whitespace() {
                    checked += 1;
                }
            } else {
                assert!(!superscript, "space and note text stay normal");
            }
        }
    }
    assert_eq!(
        checked,
        marker.chars().filter(|c| !c.is_whitespace()).count()
    );
}

fn body_runs(d: &DocumentCore) -> Value {
    fn collect(node: &RenderNode, result: &mut Vec<Value>) {
        if let RenderNodeType::TextRun(run) = &node.node_type {
            if run.para_index == Some(0) {
                result.push(json!([
                    run.text,
                    run.style,
                    node.bbox,
                    run.baseline,
                    run.char_start
                ]));
            }
        }
        for child in &node.children {
            collect(child, result);
        }
    }
    let mut result = Vec::new();
    collect(&d.build_page_render_tree(0).unwrap().root, &mut result);
    json!(result)
}

fn model_text_styles(d: &DocumentCore) -> Value {
    let paragraphs: Vec<_> = d.document().sections[0]
        .paragraphs
        .iter()
        .map(|p| {
            let notes: Vec<_> = p
                .controls
                .iter()
                .filter_map(|c| match c {
                    rhwp::model::control::Control::Endnote(n) => Some(
                        n.paragraphs
                            .iter()
                            .map(|p| {
                                json!([p.text, p.char_offsets, format!("{:?}", p.char_shapes)])
                            })
                            .collect::<Vec<_>>(),
                    ),
                    _ => None,
                })
                .collect();
            json!([
                p.text,
                p.char_offsets,
                format!("{:?}", p.char_shapes),
                notes
            ])
        })
        .collect();
    json!([
        paragraphs,
        format!("{:?}", d.document().doc_info.char_shapes)
    ])
}

fn svg_attr(svg: &str, glyph: &str, attr: &str) -> f64 {
    let line = svg
        .lines()
        .find(|l| l.contains(&format!(">{glyph}</text>")))
        .expect("visible glyph");
    line.split(&format!("{attr}=\""))
        .nth(1)
        .unwrap()
        .split('"')
        .next()
        .unwrap()
        .parse()
        .unwrap()
}

fn long_note_keeps_text() {
    let mut d = DocumentCore::new_empty();
    d.create_blank_document_native().unwrap();
    d.insert_text_native(0, 0, 0, "LONG_BODY").unwrap();
    let n: Value = serde_json::from_str(&d.insert_endnote_native(0, 0, 4).unwrap()).unwrap();
    let text = "LONG_😀한 ".repeat(400);
    d.insert_text_in_footnote_native(
        0,
        n["paraIdx"].as_u64().unwrap() as usize,
        n["controlIdx"].as_u64().unwrap() as usize,
        0,
        0,
        &text,
    )
    .unwrap();
    for small in [false, true] {
        d.apply_endnote_shape_native(0, &json!({"numberCodeSuperscript":small}).to_string())
            .unwrap();
        let mut chars = std::collections::BTreeMap::new();
        for page in 0..d.page_count() {
            let tree = d.build_page_render_tree(page).unwrap();
            let mut runs = Vec::new();
            body_note_runs(
                &tree.root,
                d.document().sections[0].paragraphs.len(),
                d.document().doc_info.char_shapes.len(),
                &mut runs,
            );
            for (text, start, _) in runs {
                for (i, c) in text.chars().enumerate() {
                    if !c.is_whitespace() {
                        assert!(
                            chars.insert(start + i, c).is_none(),
                            "note character rendered twice"
                        );
                    }
                }
            }
        }
        let rendered: String = chars.values().collect();
        let expected: String = format!("1) {text}")
            .chars()
            .filter(|c| !c.is_whitespace())
            .collect();
        assert_eq!(
            rendered, expected,
            "all note text survives line/page fragments"
        );
    }
}

fn multiple_source_sections() {
    fn section(label: &str, small: bool, placement: &str) -> rhwp::model::document::Document {
        let mut d = DocumentCore::new_empty();
        d.create_blank_document_native().unwrap();
        d.insert_text_native(0, 0, 0, &format!("BODY_{label}"))
            .unwrap();
        let n: Value = serde_json::from_str(&d.insert_endnote_native(0, 0, 4).unwrap()).unwrap();
        d.insert_text_in_footnote_native(
            0,
            n["paraIdx"].as_u64().unwrap() as usize,
            n["controlIdx"].as_u64().unwrap() as usize,
            0,
            0,
            &format!("NOTE_{label}"),
        )
        .unwrap();
        d.apply_endnote_shape_native(
            0,
            &json!({"numberCodeSuperscript":small,"placement":placement}).to_string(),
        )
        .unwrap();
        d.document().clone()
    }
    fn verify(d: &DocumentCore) {
        fn collect(
            node: &RenderNode,
            groups: &mut std::collections::BTreeMap<(usize, usize), Vec<(usize, char, bool)>>,
        ) {
            if let RenderNodeType::TextRun(run) = &node.node_type {
                if let (Some(s), Some(p), Some(c)) =
                    (run.section_index, run.para_index, run.char_start)
                {
                    groups.entry((s, p)).or_default().extend(
                        run.text
                            .chars()
                            .enumerate()
                            .map(|(i, ch)| (c + i, ch, run.style.superscript)),
                    );
                }
            }
            for child in &node.children {
                collect(child, groups);
            }
        }
        let mut groups = std::collections::BTreeMap::new();
        for page in 0..d.page_count() {
            collect(&d.build_page_render_tree(page).unwrap().root, &mut groups);
        }
        let mut found = 0;
        for values in groups.values_mut() {
            values.sort_by_key(|v| v.0);
            let text: String = values.iter().map(|v| v.1).collect();
            if text.contains("NOTE_A") || text.contains("NOTE_B") {
                let small = text.contains("NOTE_A");
                for (index, _, sup) in values.iter().filter(|v| v.0 < 2) {
                    assert_eq!(
                        *sup, small,
                        "original source section flag must select note {text} glyph {index}"
                    );
                }
                found += 1;
            }
        }
        assert_eq!(found, 2, "both source-section notes are rendered");
    }
    for placement in ["documentEnd", "sectionEnd"] {
        let mut model = section("A", true, placement);
        model
            .sections
            .extend(section("B", false, placement).sections);
        let mut d = DocumentCore::new_empty();
        d.set_document(model);
        verify(&d);
        for bytes in [
            d.export_hwp_with_adapter_snapshot().unwrap(),
            d.export_hwpx_native().unwrap(),
        ] {
            verify(&DocumentCore::from_bytes(&bytes).unwrap());
        }
    }
}

fn main() {
    let mut d = DocumentCore::new_empty();
    d.create_blank_document_native().unwrap();
    d.insert_text_native(0, 0, 0, "BODY_ENDNOTE").unwrap();
    let inserted: Value = serde_json::from_str(&d.insert_endnote_native(0, 0, 4).unwrap()).unwrap();
    let p = inserted["paraIdx"].as_u64().unwrap() as usize;
    let ci = inserted["controlIdx"].as_u64().unwrap() as usize;
    d.insert_text_in_footnote_native(0, p, ci, 0, 0, "note_TEXT😀")
        .unwrap();
    d.apply_endnote_shape_native(0, "{\"numberCodeSuperscript\":false}")
        .unwrap();
    let normal = d.render_page_svg_native(0).unwrap();
    let model = model_text_styles(&d);
    let body = body_runs(&d);
    note_number_small(&d, "1)", false);
    let before = d.save_snapshot_native();
    d.apply_endnote_shape_native(0, "{\"numberCodeSuperscript\":true}")
        .unwrap();
    let stored_before_render = d.export_hwp_with_adapter_snapshot().unwrap();
    note_number_small(&d, "1)", true);
    assert_eq!(
        stored_before_render,
        d.export_hwp_with_adapter_snapshot().unwrap(),
        "render projection cannot change serialized document"
    );
    assert_eq!(
        model_text_styles(&d),
        model,
        "text/UTF16 offsets/source styles unchanged"
    );
    assert_eq!(
        body_runs(&d),
        body,
        "body text and reference marker geometry/style unchanged"
    );
    assert_ne!(d.render_page_svg_native(0).unwrap(), normal);
    let small_svg = d.render_page_svg_native(0).unwrap();
    let size = svg_attr(&normal, "1", "font-size");
    assert!(
        (svg_attr(&small_svg, "1", "font-size") - size * 0.7).abs() < 1e-9,
        "actual rendered number size"
    );
    assert!(
        (svg_attr(&small_svg, "1", "y") - (svg_attr(&normal, "1", "y") - size * 0.3)).abs() < 1e-9,
        "actual superscript baseline"
    );
    for attr in ["font-size", "y"] {
        assert_eq!(
            svg_attr(&small_svg, "n", attr),
            svg_attr(&normal, "n", attr),
            "note body size/baseline unchanged"
        );
    }
    let after = d.save_snapshot_native();
    for (format, bytes) in [
        ("hwp", d.export_hwp_with_adapter_snapshot().unwrap()),
        ("hwpx", d.export_hwpx_native().unwrap()),
    ] {
        let reopened = DocumentCore::from_bytes(&bytes).unwrap();
        let shape: Value =
            serde_json::from_str(&reopened.get_endnote_shape_native(0).unwrap()).unwrap();
        assert_eq!(
            shape["numberCodeSuperscript"], true,
            "{format} preserves setting"
        );
        note_number_small(&reopened, "1)", true);
    }
    d.restore_snapshot_native(before).unwrap();
    assert_eq!(
        d.render_page_svg_native(0).unwrap(),
        normal,
        "false/undo restores exact normal rendering"
    );
    d.restore_snapshot_native(after).unwrap();
    note_number_small(&d, "1)", true);
    for (prefix, suffix, format, marker) in [
        ("前", "後", "upperRoman", "前I後"),
        ("\t", "전", "upperRoman", "\tI전"),
        (" ", ")", "circledDigit", " ①)"),
    ] {
        d.apply_endnote_shape_native(0,&json!({"numberCodeSuperscript":true,"prefixChar":prefix,"suffixChar":suffix,"numberFormat":format}).to_string()).unwrap();
        note_number_small(&d, marker, true);
        for bytes in [
            d.export_hwp_with_adapter_snapshot().unwrap(),
            d.export_hwpx_native().unwrap(),
        ] {
            note_number_small(&DocumentCore::from_bytes(&bytes).unwrap(), marker, true);
        }
    }
    long_note_keeps_text();
    multiple_source_sections();
    println!(
        "{}",
        json!({"synthetic":true,"render":"passed","roundtrips":12,"snapshotUndoRedo":true,"textStylesAndUtf16Unchanged":true,"originalStyleMetadata":true,"bodyReferenceUnchanged":true,"actualGlyphSizeAndBaseline":true,"longNoteFragments":true,"mixedSourceSections":true,"GUI":false})
    );
}
