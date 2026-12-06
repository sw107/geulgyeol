use crate::{
    document_core::DocumentCore,
    error::HwpError,
    model::control::{AutoNumberType, Control},
    model::shape::CaptionDirection,
};
use serde_json::json;

impl DocumentCore {
    /// Read-only contract for the narrowly supported root picture caption editor.
    /// Unsupported children must be rejected before a UI selection is deleted.
    pub fn get_picture_caption_edit_info_native(
        &self,
        sec: usize,
        para: usize,
        ctrl: usize,
    ) -> Result<String, HwpError> {
        let reject = || {
            HwpError::RenderError(
                "지원하는 일반 본문 그림 캡션 텍스트만 편집할 수 있습니다".into(),
            )
        };
        let host = self
            .document
            .sections
            .get(sec)
            .and_then(|s| s.paragraphs.get(para))
            .ok_or_else(reject)?;
        let Some(Control::Picture(picture)) = host.controls.get(ctrl) else {
            return Err(reject());
        };
        let caption = picture.caption.as_ref().ok_or_else(reject)?;
        let side = matches!(caption.direction, CaptionDirection::Left | CaptionDirection::Right);
        if picture.common.treat_as_char
            || picture.shape_attr.rotation_angle.rem_euclid(360) != 0
            || !matches!(
                caption.direction,
                CaptionDirection::Top | CaptionDirection::Bottom | CaptionDirection::Left | CaptionDirection::Right
            )
            || (side && !caption.supports_simple_picture_side_text_editing())
            || caption.paragraphs.is_empty()
        {
            return Err(reject());
        }
        let mut paragraphs = Vec::new();
        for p in &caption.paragraphs {
            if !p.field_ranges.is_empty() || !p.orphan_field_ends.is_empty() || !p.range_tags.is_empty()
                || p.controls.iter().any(|c| !matches!(c, Control::AutoNumber(n) if n.number_type == AutoNumberType::Picture)) {
                return Err(HwpError::RenderError("복합 참조가 있는 그림 캡션은 편집할 수 없습니다".into()));
            }
            let positions = p.control_text_positions();
            if positions.len() != p.controls.len()
                || positions.iter().any(|i| *i >= p.text.chars().count())
            {
                return Err(HwpError::RenderError(
                    "그림 캡션 번호 위치를 확인할 수 없습니다".into(),
                ));
            }
            // Keep the existing label and number on the first side of a split.
            let edit_from = positions.iter().max().map_or(0, |i| i + 1);
            paragraphs.push(json!({"text":p.text,"editFrom":edit_from}));
        }
        Ok(json!({"paragraphs":paragraphs,"sideTextEditingSupported":side}).to_string())
    }
}

#[cfg(test)]
mod side_edit_tests {
    use super::*;
    use base64::Engine;
    use crate::model::{control::{AutoNumber, Field, Equation},
        paragraph::{FieldRange, OrphanFieldEnd, RangeTag}};

    fn fixture(direction: &str, alignment: &str) -> (DocumentCore, usize) {
        let png = base64::engine::general_purpose::STANDARD.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9ZkAAAAASUVORK5CYII=").unwrap();
        let mut d = DocumentCore::new_empty();
        d.create_blank_document_native().unwrap();
        let r: serde_json::Value = serde_json::from_str(&d.insert_picture_native(0,0,0,&[],&png,7200,7200,1,1,"png","side edit",None,None).unwrap()).unwrap();
        let ci=r["controlIdx"].as_u64().unwrap() as usize;
        d.set_picture_properties_native(0,0,ci,&json!({"hasCaption":true,"captionDirection":direction,"captionVertAlign":alignment,"captionWidth":1800,"captionSpacing":300}).to_string()).unwrap();
        (d,ci)
    }

    #[test]
    fn side_caption_edit_info_supports_six_positions_and_number_ownership() {
        for direction in ["Left","Right"] {
            for alignment in ["Top","Center","Bottom"] {
                let (d,ci)=fixture(direction,alignment);
                let value:serde_json::Value=serde_json::from_str(&d.get_picture_caption_edit_info_native(0,0,ci).expect("normal side text editing supported")).unwrap();
                assert_eq!(value["sideTextEditingSupported"],true);
                assert_eq!(value["paragraphs"][0]["editFrom"],3);
            }
        }
    }

