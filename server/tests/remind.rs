use std::sync::{Arc, Mutex};
use std::time::Duration;

use guard::api::Reply;
use guard::rules::{Door, Rulebook};
use serde_json::{Value, json};
use server::app::{Request, run};
use server::limits::{Limits, REMINDERS_A_DAY};
use server::remind::{Calendar, Hook, MAX_A_DAY, remind};
use server::store::Store;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

const NOW: i64 = 1_798_800_000;
const DAY: i64 = 24 * 3600;
const RIYA: &str = "session_one";
const KEY: &str = "only-a-test-key";

/// A pretend n8n on this computer. It keeps every request it gets.
struct N8n {
    url: String,
    seen: Arc<Mutex<Vec<String>>>,
}

/// `answer` makes the first line, extra headers and body from the job's id.
async fn n8n(answer: fn(&str) -> String) -> N8n {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/webhook/test", listener.local_addr().unwrap());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let all = seen.clone();
    tokio::spawn(async move {
        loop {
            let (mut stream, _) = listener.accept().await.unwrap();
            let all = all.clone();
            tokio::spawn(async move {
                let mut text = String::new();
                let mut part = [0; 4096];
                while !text.ends_with('}') {
                    let n = stream.read(&mut part).await.unwrap();
                    if n == 0 {
                        return;
                    }
                    text.push_str(std::str::from_utf8(&part[..n]).unwrap());
                }
                let job: Value = serde_json::from_str(text.split("\r\n\r\n").nth(1).unwrap()).unwrap();
                all.lock().unwrap().push(text);
                let _ = stream.write_all(answer(job["action_id"].as_str().unwrap()).as_bytes()).await;
            });
        }
    });
    N8n { url, seen }
}

fn http(first: &str, body: &str) -> String {
    format!("HTTP/1.1 {first}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}", body.len())
}

fn done(id: &str) -> String {
    http("200 OK", &json!({ "action_id": id, "result": "done" }).to_string())
}

fn calendar(n8n: &N8n) -> Calendar {
    Calendar::Hook(Hook::new(&n8n.url, "X-Webhook-Secret", KEY).unwrap())
}

fn request(session: &str, path: &str, body: Value, now: i64) -> Request {
    Request {
        door: Door::User,
        method: "POST".to_string(),
        path: path.to_string(),
        session: session.to_string(),
        ip: "10.0.0.1".to_string(),
        body,
        now,
        new_id: "a1".to_string(),
    }
}

async fn user(store: &Store, session: &str, path: &str, body: Value, now: i64) -> Reply {
    run(&Rulebook::load().unwrap(), store, &request(session, path, body, now)).await
}

/// Makes the gym plan and says yes to it. Gives back its code.
async fn approved(store: &Store, session: &str, now: i64) -> Value {
    let plan = user(store, session, "/actions", json!({ "skip": ["gym"] }), now).await;
    let hash = json!({ "hash": plan.body["hash"] });
    assert_eq!(user(store, session, "/actions/a1/approve", hash.clone(), now).await.code, 200);
    hash
}

async fn press(store: &Store, calendar: &Calendar, limits: &Limits, session: &str, hash: Value, now: i64) -> Reply {
    let request = request(session, "/actions/a1/remind", hash, now);
    remind(&Rulebook::load().unwrap(), store, calendar, limits, &request, "a1").await
}

