import type { IDataObject, ILoadOptionsFunctions, INodeExecutionData, INodeType, INodeTypeDescription, IPollFunctions, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes } from 'n8n-workflow';
import { clientFor, siteOptions } from './shared';

interface Incident { id: string; check: string; url?: string; startedAt: number; endedAt: number | null; open: boolean; noLongerChecked?: boolean; durationMinutes: number; reason?: string; status?: number }
interface Kept { askedAt?: number; siteId?: string; told?: Record<string, 'down' | 'up'> }

export class ConquerStylesTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'ConquerStyles Trigger',
    name: 'conquerStylesTrigger',
    icon: { light: 'file:conquerstyles.svg', dark: 'file:conquerstyles.dark.svg' },
    group: ['trigger'],
    version: 1,
    subtitle: '={{$parameter["events"].join(", ")}}',
    description: 'Starts when an uptime check of your site goes down or comes back up',
    defaults: { name: 'ConquerStyles Trigger' },
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    polling: true,
    credentials: [{ name: 'conquerStylesApi', required: true }],
    properties: [
      {
        displayName: 'Site Name or ID',
        name: 'siteId',
        type: 'options',
        typeOptions: { loadOptionsMethod: 'getSites' },
        required: true,
        default: '',
        description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
      },
      {
        displayName: 'Events',
        name: 'events',
        type: 'multiOptions',
        required: true,
        options: [
          { name: 'Check Came Back Up', value: 'up' },
          { name: 'Check Went Down', value: 'down' },
        ],
        default: ['down', 'up'],
      },
      {
        displayName: 'Ask at Most Every (Minutes)',
        name: 'everyMinutes',
        type: 'number',
        required: true,
        typeOptions: { minValue: 5 },
        default: 30,
        description: 'Each time the service is asked it counts as one call of your plan, however often this workflow polls',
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

  async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
    const kept = this.getWorkflowStaticData('node') as Kept;
    const siteId = this.getNodeParameter('siteId') as string;
    const events = this.getNodeParameter('events') as string[];
    const every = Math.max(5, this.getNodeParameter('everyMinutes') as number) * 60000;
    const trying = this.getMode() === 'manual';
    const now = Date.now();
    // half a minute of slack: n8n's own clock does not fire to the second
    if (!trying && kept.siteId === siteId && kept.askedAt && now - kept.askedAt < every - 30000) return null;

    let incidents: Incident[];
    try {
      // the incidents of the last week: an outage that began and ended between two looks is among them too
      incidents = ((await clientFor(this).report(siteId, { kind: 'incidents', period: '7d', top: 100 })).incidents ?? []) as Incident[];
    } catch (error) {
      throw new NodeApiError(this.getNode(), { message: (error as Error).message } as JsonObject, { message: (error as Error).message });
    }
    const out: INodeExecutionData[] = [];
    const tell = (event: 'down' | 'up', i: Incident) => {
      if (events.includes(event)) out.push({ json: { event, incidentId: i.id, check: i.check, url: i.url, reason: i.reason, status: i.status, startedAt: i.startedAt, endedAt: i.endedAt, minutes: i.durationMinutes } as IDataObject });
    };
    // a check that was taken away ends its incident without anything having come back up
    const back = (i: Incident) => !i.open && !i.noLongerChecked;

    // oldest first, as they happened
    const inOrder = [...incidents].reverse();
    if (trying) {
      for (const i of inOrder) tell(back(i) ? 'up' : 'down', i);
    } else {
      const before = kept.siteId === siteId ? kept.told : undefined;
      const told: Record<string, 'down' | 'up'> = {};
      for (const i of inOrder) {
        const was = before?.[i.id];
        told[i.id] = i.open ? 'down' : 'up';
        // nothing is told on the first look: there is no change to speak of yet
        if (!before) continue;
        if (!was) tell('down', i);
        if (was !== 'up' && back(i)) tell('up', i);
      }
      Object.assign(kept, { askedAt: now, siteId, told });
    }
    return out.length ? [out] : null;
  }
}
