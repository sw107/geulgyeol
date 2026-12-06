//! Synthetic ordinary root-rectangle shadow transparency contract. No GUI.
use rhwp::{model::control::Control, DocumentCore};
use serde_json::{json, Value};

fn properties(d: &DocumentCore, ci: usize) -> Value {
    serde_json::from_str(&d.get_shape_properties_native(0, 0, ci).unwrap()).unwrap()
}

fn fixture() -> (DocumentCore, usize) {
    let mut d = DocumentCore::new_empty();
    d.create_blank_document_native().unwrap();
    d.insert_text_native(0, 0, 0, "body retained").unwrap();
    let inserted: Value = serde_json::from_str(&d.create_shape_control_native(
        0, 0, 3, 7200, 3600, 16000, 18000, false, "InFrontOfText", "rectangle", false, false, &[],
    ).unwrap()).unwrap();
    let ci = inserted["controlIdx"].as_u64().unwrap() as usize;
    d.set_shape_properties_native(0, 0, ci,
        r#"{"shadowType":1,"shadowColor":5649426,"shadowOffsetX":87,"shadowOffsetY":-631}"#).unwrap();
    let mut source = d.document().clone();
    let Control::Shape(shape) = &mut source.sections[0].paragraphs[0].controls[ci] else {panic!("shape")};
    shape.drawing_mut().unwrap().shadow_alpha = 1;
    d.set_document(source);
    (d, ci)
}

fn shadow_input(base: &[u8], kind: &str, alpha: &str) -> Vec<u8> {
    use std::io::{Read,Write};
    let mut source=zip::ZipArchive::new(std::io::Cursor::new(base)).unwrap();
    let mut target=zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    for i in 0..source.len() {
        let mut file=source.by_index(i).unwrap();let mut bytes=Vec::new();file.read_to_end(&mut bytes).unwrap();
        if file.name()=="Contents/section0.xml" {
            let xml=String::from_utf8(bytes).unwrap();let start=xml.find("<hp:shadow ").unwrap();
            let end=start+xml[start..].find("/>").unwrap()+2;
            bytes=format!("{}<hp:shadow type=\"{kind}\" color=\"#123456\" offsetX=\"87\" offsetY=\"-631\" alpha=\"{alpha}\"/>{}",&xml[..start],&xml[end..]).into_bytes();
        }
        target.start_file(file.name(),zip::write::SimpleFileOptions::default().compression_method(file.compression())).unwrap();target.write_all(&bytes).unwrap();
    }
    target.finish().unwrap().into_inner()
}

fn main() {
    let (mut unusual, uci) = fixture();
    let mut source = unusual.document().clone();
    let Control::Shape(shape) = &mut source.sections[0].paragraphs[0].controls[uci] else {panic!("shape")};
    let rhwp::model::shape::ShapeObject::Rectangle(rect) = shape.as_mut() else {panic!("rectangle")};
    rect.x_coords[0] = 17;
    unusual.set_document(source);
    assert_eq!(properties(&unusual,uci)["shadowTransparencySupported"],false,"noncanonical stored vertices stay read-only");
    assert!(!unusual.render_page_svg_native(0).unwrap().contains("fill=\"#123456\""),"unsupported geometry keeps existing SVG path");
    let original = serde_json::to_value(&unusual.document().sections[0].paragraphs[0].controls[uci]).unwrap();
    let echo = properties(&unusual,uci).to_string();
    unusual.set_shape_properties_native(0,0,uci,&echo).unwrap();
    assert_eq!(serde_json::to_value(&unusual.document().sections[0].paragraphs[0].controls[uci]).unwrap(),original,"unchanged full getter echo preserves hidden geometry");
    assert!(unusual.set_shape_properties_native(0,0,uci,r#"{"shadowAlpha":128}"#).is_err());
    assert_eq!(serde_json::to_value(&unusual.document().sections[0].paragraphs[0].controls[uci]).unwrap(),original,"rejected alpha edit preserves complete shape source model");
    for kind in ["pattern", "gradient", "image"] {
        let (mut unsupported, sci)=fixture();let mut source=unsupported.document().clone();
        let Control::Shape(shape)=&mut source.sections[0].paragraphs[0].controls[sci] else {panic!("shape")};
        let fill=&mut shape.drawing_mut().unwrap().fill;
        match kind {
            "pattern"=>fill.solid.as_mut().unwrap().pattern_type=1,
            "gradient"=>{fill.fill_type=rhwp::model::style::FillType::Gradient;fill.gradient=Some(Default::default());},
            _=>{fill.fill_type=rhwp::model::style::FillType::Image;fill.image=Some(Default::default());},
        }
        unsupported.set_document(source);
        assert_eq!(properties(&unsupported,sci)["shadowTransparencySupported"],false,"unsupported brush stays outside alpha authoring: {kind}");
        assert!(!unsupported.render_page_svg_native(0).unwrap().contains("fill=\"#123456\""),"unsupported brush keeps existing SVG path");
        let before=serde_json::to_value(&unsupported.document().sections[0].paragraphs[0].controls[sci]).unwrap();
        assert!(unsupported.set_shape_properties_native(0,0,sci,r#"{"shadowAlpha":128}"#).is_err());
        unsupported.set_shape_properties_native(0,0,sci,&properties(&unsupported,sci).to_string()).unwrap();
        assert_eq!(serde_json::to_value(&unsupported.document().sections[0].paragraphs[0].controls[sci]).unwrap(),before);
    }
    let (mut d, ci) = fixture();
    let before = properties(&d, ci);
    assert_eq!(before["shadowTransparencySupported"], true, "eligible rectangle advertises actual native support");
    assert_eq!(before["shadowAlpha"], 1);
    let source_text = d.document().sections[0].paragraphs[0].text.clone();
    let before_svg = d.render_page_svg_native(0).unwrap();
    let snapshot = d.save_snapshot_native();
    for alpha in [0, 1, 128, 255] {
        d.set_shape_properties_native(0, 0, ci, &json!({"shadowAlpha":alpha}).to_string()).unwrap();
        let after = properties(&d, ci);
        let mut comparable = after.clone(); comparable["shadowAlpha"] = before["shadowAlpha"].clone();
        assert_eq!(comparable, before, "alpha edit preserves exact offsets, color, geometry and metadata");
        assert_eq!(after["shadowAlpha"], alpha);
        assert_eq!(d.document().sections[0].paragraphs[0].text, source_text);
        let svg = d.render_page_svg_native(0).unwrap();
        let xml = roxmltree::Document::parse(&svg).unwrap();
        let shadow = xml.descendants().find(|n| n.has_tag_name("rect") && n.attribute("fill") == Some("#123456"))
            .expect("actual SVG emits the supported translated shadow silhouette");
        let opacity = shadow.attribute("opacity").unwrap_or("1").parse::<f64>().unwrap();
        assert!((opacity - (1.0 - f64::from(alpha) / 255.0)).abs() < 0.001);
        let layer: Value = serde_json::from_str(&d.get_page_layer_tree_native(0).unwrap()).unwrap();
        assert!(layer.to_string().contains(&format!("\"alpha\":{alpha}")), "actual paint JSON carries exact byte");
        for bytes in [d.export_hwp_native().unwrap(), d.export_hwpx_native().unwrap()] {
            let reopened = DocumentCore::from_bytes(&bytes).unwrap();
            assert_eq!(properties(&reopened, ci)["shadowAlpha"], alpha, "both formats preserve boundary bytes including1");
            assert_eq!(reopened.render_page_svg_native(0).unwrap(), svg);
        }
    }
    let after = d.save_snapshot_native();
    let final_svg = d.render_page_svg_native(0).unwrap();
    d.restore_snapshot_native(snapshot).unwrap(); assert_eq!(d.render_page_svg_native(0).unwrap(), before_svg);
    d.restore_snapshot_native(after).unwrap(); assert_eq!(d.render_page_svg_native(0).unwrap(), final_svg);
    for invalid in [r#"{"shadowAlpha":-1}"#,r#"{"shadowAlpha":256}"#,r#"{"shadowAlpha":1.5}"#,r#"{"shadowAlpha":"50"}"#,
        r#"{"shadowAlpha":null}"#,r#"[{"shadowAlpha":128}]"#,r#"{"meta":{"shadowAlpha":128}}"#,
        r#"{"shadowAlpha":128,"rotationAngle":30,"description":"must not change"}"#,
        r#"{"shadowAlpha":128,"shadowType":5}"#,r#"{"shadowAlpha":128,"treatAsChar":true}"#] {
        let props = properties(&d,ci);
        assert!(d.set_shape_properties_native(0,0,ci,invalid).is_err(), "invalid/unsupported request rejects before mutation: {invalid}");
        assert_eq!(properties(&d,ci),props);
    }
    d.set_shape_properties_native(0,0,ci,r#"{"rotationAngle":30}"#).unwrap();
    assert_eq!(properties(&d,ci)["shadowTransparencySupported"],false);
    let echo = properties(&d,ci);
    d.set_shape_properties_native(0,0,ci,&echo.to_string()).unwrap();
    assert_eq!(properties(&d,ci),echo,"unchanged full getter echo stays compatible outside authoring capability");
    assert!(d.set_shape_properties_native(0,0,ci,r#"{"shadowAlpha":128}"#).is_err());
    d.discard_snapshot_native(snapshot);d.discard_snapshot_native(after);
    let (mut wire,wci)=fixture();
    for byte in 0..=255 {
        wire.set_shape_properties_native(0,0,wci,&json!({"shadowAlpha":byte}).to_string()).unwrap();
        let reopened=DocumentCore::from_bytes(&wire.export_hwpx_native().unwrap()).unwrap();
        assert_eq!(properties(&reopened,wci)["shadowAlpha"],byte,"canonical normalized type1 writer/parser invert all256 bytes");
    }
    let base=wire.export_hwpx_native().unwrap();
    let mut imported=DocumentCore::from_bytes(&base).unwrap();
    imported.set_shape_properties_native(0,0,wci,r#"{"shadowAlpha":128}"#).unwrap();
    let imported_svg=imported.render_page_svg_native(0).unwrap();
    let crossed=DocumentCore::from_bytes(&imported.export_hwp_with_adapter_snapshot().unwrap()).unwrap();
    assert_eq!(properties(&crossed,wci)["shadowAlpha"],128);
    assert_eq!(crossed.render_page_svg_native(0).unwrap(),imported_svg,"public adapter preserves HWPX-to-HWP shadow");
    for (kind,raw,want) in [("LEFT_TOP","0",0),("LEFT_TOP","0.5",127),("LEFT_TOP","1",255),("LEFT_TOP","128",128),
        ("PARELLEL_LEFTTOP","0",0),("PARELLEL_LEFTTOP","0.5",128),("PARELLEL_LEFTTOP","1",255),("PARELLEL_LEFTTOP","128",128)] {
        let input=shadow_input(&base,kind,raw);let read=DocumentCore::from_bytes(&input).unwrap();
        assert_eq!(properties(&read,wci)["shadowAlpha"],want,"known input contract ({kind}, {raw})");
    }
    wire.set_shape_properties_native(0,0,wci,r#"{"shadowAlpha":255,"description":"explicit other edit"}"#).unwrap();
    assert_eq!(properties(&wire,wci)["description"],"explicit other edit","equal alpha must not swallow a genuine other property change");
    println!("{}",json!({"synthetic":true,"bytes":[0,1,128,255],"canonicalByteInversions":256,"knownInputCases":8,"exactMetadata":true,"actualSvg":true,"actualPaint":true,"twoFormats":true,"undoRedo":true,"atomicGuards":true,"hiddenGeometryReadOnly":true,"publicAdapterCrossFormat":true,"unsupportedSvgUnchanged":true,"GUI":false}));
}
