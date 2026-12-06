//! Finite ordinary-root textbox direction and geometry, separate from generic cursor paths.
use crate::{document_core::DocumentCore,error::HwpError,model::{control::Control,shape::{ShapeObject,TextBox}}};
use crate::renderer::render_tree::{RenderNode,RenderNodeType};
use serde_json::{json,Value};

pub(crate) fn requested_textbox_direction(source:&str)->Result<Option<u8>,HwpError> {
    let fail=||HwpError::RenderError("글상자 글자 방향 값이 잘못됐습니다.".into());
    let v:Value=match serde_json::from_str(source) {Ok(v)=>v,Err(_) if source.contains("\"tbTextDirection\"")=>return Err(fail()),Err(_)=>return Ok(None)};
    fn has(v:&Value)->bool {match v {Value::Object(o)=>o.contains_key("tbTextDirection") || o.values().any(has),Value::Array(a)=>a.iter().any(has),_=>false}}
    if !has(&v) {return Ok(None);}
    v.as_object().and_then(|o|o.get("tbTextDirection")).and_then(Value::as_u64).filter(|v|*v<=2).map(|v|Some(v as u8)).ok_or_else(fail)
}
#[derive(Clone)]
struct VerticalRun {start:usize,x:f64,y:f64,width:f64,height:f64,font:f64}
fn collect(node:&RenderNode,sec:usize,para:usize,ci:usize,out:&mut Vec<VerticalRun>) {
    if let RenderNodeType::TextRun(tr)=&node.node_type {
        if tr.is_vertical && tr.section_index==Some(sec) && tr.cell_context.as_ref().is_some_and(|ctx|ctx.in_textbox && ctx.parent_para_index==para && ctx.path.len()==1 && ctx.path[0].control_index==ci && ctx.path[0].cell_index==0 && ctx.path[0].cell_para_index==0) {
            if let Some(start)=tr.char_start {out.push(VerticalRun {start,x:node.bbox.x,y:node.bbox.y,width:node.bbox.width,height:node.bbox.height,font:tr.style.font_size});}
        }
    }
    for child in &node.children {collect(child,sec,para,ci,out);}
}
impl DocumentCore {
    pub(crate) fn supports_textbox_vertical_writing(&self,shape:&ShapeObject)->bool {
        crate::renderer::layout::textbox_vertical::supported(shape,&self.styles,self.dpi)
    }
    pub(crate) fn root_vertical_textbox(&self,sec:usize,para:usize,ci:usize)->Option<&TextBox> {
        let section=self.document.sections.get(sec)?;if section.section_def.text_direction!=0 {return None;}
        let Control::Shape(shape)=section.paragraphs.get(para)?.controls.get(ci)? else {return None;};
        if !self.supports_textbox_vertical_writing(shape) {return None;}
        shape.drawing()?.text_box.as_ref()
    }
    pub(crate) fn try_root_vertical_cursor(&self,sec:usize,para:usize,ci:usize,offset:usize)->Option<Result<String,HwpError>> {
        let tb=self.root_vertical_textbox(sec,para,ci)?;if tb.effective_text_direction()==0 {return None;}
        let len=tb.paragraphs[0].text.chars().count();
        if offset>len {return Some(Err(HwpError::RenderError("글상자 커서 범위가 잘못됐습니다.".into())));}
        for page in 0..self.page_count() {
            let Ok(tree)=self.build_page_tree_cached(page) else {continue;};let mut runs=Vec::new();collect(&tree.root,sec,para,ci,&mut runs);
            let run=if offset==len {runs.iter().find(|r|r.start+1==offset)} else {runs.iter().find(|r|r.start==offset)};
            if let Some(run)=run {
                return Some(Ok(json!({"pageIndex":page,"x":run.x-(run.font-run.width)/2.0,"y":run.y+if offset==len {run.height}else{0.0},"height":run.font,"width":run.font,"writingMode":"vertical-rl"}).to_string()));
            }
        }
        Some(Err(HwpError::RenderError("세로 글상자 커서 위치를 찾지 못했습니다.".into())))
    }
    pub(crate) fn root_vertical_hit(&self,sec:usize,parent:usize,ci:usize,offset:usize,page:u32)->Option<String> {
        let rect=self.try_root_vertical_cursor(sec,parent,ci,offset)?.ok()?;let rect:Value=serde_json::from_str(&rect).ok()?;
        if rect["pageIndex"].as_u64()!=Some(u64::from(page)) {return None;}
        Some(json!({"sectionIndex":sec,"paragraphIndex":0,"charOffset":offset,"parentParaIndex":parent,"controlIndex":ci,"cellIndex":0,"cellParaIndex":0,"cellPath":[{"controlIndex":ci,"cellIndex":0,"cellParaIndex":0}],"isTextBox":true,"cursorRect":rect}).to_string())
    }
}