#[tokio::test]
async fn an_approved_plan_becomes_one_reminder_for_tomorrow() {
    let (store, n8n) = (Store::memory(), n8n(done).await);
    let calendar = calendar(&n8n);
    let hash = approved(&store, RIYA, NOW).await;

    let reply = press(&store, &calendar, &Limits::Off, RIYA, hash.clone(), NOW).await;
    assert_eq!((reply.code, reply.body), (200, json!({ "status": "added", "date": "2027-01-02" })));

    let again = press(&store, &calendar, &Limits::Off, RIYA, hash, NOW).await;
    assert_eq!(again.code, 403, "one plan, one reminder");
    let seen = n8n.seen.lock().unwrap().clone();
    assert_eq!(seen.len(), 1);
    assert!(seen[0].to_lowercase().contains(&format!("x-webhook-secret: {KEY}")));
    let job: Value = serde_json::from_str(seen[0].split("\r\n\r\n").nth(1).unwrap()).unwrap();
    assert_eq!(job, json!({
        "action_id": "a1",
        "type": "calendar_reminder",
        "title": "Pause Gym once in your UPI app",
        "date": "2027-01-02",
    }));
    // She can still say that she paused it.
    assert_eq!(user(&store, RIYA, "/actions/a1/confirm", Value::Null, NOW).await.code, 200);
}

#[tokio::test]
async fn nothing_is_sent_without_a_yes_for_this_exact_plan() {
    let (store, n8n) = (Store::memory(), n8n(done).await);
    let (calendar, limits) = (calendar(&n8n), Limits::from_setting(None));
    let plan = user(&store, RIYA, "/actions", json!({ "skip": ["gym"] }), NOW).await;
    let hash = json!({ "hash": plan.body["hash"] });
    // Far more often than the limit, which these must not use up.
    for _ in 0..REMINDERS_A_DAY * 2 {
        assert_eq!(press(&store, &calendar, &limits, RIYA, hash.clone(), NOW).await.code, 403, "no yes yet");
    }
    user(&store, RIYA, "/actions/a1/approve", hash.clone(), NOW).await;
    for bad in [Value::Null, json!({}), json!({ "hash": "wrong" })] {
        assert_eq!(press(&store, &calendar, &limits, RIYA, bad, NOW).await.code, 403);
    }
    assert_eq!(press(&store, &calendar, &limits, RIYA, hash.clone(), NOW + 1800).await.code, 403, "too old");
    assert_eq!(press(&store, &calendar, &limits, "session_two", hash.clone(), NOW).await.code, 404, "not theirs");
    assert_eq!(press(&store, &calendar, &limits, "bad", hash.clone(), NOW).await.code, 400);
    assert!(n8n.seen.lock().unwrap().is_empty());
    assert_eq!(press(&store, &calendar, &limits, RIYA, hash, NOW).await.code, 200);
}

/// Our calendar is one demo calendar, so a visitor's own payments must not go there.
#[tokio::test]
async fn somebodys_own_payments_never_leave() {
    let (store, n8n) = (Store::memory(), n8n(done).await);
    let rows: Vec<Value> = [("10", 50_000), ("11", 50_000), ("12", 50_000)]
        .iter()
        .flat_map(|(month, amount)| {
            [("UPI/NETFLIX", *amount), ("UPI/HOUSE RENT", 900_000)].map(|(text, amount_paise)| {
                json!({ "date": format!("2026-{month}-05"), "description": text, "amount_paise": amount_paise, "direction": "debit" })
            })
        })
        .collect();
    let file = json!({ "opening_paise": null, "closing_paise": 920_000, "rows": rows });
    let week = user(&store, RIYA, "/rows", file, NOW).await.body;
    let pick = week["fixes"][0]["skip"].clone();
    assert!(pick.is_array(), "this file needs a fix: {week}");
    let plan = user(&store, RIYA, "/actions", json!({ "skip": pick }), NOW).await;
    let hash = json!({ "hash": plan.body["hash"] });
    assert_eq!(user(&store, RIYA, "/actions/a1/approve", hash.clone(), NOW).await.code, 200);
    let reply = press(&store, &calendar(&n8n), &Limits::Off, RIYA, hash, NOW).await;
    assert_eq!(reply.code, 403);
    assert!(reply.body["message"].as_str().unwrap().contains("sample week"));
    assert!(n8n.seen.lock().unwrap().is_empty());
}

