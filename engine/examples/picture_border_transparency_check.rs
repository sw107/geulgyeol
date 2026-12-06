//! Focused real-document picture-border authoring/paint/format/history checks.
use base64::{engine::general_purpose::STANDARD, Engine};
use rhwp::{model::control::Control, DocumentCore};
use serde_json::{json, Value};
fn picture(d: &DocumentCore, p: usize, c: usize) -> &rhwp::model::image::Picture {
    let Control::Picture(pic) = &d.document().sections[0].paragraphs[p].controls[c] else {
        panic!()
    };
    pic
}
fn query(d: &DocumentCore, p: usize, c: usize) -> Value {
    serde_json::from_str(&d.get_picture_properties_native(0, p, c).unwrap()).unwrap()
}
fn set(d: &mut DocumentCore, p: usize, c: usize, alpha: u8) -> Value {
    let token = query(d, p, c)["pictureBorderTransparencyToken"].clone();
    serde_json::from_str(
        &d.set_picture_border_transparency_native(
            0,
            p,
            c,
            &json!({"borderTransparency":alpha,"expectedToken":token}).to_string(),
        )
        .unwrap(),
    )
    .unwrap()
}
fn opacity(value: &Value) -> Option<f64> {
    if value["type"] == "rectangle" && value["style"]["strokeColor"] == "#123456" {
        return value["style"]["opacity"].as_f64();
    }
    match value {
        Value::Object(map) => map.values().find_map(opacity),
        Value::Array(values) => values.iter().find_map(opacity),
        _ => None,
    }
}
fn painted(d: &DocumentCore, alpha: u8) {
    let tree: Value = serde_json::from_str(&d.get_page_layer_tree_native(0).unwrap()).unwrap();
    let actual = opacity(&tree).expect("actual picture border rectangle");
    assert!((actual - (1.0 - f64::from(alpha) / 255.0)).abs() < 0.001);
    let svg = d.render_page_svg_native(0).unwrap();
    assert!(svg.contains("#123456"));
}
fn without_alpha(mut q: Value) -> Value {
    q.as_object_mut().unwrap().remove("borderTransparency");
    q.as_object_mut()
        .unwrap()
        .remove("pictureBorderTransparencyToken");
    q
}
fn fixture() -> (DocumentCore, usize, usize) {
    let png=STANDARD.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==").unwrap();
    let mut d = DocumentCore::new_empty();
    d.create_blank_document_native().unwrap();
    d.insert_text_native(0, 0, 0, "Body🙂 unchanged").unwrap();
    let r: Value = serde_json::from_str(
        &d.insert_picture_native(
            0,
            0,
            3,
            &[],
            &png,
            7201,
            3601,
            1,
            1,
            "png",
            "original",
            Some(16000),
            Some(18000),
        )
        .unwrap(),
    )
    .unwrap();
    let p = r["paraIdx"].as_u64().unwrap() as usize;
    let c = r["controlIdx"].as_u64().unwrap() as usize;
    d.set_picture_properties_native(0,p,c,&json!({"hasCaption":true,"captionDirection":"Top","captionWidth":13,"captionSpacing":13,"textWrap":"InFrontOfText"}).to_string()).unwrap();
    let mut model = d.document().clone();
    let Control::Picture(pic) = &mut model.sections[0].paragraphs[p].controls[c] else {
        panic!()
    };
    pic.border_color = 0x80563412;
    pic.border_width = 33;
    pic.border_attr.attr = 0x80000001;
    pic.border_opacity = 1;
    pic.caption.as_mut().unwrap().vert_align = rhwp::model::shape::CaptionVertAlign::Center;
    d.set_document(model);
    // Start from a real parsed HWP so the first-byte/raw-extra preservation path is exercised.
    let bytes = d.export_hwp_with_adapter_snapshot().unwrap();
    (DocumentCore::from_bytes(&bytes).unwrap(), p, c)
}
fn main() {
    let (mut d, p, c) = fixture();
    let original = d.document().clone();
    let original_pic = picture(&d, p, c).clone();
    assert_eq!(original_pic.raw_picture_extra[0], 1);
    assert_eq!(query(&d, p, c)["pictureBorderTransparencySupported"], true);
    assert_eq!(query(&d, p, c)["borderTransparency"], 1);
    let stable = query(&d, p, c)["pictureBorderTransparencyToken"].clone();
    let svg = d.render_page_svg_native(0).unwrap();
    d.export_hwp_with_adapter_snapshot().unwrap();
    d.export_hwpx_native().unwrap();
    assert_eq!(query(&d, p, c)["pictureBorderTransparencyToken"], stable);
    let before_bytes = d.export_hwp_with_adapter_snapshot().unwrap();
    assert_eq!(set(&mut d, p, c, 1)["changed"], false);
    assert_eq!(d.export_hwp_with_adapter_snapshot().unwrap(), before_bytes);
    assert_eq!(d.render_page_svg_native(0).unwrap(), svg);
    if let Some(dir) = std::env::var_os("GEULGYEOL_BORDER_TRANSPARENCY_FIXTURE_DIR") {
        let dir = std::path::Path::new(&dir);
        std::fs::write(dir.join("source.hwp"), &before_bytes).unwrap();
        std::fs::write(dir.join("source.hwpx"), d.export_hwpx_native().unwrap()).unwrap();
        std::fs::write(dir.join("source.svg"), &svg).unwrap();
    }
    let baseline_formats = [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ]
    .map(|bytes| {
        let r = DocumentCore::from_bytes(&bytes).unwrap();
        without_alpha(query(&r, p, c))
    });
    let body = d.get_page_text_layout_native(0).unwrap();
    let caret = d.get_cursor_rect_native(0, 0, 2).unwrap();
    let before = d.save_snapshot_native();
    let mut reopens = 0;
    for alpha in [0, 128, 255, 1] {
        set(&mut d, p, c, alpha);
        painted(&d, alpha);
        assert_eq!(d.get_page_text_layout_native(0).unwrap(), body);
        assert_eq!(d.get_cursor_rect_native(0, 0, 2).unwrap(), caret);
        let mut current = d.document().clone();
        let Control::Picture(pic) = &mut current.sections[0].paragraphs[p].controls[c] else {
            panic!()
        };
        pic.border_opacity = 1;
        assert_eq!(
            serde_json::to_value(&current.sections[0].paragraphs).unwrap(),
            serde_json::to_value(&original.sections[0].paragraphs).unwrap()
        );
        assert_eq!(
            picture(&d, p, c).raw_picture_extra,
            original_pic.raw_picture_extra
        );
        let after_svg = d.render_page_svg_native(0).unwrap();
        let after = d.save_snapshot_native();
        d.restore_snapshot_native(before).unwrap();
        assert_eq!(d.render_page_svg_native(0).unwrap(), svg);
        d.restore_snapshot_native(after).unwrap();
        assert_eq!(d.render_page_svg_native(0).unwrap(), after_svg);
        d.discard_snapshot_native(after);
        for (i, bytes) in [
            d.export_hwp_with_adapter_snapshot().unwrap(),
            d.export_hwpx_native().unwrap(),
        ]
        .into_iter()
        .enumerate()
        {
            let r = DocumentCore::from_bytes(&bytes).unwrap();
            reopens += 1;
            assert_eq!(query(&r, p, c)["borderTransparency"], alpha);
            assert_eq!(without_alpha(query(&r, p, c)), baseline_formats[i]);
            painted(&r, alpha);
            if i == 0 {
                assert_eq!(
                    &picture(&r, p, c).raw_picture_extra[1..],
                    &original_pic.raw_picture_extra[1..]
                );
            }
        }
    }
    d.discard_snapshot_native(before);
    // Existing image effects and HWPX shadow metadata are retained by the alpha-only mutation.
    let mut effects = original.clone();
    let Control::Picture(pic) = &mut effects.sections[0].paragraphs[p].controls[c] else {
        panic!()
    };
    pic.image_attr.brightness = 13;
    pic.image_attr.contrast = -7;
    pic.image_attr.effect = rhwp::model::image::ImageEffect::GrayScale;
    pic.effects.shadow = Some(rhwp::model::image::PictureShadow {
        style: Some("OUTSIDE".into()),
        alpha: Some("0.4".into()),
        radius: Some("400".into()),
        direction: Some("45".into()),
        distance: Some("600".into()),
        ..Default::default()
    });
    d.set_document(effects);
    let effects_before = picture(&d, p, c).clone();
    let effects_baseline = [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ]
    .map(|bytes| {
        let r = DocumentCore::from_bytes(&bytes).unwrap();
        serde_json::to_value((&picture(&r, p, c).image_attr, &picture(&r, p, c).effects)).unwrap()
    });
    set(&mut d, p, c, 128);
    assert_eq!(
        serde_json::to_value((&picture(&d, p, c).image_attr, &picture(&d, p, c).effects)).unwrap(),
        serde_json::to_value((&effects_before.image_attr, &effects_before.effects)).unwrap()
    );
    for (i, bytes) in [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ]
    .into_iter()
    .enumerate()
    {
        let r = DocumentCore::from_bytes(&bytes).unwrap();
        reopens += 1;
        assert_eq!(
            serde_json::to_value((&picture(&r, p, c).image_attr, &picture(&r, p, c).effects))
                .unwrap(),
            effects_baseline[i]
        );
    }
    for boundary in [
        "pictureLock",
        "commonLock",
        "inline",
        "rotated",
        "skew",
        "nonfinite",
        "missingImage",
        "noneBorder",
        "unsupportedBorder",
    ] {
        let mut model = original.clone();
        let Control::Picture(pic) = &mut model.sections[0].paragraphs[p].controls[c] else {
            panic!()
        };
        match boundary {
            "pictureLock" => pic.lock = true,
            "commonLock" => pic.common.locked = true,
            "inline" => pic.common.treat_as_char = true,
            "rotated" => pic.shape_attr.rotation_angle = 30,
            "skew" => pic.shape_attr.render_b = 0.2,
            "nonfinite" => pic.shape_attr.render_b = f64::NAN,
            "missingImage" => pic.image_attr.bin_data_id = u16::MAX,
            "noneBorder" => pic.border_attr.attr &= !0x3f,
            _ => pic.border_attr.attr = (pic.border_attr.attr & !0x3f) | 2,
        };
        d.set_document(model);
        assert_eq!(
            query(&d, p, c)["pictureBorderTransparencySupported"],
            false,
            "{boundary}"
        );
        let token = query(&d, p, c)["pictureBorderTransparencyToken"].clone();
        assert!(d
            .set_picture_border_transparency_native(
                0,
                p,
                c,
                &json!({"borderTransparency":128,"expectedToken":token}).to_string()
            )
            .is_err());
    }
    d.set_document(original.clone());
    let token = query(&d, p, c)["pictureBorderTransparencyToken"]
        .as_str()
        .unwrap()
        .to_string();
    for value in ["null", "true", "-1", "256", "1.5", "\"2\""] {
        let request = format!("{{\"borderTransparency\":{value},\"expectedToken\":\"{token}\"}}");
        assert!(d
            .set_picture_border_transparency_native(0, p, c, &request)
            .is_err());
        assert_eq!(picture(&d, p, c).border_opacity, 1);
    }
    assert!(d
        .set_picture_border_transparency_native(
            0,
            p,
            c,
            r#"{"borderTransparency":128,"expectedToken":"stale"}"#
        )
        .is_err());
    println!(
        "{}",
        json!({"status":"passed","reopens":reopens,"snapshotPairs":4,"originalByte":1,"rawTailPreserved":true,"unsupportedBoundaries":9,"paint":"actual SVG/layer rectangle opacity"})
    );
}
