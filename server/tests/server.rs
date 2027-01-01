use std::sync::Arc;

use guard::api::Reply;
use guard::rules::{Door, Rulebook};
use serde_json::{Value, json};
use server::app::{Request, run};
use server::store::{SaveError, Store};

const NOW: i64 = 1_798_800_000;
const RIYA: &str = "session_one";

fn request(session: &str, method: &str, path: &str, body: Value) -> Request {
    Request {
        door: Door::User,
        method: method.to_string(),
        path: path.to_string(),
        session: session.to_string(),
        body,
        now: NOW,
        new_id: "a1".to_string(),
    }
}

async fn send(store: &Store, session: &str, method: &str, path: &str, body: Value) -> Reply {
    run(&Rulebook::load().unwrap(), store, &request(session, method, path, body)).await
}

#[tokio::test]
async fn store_gives_someone_new_a_fresh_copy() {
    let saved = Store::memory().load("nobody").await.unwrap();
    assert_eq!(saved.version, 0);
    assert_eq!(saved.visitor.month.balance_paise, 1_950_000);
}

#[tokio::test]
async fn store_remembers_and_counts_each_save() {
    let store = Store::memory();
    for version in 0..3 {
        let mut saved = store.load(RIYA).await.unwrap();
        assert_eq!(saved.version, version);
        saved.visitor.proposals_today = version + 10;
        store.save(RIYA, &saved, NOW).await.unwrap();
    }
    assert_eq!(store.load(RIYA).await.unwrap().visitor.proposals_today, 12);
}

#[tokio::test]
async fn store_refuses_the_slower_of_two_saves() {
    let store = Store::memory();
    let first = store.load(RIYA).await.unwrap();
    let second = store.load(RIYA).await.unwrap();
    assert_eq!(store.save(RIYA, &first, NOW).await, Ok(()));
    assert_eq!(store.save(RIYA, &second, NOW).await, Err(SaveError::Changed));
}

#[tokio::test]
async fn app_answers_and_remembers() {
    let store = Store::memory();
    assert_eq!(send(&store, RIYA, "GET", "/forecast", Value::Null).await.body["status"], "at_risk");
    let plan = send(&store, RIYA, "POST", "/actions", json!({ "skip": ["gym"] })).await;
    let yes = json!({ "hash": plan.body["hash"] });
    assert_eq!(send(&store, RIYA, "POST", "/actions/a1/approve", yes).await.code, 200);
    assert_eq!(send(&store, RIYA, "POST", "/actions/a1/confirm", Value::Null).await.code, 200);
    assert_eq!(send(&store, RIYA, "GET", "/forecast", Value::Null).await.body["status"], "safe");
}

#[tokio::test]
async fn app_keeps_visitors_apart() {
    let store = Store::memory();
    let plan = send(&store, RIYA, "POST", "/actions", json!({ "skip": ["gym"] })).await;
    let yes = json!({ "hash": plan.body["hash"] });
    assert_eq!(send(&store, "session_two", "POST", "/actions/a1/approve", yes).await.code, 404);
}

#[tokio::test]
async fn app_refuses_bad_session_ids() {
    let long = "a".repeat(65);
    for bad in ["", "short", "has space", "../../etc", "नमस्ते", long.as_str()] {
        let answer = send(&Store::memory(), bad, "GET", "/forecast", Value::Null).await;
        assert_eq!(answer.code, 400, "{bad}");
    }
    let edge = "a".repeat(64);
    for good in ["cc_95b1-", edge.as_str()] {
        let answer = send(&Store::memory(), good, "GET", "/forecast", Value::Null).await;
        assert_eq!(answer.code, 200, "{good}");
    }
}

/// Twenty people press "yes" on the same plan at the same moment.
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn app_lets_only_one_yes_through() {
    let store = Arc::new(Store::memory());
    let plan = send(&store, RIYA, "POST", "/actions", json!({ "skip": ["gym"] })).await;
    let yes = json!({ "hash": plan.body["hash"] });
    let tasks: Vec<_> = (0..20)
        .map(|_| {
            let (store, yes) = (store.clone(), yes.clone());
            tokio::spawn(async move {
                send(&store, RIYA, "POST", "/actions/a1/approve", yes).await.code
            })
        })
        .collect();
    let mut approved = 0;
    for task in tasks {
        if task.await.unwrap() == 200 {
            approved += 1;
        }
    }
    assert_eq!(approved, 1);
}
