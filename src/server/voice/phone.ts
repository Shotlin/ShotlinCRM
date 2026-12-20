// Real phone calls through Vobiz: it asks us what to do (answer URL), then streams the call's audio
// both ways over a websocket. Same ears, brain and voice as the WhatsApp calls.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { downsample48to16 } from './audio';
import { streamInfo, toPhone, type PhoneBridge } from './bridge';

// One phone call's audio. Vobiz buffers what we send, so we only track when it will finish playing.
export class PhoneMedia {
  onAudio: (pcm16: Int16Array) => void = () => undefined;
  onIdle: () => void = () => undefined;
  onClosed: () => void = () => undefined;
  private playingUntil = 0;
  private timer: NodeJS.Timeout | null = null;
  private closed = false;

  constructor(private readonly socket: WebSocket, private readonly streamId: string) {
    socket.on('message', (raw) => {
      try {
        const message = JSON.parse(String(raw)) as { event?: string; media?: { payload?: string } };
        if (message.event !== 'media' || !message.media?.payload) return;
        const bytes = Buffer.from(message.media.payload, 'base64');
        const pcm = new Int16Array(Math.floor(bytes.length / 2));
        for (let i = 0; i < pcm.length; i += 1) pcm[i] = bytes.readInt16LE(i * 2);
        this.onAudio(pcm);
      } catch {
        // A damaged message is skipped.
      }
    });
    socket.on('close', () => this.onClosed());
    socket.on('error', () => this.onClosed());
  }

  get speaking() {
    return Date.now() < this.playingUntil;
  }

  private send(payload: object) {
    if (!this.closed && this.socket.readyState === this.socket.OPEN) this.socket.send(JSON.stringify(payload));
  }

  play(frames48: Int16Array[]) {
    if (!frames48.length) return;
    const parts = frames48.map(downsample48to16);
    const bytes = Buffer.alloc(parts.reduce((sum, part) => sum + part.length * 2, 0));
    let at = 0;
    for (const part of parts) for (const sample of part) { bytes.writeInt16LE(sample, at); at += 2; }
    this.send({ event: 'playAudio', streamId: this.streamId, media: { contentType: 'audio/x-l16', sampleRate: 16000, payload: bytes.toString('base64') } });
    this.playingUntil = Math.max(this.playingUntil, Date.now()) + frames48.length * 20;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.onIdle(), this.playingUntil - Date.now() + 200);
  }

  stopSpeaking() {
    if (this.timer) clearTimeout(this.timer);
    this.playingUntil = 0;
    this.send({ event: 'clearAudio', streamId: this.streamId });
  }

  async close() {
    if (this.closed) return;
    if (this.timer) clearTimeout(this.timer);
    this.send({ event: 'stop', streamId: this.streamId });
    this.closed = true;
    this.socket.close(1000);
  }
}

// ref links a stream to the dial request that made it (Sayan's phone bridge); bridge marks calls on his phone.
export type PhoneCall = { callId: string; phone: string; media: PhoneMedia; outbound: boolean; ref: string; bridge: boolean };

const same = (given: string, key: string) => given.length === key.length && timingSafeEqual(Buffer.from(given), Buffer.from(key));
const xml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const answerXml = (streamUrl: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n  <Stream bidirectional="true" keepCallAlive="true" contentType="audio/x-l16;rate=16000">${xml(streamUrl)}</Stream>\n</Response>`;

async function formOf(request: IncomingMessage, url: URL) {
  if (request.method !== 'POST') return url.searchParams;
  let body = '';
  for await (const chunk of request) {
    body += String(chunk);
    if (body.length > 20_000) break;
  }
  return new URLSearchParams(body);
}

// Listens only on this machine; the web server passes /vobiz/ through. Every request must carry our key.
// /vobiz/bridge is the control socket from Sayan's phone bridge, when one is given.
export function startPhoneServer(onCall: (call: PhoneCall) => void, bridge?: PhoneBridge<unknown>) {
  const key = process.env.VOBIZ_WEBHOOK_KEY ?? '';
  if (key.length < 20) return console.log('Phone line is off: VOBIZ_WEBHOOK_KEY is not set.');
  const host = new URL(process.env.PUBLIC_SITE_URL || 'https://crm.shotlin.in').host;
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1_000_000 });
  const server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
    const url = new URL(request.url ?? '/', 'http://local');
    if (!same(url.searchParams.get('key') ?? '', key)) return void response.writeHead(403).end();
    if (url.pathname === '/vobiz/hangup') return void response.writeHead(200).end('OK');
    if (url.pathname !== '/vobiz/answer') return void response.writeHead(404).end();
    const form = await formOf(request, url);
    // On a call we place, the person is in "To"; on a call to us, in "From".
    const outbound = /outbound/i.test(form.get('Direction') ?? '');
    const phone = toPhone(form.get(outbound ? 'To' : 'From') ?? '');
    const stream = `wss://${host}/vobiz/stream?key=${encodeURIComponent(key)}&direction=${outbound ? 'outbound' : 'inbound'}&phone=${phone}&call=${encodeURIComponent((form.get('CallUUID') ?? '').slice(0, 80))}`;
    response.writeHead(200, { 'Content-Type': 'application/xml' }).end(answerXml(stream));
  });
  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://local');
    if (!same(url.searchParams.get('key') ?? '', key)) return void socket.destroy();
    if (url.pathname === '/vobiz/bridge' && bridge) return void sockets.handleUpgrade(request, socket, head, (ws) => bridge.attach(ws));
    if (url.pathname !== '/vobiz/stream') return void socket.destroy();
    const info = streamInfo(url.searchParams);
    sockets.handleUpgrade(request, socket, head, (ws) => {
      ws.once('message', (raw) => {
        try {
          const message = JSON.parse(String(raw)) as { event?: string; start?: { streamId?: string; callId?: string } };
          if (message.event !== 'start' || !message.start?.streamId) return ws.close();
          const callId = `phone-${String(message.start.callId || info.ref || message.start.streamId).slice(0, 80)}`;
          onCall({ callId, ...info, media: new PhoneMedia(ws, message.start.streamId) });
        } catch {
          ws.close();
        }
      });
    });
  });
  server.listen(Number(process.env.VOBIZ_PORT ?? 3205), '127.0.0.1', () => console.log('Phone line is listening for Vobiz.'));
  return server;
}
