mod clipboard;
// [#5769] 삭제의 참 역연산 — 조각 저장소. DeleteFragment 타입이 DocumentCore
// 필드로 쓰이므로 pub(crate).
pub(crate) mod delete_fragment;
mod document;
mod footnote_ops;
mod formatting;
mod header_footer_ops;
mod html_import;
mod object_ops;
// [#3565] 대형 문서 결함을 이분법으로 좁히기 위한 쪽 범위 추출.
pub mod page_extract;
mod table_ops;
mod table_border;
mod cell_gradient;
#[cfg(test)]
mod cell_gradient_tests;
mod nested_table_rows;
mod text_editing;
// [#5769] Stage 4 — 구역 raw 저널. SectionRawCapture 타입이 DocumentCore 필드로
// 쓰이므로 pub(crate).
pub(crate) mod section_raw_journal;

mod style_ops;

mod style_shapes;

mod style_metadata;

mod next_style;
mod format_copy;

mod paragraph_paths;

mod note_char_format;
mod note_para_format;
mod caption_text;

#[cfg(test)]
mod table_border_tests;
