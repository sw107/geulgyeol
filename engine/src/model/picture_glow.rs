//! Solid picture glow: documented HWP5 tables108/110/113 and OWPML hp:glow.
use serde_json::{json, Value};

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct PictureGlow {
    /// Transparency, not opacity:0=opaque,1=invisible, in both file formats.
    pub alpha: f32,
    /// HWPUNIT (100HU=1pt).
    pub radius: f32,
    /// Effects RGB is0x00rrggbb, distinct from ordinary HWP COLORREF.
    pub color: u32,
}

impl PictureGlow {
    pub fn authorable(&self) -> bool {
        self.alpha.is_finite()
            && (0.0..=1.0).contains(&self.alpha)
            && self.radius.is_finite()
            && (50.0..=3000.0).contains(&self.radius)
            && self.radius.fract() == 0.0
            && self.color <= 0x00ff_ffff
            && ((self.alpha as f64 * 100.0).round() - self.alpha as f64 * 100.0).abs() < 0.0001
    }

    pub fn api_value(&self) -> Value {
        json!({"color":format!("#{:06x}",self.color),
            "transparency":(self.alpha as f64*100.0).round() as u32,"radius":self.radius as u32})
    }
}

/// None: no request; Some(None): remove. Validate before any document mutation.
pub fn parse_glow_patch(source: &str) -> Result<Option<Option<PictureGlow>>, String> {
    let root: Value = match serde_json::from_str(source) {
        Ok(value) => value,
        Err(_) if source.contains("\"glow\"") => {
            return Err("그림 네온 값을 읽을 수 없습니다.".into())
        }
        Err(_) => return Ok(None), // Keep legacy requests outside this feature unchanged.
    };
    fn contains_glow(value: &Value) -> bool {
        match value {
            Value::Object(object) => {
                object.contains_key("glow") || object.values().any(contains_glow)
            }
            Value::Array(values) => values.iter().any(contains_glow),
            _ => false,
        }
    }
    if !contains_glow(&root) {
        return Ok(None);
    }
    let Some(value) = root.as_object().and_then(|o| o.get("glow")) else {
        return Err("네온 값은 그림 속성의 최상위 항목이어야 합니다.".into());
    };
    if value.is_null() {
        return Ok(Some(None));
    }
    let fail = || "지원하는 단색 그림 네온 값을 입력해 주세요.".to_string();
    let obj = value.as_object().ok_or_else(fail)?;
    if obj.len() != 3
        || !obj
            .keys()
            .all(|k| matches!(k.as_str(), "color" | "transparency" | "radius"))
    {
        return Err(fail());
    }
    let color = obj.get("color").and_then(Value::as_str).ok_or_else(fail)?;
    if color.len() != 7
        || !color.starts_with('#')
        || !color[1..].bytes().all(|c| c.is_ascii_hexdigit())
    {
        return Err(fail());
    }
    let color = u32::from_str_radix(&color[1..], 16).map_err(|_| fail())?;
    let transparency = obj
        .get("transparency")
        .and_then(Value::as_u64)
        .filter(|n| *n <= 100)
        .ok_or_else(fail)?;
    let radius = obj
        .get("radius")
        .and_then(Value::as_u64)
        .filter(|n| (50..=3000).contains(n))
        .ok_or_else(fail)?;
    Ok(Some(Some(PictureGlow {
        alpha: transparency as f32 / 100.0,
        radius: radius as f32,
        color,
    })))
}

pub fn decode_hwp_glow(extra: &[u8]) -> Option<PictureGlow> {
    if extra.len() != 38
        || u32::from_le_bytes(extra[5..9].try_into().ok()?) != 2
        || extra[17..21] != [0, 0, 0, 0]
        || extra[25..29] != [0, 0, 0, 0]
    {
        return None;
    }
    let glow = PictureGlow {
        alpha: f32::from_le_bytes(extra[9..13].try_into().ok()?),
        radius: f32::from_le_bytes(extra[13..17].try_into().ok()?),
        color: u32::from_le_bytes(extra[21..25].try_into().ok()?),
    };
    (glow.alpha.is_finite() && glow.radius.is_finite() && glow.color <= 0x00ff_ffff).then_some(glow)
}

pub fn known_hwp_effects(extra: &[u8]) -> bool {
    extra.is_empty()
        || (extra.len() == 18 && extra[5..9] == [0, 0, 0, 0])
        || decode_hwp_glow(extra).is_some()
}

/// Rewrite only a proved no-effect/glow-only layout. Keep prefix and image tail.
pub fn encode_hwp_glow(extra: &[u8], glow: Option<&PictureGlow>) -> Option<Vec<u8>> {
    if extra.len() < 18 || !known_hwp_effects(extra) {
        return None;
    }
    let mut out = extra[..5].to_vec();
    if let Some(g) = glow {
        out.extend_from_slice(&2u32.to_le_bytes());
        out.extend_from_slice(&g.alpha.to_le_bytes());
        out.extend_from_slice(&g.radius.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
        out.extend_from_slice(&g.color.to_le_bytes());
        out.extend_from_slice(&0u32.to_le_bytes());
    } else {
        out.extend_from_slice(&0u32.to_le_bytes());
    }
    out.extend_from_slice(&extra[extra.len() - 9..]);
    Some(out)
}
