//! Limits against spam, counted for each internet address.
//! Session ids do not help here, because anybody can make as many as they like.

use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::Mutex;

use sha2::{Digest, Sha256};

use crate::ask::india_day;
use crate::store::Store;

/// Requests a minute from one address. One screen needs two or three, and
/// people in one office or on one phone network can share an address.
pub const REQUESTS_A_MINUTE: u32 = 120;
/// AI questions from one address. Each one costs about one cent.
pub const ASKS_A_MINUTE: i64 = 6;
pub const ASKS_A_DAY: i64 = 100;
/// Calendar reminders from one address. n8n gives us a fixed number of runs.
pub const REMINDERS_A_DAY: i64 = 10;

pub enum Limits {
    /// Only for testing on your own computer.
    Off,
    /// The minute, and how many requests each address made in it.
    /// Each running copy of the program counts for itself, which is close enough here.
    On(Mutex<(i64, HashMap<String, u32>)>),
}

/// A short code for an address, so that the address itself is never stored.
/// One home gets a whole block of IPv6 addresses, so those count as one.
fn code_for(ip: &str) -> String {
    let place = match ip.parse() {
        Ok(IpAddr::V6(v6)) if v6.to_ipv4_mapped().is_none() => format!("{:x?}", &v6.segments()[..4]),
        Ok(IpAddr::V6(v6)) => v6.to_canonical().to_string(),
        _ => ip.to_string(),
    };
    Sha256::digest(place).iter().take(12).map(|b| format!("{b:02x}")).collect()
}

impl Limits {
    /// Limits are on unless somebody switches them off on purpose.
    pub fn from_setting(setting: Option<&str>) -> Self {
        if setting == Some("off") { Self::Off } else { Self::On(Mutex::default()) }
    }

    /// Counts one request. False means too many in this minute.
    pub fn may_enter(&self, ip: &str, now: i64) -> bool {
        let Self::On(seen) = self else {
            return true;
        };
        let mut seen = seen.lock().unwrap_or_else(|broken| broken.into_inner());
        if seen.0 != now / 60 {
            *seen = (now / 60, HashMap::new());
        }
        let count = seen.1.entry(code_for(ip)).or_insert(0);
        *count = count.saturating_add(1);
        *count <= REQUESTS_A_MINUTE
    }

    /// Counts one AI question in the store, so that all copies of the program
    /// share the count. Gives back a sentence when it is too many.
    pub async fn may_ask(&self, store: &Store, ip: &str, now: i64) -> Result<Option<&'static str>, String> {
        if matches!(self, Self::Off) {
            return Ok(None);
        }
        let who = code_for(ip);
        if !store.count(&format!("minute#{}#{who}", now / 60), ASKS_A_MINUTE, now).await? {
            return Ok(Some("That is a lot of questions at once. Please wait a minute."));
        }
        if !store.count(&format!("day#{}#{who}", india_day(now)), ASKS_A_DAY, now).await? {
            return Ok(Some("You have asked enough questions for today. Your forecast still works without the AI."));
        }
        Ok(None)
    }

    /// Counts one calendar reminder. False means too many from this address today.
    pub async fn may_remind(&self, store: &Store, ip: &str, now: i64) -> Result<bool, String> {
        if matches!(self, Self::Off) {
            return Ok(true);
        }
        store.count(&format!("remind#{}#{}", india_day(now), code_for(ip)), REMINDERS_A_DAY, now).await
    }
}
