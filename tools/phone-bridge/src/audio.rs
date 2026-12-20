//! Sound card in and out. The server speaks 16 kHz mono 16-bit (L16) in 20 ms frames (320 samples);
//! sound cards on a Mac usually run at 44.1 or 48 kHz, so we resample both ways.

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use anyhow::{anyhow, Context, Result};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{Device, SampleFormat, Stream, StreamConfig};
use tokio::sync::mpsc;

pub const RATE: u32 = 16_000;
pub const FRAME: usize = 320;

/// Linear resampler with a small averaging filter when going down, good enough for phone speech.
pub struct Resampler {
    step: f64,
    pos: f64,
    prev: f32,
    taps: usize,
    history: VecDeque<f32>,
}

impl Resampler {
    pub fn new(from: u32, to: u32) -> Self {
        let step = from as f64 / to as f64;
        let taps = if step > 1.0 { step.round() as usize } else { 1 };
        Self { step, pos: 0.0, prev: 0.0, taps, history: VecDeque::new() }
    }

    pub fn process(&mut self, input: &[f32], out: &mut Vec<f32>) {
        // Average over the last few input samples first, so high sounds do not fold down when downsampling.
        let filtered: Vec<f32> = if self.taps > 1 {
            input
                .iter()
                .map(|&sample| {
                    self.history.push_back(sample);
                    if self.history.len() > self.taps {
                        self.history.pop_front();
                    }
                    self.history.iter().sum::<f32>() / self.history.len() as f32
                })
                .collect()
        } else {
            input.to_vec()
        };
        // Index 0 is the last sample of the previous block, 1.. are this block's samples.
        let len = filtered.len();
        let at = |i: usize| if i == 0 { self.prev } else { filtered[i - 1] };
        while self.pos < len as f64 {
            let i = self.pos.floor() as usize;
            let frac = (self.pos - i as f64) as f32;
            out.push(at(i) * (1.0 - frac) + at(i + 1) * frac);
            self.pos += self.step;
        }
        self.pos -= len as f64;
        if let Some(&last) = filtered.last() {
            self.prev = last;
        }
    }
}

/// Where the microphone frames go while a call is streaming. None = dropped.
pub type Tap = Arc<Mutex<Option<mpsc::Sender<Vec<i16>>>>>;

/// What we will play to the phone, at the sound card's own rate.
pub struct Player {
    queue: VecDeque<f32>,
    up: Resampler,
    rate: u32,
    volume: f32,
}

impl Player {
    /// Add 16 kHz L16 audio from the server.
    pub fn push_l16(&mut self, samples: &[i16]) {
        let input: Vec<f32> = samples.iter().map(|&s| s as f32 / 32768.0).collect();
        let mut out = Vec::with_capacity(input.len() * (self.rate as usize / RATE as usize + 1));
        self.up.process(&input, &mut out);
        self.queue.extend(out.into_iter().map(|s| s * self.volume));
        // Never hold more than 60 s, whatever happens.
        let cap = self.rate as usize * 60;
        while self.queue.len() > cap {
            self.queue.pop_front();
        }
    }

    /// Add audio already at the sound card's rate (the test tone).
    pub fn push_native(&mut self, samples: &[f32]) {
        self.queue.extend(samples.iter().map(|s| s * self.volume));
    }

    /// The next `count` samples as 16-bit, padded with silence.
    pub fn take(&mut self, count: usize) -> Vec<i16> {
        (0..count).map(|_| (self.queue.pop_front().unwrap_or(0.0).clamp(-1.0, 1.0) * 32767.0) as i16).collect()
    }

    pub fn clear(&mut self) {
        self.queue.clear();
    }

    pub fn pending_ms(&self) -> u64 {
        self.queue.len() as u64 * 1000 / self.rate as u64
    }
}

pub struct Audio {
    // None when the sound goes over USB instead of a sound card.
    _input: Option<Stream>,
    _output: Option<Stream>,
    pub tap: Tap,
    pub player: Arc<Mutex<Player>>,
    pub input_rate: u32,
    pub output_rate: u32,
    pub input_name: String,
    pub output_name: String,
}

fn name_of(device: &Device) -> String {
    device.description().map(|d| d.name().to_string()).unwrap_or_else(|_| "unknown".into())
}

fn pick(input: bool, wanted: Option<&str>) -> Result<Device> {
    let host = cpal::default_host();
    if let Some(wanted) = wanted {
        let wanted = wanted.to_lowercase();
        for device in host.devices().context("cannot list sound devices")? {
            let usable = if input { device.supports_input() } else { device.supports_output() };
            if usable && name_of(&device).to_lowercase().contains(&wanted) {
                return Ok(device);
            }
        }
        return Err(anyhow!("no {} device named like \"{}\" (see --list-devices)", if input { "input" } else { "output" }, wanted));
    }
    let device = if input { host.default_input_device() } else { host.default_output_device() };
    device.ok_or_else(|| anyhow!("no default {} device", if input { "input" } else { "output" }))
}

pub fn list_devices() -> Result<()> {
    let host = cpal::default_host();
    for device in host.devices()? {
        let mut kinds = vec![];
        if device.supports_input() {
            kinds.push("input");
        }
        if device.supports_output() {
            kinds.push("output");
        }
        println!("- {}  ({})", name_of(&device), kinds.join(", "));
    }
    Ok(())
}

/// Mix many channels down to one.
fn mono(data: &[f32], channels: usize) -> Vec<f32> {
    if channels <= 1 {
        return data.to_vec();
    }
    data.chunks(channels).map(|c| c.iter().sum::<f32>() / channels as f32).collect()
}

