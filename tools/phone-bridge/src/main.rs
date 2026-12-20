//! Shotlin phone bridge: lets the CRM's AI calling agent use Sayan's own Android phone as a phone line.
//!
//! Phone <-> sound adapter <-> this Mac <-> wss://crm.shotlin.in/vobiz/{bridge,stream} <-> crm-voice
//!
//! Run `phone-bridge --help` for options. The server key is read from the macOS Keychain and is never
//! printed or logged.

mod adb;
mod audio;
mod usb;

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use anyhow::{anyhow, Context, Result};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::sync::{mpsc, oneshot};
use tokio_tungstenite::{connect_async, tungstenite::Message};

use adb::{Adb, Line};
use audio::{Audio, Player, Tap, RATE};

const KEYCHAIN_SERVICE: &str = "shotlin-phone-bridge";
const KEYCHAIN_ACCOUNT: &str = "bridge";

struct Args {
    server: String,
    input: Option<String>,
    output: Option<String>,
    adb: Option<String>,
    answer_after: u64,
    volume: f32,
    audio_test: bool,
    list_devices: bool,
    /// Callers the AI may answer (last 10 digits). Nobody unless listed or --answer-all.
    only: Vec<String>,
    answer_all: bool,
}

const HELP: &str = "Shotlin phone bridge

USAGE: phone-bridge [OPTIONS]

  --only <number>       Let the AI answer calls from this number (can be given more than once)
  --answer-all          Let the AI answer every caller. Without --only or this, it answers nobody
  --audio-test          Sound check, during a call: beep to the other person, record them for 8 s
  --input <name>        Use a sound card and cables instead of USB sound (part of the device name)
  --output <name>       Same, for the output
  --list-devices        Show the sound devices on this Mac
  --volume <0.0-1.0>    Loudness of the AI voice into the phone. Default 0.5
  --answer-after <sec>  Wait this long before the AI answers a call, so you can pick up first. Default 15
  --server <url>        Default wss://crm.shotlin.in
  --adb <path>          Path to adb, if it is not found by itself

The key is read from the macOS Keychain. Save it once with:
  security add-generic-password -s shotlin-phone-bridge -a bridge -w
(it asks for the key twice; nothing is shown while you paste)";

fn parse_args() -> Result<Args> {
    let mut args = Args {
        server: "wss://crm.shotlin.in".into(),
        input: None,
        output: None,
        adb: None,
        answer_after: 15,
        volume: 0.5,
        audio_test: false,
        list_devices: false,
        only: Vec::new(),
        answer_all: false,
    };
    let mut it = std::env::args().skip(1);
    while let Some(flag) = it.next() {
        let mut value = |name: &str| it.next().ok_or_else(|| anyhow!("{name} needs a value"));
        match flag.as_str() {
            "--audio-test" => args.audio_test = true,
            "--list-devices" => args.list_devices = true,
            "--answer-all" => args.answer_all = true,
            "--only" => {
                let number = last_ten(&value("--only")?);
                if number.len() != 10 {
                    return Err(anyhow!("--only takes a 10 digit phone number"));
                }
                args.only.push(number);
            }
            "--input" => args.input = Some(value("--input")?),
            "--output" => args.output = Some(value("--output")?),
            "--adb" => args.adb = Some(value("--adb")?),
            "--server" => args.server = value("--server")?.trim_end_matches('/').to_string(),
            "--answer-after" => args.answer_after = value("--answer-after")?.parse().context("--answer-after takes seconds")?,
            "--volume" => args.volume = value("--volume")?.parse::<f32>().context("--volume takes 0.0 to 1.0")?.clamp(0.0, 1.0),
            "-h" | "--help" => {
                println!("{HELP}");
                std::process::exit(0);
            }
            other => return Err(anyhow!("unknown option {other} (see --help)")),
        }
    }
    Ok(args)
}

/// Log line with India time. Never pass secrets, URLs or audio here.
fn log(message: impl AsRef<str>) {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) + 19_800;
    let day = secs % 86_400;
    println!("{:02}:{:02}:{:02} {}", day / 3600, day / 60 % 60, day % 60, message.as_ref());
}

/// Error text with the key removed, in case a library ever echoes the address.
fn clean(error: impl std::fmt::Display, key: &str) -> String {
    let text = error.to_string();
    if key.is_empty() { text } else { text.replace(key, "***") }
}

