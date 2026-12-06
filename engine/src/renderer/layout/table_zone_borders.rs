//! Conflict-free retained asOne perimeter paint; no ownership precedence inference.
use super::border_rendering::collect_cell_borders;
use crate::model::style::{BorderLine, BorderLineType};
use crate::model::table::Table;
use crate::renderer::style_resolver::ResolvedStyleSet;

/// Only a complete root-body table with no competing cell/outer/zone edge owner.
/// Unsupported inputs leave every existing edge slot untouched.
pub(super) fn collect_ownerless_zone_borders(
    whole_body_table: bool,
    table: &Table,
    styles: &ResolvedStyleSet,
    row_col_x: &[Vec<f64>],
    row_y: &[f64],
    h_edges: &mut [Vec<Option<BorderLine>>],
    v_edges: &mut [Vec<Option<BorderLine>>],
) -> bool {
    if !whole_body_table
        || table.zones.len() != 1
        || table.cell_spacing != 0
        || table.cells.iter().any(|cell| cell.border_fill_id != 0)
    {
        return false;
    }
    let rows = table.row_count as usize;
    let cols = table.col_count as usize;
    if rows == 0
        || cols == 0
        || row_col_x.len() != rows
        || row_y.len() != rows + 1
        || h_edges.len() != rows + 1
        || v_edges.len() != cols + 1
        || h_edges
            .iter()
            .any(|row| row.len() != cols || row.iter().any(Option::is_some))
        || v_edges
            .iter()
            .any(|col| col.len() != rows || col.iter().any(Option::is_some))
    {
        return false;
    }
    if table.border_fill_id != 0 {
        let Some(outer) = styles.border_styles.get(table.border_fill_id as usize - 1) else {
            return false;
        };
        if outer
            .borders
            .iter()
            .any(|edge| edge.line_type != BorderLineType::None)
        {
            return false;
        }
    }
    let zone = &table.zones[0];
    let (sr, er, sc, ec) = (
        zone.start_row as usize,
        zone.end_row as usize + 1,
        zone.start_col as usize,
        zone.end_col as usize + 1,
    );
    if sr >= er || sc >= ec || er > rows || ec > cols || zone.border_fill_id == 0 {
        return false;
    }
    let Some(style) = styles.border_styles.get(zone.border_fill_id as usize - 1) else {
        return false;
    };
    // The existing edge painter uses row-local x coordinates. Require one shared
    // grid, not an inferred rectangle over independent/misaligned row geometry.
    let first = &row_col_x[0];
    if first.len() != cols + 1
        || first.iter().any(|x| !x.is_finite())
        || first.windows(2).any(|p| p[1] <= p[0])
        || row_y.iter().any(|y| !y.is_finite())
        || row_y.windows(2).any(|p| p[1] <= p[0])
        || row_col_x.iter().any(|row| {
            row.len() != first.len()
                || row
                    .iter()
                    .zip(first)
                    .any(|(a, b)| !a.is_finite() || (a - b).abs() > 1e-8)
        })
    {
        return false;
    }
    // Validate actual cell occupancy, including merged spans. No guessed grid
    // holes, overlapping cells or zone boundary through a merged cell.
    let mut occupied = vec![false; rows * cols];
    for cell in &table.cells {
        let (r, c) = (cell.row as usize, cell.col as usize);
        let (re, ce) = (r + cell.row_span as usize, c + cell.col_span as usize);
        if r >= re || c >= ce || re > rows || ce > cols {
            return false;
        }
        let intersects = r < er && re > sr && c < ec && ce > sc;
        if intersects && !(r >= sr && re <= er && c >= sc && ce <= ec) {
            return false;
        }
        for rr in r..re {
            for cc in c..ce {
                let slot = &mut occupied[rr * cols + cc];
                if *slot {
                    return false;
                }
                *slot = true;
            }
        }
    }
    if occupied.iter().any(|&present| !present) {
        return false;
    }
    collect_cell_borders(h_edges, v_edges, sc, sr, ec - sc, er - sr, &style.borders);
    true
}
