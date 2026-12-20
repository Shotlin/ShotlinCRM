# AI calling agent: status and next steps (19 Dec 2026)

## Goal
An AI sales agent that answers inbound WhatsApp calls to +91 70745 02635 in Hindi/Hinglish. It uses the
same knowledge and customer memory as the WhatsApp agent. During the call it sends demos on WhatsApp,
books founder meetings and asks founders for custom prices. After the call it saves the transcript and a
brief, and alerts the founders when the caller is serious.
Later, not now: Vobiz phone number (SIP), proposal automation, Sarvam 105B for WhatsApp chat.

Plans for the user: artifacts "Shotlin calling agent proposal" and "Shotlin super brain plan"
(docs/calling-agent-proposal.html, docs/super-brain-plan.html).

## Architecture (built, not deployed)
Caller (WhatsApp call) → Meta webhook (crm-web) → Redis channel `shotlin:voice:incoming`
→ voice service `src/voice/index.ts` (planned systemd unit `crm-voice`, separate so deploys never cut calls)
→ `CallSession`:
- werift WebRTC peer answers Meta's SDP offer with `pre_accept` then `accept`.
- Caller audio: Opus 48 kHz → 16 kHz → Sarvam realtime speech to text (Sarvam's own VAD).
- Final text → Claude (`CALL_MODEL`, default `claude-haiku-5-5`, thinking off, effort low), streamed.
- Each sentence → price guard → Sarvam Bulbul text to speech (REST, 24 kHz WAV) → 48 kHz → Opus → RTP every 20 ms.
- Barge-in: caller speech start stops playback and aborts the turn.
- Timers: quiet nudge at 12 s, then goodbye. Maximum call 15 minutes. Hangup detection.
- Tools: `send_on_whatsapp`, `book_call`, `ask_founder_price`, `end_call`.
- After the call: lead note `voice-<callId>` (summary, facts, transcript). If serious: tags `ai:ready` and
  `ai:handover`, plus `briefFounders`.

## Files
| File | What |
|---|---|
| src/server/voice/audio.ts (+ audio.test.ts, passing) | Opus codec (opusscript), resampling, frames, WAV reader, sentence splitter |
| src/server/voice/media.ts | `CallMedia`: werift peer, decode in, paced encode out, stopSpeaking |
| scripts/voice-loopback.ts | Two local peers exchanging audio. PASSED: both heard 2000 ms |
| src/server/voice/sarvam.ts | `SarvamListener` (wss://api.sarvam.ai/speech-to-text-realtime/ws) and `speak()` (POST /text-to-speech) |
| src/server/voice/brain.ts | Claude streaming plus tools, and `summarise()` |
| docs/ai-brain/call.md | Spoken-call rules and playbook, prepended to agent.md |
| src/server/voice/memory.ts | findOrCreateCaller, contextPack (chat, brief, notes, meeting, quotes), runTool, saveCall |
| src/server/voice/session.ts | `CallSession` that ties it all together |
| src/server/voice/channel.ts | `VOICE_CHANNEL`, `offerCallToAgent()` |
| src/voice/index.ts | Service entry. `AGENT_VOICE` off/test/on, `AGENT_VOICE_TEST_PHONES`, Redis claim, concurrency limit |
| src/app/api/webhooks/whatsapp/route.ts | Now calls `offerCallToAgent` after `recordIncomingCall` (inbound only) |
| package.json | Added `@anthropic-ai/sdk` 1.23.0, `opusscript` 0.1.1, `ws` 8.22.0 |

## Left to do, in order
1. Fix the type and lint errors:
   - `npm i -D @types/ws`, which also types the `raw`, `error`, `code` and `reason` parameters in sarvam.ts.
   - In media.ts, rename the `useOPUS` import to `useOPUS as opusCodec`. The lint rule rules-of-hooks flags `useOPUS`.
   - Then run tsc, eslint, vitest and `npx tsx scripts/voice-loopback.ts`.
2. Sarvam key. The user sets it, never in chat:
   `ssh -t root@200.234.44.216 'read -rsp "Sarvam key: " K; echo; printf "\nSARVAM_API_KEY=%s\n" "$K" >> /opt/shotlin-crm/.env; unset K; echo saved'`
   Check only that it exists: `grep -c '^SARVAM_API_KEY=.' /opt/shotlin-crm/.env`.
3. Offline Sarvam test on the server (sends nothing to customers):
   - Synthesize a Hindi line with `speak()`, then feed it into `SarvamListener` and check the transcript.
   - Check which voices are valid. The default `bulbul:v3` `shubh` is a v3 voice; bulbul:v4-flash uses other names.
   - Check how "₹3,000", "GST" and "FullMart" are pronounced.
   - Time each step: end of speech → first audio should be ≤ 1.2 s.
4. Deploy using the usual release pattern (copy the release, untar, chown, npm install inside the release for
   the new packages, web build because the webhook changed, switch the symlink, restart crm-web).
   Add a systemd unit `crm-voice` copied from crm-worker with
   `ExecStart=/opt/node24/bin/node node_modules/tsx/dist/cli.mjs src/voice/index.ts`.
   Settings in .env: `AGENT_VOICE=test`, `AGENT_VOICE_TEST_PHONES=+919775845587`.
5. Live test: Sayan WhatsApp-calls the business number from +91 97758 45587.
   - Watch `journalctl -u crm-voice`.
   - Check note `voice-<callId>` on his lead.
   - Then set `AGENT_VOICE=on`.

## Rules to keep
- Never handle keys or passwords in chat. Only touch CRM services on the shared server (opsMedia, Postiz and
  Bakaloo are separate).
- Don't restart crm-worker within about 8 minutes of a meeting ring.
- Founders' own numbers reach the AI only when they are on the test list.
- The CRM migrations table records only up to migration 18. Apply new SQL by hand. This build needs no migration.

## Update 20 Dec
Deployed: web, worker and the new `crm-voice` service (AGENT_VOICE=off, tester +919775845587). Outbound added
(`scripts/voice-call.ts <phone>`); server check script `scripts/voice-check.ts`. Call brain tested on the server:
Haiku 5.5, about 0.75 s to first words, prices correct after adding a price card to call.md.
Left: a valid SARVAM_API_KEY (the first save stored the ssh command by mistake and was removed), run voice-check,
set AGENT_VOICE=test, restart crm-voice, run voice-call.ts for Sayan.

## Update 20 Dec (later)
Founder calls: casual mode (docs/ai-brain/call-founder.md) and proposals via prepare_proposal -> spoken yes -> send_prepared_proposal (src/server/voice/confirm.ts, uses agent/intro.ts sendProposalTo). Call prices follow the new rule (₹5,000/month both). Dry run only; no proposal sent from a real call yet.

## Update 20 Dec (evening)
AGENT_VOICE=on for customers. "call me" / call-permission tap -> src/server/voice/callback.ts (9-22 IST) places the AI call. Customers can get their own proposal on the call after a spoken yes (link = signing page). Not yet tested with a real customer. Next: payment link (UPI ID or Razorpay, user to choose), receipt, then the Vobiz phone line.

## Update 20 Dec (payments)
Payment claim flow live: screenshot/"paid" after a payment message -> founders get "#P<id>" on WhatsApp + AI call -> "#P<id> yes <amount>" -> billing details asked -> GST advance invoice (ADV) with PDF sent. src/server/payments/claim.ts, table payment_claims (0030). Tested end to end on a temporary DB copy; AI founder call not yet tried live. Souvik (1930) has no call permission.

## Update 20 Dec (phone)
Vobiz phone line built and deployed: crm-voice listens on 127.0.0.1:3205, nginx /vobiz/ on crm.shotlin.in, VOBIZ_WEBHOOK_KEY in .env. src/server/voice/phone.ts. Fake call test passed (greeting + reply, ~2 s). Vobiz account KYC done; needs funds, a number, and a Voice Application with Answer URL https://crm.shotlin.in/vobiz/answer?key=<VOBIZ_WEBHOOK_KEY>. nginx backup /root/crm.shotlin.in.conf.before-vobiz. Outbound phone calls not built.

## Update 20 Dec (own-SIM phone bridge)
Plan: docs/ai-brain/phone-bridge-plan.md. Server part deployed (release bridge.1797763298, only crm-voice restarted;
previous release phone.1797761024 kept for rollback). AGENT_PHONE_LINE is NOT set, so live calls are unchanged.
- src/server/voice/bridge.ts (+ bridge.test.ts): number normalising (10 digits -> 91...), stream params
  (direction, call=ref, via=bridge), GreetingHold (40 s), PhoneBridge (control socket, one call at a time, ping 25 s).
- phone.ts: /vobiz/bridge control socket (same VOBIZ_WEBHOOK_KEY), stream passes direction/ref; Vobiz answer adds direction.
- session.ts: outbound phone-line calls wait for the first words (or bridge "answered") before greeting; 40 s -> "not answered"
  + missed-call WhatsApp line (never to founders). sendMissedCallNote exported.
- index.ts: outbound requests go to the bridge when AGENT_PHONE_LINE=bridge and it is connected and free; bridge "busy" or a
  dial that never rang -> WhatsApp; rang but no answer -> missed-call line (no second call). Ringing calls on the phone:
  the server answers take/leave with the AGENT_VOICE rules (Vobiz inbound now uses the same rule, so founders need the test list).
- Checked live: wrong key refused, bridge socket opens through nginx, hidden number -> "leave". Tests 312 pass, eslint clean;
  tsc errors only in tmp/digidab and tmp/mobile-gallery (another session's scratch files).
- Mac bridge: tools/phone-bridge (Rust; README has build, --audio-test, launchd). Builds with cargo build --release, 4 unit tests.
  Not tried with real hardware yet.
Next: Sayan does the sound check (--audio-test), then a test call with AGENT_VOICE_TEST_PHONES only. Watch for: caller tunes
and operator messages ("number not answering") being heard as speech and releasing the greeting early; echo/sidetone causing
false barge-in; whether the caller number shows on his realme (registry or dumpsys telecom); whether the phone reports the
precise call state (gives a real "answered" signal); KEYCODE_CALL vs KEYCODE_HEADSETHOOK for answering.

## Update 20 Dec (phone sound over USB)
No audio cables needed on Sayan's phone (vivo I2217, Android 16, not realme). Live call test passed: beep heard by the
other side, their voice recorded. tools/phone-bridge/android/CallAudio.java (runs via adb app_process, uses
getCallUplinkInjectionAudioTrack / getCallDownlinkExtractionAudioRecord) + src/usb.rs; USB sound is now the default.
Bridge answers no incoming call unless --only <number> or --answer-all (it is his personal phone, server AGENT_VOICE=on).
Outbound waits for the phone's real "answered" state. Built, not yet run end to end with the server: needs the Keychain key.
To check: caller number visible on Android 16, phone mic mute works, dialling with screen locked, default call SIM set.

## Streaming changes in the workspace

The following supersedes the original call pipeline above. Deployment and live latency are unverified.

- WhatsApp audio arrives in 20 ms frames. The echo filter compares each frame against up to 800 ms of outgoing audio. The foreground filter tracks relative level and room noise. Neither identifies the caller by voice. Loud nearby conversations can still get through.
- Sarvam realtime uses fast partials, code-mixed finals and voice activity detection. Partials can pause playback. Only a final with at least 100 ms of local foreground evidence can become a caller turn. An unfinished phrase gets a 480 ms continuation window. A silent line ends after 30 seconds without generating a sales response.
- Sarvam chat streams by default with Claude fallback before the first word. Each checked phrase goes to Bulbul HTTP streaming at 24 kHz. The next phrase can start synthesis concurrently. WAV fallback is permitted only before the first packet of a phrase. WhatsApp records sent frames, while the phone bridge only knows what was handed to the provider.
- Document sends require a spoken question naming the document followed by an explicit send instruction. Do not use an acknowledgement as authorization. A change of vendor or modules requires a fresh proposal readback.
- Current defaults are CALL_MIN_RMS=115, CALL_VAD_THRESHOLD=0.55, CALL_MIN_SPEECH_MS=200, CALL_SILENCE_MS=340, CALL_BARGE_MS=220, CALL_STT_MODE=codemix, CALL_PACE=1.08 and CALL_TTS_TEMPERATURE=0.65. Check existing environment overrides. Test quiet speakers before raising either threshold.
- Run `npm test -- src/server/voice` and `npx tsx scripts/voice-loopback.ts` locally. With provider credentials, `npx tsx scripts/voice-check.ts` sends synthetic speech through recognition, chat and synthesis. It places no call. It uses provider credits.
- On an authorized test call, try silence, a fan, distant conversation, a brief “जी” over the agent, a correction, a long Hindi/English request and a refusal after a proposal readback. Check the CRM transcript against the recording. Compare the quality log fields voiceToFinalMsMedian, brainFirstWordMsMedian, finalToAudioMsMedian and voiceToAudioMsMedian. These measure server events, excluding the handset's playback buffer.
