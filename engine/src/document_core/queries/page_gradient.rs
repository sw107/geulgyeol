//! Page-only two-color linear authoring. Other BorderFill callers keep their
//! existing fill parsing policy; imported complex brushes remain queryable.
use crate::error::HwpError;
use crate::model::style::{Fill, GradientFill};

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct LinearGradient {
    gradient_type: i16,
    angle: i16,
    colors: Vec<String>,
    #[serde(default)]
    center_x: i16,
    #[serde(default)]
    center_y: i16,
    #[serde(default = "hundred")]
    blur: i16,
    #[serde(default = "fifty")]
    step_center: u8,
    #[serde(default)]
    positions: Vec<i32>,
    #[serde(default)]
    alpha: u8,
}

fn hundred() -> i16 {
    100
}
fn fifty() -> u8 {
    50
}

fn invalid() -> HwpError {
    HwpError::RenderError("쪽 배경은 두 색의 가로/세로 선형 그러데이션만 설정할 수 있습니다".into())
}

fn mentions_gradient_fill(json: &str) -> bool {
    json.split("\"fillType\"").skip(1).any(|tail| {
        tail.trim_start()
            .strip_prefix(':')
            .is_some_and(|value| value.trim_start().starts_with("\"gradient\""))
    })
}

pub(super) fn from_request(json: &str) -> Result<Option<GradientFill>, HwpError> {
    let value = match serde_json::from_str::<serde_json::Value>(json) {
        Ok(value) => value,
        Err(_) if mentions_gradient_fill(json) => return Err(invalid()),
        Err(_) => return Ok(None), // Preserve legacy handling outside the new fill kind.
    };
    if value.get("fillType").and_then(|value| value.as_str()) != Some("gradient") {
        if mentions_gradient_fill(json) {
            return Err(invalid());
        }
        return Ok(None);
    }
    let gradient: LinearGradient =
        serde_json::from_value(value.get("gradient").cloned().ok_or_else(invalid)?)
            .map_err(|_| invalid())?;
    if gradient.gradient_type != 1
        || ![0, 90].contains(&gradient.angle)
        || gradient.colors.len() != 2
        || gradient.center_x != 0
        || gradient.center_y != 0
        || gradient.blur != 100
        || gradient.step_center != 50
        || gradient.alpha != 0
        || !gradient.positions.is_empty()
    {
        return Err(invalid());
    }
    let colors = gradient
        .colors
        .iter()
        .map(|color| {
            if color.len() != 7
                || !color.starts_with('#')
                || !color[1..].bytes().all(|byte| byte.is_ascii_hexdigit())
            {
                return Err(invalid());
            }
            let rgb = u32::from_str_radix(&color[1..], 16).map_err(|_| invalid())?;
            Ok(((rgb & 0xff) << 16) | (rgb & 0xff00) | ((rgb >> 16) & 0xff))
        })
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Some(GradientFill {
        gradient_type: 1,
        angle: gradient.angle,
        center_x: 0,
        center_y: 0,
        blur: 100,
        step_center: 50,
        colors,
        positions: vec![],
    }))
}

pub(super) fn query(fill: &Fill) -> Option<String> {
    let gradient = fill.gradient.as_ref()?;
    Some(serde_json::json!({
        "gradientType": gradient.gradient_type,
        "angle": gradient.angle,
        "centerX": gradient.center_x,
        "centerY": gradient.center_y,
        "blur": gradient.blur,
        "stepCenter": gradient.step_center,
        "colors": gradient.colors.iter().map(|color| crate::document_core::helpers::color_ref_to_css(*color)).collect::<Vec<_>>(),
        "positions": gradient.positions,
        "alpha": fill.alpha,
    }).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn page_gradient_rejects_nonobject_or_malformed_gradient_requests() {
        for json in [
            r##"[{"fillType":"gradient","gradient":{"gradientType":1,"angle":0,"colors":["#ff0000","#0000ff"]}}]"##,
            r##"{"fillType" : "gradient", "gradient": "##,
            r##"{"metadata":{"fillType":"gradient"}}"##,
        ] {
            assert!(
                from_request(json).is_err(),
                "gradient request must fail: {json}"
            );
        }
        // Do not broaden strict parsing to unrelated legacy fills.
        assert!(from_request(r##"[{"fillType":"solid"}]"##)
            .unwrap()
            .is_none());
        assert!(from_request(r##"{"fillType":"unknown"}"##)
            .unwrap()
            .is_none());
    }
}
