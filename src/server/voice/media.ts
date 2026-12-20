import { randomInt } from 'node:crypto';
import { MediaStreamTrack, RTCPeerConnection, RtpHeader, RtpPacket, useOPUS as opusCodec } from 'werift';
import { FRAME_SAMPLES, createOpus, downsample48to16 } from './audio';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// One audio leg of a WhatsApp call on our server: hears the caller and speaks back, 20 ms at a time.
export class CallMedia {
  readonly peer = new RTCPeerConnection({ codecs: { audio: [opusCodec()] } });
  private readonly outTrack = new MediaStreamTrack({ kind: 'audio' });
  private readonly opusIn = createOpus();
  private readonly opusOut = createOpus();
  private queue: { frame: Int16Array; sent?: () => void }[] = [];
  private paused = false;
  private timer: NodeJS.Timeout | null = null;
  private sequence = randomInt(0, 65_535);
  private timestamp = randomInt(0, 2 ** 31);
  private closed = false;
  /** Called with each 20 ms of caller audio at 16 kHz. */
  onAudio: (pcm16: Int16Array) => void = () => undefined;
  // Each 20 ms frame we actually sent (48 kHz), for the call recording.
  onPlayed: (frame48: Int16Array) => void = () => undefined;
  /** Called when the queued speech has all been played. */
  onIdle: () => void = () => undefined;

  constructor() {
    const transceiver = this.peer.addTransceiver(this.outTrack, { direction: 'sendrecv' });
    transceiver.onTrack.subscribe((track) => {
      track.onReceiveRtp.subscribe((rtp) => {
        if (this.closed || !rtp.payload.length) return;
        try {
          this.onAudio(downsample48to16(this.opusIn.decode(rtp.payload)));
        } catch {
          // A damaged packet is skipped; the next one carries on.
        }
      });
    });
  }

  // Answers the caller's offer. The answer is returned only after our network addresses are in it.
  async answer(offerSdp: string) {
    await this.peer.setRemoteDescription({ type: 'offer', sdp: offerSdp });
    await this.peer.setLocalDescription(await this.peer.createAnswer());
    for (let i = 0; i < 20 && this.peer.iceGatheringState !== 'complete'; i += 1) await wait(100);
    const sdp = this.peer.localDescription?.sdp;
    if (!sdp) throw new Error('Could not prepare the call audio');
    return sdp;
  }

  // For tests and our own outbound rings: the side that offers.
  async offer() {
    await this.peer.setLocalDescription(await this.peer.createOffer());
    for (let i = 0; i < 20 && this.peer.iceGatheringState !== 'complete'; i += 1) await wait(100);
    return this.peer.localDescription?.sdp ?? '';
  }

  get speaking() {
    return this.queue.length > 0;
  }

  // Queues speech (48 kHz frames) to play after what is already queued.
  play(frames: Int16Array[], sent?: () => void) {
    for (const frame of frames) this.queue.push({ frame, sent });
    this.start();
  }

  // Keep buffered speech for a possible false interruption.
  pause(paused: boolean) {
    this.paused = paused;
    if (!paused && this.queue.length) this.start();
  }

  // Stops talking at once, for when the caller interrupts.
  stopSpeaking() {
    this.paused = false;
    this.queue = [];
  }

  private start() {
    if (this.timer || this.closed) return;
    let next = Date.now();
    const tick = () => {
      if (this.closed) return;
      if (this.paused) { this.timer = null; return; }
      const packet = this.queue.shift();
      if (packet) {
        const { frame } = packet;
        const payload = this.opusOut.encode(frame);
        const header = new RtpHeader({ payloadType: 111, sequenceNumber: this.sequence, timestamp: this.timestamp, marker: false });
        this.outTrack.writeRtp(new RtpPacket(header, payload));
        this.onPlayed(frame);
        packet.sent?.();
        this.sequence = (this.sequence + 1) % 65_536;
        this.timestamp = (this.timestamp + FRAME_SAMPLES) % 2 ** 32;
      }
      if (!this.queue.length) {
        this.timer = null;
        this.onIdle();
        return;
      }
      // Keep a steady 20 ms beat even if one tick ran late.
      next += 20;
      this.timer = setTimeout(tick, Math.max(0, next - Date.now()));
    };
    this.timer = setTimeout(tick, 0);
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.queue = [];
    await this.peer.close().catch(() => undefined);
    this.opusIn.close();
    this.opusOut.close();
  }
}