fn keychain_key() -> Result<String> {
    let out = std::process::Command::new("/usr/bin/security")
        .args(["find-generic-password", "-s", KEYCHAIN_SERVICE, "-a", KEYCHAIN_ACCOUNT, "-w"])
        .output()
        .context("cannot run the macOS security tool")?;
    let key = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if !out.status.success() || key.len() < 20 {
        return Err(anyhow!(
            "the server key is not in the Keychain yet. Save it once with:\n  security add-generic-password -s {KEYCHAIN_SERVICE} -a {KEYCHAIN_ACCOUNT} -w"
        ));
    }
    Ok(key)
}

fn encode(value: &str) -> String {
    value
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn last_ten(value: &str) -> String {
    let all = digits(value);
    all[all.len().saturating_sub(10)..].to_string()
}

fn say(message: &str) {
    log(message);
}

fn digits(value: &str) -> String {
    value.chars().filter(|c| c.is_ascii_digit()).collect()
}

fn now_ms() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
}

#[derive(Debug)]
enum Event {
    Server(Value),
    StreamClosed(String),
}

// ---------------------------------------------------------------- control socket

/// Keeps /vobiz/bridge open, reconnecting when it drops. Server messages go to `events`.
async fn control_link(server: String, key: String, mut outgoing: mpsc::Receiver<String>, events: mpsc::Sender<Event>) {
    let url = format!("{server}/vobiz/bridge?key={}", encode(&key));
    let mut wait = 2u64;
    loop {
        match connect_async(url.as_str()).await {
            Err(error) => log(format!("Cannot reach the CRM ({}). Trying again in {wait} s.", clean(error, &key))),
            Ok((socket, _)) => {
                log("Connected to the CRM.");
                wait = 2;
                let (mut write, mut read) = socket.split();
                let _ = write.send(Message::text(json!({ "event": "hello" }).to_string())).await;
                let mut ping = tokio::time::interval(Duration::from_secs(20));
                loop {
                    tokio::select! {
                        _ = ping.tick() => {
                            if write.send(Message::Ping(Vec::new().into())).await.is_err() { break; }
                        }
                        Some(text) = outgoing.recv() => {
                            if write.send(Message::text(text)).await.is_err() { break; }
                        }
                        message = read.next() => match message {
                            Some(Ok(Message::Text(text))) => {
                                if let Ok(value) = serde_json::from_str::<Value>(text.as_str()) {
                                    let _ = events.send(Event::Server(value)).await;
                                }
                            }
                            Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                            Some(Ok(_)) => {}
                        }
                    }
                }
                log("Lost the CRM connection.");
            }
        }
        tokio::time::sleep(Duration::from_secs(wait)).await;
        wait = (wait * 2).min(30);
    }
}

// ---------------------------------------------------------------- call audio stream

struct StreamHandle {
    id: String,
    stop: Option<oneshot::Sender<()>>,
}

impl StreamHandle {
    fn close(mut self) {
        if let Some(stop) = self.stop.take() {
            let _ = stop.send(());
        }
    }
}

struct Shared {
    server: String,
    key: String,
    tap: Tap,
    player: Arc<Mutex<Player>>,
    events: mpsc::Sender<Event>,
    /// adb, when the call sound goes over USB.
    usb: Option<std::path::PathBuf>,
}

