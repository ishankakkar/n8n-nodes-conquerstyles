// The client over plain JSON: each tool has an address of its own that takes its arguments and answers with what it says. For n8n, Zapier and scripts.
import { createWith, ConquerStylesError, httpError, post, safeUrl } from './core.js';

export { ConquerStylesError, VERSION, priceOf } from './core.js';
/** The tool's name goes behind it. */
export const DEFAULT_URL = 'https://mcp.conquerstyles.com/v1/tools/';

function overJson({ key, url, fetchImpl, agent, timeoutMs }) {
  const address = safeUrl(url).replace(/\/*$/, '/');
  return {
    async call(name, args) {
      const { res, text } = await post(address + encodeURIComponent(name), { key, fetchImpl, agent, timeoutMs, accept: 'application/json', body: args });
      let data = null;
      try { data = JSON.parse(text); } catch { /* not JSON: judged by the status */ }
      // a "no" of the service says why in its body; a key that is not taken, too many requests and a service that is away are said here
      if (!res.ok && (res.status === 401 || !data?.message || !data.code || ['too_many_requests', 'unavailable'].includes(data.code))) throw httpError(res.status, data);
      if (data === null) throw new ConquerStylesError('bad_reply', 'The service sent a reply that could not be read.');
      const note = res.headers.get('x-cs-note');
      return { isError: !res.ok, data, notes: note ? [note] : [] };
    },
    async list() { throw new ConquerStylesError('refused', 'The list of tools is not at this address.'); },
  };
}

export const createClient = createWith(overJson, DEFAULT_URL);
