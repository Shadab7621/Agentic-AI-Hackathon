use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use guard::api::Reply;
use guard::rules::{Door, Rulebook};
use serde_json::Value;

use crate::app::{self, Request, problem};
use crate::ask::{Ai, ask};
use crate::limits::Limits;
use crate::remind::{Calendar, remind};
use crate::store::Store;

/// The biggest request we accept: 1 MB.
const MAX_BODY: usize = 1_000_000;

/// One door, and everything behind it. The same on AWS and on your computer.
pub struct Service {
    pub door: Door,
    pub rulebook: Rulebook,
    pub store: Arc<Store>,
    /// Only Riya's door can send questions to the AI.
    pub ai: Option<Ai>,
    /// Only Riya's door can add a reminder.
    pub calendar: Option<Calendar>,
    pub limits: Limits,
}

/// What arrived from the internet, before we trust any of it.
pub struct Raw<'a> {
    pub method: &'a str,
    pub path: &'a str,
    pub session: &'a str,
    pub ip: &'a str,
    pub body: &'a [u8],
}

impl Service {
    pub async fn answer(&self, raw: Raw<'_>) -> Reply {
        let now = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |t| t.as_secs() as i64);
        // The AI's own door is called by our program, not by the internet.
        if self.door == Door::User && !self.limits.may_enter(raw.ip, now) {
            return problem(429, "Too many requests. Please wait a minute.");
        }
        if raw.body.len() > MAX_BODY {
            return problem(413, "This file is too big. The limit is 1 MB.");
        }
        let body = match raw.body {
            [] => Value::Null,
            bytes => match serde_json::from_slice(bytes) {
                Ok(body) => body,
                Err(_) => return problem(400, "We could not read this request."),
            },
        };
        let request = Request {
            door: self.door,
            method: raw.method.to_string(),
            path: raw.path.to_string(),
            session: raw.session.to_string(),
            ip: raw.ip.to_string(),
            body,
            now,
            new_id: uuid::Uuid::new_v4().to_string(),
        };
        let parts: Vec<&str> = request.path.trim_matches('/').split('/').collect();
        match (request.method.as_str(), parts.as_slice(), &self.ai, &self.calendar) {
            ("POST", ["ask"], Some(ai), _) => ask(&self.store, ai, &self.limits, &request).await,
            ("POST", ["actions", id, "remind"], _, Some(calendar)) => {
                remind(&self.rulebook, &self.store, calendar, &self.limits, &request, id).await
            }
            _ => app::run(&self.rulebook, &self.store, &request).await,
        }
    }
}