/// One call's audio on /vobiz/stream, the same messages Vobiz uses.
fn open_stream(shared: &Shared, id: &str, outbound: bool, phone: &str) -> StreamHandle {
    let url = format!(
        "{}/vobiz/stream?key={}&direction={}&phone={}&call={}&via=bridge",
        shared.server,
        encode(&shared.key),
        if outbound { "outbound" } else { "inbound" },
        digits(phone),
        encode(id)
    );
    let (stop_tx, mut stop_rx) = oneshot::channel::<()>();
    let (key, tap, player, events, id_owned) = (shared.key.clone(), shared.tap.clone(), shared.player.clone(), shared.events.clone(), id.to_string());
    let usb = shared.usb.clone();
    tokio::spawn(async move {
        let id = id_owned;
        match connect_async(url.as_str()).await {
            Err(error) => log(format!("Could not open the call audio ({}).", clean(error, &key))),
            Ok((socket, _)) => {
                let (mut write, mut read) = socket.split();
                let start = json!({ "event": "start", "start": { "streamId": id, "callId": id } });
                let (frames_tx, mut frames) = mpsc::channel::<Vec<i16>>(100);
                if write.send(Message::text(start.to_string())).await.is_ok() {
                    if let Ok(mut t) = tap.lock() {
                        *t = Some(frames_tx);
                    }
                    let mut phone = None;
                    let mut usable = true;
                    if let Some(adb) = &usb {
                        match usb::start(adb, tap.clone(), player.clone(), Arc::new(Mutex::new(0.0)), say).await {
                            Ok(sound) => phone = Some(sound),
                            Err(error) => {
                                log(format!("Could not reach the call sound: {error}"));
                                usable = false;
                            }
                        }
                    }
                    if usable {
                        log("Call audio is flowing.");
                    }
                    loop {
                        if !usable { break; }
                        tokio::select! {
                            _ = async { match phone.as_mut() { Some(p) => { let _ = (&mut p.ended).await; } None => std::future::pending().await } } => {
                                log("The phone stopped the call sound.");
                                break;
                            }
                            _ = &mut stop_rx => {
                                let _ = write.send(Message::text(json!({ "event": "stop" }).to_string())).await;
                                let _ = write.close().await;
                                break;
                            }
                            Some(frame) = frames.recv() => {
                                let mut bytes = Vec::with_capacity(frame.len() * 2);
                                for sample in frame { bytes.extend_from_slice(&sample.to_le_bytes()); }
                                let media = json!({ "event": "media", "media": { "payload": B64.encode(&bytes) } });
                                if write.send(Message::text(media.to_string())).await.is_err() { break; }
                            }
                            message = read.next() => match message {
                                Some(Ok(Message::Text(text))) => {
                                    let Ok(value) = serde_json::from_str::<Value>(text.as_str()) else { continue };
                                    match value["event"].as_str() {
                                        Some("playAudio") => {
                                            if let Some(bytes) = value["media"]["payload"].as_str().and_then(|p| B64.decode(p).ok()) {
                                                let samples: Vec<i16> = bytes.as_chunks::<2>().0.iter().map(|b| i16::from_le_bytes([b[0], b[1]])).collect();
                                                if let Ok(mut p) = player.lock() { p.push_l16(&samples); }
                                            }
                                        }
                                        Some("clearAudio") => if let Ok(mut p) = player.lock() { p.clear(); },
                                        Some("stop") => break,
                                        _ => {}
                                    }
                                }
                                Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                                Some(Ok(_)) => {}
                            }
                        }
                    }
                }
            }
        }
        if let Ok(mut t) = tap.lock() {
            *t = None;
        }
        if let Ok(mut p) = player.lock() {
            p.clear();
        }
        log("Call audio closed.");
        let _ = events.send(Event::StreamClosed(id)).await;
    });
    StreamHandle { id: id.to_string(), stop: Some(stop_tx) }
}

// ---------------------------------------------------------------- the phone

enum Phase {
    Idle,
    /// The phone rings. `take` is the server's answer; `pressed` once we pressed answer.
    Incoming { id: String, phone: String, since: Instant, take: Option<bool>, pressed: bool },
    /// We dialled; waiting for the phone to go off-hook.
    Dialing { id: String, phone: String, since: Instant, rang: bool },
    /// The AI is on this call.
    Live { id: String, outbound: bool, answered_sent: bool },
    /// Sayan is on the phone himself: stay out until it is idle again.
    Human,
}

struct Bridge {
    adb: Adb,
    shared: Shared,
    to_server: mpsc::Sender<String>,
    phase: Phase,
    stream: Option<StreamHandle>,
    answer_after: Duration,
    only: Vec<String>,
    answer_all: bool,
}

impl Bridge {
    async fn tell(&self, event: &str, id: &str, phone: Option<&str>) {
        let mut message = json!({ "event": event, "ref": id });
        if let Some(phone) = phone {
            message["phone"] = json!(phone);
        }
        let _ = self.to_server.send(message.to_string()).await;
    }

    fn close_stream(&mut self) {
        if let Some(stream) = self.stream.take() {
            stream.close();
        }
    }

    /// End whatever the AI is doing on the phone and go back to waiting.
    async fn finish(&mut self, id: &str, hang_up: bool) {
        self.close_stream();
        if hang_up
            && let Err(error) = self.adb.hang_up().await {
                log(format!("Could not hang up: {error}"));
            }
        self.tell("ended", id, None).await;
        self.phase = Phase::Idle;
        log("Call finished.");
    }

