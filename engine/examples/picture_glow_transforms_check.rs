//! Synthetic root-body retained glow contract; no GUI or external document.
use base64::Engine;
use rhwp::DocumentCore;
use serde_json::{json, Value};

fn props(d: &DocumentCore, ci: usize) -> Value {
    serde_json::from_str(&d.get_picture_properties_native(0, 0, ci).unwrap()).unwrap()
}

fn images(value: &Value, out: &mut Vec<Value>) {
    match value {
        Value::Object(object) => {
            if object.get("type").and_then(Value::as_str) == Some("image") {
                out.push(value.clone());
            }
            for child in object.values() { images(child, out); }
        }
        Value::Array(children) => for child in children { images(child, out); },
        _ => {},
    }
}

fn image_ops(d: &DocumentCore) -> Vec<Value> {
    let value: Value = serde_json::from_str(&d.get_page_layer_tree_native(0).unwrap()).unwrap();
    let mut out = Vec::new();
    images(&value, &mut out);
    assert_eq!(out.len(), 1, "one root picture must emit exactly once");
    out
}

fn fixture() -> (DocumentCore, usize) {
    let png = base64::engine::general_purpose::STANDARD.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9ZkAAAAASUVORK5CYII=").unwrap();
    let glow = json!({"color":"#123456","transparency":20,"radius":600});
    let mut fixture = DocumentCore::new_empty();
    fixture.create_blank_document_native().unwrap();
    fixture.insert_text_native(0, 0, 0, "before after").unwrap();
    let inserted: Value = serde_json::from_str(&fixture.insert_picture_native(
        0, 0, 7, &[], &png, 7200, 3600, 1, 1, "png", "retained glow", None, None,
    ).unwrap()).unwrap();
    let ci = inserted["controlIdx"].as_u64().unwrap() as usize;
    fixture.set_picture_properties_native(0, 0, ci, &json!({"glow":glow}).to_string()).unwrap();
    (fixture, ci)
}

fn main() {
    let glow = json!({"color":"#123456","transparency":20,"radius":600});
    let mut count = 0;
    for patch in [json!({"rotationAngle":45}), json!({"rotationAngle":90}),
        json!({"treatAsChar":true}), json!({"rotationAngle":90,"treatAsChar":true})] {
        let (mut d, ci) = fixture();
        let (mut plain, _) = fixture();
        plain.set_picture_properties_native(0, 0, ci, r#"{"glow":null}"#).unwrap();
        let before_svg = d.render_page_svg_native(0).unwrap();
        let text = d.document().sections[0].paragraphs[0].text.clone();
        let before = d.save_snapshot_native();
        d.set_picture_properties_native(0, 0, ci, &patch.to_string())
            .expect("recognized root-body glow survives ordinary transform");
        plain.set_picture_properties_native(0, 0, ci, &patch.to_string()).unwrap();
        assert_eq!(props(&d, ci)["glow"], glow);
        assert_eq!(props(&d, ci)["pictureGlowSupported"], false, "retention does not enable authoring");
        assert_eq!(d.document().sections[0].paragraphs[0].text, text);
        let svg = d.render_page_svg_native(0).unwrap();
        assert!(svg.contains("feGaussianBlur") && svg.contains("#123456"));
        assert_ne!(svg, plain.render_page_svg_native(0).unwrap());
        let mut with_glow = image_ops(&d);
        assert_eq!(with_glow[0]["glow"]["color"], "#123456");
        assert!((with_glow[0]["glow"]["sigma"].as_f64().unwrap() - 8.0/3.0).abs() < 0.001);
        with_glow[0].as_object_mut().unwrap().remove("glow");
        assert_eq!(with_glow, image_ops(&plain), "glow must not move, resize, duplicate or reformat the image");
        let retained_props = props(&d, ci);
        assert!(d.set_picture_properties_native(0, 0, ci, &json!({"glow":null}).to_string()).is_err());
        assert_eq!(props(&d, ci), retained_props, "transformed authoring rejection is atomic");
        for (format, saved) in [("hwp",d.export_hwp_native().unwrap()), ("hwpx",d.export_hwpx_native().unwrap())] {
            let reopened = DocumentCore::from_bytes(&saved).unwrap();
            assert_eq!(props(&reopened, ci)["glow"], glow);
            let actual = reopened.render_page_svg_native(0).unwrap();
            if actual != svg {
                if let Ok(dir) = std::env::var("GLOW_TRANSFORMS_PROOF_DIR") {
                    std::fs::write(format!("{dir}/before-{count}-{format}.svg"), &svg).unwrap();
                    std::fs::write(format!("{dir}/reopened-{count}-{format}.svg"), &actual).unwrap();
                    std::fs::write(format!("{dir}/reopened-{count}-{format}-props.json"), props(&reopened,ci).to_string()).unwrap();
                    std::fs::write(format!("{dir}/before-{count}-{format}-props.json"), props(&d,ci).to_string()).unwrap();
                    std::fs::write(format!("{dir}/reopened-{count}-{format}-layers.json"), reopened.get_page_layer_tree_native(0).unwrap()).unwrap();
                }
            }
            assert!(actual == svg, "two-format reopen preserves geometry and halo ({format}, {patch})");
        }
        let after = d.save_snapshot_native();
        d.restore_snapshot_native(before).unwrap();
        assert_eq!(d.render_page_svg_native(0).unwrap(), before_svg);
        d.restore_snapshot_native(after).unwrap();
        assert_eq!(d.render_page_svg_native(0).unwrap(), svg);
        d.set_picture_properties_native(0, 0, ci, r#"{"rotationAngle":0,"treatAsChar":false}"#).unwrap();
        assert_eq!(props(&d, ci)["pictureGlowSupported"], true);
        assert_eq!(props(&d, ci)["glow"], glow);
        d.discard_snapshot_native(before);
        d.discard_snapshot_native(after);
        count += 1;
    }
    // HWPX IR needs the same HWP adapter used by the public WASM export API.
    // Low-level export_hwp_native intentionally only serializes an already-mapped IR.
    let (source, ci) = fixture();
    let mut imported = DocumentCore::from_bytes(&source.export_hwpx_native().unwrap()).unwrap();
    let raw_ir_attr = imported.document().doc_info.bin_data_list[0].attr;
    imported.set_picture_properties_native(0, 0, ci, r#"{"rotationAngle":45}"#).unwrap();
    let expected = imported.render_page_svg_native(0).unwrap();
    let mapped = imported.export_hwp_with_adapter_snapshot().unwrap();
    let reopened = DocumentCore::from_bytes(&mapped).unwrap();
    assert_eq!(props(&reopened, ci)["glow"], glow);
    assert!(props(&reopened, ci)["externalPath"].is_null());
    assert_eq!(reopened.render_page_svg_native(0).unwrap(), expected);
    println!("{}", json!({"synthetic":true,"cases":count,"actualSvg":true,"paintGeometry":true,"twoFormats":true,"snapshotUndoRedo":true,"authoringUnchanged":true,"rawHwpxBinDataAttr":raw_ir_attr,"publicAdapterCrossFormat":true,"GUI":false}));
}
