# Own-SIM phone bridge: plan

Goal: the AI calling agent answers and makes normal phone calls on Sayan's own mobile number,
with no number provider (no Vobiz, Plivo or Sarvam number). Volume is small: 2 to 5 lead calls a day.

Decided on 20 Dec 2026:
- Sayan accepted the TRAI risk (business calls from a normal 10-digit number can lead to
  disconnection and blacklisting). Do not raise it again.
- Phone type is not confirmed yet. It is most likely Android (realme). Build for Android first.
  If it turns out to be an iPhone, stop and ask before building the iPhone path.

## How it works

```
Caller <-> Sayan's Android phone <-> wire (audio) + USB (control) <-> Mac bridge (Rust)
       <-> wss://crm.shotlin.in/vobiz/stream <-> crm-voice (Sarvam ears + voice, Claude brain, CRM)
```

- A normal Android app cannot hear or speak into a SIM call, so the sound goes by wire:
  phone USB-C to 3.5 mm adapter -> TRRS splitter or USB sound card -> Mac.
- The Mac controls the phone with adb (dial, answer, hang up, read call state and caller number).
- The bridge speaks the same websocket protocol that Vobiz uses, so the server's existing
  `PhoneMedia` and the nginx `/vobiz/` route work as they are.

## Part 1: server (crm-voice), small changes

Files: `src/server/voice/phone.ts`, `src/server/voice/session.ts`, `src/voice/index.ts`.

1. Direction on the stream: accept `direction=outbound|inbound` on `/vobiz/stream` and pass
   `outbound` into `CallSession`, so an outbound call does not get the inbound greeting.
2. Wait for the other person on outbound calls: on Android the line is "off hook" while it is
   still ringing. When `line` is set and the call is outbound, hold the greeting until the first
   speech from STT (or until the bridge sends an `answered` event), with a 40 s give-up.
3. Control socket for dialing: new websocket `/vobiz/bridge?key=...` that the Mac bridge keeps open.
   The server sends `{ "event": "dial", "phone": "+91...", "note": "..." }`; the bridge replies
   `ringing`, `answered`, `busy`, `no_answer`, `ended`. Outbound AI calls (callback, founder alerts,
   `scripts/voice-call.ts`) go to the bridge when `AGENT_PHONE_LINE=bridge` and it is connected,
   otherwise they stay on WhatsApp as today.
4. Busy rule: one call at a time on the bridge. If a call is live, a dial request waits or falls back
   to WhatsApp.
5. Tests for the new parts (direction parsing, greeting hold, dial routing). Keep all existing tests passing.

Same key as today (`VOBIZ_WEBHOOK_KEY`); never print it or put it in code or logs.

## Part 2: Mac bridge (Rust), new folder `tools/phone-bridge/`

- Audio: `cpal` for the sound card input/output, 16 kHz mono L16, 20 ms frames.
  Resample if the card only does 48 kHz.
- Websocket: `tokio-tungstenite`, sends `start`, `media` (base64 L16), `stop`; plays `playAudio`,
  empties its buffer on `clearAudio`.
- Phone control: `adb` commands
  - dial: `adb shell am start -a android.intent.action.CALL -d tel:<number>`
  - answer: `adb shell input keyevent KEYCODE_CALL` (try `KEYCODE_HEADSETHOOK` if realme ignores it)
  - hang up: `adb shell input keyevent KEYCODE_ENDCALL`
  - state and caller number: poll `adb shell dumpsys telephony.registry` (mCallState, mCallIncomingNumber)
- Inbound: on ringing, wait a set time (default 3 rings, so Sayan can pick up himself), then answer
  and open the stream with `direction=inbound&phone=<caller>`.
- Outbound: keeps `/vobiz/bridge` open, dials on request, opens the stream with `direction=outbound`.
- Secret: reads the key from the macOS Keychain (`security find-generic-password`), never from a file in the repo.
- Runs with `caffeinate` so the Mac does not sleep; a launchd plist to start it at login.
- Simple log lines with no secrets and no audio.

## Part 3: first real test (needs Sayan)

Sayan does by hand: turn on USB debugging on the phone, plug in the cable and sound adapter,
add the key to the Keychain with the command the bridge prints.

1. `brew install android-platform-tools`, check `adb devices` shows the phone.
2. Audio check before the AI: dial Sayan's other number, record the Mac input, play a tone into the phone.
   Both sides must be clear. If not, fix the cable or card before anything else.
3. Test with `AGENT_VOICE=test` style limits: only `AGENT_VOICE_TEST_PHONES` may reach the AI.
4. Check on the first calls: echo or sidetone causing false interruptions, whether the caller number
   is visible, reply time (target 2 to 3 s now).

## Later (not in this build)

- Stream the voice while it is still being made (Sarvam TTS streaming) to bring replies toward 1.5 to 2 s.

## Deploy rules (same as the rest of the voice agent)

- Diff live files against local before overwriting; another session also edits this repo.
- Release copy pattern under `/opt/shotlin-crm/releases/`, restart only `crm-voice` for voice-only changes.
- Do not restart `crm-worker` close to a meeting ring.
- Do not commit unless Sayan asks.
