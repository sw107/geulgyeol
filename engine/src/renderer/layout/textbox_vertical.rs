//! Shared admission and existing measured character widths for one root textbox column.
use crate::model::{shape::ShapeObject,style::{Alignment,HeadType}};
use crate::renderer::{style_resolver::ResolvedStyleSet,TextStyle};
use super::{resolved_to_text_style,compute_char_positions};
pub(crate) fn supported(shape:&ShapeObject,styles:&ResolvedStyleSet,dpi:f64)->bool {
    if styles.hwp3_variant || !shape.supports_root_textbox_vertical_geometry() {return false;}
    let tb=shape.drawing().unwrap().text_box.as_ref().unwrap();let p=&tb.paragraphs[0];
    let align=match tb.vertical_align {crate::model::table::VerticalAlign::Top=>0,crate::model::table::VerticalAlign::Center=>1,crate::model::table::VerticalAlign::Bottom=>2};
    if (tb.list_attr>>5)&3!=align || p.char_shapes.is_empty() {return false;}
    let Some(ps)=styles.para_styles.get(p.para_shape_id as usize) else {return false;};
    if ps.margin_left!=0.0 || ps.margin_right!=0.0 || ps.indent!=0.0 || ps.spacing_before!=0.0 || ps.spacing_after!=0.0
        || !matches!(ps.alignment,Alignment::Left | Alignment::Justify) || !matches!(ps.head_type,HeadType::None) {return false;}
    for span in &p.char_shapes {if !styles.simple_textbox_vertical_styles.contains(&span.char_shape_id) {return false;}}
    let scale=dpi/7200.0;let c=shape.common();
    let width=(f64::from(c.width)-f64::from(tb.margin_left)-f64::from(tb.margin_right))*scale;
    let height=(f64::from(c.height)-f64::from(tb.margin_top)-f64::from(tb.margin_bottom))*scale;
    let mut needed=0.0f64;let mut largest=0.0f64;
    for (offset,ch) in p.text.chars().enumerate() {
        let Some(id)=p.char_shape_id_at(offset) else {return false;};
        let style=resolved_to_text_style(styles,id,if ch.is_ascii(){1}else{0});
        let positions=compute_char_positions(&ch.to_string(),&style);let advance=positions.last().copied().unwrap_or(0.0);
        if !advance.is_finite() || advance<=0.0 || !style.font_size.is_finite() || style.font_size<=0.0 {return false;}
        let bound=advance.max(style.font_size);largest=largest.max(bound);needed+=bound;
    }
    needed+=largest;
    let Some(line)=p.line_segs.first() else {return false;};let column=f64::from(line.line_height)*scale;
    needed<=width+1e-8 && needed<=height+1e-8 && column+1e-8>=largest && column<=width && line.line_spacing>=0
        && f64::from(line.line_spacing)*scale<=height && line.column_start==0
}
pub(crate) fn metrics(ch:char,style:&TextStyle,direction:u8,scoped:bool,is_cjk:bool,is_rotate:bool)->(f64,f64,f64) {
    let rotates=is_rotate || (direction==1 && !is_cjk);
    if scoped && ch.is_ascii_alphanumeric() {
        let nominal=compute_char_positions(&ch.to_string(),style).last().copied().unwrap_or(style.font_size);
        return (if rotates {nominal}else{style.font_size},nominal,style.font_size*0.85);
    }
    let half=rotates || (!is_cjk && !ch.is_ascii_alphanumeric());
    let advance=if half {style.font_size*0.5}else{style.font_size};
    let width=if is_cjk || is_rotate || rotates {style.font_size}else{style.font_size*0.5};
    (advance,width,advance*0.85)
}
