use guard::api::Reply;
use guard::rules::Door;
use serde_json::{Value, json};
use server::app::Request;
use server::ask::{Ai, MAX_A_DAY, ask};
use server::limits::{ASKS_A_DAY, ASKS_A_MINUTE, Limits, REQUESTS_A_MINUTE};
use server::store::Store;

const NOW: i64 = 1_798_800_000;
const RIYA: &str = "session_one";

fn pretend(answer: Result<Value, String>) -> Ai {
    Ai::Function(Box::new(move |_| Box::pin(std::future::ready(answer.clone()))))
}

fn ai() -> Ai {
    pretend(Ok(json!({ "answer": "from the AI", "plan": null })))
}

async fn send(store: &Store, ai: &Ai, session: &str, body: Value, now: i64) -> Reply {
    ask_from("10.0.0.1", &Limits::Off, store, ai, session, body, now).await
}

async fn ask_from(
    ip: &str,
    limits: &Limits,
    store: &Store,
    ai: &Ai,
    session: &str,
    body: Value,
    now: i64,
) -> Reply {
    ask(store, ai, limits, &Request {
        ip: ip.to_string(),
        door: Door::User,
        method: "POST".to_string(),
        path: "/ask".to_string(),
        session: session.to_string(),
        body,
        now,
        new_id: "a1".to_string(),
    })
    .await
}

fn question() -> Value {
    json!({ "question": "Am I safe?" })
}

#[tokio::test]
async fn a_question_gets_the_ais_answer() {
    let reply = send(&Store::memory(), &ai(), RIYA, question(), NOW).await;
    assert_eq!((reply.code, &reply.body["answer"]), (200, &json!("from the AI")));
}

#[tokio::test]
async fn bad_questions_and_sessions_are_refused_and_not_counted() {
    let store = Store::memory();
    for body in [Value::Null, json!({ "question": "  " }), json!({ "question": "a".repeat(501) })] {
        assert_eq!(send(&store, &ai(), RIYA, body, NOW).await.code, 400);
    }
    assert_eq!(send(&store, &ai(), "bad", question(), NOW).await.code, 400);
    for _ in 0..MAX_A_DAY {
        assert_eq!(send(&store, &ai(), RIYA, question(), NOW).await.body["answer"], "from the AI");
    }
    let hindi = json!({ "question": "न".repeat(500) });
    assert_eq!(send(&store, &ai(), RIYA, hindi, NOW + 24 * 3600).await.code, 200);
}

#[tokio::test]
async fn nobody_gets_more_than_the_days_questions() {
    let store = Store::memory();
    for _ in 0..MAX_A_DAY {
        send(&store, &ai(), RIYA, question(), NOW).await;
    }
    for session in [RIYA, "session_two"] {
        let reply = send(&store, &ai(), session, question(), NOW).await;
        assert_eq!(reply.code, 200);
        assert_ne!(reply.body["answer"], "from the AI");
    }
    let tomorrow = send(&store, &ai(), RIYA, question(), NOW + 24 * 3600).await;
    assert_eq!(tomorrow.body["answer"], "from the AI");
}

#[tokio::test]
async fn a_switched_off_ai_is_never_asked() {
    let store = Store::memory();
    let mut saved = store.load(RIYA).await.unwrap();
    saved.visitor.ai_on = false;
    store.save(RIYA, &saved, NOW).await.unwrap();
    let reply = send(&store, &ai(), RIYA, question(), NOW).await;
    assert_eq!(reply.code, 200);
    assert_ne!(reply.body["answer"], "from the AI");
    assert_eq!(reply.body["plan"], Value::Null);
}

#[tokio::test]
async fn a_broken_ai_gives_a_clear_error() {
    let broken = pretend(Err("secret details".to_string()));
    let reply = send(&Store::memory(), &broken, RIYA, question(), NOW).await;
    assert_eq!(reply.code, 503);
    assert!(!reply.body.to_string().contains("secret"));
}

/// 400 questions at the same moment: exactly 300 may reach the AI.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn the_days_limit_holds_when_everybody_asks_at_once() {
    let (store, ai) = (std::sync::Arc::new(Store::memory()), std::sync::Arc::new(ai()));
    let tasks: Vec<_> = (0..400)
        .map(|i| {
            let (store, ai) = (store.clone(), ai.clone());
            tokio::spawn(async move { send(&store, &ai, &format!("session_{i}"), question(), NOW).await })
        })
        .collect();
    let mut answered = 0;
    for task in tasks {
        if task.await.unwrap().body["answer"] == "from the AI" {
            answered += 1;
        }
    }
    assert_eq!(answered, MAX_A_DAY);
}

fn on() -> Limits {
    Limits::from_setting(None)
}

#[test]
fn limits_are_on_unless_switched_off_on_purpose() {
    for setting in [None, Some("on"), Some("OFF"), Some("")] {
        assert!(matches!(Limits::from_setting(setting), Limits::On(_)));
    }
    assert!(matches!(Limits::from_setting(Some("off")), Limits::Off));
}

#[test]
fn one_address_gets_a_number_of_requests_each_minute() {
    let limits = on();
    for _ in 0..REQUESTS_A_MINUTE {
        assert!(limits.may_enter("10.0.0.1", NOW));
    }
    assert!(!limits.may_enter("10.0.0.1", NOW));
    assert!(limits.may_enter("10.0.0.2", NOW), "somebody else");
    assert!(limits.may_enter("10.0.0.1", NOW + 60), "the next minute");
}

#[test]
fn a_block_of_ipv6_addresses_counts_as_one_home() {
    let limits = on();
    for i in 0..REQUESTS_A_MINUTE {
        assert!(limits.may_enter(&format!("2001:db8:1:2::{i:x}"), NOW));
    }
    assert!(!limits.may_enter("2001:db8:1:2:ffff::1", NOW));
    assert!(limits.may_enter("2001:db8:1:3::1", NOW));
}

#[tokio::test]
async fn new_sessions_do_not_get_around_the_limit() {
    let (store, ai, limits) = (Store::memory(), ai(), on());
    for i in 0..ASKS_A_MINUTE {
        let reply = ask_from("10.0.0.1", &limits, &store, &ai, &format!("session_{i}"), question(), NOW).await;
        assert_eq!(reply.code, 200);
    }
    let reply = ask_from("10.0.0.1", &limits, &store, &ai, "session_new", question(), NOW).await;
    assert_eq!(reply.code, 429);
    let other = ask_from("10.0.0.2", &limits, &store, &ai, "session_new", question(), NOW).await;
    assert_eq!(other.code, 200, "somebody else may still ask");
}

#[tokio::test]
async fn a_blocked_spammer_does_not_use_up_everybodys_questions() {
    let (store, ai, limits) = (Store::memory(), ai(), on());
    let mut answered = 0;
    for i in 0..1_000 {
        let now = NOW + i * 15;
        if ask_from("10.0.0.1", &limits, &store, &ai, RIYA, question(), now).await.code == 200 {
            answered += 1;
        }
    }
    assert_eq!(answered, ASKS_A_DAY);
    assert_eq!(ask_from("10.0.0.2", &limits, &store, &ai, RIYA, question(), NOW).await.body["answer"], "from the AI");
}
