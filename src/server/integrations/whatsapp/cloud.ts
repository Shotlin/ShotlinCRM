import type { InboundEnvelope } from '../../services/conversations/ingest';
import { friendlyCloudError } from './send';

// Messages in a WhatsApp Business Platform ("Cloud API") webhook, trimmed to what the CRM uses.
type CloudMessage = {
  id: string;
  from: string;
  timestamp: string;
  type: string;
  text?: { body?: string };
  image?: { id?: string; mime_type?: string; caption?: string };
  video?: { id?: string; mime_type?: string; caption?: string };
  audio?: { id?: string; mime_type?: string };
  document?: { id?: string; mime_type?: string; caption?: string; filename?: string };
  sticker?: { id?: string; mime_type?: string };
  location?: { name?: string; address?: string };
  contacts?: { name?: { formatted_name?: string } }[];
  button?: { text?: string };
  interactive?: {
    type?: string;
    button_reply?: { title?: string };
    list_reply?: { title?: string };
    call_permission_reply?: { response?: string; is_permanent?: boolean };
  };
  reaction?: unknown;
};

export type CloudWebhook = {
  object?: string;
  entry?: {
    id?: string;
    changes?: {
      field?: string;
      value?: {
        metadata?: { phone_number_id?: string; display_phone_number?: string };
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: CloudMessage[];
        calls?: {
          id?: string;
          to?: string;
          from?: string;
          event?: string;
          direction?: string;
          timestamp?: string;
          start_time?: string;
          end_time?: string;
          duration?: number;
          status?: string | string[];
          session?: { sdp_type?: string; sdp?: string };
        }[];
        statuses?: {
          type?: string;
          id?: string;
          status?: string;
          recipient_id?: string;
          timestamp?: string;
          errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
        }[];
      };
    }[];
  }[];
};

export type CloudInbound = {
  envelope: Omit<InboundEnvelope, 'workspaceId'>;
  // Id WhatsApp gives to a file; the file itself is downloaded separately with the access token.
  mediaId?: string;
  filename?: string;
};

function describe(message: CloudMessage): { kind: InboundEnvelope['kind']; body: string; mediaId?: string; mime?: string; filename?: string } | null {
  switch (message.type) {
    case 'text':
      return { kind: 'text', body: message.text?.body ?? '' };
    case 'image':
      return { kind: 'image', body: message.image?.caption ?? '', mediaId: message.image?.id, mime: message.image?.mime_type };
    case 'video':
      return { kind: 'video', body: message.video?.caption ?? '', mediaId: message.video?.id, mime: message.video?.mime_type };
    case 'audio':
      return { kind: 'audio', body: '', mediaId: message.audio?.id, mime: message.audio?.mime_type };
    case 'document':
      return {
        kind: 'document',
        body: message.document?.caption ?? '',
        mediaId: message.document?.id,
        mime: message.document?.mime_type,
        filename: message.document?.filename,
      };
    case 'sticker':
      return { kind: 'text', body: '[Sticker]' };
    case 'location':
      return { kind: 'text', body: `[Location] ${message.location?.name ?? message.location?.address ?? ''}`.trim() };
    case 'contacts':
      return { kind: 'text', body: `[Contact] ${message.contacts?.[0]?.name?.formatted_name ?? ''}`.trim() };
    case 'button':
      return { kind: 'text', body: message.button?.text ?? '' };
    case 'interactive': {
      const reply = message.interactive?.call_permission_reply;
      if (reply) {
        return { kind: 'text', body: reply.response === 'accept' ? '[Call permission granted: you can call this customer]' : '[Call permission declined]' };
      }
      const title = message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title;
      return title ? { kind: 'text', body: title } : null;
    }
    default:
      // Reactions and system messages are not chat messages.
      return null;
  }
}

