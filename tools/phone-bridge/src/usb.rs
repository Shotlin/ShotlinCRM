//! Call sound over the USB cable: a small program on the phone (android/CallAudio.java, run through adb,
//! not installed) reads what the other person says and plays what we send into the call.

use std::path::Path;
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{anyhow, Context, Result};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

use crate::audio::{Player, Tap, FRAME};

const JAR: &[u8] = include_bytes!("../android/callaudio.jar");
const REMOTE: &str = "/data/local/tmp/callaudio.jar";

/// One running call's sound. Dropping it stops the program on the phone.
pub struct UsbAudio {
    _child: Child,
    feeder: JoinHandle<()>,
    /// Fires if the phone side stops by itself.
    pub ended: oneshot::Receiver<()>,
}

impl Drop for UsbAudio {
    fn drop(&mut self) {
        // Closing its input lets the phone program unmute the mic and exit.
        self.feeder.abort();
    }
}

async fn install(adb: &Path) -> Result<()> {
    let local = std::env::temp_dir().join("shotlin-callaudio.jar");
    std::fs::write(&local, JAR)?;
    let status = Command::new(adb).args(["push"]).arg(&local).arg(REMOTE).stdout(Stdio::null()).stderr(Stdio::null()).status().await?;
    if status.success() { Ok(()) } else { Err(anyhow!("could not copy the sound program to the phone")) }
}

/// Only works while a call is up.
pub async fn start(adb: &Path, tap: Tap, player: Arc<Mutex<Player>>, level: Arc<Mutex<f32>>, log: fn(&str)) -> Result<UsbAudio> {
    install(adb).await?;
    let mut child = Command::new(adb)
        .args(["shell", "-T", &format!("CLASSPATH={REMOTE} app_process / CallAudio stream")])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .context("cannot start adb")?;
    let mut input = child.stdin.take().ok_or_else(|| anyhow!("no input pipe"))?;
    let mut output = child.stdout.take().ok_or_else(|| anyhow!("no output pipe"))?;
    let errors = child.stderr.take().ok_or_else(|| anyhow!("no error pipe"))?;
    tokio::spawn(async move {
        let mut lines = BufReader::new(errors).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if line.starts_with("ready") || line.starts_with("FAILED") {
                log(&format!("Phone sound: {line}"));
            }
        }
    });

    let (ended_tx, ended) = oneshot::channel();
    tokio::spawn(async move {
        let mut bytes = [0u8; FRAME * 2];
        while output.read_exact(&mut bytes).await.is_ok() {
            let frame: Vec<i16> = bytes.as_chunks::<2>().0.iter().map(|b| i16::from_le_bytes(*b)).collect();
            let peak = frame.iter().fold(0f32, |m, &s| m.max((s as f32 / 32768.0).abs()));
            if let Ok(mut l) = level.lock() {
                *l = l.max(peak);
            }
            if let Ok(guard) = tap.lock()
                && let Some(sender) = guard.as_ref() {
                    let _ = sender.try_send(frame);
                }
        }
        let _ = ended_tx.send(());
    });

    // Feed the call at its own pace (silence when there is nothing to say), so "clear" stops the voice at once.
    let feeder = tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_millis(20));
        loop {
            tick.tick().await;
            let frame = player.lock().map(|mut p| p.take(FRAME)).unwrap_or_else(|_| vec![0; FRAME]);
            let bytes: Vec<u8> = frame.iter().flat_map(|s| s.to_le_bytes()).collect();
            if input.write_all(&bytes).await.is_err() {
                break;
            }
        }
    });

    Ok(UsbAudio { _child: child, feeder, ended })
}
