import type {
  LayerBounds, LayerGroupNode, LayerNode, LayerTextCluster, LayerTextRunOp,
  LayerTextRunPlacement, LayerTextSourceAnnotation, LayerTextSourceEntry,
  LayerTextSourceRange, LayerTextSourceSpan, PageLayerTree,
} from '@/core/types';

export type PrintTextPlanIssueCode =
  | 'profile' | 'sourceTable' | 'sourceMismatch' | 'duplicateSource' | 'missingSource'
  | 'projection' | 'clusters' | 'placement' | 'clip' | 'tree' | 'textOp' | 'layerQuery';

export interface PrintTextPlanIssue {
  code: PrintTextPlanIssueCode;
  sourceId?: number;
}

export interface PrintTextRun extends LayerTextRunOp {
  source: LayerTextSourceSpan;
  clusters: LayerTextCluster[];
  placement: LayerTextRunPlacement;
  annotations: LayerTextSourceAnnotation[];
  /** Original text-run traversal index, separate from source-table order. */
  paintIndex: number;
  context: NonNullable<LayerGroupNode['groupKind']>[];
  clips: Array<{ kind: 'body' | 'tableCell' | 'textBox' | 'generic'; bounds: LayerBounds }>;
}

export interface PrintTextPlan {
  pageWidth: number;
  pageHeight: number;
  order: 'sourceTable';
  /** Neither painter traversal nor source IDs prove logical document reading order. */
  logicalReadingOrder: 'unverified';
  visualFidelity: 'unverified';
  fontPortability: 'unverified';
  sourceOrder: number[];
  runs: PrintTextRun[];
}

export type PrintTextPlanResult =
  | { status: 'supported'; plan: PrintTextPlan }
  | { status: 'unsupported'; issues: PrintTextPlanIssue[] };

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const sourceId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
function validBounds(bounds: LayerBounds | undefined): boolean {
  return !!bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(finite)
    && bounds.width >= 0 && bounds.height >= 0;
}
function sameRange(a: LayerTextSourceRange | undefined, b: LayerTextSourceRange | undefined): boolean {
  return !!a && !!b && a.start === b.start && a.end === b.end;
}

/** UTF-8 boundaries mapped to UTF-16 boundaries, without normalizing source text. */
function textBoundaries(text: string): Map<number, number> | null {
  const result = new Map([[0, 0]]), encoder = new TextEncoder();
  let utf8 = 0, utf16 = 0;
  for (const point of text) {
    const scalar = point.codePointAt(0)!;
    if (scalar >= 0xd800 && scalar <= 0xdfff) return null;
    utf8 += encoder.encode(point).length;
    utf16 += point.length;
    result.set(utf8, utf16);
  }
  return result;
}

function validAnnotations(entry: LayerTextSourceEntry, boundaries: Map<number, number>): boolean {
  return Array.isArray(entry.annotations) && entry.annotations.every(annotation => {
    if (!annotation || typeof annotation !== 'object') return false;
    if (annotation.kind === 'paragraphEnd' || annotation.kind === 'lineBreakEnd') {
      return boundaries.has(annotation.offsetUtf8)
        && boundaries.get(annotation.offsetUtf8) === annotation.offsetUtf16;
    }
    if (annotation.kind === 'fieldMarker') {
      const a = annotation.rangeUtf8, b = annotation.rangeUtf16;
      return !!a && !!b && a.start <= a.end && typeof annotation.marker === 'string'
        && boundaries.has(a.start) && boundaries.has(a.end)
        && boundaries.get(a.start) === b.start && boundaries.get(a.end) === b.end;
    }
    return false;
  });
}

function validClusters(run: LayerTextRunOp, boundaries: Map<number, number>): boolean {
  if (!Array.isArray(run.clusters)) return false;
  let end = 0;
  for (const cluster of run.clusters) {
    if (!cluster || typeof cluster !== 'object') return false;
    const range = cluster.textRangeUtf8, utf16 = cluster.textRangeUtf16;
    if (!range || !utf16 || range.start !== end || range.end <= range.start
      || !boundaries.has(range.start) || !boundaries.has(range.end)
      || boundaries.get(range.start) !== utf16.start || boundaries.get(range.end) !== utf16.end
      || !sameRange(cluster.sourceRangeUtf8, range)
      || !cluster.origin || !cluster.advance
      || ![cluster.origin.x, cluster.origin.y, cluster.advance.dx, cluster.advance.dy].every(finite)) return false;
    end = range.end;
  }
  return boundaries.get(end) === run.text.length;
}

/**
 * Validate a bounded verbatim text input for export. The SVG remains the visual authority.
 * Sources are emitted once in supplied table order; coordinates/keys are never sorted.
 * An unsupported page exposes no partial plan. This does not certify a PDF backend/font.
 */
