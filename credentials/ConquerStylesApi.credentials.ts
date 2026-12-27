import type { IAuthenticateGeneric, Icon, ICredentialTestRequest, ICredentialType, INodeProperties } from 'n8n-workflow';

export class ConquerStylesApi implements ICredentialType {
  name = 'conquerStylesApi';

  displayName = 'ConquerStyles API';

  icon: Icon = 'file:../nodes/ConquerStyles/conquerstyles.svg';

  documentationUrl = 'https://conquerstyles.com';

  properties: INodeProperties[] = [
    {
      displayName: 'Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      required: true,
      description: 'Make one in your ConquerStyles account. A free account is enough.',
    },
  ];

  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
  };

  test: ICredentialTestRequest = {
    request: { baseURL: 'https://api.conquerstyles.com', url: '/v1/me' },
  };
}
