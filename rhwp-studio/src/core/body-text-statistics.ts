import type { WasmBridge } from './wasm-bridge';

type BodyTextSource = Pick<WasmBridge,
  'getSectionCount' | 'getParagraphCount' | 'getParagraphLength' | 'getTextRange'>;

export interface BodyTextStatistics {
  charactersWithSpaces: number;
  charactersWithoutSpaces: number;
  paragraphs: number;
}

/**
 * Top-level body paragraphs only: no traversal of tables or other nested text.
 * Count Unicode code points, with one virtual LF between consecutive paragraphs
 * (also across sections), no trailing LF. ECMAScript whitespace is excluded from
 * the second count. Read errors propagate so callers never display partial totals.
 */
export function countBodyText(source: BodyTextSource): BodyTextStatistics {
  const result: BodyTextStatistics = {
    charactersWithSpaces: 0,
    charactersWithoutSpaces: 0,
    paragraphs: 0,
  };
  const sections = source.getSectionCount();
  for (let section = 0; section < sections; section++) {
    const paragraphs = source.getParagraphCount(section);
    for (let paragraph = 0; paragraph < paragraphs; paragraph++) {
      const length = source.getParagraphLength(section, paragraph);
      const text = source.getTextRange(section, paragraph, 0, length);
      if (result.paragraphs > 0) result.charactersWithSpaces++;
      result.paragraphs++;
      for (const character of text) {
        result.charactersWithSpaces++;
        if (!/\s/u.test(character)) result.charactersWithoutSpaces++;
      }
    }
  }
  return result;
}
