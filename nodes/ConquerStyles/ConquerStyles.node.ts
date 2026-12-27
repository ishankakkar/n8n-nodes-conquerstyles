import type { IDataObject, IExecuteFunctions, ILoadOptionsFunctions, INodeExecutionData, INodeType, INodeTypeDescription, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import type { Format, Kind } from '../../client';
import { clientFor, siteOptions } from './shared';

const show = (resource: string, operation: string[]) => ({ show: { resource: [resource], operation } });

export class ConquerStyles implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'ConquerStyles',
    name: 'conquerStyles',
    icon: { light: 'file:conquerstyles.svg', dark: 'file:conquerstyles.dark.svg' },
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: 'Search and take library items, check a page and read your weekly numbers',
    defaults: { name: 'ConquerStyles' },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    usableAsTool: true,
    credentials: [{ name: 'conquerStylesApi', required: true }],
    properties: [
      {
        displayName: 'Resource',
        name: 'resource',
        type: 'options',
        noDataExpression: true,
        options: [
          { name: 'Library Item', value: 'item' },
          { name: 'Page', value: 'page' },
          { name: 'Site', value: 'site' },
        ],
        default: 'item',
      },
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['item'] } },
        options: [
          { name: 'Get', value: 'get', action: 'Get a library item', description: 'The files of one item. A new item spends credits, only if you allow it.' },
          { name: 'Search', value: 'search', action: 'Search library items', description: 'Find sections, templates and more. Searching spends no credits.' },
        ],
        default: 'search',
      },
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['page'] } },
        options: [{ name: 'Check', value: 'check', action: 'Check a page', description: 'What is wrong with a page, and how to put it right' }],
        default: 'check',
      },
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        displayOptions: { show: { resource: ['site'] } },
        options: [
          { name: 'Get Many', value: 'getAll', action: 'Get many sites' },
          { name: 'Get Weekly Numbers', value: 'weekly', action: 'Get weekly numbers of a site', description: 'Views, visitors and visits of the last 7 days' },
        ],
        default: 'weekly',
      },
      { displayName: 'Search For', name: 'query', type: 'string', required: true, default: '', placeholder: 'e.g. pricing for a bakery', displayOptions: show('item', ['search']) },
      { displayName: 'Item ID', name: 'itemId', type: 'string', required: true, default: '', description: 'The ID a search gives', displayOptions: show('item', ['get']) },
      {
        displayName: 'Allow Spending Credits',
        name: 'allowSpending',
        type: 'boolean',
        default: false,
        description: 'Whether to take an item your account does not have yet. Off: the step stops and says what the item costs.',
        displayOptions: show('item', ['get']),
      },
      {
        displayName: 'Options',
        name: 'searchOptions',
        type: 'collection',
        placeholder: 'Add option',
        default: {},
        displayOptions: show('item', ['search']),
        options: [
          { displayName: 'Free Set Only', name: 'free_only', type: 'boolean', default: false, description: 'Whether to show only items of the free set' },
          {
            displayName: 'Kind',
            name: 'kind',
            type: 'options',
            options: [
              { name: 'Kit', value: 'kit' },
              { name: 'Motion', value: 'motion' },
              { name: 'Section', value: 'piece' },
              { name: 'Showpiece', value: 'showpiece' },
              { name: 'Template', value: 'composition' },
            ],
            default: 'piece',
          },
          { displayName: 'Limit', name: 'limit', type: 'number', typeOptions: { minValue: 1, maxValue: 50 }, default: 50, description: 'Max number of results to return' },
        ],
      },
      {
        displayName: 'Options',
        name: 'getOptions',
        type: 'collection',
        placeholder: 'Add option',
        default: {},
        displayOptions: show('item', ['get']),
        options: [
          {
            displayName: 'Format',
            name: 'format',
            type: 'options',
            options: [
              { name: 'As Made (HTML, CSS, JS)', value: '' },
              { name: 'React', value: 'react' },
              { name: 'Svelte', value: 'svelte' },
              { name: 'Vue', value: 'vue' },
            ],
            default: '',
          },
          { displayName: 'Style ID', name: 'styleId', type: 'string', default: '', description: 'A saved Style to put the item in' },
        ],
      },
      { displayName: 'HTML', name: 'html', type: 'string', required: true, typeOptions: { rows: 6 }, default: '', displayOptions: show('page', ['check']) },
      {
        displayName: 'Options',
        name: 'checkOptions',
        type: 'collection',
        placeholder: 'Add option',
        default: {},
        displayOptions: show('page', ['check']),
        options: [
          { displayName: 'CSS', name: 'css', type: 'string', typeOptions: { rows: 4 }, default: '' },
          { displayName: 'Facts', name: 'facts', type: 'string', typeOptions: { rows: 4 }, default: '', description: 'The words you were given for the page, so that made-up words can be told from them' },
        ],
      },
      {
        displayName: 'Site Name or ID',
        name: 'siteId',
        type: 'options',
        typeOptions: { loadOptionsMethod: 'getSites' },
        required: true,
        default: '',
        description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
        displayOptions: show('site', ['weekly']),
      },
    ],
  };

  methods = {
    loadOptions: {
      async getSites(this: ILoadOptionsFunctions) {
        return siteOptions(this);
      },
    },
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const client = clientFor(this);
    const out: INodeExecutionData[] = [];
    const items = this.getInputData();
    for (let i = 0; i < items.length; i++) {
      const push = (json: unknown) => out.push({ json: json as IDataObject, pairedItem: { item: i } });
      try {
        const resource = this.getNodeParameter('resource', i) as string;
        const operation = this.getNodeParameter('operation', i) as string;
        if (resource === 'item' && operation === 'search') {
          const options = this.getNodeParameter('searchOptions', i, {}) as { kind?: Kind; limit?: number; free_only?: boolean };
          const reply = await client.find({ query: this.getNodeParameter('query', i) as string, only_kind: options.kind ? true : undefined, ...options });
          for (const result of reply.results ?? []) push(result);
        } else if (resource === 'item') {
          const id = (this.getNodeParameter('itemId', i) as string).trim();
          const options = this.getNodeParameter('getOptions', i, {}) as { format?: Format; styleId?: string };
          const price = await client.price(id, { format: options.format || undefined });
          if (!price.open) throw new NodeOperationError(this.getNode(), price.message ?? 'Your plan cannot take this item.', { itemIndex: i });
          if (!price.owned && !this.getNodeParameter('allowSpending', i)) {
            const cost = price.credits === null ? 'credits' : `${price.credits} ${price.credits === 1 ? 'credit' : 'credits'}`;
            throw new NodeOperationError(this.getNode(), `${price.name ?? id} costs ${cost}. Nothing was taken.`, {
              itemIndex: i,
              description: 'Turn on Allow Spending Credits to take it. Fetching it again afterwards is free.',
            });
          }
          const got = await client.item(id, { format: options.format || undefined, styleId: options.styleId || undefined, confirm: price.owned ? undefined : true });
          const binary: NonNullable<INodeExecutionData['binary']> = {};
          for (const [n, file] of got.files.entries()) binary[`file_${n}`] = await this.helpers.prepareBinaryData(file.bytes, file.path.split('/').pop());
          out.push({
            json: { id, name: price.name ?? got.name, files: got.files.map((f, n) => ({ binary: `file_${n}`, path: f.path })), missing: got.missing, creditsSpent: got.spent, licence: got.licence } as IDataObject,
            binary,
            pairedItem: { item: i },
          });
        } else if (resource === 'page') {
          const options = this.getNodeParameter('checkOptions', i, {}) as { css?: string; facts?: string };
          push(await client.checkPage({ html: this.getNodeParameter('html', i) as string, css: options.css, facts: options.facts }));
        } else if (operation === 'getAll') {
          for (const site of (await client.sites()).sites ?? []) push({ site_id: site.site_id, name: site.name, domain: site.domain });
        } else {
          push(await client.report(this.getNodeParameter('siteId', i) as string, { period: '7d', compare: true }));
        }
      } catch (error) {
        if (this.continueOnFail()) {
          push({ error: (error as Error).message });
          continue;
        }
        if (error instanceof NodeOperationError) throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
        throw new NodeApiError(this.getNode(), { message: (error as Error).message } as JsonObject, { itemIndex: i, message: (error as Error).message });
      }
    }
    return [out];
  }
}
