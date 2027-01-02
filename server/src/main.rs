use std::env;
use std::sync::Arc;

use guard::rules::{Door, Rulebook};
use lambda_http::request::RequestContext;
use lambda_http::{Body, Error, RequestExt, Response, run, service_fn};
use server::ask::Ai;
use server::limits::Limits;
use server::remind::Calendar;
use server::service::{Raw, Service};
use server::store::Store;

#[tokio::main]
async fn main() -> Result<(), Error> {
    // Each Lambda has one door, set when it is created. A request cannot change it.
    let door = match env::var("DOOR")?.as_str() {
        "user" => Door::User,
        "agent" => Door::Agent,
        other => return Err(format!("unknown door: {other}").into()),
    };
    let config = aws_config::load_defaults(aws_config::BehaviorVersion::latest()).await;
    let service = Service {
        door,
        rulebook: Rulebook::load()?,
        store: Arc::new(Store::Dynamo {
            client: aws_sdk_dynamodb::Client::new(&config),
            table: env::var("TABLE")?,
        }),
        ai: env::var("AI").ok().map(|name| Ai::Lambda {
            client: aws_sdk_lambda::Client::new(&config),
            name,
        }),
        calendar: env::var("CALENDAR")
            .ok()
            .map(|secret| Calendar::secret(aws_sdk_secretsmanager::Client::new(&config), secret)),
        limits: Limits::from_setting(env::var("LIMITS").ok().as_deref()),
    };
    let service = &service;
    run(service_fn(move |request| answer(service, request))).await
}

/// The visitor's address, as AWS saw it.
fn ip_of(request: &lambda_http::Request) -> String {
    match request.request_context_ref() {
        Some(RequestContext::ApiGatewayV2(context)) => context.http.source_ip.clone().unwrap_or_default(),
        _ => String::new(),
    }
}

async fn answer(service: &Service, request: lambda_http::Request) -> Result<Response<Body>, Error> {
    let session = request.headers().get("x-session").and_then(|v| v.to_str().ok()).unwrap_or("");
    let reply = service
        .answer(Raw {
            method: request.method().as_str(),
            path: request.uri().path(),
            session,
            ip: &ip_of(&request),
            body: request.body().as_ref(),
        })
        .await;
    Ok(Response::builder()
        .status(reply.code)
        .header("content-type", "application/json")
        .header("cache-control", "no-store")
        .body(reply.body.to_string().into())?)
}
