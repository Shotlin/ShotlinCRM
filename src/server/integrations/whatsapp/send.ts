import { checkDestination } from '../../agent/restrictions';
import { containsStorageLink } from '../../services/messages/attachment-links';
// Sending through the official WhatsApp Business Platform (Cloud API).
const graph = () => `https://graph.facebook.com/${process.env.META_GRAPH_VERSION ?? 'v23.0'}`;

// WHATSAPP_TRANSPORT_MODE=cloud sends through Meta; anything else keeps the QR-linked phone.
export const usesCloudTransport = () => process.env.WHATSAPP_TRANSPORT_MODE === 'cloud';
export const cloudConfigured = () =>
  Boolean(process.env.WHATSAPP_CLOUD_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);

export class CloudSendError extends Error {
  constructor(message: string, readonly code?: number) {
    super(message);
    this.name = 'CloudSendError';
  }
}

export const friendlyCloudError = (code: number | undefined, fallback: string) =>
  (code && FRIENDLY[code]) || fallback;

// Plain-language reasons for the errors people actually hit.
export const FRIENDLY: Record<number, string> = {
  138006: 'This customer has not allowed calls yet. Ask for permission first.',
  138037: 'You have reached today\'s limit of calls to people who have not given permission.',
  131052: 'WhatsApp could not download the file you sent.',
  131053: 'WhatsApp did not accept this file type or size. Try a PDF, a photo, or a smaller file.',
  131047: 'The 24-hour chat window is closed. Send an approved template message first, then you can write freely once the customer replies.',
  131049: 'Meta did not deliver this message to protect the customer experience. Try again later or use a different template.',
  132000: 'The template needs a different number of values.',
  132001: 'That template does not exist or is not approved.',
  132012: 'A template value has the wrong format.',
  130429: 'WhatsApp is limiting how fast you can send. Try again in a minute.',
  131042: 'Meta could not charge for this message. Check the payment method on the WhatsApp account.',
  131026: 'This number could not receive the message. It may not be on WhatsApp.',
  131030: 'This number is not on the allowed list for the test phone number.',
  131056: 'Too many messages to this number in a short time. Try again shortly.',
  131048: 'Meta blocked this message as spam. Reduce how often you send.',
  190: 'The WhatsApp access token has expired or is invalid. Create a new one in Meta and update the server.',
  100: 'Meta rejected the message details.',
};

async function graphCall(path: string, init: RequestInit) {
  const token = process.env.WHATSAPP_CLOUD_TOKEN;
  if (!token) throw new CloudSendError('The WhatsApp access token is not set on the server.');
  const response = await fetch(`${graph()}/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  const payload = (await response.json().catch(() => ({}))) as {
    error?: { code?: number; message?: string; error_data?: { details?: string } };
    messages?: { id?: string }[];
    id?: string;
  };
  if (!response.ok || payload.error) {
    const code = payload.error?.code;
    const detail = payload.error?.error_data?.details ?? payload.error?.message ?? `HTTP ${response.status}`;
    // Meta allows one permission request a day and two a week; its own wording does not say what to do.
    const friendly = /limit for call permission requests/i.test(detail)
      ? 'WhatsApp already has a recent call request for them (1 a day, 2 a week). Ask them to open our business profile on WhatsApp and allow calls.'
      : code && FRIENDLY[code];
    throw new CloudSendError(friendly || `WhatsApp API error: ${detail}`, code);
  }
  return payload;
}

const phoneNumberId = () => {
  const id = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!id) throw new CloudSendError('The WhatsApp phone number id is not set on the server.');
  return id;
};

async function sendPayload(to: string, body: Record<string, unknown>) {
  checkDestination(to);
  if (containsStorageLink(JSON.stringify(body))) {
    throw new CloudSendError('Private storage links cannot be sent. Use the branded CRM sharing page.');
  }
  const result = await graphCall(`${phoneNumberId()}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: to.replace(/\D/g, ''), ...body }),
  });
  const id = result.messages?.[0]?.id;
  if (!id) throw new CloudSendError('WhatsApp did not return a message id');
  return id;
}

export const cloudSendText = (to: string, body: string) =>
  sendPayload(to, { type: 'text', text: { body, preview_url: true } });