    #[test]
    fn side_caption_edit_mutation_uses_caption_width() {
        let (mut d,ci)=fixture("Left","Top");
        d.insert_text_in_cell_native(0,0,ci,0,0,4," 한글😀 repeated word repeated word repeated word").unwrap();
        let Control::Picture(pic)=&d.document.sections[0].paragraphs[0].controls[ci] else {panic!()};
        let cap=pic.caption.as_ref().unwrap();
        assert!(cap.paragraphs[0].line_segs.len()>1);
        assert!(cap.paragraphs[0].line_segs.iter().all(|s|s.segment_width==1800),"stored edit lines must use side width, not image width");
        assert_eq!(cap.width,1800);
    }

    #[test]
    fn side_caption_edit_line_navigation_matches_reopened_render_rows() {
        let (mut d,ci)=fixture("Right","Top");
        d.insert_text_in_cell_native(0,0,ci,0,0,4," 한글😀 repeated word repeated word repeated word").unwrap();
        let reopened=DocumentCore::from_bytes(&d.export_hwpx_native().unwrap()).unwrap();
        let Control::Picture(pic)=&reopened.document.sections[0].paragraphs[0].controls[ci] else {panic!()};
        let len=pic.caption.as_ref().unwrap().paragraphs[0].text.chars().count();
        let info:serde_json::Value=serde_json::from_str(&reopened.get_line_info_in_cell_native(0,0,ci,0,0,len).unwrap()).unwrap();
        let mut rows=std::collections::BTreeSet::new();
        for at in 0..=len {
            let rect:serde_json::Value=serde_json::from_str(&reopened.get_cursor_rect_in_cell_native(0,0,ci,0,0,at).unwrap()).unwrap();
            rows.insert((rect["y"].as_f64().unwrap()*10.0).round() as i32);
        }
        assert!(rows.len()>1);
        assert_eq!(info["lineCount"].as_u64().unwrap() as usize,rows.len(),"navigation and rendered caret rows use one side projection");
    }

    #[test]
    fn side_caption_edit_info_preserves_unsupported_boundaries() {
        for kind in ["inline","rotation","zero-width","overflow-width","equation","field","field-range","orphan-field-end","range-tag","other-number","later-number","unmapped-number"] {
            let (mut d,ci)=fixture("Left","Top");
            let Control::Picture(pic)=&mut d.document.sections[0].paragraphs[0].controls[ci] else {panic!()};
            let cap=pic.caption.as_mut().unwrap();let p=&mut cap.paragraphs[0];
            match kind {
                "inline"=>pic.common.treat_as_char=true,
                "rotation"=>pic.shape_attr.rotation_angle=90,
                "zero-width"=>cap.width=0,
                "overflow-width"=>cap.width=u32::MAX,
                "equation"=>p.controls.push(Control::Equation(Box::new(Equation::default()))),
                "field"=>p.controls.push(Control::Field(Field::default())),
                "field-range"=>p.field_ranges.push(FieldRange::default()),
                "orphan-field-end"=>p.orphan_field_ends.push(OrphanFieldEnd::default()),
                "range-tag"=>p.range_tags.push(RangeTag::default()),
                "later-number"=>{let later=p.clone();cap.paragraphs.push(later);},
                "other-number"=>p.controls.push(Control::AutoNumber(AutoNumber{number_type:AutoNumberType::Table,..Default::default()})),
                _=>p.text.clear(),
            }
            let before=serde_json::to_value(&pic).unwrap();
            assert!(d.get_picture_caption_edit_info_native(0,0,ci).is_err(),"{kind}");
            let Control::Picture(pic)=&d.document.sections[0].paragraphs[0].controls[ci] else {panic!()};
            assert_eq!(serde_json::to_value(pic).unwrap(),before,"read-only rejection: {kind}");
        }
    }
    #[test]
    fn side_caption_edit_hit_is_a_flat_caption_position() {
        let (mut d,ci)=fixture("Left","Center");
        d.insert_text_in_cell_native(0,0,ci,0,0,4,"한글😀").unwrap();
        let rect:serde_json::Value=serde_json::from_str(&d.get_cursor_rect_in_cell_native(0,0,ci,0,0,5).unwrap()).unwrap();
        let hit:serde_json::Value=serde_json::from_str(&d.hit_test_native(rect["pageIndex"].as_u64().unwrap() as u32,rect["x"].as_f64().unwrap()+0.1,rect["y"].as_f64().unwrap()+rect["height"].as_f64().unwrap()/2.0).unwrap()).unwrap();
        assert_eq!(hit["isTextBox"],true,"picture caption mouse hits use the caption editor: rect={rect} hit={hit} info={:?}",d.get_picture_caption_edit_info_native(0,0,ci));
        assert!(hit.get("cellPath").is_none(),"simple root caption is a flat editing container");
        assert_eq!(hit["controlIndex"],ci);
        assert_eq!(hit["charOffset"],5);
    }

