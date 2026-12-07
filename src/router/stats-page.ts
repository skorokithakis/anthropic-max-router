/**
 * The /stats page: a filter form, two charts and a table of per-client usage,
 * all rendered on the server. There is no JavaScript on the page on purpose,
 * so it works from a browser's address bar with nothing but HTTP Basic auth.
 */

import { ClientDays, ClientUsage, DayCounters } from './stats.js';
import { escapeHtml, formatNumber } from './html.js';
import { TOKEN_MEASURES, TokenMeasure } from './token-measures.js';
import {
  clientSwatch,
  formatDay,
  groupSmallestAsOther,
  rankClients,
  renderClientChart,
  renderDailyChart,
  renderLegend,
  tokenTypeLegend,
} from './stats-charts.js';

export const DAY_RANGES = [7, 30, 90] as const;
export type DayRange = (typeof DAY_RANGES)[number];

export const TOKEN_MEASURES_ORDER: TokenMeasure[] = ['all', 'uncached', 'cached', 'output'];

export interface StatsFilters {
  days: DayRange;
  tokens: TokenMeasure;
}

const DEFAULT_FILTERS: StatsFilters = { days: 30, tokens: 'all' };

/**
 * Reads the two filter values from the query string of a GET form. A value
 * that is absent takes its default, which is what a visit to the bare /stats
 * sends. A value that is present but is not one of the offered options makes
 * the whole result null, so that the route can answer 400 instead of quietly
 * showing a range the visitor did not ask for. Express parses repeated or
 * bracketed parameters into arrays and objects, so anything that is not a
 * string is rejected the same way.
 */
export function parseStatsFilters(days: unknown, tokens: unknown): StatsFilters | null {
  const isTokenMeasure = (value: unknown): value is TokenMeasure =>
    typeof value === 'string' && TOKEN_MEASURES_ORDER.some((measure) => measure === value);

  let dayRange: DayRange = DEFAULT_FILTERS.days;
  if (days !== undefined) {
    if (typeof days !== 'string') {
      return null;
    }
    const match = DAY_RANGES.find((range) => String(range) === days);
    if (match === undefined) {
      return null;
    }
    dayRange = match;
  }
  if (tokens !== undefined && !isTokenMeasure(tokens)) {
    return null;
  }
  return {
    days: dayRange,
    tokens: tokens === undefined ? DEFAULT_FILTERS.tokens : tokens,
  };
}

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

function renderFilterSelect(
  name: string,
  label: string,
  options: { value: string; label: string }[],
  selected: string
): string {
  const optionTags = options
    .map(
      (option) =>
        `<option value="${option.value}"${option.value === selected ? ' selected' : ''}>${escapeHtml(option.label)}</option>`
    )
    .join('');
  return `<label for="${name}">${label}</label>
<select id="${name}" name="${name}">${optionTags}</select>`;
}

