import type { WAMessage } from '@whiskeysockets/baileys';

export type NormalizedMessage = {
  providerMessageId: string;
  remoteJid: string;
  phone: string;
  pushName?: string;
  sentAt: Date;
  fromMe: boolean;
  kind: 'text' | 'image' | 'video' | 'audio' | 'document';
  body: string;
  mimeType?: string;
  filename?: string;
  /** WhatsApp's status number for a message we sent (3 delivered, 4 read). */
  waStatus?: number;
};

// `phoneJid` is the phone-number JID for chats addressed by an opaque "@lid" id.
export function normalizeWhatsAppMessage(raw: WAMessage, phoneJid?: string): NormalizedMessage | null {
  const remoteJid = raw.key.remoteJid;
  if (!remoteJid || remoteJid === 'status@broadcast' || remoteJid.endsWith('@g.us') ||
    remoteJid.endsWith('@bot') || remoteJid.endsWith('@newsletter') || remoteJid.endsWith('@broadcast')) return null;

  const message = unwrapMessage(raw.message);
  if (!message) return null;

  let kind: NormalizedMessage['kind'] = 'text';
  let body = '';
  let mimeType: string | undefined;
  let filename: string | undefined;

  if (message.conversation) {
    body = message.conversation;
  } else if (message.extendedTextMessage?.text) {
    body = message.extendedTextMessage.text;
  } else if (message.imageMessage) {
    kind = 'image';
    body = message.imageMessage.caption ?? '';
    mimeType = message.imageMessage.mimetype ?? 'image/jpeg';
  } else if (message.videoMessage) {
    kind = 'video';
    body = message.videoMessage.caption ?? '';
    mimeType = message.videoMessage.mimetype ?? 'video/mp4';
  } else if (message.audioMessage) {
    kind = 'audio';
    mimeType = message.audioMessage.mimetype ?? 'audio/ogg';
  } else if (message.documentMessage) {
    kind = 'document';
    body = message.documentMessage.caption ?? '';
    mimeType = message.documentMessage.mimetype ?? 'application/octet-stream';
    filename = message.documentMessage.fileName ?? 'document';
  } else {
    // Business chats also hold stickers, locations, contacts, polls and button or template replies.
    // Keep them as readable text instead of silently dropping the message.
    const fallback = describeOtherMessage(message);
    if (!fallback) return null;
    body = fallback;
  }

  // A chat addressed only by an opaque @lid id keeps an empty phone until WhatsApp tells us the number.
  const addressJid = phoneJid ?? remoteJid;
  const digits = addressJid.endsWith('@lid')
    ? ''
    : (addressJid.split('@')[0]?.split(':')[0]?.replace(/\D/g, '') ?? '');
  if (!digits && !remoteJid.endsWith('@lid')) return null;
  const timestamp = Number(raw.messageTimestamp ?? 0);

  return {
    providerMessageId: raw.key.id ?? `${remoteJid}-${timestamp}`,
    remoteJid,
    phone: digits,
    pushName: raw.pushName ?? undefined,
    sentAt: timestamp ? new Date(timestamp * 1000) : new Date(),
    fromMe: raw.key.fromMe === true,
    kind,
    body,
    mimeType,
    filename,
    waStatus: typeof raw.status === 'number' ? raw.status : undefined,
  };
}

function unwrapMessage(message: WAMessage['message']): WAMessage['message'] | undefined {
  if (!message) return undefined;
  if (message.ephemeralMessage?.message) return unwrapMessage(message.ephemeralMessage.message);
  if (message.viewOnceMessage?.message) return unwrapMessage(message.viewOnceMessage.message);
  if (message.viewOnceMessageV2?.message) return unwrapMessage(message.viewOnceMessageV2.message);
  if (message.editedMessage?.message) return unwrapMessage(message.editedMessage.message);
  if (message.viewOnceMessageV2Extension?.message) return unwrapMessage(message.viewOnceMessageV2Extension.message);
  if (message.documentWithCaptionMessage?.message) {
    return unwrapMessage(message.documentWithCaptionMessage.message);
  }
  return message;
}

function describeOtherMessage(message: NonNullable<WAMessage['message']>): string | null {
  if (message.stickerMessage) return '[Sticker]';
  if (message.locationMessage) {
    return `[Location] ${message.locationMessage.name ?? message.locationMessage.address ?? ''}`.trim();
  }
  if (message.liveLocationMessage) return '[Live location]';
  if (message.contactMessage) return `[Contact] ${message.contactMessage.displayName ?? ''}`.trim();
  if (message.contactsArrayMessage) return '[Contacts shared]';
  if (message.pollCreationMessage) return `[Poll] ${message.pollCreationMessage.name ?? ''}`.trim();
  const templateText =
    message.templateMessage?.hydratedTemplate?.hydratedContentText ??
    message.buttonsMessage?.contentText ??
    message.listMessage?.description ??
    message.interactiveMessage?.body?.text ??
    message.buttonsResponseMessage?.selectedDisplayText ??
    message.listResponseMessage?.title ??
    message.templateButtonReplyMessage?.selectedDisplayText;
  return templateText ? templateText : null;
}
