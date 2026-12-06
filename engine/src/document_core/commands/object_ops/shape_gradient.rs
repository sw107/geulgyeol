//! Two endpoint colors on ordinary body rectangles/ellipses. No new wire representation.
use crate::{
    document_core::DocumentCore,
    error::HwpError,
    model::{
        control::Control,
        shape::ShapeObject,
        style::{Fill, FillType, GradientFill},
    },
};
use serde_json::json;

impl DocumentCore {
    fn root_gradient_shape(&self, sec: usize, para: usize, ci: usize) -> Option<&ShapeObject> {
        let Control::Shape(shape) = self
            .document
            .sections
            .get(sec)?
            .paragraphs
            .get(para)?
            .controls
            .get(ci)?
        else {
            return None;
        };
        if !matches!(
            shape.as_ref(),
            ShapeObject::Rectangle(_) | ShapeObject::Ellipse(_)
        ) {
            return None;
        }
        if shape.drawing()?.text_box.is_some() {
            return None;
        }
        let c = shape.common();
        let a = shape.shape_attr();
        if c.locked
            || c.treat_as_char
            || c.width == 0
            || c.height == 0
            || c.width > i32::MAX as u32
            || c.height > i32::MAX as u32
            || a.rotation_angle.rem_euclid(360) != 0
            || a.horz_flip
            || a.vert_flip
            || ![
                a.render_sx,
                a.render_sy,
                a.render_tx,
                a.render_ty,
                a.render_b,
                a.render_c,
            ]
            .iter()
            .all(|v| v.is_finite())
            || (a.render_sx - 1.0).abs() > 1e-9
            || (a.render_sy - 1.0).abs() > 1e-9
            || a.render_tx.abs() > 1e-9
            || a.render_ty.abs() > 1e-9
            || a.render_b.abs() > 1e-9
            || a.render_c.abs() > 1e-9
        {
            return None;
        }
        Some(shape)
    }
    pub(super) fn supports_shape_gradient_colors(
        &self,
        sec: usize,
        para: usize,
        ci: usize,
    ) -> bool {
        let Some(shape) = self.root_gradient_shape(sec, para, ci) else {
            return false;
        };
        let f = &shape.drawing().unwrap().fill;
        if f.image.is_some() {
            return false;
        }
        match f.fill_type {
            FillType::Gradient => {
                f.solid.is_none()
                    && f.gradient.as_ref().is_some_and(|g| {
                        g.gradient_type == 1
                            && g.colors.len() == 2
                            && g.colors.iter().all(|&c| c != u32::MAX)
                            && g.positions.is_empty()
                            && (0..=359).contains(&g.angle)
                            && (0..=100).contains(&g.center_x)
                            && (0..=100).contains(&g.center_y)
                            && (0..=100).contains(&g.blur)
                            && g.step_center <= 100
                    })
            }
            FillType::None => f.solid.is_none() && f.gradient.is_none(),
            FillType::Solid => {
                f.gradient.is_none() && f.solid.is_some_and(|s| matches!(s.pattern_type, -1 | 0))
            }
            _ => false,
        }
    }
    fn shape_gradient_state_token(shape: &ShapeObject) -> String {
        use std::hash::{Hash, Hasher};
        let mut h = std::collections::hash_map::DefaultHasher::new();
        serde_json::to_vec(shape).unwrap().hash(&mut h);
        format!("{:016x}", h.finish())
    }
    /// The token is an ephemeral source-state guard, not an object ID or file metadata.
    pub fn get_shape_gradient_state_native(
        &self,
        sec: usize,
        para: usize,
        ci: usize,
    ) -> Result<String, HwpError> {
        let shape = self
            .document
            .sections
            .get(sec)
            .and_then(|s| s.paragraphs.get(para))
            .and_then(|p| p.controls.get(ci))
            .and_then(|c| {
                if let Control::Shape(s) = c {
                    Some(s.as_ref())
                } else {
                    None
                }
            });
        Ok(match shape {Some(s)=>json!({"supported":self.supports_shape_gradient_colors(sec,para,ci),"token":Self::shape_gradient_state_token(s)}),None=>json!({"supported":false})}.to_string())
    }
    pub fn set_shape_gradient_colors_native(
        &mut self,
        sec: usize,
        para: usize,
        ci: usize,
        request: &str,
    ) -> Result<String, HwpError> {
        #[derive(serde::Deserialize)]
        #[serde(rename_all = "camelCase", deny_unknown_fields)]
        struct Patch {
            expected_token: String,
            #[serde(default)]
            activate: bool,
            start_color: Option<u32>,
            end_color: Option<u32>,
            angle: Option<u16>,
        }
        let fail = || {
            HwpError::RenderError(
                "일반 본문 도형의 지원되는 두 색 선형 그러데이션만 편집할 수 있습니다.".into(),
            )
        };
        let raw: serde_json::Value = serde_json::from_str(request).map_err(|_| fail())?;
        if ["startColor", "endColor", "angle"]
            .iter()
            .any(|k| raw.get(k).is_some_and(|v| v.is_null()))
        {
            return Err(fail());
        }
        let p: Patch = serde_json::from_str(request).map_err(|_| fail())?;
        if !self.supports_shape_gradient_colors(sec, para, ci)
            || p.start_color.is_some_and(|v| v > 0xffffff)
            || p.end_color.is_some_and(|v| v > 0xffffff)
            || p.angle.is_some_and(|v| v > 359)
        {
            return Err(fail());
        }
        let shape = self.root_gradient_shape(sec, para, ci).ok_or_else(fail)?;
        if p.expected_token != Self::shape_gradient_state_token(shape) {
            return Err(fail());
        }
        let fill = &shape.drawing().unwrap().fill;
        let mut next = fill.clone();
        if fill.fill_type != FillType::Gradient {
            if !p.activate || p.start_color.is_none() || p.end_color.is_none() {
                return Err(fail());
            }
            // Explicit LINEAR type plus the pinned Hancom gradation constructor parameters.
            next = Fill {
                fill_type: FillType::Gradient,
                alpha: fill.alpha,
                gradient: Some(GradientFill {
                    gradient_type: 1,
                    angle: p.angle.unwrap_or(90) as i16,
                    center_x: 0,
                    center_y: 0,
                    blur: 50,
                    step_center: 50,
                    colors: vec![p.start_color.unwrap(), p.end_color.unwrap()],
                    positions: vec![],
                }),
                ..Default::default()
            };
        } else {
            if p.activate {
                return Err(fail());
            }
            let g = next.gradient.as_mut().unwrap();
            if let Some(v) = p.start_color {
                g.colors[0] = v;
            }
            if let Some(v) = p.end_color {
                g.colors[1] = v;
            }
            if let Some(v) = p.angle {
                g.angle = v as i16;
            }
        }
        if serde_json::to_value(&next).unwrap() == serde_json::to_value(fill).unwrap() {
            return Ok(json!({"ok":true,"changed":false}).to_string());
        }
        let Control::Shape(shape) = &mut self.document.sections[sec].paragraphs[para].controls[ci]
        else {
            unreachable!()
        };
        shape.drawing_mut().unwrap().fill = next;
        self.document.sections[sec].raw_stream = None;
        self.invalidate_page_tree_cache();
        Ok(json!({"ok":true,"changed":true}).to_string())
    }
}
