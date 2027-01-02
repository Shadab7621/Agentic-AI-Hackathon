use guard::api::{Call, Reply, handle};
use guard::rules::{Door, Rulebook};
use serde_json::{Value, json};

use crate::store::{SaveError, Store};

/// How often we try again when another request saved first.
const TRIES: usize = 3;

/// One request from the internet.
#[derive(Debug, Clone)]
pub struct Request {
    pub door: Door,
    pub method: String,
    pub path: String,
    /// The random id the browser made, from the X-Session header.
    pub session: String,
    /// The visitor's internet address, as AWS saw it. Never from a header,
    /// because anybody can write anything in a header.
    pub ip: String,
    pub body: Value,
    pub now: i64,
    pub new_id: String,
}

pub(crate) fn problem(code: u16, message: &str) -> Reply {
    Reply { code, body: json!({ "message": message }) }
}

pub(crate) fn to_call(request: &Request) -> Call {
    Call {
        door: request.door,
        method: request.method.clone(),
        path: request.path.clone(),
        body: request.body.clone(),
        now: request.now,
        new_id: request.new_id.clone(),
    }
}

/// A session id has 8 to 64 letters, numbers, "-" or "_".
pub(crate) fn good_session(session: &str) -> bool {
    (8..=64).contains(&session.len())
        && session.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Load the visitor, let the guard decide, save the result.
pub async fn run(rulebook: &Rulebook, store: &Store, request: &Request) -> Reply {
    if !good_session(&request.session) {
        return problem(400, "The X-Session header is missing or wrong.");
    }
    let call = to_call(request);
    for _ in 0..TRIES {
        let Ok(mut saved) = store.load(&request.session).await else {
            return problem(503, "Storage unavailable. Please try again.");
        };
        let before = saved.visitor.clone();
        let reply = handle(rulebook, &mut saved.visitor, &call);
        if saved.visitor == before {
            return reply;
        }
        match store.save(&request.session, &saved, request.now).await {
            Ok(()) => return reply,
            Err(SaveError::Changed) => continue,
            Err(SaveError::Failed(_)) => {
                return problem(503, "Storage unavailable. Please try again.");
            }
        }
    }
    problem(409, "Too many requests at once. Please try again.")
}
