// The one small client for the ConquerStyles service, without the way a call travels: index.js sends it over MCP, plain.js to the plain JSON address of each tool.
// It holds no library content. Everything comes from the hosted service, with the customer's own key.
export const VERSION = '0.1.0';

const HERE = new Set(['localhost', '127.0.0.1', '[::1]']);
const PART = /^(.*)#(\d+)\/(\d+)$/;
/** More calls than this for one item means something is wrong. */
const MOST_CALLS = 80;

export class ConquerStylesError extends Error {
  /** code: a word a program can act on. message: for the person. next: the step that is open. */
  constructor(code, message, { next, cost, balance, httpStatus } = {}) {
    super(message);
    this.name = 'ConquerStylesError';
    this.code = code;
    if (next !== undefined) this.next = next;
    if (cost !== undefined) this.cost = cost;
    if (balance !== undefined) this.balance = balance;
    if (httpStatus !== undefined) this.httpStatus = httpStatus;
  }
}

/** A key may only leave over https, or to this computer. */
export function safeUrl(url) {
  let u;
  try { u = new URL(url); } catch { throw new ConquerStylesError('bad_address', 'The service address is not a web address.'); }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && HERE.has(u.hostname)))
    throw new ConquerStylesError('bad_address', 'The service address must begin with https://.');
  return u.href;
}

/** The service names its tool in a "not in your plan" answer; a person has never heard of it. */
function said(message) {
  const shut = /^[a-z_]+ needs (.+), which is not part of your plan\.$/.exec(message || '');
  if (!shut) return message || 'ConquerStyles could not do that.';
  const what = { 'catalog code': 'restyling in your Style', 'style exports': 'exporting a Style' }[shut[1]] || shut[1];
  return `Your account does not include ${what}. What each account includes: https://conquerstyles.com/pricing/`;
}

const without = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export function httpError(status, body) {
  const said = body?.error?.message || body?.message;
  if (status === 401) return new ConquerStylesError('sign_in', 'The key was not accepted. Make a new one in your ConquerStyles account and sign in again.', { httpStatus: status });
  if (status === 429) return new ConquerStylesError('too_many', said || 'Too many requests in a short time. Wait a minute and try again.', { httpStatus: status });
  if (status >= 500) return new ConquerStylesError('unavailable', 'ConquerStyles is not answering just now. Try again in a moment.', { httpStatus: status });
  return new ConquerStylesError('refused', said || `The service refused the request (${status}).`, { httpStatus: status });
}

