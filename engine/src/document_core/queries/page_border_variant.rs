//! Page-only BOTH/EVEN/ODD slots, including absent HWPX variant metadata.
use crate::error::HwpError;
use crate::model::{document::SectionDef, page::PageBorderFill};

#[derive(Clone, Copy)]
pub(super) enum Variant {
    Both,
    Even,
    Odd,
}

impl Variant {
    pub(super) fn parse(name: &str) -> Result<Self, HwpError> {
        match name {
            "both" => Ok(Self::Both),
            "even" => Ok(Self::Even),
            "odd" => Ok(Self::Odd),
            _ => Err(HwpError::RenderError(
                "쪽 테두리/배경 종류가 잘못됐습니다".into(),
            )),
        }
    }
    pub(super) fn request(json: &str) -> Result<(Self, bool), HwpError> {
        match serde_json::from_str::<serde_json::Value>(json) {
            Ok(value) => match value.get("pageVariant") {
                Some(value) => Ok((Self::parse(value.as_str().unwrap_or(""))?, true)),
                None => Ok((Self::Both, false)),
            },
            Err(_) if json.contains("\"pageVariant\"") => Self::parse("").map(|v| (v, true)),
            Err(_) => Ok((Self::Both, false)),
        }
    }
    pub(super) fn name(self) -> &'static str {
        match self {
            Self::Both => "both",
            Self::Even => "even",
            Self::Odd => "odd",
        }
    }
    fn index(self) -> Option<usize> {
        match self {
            Self::Both => None,
            Self::Even => Some(0),
            Self::Odd => Some(1),
        }
    }
    pub(super) fn present(self, sd: &SectionDef) -> bool {
        self.index().is_none_or(|i| {
            sd.extra_page_border_fills
                .get(i)
                .is_some_and(|pbf| !pbf.is_absent_variant_placeholder)
        })
    }
    pub(super) fn get(self, sd: &SectionDef) -> &PageBorderFill {
        self.index()
            .and_then(|i| sd.extra_page_border_fills.get(i))
            .filter(|pbf| !pbf.is_absent_variant_placeholder)
            .unwrap_or(&sd.page_border_fill)
    }
    pub(super) fn put(self, sd: &mut SectionDef, mut value: PageBorderFill) {
        value.is_absent_variant_placeholder = false;
        if let Some(i) = self.index() {
            while sd.extra_page_border_fills.len() <= i {
                sd.extra_page_border_fills.push(sd.page_border_fill.clone());
            }
            sd.extra_page_border_fills[i] = value;
        } else {
            // An actual changed "both/all pages" apply intentionally replaces
            // both known overrides. No-op detection happens before this call.
            // Preserve unknown future records after the two known slots.
            while sd.extra_page_border_fills.len() < 2 {
                sd.extra_page_border_fills.push(value.clone());
            }
            sd.extra_page_border_fills[0] = value.clone();
            sd.extra_page_border_fills[1] = value.clone();
            sd.page_border_fill = value;
        }
    }
}

/// Same final displayed page number as HeaderFooterState::active. It includes
/// section carry/restarts; a physical zero-based page index is not this input.
pub(super) fn for_page(sd: &SectionDef, page_number: u32) -> &PageBorderFill {
    if page_number % 2 == 1 {
        Variant::Odd.get(sd)
    } else {
        Variant::Even.get(sd)
    }
}

/// New variant requests may be complete getter snapshots or small patches.
/// A target selection alone must not allocate a slot, brush or undo entry.
pub(super) fn style_unchanged(request: &serde_json::Value, current: &serde_json::Value) -> bool {
    // A gradient authoring request still needs its descriptor even when the
    // current brush is a gradient. Let the existing page parser reject it.
    if request.get("fillType").and_then(|v| v.as_str()) == Some("gradient")
        && request.get("gradient").is_none()
    {
        return false;
    }
    const KEYS: &[&str] = &[
        "attr",
        "basis",
        "spacingLeft",
        "spacingRight",
        "spacingTop",
        "spacingBottom",
        "borderFillId",
        "headerInside",
        "footerInside",
        "fillArea",
        "borderLeft",
        "borderRight",
        "borderTop",
        "borderBottom",
        "fillType",
        "fillColor",
        "patternColor",
        "patternType",
        "gradient",
    ];
    for key in KEYS {
        if let Some(value) = request.get(*key) {
            if current.get(*key) != Some(value) {
                return false;
            }
        }
    }
    true
}

pub(super) fn unchanged(request: &serde_json::Value, current: &serde_json::Value) -> bool {
    if !style_unchanged(request, current) {
        return false;
    }
    for key in ["hideBorder", "hideFill", "applyPage"] {
        if let Some(value) = request.get(key) {
            if current.get(key) != Some(value) {
                return false;
            }
        }
    }
    true
}
