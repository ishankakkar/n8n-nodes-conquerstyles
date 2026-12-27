// The nodes as built (node build.mjs first), with n8n's helpers and the service stubbed.
import test from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
// only what the nodes use from n8n-workflow, so the test runs without n8n installed
const load = Module._load;
Module._load = function (name, ...rest) {
  if (name !== 'n8n-workflow') return load.call(this, name, ...rest);
  class NodeOperationError extends Error {
    constructor(node, e, o = {}) { super(e.message ?? e); this.description = o.description ?? e.description; }
  }
  class NodeApiError extends Error { constructor(node, e, o = {}) { super(o.message ?? e.message); } }
  return { NodeConnectionTypes: { Main: 'main' }, NodeOperationError, NodeApiError };
};
const { ConquerStyles } = require('../dist/nodes/ConquerStyles/ConquerStyles.node.js');
const { ConquerStylesTrigger } = require('../dist/nodes/ConquerStyles/ConquerStylesTrigger.node.js');

const service = (tools, asked = []) => {
  const answer = async (o) => {
    const name = o.url.slice('https://mcp.conquerstyles.com/v1/tools/'.length), args = JSON.parse(o.body);
    asked.push({ name, args });
    const data = typeof tools[name] === 'function' ? tools[name](args) : tools[name];
    return { statusCode: 200, headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify(data)) };
  };
  return {
    asked,
    helpers: {
      async httpRequestWithAuthentication(credential, o) {
        assert.equal(credential, 'conquerStylesApi');
        assert.ok(o.url.startsWith('https://mcp.conquerstyles.com/v1/tools/'), o.url);
        // the node never holds the key: n8n adds it
        assert.equal(o.headers.authorization, undefined);
        return answer(o);
      },
      async httpRequest() { throw new Error('nothing but the service is called here'); },
      async prepareBinaryData(bytes, fileName) { return { fileName, data: bytes.toString('base64') }; },
    },
  };
};
const run = (tools, params, { fail = false } = {}) => {
  const s = service(tools);
  const context = {
    helpers: s.helpers,
    getInputData: () => [{ json: {} }],
    getNodeParameter: (name, i, fallback) => (name in params ? params[name] : fallback),
    getNode: () => ({ name: 'ConquerStyles' }),
    continueOnFail: () => fail,
  };
  return new ConquerStyles().execute.call(context).then(([out]) => ({ out, asked: s.asked }));
};

const owned = { item: false };
const item = {
  get: (a) => (a.manifest_only ? { status: owned.item ? 'ok' : 'preview', id: a.id, kind: 'piece', name: 'Glide' } : { status: 'ok', id: a.id, name: 'Glide', kind: 'piece', files: { 'a.html': '<p>a</p>' }, credits_spent: 1 }),
  account_status: { credit_costs: { components: 1 }, credits_left_this_month: 9 },
};

test('search gives one item of output for each result', async () => {
  const { out, asked } = await run({ find: { results: [{ id: 'a' }, { id: 'b' }] } }, { resource: 'item', operation: 'search', query: 'menu', searchOptions: { kind: 'piece' } });
  assert.deepEqual(out.map((o) => o.json.id), ['a', 'b']);
  assert.deepEqual(asked[0].args, { query: 'menu', kind: 'piece', only_kind: true });
});

test('a new item is not taken unless spending is allowed; the price is said', async () => {
  const params = { resource: 'item', operation: 'get', itemId: 'nav.x', allowSpending: false };
  const no = await run(item, params, { fail: true });
  assert.equal(no.out[0].json.error, 'Glide costs 1 credit. Nothing was taken.');
  assert.ok(no.asked.every((c) => c.name !== 'get' || c.args.manifest_only));
  await assert.rejects(run(item, params), /Nothing was taken/);
  const yes = await run(item, { ...params, allowSpending: true });
  assert.equal(yes.out[0].json.creditsSpent, 1);
  assert.equal(yes.asked.at(-1).args.confirm, true);
  assert.equal(yes.out[0].binary.file_0.fileName, 'a.html');
  assert.deepEqual(yes.out[0].json.files, [{ binary: 'file_0', path: 'a.html' }]);
});

test('page check, sites and weekly numbers', async () => {
  const tools = { check_page: { status: 'fail' }, analytics_sites: { sites: [{ site_id: 'cs_1', name: 'n', domain: 'd', script_tag: '<x>' }] }, analytics_report: { views: 3 } };
  assert.equal((await run(tools, { resource: 'page', operation: 'check', html: '<p>' })).out[0].json.status, 'fail');
  assert.deepEqual((await run(tools, { resource: 'site', operation: 'getAll' })).out[0].json, { site_id: 'cs_1', name: 'n', domain: 'd' });
  const w = await run(tools, { resource: 'site', operation: 'weekly', siteId: 'cs_1' });
  assert.equal(w.out[0].json.views, 3);
  assert.deepEqual(w.asked[0].args, { site_id: 'cs_1', period: '7d', compare: true });
});

test('a refusal of the service is shown in its own words', async () => {
  await assert.rejects(run({ check_page: { status: 'locked', message: 'No checks left this month.' } }, { resource: 'page', operation: 'check', html: '<p>' }), /No checks left this month/);
});

test('the trigger tells each outage once, going down and coming back, and does not ask more often than set', async () => {
  let incidents = [{ id: 'old', check: 'Home', open: false, startedAt: 1, endedAt: 2 }];
  const s = service({ analytics_report: () => ({ status: 'ok', incidents }) });
  const kept = {};
  const params = { siteId: 'cs_1', events: ['down', 'up'], everyMinutes: 30 };
  const context = { helpers: s.helpers, getNodeParameter: (n) => params[n], getWorkflowStaticData: () => kept, getMode: () => 'trigger', getNode: () => ({}) };
  const poll = async () => (await new ConquerStylesTrigger().poll.call(context))?.[0].map((o) => `${o.json.event} ${o.json.incidentId}`) ?? null;
  const later = () => { kept.askedAt -= 31 * 60000; };
  assert.equal(await poll(), null, 'what was there before is not news');
  assert.deepEqual(s.asked[0].args, { site_id: 'cs_1', kind: 'incidents', period: '7d', top: 100 });
  incidents = [{ id: 'a', check: 'Home', open: true, startedAt: 3, endedAt: null }, ...incidents];
  assert.equal(await poll(), null);
  assert.equal(s.asked.length, 1, 'too soon: not asked at all');
  later();
  assert.deepEqual(await poll(), ['down a']);
  later();
  assert.equal(await poll(), null, 'still down is not news');
  incidents[0] = { ...incidents[0], open: false, endedAt: 4 };
  later();
  assert.deepEqual(await poll(), ['up a']);
  // down and up again between two looks: both are told
  incidents = [{ id: 'b', check: 'Shop', open: false, startedAt: 5, endedAt: 6 }, ...incidents];
  later();
  assert.deepEqual(await poll(), ['down b', 'up b']);
  // a check taken away did not come back up
  params.events = ['up'];
  incidents = [{ id: 'c', check: 'Gone', open: false, noLongerChecked: true, startedAt: 7, endedAt: 8 }, ...incidents];
  later();
  assert.equal(await poll(), null);
});