export function buildPrintTextPlan(tree: PageLayerTree): PrintTextPlanResult {
  const issues: PrintTextPlanIssue[] = [];
  const issue = (code: PrintTextPlanIssueCode, id?: number) => {
    if (!issues.some(value => value.code === code && value.sourceId === id)) {
      issues.push(id === undefined ? { code } : { code, sourceId: id });
    }
  };
  if (!tree || tree.profile !== 'print') issue('profile');
  if (!tree || !finite(tree.pageWidth) || !finite(tree.pageHeight)
    || tree.pageWidth <= 0 || tree.pageHeight <= 0) issue('placement');
  if (!tree || !Array.isArray(tree.textSources)) return { status: 'unsupported', issues: [...issues, { code: 'sourceTable' }] };

  const sources = new Map<number, LayerTextSourceEntry>();
  const boundaries = new Map<number, Map<number, number>>();
  for (const entry of tree.textSources) {
    if (!entry || !sourceId(entry.id) || typeof entry.text !== 'string' || sources.has(entry.id)) {
      issue('sourceTable'); continue;
    }
    const map = textBoundaries(entry.text);
    const bytes = new TextEncoder().encode(entry.text).length;
    if (!map || !sameRange(entry.utf8Range, { start: 0, end: bytes })
      || !sameRange(entry.utf16Range, { start: 0, end: entry.text.length })
      || !validAnnotations(entry, map)) issue('sourceTable', entry.id);
    sources.set(entry.id, entry);
    if (map) boundaries.set(entry.id, map);
  }

  const runs = new Map<number, PrintTextRun>();
  const seen = new Set<number>();
  let paintIndex = 0;
  function visit(node: LayerNode, context: PrintTextRun['context'], clips: PrintTextRun['clips']): void {
    if (!node || typeof node !== 'object') { issue('tree'); return; }
    if (node.kind === 'group') {
      if (!Array.isArray(node.children)) { issue('tree'); return; }
      const next = [...context, node.groupKind ?? { kind: 'generic' }];
      for (const child of node.children) visit(child, next, clips);
    } else if (node.kind === 'clipRect') {
      if (!validBounds(node.clip) || !['body', 'tableCell', 'textBox', 'generic'].includes(node.clipKind)) issue('clip');
      visit(node.child, context, [...clips, { kind: node.clipKind, bounds: node.clip }]);
    } else if (node.kind === 'leaf') {
      if (!Array.isArray(node.ops)) { issue('tree'); return; }
      for (const op of node.ops) {
        if (!op || typeof op !== 'object') { issue('tree'); continue; }
        // Shaped/outline alternatives and shadow styles are visuals of the same source.
        if (op.type === 'glyphRun' || op.type === 'glyphOutline') {
          const source = sourceId(op.source?.id) ? sources.get(op.source.id) : undefined;
          if (!source || !sameRange(op.source?.utf8Range, source.utf8Range)
            || !sameRange(op.source?.utf16Range, source.utf16Range)
            || (op.source?.stableSourceKey !== undefined
              && op.source.stableSourceKey !== source.stableSourceKey)) issue('sourceMismatch');
          continue;
        }
        if (op.type !== 'textRun') {
          // Do not silently certify text drawn outside the source/run contract.
          if ('text' in op || ['rawSvg', 'equation', 'formObject'].includes(op.type)) issue('textOp');
          continue;
        }
        const index = paintIndex++, id = op.source?.id;
        if (!sourceId(id)) { issue('sourceMismatch'); continue; }
        if (seen.has(id)) { issue('duplicateSource', id); continue; }
        seen.add(id);
        const source = sources.get(id), map = boundaries.get(id);
        if (!source || !map || source.text !== op.text
          || !sameRange(op.source?.utf8Range, source.utf8Range)
          || !sameRange(op.source?.utf16Range, source.utf16Range)
          || op.source?.stableSourceKey !== source.stableSourceKey) { issue('sourceMismatch', id); continue; }
        if (op.projectionKind !== 'verbatim' || (op.displayText !== undefined && op.displayText !== op.text)
          || op.charOverlap || (Array.isArray(op.clusters)
            && op.clusters.some(cluster => cluster && cluster.projection !== 'verbatim'))) issue('projection', id);
        if (!validClusters(op, map)) issue('clusters', id);
        const transform = op.placement?.runToPage;
        if (!validBounds(op.bbox) || !transform
          || ![transform.a, transform.b, transform.c, transform.d, transform.e, transform.f].every(finite)
          || !finite(op.placement?.baselineY ?? 0)) issue('placement', id);
        if (op.placement && op.clusters) {
          runs.set(id, structuredClone({ ...op, source: op.source!, placement: op.placement as LayerTextRunPlacement,
            clusters: op.clusters, annotations: source.annotations, paintIndex: index, context, clips }));
        }
      }
    } else issue('tree');
  }
  visit(tree.root, [], []);
  for (const id of sources.keys()) if (!seen.has(id)) issue('missingSource', id);
  if (issues.length) return { status: 'unsupported', issues };
  return { status: 'supported', plan: {
    pageWidth: tree.pageWidth, pageHeight: tree.pageHeight, order: 'sourceTable', logicalReadingOrder: 'unverified',
    visualFidelity: 'unverified', fontPortability: 'unverified',
    sourceOrder: tree.textSources.map(source => source.id), runs: tree.textSources.map(source => runs.get(source.id)!),
  } };
}