function renderForm(filters: StatsFilters): string {
  return `<form method="get" action="/stats">
${renderFilterSelect(
  'days',
  'Days',
  DAY_RANGES.map((range) => ({ value: String(range), label: `${range} days` })),
  String(filters.days)
)}
${renderFilterSelect(
  'tokens',
  'Tokens',
  TOKEN_MEASURES_ORDER.map((measure) => ({ value: measure, label: TOKEN_MEASURES[measure].label })),
  filters.tokens
)}
<button type="submit">Show</button>
</form>`;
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

function renderTable(clientUsage: ClientUsage[]): string {
  const rows =
    clientUsage.length === 0
      ? `<tr><td colspan="${1 + WINDOWS.length * METRICS.length}">No usage recorded yet.</td></tr>`
      : clientUsage.map(renderRow).join('');
  return `<table>
<thead>${renderHeader()}</thead>
<tbody>${rows}
</tbody>
</table>`;
}

/**
 * Renders the whole page for the given usage and filters. The day ranges are
 * printed because "last 7 days" is ambiguous on its own: the windows are UTC
 * days with today included, which may differ from the reader's local date.
 * `now` must be the same instant the usage was computed for.
 */
export function renderStatsPage(
  clientUsage: ClientUsage[],
  rangeUsage: ClientDays[],
  filters: StatsFilters,
  now: Date
): string {
  const today = now.toISOString().slice(0, 10);
  const ago = (days: number): string =>
    new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const days = Array.from({ length: filters.days }, (_, index) => ago(filters.days - 1 - index));

  const measure = TOKEN_MEASURES[filters.tokens];
  const clients = groupSmallestAsOther(rankClients(rangeUsage, filters.tokens));
  const clientLegend = renderLegend(
    clients.map((client, index) => ({
      label: client.clientName,
      swatch: clientSwatch(client, index),
    }))
  );
  const emptyCharts = clients.length === 0;
  const emptyMessage = '<p class="empty">No usage in this range.</p>';

  const rangeLabel = `${formatDay(days[0], true)} to ${formatDay(today, true)}`;
  const weightingNote =
    filters.tokens === 'all'
      ? `<p class="note">Weighted tokens count input as 1, cache write as 1.25, cache read as 0.05 and output as 5, roughly in proportion to what each kind costs.</p>`
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Router usage by client</title>
<style>
body { font-family: system-ui, sans-serif; margin: 2rem; color: #1a1a1a; line-height: 1.4; }
h1 { font-size: 1.5rem; }
h2 { font-size: 1.1rem; margin: 2rem 0 0.5rem; }
p { margin: 0.5rem 0; }
form { display: flex; gap: 1rem; align-items: end; margin: 1rem 0 0.5rem; }
label { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.9rem; }
select, button { font: inherit; padding: 0.25rem 0.5rem; border: 1px solid #888; border-radius: 3px; background: #fff; color: inherit; }
button { cursor: pointer; }
.legend { list-style: none; display: flex; flex-wrap: wrap; gap: 0.25rem 1.25rem; padding: 0; margin: 0; font-size: 0.9rem; }
.legend li { display: flex; align-items: center; gap: 0.4rem; }
.legend .swatch { width: 0.8rem; height: 0.8rem; display: inline-block; }
.chart { display: block; width: 100%; max-width: 60rem; height: auto; }
.chart text { font-size: 12px; fill: #444; }
.chart .gridline { stroke: #e0e0e0; }
.chart .axis { stroke: #888; }
.chart .bar:hover { stroke: #1a1a1a; }
.chart .client-label div { height: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: right; font-size: 12px; color: #444; }
.note, .empty { color: #555; font-size: 0.9rem; }
.table-scroll { overflow-x: auto; max-width: 100%; }
table { border-collapse: collapse; font-variant-numeric: tabular-nums; white-space: nowrap; font-size: 0.9rem; }
th, td { padding: 0.35rem 0.7rem; text-align: right; border-bottom: 1px solid #e0e0e0; }
thead th { border-bottom: 1px solid #bbb; vertical-align: bottom; }
thead th[colspan] { border-bottom: 1px solid #1a1a1a; }
tbody th[scope='row'] { text-align: left; font-weight: 400; }
tbody tr:hover { background: #f4f4f4; }
</style>
</head>
<body>
<h1>Router usage by client</h1>
<p>Showing ${rangeLabel}, in UTC days.</p>
${renderForm(filters)}
${weightingNote}
<h2>Usage per day</h2>
${emptyCharts ? emptyMessage : clientLegend + '\n' + renderDailyChart(clients, days)}
<h2>Usage per client</h2>
${
  emptyCharts
    ? emptyMessage
    : (measure.splitByTokenType ? tokenTypeLegend() : '') +
      '\n' +
      renderClientChart(clients, filters.tokens)
}
<h2>Totals by client</h2>
<p class="note">
  Windows are UTC days with today included: last 7 days is ${ago(6)} to ${today},
  last 30 days is ${ago(29)} to ${today}.
</p>
<div class="table-scroll" tabindex="0">
${renderTable(clientUsage)}
</div>
</body>
</html>
`;
}
