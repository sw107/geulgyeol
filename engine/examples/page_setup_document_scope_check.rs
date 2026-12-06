//! Synthetic in-memory proof of the existing in-place page setter contract.
use rhwp::{model::control::Control, DocumentCore};
use serde_json::{json, Value};

fn source_without_expected_layout_fields(value: &mut Value) {
    match value {
        Value::Object(map) => {
            map.remove("page_def");
            // Width changes legitimately reflow body line segments. Content,
            // character/paragraph formatting and every other field stay exact.
            map.remove("line_segs");
            for child in map.values_mut() {
                source_without_expected_layout_fields(child);
            }
        }
        Value::Array(values) => {
            for child in values {
                source_without_expected_layout_fields(child);
            }
        }
        _ => {}
    }
}
fn main() {
    let mut core = DocumentCore::new_empty();
    core.create_blank_document_native().unwrap();
    core.insert_text_native(0, 0, 0, "BODY 가A🙂").unwrap();
    for header in [true, false] {
        core.create_header_footer_native(0, header, 0).unwrap();
        core.insert_text_in_header_footer_native(
            0,
            header,
            0,
            0,
            0,
            if header { "HEADER🙂" } else { "FOOTER🙂" },
        )
        .unwrap();
    }
    core.set_page_border_fill_native(0, &json!({"basis":"page","headerInside":true,"footerInside":true,"fillType":"solid","fillColor":"#c63412","borderTop":{"type":1,"width":1,"color":"#775533"},"applyPage":"firstOnly"}).to_string()).unwrap();
    let mut document = core.document().clone();
    let base = document.sections[0].clone();
    document.sections.clear();
    document.doc_properties.section_count = 3;
    for i in 0..3 {
        let mut section = base.clone();
        section.raw_stream = None;
        section.raw_provenance = None;
        let sd = &mut section.section_def;
        sd.page_num = 7 + i;
        sd.picture_num = 11 + i;
        sd.table_num = 21 + i;
        sd.equation_num = 31 + i;
        sd.column_spacing = 113 + i as i16;
        sd.default_tab_spacing = 4007 + i as u32;
        sd.page_def.width = 59530 + i as u32 * 100;
        sd.page_def.margin_gutter = 87 + i as u32;
        sd.page_def.pagination_bottom_tolerance = 10 + i as u32;
        sd.page_def.attr = 0x8000_0000 | (i as u32) << 5;
        let sd = sd.clone();
        for para in &mut section.paragraphs {
            for control in &mut para.controls {
                if let Control::SectionDef(retained) = control {
                    **retained = sd.clone();
                }
            }
        }
        document.sections.push(section);
    }
    core.set_document(document);
    let before = core.document().clone();
    let mut target: Value = serde_json::from_str(&core.get_page_def_native(1).unwrap()).unwrap();
    target["marginTop"] = json!(7087);
    target["landscape"] = json!(true);
    target["binding"] = json!(2);
    for i in 0..3 {
        core.set_page_def_native(i, &target.to_string()).unwrap();
    }
    for i in 0..3 {
        let section = &core.document().sections[i];
        let old = &before.sections[i];
        assert_eq!(
            serde_json::from_str::<Value>(&core.get_page_def_native(i).unwrap()).unwrap(),
            target
        );
        assert_eq!(
            section.section_def.page_def.attr & !7,
            old.section_def.page_def.attr & !7
        );
        assert_eq!(section.section_def.page_def.attr & 7, 5);
        assert_eq!(
            section.section_def.page_def.pagination_bottom_tolerance,
            old.section_def.page_def.pagination_bottom_tolerance
        );
        let mut actual = json!({"sectionDef":section.section_def,"paragraphs":section.paragraphs});
        let mut expected = json!({"sectionDef":old.section_def,"paragraphs":old.paragraphs});
        source_without_expected_layout_fields(&mut actual);
        source_without_expected_layout_fields(&mut expected);
        assert_eq!(
            actual, expected,
            "section{i}: non-page fields/content/styles retained"
        );
        let control_pd = section.paragraphs[0]
            .controls
            .iter()
            .find_map(|control| match control {
                Control::SectionDef(sd) => Some(&sd.page_def),
                _ => None,
            })
            .unwrap();
        assert_eq!(
            serde_json::to_value(control_pd).unwrap(),
            serde_json::to_value(&section.section_def.page_def).unwrap()
        );
    }
    println!(
        "{}",
        json!({"sections":3,"visibleFieldsApplied":11,"hiddenAttrBitsPreserved":true,"paginationTolerancePreserved":true,"nonPageSectionContentAndStylePreserved":true,"sectionDefControlSynchronized":true,"fileWrites":false})
    );
}