    async fn on_server(&mut self, message: Value) {
        let event = message["event"].as_str().unwrap_or("");
        let id = message["ref"].as_str().unwrap_or("").to_string();
        match event {
            "dial" => {
                let phone = message["phone"].as_str().unwrap_or("").to_string();
                let free = matches!(self.phase, Phase::Idle) && matches!(self.adb.state().await.map(|s| s.line), Ok(Line::Idle));
                if !free || id.is_empty() {
                    log("Asked to call, but the phone is busy.");
                    return self.tell("busy", &id, None).await;
                }
                match self.adb.dial(&phone).await {
                    Ok(()) => {
                        log("Dialling for the AI.");
                        self.phase = Phase::Dialing { id, phone, since: Instant::now(), rang: false };
                    }
                    Err(error) => {
                        log(format!("Could not dial: {error}"));
                        self.tell("busy", &id, None).await;
                    }
                }
            }
            "cancel" => {
                let current = match &self.phase {
                    Phase::Dialing { id: d, .. } | Phase::Live { id: d, .. } => Some(d.clone()),
                    _ => None,
                };
                if current.as_deref() == Some(id.as_str()) {
                    self.finish(&id, true).await;
                }
            }
            "take" | "leave" => {
                if let Phase::Incoming { id: current, take, .. } = &mut self.phase
                    && *current == id {
                        *take = Some(event == "take");
                        log(if event == "take" { "The AI will answer this call." } else { "This call is left for you." });
                    }
            }
            _ => {}
        }
    }

    /// The server ended the call (or its audio dropped): hang up the phone.
    async fn on_stream_closed(&mut self, id: String) {
        if self.stream.as_ref().map(|s| s.id.as_str()) != Some(id.as_str()) {
            return;
        }
        self.stream = None;
        if let Phase::Live { id: current, .. } = &self.phase
            && *current == id {
                self.finish(&id, true).await;
            }
    }

    async fn on_tick(&mut self, state: adb::CallState) {
        let phase = std::mem::replace(&mut self.phase, Phase::Idle);
        self.phase = match phase {
            Phase::Idle => match state.line {
                Line::Ringing if !(self.answer_all || self.only.contains(&last_ten(&state.incoming))) => {
                    let number = last_ten(&state.incoming);
                    log(if number.len() < 10 {
                        "The phone is ringing: the number cannot be read, left for you.".to_string()
                    } else {
                        format!("The phone is ringing: number ending {} is not on the AI's list, left for you.", &number[8..])
                    });
                    Phase::Human
                }
                Line::Ringing => {
                    let id = format!("in-{}", now_ms());
                    let phone = state.incoming.clone();
                    log(if phone.is_empty() { "The phone is ringing (number hidden)." } else { "The phone is ringing." });
                    self.tell("incoming", &id, Some(&phone)).await;
                    Phase::Incoming { id, phone, since: Instant::now(), take: None, pressed: false }
                }
                Line::OffHook => Phase::Human,
                Line::Idle => Phase::Idle,
            },
            Phase::Incoming { id, phone, since, take, pressed } => match state.line {
                Line::Idle => {
                    self.tell("ended", &id, None).await;
                    Phase::Idle
                }
                Line::OffHook if pressed => {
                    log("Answered. The AI is talking.");
                    self.stream = Some(open_stream(&self.shared, &id, false, &phone));
                    Phase::Live { id, outbound: false, answered_sent: true }
                }
                Line::OffHook => {
                    log("You picked up yourself. The AI stays out.");
                    self.tell("ended", &id, None).await;
                    Phase::Human
                }
                Line::Ringing => {
                    if take == Some(true) && !pressed && since.elapsed() >= self.answer_after {
                        if let Err(error) = self.adb.answer().await {
                            log(format!("Could not answer: {error}"));
                        }
                        Phase::Incoming { id, phone, since, take, pressed: true }
                    } else {
                        Phase::Incoming { id, phone, since, take, pressed }
                    }
                }
            },
            Phase::Dialing { id, phone, since, rang } => match state.line {
                // Still ringing on their side: stay silent, so caller tunes never reach the AI.
                Line::OffHook if state.alerting => {
                    if !rang {
                        self.tell("ringing", &id, None).await;
                    }
                    Phase::Dialing { id, phone, since, rang: true }
                }
                // Picked up. Phones without the detailed state get the audio after 3 s and the server waits for words.
                Line::OffHook if state.active || since.elapsed() > Duration::from_secs(3) => {
                    if !rang {
                        self.tell("ringing", &id, None).await;
                    }
                    if state.active {
                        log("They picked up.");
                        self.tell("answered", &id, None).await;
                    }
                    self.stream = Some(open_stream(&self.shared, &id, true, &phone));
                    Phase::Live { id, outbound: true, answered_sent: state.active }
                }
                Line::Idle if rang => {
                    log("They did not pick up.");
                    self.tell("no_answer", &id, None).await;
                    Phase::Idle
                }
                Line::Idle if since.elapsed() > Duration::from_secs(10) => {
                    log("The phone did not start the call.");
                    self.tell("busy", &id, None).await;
                    Phase::Idle
                }
                _ => Phase::Dialing { id, phone, since, rang },
            },
            Phase::Live { id, outbound, answered_sent } => match state.line {
                Line::Idle => {
                    self.phase = Phase::Live { id: id.clone(), outbound, answered_sent };
                    self.finish(&id, false).await;
                    return;
                }
                _ => {
                    // Phones that report the precise state tell us the moment the other side picks up.
                    let now_answered = outbound && !answered_sent && state.active && !state.alerting;
                    if now_answered {
                        log("They picked up.");
                        self.tell("answered", &id, None).await;
                    }
                    Phase::Live { id, outbound, answered_sent: answered_sent || now_answered }
                }
            },
            Phase::Human => if state.line == Line::Idle { Phase::Idle } else { Phase::Human },
        };
    }
}

