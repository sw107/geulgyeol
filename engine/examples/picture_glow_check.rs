//! Focused normal-picture glow contract; synthetic document only.
use base64::Engine;
use rhwp::{model::control::Control, DocumentCore};
use serde_json::{json, Value};
fn properties(d: &DocumentCore, ci: usize) -> Value {
    serde_json::from_str(&d.get_picture_properties_native(0, 0, ci).unwrap()).unwrap()
}
fn section_xml(bytes: &[u8]) -> String {
    use std::io::Read;
    let mut z = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
    let mut xml = String::new();
    z.by_name("Contents/section0.xml")
        .unwrap()
        .read_to_string(&mut xml)
        .unwrap();
    xml
}
fn with_effect(bytes: &[u8]) -> Vec<u8> {
    use std::io::{Read, Write};
    let mut z = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
    let mut w = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    for i in 0..z.len() {
        let mut f = z.by_index(i).unwrap();
        let mut b = Vec::new();
        f.read_to_end(&mut b).unwrap();
        if f.name() == "Contents/section0.xml" {
            b = String::from_utf8(b)
                .unwrap()
                .replace(
                    "</hp:effects>",
                    "<hp:softEdge radius=\"300\"/></hp:effects>",
                )
                .into_bytes();
        }
        w.start_file(
            f.name(),
            zip::write::SimpleFileOptions::default().compression_method(f.compression()),
        )
        .unwrap();
        w.write_all(&b).unwrap();
    }
    w.finish().unwrap().into_inner()
}
fn rewrite_hwpx(bytes: &[u8], change: impl Fn(String) -> String) -> Vec<u8> {
    use std::io::{Read, Write};
    let mut z = zip::ZipArchive::new(std::io::Cursor::new(bytes)).unwrap();
    let mut w = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    for i in 0..z.len() {
        let mut f = z.by_index(i).unwrap();
        let mut b = Vec::new();
        f.read_to_end(&mut b).unwrap();
        if f.name() == "Contents/section0.xml" {
            b = change(String::from_utf8(b).unwrap()).into_bytes();
        }
        w.start_file(
            f.name(),
            zip::write::SimpleFileOptions::default().compression_method(f.compression()),
        )
        .unwrap();
        w.write_all(&b).unwrap();
    }
    w.finish().unwrap().into_inner()
}
fn main() {
    // Fixed independent wire fixture: transparency=.2, radius=600, RGB0x123456.
    let fixed = [
        0, 0, 0, 0, 0, 2, 0, 0, 0, 205, 204, 76, 62, 0, 0, 22, 68, 0, 0, 0, 0, 86, 52, 18, 0, 0, 0,
        0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0,
    ];
    assert_eq!(
        rhwp::model::picture_glow::decode_hwp_glow(&fixed)
            .unwrap()
            .api_value(),
        json!({"color":"#123456","transparency":20,"radius":600})
    );
    let png = base64::engine::general_purpose::STANDARD.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9ZkAAAAASUVORK5CYII=").unwrap();
    let mut d = DocumentCore::new_empty();
    d.create_blank_document_native().unwrap();
    d.insert_text_native(0, 0, 0, "body preserved").unwrap();
    let r: Value = serde_json::from_str(
        &d.insert_picture_native(
            0,
            0,
            14,
            &[],
            &png,
            7200,
            3600,
            1,
            1,
            "png",
            "glow contract",
            None,
            None,
        )
        .unwrap(),
    )
    .unwrap();
    let ci = r["controlIdx"].as_u64().unwrap() as usize;
    d.set_picture_properties_native(0, 0, ci, "{}").unwrap();
    let before = properties(&d, ci);
    assert_eq!(
        before["pictureGlowSupported"], true,
        "the complete current engine must advertise glow support"
    );
    let normal_svg = d.render_page_svg_native(0).unwrap();
    let before_text = d.document().sections[0].paragraphs[0].text.clone();
    let snapshot = d.save_snapshot_native();
    let requested = json!({"color":"#123456", "transparency":20, "radius":600});
    d.set_picture_properties_native(0, 0, ci, &json!({"glow":requested}).to_string())
        .unwrap();
    assert_eq!(properties(&d, ci)["glow"], requested);
    assert_eq!(d.document().sections[0].paragraphs[0].text, before_text);
    let mut comparable = properties(&d, ci);
    comparable["glow"] = before["glow"].clone();
    assert_eq!(
        comparable, before,
        "all other exposed properties are preserved"
    );
    let glow_svg = d.render_page_svg_native(0).unwrap();
    assert_ne!(glow_svg, normal_svg);
    assert!(
        glow_svg.contains("feGaussianBlur") && glow_svg.contains("#123456"),
        "actual SVG contains the colored glow filter"
    );
    let layers = d.get_page_layer_tree_native(0).unwrap();
    assert!(
        layers.contains("\"glow\":{\"color\":\"#123456\""),
        "engine image paint JSON carries actual glow"
    );
    assert!(
        layers.contains("\"opacity\":0.7999999970197678") || layers.contains("\"opacity\":0.8")
    );
    let before_transition = d.save_snapshot_native();
    for transition in [r#"{"rotationAngle":30}"#, r#"{"treatAsChar":true}"#] {
        d.set_picture_properties_native(0, 0, ci, transition).unwrap();
        assert_eq!(properties(&d, ci)["glow"], requested);
        assert_eq!(properties(&d, ci)["pictureGlowSupported"], false);
        assert!(d.render_page_svg_native(0).unwrap().contains("feGaussianBlur"));
        d.restore_snapshot_native(before_transition).unwrap();
    }
    d.discard_snapshot_native(before_transition);
    for misplaced in [
        r##"[{"glow":{"color":"#123456","transparency":20,"radius":600}}]"##,
        r##"{"metadata":{"glow":{"color":"#123456","transparency":20,"radius":600}}}"##,
    ] {
        assert!(d
            .set_picture_properties_native(0, 0, ci, misplaced)
            .is_err());
        assert_eq!(d.render_page_svg_native(0).unwrap(), glow_svg);
    }
    d.set_picture_properties_native(
        0,
        0,
        ci,
        r##"{"\u0067low":{"color":"#123456","transparency":20,"radius":600}}"##,
    )
    .unwrap();
    assert_eq!(
        properties(&d, ci)["transparency"],
        before["transparency"],
        "escaped glow key cannot collide with picture transparency"
    );
    let after = d.save_snapshot_native();
    let mut reopens = 0;
    for bytes in [
        d.export_hwp_native().unwrap(),
        d.export_hwpx_native().unwrap(),
    ] {
        let reopened = DocumentCore::from_bytes(&bytes).unwrap();
        assert_eq!(properties(&reopened, ci)["glow"], requested);
        assert_eq!(reopened.render_page_svg_native(0).unwrap(), glow_svg);
        assert_eq!(
            reopened.document().sections[0].paragraphs[0].text,
            before_text
        );
        reopens += 1;
    }
    let imported_bytes = with_effect(&d.export_hwpx_native().unwrap());
    let imported = DocumentCore::from_bytes(&imported_bytes).unwrap();
    assert_eq!(properties(&imported, ci)["pictureGlowSupported"], false);
    let source_xml = section_xml(&imported_bytes);
    let saved_xml = section_xml(&imported.export_hwpx_native().unwrap());
    let effects = |s: &str| {
        let a = s.find("<hp:effects>").unwrap();
        let b = s[a..].find("</hp:effects>").unwrap() + a + 13;
        s[a..b].to_owned()
    };
    assert_eq!(
        effects(&saved_xml),
        effects(&source_xml),
        "untouched concurrent official effects survive HWPX export verbatim"
    );
    let unknown_bytes = {
        use std::io::{Read, Write};
        let base = d.export_hwpx_native().unwrap();
        let mut z = zip::ZipArchive::new(std::io::Cursor::new(base)).unwrap();
        let mut w = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        for i in 0..z.len() {
            let mut f = z.by_index(i).unwrap();
            let mut b = Vec::new();
            f.read_to_end(&mut b).unwrap();
            if f.name() == "Contents/section0.xml" {
                b = String::from_utf8(b)
                    .unwrap()
                    .replace(
                        "<hp:effectsColor type=",
                        "<hp:effectsColor vendorAttr=\"preserve\" type=",
                    )
                    .into_bytes();
            }
            w.start_file(
                f.name(),
                zip::write::SimpleFileOptions::default().compression_method(f.compression()),
            )
            .unwrap();
            w.write_all(&b).unwrap();
        }
        w.finish().unwrap().into_inner()
    };
    let unknown = DocumentCore::from_bytes(&unknown_bytes).unwrap();
    assert_eq!(properties(&unknown, ci)["pictureGlowSupported"], false);
    assert_eq!(
        effects(&section_xml(&unknown.export_hwpx_native().unwrap())),
        effects(&section_xml(&unknown_bytes))
    );
    let alias_bytes = {
        use std::io::{Read, Write};
        let base = d.export_hwpx_native().unwrap();
        let mut z = zip::ZipArchive::new(std::io::Cursor::new(base)).unwrap();
        let mut w = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
        for i in 0..z.len() {
            let mut f = z.by_index(i).unwrap();
            let mut b = Vec::new();
            f.read_to_end(&mut b).unwrap();
            if f.name() == "Contents/section0.xml" {
                let xml = String::from_utf8(b).unwrap();
                let a = xml.find("<hp:effects>").unwrap();
                let end = xml[a..].find("</hp:effects>").unwrap() + a + 13;
                let subtree = xml[a..end].replace("hp:", "p:");
                let xml = format!("{}{}{}", &xml[..a], subtree, &xml[end..]).replace(
                    "<hs:sec ",
                    "<hs:sec xmlns:p=\"http://www.hancom.co.kr/hwpml/2011/paragraph\" ",
                );
                roxmltree::Document::parse(&xml).unwrap();
                b = xml.into_bytes();
            }
            w.start_file(
                f.name(),
                zip::write::SimpleFileOptions::default().compression_method(f.compression()),
            )
            .unwrap();
            w.write_all(&b).unwrap();
        }
        w.finish().unwrap().into_inner()
    };
    let alias = DocumentCore::from_bytes(&alias_bytes).unwrap();
    assert_eq!(properties(&alias, ci)["glow"], requested);
    let alias_saved = section_xml(&alias.export_hwpx_native().unwrap());
    roxmltree::Document::parse(&alias_saved)
        .expect("retained effect aliases retain inherited namespace bindings");
    for empty in [false, true] {
        let bytes = rewrite_hwpx(&d.export_hwpx_native().unwrap(), |xml| {
            if empty {
                let a = xml.find("<hp:effects>").unwrap();
                let end = xml[a..].find("</hp:effects>").unwrap() + a + 13;
                format!(
                    "{}<hp:effects customAttr=\"preserve\"/>{}",
                    &xml[..a],
                    &xml[end..]
                )
            } else {
                xml.replace("<hp:effects>", "<hp:effects customAttr=\"preserve\">")
            }
        });
        let mut imported = DocumentCore::from_bytes(&bytes).unwrap();
        assert_eq!(properties(&imported, ci)["pictureGlowSupported"], false);
        let svg = imported.render_page_svg_native(0).unwrap();
        assert!(imported
            .set_picture_properties_native(0, 0, ci, &json!({"glow":requested}).to_string())
            .is_err());
        assert_eq!(imported.render_page_svg_native(0).unwrap(), svg);
        let saved = section_xml(&imported.export_hwpx_native().unwrap());
        assert!(saved.contains("<hp:effects customAttr=\"preserve\""));
        roxmltree::Document::parse(&saved).unwrap();
    }
    let vendor_bytes = rewrite_hwpx(&d.export_hwpx_native().unwrap(), |xml| {
        xml.replace("<hs:sec ", "<hs:sec xmlns:v=\"urn:vendor\" ")
            .replace("<hp:glow ", "<v:glow ")
            .replace("</hp:glow>", "</v:glow>")
    });
    let vendor = DocumentCore::from_bytes(&vendor_bytes).unwrap();
    assert_eq!(
        properties(&vendor, ci)["pictureGlowSupported"],
        false,
        "vendor glow local name is not Hancom glow"
    );
    let vendor_xml = section_xml(&vendor.export_hwpx_native().unwrap());
    assert!(vendor_xml.contains("<v:glow ") && vendor_xml.contains("xmlns:v=\"urn:vendor\""));
    roxmltree::Document::parse(&vendor_xml).unwrap();
    let vendor_empty_bytes = rewrite_hwpx(&d.export_hwpx_native().unwrap(), |xml| {
        let a = xml.find("<hp:effects>").unwrap();
        let end = xml[a..].find("</hp:effects>").unwrap() + a + 13;
        format!("{}<v:effects/>{}", &xml[..a], &xml[end..])
            .replace("<hs:sec ", "<hs:sec xmlns:v=\"urn:vendor\" ")
    });
    let vendor_empty = DocumentCore::from_bytes(&vendor_empty_bytes).unwrap();
    assert_eq!(
        properties(&vendor_empty, ci)["pictureGlowSupported"],
        false,
        "empty vendor effect stays read-only"
    );
    roxmltree::Document::parse(&section_xml(&vendor_empty.export_hwpx_native().unwrap())).unwrap();
    let hwp = DocumentCore::from_bytes(&d.export_hwp_native().unwrap()).unwrap();
    let Control::Picture(pic) = &hwp.document().sections[0].paragraphs[0].controls[ci] else {
        panic!("picture")
    };
    let raw = &pic.raw_picture_extra;
    assert_eq!(
        raw.len(),
        38,
        "documented glow-only extras:5header+4flags+20glow+9tail"
    );
    assert_eq!(&raw[5..9], &[2, 0, 0, 0], "glow bit1");
    assert_eq!(&raw[17..21], &[0, 0, 0, 0], "RGB color type0");
    assert_eq!(
        &raw[21..25],
        &[0x56, 0x34, 0x12, 0],
        "documented 0x00rrggbb"
    );
    assert_eq!(&raw[25..29], &[0, 0, 0, 0], "no extra color effects");
    d.restore_snapshot_native(snapshot).unwrap();
    assert_eq!(d.render_page_svg_native(0).unwrap(), normal_svg);
    d.restore_snapshot_native(after).unwrap();
    assert_eq!(d.render_page_svg_native(0).unwrap(), glow_svg);
    d.set_picture_properties_native(0, 0, ci, r#"{"glow":null}"#)
        .unwrap();
    assert_eq!(properties(&d, ci)["glow"], Value::Null);
    assert_eq!(d.render_page_svg_native(0).unwrap(), normal_svg);
    d.set_picture_properties_native(0,0,ci,&json!({"glow":requested,"description":"quoted \"transparency\": 99 preserved","transparency":18}).to_string()).unwrap();
    assert_eq!(properties(&d, ci)["transparency"], 18);
    assert_eq!(
        properties(&d, ci)["description"],
        "quoted \"transparency\": 99 preserved"
    );
    d.set_picture_properties_native(0, 0, ci, r#"{"glow":null,"rotationAngle":30}"#)
        .unwrap();
    assert_eq!(properties(&d, ci)["rotationAngle"], 30);
    assert_eq!(properties(&d, ci)["glow"], Value::Null);
    d.discard_snapshot_native(snapshot);
    d.discard_snapshot_native(after);
    println!(
        "{}",
        json!({"synthetic":true,"glow":"passed","reopens":reopens,"snapshotUndoRedo":true,"documentedHwpBytes":true,"actualSVG":true,"GUI":false})
    );
}
