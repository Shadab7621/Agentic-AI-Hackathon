use std::env;
use std::time::{SystemTime, UNIX_EPOCH};

use guard::rules::{Door, Rulebook};
use lambda_http::{Body, Error, Response, run, service_fn};
use serde_json::Value;
use server::app::{self, Request};
use server::ask::{Ai, ask};
use server::store::Store;

/// The biggest request we accept: 1 MB.
const MAX_BODY: usize = 1_000_000;

#[tokio::main]
async fn main() -> Result<(), Error> {
    // Each Lambda has one door, set when it is created. A request cannot change it.
    let door = match env::var("DOOR")?.as_str() {
        "user" => Door::User,
        "agent" => Door::Agent,
        other => return Err(format!("unknown door: {other}").into()),
    };
    let rulebook = Rulebook::load()?;
    let config = aws_config::load_defaults(aws_config::BehaviorVersion::latest()).await;
    let store = Store::Dynamo {
        client: aws_sdk_dynamodb::Client::new(&config),
        table: env::var("TABLE")?,
    };
    // Only Riya's door can send questions to the AI.
    let ai = env::var("AI").ok().map(|name| Ai::Lambda {
        client: aws_sdk_lambda::Client::new(&config),
        name,
    });
    let (rulebook, store, ai) = (&rulebook, &store, ai.as_ref());
    run(service_fn(move |request| answer(door, rulebook, store, ai, request))).await
}

async fn answer(
    door: Door,
    rulebook: &Rulebook,
    store: &Store,
    ai: Option<&Ai>,
    request: lambda_http::Request,
) -> Result<Response<Body>, Error> {
    let body: &[u8] = request.body().as_ref();
    if body.len() > MAX_BODY {
        return Ok(Response::builder().status(413).body(Body::Empty)?);
    }
    let request = Request {
        door,
        method: request.method().to_string(),
        path: request.uri().path().to_string(),
        session: request
            .headers()
            .get("x-session")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_string(),
        body: serde_json::from_slice(body).unwrap_or(Value::Null),
        now: SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs() as i64,
        new_id: uuid::Uuid::new_v4().to_string(),
    };
    let reply = match ai {
        Some(ai) if request.method == "POST" && request.path == "/ask" => ask(store, ai, &request).await,
        _ => app::run(rulebook, store, &request).await,
    };
    Ok(Response::builder()
        .status(reply.code)
        .header("content-type", "application/json")
        .header("cache-control", "no-store")
        .body(reply.body.to_string().into())?)
}
