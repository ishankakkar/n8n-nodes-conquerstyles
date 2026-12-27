export declare const DEFAULT_URL: string;
export declare const VERSION: string;

/** A refusal or a failure, in plain words. */
export declare class ConquerStylesError extends Error {
  /** sign_in, needs_confirm, paid_only, limit_reached, not_found, invalid, too_many, unavailable, network, timeout and others of the service. */
  code: string;
  next?: string;
  cost?: number;
  balance?: number;
  httpStatus?: number;
}

export type Kind = 'piece' | 'signature' | 'composition' | 'kit' | 'showpiece' | 'motion' | 'palette' | 'theme' | 'infographic';
export type Format = 'react' | 'vue' | 'svelte' | 'tailwind' | 'webcomponent' | 'angular';

export interface Result {
  id: string;
  kind: Kind;
  slug: string;
  name: string;
  description: string;
  category?: string;
  page: string;
  preview?: string;
  video?: string;
}
export interface FindArgs {
  query?: string;
  kind?: Kind;
  only_kind?: boolean;
  include_seen?: boolean;
  free_only?: boolean;
  category?: string;
  mood?: string;
  sector?: string;
  style_id?: string;
  limit?: number;
  offset?: number;
}
export interface FileOut { path: string; bytes: Buffer }
export interface Package {
  name?: string;
  slug?: string;
  kind?: string;
  files: FileOut[];
  how?: string;
  /** Credits this fetch took. 0 for an item the account had. */
  spent: number;
  licence?: string;
  /** Files that were named and could not be had. */
  missing: string[];
}
export interface Price {
  owned: boolean;
  /** false: the account's plan cannot take it. */
  open: boolean;
  /** From the account's price list; null when the list has no figure for this kind. */
  credits: number | null;
  left?: number;
  name?: string;
  kind?: string;
  message?: string;
}
export interface Transport {
  call(tool: string, args: Record<string, unknown>): Promise<{ isError?: boolean; data: unknown; notes?: string[] }>;
  list?(): Promise<unknown[]>;
}
export interface Options {
  /** The customer's own key. Keep it in the host's secret store. */
  key?: string;
  url?: string;
  agent?: string;
  fetch?: typeof fetch;
  transport?: Transport;
  timeoutMs?: number;
}

type Data = Record<string, any>;
export interface Client {
  call(tool: string, args?: Record<string, unknown>): Promise<Data>;
  account(): Promise<Data>;
  find(args: FindArgs): Promise<Data & { results: Result[] }>;
  get(id: string, options?: { kind?: Kind; manifestOnly?: boolean; file?: string; format?: Format; page?: string; confirm?: boolean }): Promise<Data>;
  restyle(id: string, options: { kind?: Kind; styleId: string; manifestOnly?: boolean; file?: string; format?: Format; confirm?: boolean }): Promise<Data>;
  price(id: string, options?: { kind?: Kind; format?: Format }): Promise<Price>;
  item(id: string, options?: { kind?: Kind; format?: Format; styleId?: string; confirm?: boolean }): Promise<Package>;
  styles(): Promise<{ id: string; name: string }[]>;
  style(id: string): Promise<Data>;
  exportStyle(id: string, options?: { kind?: string; target?: string; confirm?: boolean }): Promise<Package>;
  checkPage(args: { html: string; css?: string; facts?: string; checkId?: string; page?: string }): Promise<Data>;
  launchCheck(args: { url?: string; html?: string; css?: string }): Promise<Data>;
  sites(): Promise<Data>;
  uptimeChecks(siteId: string): Promise<Data>;
  report(siteId: string, options?: { kind?: string; period?: string; from?: string; to?: string; top?: number; compare?: boolean }): Promise<Data>;
  tools(): Promise<unknown[]>;
}
export declare function createClient(options?: Options): Client;
export declare function priceOf(list: Record<string, number> | undefined, kind?: string, id?: string): number | null;