// Turns a webhook body into CRM messages for the one phone number this CRM owns.
export function parseCloudWebhook(payload: CloudWebhook, phoneNumberId: string): CloudInbound[] {
  if (payload.object !== 'whatsapp_business_account') return [];
  const out: CloudInbound[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (change.field !== 'messages' || !value || value.metadata?.phone_number_id !== phoneNumberId) continue;
      const names = new Map((value.contacts ?? []).map((contact) => [contact.wa_id ?? '', contact.profile?.name]));
      for (const message of value.messages ?? []) {
        const described = describe(message);
        const phone = message.from.replace(/\D/g, '');
        if (!described || !phone || !message.id) continue;
        out.push({
          mediaId: described.mediaId,
          filename: described.filename,
          envelope: {
            providerMessageId: message.id,
            remoteJid: `${phone}@s.whatsapp.net`,
            phone,
            pushName: names.get(message.from) ?? undefined,
            sentAt: new Date(Number(message.timestamp) * 1000),
            kind: described.kind,
            body: described.body,
            direction: 'inbound',
            keepRemoteJid: true,
          },
        });
      }
    }
  }
  return out;
}

export type CloudStatus = { id: string; state: 'sent' | 'delivered' | 'read' | 'failed'; error?: string };

// Delivery updates for messages the CRM sent through the API.
export function parseCloudStatuses(payload: CloudWebhook, phoneNumberId: string): CloudStatus[] {
  if (payload.object !== 'whatsapp_business_account') return [];
  const out: CloudStatus[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (change.field !== 'messages' || !value || value.metadata?.phone_number_id !== phoneNumberId) continue;
      for (const status of value.statuses ?? []) {
        if (!status.id) continue;
        if (status.status === 'sent' || status.status === 'delivered' || status.status === 'read' || status.status === 'failed') {
          const first = status.errors?.[0];
          out.push({
            id: status.id,
            state: status.status,
            ...(status.status === 'failed'
              ? { error: friendlyCloudError(first?.code, first?.error_data?.details ?? first?.message ?? first?.title ?? 'WhatsApp could not deliver this message.') }
              : {}),
          });
        }
      }
    }
  }
  return out;
}

export type CloudCall = {
  id: string;
  event: 'connect' | 'terminate';
  businessInitiated: boolean;
  sdpAnswer?: string;
  phone: string;
  name: string;
  sdpOffer?: string;
  timestamp: Date;
  startTime?: Date;
  endTime?: Date;
  duration?: number;
};

// Incoming call events: "connect" (someone is calling) and "terminate" (the call ended).
export function parseCloudCalls(payload: CloudWebhook, phoneNumberId: string): CloudCall[] {
  if (payload.object !== 'whatsapp_business_account') return [];
  const out: CloudCall[] = [];
  const seconds = (value?: string) => (value && Number(value) ? new Date(Number(value) * 1000) : undefined);
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (change.field !== 'calls' || !value || value.metadata?.phone_number_id !== phoneNumberId) continue;
      const contact = value.contacts?.[0];
      const business = (value.metadata?.display_phone_number ?? '').replace(/\D/g, '');
      for (const call of value.calls ?? []) {
        if (!call.id || (call.event !== 'connect' && call.event !== 'terminate')) continue;
        const candidates = [contact?.wa_id, call.to, call.from].map((item) => (item ?? '').replace(/\D/g, ''));
        const phone = candidates.find((item) => item && item !== business) ?? '';
        out.push({
          id: call.id,
          event: call.event,
          phone,
          name: contact?.profile?.name ?? '',
          businessInitiated: call.direction === 'BUSINESS_INITIATED',
          sdpOffer: call.session?.sdp_type === 'offer' ? call.session.sdp : undefined,
          sdpAnswer: call.session?.sdp_type === 'answer' ? call.session.sdp : undefined,
          timestamp: seconds(call.timestamp) ?? new Date(),
          startTime: seconds(call.start_time),
          endTime: seconds(call.end_time),
          duration: typeof call.duration === 'number' ? call.duration : undefined,
        });
      }
    }
  }
  return out;
}

export type CloudCallStatus = { id: string; status: 'RINGING' | 'ACCEPTED' | 'REJECTED' };

// Progress of a call the business placed: ringing, accepted or rejected.
export function parseCloudCallStatuses(payload: CloudWebhook, phoneNumberId: string): CloudCallStatus[] {
  if (payload.object !== 'whatsapp_business_account') return [];
  const out: CloudCallStatus[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (change.field !== 'calls' || !value || value.metadata?.phone_number_id !== phoneNumberId) continue;
      for (const status of value.statuses ?? []) {
        const name = (status.status ?? '').toUpperCase();
        if (status.type === 'call' && status.id && (name === 'RINGING' || name === 'ACCEPTED' || name === 'REJECTED')) {
          out.push({ id: status.id, status: name });
        }
      }
    }
  }
  return out;
}
