//! Read-only production-contract probe: existing model/render/wire, no authoring changes.
use rhwp::{
    model::{
        control::Control,
        style::{Fill, FillType, GradientFill},
    },
    DocumentCore,
};
use serde_json::{json, Value};
fn probe_existing() {
    let mut rows = Vec::new();
    for kind in ["rectangle", "ellipse"] {
        for angle in [0, 45, 90, 135, 225, 270] {
            let mut d = DocumentCore::new_empty();
            d.create_blank_document_native().unwrap();
            d.insert_text_native(0, 0, 0, "body한글🙂 retained")
                .unwrap();
            let r: Value = serde_json::from_str(
                &d.create_shape_control_native(
                    0,
                    0,
                    3,
                    7201,
                    3601,
                    16000,
                    18000,
                    false,
                    "InFrontOfText",
                    kind,
                    false,
                    false,
                    &[],
                )
                .unwrap(),
            )
            .unwrap();
            let ci = r["controlIdx"].as_u64().unwrap() as usize;
            let mut source = d.document().clone();
            let Control::Shape(s) = &mut source.sections[0].paragraphs[0].controls[ci] else {
                panic!()
            };
            s.drawing_mut().unwrap().fill = Fill {
                fill_type: FillType::Gradient,
                gradient: Some(GradientFill {
                    gradient_type: 1,
                    angle,
                    center_x: 0,
                    center_y: 0,
                    blur: 50,
                    step_center: 50,
                    colors: vec![0x80563412, 0x00336699],
                    positions: vec![],
                }),
                alpha: 1,
                ..Default::default()
            };
            d.set_document(source);
            let q: Value =
                serde_json::from_str(&d.get_shape_properties_native(0, 0, ci).unwrap()).unwrap();
            assert_eq!(
                q["shapeGradientColorsSupported"], true,
                "root standard gradient exposes supported color authoring"
            );
            let body = d.get_page_text_layout_native(0).unwrap();
            let caret = d.get_cursor_rect_native(0, 0, 2).unwrap();
            let svg = d.render_page_svg_native(0).unwrap();
            let xml = roxmltree::Document::parse(&svg).unwrap();
            let grad = xml
                .descendants()
                .find(|n| n.has_tag_name("linearGradient"))
                .expect("real linear gradient");
            let stops: Vec<_> = grad
                .children()
                .filter(|n| n.has_tag_name("stop"))
                .map(|n| json!({"offset":n.attribute("offset"),"color":n.attribute("stop-color")}))
                .collect();
            assert_eq!(
                stops,
                json!([{"offset":"0.0%","color":"#123456"},{"offset":"100.0%","color":"#996633"}])
                    .as_array()
                    .unwrap()
                    .clone()
            );
            let mut reopened = Vec::new();
            for (format, bytes) in [
                ("hwp", d.export_hwp_with_adapter_snapshot().unwrap()),
                ("hwpx", d.export_hwpx_native().unwrap()),
            ] {
                let x = DocumentCore::from_bytes(&bytes).unwrap();
                let Control::Shape(s) = &x.document().sections[0].paragraphs[0].controls[ci] else {
                    panic!()
                };
                let f = &s.drawing().unwrap().fill;
                let g = f.gradient.as_ref().unwrap();
                assert_eq!(g.colors, vec![0x80563412, 0x00336699]);
                assert!(g.positions.is_empty());
                assert_eq!(g.gradient_type, 1);
                assert_eq!(g.angle, angle);
                assert_eq!(g.blur, 50);
                assert_eq!(g.step_center, 50);
                assert_eq!(f.alpha, 1);
                assert_eq!(x.render_page_svg_native(0).unwrap(), svg);
                assert_eq!(x.get_page_text_layout_native(0).unwrap(), body);
                assert_eq!(x.get_cursor_rect_native(0, 0, 2).unwrap(), caret);
                reopened.push(format);
            }
            rows.push(json!({"shape":kind,"angle":angle,"SVGcoords":[grad.attribute("x1"),grad.attribute("y1"),grad.attribute("x2"),grad.attribute("y2")],"stops":stops,"reopens":reopened,"exactSVG":true,"bodyCaretPreserved":true}));
        }
    }
    println!(
        "{}",
        json!({"status":"passed","scope":"existing standard gradient model, no product changes","rows":rows})
    );
}