/// Anything but a clear "done" for this job is not a success, and is never tried twice.
#[tokio::test]
async fn we_only_say_added_when_n8n_says_done() {
    let bad: [fn(&str) -> String; 7] = [
        |id| http("400 Bad Request", &json!({ "action_id": id, "result": "failed" }).to_string()),
        |id| http("200 OK", &json!({ "action_id": id, "result": "failed" }).to_string()),
        |_| http("200 OK", r#"{"action_id":"another","result":"done"}"#),
        |_| http("200 OK", "<html>not JSON</html>"),
        |_| http("403 Forbidden", "Authorization data is wrong!"),
        |_| "HTTP/1.1 302 Found\r\nlocation: https://example.com/\r\ncontent-length: 0\r\n\r\n".to_string(),
        |_| String::new(),
    ];
    for answer in bad {
        let (store, n8n) = (Store::memory(), n8n(answer).await);
        let calendar = calendar(&n8n);
        let hash = approved(&store, RIYA, NOW).await;
        let reply = press(&store, &calendar, &Limits::Off, RIYA, hash.clone(), NOW).await;
        assert_eq!(reply.code, 502);
        assert!(!reply.body.to_string().contains(KEY) && !reply.body.to_string().contains("127.0.0.1"));
        assert_eq!(press(&store, &calendar, &Limits::Off, RIYA, hash, NOW).await.code, 403);
        assert_eq!(n8n.seen.lock().unwrap().len(), 1);
        assert_eq!(user(&store, RIYA, "/actions/a1/confirm", Value::Null, NOW).await.code, 200, "the app goes on");
    }
}

#[tokio::test]
async fn reminders_have_a_limit_for_one_address_and_for_everybody() {
    let (store, n8n) = (Store::memory(), n8n(done).await);
    let (calendar, on) = (calendar(&n8n), Limits::from_setting(None));
    let mut sent = 0;
    let mut next = async |limits: &Limits, now: i64| {
        sent += 1;
        let session = format!("session_{sent}");
        let hash = approved(&store, &session, now).await;
        press(&store, &calendar, limits, &session, hash, now).await.code
    };
    for _ in 0..REMINDERS_A_DAY {
        assert_eq!(next(&on, NOW).await, 200);
    }
    assert_eq!(next(&on, NOW).await, 429, "one address");
    for _ in REMINDERS_A_DAY..MAX_A_DAY {
        assert_eq!(next(&Limits::Off, NOW).await, 200);
    }
    assert_eq!(next(&Limits::Off, NOW).await, 429, "everybody");
    assert_eq!(next(&on, NOW + DAY).await, 200, "a new day");
}

/// Forty presses at the same moment are still one reminder.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn many_presses_at_once_send_one_reminder() {
    let n8n = n8n(done).await;
    let (store, calendar) = (Arc::new(Store::memory()), Arc::new(calendar(&n8n)));
    let hash = approved(&store, RIYA, NOW).await;
    let tasks: Vec<_> = (0..40)
        .map(|_| {
            let (store, calendar, hash) = (store.clone(), calendar.clone(), hash.clone());
            tokio::spawn(async move { press(&store, &calendar, &Limits::Off, RIYA, hash, NOW).await.code })
        })
        .collect();
    let mut added = 0;
    for task in tasks {
        added += i32::from(task.await.unwrap() == 200);
    }
    tokio::time::sleep(Duration::from_millis(50)).await;
    assert_eq!((added, n8n.seen.lock().unwrap().len()), (1, 1));
}

#[test]
fn a_bad_secret_is_refused_without_repeating_it() {
    for (url, name, value) in [
        ("http://example.com/hook", "X-Key", KEY),
        ("", "X-Key", KEY),
        ("https://example.com", "not a name", KEY),
        ("https://example.com", "X-Key", "two\nlines"),
    ] {
        let error = Hook::new(url, name, value).err().unwrap();
        assert!(!error.contains("example.com") && !error.contains(KEY) && !error.contains("lines"), "{error}");
    }
    assert!(Hook::new(" https://example.com/hook ", " X-Key ", " key ").is_ok(), "spaces from copying are fine");
}
