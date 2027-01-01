use guard::api::Reply;
use guard::rules::Door;
use serde_json::{Value, json};
use server::app::Request;
use server::ask::{Ai, MAX_A_DAY, ask};
use server::store::Store;

const NOW: i64 = 1_798_800_000;
const RIYA: &str = "session_one";

fn ai() -> Ai {
    Ai::Pretend(Ok(json!({ "answer": "from the AI", "plan": null })))
}

async fn send(store: &Store, ai: &Ai, session: &str, body: Value, now: i64) -> Reply {
    ask(store, ai, &Request {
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
    let broken = Ai::Pretend(Err("secret details".to_string()));
    let reply = send(&Store::memory(), &broken, RIYA, question(), NOW).await;
    assert_eq!(reply.code, 503);
    assert!(!reply.body.to_string().contains("secret"));
}
