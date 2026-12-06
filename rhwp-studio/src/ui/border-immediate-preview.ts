export interface BorderPreviewLine {
  type: number;
  width: number;
  color: string;
}

/** A pressed direction is a currently visible staged edge, never document state. */
export function applyImmediateBorderStyle(
  edges: BorderPreviewLine[],
  style: BorderPreviewLine,
  enabled: boolean,
): BorderPreviewLine[] {
  if (!enabled) return edges;
  return edges.map(edge => edge.type === 0 ? edge : {
    ...edge,
    ...style,
    // An imported width outside the select's options has an empty display.
    // A color/type edit must retain that edge's native width in that case.
    width: Number.isFinite(style.width) ? style.width : edge.width,
  });
}

export function syncBorderPreviewButtons(
  buttons: ReadonlyMap<number, HTMLButtonElement>,
  edges: readonly BorderPreviewLine[],
): void {
  for (const [direction, button] of buttons) {
    const pressed = direction === 4
      ? edges.every(edge => edge.type !== 0)
      : edges[direction]?.type !== 0;
    button.setAttribute('aria-pressed', String(pressed));
  }
}