export async function cloudSendMedia(
  to: string,
  media: { buffer: Buffer; mimeType: string; filename?: string; kind: string; caption?: string },
  preflight: () => Promise<void>,
) {
  const form = new FormData();
  form.set('messaging_product', 'whatsapp');
  form.set('type', media.mimeType);
  form.set('file', new Blob([new Uint8Array(media.buffer)], { type: media.mimeType }), media.filename ?? 'file');
  const uploaded = await graphCall(`${phoneNumberId()}/media`, { method: 'POST', body: form });
  if (!uploaded.id) throw new CloudSendError('WhatsApp did not accept the file');
  await preflight();
  const caption = media.caption || undefined;
  if (media.kind === 'image') return sendPayload(to, { type: 'image', image: { id: uploaded.id, caption } });
  if (media.kind === 'video') return sendPayload(to, { type: 'video', video: { id: uploaded.id, caption } });
  if (media.kind === 'audio') return sendPayload(to, { type: 'audio', audio: { id: uploaded.id } });
  return sendPayload(to, {
    type: 'document',
    document: { id: uploaded.id, caption, filename: media.filename ?? 'document' },
  });
}

// Approved template message: works outside the 24-hour window and to people who never wrote first.
export const cloudSendTemplate = (to: string, name: string, language: string, variables: string[]) =>
  sendPayload(to, {
    type: 'template',
    template: {
      name,
      language: { code: language },
      ...(variables.length
        ? { components: [{ type: 'body', parameters: variables.map((text) => ({ type: 'text', text })) }] }
        : {}),
    },
  });

// One message with a picture, text and a button that opens a web page. Works inside the 24-hour window.
export async function cloudSendPayButton(to: string, message: { image: Buffer; body: string; button: string; url: string }, preflight: () => Promise<void>) {
  // Uploaded to WhatsApp first: Meta could not fetch a picture from our own link.
  const form = new FormData();
  form.set('messaging_product', 'whatsapp');
  form.set('type', 'image/jpeg');
  form.set('file', new Blob([new Uint8Array(message.image)], { type: 'image/jpeg' }), 'shotlin-pay.jpg');
  const uploaded = await graphCall(`${phoneNumberId()}/media`, { method: 'POST', body: form });
  if (!uploaded.id) throw new CloudSendError('WhatsApp did not accept the QR picture');
  await preflight();
  return sendPayload(to, {
    type: 'interactive',
    interactive: {
      type: 'cta_url',
      header: { type: 'image', image: { id: uploaded.id } },
      body: { text: message.body.slice(0, 1024) },
      action: { name: 'cta_url', parameters: { display_text: message.button, url: message.url } },
    },
  });
}

// Call control: pre_accept and accept need the browser's SDP answer; reject and terminate need none.
export async function cloudCallAction(
  callId: string,
  action: 'pre_accept' | 'accept' | 'reject' | 'terminate',
  sdpAnswer?: string,
) {
  await graphCall(`${phoneNumberId()}/calls`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      call_id: callId,
      action,
      ...(sdpAnswer ? { session: { sdp_type: 'answer', sdp: sdpAnswer } } : {}),
    }),
  });
}

// Has this customer allowed the business to call them? Meta requires it before a business-initiated call.
export async function cloudCallPermission(to: string): Promise<boolean> {
  checkDestination(to);
  const user = to.replace(/\D/g, '');
  const result = (await graphCall(`${phoneNumberId()}/call_permissions?user_wa_id=${encodeURIComponent(user)}`, { method: 'GET' })) as {
    permission?: { status?: string };
    actions?: { action_name?: string; can_perform_action?: boolean }[];
  };
  const start = result.actions?.find((action) => action.action_name === 'start_call');
  return start ? start.can_perform_action === true : result.permission?.status === 'temporary' || result.permission?.status === 'permanent';
}

// Asks the customer, inside the chat, to allow calls. Works while the 24-hour window is open.
export const cloudRequestCallPermission = (to: string, text: string) =>
  sendPayload(to, {
    type: 'interactive',
    interactive: { type: 'call_permission_request', action: { name: 'call_permission_request' }, body: { text } },
  });

// Starts a call to the customer with the browser's audio offer. Returns the WhatsApp call id.
export async function cloudStartCall(to: string, sdpOffer: string): Promise<string> {
  checkDestination(to);
  const result = (await graphCall(`${phoneNumberId()}/calls`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: to.replace(/\D/g, ''),
      action: 'connect',
      session: { sdp_type: 'offer', sdp: sdpOffer },
    }),
  })) as { calls?: { id?: string }[] };
  const id = result.calls?.[0]?.id;
  if (!id) throw new CloudSendError('WhatsApp did not start the call');
  return id;
}
