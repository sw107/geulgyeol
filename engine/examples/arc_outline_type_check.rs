//! Focused synthetic Arc closure authoring and retained geometry proof. No GUI/filesystem cleanup.
use rhwp::{DocumentCore,model::control::Control};
use serde_json::{json,Value};
fn props(d:&DocumentCore,ci:usize)->Value {serde_json::from_str(&d.get_shape_properties_native(0,0,ci).unwrap()).unwrap()}
fn fixture()->(DocumentCore,usize) {
 let mut d=DocumentCore::new_empty();d.create_blank_document_native().unwrap();d.insert_text_native(0,0,0,"body retained").unwrap();
 let r:Value=serde_json::from_str(&d.create_shape_control_native(0,0,3,7200,3600,16000,18000,false,"InFrontOfText","arc",false,false,&[]).unwrap()).unwrap();
 let ci=r["controlIdx"].as_u64().unwrap() as usize;
 let mut source=d.document().clone();
 let Control::Shape(shape)=&mut source.sections[0].paragraphs[0].controls[ci] else {panic!("shape")};
 let rhwp::model::shape::ShapeObject::Arc(arc)=shape.as_mut() else {panic!("arc")};
 arc.center=rhwp::model::Point{x:3377,y:1991};arc.axis1=rhwp::model::Point{x:6943,y:1653};arc.axis2=rhwp::model::Point{x:3821,y:-87};
 arc.drawing.shape_attr.original_width=9901;arc.drawing.shape_attr.original_height=4403;
 arc.drawing.shape_attr.current_width=7603;arc.drawing.shape_attr.current_height=3607;
 arc.drawing.border_line.color=0x80563412;arc.drawing.fill.alpha=1;
 arc.drawing.shadow_type=1;arc.drawing.shadow_color=0x80563412;arc.drawing.shadow_offset_x=87;arc.drawing.shadow_offset_y=-631;arc.drawing.shadow_alpha=1;
 d.set_document(source);(d,ci)
}
fn main(){
 let (mut d,ci)=fixture();let before=props(&d,ci);
 assert_eq!(before["arcType"],0,"native query exposes the original Arc closure");
 assert_eq!(before["arcOutlineTypeSupported"],true,"ordinary root Arc exposes actual edit capability");
 let snapshot=d.save_snapshot_native();let initial_svg=d.render_page_svg_native(0).unwrap();
 let source=serde_json::to_value(&d.document().sections[0].paragraphs[0].controls[ci]).unwrap();
 for closure in [1,2,0] {
  d.set_shape_properties_native(0,0,ci,&json!({"arcType":closure}).to_string()).unwrap();
  assert_eq!(props(&d,ci)["arcType"],closure);
  let mut after=serde_json::to_value(&d.document().sections[0].paragraphs[0].controls[ci]).unwrap();
  let Control::Shape(shape)=&d.document().sections[0].paragraphs[0].controls[ci] else {panic!("shape")};
  let rhwp::model::shape::ShapeObject::Arc(arc)=shape.as_ref() else {panic!("arc")};assert_eq!(arc.arc_type,closure);
  after["Shape"]["Arc"]["arc_type"]=json!(0);
  assert_eq!(after,source,"closure-only change preserves complete original shape model");
  let svg=d.render_page_svg_native(0).unwrap();let xml=roxmltree::Document::parse(&svg).unwrap();
  let path=xml.descendants().find(|n|n.has_tag_name("path") && n.attribute("d").is_some_and(|d|d.contains(" A"))).expect("actual affine Arc SVG path");
  let data=path.attribute("d").unwrap();
  assert_eq!(data.ends_with('Z'),closure!=0,"actual SVG closure command");
  assert_eq!(data.contains(" L"),closure==1,"only Pie adds original center line");
  for bytes in [d.export_hwp_with_adapter_snapshot().unwrap(),d.export_hwpx_native().unwrap()] {
   let reopened=DocumentCore::from_bytes(&bytes).unwrap();assert_eq!(props(&reopened,ci)["arcType"],closure);
   let Control::Shape(restored)=&reopened.document().sections[0].paragraphs[0].controls[ci] else {panic!("shape")};
   let rhwp::model::shape::ShapeObject::Arc(restored)=restored.as_ref() else {panic!("arc")};
   assert_eq!((restored.center.x,restored.center.y,restored.axis1.x,restored.axis1.y,restored.axis2.x,restored.axis2.y),(3377,1991,6943,1653,3821,-87));
   assert_eq!((restored.common.width,restored.common.height),(7200,3600));
   assert_eq!((restored.drawing.shape_attr.original_width,restored.drawing.shape_attr.original_height,restored.drawing.shape_attr.current_width,restored.drawing.shape_attr.current_height),(9901,4403,7603,3607));
   assert_eq!(reopened.render_page_svg_native(0).unwrap(),svg,"two formats retain exact rendered original axes/style");
  }
 }
 d.set_shape_properties_native(0,0,ci,r#"{"arcType":2}"#).unwrap();let final_svg=d.render_page_svg_native(0).unwrap();let after=d.save_snapshot_native();
 d.restore_snapshot_native(snapshot).unwrap();assert_eq!(d.render_page_svg_native(0).unwrap(),initial_svg);
 d.restore_snapshot_native(after).unwrap();assert_eq!(d.render_page_svg_native(0).unwrap(),final_svg);d.discard_snapshot_native(snapshot);d.discard_snapshot_native(after);
 let full=props(&d,ci);assert_eq!(serde_json::from_str::<Value>(&d.set_shape_properties_native(0,0,ci,&full.to_string()).unwrap()).unwrap()["changed"],false);
 for invalid in [r#"{"arcType":-1}"#,r#"{"arcType":3}"#,r#"{"arcType":1.5}"#,r#"{"arcType":"1"}"#,r#"{"arcType":null}"#,r#"[{"arcType":1}]"#,r#"{"nested":{"arcType":1}}"#,
  r#"{"arcType":1,"rotationAngle":30,"description":"must retain"}"#,r#"{"arcType":1,"treatAsChar":true}"#,r#"{"arcType":1,"horzFlip":true}"#,r#"{"arcType":1,"fillType":"gradient"}"#,
  r#"{"arcType":1,"shadowAlpha":128}"#] {
  let before=serde_json::to_value(&d.document().sections[0].paragraphs[0].controls[ci]).unwrap();assert!(d.set_shape_properties_native(0,0,ci,invalid).is_err(),"invalid or unsupported Arc request: {invalid}");
  assert_eq!(serde_json::to_value(&d.document().sections[0].paragraphs[0].controls[ci]).unwrap(),before);
 }
 d.set_shape_properties_native(0,0,ci,r#"{"arcType":2,"description":"explicit other edit"}"#).unwrap();assert_eq!(props(&d,ci)["description"],"explicit other edit");
 d.set_shape_properties_native(0,0,ci,r#"{"rotationAngle":30}"#).unwrap();assert_eq!(props(&d,ci)["arcOutlineTypeSupported"],false);assert!(d.set_shape_properties_native(0,0,ci,r#"{"arcType":1}"#).is_err());
 d.set_shape_properties_native(0,0,ci,&props(&d,ci).to_string()).unwrap();
 let (mut unknown,uci)=fixture();let mut raw=unknown.document().clone();let Control::Shape(shape)=&mut raw.sections[0].paragraphs[0].controls[uci] else {panic!("shape")};let rhwp::model::shape::ShapeObject::Arc(arc)=shape.as_mut() else {panic!("arc")};arc.arc_type=7;unknown.set_document(raw);
 assert_eq!(props(&unknown,uci)["arcType"],7);assert_eq!(props(&unknown,uci)["arcOutlineTypeSupported"],false);
 let before=serde_json::to_value(&unknown.document().sections[0].paragraphs[0].controls[uci]).unwrap();assert!(unknown.set_shape_properties_native(0,0,uci,r#"{"arcType":1}"#).is_err());assert_eq!(serde_json::to_value(&unknown.document().sections[0].paragraphs[0].controls[uci]).unwrap(),before);
 println!("{}",json!({"synthetic":true,"query":true,"closures":[0,1,2],"nonDefaultAffineAxes":true,"exactSource":true,"twoFormats":true,"actualSVG":true,"history":true,"guards":true,"unknownKindReadOnly":true,"GUI":false}));
}