/** Sends one request with the key and reads its text. A connection that was never made is tried once more, for nothing was asked for then. */
export async function post(address, { key, fetchImpl, agent, timeoutMs, accept, body }) {
  if (!key) throw new ConquerStylesError('sign_in', 'No key yet. Make one in your ConquerStyles account (a free account is enough) and sign in with it.');
  const init = () => ({
    method: 'POST',
    headers: { 'content-type': 'application/json', accept, 'user-agent': agent, authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  });
  let res;
  try {
    try { res = await fetchImpl(address, init()); }
    catch (e) {
      if (e?.cause?.code !== 'UND_ERR_CONNECT_TIMEOUT') throw e;
      res = await fetchImpl(address, init());
    }
  } catch (e) {
    if (e?.name === 'TimeoutError') throw new ConquerStylesError('timeout', 'ConquerStyles took too long to answer. Try again; what you already have costs nothing to fetch again.');
    throw new ConquerStylesError('network', 'Could not reach ConquerStyles. Check the internet connection.');
  }
  return { res, text: await res.text() };
}

/**
 * A client over a `transport`. `key` is the customer's own key: keep it in the host's secret store, never in a file of the project.
 * `transport` replaces the way of sending (`way`), for tests: `{ call(name, args) -> { isError, data, notes? } }`.
 */
export const createWith = (way, defaultUrl) => function createClient({ key, url = defaultUrl, agent = `conquerstyles-client/${VERSION}`, fetch: fetchImpl = globalThis.fetch, transport, timeoutMs = 180000 } = {}) {
  const t = transport || way({ key, url, fetchImpl, agent, timeoutMs });
  let costs;

  /** One tool call. A refusal is thrown as ConquerStylesError; a preview is an answer. */
  async function call(tool, args = {}) {
    const { isError, data, notes } = await t.call(tool, without(args));
    const d = Array.isArray(data) ? { result: data } : data || {};
    if (d.status === 'locked' || d.status === 'error' || (isError && d.status !== 'preview') || d.reason === 'needs_confirm') {
      const code = d.reason === 'needs_confirm' ? 'needs_confirm' : d.code || d.reason || 'refused';
      throw new ConquerStylesError(code, said(d.message), { next: d.next, cost: d.cost, balance: d.balance });
    }
    if (notes?.length) d.notes = notes;
    return d;
  }

  const account = () => call('account_status');
  const find = (args) => call('find', args);
  const get = (id, { kind, manifestOnly, file, format, page, confirm } = {}) => call('get', { id, kind, manifest_only: manifestOnly, file, format, page, confirm });
  const restyle = (id, { kind, styleId, manifestOnly, file, format, confirm } = {}) => call('restyle', { id, kind, style_id: styleId, manifest_only: manifestOnly, file, format, confirm });

  /**
   * What taking an item would cost, before anything is spent: `{ owned, open, credits, left, name, message }`.
   * `credits` is the figure of the account's price list for this kind (null when the list has none for it). A look takes nothing.
   */
  async function price(id, { kind, format } = {}) {
    let look;
    try { look = await get(id, { kind, format, manifestOnly: true }); }
    catch (e) {
      if (!(e instanceof ConquerStylesError) || !['paid_only', 'not_in_plan', 'preview_plan', 'seat_over'].includes(e.code)) throw e;
      return { owned: false, open: false, credits: null, message: e.message };
    }
    const entry = look.entry || look;
    const name = entry.name || look.name || id;
    const realKind = entry.kind || look.kind || kind;
    if (look.status !== 'preview') return { owned: true, open: true, credits: 0, name, kind: realKind };
    // the look says the price since 27 December 2026; before that only the account's price list had a figure
    if (typeof look.cost === 'number') return { owned: look.owned === true, open: true, credits: look.cost, left: look.balance ?? null, name, kind: realKind };
    costs ||= await account();
    return { owned: false, open: true, credits: priceOf(costs.credit_costs, realKind, id), left: costs.credits_left_this_month, name, kind: realKind };
  }

  /**
   * Every file of an item, with as many calls as it takes: `{ files: [{ path, bytes }], how, spent, licence, missing }`.
   * The first fetch of an item spends its credits, so ask `price` first. Fetching it again is free.
   */
  async function item(id, { kind, format, styleId, confirm } = {}) {
    const tool = styleId ? 'restyle' : 'get';
    const args = { id, kind, format, style_id: styleId, confirm };
    return assemble(await call(tool, args), (file) => call(tool, { ...args, file }));
  }

  async function assemble(first, more) {
    if (first.status === 'preview') throw new ConquerStylesError('preview_only', first.message || 'Only a preview is open for this item.', { next: first.next });
    const whole = new Map(), parts = new Map(), queue = [], fonts = new Map(), asked = new Set();
    let spent = 0, licence, how, calls = 1;
    const take = (r) => {
      spent += r.credits_spent || 0;
      licence ||= r.licence;
      how ||= r.how;
      for (const [set, binary] of [[r.files, false], [r.binary_files, true]]) {
        for (const [name, body] of Object.entries(set || {})) {
          const text = typeof body === 'string' ? body : JSON.stringify(body, null, 2);
          const bytes = Buffer.from(text, binary ? 'base64' : 'utf8');
          const cut = PART.exec(name);
          if (!cut) { whole.set(name, bytes); continue; }
          if (!parts.has(cut[1])) parts.set(cut[1], { of: +cut[3], got: new Map() });
          parts.get(cut[1]).got.set(+cut[2], bytes);
        }
      }
      if (typeof r.design_md === 'string') whole.set('DESIGN.md', Buffer.from(r.design_md, 'utf8'));
      for (const f of r.font_files || []) fonts.set(f.path, f.url);
      for (const line of [...(r.fetch_plan || []), ...(r.picture_plan || []), ...(r.next?.file || [])]) {
        if (!asked.has(line)) { asked.add(line); queue.push(line); }
      }
    };
    take(first);
    while (queue.length) {
      if (++calls > MOST_CALLS) throw new ConquerStylesError('bad_reply', 'This item needs more calls than it should. Try again later.');
      take(await more(queue.shift()));
    }
    const missing = [];
    for (const [path, p] of parts) {
      if (p.got.size === p.of) whole.set(path, Buffer.concat(Array.from({ length: p.of }, (_, i) => p.got.get(i + 1))));
      else missing.push(path);
    }
    for (const [path, address] of fonts) {
      if (whole.has(path)) continue;
      const bytes = await download(address);
      if (bytes) whole.set(path, bytes); else missing.push(path);
    }
    return {
      name: first.name || first.slug || first.entry?.name,
      slug: first.slug,
      kind: first.kind,
      files: [...whole].map(([path, bytes]) => ({ path, bytes })),
      how: how || first.instruction,
      spent,
      licence,
      missing,
    };
  }

  /** An open-licence font by its public address. No key goes with it. */
  async function download(address) {
    try {
      const r = await fetchImpl(safeUrl(address), { headers: { 'user-agent': agent }, signal: AbortSignal.timeout(60000) });
      return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    } catch { return null; }
  }

  /** The saved Styles: `[{ id, name }]`. */
  async function styles() {
    const r = await call('list_styles');
    return Array.isArray(r.result) ? r.result : r.styles || [];
  }
  const style = (id) => call('get_style', { id });

  /** An export of a saved Style as files: kind design-md, dtcg, tailwind, theme (with target) and so on. */
  async function exportStyle(id, { kind = 'design-md', target, confirm } = {}) {
    const args = { id, kind, target, confirm };
    return assemble(await call('export_style', args), (file) => call('export_style', { ...args, file }));
  }

  /** The service's summary ends with a word to an AI about its own tool; a person or a workflow does not get it. */
  const checkPage = async ({ html, css, facts, checkId, page }) => {
    const r = await call('check_page', { html, css, facts, check_id: checkId, page });
    if (typeof r.summary === 'string') r.summary = r.summary.replace(/ and call check_page again\./, '.');
    return r;
  };
  const launchCheck = ({ url: at, html, css }) => call('launch_check', { url: at, html, css });

  // uptime and analytics, for reading
  const sites = () => call('analytics_sites');
  const uptimeChecks = (siteId) => call('uptime_checks', { site_id: siteId });
  const report = (siteId, { kind, period, from, to, top, compare } = {}) => call('analytics_report', { site_id: siteId, kind, period, from, to, top, compare });

  return { call, account, find, get, restyle, price, item, styles, style, exportStyle, checkPage, launchCheck, sites, uptimeChecks, report, tools: () => t.list() };
};

const PRICE_WORDS = [
  [/signature/, /signature/i],
  [/^kit$/, /^kit$/i],
  [/^(composition|theme|template)$/, /template/i],
  [/^showpiece$/, /showpiece/i],
  [/^(piece|motion|palette|infographic)$/, /component/i],
];

/** The figure of the account's price list for a kind, or null when the list has none. */
export function priceOf(list, kind, id = '') {
  const k = kind || (id.startsWith('signature-hero.') ? 'signature' : '');
  const rule = PRICE_WORDS.find(([of]) => of.test(k));
  if (!list || !rule) return null;
  const found = Object.entries(list).find(([words]) => rule[1].test(words));
  return found ? found[1] : null;
}