impl Audio {
    /// No sound card: the phone's own call audio arrives over USB (see usb.rs).
    pub fn usb(volume: f32) -> Self {
        Self {
            _input: None,
            _output: None,
            tap: Arc::new(Mutex::new(None)),
            player: Arc::new(Mutex::new(Player { queue: VecDeque::new(), up: Resampler::new(RATE, RATE), rate: RATE, volume })),
            input_rate: RATE,
            output_rate: RATE,
            input_name: "phone over USB".into(),
            output_name: "phone over USB".into(),
        }
    }

    /// Opens the sound card. Microphone frames go to `tap` (when set) and to `level` for the meter.
    pub fn open(input: Option<&str>, output: Option<&str>, volume: f32, level: Arc<Mutex<f32>>) -> Result<Self> {
        let in_device = pick(true, input)?;
        let out_device = pick(false, output)?;
        let in_config = in_device.default_input_config().context("input device has no usable format")?;
        let out_config = out_device.default_output_config().context("output device has no usable format")?;
        let input_rate = in_config.sample_rate();
        let output_rate = out_config.sample_rate();
        let in_channels = in_config.channels() as usize;
        let out_channels = out_config.channels() as usize;

        let tap: Tap = Arc::new(Mutex::new(None));
        let player = Arc::new(Mutex::new(Player { queue: VecDeque::new(), up: Resampler::new(RATE, output_rate), rate: output_rate, volume }));

        // Microphone: mono, 16 kHz, cut into 20 ms frames.
        let mut down = Resampler::new(input_rate, RATE);
        let mut pending: Vec<i16> = Vec::with_capacity(FRAME * 4);
        let tap_in = tap.clone();
        let mut on_input = move |data: &[f32]| {
            let samples = mono(data, in_channels);
            let peak = samples.iter().fold(0f32, |m, s| m.max(s.abs()));
            if let Ok(mut l) = level.lock() {
                *l = l.max(peak);
            }
            let mut out = Vec::with_capacity(samples.len() / 2 + 2);
            down.process(&samples, &mut out);
            pending.extend(out.iter().map(|s| (s.clamp(-1.0, 1.0) * 32767.0) as i16));
            while pending.len() >= FRAME {
                let frame: Vec<i16> = pending.drain(..FRAME).collect();
                if let Ok(guard) = tap_in.lock()
                    && let Some(sender) = guard.as_ref() {
                        let _ = sender.try_send(frame);
                    }
            }
        };
        let err = |e: cpal::Error| eprintln!("[audio] sound card error: {e}");
        let in_stream_config: StreamConfig = in_config.config();
        let input_stream = match in_config.sample_format() {
            SampleFormat::F32 => in_device.build_input_stream(in_stream_config, move |d: &[f32], _: &_| on_input(d), err, None)?,
            SampleFormat::I16 => in_device.build_input_stream(
                in_stream_config,
                move |d: &[i16], _: &_| on_input(&d.iter().map(|&s| s as f32 / 32768.0).collect::<Vec<_>>()),
                err,
                None,
            )?,
            other => return Err(anyhow!("input sample format {other:?} is not supported")),
        };

        // Speaker side (into the phone): play what is queued, silence otherwise.
        let player_out = player.clone();
        let fill = move |out: &mut [f32]| {
            let mut guard = match player_out.lock() {
                Ok(g) => g,
                Err(_) => return out.fill(0.0),
            };
            for frame in out.chunks_mut(out_channels) {
                let sample = guard.queue.pop_front().unwrap_or(0.0);
                frame.fill(sample);
            }
        };
        let out_stream_config: StreamConfig = out_config.config();
        let output_stream = match out_config.sample_format() {
            SampleFormat::F32 => {
                let fill = fill;
                out_device.build_output_stream(out_stream_config, move |d: &mut [f32], _: &_| fill(d), err, None)?
            }
            SampleFormat::I16 => {
                let fill = fill;
                let mut scratch: Vec<f32> = Vec::new();
                out_device.build_output_stream(
                    out_stream_config,
                    move |d: &mut [i16], _: &_| {
                        scratch.resize(d.len(), 0.0);
                        fill(&mut scratch);
                        for (o, s) in d.iter_mut().zip(scratch.iter()) {
                            *o = (s.clamp(-1.0, 1.0) * 32767.0) as i16;
                        }
                    },
                    err,
                    None,
                )?
            }
            other => return Err(anyhow!("output sample format {other:?} is not supported")),
        };
        input_stream.play().context("cannot start the microphone (check macOS microphone permission)")?;
        output_stream.play().context("cannot start the speaker output")?;
        Ok(Self {
            _input: Some(input_stream),
            _output: Some(output_stream),
            tap,
            player,
            input_rate,
            output_rate,
            input_name: name_of(&in_device),
            output_name: name_of(&out_device),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resampler_keeps_the_length_ratio() {
        let mut down = Resampler::new(48_000, 16_000);
        let mut out = vec![];
        for _ in 0..50 {
            down.process(&vec![0.5; 960], &mut out);
        }
        assert!((out.len() as i64 - 16_000).abs() <= 2, "got {}", out.len());
        assert!((out[out.len() - 1] - 0.5).abs() < 1e-4);

        let mut up = Resampler::new(16_000, 44_100);
        let mut out = vec![];
        for _ in 0..50 {
            up.process(&vec![0.25; 320], &mut out);
        }
        assert!((out.len() as i64 - 44_100).abs() <= 2, "got {}", out.len());
    }
}
