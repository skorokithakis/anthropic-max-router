/**
 * Text formatting for the HTML pages the router serves.
 */

const ESCAPED_CHARACTERS: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escapes text for interpolation into HTML. Client names are chosen by whoever
 * holds the client key, so they are treated as hostile everywhere they appear,
 * including inside inline SVG (text nodes, <title> tooltips).
 */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ESCAPED_CHARACTERS[character]);
}

/**
 * A number with thousands separators, for exact values. Rounded to the
 * nearest whole number here, at the point of display, because weighted
 * token counts are not whole numbers.
 */
export function formatNumber(number: number): string {
  return Math.round(number).toLocaleString('en-US');
}

/**
 * A number shortened for axis labels and bar labels, where space is scarce
 * and the value is one hover or one table cell away. One decimal at most,
 * and none when it would be a trailing zero: 1200000 is 1.2M, 1000000 is 1M.
 *
 * A weighted value below one is the one case where rounding to a whole number
 * loses everything: the smallest there is, one cache read token, weighs 0.05,
 * which would show as 0. These keep up to two decimals instead, which is
 * exact for them, since every weight (1, 1.25, 0.05, 5) is a multiple of
 * 0.05.
 */
export function formatAbbreviated(number: number): string {
  const units: [number, string][] = [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ];
  for (const [size, suffix] of units) {
    if (number >= size) {
      const scaled = number / size;
      const text = scaled.toFixed(1).replace(/\.0$/, '');
      return text + suffix;
    }
  }
  if (number > 0 && number < 1) {
    return number.toFixed(2).replace(/\.?0+$/, '');
  }
  return String(Math.round(number));
}
