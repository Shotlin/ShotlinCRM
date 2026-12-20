# Shotlin phone bridge

> **This phone uses USB sound.** The wiring, Wi-Fi debugging, "calls you answer go to the cable" and Mac
> microphone notes below apply only to cable mode.

Lets the CRM's AI calling agent answer and make normal calls on Sayan's own Android phone.

```
Caller <-> Android phone <-> sound adapter (audio) + USB cable (control) <-> this Mac
       <-> wss://crm.shotlin.in/vobiz/bridge (control) and /vobiz/stream (call audio) <-> crm-voice
```

- Cable sound (only if USB sound fails; must cross over): phone headset jack -> CTIA TRRS splitter (headphone + mic plugs) ->
  phone headphone -> USB sound card mic-in, and sound card out -> phone mic. USB sound card on the Mac.
  16 kHz mono L16, 20 ms frames.
- Control: `adb` (dial, answer, hang up, read call state and caller number).
  - Phone has a 3.5 mm jack: sound by the jack, USB cable for adb (and charging). Best.
  - No jack: the audio dongle takes the USB-C port, so use Wireless debugging for adb
    (Developer options -> Wireless debugging -> `adb pair`, then `adb connect`). The phone will not charge.
- vivo: set a default SIM for calls (else a "which SIM?" box stops every dial); if answer or
  hang-up does nothing, look for "Disable permission monitoring" in Developer options and turn it on.
- While the cable is in, calls you answer yourself also go to the cable: tap Speaker, or unplug.
- Key: macOS Keychain, service `shotlin-phone-bridge`, account `bridge`. Never in a file, never printed.

## Sound over USB (default, no cables)

Tested on 20 Dec 2026 with a vivo I2217 (Android 16): a beep reached the other person and their voice was
recorded, with only the USB cable. The bridge copies `android/callaudio.jar` to the phone and runs it through
`adb` for the length of each call (nothing is installed). Rebuild the jar with `sh android/build.sh`.

Sound check: make a call from the phone, have the other person answer, then

```bash
./target/release/phone-bridge --audio-test
```

Run (the AI answers only the listed callers; with no `--only` it answers nobody):

```bash
./target/release/phone-bridge --only 9XXXXXXXXX
```

The audio cable setup below is only for a phone where USB sound does not work (`--input` / `--output`).

## Save the key (once)

Copies the key from the server straight to the clipboard (nothing is shown), saves it, then clears the clipboard:

```bash
ssh root@200.234.44.216 "sed -n 's/^VOBIZ_WEBHOOK_KEY=//p' /opt/shotlin-crm/.env" | tr -d '"\047\r\n' | pbcopy
security add-generic-password -U -s shotlin-phone-bridge -a bridge -w
pbcopy < /dev/null
```

The middle command asks for the key twice: press Cmd+V, Enter, Cmd+V, Enter.

## Build

```bash
cargo build --release
```

The program is `target/release/phone-bridge`.

## First check (sound only)

The test does not dial. First call your other number from the phone by hand and answer it.
Then run it from Terminal, so macOS asks for microphone permission for Terminal. Always name the sound card,
or the test uses the MacBook's own mic and speakers and proves nothing:

```bash
./target/release/phone-bridge --list-devices
./target/release/phone-bridge --audio-test --input "USB" --output "USB" --volume 0.3
```

It plays a beep into the phone for 3 s, then records the phone for 8 s, shows the level, and saves
`phone-bridge-audio-test.wav`. Start with low volume (`--volume 0.3`): Mac output into the phone's
microphone input is easily too loud.

## Run

```bash
./target/release/phone-bridge --input "USB" --output "USB" --volume 0.3
```

On the first run, "Connected to the CRM." should stay for more than a minute without "Lost the CRM connection".

- Inbound: when the phone rings, the server decides (same rules as AGENT_VOICE / AGENT_VOICE_TEST_PHONES).
  If the AI should take it, the bridge waits `--answer-after` seconds (default 15, about 3 rings) so you can
  pick up yourself. If you pick up first, the AI stays out. Hidden numbers are always left for you.
- Outbound: on the server, `AGENT_PHONE_LINE=bridge` in `/opt/shotlin-crm/.env` and restart crm-voice.
  Calls the AI places then go out on the phone while the bridge is connected and free; otherwise WhatsApp.
- One call at a time. If you are on the phone yourself, the AI does not dial (the server uses WhatsApp).

## Start at login (after the sound check works)

```bash
BIN="$PWD/target/release/phone-bridge"
sed -e "s#__BIN__#$BIN#" -e "s#__HOME__#$HOME#" launchd/in.shotlin.phone-bridge.plist > ~/Library/LaunchAgents/in.shotlin.phone-bridge.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/in.shotlin.phone-bridge.plist
tail -f ~/Library/Logs/shotlin-phone-bridge.log
```

Stop it: `launchctl bootout gui/$(id -u)/in.shotlin.phone-bridge`.
macOS may need microphone permission for the program itself when started this way; if the log shows
calls but the AI hears nothing, run it once from Terminal and allow the microphone.
Keep the MacBook lid open and on power (`caffeinate` stops idle sleep, not lid sleep).

## Control messages

Server -> bridge: `dial {ref, phone}`, `cancel {ref}`, `take {ref}`, `leave {ref}`.
Bridge -> server: `hello`, `incoming {ref, phone}`, `ringing`, `answered`, `no_answer`, `ended`, `busy` (nothing dialled).
The call audio opens `/vobiz/stream?direction=inbound|outbound&phone=..&call=<ref>&via=bridge` and sends
`start`, `media`, `stop` like Vobiz; it plays `playAudio` and empties its buffer on `clearAudio`.
On a call it places, the server waits for the other person's first words (or `answered`) before greeting,
and gives up after 40 s.
