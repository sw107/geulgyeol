import type { PageLayerTree } from '@/core/types';
import { createPrintPage, type PrintPage, type PrintPageInfo } from './print-pages';
import { buildPrintTextPlan } from './print-text-plan';

interface PrintPageSource {
  renderPageSvgWithProfile(page: number, profile: 'print'): string;
  getPageInfo(page: number): PrintPageInfo;
  getPageLayerTreeObject(page: number, profile: 'print'): PageLayerTree;
}

/** Existing SVG preparation, with an explicit source-contract preflight for export QA. */
export function preparePrintPage(
  source: PrintPageSource,
  pageIndex: number,
  options: { preflightText?: boolean } = {},
): PrintPage {
  const page = createPrintPage(
    source.renderPageSvgWithProfile(pageIndex, 'print'), source.getPageInfo(pageIndex), pageIndex,
  );
  // Normal printing performs no second layer query/composition and has no semantic claim.
  if (options.preflightText) {
    let tree: PageLayerTree;
    try {
      tree = source.getPageLayerTreeObject(pageIndex, 'print');
    } catch {
      // Query failure is separate from visible SVG preparation; omit private error details.
      page.textPlan = { status: 'unsupported', issues: [{ code: 'layerQuery' }] };
      return page;
    }
    page.textPlan = buildPrintTextPlan(tree);
  }
  return page;
}
