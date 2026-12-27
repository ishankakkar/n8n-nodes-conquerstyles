// The client over MCP: the address the connector has, one request a call.
import { createWith, ConquerStylesError, httpError, post, safeUrl } from './core.js';

export { ConquerStylesError, VERSION, priceOf } from './core.js';
export const DEFAULT_URL = 'https://mcp.conquerstyles.com/mcp';

/** The JSON-RPC answer, sent as JSON or as an event stream. */
function rpc(contentType, text) {
  const line = contentType.includes('event-stream')
    ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop()
    : text;
  return line ? JSON.parse(line) : null;
}

function overMcp({ key, url, fetchImpl, agent, timeoutMs }) {
  const address = safeUrl(url);
  async function send(method, params) {
    const { res, text } = await post(address, { key, fetchImpl, agent, timeoutMs, accept: 'application/json, text/event-stream', body: { jsonrpc: '2.0', id: 1, method, params } });
    let body = null;
    try { body = rpc(res.headers.get('content-type') || '', text); } catch { /* not JSON: judged by the status */ }
    if (!res.ok) throw httpError(res.status, body);
    if (!body) throw new ConquerStylesError('bad_reply', 'The service sent a reply that could not be read.');
    if (body.error) throw new ConquerStylesError(body.error.code === -32602 ? 'invalid' : 'refused', body.error.message || 'The service refused the request.');
    return body.result;
  }
  return {
    async call(name, args) {
      const result = await send('tools/call', { name, arguments: args });
      const texts = (result?.content || []).filter((c) => c.type === 'text').map((c) => c.text);
      let data;
      try { data = JSON.parse(texts[0]); } catch { data = { message: texts[0] || '' }; }
      return { isError: !!result?.isError, data, notes: texts.slice(1) };
    },
    async list() { return (await send('tools/list', {})).tools || []; },
  };
}

export const createClient = createWith(overMcp, DEFAULT_URL);