async fn run(args: Args) -> Result<()> {
    let key = keychain_key()?;
    let adb = Adb::find(args.adb.as_deref())?;
    // Keep the Mac awake while the bridge runs (the lid must stay open).
    let _ = std::process::Command::new("/usr/bin/caffeinate").args(["-ims", "-w", &std::process::id().to_string()]).spawn();
    let cables = args.input.is_some() || args.output.is_some();
    let sound = if cables {
        Audio::open(args.input.as_deref(), args.output.as_deref(), args.volume, Arc::new(Mutex::new(0f32)))?
    } else {
        Audio::usb(args.volume)
    };
    if args.only.is_empty() && !args.answer_all {
        log("Incoming calls: the AI answers nobody (use --only <number> or --answer-all).");
    }
    let usb = (!cables).then(|| adb.bin().to_path_buf());
    log(format!("Sound in: {} ({} Hz). Sound out: {} ({} Hz).", sound.input_name, sound.input_rate, sound.output_name, sound.output_rate));

    let (events_tx, mut events) = mpsc::channel::<Event>(64);
    let (to_server, from_bridge) = mpsc::channel::<String>(64);
    tokio::spawn(control_link(args.server.clone(), key.clone(), from_bridge, events_tx.clone()));
    let shared = Shared { server: args.server, key, tap: sound.tap.clone(), player: sound.player.clone(), events: events_tx, usb };
    let mut bridge = Bridge { adb, shared, to_server, phase: Phase::Idle, stream: None, answer_after: Duration::from_secs(args.answer_after), only: args.only, answer_all: args.answer_all };

    let mut tick = tokio::time::interval(Duration::from_millis(500));
    let mut phone_ok = None::<bool>;
    log("Phone bridge is running. Press Ctrl+C to stop.");
    loop {
        tokio::select! {
            _ = tokio::signal::ctrl_c() => {
                bridge.close_stream();
                log("Stopped.");
                return Ok(());
            }
            Some(event) = events.recv() => match event {
                Event::Server(message) => bridge.on_server(message).await,
                Event::StreamClosed(id) => bridge.on_stream_closed(id).await,
            },
            _ = tick.tick() => {
                let ready = match bridge.adb.device_ready().await {
                    Ok(ready) => ready,
                    Err(error) => { if phone_ok != Some(false) { log(error.to_string()); } false }
                };
                if phone_ok != Some(ready) {
                    log(if ready { "Phone found over USB." } else { "Waiting for the phone (USB cable, USB debugging on)." });
                    phone_ok = Some(ready);
                }
                if !ready { continue; }
                match bridge.adb.state().await {
                    Ok(state) => bridge.on_tick(state).await,
                    Err(error) => log(format!("Could not read the phone: {error}")),
                }
            }
        }
    }
}

// ---------------------------------------------------------------- first hardware check

