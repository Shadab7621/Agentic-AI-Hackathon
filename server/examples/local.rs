//! Close Call on your own computer, without AWS. Data is kept in memory only.
//!
//!   cargo run --example local
//!
//! The website:  http://localhost:8787   (Riya's door)
//! The AI:       http://localhost:8788   (the AI's own door)
//! Pretend n8n:  http://localhost:8789   (says "done", and prints the job)
//!
//! LIMITS=on     switches the spam limits on (they are off here, for testing)
//! AI=pretend    a pretend AI, free (this is the default)
//! AI=nova       the real AI, about 1 cent a question. Needs AWS_PROFILE.

use std::env;
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;

use guard::rules::{Door, Rulebook};
use serde_json::Value;
use server::ask::{Ai, Later};
use server::limits::Limits;
use server::remind::{Calendar, Hook};
use server::service::{Raw, Service};
use server::store::Store;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::process::Command;

const WEBSITE: &str = "http://localhost:3000";
const AGENT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../agent");

/// Runs the same agent code as on AWS, but as a program on this computer.
fn ask_node(event: Value) -> Later {
    Box::pin(async move {
        let mut node = Command::new("node")
            .arg("test/local.ts")
            .current_dir(AGENT)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| e.to_string())?;
        let mut input = node.stdin.take().ok_or("no input")?;
        input.write_all(event.to_string().as_bytes()).await.map_err(|e| e.to_string())?;
        drop(input);
        let done = tokio::time::timeout(Duration::from_secs(50), node.wait_with_output())
            .await
            .map_err(|_| "too slow")?
            .map_err(|e| e.to_string())?;
        serde_json::from_slice(&done.stdout).map_err(|e| e.to_string())
    })
}

/// Reads one small HTTP request. Enough for testing, not for the internet.
async fn talk(mut stream: TcpStream, service: Arc<Service>) -> std::io::Result<()> {
    let mut data = Vec::new();
    let mut part = [0; 16_384];
    let (head, start) = loop {
        let n = stream.read(&mut part).await?;
        if n == 0 || data.len() > 64_000 {
            return Ok(());
        }
        data.extend_from_slice(&part[..n]);
        if let Some(i) = data.windows(4).position(|w| w == b"\r\n\r\n") {
            break (String::from_utf8_lossy(&data[..i]).into_owned(), i + 4);
        }
    };
    let header = |name: &str| {
        head.lines()
            .filter_map(|line| line.split_once(':'))
            .find(|(n, _)| n.eq_ignore_ascii_case(name))
            .map_or("", |(_, v)| v.trim())
    };
    let length: usize = header("content-length").parse().unwrap_or(0);
    while data.len() - start < length.min(2_000_000) {
        let n = stream.read(&mut part).await?;
        if n == 0 {
            break;
        }
        data.extend_from_slice(&part[..n]);
    }
    let mut first = head.lines().next().unwrap_or("").split(' ');
    let (method, path) = (first.next().unwrap_or(""), first.next().unwrap_or(""));

    let (code, body) = if method == "OPTIONS" {
        (204, String::new())
    } else {
        let path = path.split('?').next().unwrap_or("");
        let ip = "127.0.0.1";
        let raw = Raw { method, path, session: header("x-session"), ip, body: &data[start..] };
        let reply = service.answer(raw).await;
        (reply.code, reply.body.to_string())
    };
    let answer = format!(
        "HTTP/1.1 {code} X\r\ncontent-type: application/json\r\ncontent-length: {}\r\n\
         access-control-allow-origin: {WEBSITE}\r\naccess-control-allow-methods: GET, POST, PUT\r\n\
         access-control-allow-headers: content-type, x-session\r\nconnection: close\r\n\r\n{body}",
        body.len()
    );
    stream.write_all(answer.as_bytes()).await?;
    stream.shutdown().await
}

async fn open(port: u16, service: Service) -> std::io::Result<()> {
    // Only this computer can connect.
    let listener = TcpListener::bind(("127.0.0.1", port)).await?;
    let service = Arc::new(service);
    loop {
        let (stream, _) = listener.accept().await?;
        tokio::spawn(talk(stream, service.clone()));
    }
}

/// A pretend n8n, so that testing uses no real runs. It checks the key as n8n does.
async fn pretend_n8n() -> std::io::Result<()> {
    let listener = TcpListener::bind(("127.0.0.1", 8789)).await?;
    loop {
        let (mut stream, _) = listener.accept().await?;
        tokio::spawn(async move {
            let mut text = String::new();
            let mut part = [0; 4096];
            while !text.ends_with('}') && text.len() < 10_000 {
                match stream.read(&mut part).await {
                    Ok(n) if n > 0 => text.push_str(&String::from_utf8_lossy(&part[..n])),
                    _ => return,
                }
            }
            let job: Value = text.split_once("\r\n\r\n").and_then(|(_, b)| serde_json::from_str(b).ok()).unwrap_or_default();
            let known = text.to_lowercase().contains("x-webhook-secret: pretend");
            println!("Pretend n8n got {job} (right key: {known})");
            let (code, result) = if known { (200, "done") } else { (403, "failed") };
            let body = serde_json::json!({ "action_id": job["action_id"], "result": result }).to_string();
            let answer = format!("HTTP/1.1 {code} X\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}", body.len());
            let _ = stream.write_all(answer.as_bytes()).await;
        });
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let store = Arc::new(Store::memory());
    let on = env::var("LIMITS").is_ok_and(|v| v == "on");
    let setting = if on { "on" } else { "off" };
    let door = |door, ai, calendar| -> Result<Service, String> {
        Ok(Service {
            door,
            rulebook: Rulebook::load()?,
            store: store.clone(),
            ai,
            calendar,
            limits: Limits::from_setting(Some(setting)),
        })
    };
    let hook = Hook::new("http://127.0.0.1:8789/", "X-Webhook-Secret", "pretend")?;
    let user = door(Door::User, Some(Ai::Function(Box::new(ask_node))), Some(Calendar::Hook(hook)))?;
    let agent = door(Door::Agent, None, None)?;
    println!("Close Call is ready on http://localhost:8787 (spam limits: {setting})");
    tokio::try_join!(open(8787, user), open(8788, agent), pretend_n8n())?;
    Ok(())
}
