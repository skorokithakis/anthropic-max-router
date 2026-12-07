/**
 * The /stats page: a server-rendered HTML table of per-client usage. There is
 * no JavaScript on the page on purpose, so it works from a browser's address
 * bar with nothing but HTTP Basic auth.
 */

import { ClientUsage, DayCounters } from './stats.js';

const METRICS: { label: string; field: keyof DayCounters }[] = [
  { label: 'Requests', field: 'requests' },
  { label: 'Input', field: 'input_tokens' },
  { label: 'Output', field: 'output_tokens' },
  { label: 'Cache write', field: 'cache_creation_input_tokens' },
  { label: 'Cache read', field: 'cache_read_input_tokens' },
];

const WINDOWS: { label: string; field: keyof Omit<ClientUsage, 'clientName'> }[] = [
  { label: 'Today', field: 'today' },
  { label: 'Last 7 days', field: 'lastSevenDays' },
  { label: 'Last 30 days', field: 'lastThirtyDays' },
  { label: 'All time', field: 'allTime' },
];

const ESCAPED_CHARACTERS: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/**
 * Escapes text for interpolation into HTML. Client names are chosen by whoever
 * holds the client key, so they are treated as hostile everywhere they appear.
 */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ESCAPED_CHARACTERS[character]);
}

function formatNumber(number: number): string {
  return number.toLocaleString('en-US');
}

/**
 * Returns the password from an HTTP Basic Authorization header, or null when
 * the header is missing, is not the Basic scheme, or does not decode to
 * "user:password". The username is ignored by the caller, so the split is at
 * the first colon and the password may itself contain colons.
 */
export function extractBasicAuthPassword(authorization: string | undefined): string | null {
  if (authorization === undefined || !/^Basic /i.test(authorization)) {
    return null;
  }
  const userAndPassword = Buffer.from(authorization.slice(6), 'base64').toString('utf-8');
  const separatorIndex = userAndPassword.indexOf(':');
  if (separatorIndex === -1) {
    return null;
  }
  return userAndPassword.slice(separatorIndex + 1);
}

function renderHeader(): string {
  const windowHeaders = WINDOWS.map(
    (window) => `<th colspan="${METRICS.length}" scope="colgroup">${window.label}</th>`
  );
  const metricHeaders = WINDOWS.map(() =>
    METRICS.map((metric) => `<th scope="col">${metric.label}</th>`).join('')
  ).join('');
  return `
    <tr>
      <th rowspan="2" scope="col">Client</th>
      ${windowHeaders.join('\n      ')}
    </tr>
    <tr>${metricHeaders}</tr>`;
}

function renderRow(usage: ClientUsage): string {
  const cells = WINDOWS.map((window) =>
    METRICS.map((metric) => `<td>${formatNumber(usage[window.field][metric.field])}</td>`).join('')
  ).join('');
  return `
    <tr>
      <th scope="row">${escapeHtml(usage.clientName)}</th>
      ${cells}
    </tr>`;
}

/**
 * Renders the whole page for the given per-client usage. The day ranges are
 * printed because "last 7 days" is ambiguous on its own: the windows are UTC
 * days with today included, which may differ from the reader's local date.
 */
export function renderStatsPage(clientUsage: ClientUsage[]): string {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const daysAgo = (days: number): string =>
    new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const rows =
    clientUsage.length === 0
      ? `<tr><td colspan="${1 + WINDOWS.length * METRICS.length}">No usage recorded yet.</td></tr>`
      : clientUsage.map(renderRow).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Router usage by client</title>
<style>
body { font-family: system-ui, sans-serif; margin: 2rem; color: #1a1a1a; line-height: 1.4; }
table { border-collapse: collapse; font-variant-numeric: tabular-nums; white-space: nowrap; }
th, td { border: 1px solid #d0d0d0; padding: 0.3rem 0.6rem; text-align: right; }
thead th, tbody th[scope='row'] { background: #f4f4f4; font-weight: 600; }
thead th[colspan] { border-bottom: 1px solid #1a1a1a; }
tbody th[scope='row'] { text-align: left; font-weight: 400; }
</style>
</head>
<body>
<h1>Router usage by client</h1>
<p>
  Windows are UTC days with today included: last 7 days is ${daysAgo(6)} to ${today},
  last 30 days is ${daysAgo(29)} to ${today}.
</p>
<table>
<thead>${renderHeader()}</thead>
<tbody>${rows}
</tbody>
</table>
</body>
</html>
`;
}
