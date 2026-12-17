'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import { useToast } from '../ui/Toast';
import { isMicError, micErrorMessage } from '../../lib/mic';

type Ringing = { id: string; leadId: string | null; name: string; phone: string; sdpOffer: string | null };
type Target = { leadId: string; name: string; phone: string };

// Any screen can start a call with: window.dispatchEvent(new CustomEvent('wa-call-start', { detail: { leadId, name, phone } }))
export const CALL_START_EVENT = 'wa-call-start';

const STUN = [{ urls: 'stun:stun.l.google.com:19302' }];

async function waitForIce(pc: RTCPeerConnection) {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    const done = () => {
      if (pc.iceGatheringState === 'complete') {
        pc.removeEventListener('icegatheringstatechange', done);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', done);
    setTimeout(resolve, 4000);
  });
}

async function callAction(id: string, action: 'preaccept' | 'accept' | 'reject' | 'terminate', sdp?: string) {
  const response = await fetch(`/api/calls/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, sdp }),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(payload.error ?? 'The call action failed');
  }
}

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

// Rings when someone calls the business WhatsApp number, lets you answer in the browser, and flags missed calls.
export function CallManager() {
  const { notify } = useToast();
  const [incoming, setIncoming] = useState<Ringing | null>(null);
  const [active, setActive] = useState<{ id: string; name: string; phone: string; phase: 'calling' | 'live' } | null>(null);
  const [ask, setAsk] = useState<(Target & { windowOpen: boolean }) | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const activeRef = useRef<typeof active>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ringTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringContext = useRef<AudioContext | null>(null);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const stopRing = useCallback(() => {
    if (ringTimer.current) clearInterval(ringTimer.current);
    ringTimer.current = null;
    document.title = document.title.replace(/^📞 /, '');
  }, []);

  const startRing = useCallback((who: string) => {
    if (ringTimer.current) return;
    let flash = false;
    const beep = () => {
      try {
        ringContext.current ??= new AudioContext();
        const context = ringContext.current;
        void context.resume();
        for (const [offset, freq] of [[0, 440], [0.5, 480]] as const) {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.frequency.value = freq;
          gain.gain.value = 0.08;
          oscillator.connect(gain).connect(context.destination);
          oscillator.start(context.currentTime + offset);
          oscillator.stop(context.currentTime + offset + 0.35);
        }
      } catch {
        // Browsers block sound until the page has been clicked once; the banner still shows.
      }
      flash = !flash;
      document.title = flash ? `📞 ${who} is calling` : document.title.replace(/^📞 .*? is calling$/, 'Shotlin CRM');
    };
    beep();
    ringTimer.current = setInterval(beep, 1800);
  }, []);

  const cleanup = useCallback(() => {
    pcRef.current?.close();
    pcRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (audioRef.current) audioRef.current.srcObject = null;
    setActive(null);
    setMuted(false);
    setSeconds(0);
    setConnecting(false);
  }, []);

  const refreshRinging = useCallback(async () => {
    try {
      const response = await fetch('/api/calls/active', { cache: 'no-store' });
      if (!response.ok) return;
      const { calls } = (await response.json()) as { calls: Ringing[] };
      if (activeRef.current) return;
      const next = calls[0] ?? null;
      setIncoming((previous) => (previous?.id === next?.id ? previous : next));
    } catch {
      // Network blips are retried by the next poll.
    }
  }, []);

  // Live events plus a slow poll as a safety net.
  useEffect(() => {
    void refreshRinging();
    const poll = setInterval(() => void refreshRinging(), 5000);
    const events = new EventSource('/api/events');
    events.onmessage = (message) => {
      let event: { type?: string; entityId?: string | null } = {};
      try {
        event = JSON.parse(message.data);
      } catch {
        return;
      }
      if (event.type === 'call.incoming') void refreshRinging();
      if (event.type === 'call.ended') {
        if (activeRef.current?.id === event.entityId) cleanup();
        void refreshRinging();
        void fetch('/api/calls', { cache: 'no-store' })
          .then((response) => response.json())
          .then((payload: { calls: { id: string; name: string; phone: string; status: string }[] }) => {
            const call = payload.calls.find((item) => item.id === event.entityId);
            if (call?.status === 'missed') {
              const who = call.name || call.phone;
              notify(`Missed WhatsApp call from ${who}`);
              if ('Notification' in window && Notification.permission === 'granted') {
                new Notification('Missed WhatsApp call', { body: `${who} called you but you could not answer.` });
              }
            }
          })
          .catch(() => undefined);
      }
    };
    const askPermission = () => {
      if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
      window.removeEventListener('click', askPermission);
    };
    window.addEventListener('click', askPermission);
    return () => {
      clearInterval(poll);
      events.close();
      window.removeEventListener('click', askPermission);
    };
  }, [cleanup, notify, refreshRinging]);

  useEffect(() => {
    if (incoming) {
      startRing(incoming.name || incoming.phone);
      if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
        new Notification('Incoming WhatsApp call', { body: `${incoming.name || incoming.phone} is calling` });
      }
    } else {
      stopRing();
    }
    return stopRing;
  }, [incoming, startRing, stopRing]);

  useEffect(() => {
    if (active?.phase !== 'live') return;
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [active?.phase]);

  async function answer() {
    if (!incoming?.sdpOffer || connecting) return;
    const call = incoming;
    setConnecting(true);
    stopRing();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const pc = new RTCPeerConnection({ iceServers: STUN });
      pcRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.ontrack = (event) => {
        if (audioRef.current) {
          audioRef.current.srcObject = event.streams[0] ?? new MediaStream([event.track]);
          void audioRef.current.play().catch(() => undefined);
        }
      };
      await pc.setRemoteDescription({ type: 'offer', sdp: call.sdpOffer as string });
      await pc.setLocalDescription(await pc.createAnswer());
      await waitForIce(pc);
      const sdp = pc.localDescription?.sdp;
      if (!sdp) throw new Error('Could not prepare the audio connection');
      await callAction(call.id, 'preaccept', sdp);
      await new Promise<void>((resolve) => {
        if (pc.connectionState === 'connected') return resolve();
        const done = () => {
          if (pc.connectionState === 'connected') {
            pc.removeEventListener('connectionstatechange', done);
            resolve();
          }
        };
        pc.addEventListener('connectionstatechange', done);
        setTimeout(resolve, 8000);
      });
      await callAction(call.id, 'accept', sdp);
      setIncoming(null);
      setActive({ id: call.id, name: call.name, phone: call.phone, phase: 'live' });
    } catch (error) {
      notify(isMicError(error) ? micErrorMessage(error) : error instanceof Error ? error.message : 'Could not answer the call');
      cleanup();
      void refreshRinging();
    } finally {
      setConnecting(false);
    }
  }

  async function post(url: string, body: object) {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const payload = (await response.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
    if (!response.ok) throw new Error(payload.error ?? `The request failed (${response.status}). Please try again.`);
    return payload;
  }

  // Dial the customer: build the audio offer in the browser, send it to Meta, then wait for their answer.
  async function dial(target: Target) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const pc = new RTCPeerConnection({ iceServers: STUN });
      pcRef.current = pc;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      pc.ontrack = (event) => {
        if (audioRef.current) {
          audioRef.current.srcObject = event.streams[0] ?? new MediaStream([event.track]);
          void audioRef.current.play().catch(() => undefined);
        }
      };
      await pc.setLocalDescription(await pc.createOffer());
      await waitForIce(pc);
      const sdp = pc.localDescription?.sdp;
      if (!sdp) throw new Error('Could not prepare the audio connection');
      const { callId } = (await post('/api/calls/outbound', { leadId: target.leadId, mode: 'start', sdp })) as { callId: string };
      setActive({ id: callId, name: target.name, phone: target.phone, phase: 'calling' });
      let remoteSet = false;
      for (let attempt = 0; attempt < 60 && pcRef.current === pc; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const response = await fetch(`/api/calls/${encodeURIComponent(callId)}`, { cache: 'no-store' });
        if (!response.ok) continue;
        const state = (await response.json()) as { status: string; sdp: string | null; ended: boolean };
        if (state.sdp && !remoteSet) {
          remoteSet = true;
          await pc.setRemoteDescription({ type: 'answer', sdp: state.sdp });
        }
        if (state.status === 'answered') setActive((current) => (current?.id === callId ? { ...current, phase: 'live' } : current));
        if (state.ended || ['declined', 'no_answer', 'completed', 'missed'].includes(state.status)) {
          if (state.status === 'declined') notify(`${target.name || target.phone} declined the call`);
          else if (state.status === 'no_answer' || state.status === 'missed') notify(`${target.name || target.phone} did not answer`);
          cleanup();
          return;
        }
      }
      if (pcRef.current === pc) {
        await callAction(callId, 'terminate').catch(() => undefined);
        notify(`${target.name || target.phone} did not answer`);
        cleanup();
      }
    } catch (error) {
      notify(isMicError(error) ? micErrorMessage(error) : error instanceof Error ? error.message : 'Could not place the call');
      cleanup();
    }
  }

  async function startCall(target: Target) {
    if (active || incoming) {
      notify('Finish the current call first');
      return;
    }
    if (!target.phone.replace(/\D/g, '')) {
      notify('This contact has no phone number');
      return;
    }
    try {
      const check = (await post('/api/calls/outbound', { leadId: target.leadId, mode: 'check' })) as { canCall: boolean; windowOpen: boolean };
      if (check.canCall) await dial(target);
      else setAsk({ ...target, windowOpen: check.windowOpen });
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not check call permission');
    }
  }

  async function sendPermissionRequest() {
    if (!ask) return;
    try {
      await post('/api/calls/outbound', { leadId: ask.leadId, mode: 'request' });
      notify(`Permission request sent to ${ask.name || ask.phone}. When they accept, press Call again.`);
      setAsk(null);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not send the request');
    }
  }

  useEffect(() => {
    const listener = (event: Event) => void startCall((event as CustomEvent<Target>).detail);
    window.addEventListener(CALL_START_EVENT, listener);
    return () => window.removeEventListener(CALL_START_EVENT, listener);
    // startCall reads the latest state each render; re-binding on change keeps it current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, incoming]);

  async function decline() {
    if (!incoming) return;
    const id = incoming.id;
    setIncoming(null);
    stopRing();
    await callAction(id, 'reject').catch(() => undefined);
  }

  async function hangUp() {
    if (!active) return;
    const id = active.id;
    cleanup();
    await callAction(id, 'terminate').catch(() => undefined);
  }

  function toggleMute() {
    const next = !muted;
    streamRef.current?.getAudioTracks().forEach((track) => (track.enabled = !next));
    setMuted(next);
  }

  return (
    <>
      <audio ref={audioRef} autoPlay />
      {incoming ? (
        <div className="call-card ringing" role="alertdialog" aria-label="Incoming WhatsApp call">
          <div className="call-who">
            <span className="call-pulse" aria-hidden="true" />
            <div>
              <strong>{incoming.name || incoming.phone}</strong>
              <small>WhatsApp call · {incoming.phone}</small>
            </div>
          </div>
          <div className="call-actions">
            <button type="button" className="call-btn decline" onClick={() => void decline()} aria-label="Decline call">
              <PhoneOff size={20} />
            </button>
            <button type="button" className="call-btn answer" onClick={() => void answer()} disabled={connecting} aria-label="Answer call">
              <Phone size={20} />
            </button>
          </div>
        </div>
      ) : null}
      {ask ? (
        <div className="call-card ringing" role="dialog" aria-label="Ask permission to call">
          <div className="call-who">
            <div>
              <strong>{ask.name || ask.phone} has not allowed calls yet</strong>
              <small>
                {ask.windowOpen
                  ? 'WhatsApp needs their permission first. Send a request in the chat?'
                  : 'WhatsApp needs their permission first. The 24-hour chat window is closed, so send a template message first.'}
              </small>
            </div>
          </div>
          <div className="call-actions">
            <button type="button" className="call-btn" onClick={() => setAsk(null)} aria-label="Cancel">
              <PhoneOff size={20} />
            </button>
            {ask.windowOpen ? (
              <button type="button" className="call-btn answer" onClick={() => void sendPermissionRequest()} aria-label="Send permission request">
                <Phone size={20} />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {active ? (
        <div className="call-card live" role="status" aria-label="WhatsApp call in progress">
          <div className="call-who">
            <div>
              <strong>{active.name || active.phone}</strong>
              <small>{active.phase === 'calling' ? 'Calling…' : `On call · ${clock(seconds)}`}</small>
            </div>
          </div>
          <div className="call-actions">
            <button type="button" className="call-btn" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
              {muted ? <MicOff size={20} /> : <Mic size={20} />}
            </button>
            <button type="button" className="call-btn decline" onClick={() => void hangUp()} aria-label="End call">
              <PhoneOff size={20} />
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
