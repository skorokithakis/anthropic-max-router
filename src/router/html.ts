/**
 * HTML building blocks shared by the pages the router serves, so that they
 * look the same and are styled in one place.
 */

/**
 * The stylesheet rules common to /stats and /admin. A page adds the rules of
 * its own after these; for an element both style, the page's own rule wins,
 * as it comes later.
 */
export const BASE_PAGE_STYLE = `body { font-family: system-ui, sans-serif; margin: 2rem; color: #1a1a1a; line-height: 1.4; }
h1 { font-size: 1.5rem; }
h2 { font-size: 1.1rem; margin: 2rem 0 0.5rem; }
p { margin: 0.5rem 0; }
form { display: flex; gap: 1rem; align-items: end; margin: 1rem 0 0.5rem; }
label { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.9rem; }
input, select, button { font: inherit; padding: 0.25rem 0.5rem; border: 1px solid #888; border-radius: 3px; background: #fff; color: inherit; }
button { cursor: pointer; }
.note, .empty { color: #555; font-size: 0.9rem; }
.table-scroll { overflow-x: auto; max-width: 100%; }
table { border-collapse: collapse; font-variant-numeric: tabular-nums; white-space: nowrap; font-size: 0.9rem; }
th, td { padding: 0.35rem 0.7rem; text-align: right; border-bottom: 1px solid #e0e0e0; }
thead th { border-bottom: 1px solid #bbb; vertical-align: bottom; }
tbody th[scope='row'] { text-align: left; font-weight: 400; }
tbody tr:hover { background: #f4f4f4; }`;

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
