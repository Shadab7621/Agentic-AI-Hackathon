use std::pin::Pin;

use aws_sdk_lambda::Client;
use aws_sdk_lambda::primitives::Blob;
use guard::api::Reply;
use serde_json::{Value, json};

use crate::app::{Request, good_session, problem};
use crate::limits::Limits;
use crate::store::Store;

/// AI questions a day, for all visitors together. This protects the AWS credit.
pub const MAX_A_DAY: i64 = 300;
const MAX_LETTERS: usize = 500;

/// The answer, later.
pub type Later = Pin<Box<dyn Future<Output = Result<Value, String>> + Send>>;

/// Who answers questions: the AI's own Lambda on AWS, or any function in tests
/// and on your own computer. Both get `{ "session", "question" }`.
pub enum Ai {
    Lambda { client: Client, name: String },
    Function(Box<dyn Fn(Value) -> Later + Send + Sync>),
}

impl Ai {
    /// Sends the question. Gives back `{ "answer", "plan" }`.
    async fn answer(&self, session: &str, question: &str) -> Result<Value, String> {
        let event = json!({ "session": session, "question": question });
        let (client, name) = match self {
            Self::Function(answer) => return answer(event).await,
            Self::Lambda { client, name } => (client, name),
        };
        let done = client
            .invoke()
            .function_name(name)
            .payload(Blob::new(event.to_string()))
            .send()
            .await
            .map_err(|e| e.into_service_error().to_string())?;
        if let Some(error) = done.function_error {
            return Err(error);
        }
        let bytes = done.payload.map(Blob::into_inner).unwrap_or_default();
        serde_json::from_slice(&bytes).map_err(|e| e.to_string())
    }
}

/// An answer that did not come from the AI.
fn ours(text: &str) -> Reply {
    Reply { code: 200, body: json!({ "answer": text, "plan": null }) }
}

/// The day in India, as a number that goes up by one at midnight.
pub(crate) fn india_day(now: i64) -> i64 {
    (now + 5 * 3600 + 1800) / (24 * 3600)
}

/// The question without spaces around it, if it is not empty and not too long.
fn question_in(body: &Value) -> Option<&str> {
    let question = body["question"].as_str()?.trim();
    let letters = question.chars().count();
    (1..=MAX_LETTERS).contains(&letters).then_some(question)
}

/// Checks everything that is free first, and only then asks the AI.
pub async fn ask(store: &Store, ai: &Ai, limits: &Limits, request: &Request) -> Reply {
    if !good_session(&request.session) {
        return problem(400, "The X-Session header is missing or wrong.");
    }
    let Some(question) = question_in(&request.body) else {
        return problem(400, "Ask a question of up to 500 letters.");
    };
    let Ok(saved) = store.load(&request.session).await else {
        return problem(503, "Storage unavailable. Please try again.");
    };
    if !saved.visitor.ai_on {
        return ours("The AI is switched off. Your forecast and the smallest fix still work without it.");
    }
    // One visitor's own limits come first, so that spam cannot use up everybody's questions.
    match limits.may_ask(store, &request.ip, request.now).await {
        Ok(None) => {}
        Ok(Some(no)) => return problem(429, no),
        Err(_) => return problem(503, "Storage unavailable. Please try again."),
    }
    let today = format!("questions#{}", india_day(request.now));
    match store.count(&today, MAX_A_DAY, request.now).await {
        Ok(true) => {}
        Ok(false) => return ours("The AI has answered enough questions today. Your forecast and the smallest fix still work without it."),
        Err(_) => return problem(503, "Storage unavailable. Please try again."),
    }
    match ai.answer(&request.session, question).await {
        Ok(answer) => Reply { code: 200, body: answer },
        Err(_) => problem(503, "The AI is busy. Please try again in a minute."),
    }
}
