//! One reminder in the demo Google Calendar, through n8n, for a plan that Riya approved.
//! n8n only gets the finished job. It decides nothing and cannot read anything here.

use std::time::Duration;

use aws_sdk_secretsmanager::Client;
use guard::api::{Reply, handle};
use guard::rules::{Door, Rulebook};
use reqwest::header::{HeaderName, HeaderValue};
use reqwest::redirect::Policy;
use serde_json::{Value, json};
use tokio::sync::OnceCell;

use crate::app::{Request, good_session, problem, run, to_call};
use crate::ask::india_day;
use crate::limits::Limits;
use crate::store::Store;

/// Reminders a day, for all visitors together. Each one is a run on our n8n plan.
pub const MAX_A_DAY: i64 = 50;
const SECONDS: u64 = 20;

/// The address of our n8n workflow, and the secret header that it asks for.
pub struct Hook {
    web: reqwest::Client,
    url: String,
    name: HeaderName,
    value: HeaderValue,
}

/// Where a reminder is sent.
pub enum Calendar {
    /// On AWS: read the address and the key from Secrets Manager when first needed.
    Secret { client: Client, id: String, hook: OnceCell<Hook> },
    /// In tests and on your own computer.
    Hook(Hook),
}

impl Hook {
    /// Errors never repeat the address or the key, because errors go into the log.
    pub fn new(url: &str, name: &str, value: &str) -> Result<Self, String> {
        let url = url.trim();
        if !url.starts_with("https://") && !url.starts_with("http://127.0.0.1:") {
            return Err("the n8n address must start with https://".to_string());
        }
        let mut value = HeaderValue::from_str(value.trim()).map_err(|_| "the n8n key is not usable")?;
        value.set_sensitive(true);
        Ok(Self {
            // Following a redirect could hand the key to somebody else.
            web: reqwest::Client::builder()
                .redirect(Policy::none())
                .timeout(Duration::from_secs(SECONDS))
                .build()
                .map_err(|e| e.without_url().to_string())?,
            url: url.to_string(),
            name: name.trim().parse().map_err(|_| "the n8n header name is not usable")?,
            value,
        })
    }

    /// Done only if n8n says "done" for this exact job. We never send it twice,
    /// because a slow answer could then mean two reminders.
    async fn add(&self, job: &Value) -> Result<(), String> {
        let sent = self.web.post(&self.url).header(&self.name, &self.value).json(job).send().await;
        let answer = sent.map_err(|e| e.without_url().to_string())?;
        let code = answer.status().as_u16();
        let body: Value = answer.json().await.unwrap_or_default();
        if code == 200 && body["result"] == "done" && body["action_id"] == job["action_id"] {
            return Ok(());
        }
        Err(format!("n8n answered with code {code}"))
    }
}

impl Calendar {
    pub fn secret(client: Client, id: String) -> Self {
        Self::Secret { client, id, hook: OnceCell::new() }
    }

    async fn hook(&self) -> Result<&Hook, String> {
        match self {
            Self::Hook(hook) => Ok(hook),
            Self::Secret { client, id, hook } => hook.get_or_try_init(|| read_hook(client, id)).await,
        }
    }
}

async fn read_hook(client: &Client, id: &str) -> Result<Hook, String> {
    let secret = client
        .get_secret_value()
        .secret_id(id)
        .send()
        .await
        .map_err(|e| format!("the n8n secret: {}", e.into_service_error()))?;
    let parts: Value = serde_json::from_str(secret.secret_string().unwrap_or_default())
        .map_err(|_| "the n8n secret is not JSON")?;
    let part = |key: &str| parts[key].as_str().ok_or(format!("the n8n secret has no {key}"));
    Hook::new(part("url")?, part("name")?, part("value")?)
}

/// Checks everything that is free first. Then the guard hands out the job, once,
/// and only for a plan that is approved, unchanged and not too old.
pub async fn remind(
    rulebook: &Rulebook,
    store: &Store,
    calendar: &Calendar,
    limits: &Limits,
    request: &Request,
    id: &str,
) -> Reply {
    const NO_STORE: &str = "Storage unavailable. Please try again.";
    if !good_session(&request.session) {
        return problem(400, "The X-Session header is missing or wrong.");
    }
    let Ok(saved) = store.load(&request.session).await else {
        return problem(503, NO_STORE);
    };
    if !saved.visitor.is_sample() {
        return problem(403, "Reminders go to our demo calendar, so they only work with the sample week.");
    }
    let collect = Request {
        door: Door::Automation,
        path: format!("/actions/{id}/collect"),
        ..request.clone()
    };
    // A dry run on a copy, so that a refused plan does not use up today's reminders.
    let dry = handle(rulebook, &mut saved.visitor.clone(), &to_call(&collect));
    if dry.code != 200 {
        return dry;
    }
    let Ok(hook) = calendar.hook().await.inspect_err(|e| eprintln!("calendar: {e}")) else {
        return problem(503, "The calendar is not connected right now. Your plan is still approved.");
    };
    match limits.may_remind(store, &request.ip, request.now).await {
        Ok(true) => {}
        Ok(false) => return problem(429, "You have added enough reminders for today. Your plan is still approved."),
        Err(_) => return problem(503, NO_STORE),
    }
    match store.count(&format!("reminders#{}", india_day(request.now)), MAX_A_DAY, request.now).await {
        Ok(true) => {}
        Ok(false) => return problem(429, "The demo calendar is full for today. Your plan is still approved."),
        Err(_) => return problem(503, NO_STORE),
    }
    let job = run(rulebook, store, &collect).await;
    if job.code != 200 {
        return job;
    }
    match hook.add(&job.body).await {
        Ok(()) => Reply { code: 200, body: json!({ "status": "added", "date": job.body["date"] }) },
        Err(e) => {
            eprintln!("calendar: {e}");
            problem(502, "We could not confirm that the reminder was added. Your plan is still approved.")
        }
    }
}
