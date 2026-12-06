//! Finite root textbox model/wire/geometry proof. Synthetic, in memory, no GUI.
use rhwp::{DocumentCore,model::{control::Control,shape::TextBox}};
use serde_json::{json,Value};
fn props(d:&DocumentCore,ci:usize)->Value {serde_json::from_str(&d.get_shape_properties_native(0,0,ci).unwrap()).unwrap()}
fn textbox_mut(d:&mut rhwp::model::document::Document,ci:usize)->&mut TextBox {let Control::Shape(shape)=&mut d.sections[0].paragraphs[0].controls[ci] else {panic!("shape")};shape.drawing_mut().unwrap().text_box.as_mut().unwrap()}
fn source(d:&DocumentCore,ci:usize)->Value {serde_json::to_value(&d.document().sections[0].paragraphs[0].controls[ci]).unwrap()}
fn fixture()->(DocumentCore,usize) {
 let mut d=DocumentCore::new_empty();d.create_blank_document_native().unwrap();
 let r:Value=serde_json::from_str(&d.create_shape_control_native(0,0,0,10800,14400,16000,18000,false,"InFrontOfText","textbox",false,false,&[]).unwrap()).unwrap();let ci=r["controlIdx"].as_u64().unwrap() as usize;
 d.insert_text_in_cell_by_path(0,0,&[(ci,0,0)],0,"가A나B").unwrap();
 let mut doc=d.document().clone();let tb=textbox_mut(&mut doc,ci);tb.margin_left=87;tb.margin_top=87;tb.margin_right=87;tb.margin_bottom=87;
 let Control::Shape(shape)=&mut doc.sections[0].paragraphs[0].controls[ci] else {panic!("shape")};let draw=shape.drawing_mut().unwrap();draw.fill.alpha=1;draw.border_line.color=0x80563412;draw.shadow_color=0x80563412;draw.shadow_type=1;draw.shadow_offset_x=87;draw.shadow_offset_y=-631;draw.shadow_alpha=1;
 d.set_document(doc);(d,ci)
}
fn vertical_runs(v:&Value,out:&mut Vec<Value>) {match v {Value::Object(o)=>{if o.get("isVertical")==Some(&json!(true)) && o.get("type")==Some(&json!("textRun")) {out.push(v.clone());}for x in o.values(){vertical_runs(x,out);}},Value::Array(a)=>for x in a{vertical_runs(x,out);},_=>{}}}
fn glyphs(d:&DocumentCore)->Vec<Value> {let tree:Value=serde_json::from_str(&d.get_page_layer_tree_native(0).unwrap()).unwrap();let mut out=Vec::new();vertical_runs(&tree,&mut out);out}
fn main(){
 let (mut d,ci)=fixture();assert_eq!(props(&d,ci)["tbTextDirection"],0);assert_eq!(props(&d,ci)["tbVerticalWritingSupported"],true);
 let before=source(&d,ci);let before_svg=d.render_page_svg_native(0).unwrap();let undo=d.save_snapshot_native();
 for mode in [1,2,0] {
  d.set_shape_properties_native(0,0,ci,&json!({"tbTextDirection":mode}).to_string()).unwrap();assert_eq!(props(&d,ci)["tbTextDirection"],mode);
  let mut expected=before.clone();expected["Shape"]["Rectangle"]["drawing"]["text_box"]["list_attr"]=json!(mode);expected["Shape"]["Rectangle"]["drawing"]["text_box"]["vertical_all"]=json!(mode==2);
  assert_eq!(source(&d,ci),expected,"only intentional direction fields mutate; text/styles/geometry/raw metadata preserved");
  let svg=d.render_page_svg_native(0).unwrap();
  if mode!=0 {let runs=glyphs(&d);assert_eq!(runs.iter().map(|r|r["text"].as_str().unwrap()).collect::<Vec<_>>(),vec!["가","A","나","B"]);for run in &runs {let latin=matches!(run["text"].as_str(),Some("A"|"B"));assert_eq!(run["rotation"].as_f64().unwrap(),if latin && mode==1 {90.0}else{0.0});
    let bbox=&run["bbox"];let hit:Value=serde_json::from_str(&d.hit_test_native(0,bbox["x"].as_f64().unwrap()+bbox["width"].as_f64().unwrap()/2.0,bbox["y"].as_f64().unwrap()+bbox["height"].as_f64().unwrap()/4.0).unwrap()).unwrap();assert_eq!(hit["cursorRect"]["writingMode"],"vertical-rl");}
  }
  for bytes in [d.export_hwp_with_adapter_snapshot().unwrap(),d.export_hwpx_native().unwrap()] {
   let reopened=DocumentCore::from_bytes(&bytes).unwrap();assert_eq!(props(&reopened,ci)["tbTextDirection"],mode);assert_eq!(props(&reopened,ci)["tbVerticalWritingSupported"],true);assert_eq!(reopened.render_page_svg_native(0).unwrap(),svg,"both formats preserve actual glyph geometry/orientation");
  }
 }
 assert_eq!(d.render_page_svg_native(0).unwrap(),before_svg);d.set_shape_properties_native(0,0,ci,r#"{"tbTextDirection":2}"#).unwrap();let after_svg=d.render_page_svg_native(0).unwrap();let redo=d.save_snapshot_native();d.restore_snapshot_native(undo).unwrap();assert_eq!(d.render_page_svg_native(0).unwrap(),before_svg);d.restore_snapshot_native(redo).unwrap();assert_eq!(d.render_page_svg_native(0).unwrap(),after_svg);d.discard_snapshot_native(undo);d.discard_snapshot_native(redo);
 let before=source(&d,ci);let echo=props(&d,ci).to_string();assert_eq!(serde_json::from_str::<Value>(&d.set_shape_properties_native(0,0,ci,&echo).unwrap()).unwrap()["changed"],false);assert_eq!(source(&d,ci),before);
 for invalid in [r#"{"tbTextDirection":-1}"#,r#"{"tbTextDirection":3}"#,r#"{"tbTextDirection":1.5}"#,r#"{"tbTextDirection":null}"#,r#"{"tbTextDirection":"1"}"#,r#"[{"tbTextDirection":1}]"#,r#"{"x":{"tbTextDirection":1}}"#,
  r#"{"tbTextDirection":1,"rotationAngle":30,"description":"must retain"}"#,r#"{"tbTextDirection":1,"treatAsChar":true}"#,r#"{"tbTextDirection":1,"tbMarginTop":20000}"#,r#"{"tbTextDirection":1,"shadowAlpha":128}"#] {
  assert!(d.set_shape_properties_native(0,0,ci,invalid).is_err(),"invalid/unsupported request: {invalid}");assert_eq!(source(&d,ci),before);
 }
 d.set_shape_properties_native(0,0,ci,r#"{"tbTextDirection":2,"description":"explicit other edit"}"#).unwrap();assert_eq!(props(&d,ci)["description"],"explicit other edit");
 for kind in ["lineheight","indent","overflow","emoji","alignment","relative","legacyAll","unknown"] {
  let (mut unsupported,uci)=fixture();let mut doc=unsupported.document().clone();
  match kind {"lineheight"=>textbox_mut(&mut doc,uci).paragraphs[0].line_segs[0].line_height=50000,
   "indent"=>{doc.doc_info.para_shapes[0].indent=50000;textbox_mut(&mut doc,uci).list_attr=1;},
   "overflow"=>textbox_mut(&mut doc,uci).paragraphs[0].text="가".repeat(64),
   "emoji"=>textbox_mut(&mut doc,uci).paragraphs[0].text="가🙂나".into(),
   "alignment"=>textbox_mut(&mut doc,uci).list_attr|=0x20,
   "relative"=>{let Control::Shape(shape)=&mut doc.sections[0].paragraphs[0].controls[uci] else {panic!("shape")};shape.common_mut().width_criterion=rhwp::model::shape::SizeCriterion::Para;},
   "legacyAll"=>{let tb=textbox_mut(&mut doc,uci);tb.list_attr=1;tb.vertical_all=true;},
   _=>textbox_mut(&mut doc,uci).list_attr=7,}
  unsupported.set_document(doc);assert_eq!(props(&unsupported,uci)["tbVerticalWritingSupported"],false,"unsupported source stays read-only: {kind}");let original=source(&unsupported,uci);let target=if kind=="indent" {2}else{1};assert!(unsupported.set_shape_properties_native(0,0,uci,&json!({"tbTextDirection":target}).to_string()).is_err());assert_eq!(source(&unsupported,uci),original);
  if kind=="indent" {let runs=glyphs(&unsupported);let a=runs.iter().find(|r|r["text"]=="A").unwrap();assert!((a["bbox"]["height"].as_f64().unwrap()-a["style"]["fontSize"].as_f64().unwrap()/2.0).abs()<0.001,"unsupported root retains old half-cell Latin advance");}
  if kind=="legacyAll" {let no_op=props(&unsupported,uci).to_string();unsupported.set_shape_properties_native(0,0,uci,&no_op).unwrap();assert_eq!(source(&unsupported,uci),original,"legacy code1+ALL source is never normalized by query/echo");for bytes in [unsupported.export_hwp_with_adapter_snapshot().unwrap(),unsupported.export_hwpx_native().unwrap()] {let reopened=DocumentCore::from_bytes(&bytes).unwrap();assert_eq!(props(&reopened,uci)["tbTextDirection"],2);assert!(glyphs(&reopened).iter().all(|r|r["rotation"].as_f64()==Some(0.0)),"future known ALL wire uses upright code2; this is an explicit semantic correction");}assert_eq!(source(&unsupported,uci),original);}
 }
 let (mut retained,rci)=fixture();retained.set_shape_properties_native(0,0,rci,r#"{"tbTextDirection":2}"#).unwrap();retained.set_shape_properties_native(0,0,rci,r#"{"rotationAngle":30}"#).unwrap();let projected=glyphs(&retained);let a=projected.iter().find(|r|r["text"]=="A").unwrap();assert!((a["bbox"]["width"].as_f64().unwrap()-a["style"]["fontSize"].as_f64().unwrap()/2.0).abs()<0.001,"rotated retained context keeps old upright projection");assert_eq!(props(&retained,rci)["tbVerticalWritingSupported"],false);for bytes in [retained.export_hwp_with_adapter_snapshot().unwrap(),retained.export_hwpx_native().unwrap()] {let reopened=DocumentCore::from_bytes(&bytes).unwrap();assert_eq!(props(&reopened,rci)["tbTextDirection"],2);assert!(glyphs(&reopened).iter().all(|r|r["rotation"].as_f64()==Some(0.0)));assert_eq!(props(&reopened,rci)["tbVerticalWritingSupported"],false);}
 println!("{}",json!({"synthetic":true,"directions":[0,1,2],"exactSource":true,"actualSvgPaintHit":true,"twoFormats":true,"history":true,"unsupportedCases":8,"retainedRotatedAll":true,"legacyAllWireCorrection":true,"GUI":false}));
}
