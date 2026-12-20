// @vitest-environment node
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { PhoneBridge } from './bridge';
import { answerXml, startPhoneServer, type PhoneCall } from './phone';

describe('Vobiz answer', () => {
  it('asks for a two-way 16 kHz stream with the address escaped', () => {
    const xml = answerXml('wss://crm.shotlin.in/vobiz/stream?key=a&phone=91');
    expect(xml).toContain('bidirectional="true"');
    expect(xml).toContain('audio/x-l16;rate=16000');
    expect(xml).toContain('key=a&amp;phone=91');
  });
});

describe('phone server', () => {
  const key = 'k'.repeat(32);
  let close = () => undefined as void;
  afterEach(() => { close(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  async function start() {
    vi.stubEnv('VOBIZ_WEBHOOK_KEY', key);
    vi.stubEnv('VOBIZ_PORT', '0');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const calls: PhoneCall[] = [];
    const bridge = new PhoneBridge();
    const server = startPhoneServer((call) => calls.push(call), bridge)!;
    if (!server.listening) await once(server, 'listening');
    close = () => void server.close();
    return { calls, bridge, base: `ws://127.0.0.1:${(server.address() as AddressInfo).port}` };
  }

  it('accepts the bridge control socket only with the key', async () => {
    const { bridge, base } = await start();
    const wrong = new WebSocket(`${base}/vobiz/bridge?key=nope`);
    await once(wrong, 'error');
    const right = new WebSocket(`${base}/vobiz/bridge?key=${key}`);
    await once(right, 'open');
    await vi.waitFor(() => expect(bridge.connected).toBe(true));
    right.close();
  });

  it('passes the direction and dial reference of a phone stream', async () => {
    const { calls, base } = await start();
    const ws = new WebSocket(`${base}/vobiz/stream?key=${key}&direction=outbound&phone=9775845587&call=out-7&via=bridge`);
    await once(ws, 'open');
    ws.send(JSON.stringify({ event: 'start', start: { streamId: 's1', callId: 'out-7' } }));
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ callId: 'phone-out-7', phone: '919775845587', outbound: true, ref: 'out-7', bridge: true });
    ws.close();
  });
});
