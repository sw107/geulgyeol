//! Section-wide visibility, independent of the chosen page-border brush slot.
use crate::{error::HwpError, model::document::SectionDef};

pub(super) fn kind(sd: &SectionDef) -> &'static str {
    match (
        sd.hide_border,
        sd.hide_fill,
        sd.first_page_border,
        sd.first_page_fill,
    ) {
        (false, false, false, false) => "all",
        (true, true, false, false) => "exceptFirst",
        (false, false, true, true) => "firstOnly",
        _ => "mixed",
    }
}

/// Return (hide first, show first only) only when the shared selector is edited.
/// An imported mixed state is queryable/preservable, not a new authoring mode.
pub(super) fn request(json: &str, sd: &SectionDef) -> Result<Option<(bool, bool)>, HwpError> {
    let invalid = || HwpError::RenderError("쪽 테두리/배경 적용 쪽이 잘못됐습니다".into());
    let value: serde_json::Value = match serde_json::from_str(json) {
        Ok(v) => v,
        Err(_) if json.contains("\"applyPage\"") => return Err(invalid()),
        Err(_) => return Ok(None),
    };
    let Some(mode) = value.get("applyPage") else {
        return Ok(None);
    };
    let state = match mode.as_str() {
        Some("all") => (false, false),
        Some("exceptFirst") => (true, false),
        Some("firstOnly") => (false, true),
        Some("mixed") if kind(sd) == "mixed" => return Ok(None),
        _ => return Err(invalid()),
    };
    // A full getter echo may still contain the previous hide flags. The
    // selected visibility wins; malformed values are rejected before writes.
    for (key, current) in [("hideBorder", sd.hide_border), ("hideFill", sd.hide_fill)] {
        if value
            .get(key)
            .is_some_and(|v| v.as_bool() != Some(state.0) && v.as_bool() != Some(current))
        {
            return Err(invalid());
        }
    }
    Ok(Some(state))
}
