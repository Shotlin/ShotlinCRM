import { describe, expect, it } from 'vitest';
import { parseCloudCallStatuses, parseCloudCalls, parseCloudStatuses, parseCloudWebhook, type CloudWebhook } from './cloud';

const body = (messages: object[]): CloudWebhook => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      id: '1',
      changes: [
        {
          field: 'messages',
          value: {
            metadata: { phone_number_id: '855294170998995' },
            contacts: [{ wa_id: '16178608077', profile: { name: 'Aditya gupta' } }],
            messages: messages as never,
          },
        },
      ],
    },
  ],
});

describe('parseCloudWebhook', () => {
  it('turns a text message into a CRM message with the sender name', () => {
    const [result] = parseCloudWebhook(
      body([{ id: 'wamid.A', from: '16178608077', timestamp: '1700000000', type: 'text', text: { body: 'Hi' } }]),
      '855294170998995',
    );
    expect(result.envelope).toMatchObject({
      providerMessageId: 'wamid.A',
      phone: '16178608077',
      pushName: 'Aditya gupta',
      body: 'Hi',
      kind: 'text',
      direction: 'inbound',
      keepRemoteJid: true,
    });
  });

  it('keeps a document with its file id and name', () => {
    const [result] = parseCloudWebhook(
      body([{ id: 'wamid.B', from: '16178608077', timestamp: '1700000000', type: 'document', document: { id: 'M1', mime_type: 'application/pdf', filename: 'p.pdf' } }]),
      '855294170998995',
    );
    expect(result).toMatchObject({ mediaId: 'M1', filename: 'p.pdf' });
    expect(result.envelope.kind).toBe('document');
  });

  it('ignores reactions and other phone numbers', () => {
    expect(parseCloudWebhook(body([{ id: 'x', from: '1', timestamp: '1', type: 'reaction', reaction: {} }]), '855294170998995')).toEqual([]);
    expect(parseCloudWebhook(body([{ id: 'y', from: '1', timestamp: '1', type: 'text', text: { body: 'a' } }]), '999')).toEqual([]);
  });
});

describe('parseCloudStatuses', () => {
  it('reads sent, delivered, read and failed updates for our number only', () => {
    const payload: CloudWebhook = {
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: '855294170998995' },
                statuses: [
                  { id: 'wamid.1', status: 'delivered' },
                  { id: 'wamid.2', status: 'read' },
                  { id: 'wamid.3', status: 'bogus' },
                ],
              },
            },
            { field: 'messages', value: { metadata: { phone_number_id: 'other' }, statuses: [{ id: 'wamid.9', status: 'read' }] } },
          ],
        },
      ],
    };
    expect(parseCloudStatuses(payload, '855294170998995')).toEqual([
      { id: 'wamid.1', state: 'delivered' },
      { id: 'wamid.2', state: 'read' },
    ]);
  });
});

describe('failed status reasons', () => {
  it('explains a closed 24-hour window in plain words', () => {
    const payload: CloudWebhook = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'p' }, statuses: [{ id: 'wamid.7', status: 'failed', errors: [{ code: 131047, title: 'Re-engagement message' }] }] } }] }],
    };
    const [status] = parseCloudStatuses(payload, 'p');
    expect(status.state).toBe('failed');
    expect(status.error).toMatch(/24-hour chat window is closed/);
  });
});

describe('parseCloudCalls', () => {
  const call = (event: string, extra: object = {}): CloudWebhook => ({
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'calls',
            value: {
              metadata: { phone_number_id: 'p', display_phone_number: '917074502635' },
              contacts: [{ wa_id: '919775845587', profile: { name: 'Sayan' } }],
              calls: [{ id: 'wacid.1', from: '917074502635', to: '919775845587', event, timestamp: '1700000000', ...extra }],
            },
          },
        ],
      },
    ],
  });

  it('reads who is calling and the audio offer', () => {
    const [ring] = parseCloudCalls(call('connect', { session: { sdp_type: 'offer', sdp: 'v=0' } }), 'p');
    expect(ring).toMatchObject({ id: 'wacid.1', event: 'connect', phone: '919775845587', name: 'Sayan', sdpOffer: 'v=0' });
  });

  it('reads how a call ended', () => {
    const [end] = parseCloudCalls(call('terminate', { duration: 42, start_time: '1700000000', end_time: '1700000042' }), 'p');
    expect(end).toMatchObject({ event: 'terminate', duration: 42 });
  });

  it('ignores other numbers', () => {
    expect(parseCloudCalls(call('connect'), 'other')).toEqual([]);
  });
});

describe('calls placed by the business', () => {
  it('reads the customer audio answer and the ringing status', () => {
    const answer: CloudWebhook = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'calls', value: { metadata: { phone_number_id: 'p', display_phone_number: '917074502635' }, contacts: [{ wa_id: '919775845587' }], calls: [{ id: 'wacid.9', event: 'connect', direction: 'BUSINESS_INITIATED', from: '917074502635', to: '919775845587', session: { sdp_type: 'answer', sdp: 'v=0 answer' } }] } }] }],
    };
    const [call] = parseCloudCalls(answer, 'p');
    expect(call).toMatchObject({ businessInitiated: true, sdpAnswer: 'v=0 answer' });
    const status: CloudWebhook = {
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'calls', value: { metadata: { phone_number_id: 'p' }, statuses: [{ id: 'wacid.9', type: 'call', status: 'RINGING' }] } }] }],
    };
    expect(parseCloudCallStatuses(status, 'p')).toEqual([{ id: 'wacid.9', status: 'RINGING' }]);
  });

  it('turns a call permission answer into a readable chat line', () => {
    const [accepted] = parseCloudWebhook(
      {
        object: 'whatsapp_business_account',
        entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'p' }, messages: [{ id: 'm1', from: '919775845587', timestamp: '1700000000', type: 'interactive', interactive: { type: 'call_permission_reply', call_permission_reply: { response: 'accept' } } }] } }] }],
      },
      'p',
    );
    expect(accepted.envelope.body).toMatch(/Call permission granted/);
  });
});
