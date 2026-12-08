/**
 * The /admin page: the keys issued to clients, a form that issues a key and
 * a button that revokes one, all rendered on the server with no JavaScript,
 * so that it works from a browser's address bar with nothing but HTTP Basic
 * auth. It is styled like /stats; the rules the two pages share are in
 * BASE_PAGE_STYLE (html.ts).
 */

import { IssuedApiKey, NewApiKey } from './api-keys.js';
import { BASE_PAGE_STYLE, escapeHtml } from './html.js';

/**
 * An ISO timestamp as a date and time with "UTC" at the end. The "T" of the
 * ISO form is dropped for readability; the zone is spelled out because a
 * bare time would be read as the reader's local time.
 */
function formatUtc(isoTimestamp: string): string {
  return `${isoTimestamp.slice(0, 19).replace('T', ' ')} UTC`;
}

/**
 * A timestamp for a table cell: the UTC date as the text and the whole date
 * and time in the tooltip. The time made the Issued and Last used columns
 * too wide for a phone, where the table has to share about 340 pixels with
 * the client name and the Revoke button; a key is usually looked at by the
 * day it was issued or last used, and the time is one hover away. The
 * datetime attribute keeps the exact instant, milliseconds included, for
 * anything that reads the page rather than looks at it.
 */
function renderTimestamp(isoTimestamp: string): string {
  return `<time datetime="${escapeHtml(isoTimestamp)}" title="${escapeHtml(formatUtc(isoTimestamp))}">${escapeHtml(
    isoTimestamp.slice(0, 10)
  )}</time>`;
}

/**
 * The name of the hidden field through which every form on the page carries
 * the token that proves it was sent from this page (see ADMIN_FORM_TOKEN_FIELD
 * in server.ts for the token itself).
 */
export const ADMIN_FORM_TOKEN_FIELD = 'form-token';

function renderHiddenToken(formToken: string): string {
  return `<input type="hidden" name="${ADMIN_FORM_TOKEN_FIELD}" value="${escapeHtml(formToken)}">`;
}

function renderNewKey(newKey: NewApiKey): string {
  return `<div class="new-key">
<p>Key issued for <strong>${escapeHtml(newKey.record.clientName)}</strong>. Copy it now: the router keeps only a hash of it, so it cannot be shown again.</p>
<code>${escapeHtml(newKey.key)}</code>
</div>`;
}

function renderKey(record: IssuedApiKey, formToken: string): string {
  const revokeUrl = `/admin/keys/${encodeURIComponent(record.id)}/revoke`;
  return `
  <tr>
    <th scope="row">${escapeHtml(record.clientName)}</th>
    <td>${renderTimestamp(record.issuedAt)}</td>
    <td>${record.lastUsedAt === null ? 'never' : renderTimestamp(record.lastUsedAt)}</td>
    <td><form class="revoke-form" method="post" action="${escapeHtml(revokeUrl)}">${renderHiddenToken(formToken)}<button type="submit" class="revoke">Revoke</button></form></td>
  </tr>`;
}

function renderKeys(keys: IssuedApiKey[], formToken: string): string {
  const rows =
    keys.length === 0
      ? `<tr><td colspan="4">No keys have been issued.</td></tr>`
      : keys.map((record) => renderKey(record, formToken)).join('');
  return `<table>
<thead><tr><th scope="col">Client</th><th scope="col">Issued</th><th scope="col">Last used</th><th scope="col"><span class="visually-hidden">Revoke</span></th></tr></thead>
<tbody>${rows}
</tbody>
</table>`;
}

/**
 * Renders the whole page for the keys `keys`, newest first. `newKey` is the
 * key that the request which renders the page has just issued, and the only
 * moment its plain text exists: the page shows it then and never again. It
 * is null on every other render. `formToken` is put into every form as a
 * hidden field; the route that receives the form refuses it without the token.
 */
export function renderAdminPage(
  keys: IssuedApiKey[],
  newKey: NewApiKey | null,
  formToken: string
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Router API keys</title>
<style>
${BASE_PAGE_STYLE}
.new-key { margin: 1rem 0; padding: 0.75rem 1rem; border: 1px solid var(--rule-strong); border-radius: 4px; }
/* The key is selected in full by a single click or tap, so that it is copied without a slip. It is broken anywhere, since it is one word with no space and must not widen the page on a narrow screen. */
.new-key code { font-size: 1.1rem; user-select: all; overflow-wrap: anywhere; }
/* The shared rule lays a form out as a flex box with a margin of its own, which suits the form at the top of the page; the Revoke button sits in a table cell, where it must take no more room than the button itself. */
.revoke-form { display: inline; margin: 0; }
table { width: 100%; }
/* The shared rule right-aligns table headings for the number columns of /stats; here the first column holds names, so its heading follows the names. */
thead th:first-child { text-align: left; width: 100%; }
/* The three short columns take exactly the room their content needs (width 1% is raised to the content's width by the browser), so the client name gets the rest and wraps if it is long. Without this, the spare width would be shared out among all columns and a long name would widen the table until it scrolled sideways on a phone, Revoke button included. */
thead th:nth-child(2), thead th:nth-child(3), thead th:last-child { width: 1%; }
thead th:nth-child(2), thead th:nth-child(3), thead th:last-child { width: 1%; }
th[scope='row'] { white-space: normal; overflow-wrap: anywhere; }
/* Revoke takes a key away for good, so it is the one control on the page that is not neutral: a muted red says destructive without making the button the most prominent thing in every row. */
button.revoke { background: #fff; border-color: var(--danger); color: var(--danger); padding: 0 0.75rem; }
button.revoke:hover { background: #fbf1f0; border-color: var(--danger); }
/* On a phone the table has about 340 pixels for four columns, and the two date columns and the Revoke button are fixed in width by their content, so every pixel they give up goes to the client name, which wraps otherwise. */
@media (max-width: 30rem) {
  table { font-size: 0.85rem; }
  th, td { padding: 0.5rem 0.25rem; }
  button.revoke { padding: 0 0.6rem; font-size: 0.9rem; }
}
/* Screen readers would otherwise find a column with no name; the text is hidden from sight because the button in every row of the column already says it. */
.visually-hidden { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
</style>
</head>
<body>
<h1>API keys</h1>
<p class="note">Each client is given its own key and its usage is recorded under its client name. The router keeps only a hash of each key, so a key is shown once, when it is issued.</p>
${newKey === null ? '' : renderNewKey(newKey)}
<h2>Issue a key</h2>
<form method="post" action="/admin/keys">
<label>Client name<input type="text" name="client-name" required></label>
${renderHiddenToken(formToken)}
<button type="submit">Issue key</button>
</form>
<h2>Issued keys</h2>
<div class="table-scroll" tabindex="0">
${renderKeys(keys, formToken)}
</div>
</body>
</html>
`;
}