fn fixture(kind: &str, mode: FillType) -> (DocumentCore, usize) {
    let mut d = DocumentCore::new_empty();
    d.create_blank_document_native().unwrap();
    d.insert_text_native(0, 0, 0, "Body한글🙂 retained")
        .unwrap();
    let r: Value = serde_json::from_str(
        &d.create_shape_control_native(
            0,
            0,
            3,
            7201,
            7201,
            16000,
            18000,
            false,
            "InFrontOfText",
            kind,
            false,
            false,
            &[],
        )
        .unwrap(),
    )
    .unwrap();
    let ci = r["controlIdx"].as_u64().unwrap() as usize;
    if kind == "textbox" {
        d.insert_text_in_cell_by_path(0, 0, &[(ci, 0, 0)], 0, "한글 A retained")
            .unwrap();
    }
    d.set_shape_properties_native(
        0,
        0,
        ci,
        r#"{"hasCaption":true,"captionDirection":"Top","captionWidth":13,"captionSpacing":13}"#,
    )
    .unwrap();
    let mut model = d.document().clone();
    let Control::Shape(s) = &mut model.sections[0].paragraphs[0].controls[ci] else {
        panic!()
    };
    let drawing = s.drawing_mut().unwrap();
    drawing.border_line.color = 0x80563412;
    drawing.border_line.width = 33;
    drawing.shadow_type = 1;
    drawing.shadow_color = 0x80563412;
    drawing.shadow_offset_x = 87;
    drawing.shadow_offset_y = -631;
    drawing.shadow_alpha = 1;
    drawing.fill = Fill {
        fill_type: mode,
        alpha: 1,
        ..Default::default()
    };
    if mode == FillType::Gradient {
        drawing.fill.gradient = Some(GradientFill {
            gradient_type: 1,
            angle: 73,
            center_x: 17,
            center_y: 83,
            blur: 71,
            step_center: 29,
            colors: vec![0x80563412, 0x00336699],
            positions: vec![],
        });
    }
    if mode == FillType::Solid {
        drawing.fill.solid = Some(rhwp::model::style::SolidFill {
            background_color: 0x80563412,
            pattern_color: 0,
            pattern_type: -1,
        });
    }
    if let Some(tb) = drawing.text_box.as_mut() {
        tb.margin_left = 13;
        tb.margin_right = 13;
        tb.margin_top = 13;
        tb.margin_bottom = 13;
    }
    drawing.caption.as_mut().unwrap().vert_align = rhwp::model::shape::CaptionVertAlign::Center;
    d.set_document(model);
    (d, ci)
}
fn query(d: &DocumentCore, c: usize) -> Value {
    serde_json::from_str(&d.get_shape_properties_native(0, 0, c).unwrap()).unwrap()
}
fn change(d: &mut DocumentCore, c: usize, mut v: Value) -> Value {
    let state: Value =
        serde_json::from_str(&d.get_shape_gradient_state_native(0, 0, c).unwrap()).unwrap();
    v["expectedToken"] = state["token"].clone();
    serde_json::from_str(
        &d.set_shape_gradient_colors_native(0, 0, c, &v.to_string())
            .unwrap(),
    )
    .unwrap()
}
fn shape(d: &DocumentCore, c: usize) -> &rhwp::model::shape::ShapeObject {
    let Control::Shape(s) = &d.document().sections[0].paragraphs[0].controls[c] else {
        panic!()
    };
    s
}
fn verify_reopen(d: &DocumentCore, c: usize, expected_svg: &str) -> usize {
    for bytes in [
        d.export_hwp_with_adapter_snapshot().unwrap(),
        d.export_hwpx_native().unwrap(),
    ] {
        let x = DocumentCore::from_bytes(&bytes).unwrap();
        let before = shape(d, c);
        let after = shape(&x, c);
        assert_eq!(
            serde_json::to_value(&after.drawing().unwrap().fill).unwrap(),
            serde_json::to_value(&before.drawing().unwrap().fill).unwrap()
        );
        assert_eq!(x.render_page_svg_native(0).unwrap(), expected_svg);
        assert_eq!(query(&x, c)["captionVertAlign"], "Center");
    }
    2
}
fn main() {
    probe_existing();
    let mut reopens = 0;
    let mut pairs = 0;
    for kind in ["rectangle", "ellipse"] {
        let (mut d, c) = fixture(kind, FillType::Gradient);
        let original = d.document().clone();
        let before = serde_json::to_value(shape(&d, c)).unwrap();
        let svg = d.render_page_svg_native(0).unwrap();
        let body = d.get_page_text_layout_native(0).unwrap();
        let caret = d.get_cursor_rect_native(0, 0, 2).unwrap();
        let state = d.get_shape_gradient_state_native(0, 0, c).unwrap();
        d.export_hwp_with_adapter_snapshot().unwrap();
        d.export_hwpx_native().unwrap();
        assert_eq!(d.get_shape_gradient_state_native(0, 0, c).unwrap(), state);
        assert_eq!(
            change(&mut d, c, json!({"endColor":0x336699}))["changed"],
            false
        );
        assert_eq!(d.render_page_svg_native(0).unwrap(), svg);
        if kind == "rectangle" {
            if let Some(dir) = std::env::var_os("GEULGYEOL_SHAPE_GRADIENT_FIXTURE_DIR") {
                let p = std::path::Path::new(&dir);
                std::fs::write(
                    p.join("source.hwp"),
                    d.export_hwp_with_adapter_snapshot().unwrap(),
                )
                .unwrap();
                std::fs::write(p.join("source.hwpx"), d.export_hwpx_native().unwrap()).unwrap();
            }
        }
        let first = d.save_snapshot_native();
        change(&mut d, c, json!({"endColor":0xabcdef}));
        let mut expected = original.clone();
        let Control::Shape(s) = &mut expected.sections[0].paragraphs[0].controls[c] else {
            panic!()
        };
        s.drawing_mut()
            .unwrap()
            .fill
            .gradient
            .as_mut()
            .unwrap()
            .colors[1] = 0xabcdef;
        assert_eq!(
            serde_json::to_value(&d.document().sections[0].paragraphs).unwrap(),
            serde_json::to_value(&expected.sections[0].paragraphs).unwrap()
        );
        assert_eq!(query(&d, c)["gradientColors"][0], 0x80563412u32);
        assert_eq!(query(&d, c)["fillAlpha"], 1);
        assert_eq!(d.get_page_text_layout_native(0).unwrap(), body);
        assert_eq!(d.get_cursor_rect_native(0, 0, 2).unwrap(), caret);
        let after_svg = d.render_page_svg_native(0).unwrap();
        assert!(after_svg.contains("#efcdab"));
        assert_ne!(after_svg, svg);
        reopens += verify_reopen(&d, c, &after_svg);
        let second = d.save_snapshot_native();
        d.restore_snapshot_native(first).unwrap();
        assert_eq!(serde_json::to_value(shape(&d, c)).unwrap(), before);
        assert_eq!(d.render_page_svg_native(0).unwrap(), svg);
        d.restore_snapshot_native(second).unwrap();
        assert_eq!(d.render_page_svg_native(0).unwrap(), after_svg);
        d.discard_snapshot_native(first);
        d.discard_snapshot_native(second);
        pairs += 1;
        change(&mut d, c, json!({"angle":135}));
        let after_angle = d.render_page_svg_native(0).unwrap();
        assert_ne!(after_angle, after_svg);
        assert_eq!(
            shape(&d, c)
                .drawing()
                .unwrap()
                .fill
                .gradient
                .as_ref()
                .unwrap()
                .colors,
            [0x80563412, 0xabcdef]
        );
        reopens += verify_reopen(&d, c, &after_angle);
    }
    for kind in ["rectangle", "ellipse"] {
        for mode in [FillType::None, FillType::Solid] {
            let (mut d, c) = fixture(kind, mode);
            let original = d.document().clone();
            let before = d.render_page_svg_native(0).unwrap();
            let snap = d.save_snapshot_native();
            change(
                &mut d,
                c,
                json!({"activate":true,"startColor":0x563412,"endColor":0x336699}),
            );
            let f = &shape(&d, c).drawing().unwrap().fill;
            let g = f.gradient.as_ref().unwrap();
            assert_eq!(
                (
                    g.gradient_type,
                    g.angle,
                    g.center_x,
                    g.center_y,
                    g.blur,
                    g.step_center
                ),
                (1, 90, 0, 0, 50, 50)
            );
            assert_eq!(f.alpha, 1);
            assert!(f.solid.is_none() && f.image.is_none() && g.positions.is_empty());
            let mut expected = original;
            let Control::Shape(s) = &mut expected.sections[0].paragraphs[0].controls[c] else {
                panic!()
            };
            s.drawing_mut().unwrap().fill = f.clone();
            assert_eq!(
                serde_json::to_value(&d.document().sections[0].paragraphs).unwrap(),
                serde_json::to_value(&expected.sections[0].paragraphs).unwrap()
            );
            let after = d.render_page_svg_native(0).unwrap();
            assert!(after.contains("linearGradient"));
            reopens += verify_reopen(&d, c, &after);
            d.restore_snapshot_native(snap).unwrap();
            assert_eq!(d.render_page_svg_native(0).unwrap(), before);
            d.discard_snapshot_native(snap);
            pairs += 1;
        }
    }
    let (mut textbox, tc) = fixture("textbox", FillType::Gradient);
    let ts: Value =
        serde_json::from_str(&textbox.get_shape_gradient_state_native(0, 0, tc).unwrap()).unwrap();
    assert_eq!(ts["supported"], false);
    let before = serde_json::to_value(shape(&textbox, tc)).unwrap();
    let svg = textbox.render_page_svg_native(0).unwrap();
    assert!(textbox
        .set_shape_gradient_colors_native(
            0,
            0,
            tc,
            &json!({"endColor":0,"expectedToken":ts["token"]}).to_string()
        )
        .is_err());
    assert_eq!(serde_json::to_value(shape(&textbox, tc)).unwrap(), before);
    assert_eq!(textbox.render_page_svg_native(0).unwrap(), svg);
    let (mut d, c) = fixture("rectangle", FillType::Gradient);
    let original = d.document().clone();
    for case in [
        "locked",
        "inline",
        "rotated",
        "skew",
        "nonfinite",
        "type",
        "multi",
        "positions",
        "center",
        "blur",
        "step",
        "mixed",
        "dormant",
    ] {
        let mut raw = original.clone();
        let Control::Shape(s) = &mut raw.sections[0].paragraphs[0].controls[c] else {
            panic!()
        };
        match case {
            "locked" => s.common_mut().locked = true,
            "inline" => s.common_mut().treat_as_char = true,
            "rotated" => s.drawing_mut().unwrap().shape_attr.rotation_angle = 30,
            "skew" => s.drawing_mut().unwrap().shape_attr.render_b = 0.2,
            "nonfinite" => s.drawing_mut().unwrap().shape_attr.render_b = f64::NAN,
            "type" => {
                s.drawing_mut()
                    .unwrap()
                    .fill
                    .gradient
                    .as_mut()
                    .unwrap()
                    .gradient_type = 2
            }
            "multi" => s
                .drawing_mut()
                .unwrap()
                .fill
                .gradient
                .as_mut()
                .unwrap()
                .colors
                .push(0),
            "positions" => {
                s.drawing_mut()
                    .unwrap()
                    .fill
                    .gradient
                    .as_mut()
                    .unwrap()
                    .positions = vec![0, 100]
            }
            "center" => {
                s.drawing_mut()
                    .unwrap()
                    .fill
                    .gradient
                    .as_mut()
                    .unwrap()
                    .center_x = 101
            }
            "blur" => {
                s.drawing_mut()
                    .unwrap()
                    .fill
                    .gradient
                    .as_mut()
                    .unwrap()
                    .blur = 171
            }
            "step" => {
                s.drawing_mut()
                    .unwrap()
                    .fill
                    .gradient
                    .as_mut()
                    .unwrap()
                    .step_center = 101
            }
            "mixed" => s.drawing_mut().unwrap().fill.solid = Some(Default::default()),
            _ => s.drawing_mut().unwrap().fill.fill_type = FillType::Solid,
        };
        d.set_document(raw);
        let state: Value =
            serde_json::from_str(&d.get_shape_gradient_state_native(0, 0, c).unwrap()).unwrap();
        assert_eq!(state["supported"], false, "{case}");
        let request = json!({"endColor":0,"expectedToken":state["token"]}).to_string();
        assert!(d
            .set_shape_gradient_colors_native(0, 0, c, &request)
            .is_err());
    }
    d.set_document(original);
    let token: Value =
        serde_json::from_str(&d.get_shape_gradient_state_native(0, 0, c).unwrap()).unwrap();
    let before = serde_json::to_value(shape(&d, c)).unwrap();
    for bad in [
        json!({"angle":360}),
        json!({"angle":-1}),
        json!({"angle":1.5}),
        json!({"angle":"90"}),
        json!({"endColor":0x1000000}),
        json!({"endColor":null}),
        json!({"colors":[0,1]}),
        json!({"activate":true,"startColor":0,"endColor":1}),
    ] {
        let mut request = bad;
        request["expectedToken"] = token["token"].clone();
        assert!(d
            .set_shape_gradient_colors_native(0, 0, c, &request.to_string())
            .is_err());
        assert_eq!(serde_json::to_value(shape(&d, c)).unwrap(), before);
    }
    let stale = json!({"expectedToken":"stale","endColor":0}).to_string();
    assert!(d.set_shape_gradient_colors_native(0, 0, c, &stale).is_err());
    println!(
        "{}",
        json!({"status":"passed","APIformatReopens":reopens,"snapshotPairs":pairs,"unsupportedBoundaries":14,"twoColorActualSVG":true,"textCaptionShadowLineHUPreserved":true,"canonicalActivation":true})
    );
}