    #[test]
    fn side_caption_edit_numbers_preserve_display_and_mixed_styles() {
        let (mut d,ci)=fixture("Left","Top");
        d.set_picture_properties_native(0,0,ci,r#"{"captionWidth":8504}"#).unwrap();
        d.insert_text_in_cell_native(0,0,ci,0,0,4,"😀\u{F861} 한글ABC").unwrap();
        d.apply_char_format_in_cell_native(0,0,ci,0,0,4,6,r##"{"bold":true,"fontSize":1700,"textColor":"#245678"}"##).unwrap();
        d.document.doc_properties.picture_start_num=123;
        d.document.sections[0].section_def.picture_num=123;
        let Control::Picture(pic)=&mut d.document.sections[0].paragraphs[0].controls[ci] else {panic!()};
        let p=&mut pic.caption.as_mut().unwrap().paragraphs[0];
        let Control::AutoNumber(number)=&mut p.controls[0] else {panic!()};
        number.assigned_number=123;number.number=123;number.prefix_char='(';number.suffix_char=')';
        let original=serde_json::to_value(&p).unwrap();
        let base=crate::renderer::composer::compose_caption_paragraph(p);
        let projected=crate::renderer::composer::compose_side_picture_caption_paragraph(p);
        let styles=|c:&crate::renderer::composer::ComposedParagraph| c.lines.iter().flat_map(|l|l.runs.iter()).flat_map(|r|r.text.chars().map(move |_|r.char_style_id)).collect::<Vec<_>>();
        let display=|c:&crate::renderer::composer::ComposedParagraph| c.lines.iter().flat_map(|l|l.runs.iter()).map(|r|r.display_text.as_deref().unwrap_or(&r.text)).collect::<String>();
        assert_eq!(styles(&base),styles(&projected),"splitting number display preserves every logical glyph style");
        assert_eq!(projected.lines.iter().map(|l|l.char_start).collect::<Vec<_>>(),base.lines.iter().map(|l|l.char_start).collect::<Vec<_>>());
        let expected=display(&base);let expected=format!("{} (123){}",expected.chars().take(2).collect::<String>(),expected.chars().skip(3).collect::<String>());
        assert_eq!(display(&projected),expected);
        assert!(expected.contains('😀') && expected.contains('\u{D7C6}'));
        assert_eq!(serde_json::to_value(p).unwrap(),original,"number display is derived only");
        // Fixture edits raw owned-number metadata; publish it through the normal property invalidation path.
        d.set_picture_properties_native(0,0,ci,"{}").unwrap();
        let svg=d.render_page_svg_native(0).unwrap();let xml=roxmltree::Document::parse(&svg).unwrap();
        let painted=xml.descendants().filter(|n|n.is_element() && n.tag_name().name()=="text").filter_map(|n|n.text()).collect::<String>();
        assert!(painted.contains("(123)"),"actual SVG paints decorated assigned multi-digit number: {painted:?}");
        let text_layout:serde_json::Value=serde_json::from_str(&d.get_page_text_layout_native(0).unwrap()).unwrap();
        let marker=text_layout["runs"].as_array().unwrap().iter().find(|run|run["logicalCharCount"]==1).expect("visible report carries separate logical number slot");
        assert_eq!(marker["text"]," (123)");assert_eq!(marker["logicalText"],"\u{2007}");assert_eq!(marker["charStart"],2);
        assert_eq!(marker["charX"].as_array().unwrap().len(),7);assert_eq!(marker["logicalCharX"].as_array().unwrap().len(),2);

    }

}
