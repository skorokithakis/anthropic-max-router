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
    <td>${formatUtc(record.issuedAt)}</td>
    <td>${record.lastUsedAt === null ? 'never' : formatUtc(record.lastUsedAt)}</td>
    <td><form class="revoke-form" method="post" action="${escapeHtml(revokeUrl)}">${renderHiddenToken(formToken)}<button type="submit">Revoke</button></form></td>
  </tr>`;
}

function renderKeys(keys: IssuedApiKey[], formToken: string): string {
  const rows =
    keys.length === 0
      ? `<tr><td colspan="4">No keys have been issued.</td></tr>`
      : keys.map((record) => renderKey(record, formToken)).join('');
  return `<table>
<thead><tr><th scope="col">Client</th><th scope="col">Issued</th><th scope="col">Last used</th><th scope="col"></th></tr></thead>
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
.new-key { margin: 1rem 0; padding: 0.75rem 1rem; border: 1px solid #bbb; border-radius: 3px; }
/* The key is selected in full by a single click or tap, so that it is copied without a slip. It is broken anywhere, since it is one word with no space and must not widen the page on a narrow screen. */
.new-key code { font-size: 1.1rem; user-select: all; overflow-wrap: anywhere; }
/* The shared rule lays a form out as a flex box with a margin of its own, which suits the form at the top of the page; the Revoke button sits in a table cell, where it must take no more room than the button itself. */
.revoke-form { display: inline; margin: 0; }
table { width: 100%; }
/* The shared rule right-aligns table headings for the number columns of /stats; here the first column holds names, so its heading follows the names. */
thead th:first-child { text-align: left; }
/* Browsers size a text input and a button differently even with the same font, padding and border, so the button stood taller than the input beside it. A fixed height makes them line up. */
input, button { box-sizing: border-box; height: 2rem; }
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