fn write_wav(path: &std::path::Path, samples: &[i16]) -> Result<()> {
    let data = samples.len() as u32 * 2;
    let mut bytes = Vec::with_capacity(44 + data as usize);
    bytes.extend_from_slice(b"RIFF");
    bytes.extend_from_slice(&(36 + data).to_le_bytes());
    bytes.extend_from_slice(b"WAVEfmt ");
    bytes.extend_from_slice(&16u32.to_le_bytes());
    bytes.extend_from_slice(&1u16.to_le_bytes());
    bytes.extend_from_slice(&1u16.to_le_bytes());
    bytes.extend_from_slice(&RATE.to_le_bytes());
    bytes.extend_from_slice(&(RATE * 2).to_le_bytes());
    bytes.extend_from_slice(&2u16.to_le_bytes());
    bytes.extend_from_slice(&16u16.to_le_bytes());
    bytes.extend_from_slice(b"data");
    bytes.extend_from_slice(&data.to_le_bytes());
    for s in samples {
        bytes.extend_from_slice(&s.to_le_bytes());
    }
    std::fs::write(path, bytes)?;
    Ok(())
}

async fn audio_test(args: Args) -> Result<()> {
    let level = Arc::new(Mutex::new(0f32));
    let mut _phone = None;
    let sound = if args.input.is_some() || args.output.is_some() {
        Audio::open(args.input.as_deref(), args.output.as_deref(), args.volume, level.clone())?
    } else {
        let adb = Adb::find(args.adb.as_deref())?;
        if adb.state().await?.line != Line::OffHook {
            return Err(anyhow!("first make a call from the phone and have the other person answer, then run this again"));
        }
        let sound = Audio::usb(args.volume);
        _phone = Some(usb::start(adb.bin(), sound.tap.clone(), sound.player.clone(), level.clone(), say).await?);
        tokio::time::sleep(Duration::from_millis(1500)).await;
        sound
    };
    println!("Sound in:  {} ({} Hz)", sound.input_name, sound.input_rate);
    println!("Sound out: {} ({} Hz)", sound.output_name, sound.output_rate);
    println!();
    println!("Step 1: a beep goes into the phone for 3 seconds. The person on the other phone should hear it.");
    let rate = sound.output_rate as f32;
    let tone: Vec<f32> = (0..(rate as usize * 3)).map(|i| (i as f32 * 440.0 * std::f32::consts::TAU / rate).sin() * 0.3).collect();
    if let Ok(mut p) = sound.player.lock() {
        p.push_native(&tone);
    }
    while sound.player.lock().map(|p| p.pending_ms()).unwrap_or(0) > 0 {
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    println!();
    println!("Step 2: talk on the other phone now, for 8 seconds.");
    let (tx, mut rx) = mpsc::channel::<Vec<i16>>(1000);
    if let Ok(mut t) = sound.tap.lock() {
        *t = Some(tx);
    }
    let mut recorded: Vec<i16> = Vec::new();
    let mut loudest = 0f32;
    for second in 1..=8 {
        if let Ok(mut l) = level.lock() {
            *l = 0.0;
        }
        let until = Instant::now() + Duration::from_secs(1);
        while let Ok(Some(frame)) = tokio::time::timeout_at(until.into(), rx.recv()).await {
            recorded.extend(frame);
        }
        let peak = level.lock().map(|l| *l).unwrap_or(0.0);
        loudest = loudest.max(peak);
        println!("  {second}s  {:<40} {:>3}%", "#".repeat((peak * 40.0).round() as usize), (peak * 100.0).round());
    }
    if let Ok(mut t) = sound.tap.lock() {
        *t = None;
    }
    let path = std::env::current_dir()?.join("phone-bridge-audio-test.wav");
    write_wav(&path, &recorded)?;
    println!();
    println!("Saved the recording: {}", path.display());
    if loudest < 0.01 {
        println!("RESULT: no sound came in. Check the call is still on and someone spoke. With cables: check --input and the microphone permission.");
    } else if loudest > 0.95 {
        println!("RESULT: sound came in but it is too loud (it clips). Lower the input level in System Settings > Sound > Input.");
    } else {
        println!("RESULT: sound came in. Open the recording and check it is clear.");
    }
    Ok(())
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    // The secure connection needs one encryption provider chosen before first use.
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let result = match parse_args() {
        Err(error) => Err(error),
        Ok(args) if args.list_devices => audio::list_devices(),
        Ok(args) if args.audio_test => audio_test(args).await,
        Ok(args) => run(args).await,
    };
    if let Err(error) = result {
        eprintln!("ERROR: {error:#}");
        std::process::exit(1);
    }
}
