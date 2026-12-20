//! Controls the Android phone over USB with adb: dial, answer, hang up, and read the call state.

use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{anyhow, Result};
use tokio::process::Command;
use tokio::time::timeout;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Line {
    Idle,
    Ringing,
    OffHook,
}

/// What the phone is doing right now.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CallState {
    pub line: Line,
    /// The number calling in, when Android shows it (it may be hidden).
    pub incoming: String,
    /// True once the other side picked up (only on phones that report the precise call state).
    pub active: bool,
    /// True while our outgoing call is still dialling or ringing (precise state).
    pub alerting: bool,
}

pub struct Adb {
    bin: PathBuf,
}

/// Only "+" and digits ever reach the phone's shell.
pub fn clean_number(number: &str) -> Option<String> {
    let digits: String = number.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() < 10 || digits.len() > 15 {
        return None;
    }
    Some(if number.trim_start().starts_with('+') { format!("+{digits}") } else { digits })
}

/// Reads `dumpsys telephony.registry`. With two SIMs there are several blocks; any busy block wins.
pub fn parse_registry(text: &str) -> CallState {
    let mut line = Line::Idle;
    let mut incoming = String::new();
    let mut active = false;
    let mut alerting = false;
    for raw in text.lines() {
        let row = raw.trim();
        if let Some(value) = row.strip_prefix("mCallState=") {
            match value.trim().parse::<i32>().unwrap_or(0) {
                1 => line = Line::Ringing,
                2 if line != Line::Ringing => line = Line::OffHook,
                _ => {}
            }
        } else if let Some(value) = row.strip_prefix("mCallIncomingNumber=")
            && incoming.is_empty() {
                incoming = value.trim().to_string();
            }
        // PreciseCallState: "Foreground call state: N" (1 active, 3 dialing, 4 alerting).
        if let Some(at) = row.find("Foreground call state:") {
            let rest = &row[at + "Foreground call state:".len()..];
            let number: String = rest.trim_start().chars().take_while(|c| c.is_ascii_digit() || *c == '-').collect();
            match number.parse::<i32>().unwrap_or(-1) {
                1 => active = true,
                3 | 4 => alerting = true,
                _ => {}
            }
        }
    }
    CallState { line, incoming, active, alerting }
}

/// Newer Android hides the number from the registry; `dumpsys telecom` still lists the live call's handle.
pub fn parse_telecom_number(text: &str) -> String {
    let live = text.split("Historical Calls").next().unwrap_or("");
    for (at, _) in live.match_indices("tel:") {
        let number: String = live[at + 4..].chars().take_while(|c| c.is_ascii_digit() || *c == '+').collect();
        if number.chars().filter(|c| c.is_ascii_digit()).count() >= 10 {
            return number;
        }
    }
    String::new()
}

impl Adb {
    pub fn find(given: Option<&str>) -> Result<Self> {
        if let Some(path) = given {
            return Ok(Self { bin: PathBuf::from(path) });
        }
        let mut places: Vec<PathBuf> = std::env::var_os("PATH")
            .map(|p| std::env::split_paths(&p).map(|d| d.join("adb")).collect())
            .unwrap_or_default();
        places.push(PathBuf::from("/opt/homebrew/bin/adb"));
        places.push(PathBuf::from("/usr/local/bin/adb"));
        places
            .into_iter()
            .find(|p| Path::new(p).is_file())
            .map(|bin| Self { bin })
            .ok_or_else(|| anyhow!("adb not found. Install it with: brew install android-platform-tools"))
    }

    pub fn bin(&self) -> &Path {
        &self.bin
    }

    async fn run(&self, args: &[&str]) -> Result<String> {
        let out = timeout(Duration::from_secs(8), Command::new(&self.bin).args(args).kill_on_drop(true).output())
            .await
            .map_err(|_| anyhow!("adb did not answer in 8 s"))??;
        if !out.status.success() {
            return Err(anyhow!("adb failed: {}", String::from_utf8_lossy(&out.stderr).trim()));
        }
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    }

    /// True when exactly one phone is plugged in with USB debugging allowed.
    pub async fn device_ready(&self) -> Result<bool> {
        let text = self.run(&["devices"]).await?;
        let ready = text.lines().skip(1).filter(|l| l.trim_end().ends_with("\tdevice")).count();
        if text.contains("unauthorized") {
            return Err(anyhow!("the phone has not allowed USB debugging yet: tap \"Allow\" on the phone"));
        }
        Ok(ready == 1)
    }

    pub async fn state(&self) -> Result<CallState> {
        let mut state = parse_registry(&self.run(&["shell", "dumpsys", "telephony.registry"]).await?);
        if state.line == Line::Ringing && state.incoming.chars().filter(|c| c.is_ascii_digit()).count() < 10
            && let Ok(text) = self.run(&["shell", "dumpsys", "telecom"]).await {
                state.incoming = parse_telecom_number(&text);
            }
        Ok(state)
    }

    pub async fn dial(&self, number: &str) -> Result<()> {
        let number = clean_number(number).ok_or_else(|| anyhow!("not a phone number"))?;
        let uri = format!("tel:{number}");
        self.run(&["shell", "am", "start", "-a", "android.intent.action.CALL", "-d", &uri]).await.map(|_| ())
    }

    /// Answers a ringing call. Some phones ignore KEYCODE_CALL, so try the headset button too.
    pub async fn answer(&self) -> Result<()> {
        self.run(&["shell", "input", "keyevent", "KEYCODE_CALL"]).await?;
        tokio::time::sleep(Duration::from_millis(1500)).await;
        if self.state().await?.line == Line::Ringing {
            self.run(&["shell", "input", "keyevent", "KEYCODE_HEADSETHOOK"]).await?;
        }
        Ok(())
    }

    pub async fn hang_up(&self) -> Result<()> {
        self.run(&["shell", "input", "keyevent", "KEYCODE_ENDCALL"]).await.map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_are_cleaned() {
        assert_eq!(clean_number("+91 97758-45587").as_deref(), Some("+919775845587"));
        assert_eq!(clean_number("9775845587; reboot").as_deref(), Some("9775845587"));
        assert_eq!(clean_number("123"), None);
    }

    #[test]
    fn registry_is_read() {
        let text = "  mCallState=0\n  mCallIncomingNumber=\n  mCallState=1\n  mCallIncomingNumber=+919775845587\n";
        let state = parse_registry(text);
        assert_eq!(state.line, Line::Ringing);
        assert_eq!(state.incoming, "+919775845587");

        let text = "mCallState=2\nmPreciseCallState=Ringing call state: 0, Foreground call state: 4, Background call state: 0\n";
        let state = parse_registry(text);
        assert_eq!(state.line, Line::OffHook);
        assert!(state.alerting && !state.active);

        let text = "mCallState=2\nmPreciseCallState=Ringing call state: 0, Foreground call state: 1, Background call state: 0\n";
        assert!(parse_registry(text).active);
    }

    #[test]
    fn telecom_number_ignores_old_calls() {
        let text = "Call TC@1 handle: tel:+919775845587 state: RINGING\nHistorical Calls:\n tel:+911111111111\n";
        assert_eq!(parse_telecom_number(text), "+919775845587");
        assert_eq!(parse_telecom_number("Historical Calls:\n tel:+911111111111"), "");
    }
}
