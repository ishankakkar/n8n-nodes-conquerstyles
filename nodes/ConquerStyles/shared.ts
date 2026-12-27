import type { IExecuteFunctions, IHttpRequestOptions, ILoadOptionsFunctions, IPollFunctions, IDataObject } from 'n8n-workflow';
import { createClient, DEFAULT_URL, type Client } from '../../client';

type Context = IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions;

/**
 * The shared client over n8n's own request helpers. n8n puts the key on the request, so this code never holds it.
 * Only the service's own address gets the key: a font is fetched from its public address without it.
 */
export function clientFor(context: Context): Client {
  const send = async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    const headers = { ...(init.headers ?? {}) };
    delete headers.authorization;
    const options: IHttpRequestOptions = {
      url,
      method: (init.method ?? 'GET') as IHttpRequestOptions['method'],
      headers,
      body: init.body,
      encoding: 'arraybuffer',
      returnFullResponse: true,
      ignoreHttpStatusErrors: true,
      disableFollowRedirect: true,
    };
    const reply = (url.startsWith(DEFAULT_URL)
      ? await context.helpers.httpRequestWithAuthentication.call(context, 'conquerStylesApi', options)
      : await context.helpers.httpRequest(options)) as { statusCode: number; headers: IDataObject; body: Buffer };
    const bytes = Buffer.from(reply.body ?? '');
    return {
      ok: reply.statusCode >= 200 && reply.statusCode < 300,
      status: reply.statusCode,
      headers: { get: (name: string) => (reply.headers?.[name.toLowerCase()] as string) ?? null },
      text: async () => bytes.toString('utf8'),
      arrayBuffer: async () => bytes,
    };
  };
  return createClient({ key: 'held-by-n8n', agent: 'n8n-nodes-conquerstyles/0.1.0', fetch: send as unknown as typeof fetch });
}

export async function siteOptions(context: ILoadOptionsFunctions) {
  const reply = await clientFor(context).sites();
  return ((reply.sites ?? []) as Array<{ site_id: string; name: string; domain: string }>).map((s) => ({ name: `${s.name} (${s.domain})`, value: s.site_id }));
}
