use std::collections::HashMap;
use std::sync::Mutex;

use aws_sdk_dynamodb::Client;
use aws_sdk_dynamodb::types::AttributeValue::{N, S};
use guard::api::Visitor;

use crate::ask::MAX_A_DAY;

/// A visitor's data is deleted after two days.
const KEEP_SECONDS: i64 = 2 * 24 * 3600;

/// A visitor, and how many times their data has been saved.
/// Version 0 means it has never been saved.
#[derive(Debug, Clone)]
pub struct Saved {
    pub visitor: Visitor,
    pub version: i64,
}

#[derive(Debug, PartialEq, Eq)]
pub enum SaveError {
    /// Another request saved first. Load again and try once more.
    Changed,
    Failed(String),
}

/// Where visitors are kept: memory for tests, DynamoDB on AWS.
pub enum Store {
    Memory { visitors: Mutex<HashMap<String, Saved>>, questions: Mutex<HashMap<i64, i64>> },
    Dynamo { client: Client, table: String },
}

impl Store {
    pub fn memory() -> Self {
        Self::Memory { visitors: Mutex::default(), questions: Mutex::default() }
    }

    pub async fn load(&self, id: &str) -> Result<Saved, String> {
        match self {
            Self::Memory { visitors, .. } => {
                let saved = memory_load(&visitors.lock().unwrap(), id);
                // Lets another request in, as a real database would.
                tokio::task::yield_now().await;
                Ok(saved)
            }
            Self::Dynamo { client, table } => dynamo_load(client, table, id).await,
        }
    }

    pub async fn save(&self, id: &str, saved: &Saved, now: i64) -> Result<(), SaveError> {
        match self {
            Self::Memory { visitors, .. } => memory_save(&mut visitors.lock().unwrap(), id, saved),
            Self::Dynamo { client, table } => dynamo_save(client, table, id, saved, now).await,
        }
    }

    /// Counts one AI question. False means the day's questions are used up.
    pub async fn count_question(&self, day: i64, now: i64) -> Result<bool, String> {
        match self {
            Self::Memory { questions, .. } => Ok(memory_count(&mut questions.lock().unwrap(), day)),
            Self::Dynamo { client, table } => dynamo_count(client, table, day, now).await,
        }
    }
}

async fn dynamo_load(client: &Client, table: &str, id: &str) -> Result<Saved, String> {
    let answer = client
        .get_item()
        .table_name(table)
        .key("id", S(id.to_string()))
        .consistent_read(true)
        .send()
        .await
        .map_err(|e| e.into_service_error().to_string())?;
    let Some(item) = answer.item else {
        return Ok(Saved { visitor: Visitor::new(), version: 0 });
    };
    let (Some(S(data)), Some(N(version))) = (item.get("data"), item.get("version")) else {
        return Err("a saved visitor has missing parts".to_string());
    };
    Ok(Saved {
        visitor: serde_json::from_str(data).map_err(|e| e.to_string())?,
        version: version.parse().map_err(|_| "a bad version number".to_string())?,
    })
}

/// The same rule as `memory_save`, but DynamoDB checks it.
async fn dynamo_save(
    client: &Client,
    table: &str,
    id: &str,
    saved: &Saved,
    now: i64,
) -> Result<(), SaveError> {
    let failed = |e: String| SaveError::Failed(e);
    let data = serde_json::to_string(&saved.visitor).map_err(|e| failed(e.to_string()))?;
    let put = client
        .put_item()
        .table_name(table)
        .item("id", S(id.to_string()))
        .item("data", S(data))
        .item("version", N((saved.version + 1).to_string()))
        .item("delete_after", N((now + KEEP_SECONDS).to_string()));
    let put = if saved.version == 0 {
        put.condition_expression("attribute_not_exists(id)")
    } else {
        put.condition_expression("version = :seen")
            .expression_attribute_values(":seen", N(saved.version.to_string()))
    };
    match put.send().await {
        Ok(_) => Ok(()),
        Err(e) => {
            let e = e.into_service_error();
            if e.is_conditional_check_failed_exception() {
                Err(SaveError::Changed)
            } else {
                Err(failed(e.to_string()))
            }
        }
    }
}

/// The same rule as `memory_count`. DynamoDB checks and adds in one step,
/// so two questions at the same moment cannot both take the last place.
async fn dynamo_count(client: &Client, table: &str, day: i64, now: i64) -> Result<bool, String> {
    let done = client
        .update_item()
        .table_name(table)
        // A session id cannot contain "#", so no visitor can reach this row.
        .key("id", S(format!("questions#{day}")))
        .update_expression("SET delete_after = :later ADD asked :one")
        .condition_expression("attribute_not_exists(asked) OR asked < :most")
        .expression_attribute_values(":later", N((now + KEEP_SECONDS).to_string()))
        .expression_attribute_values(":one", N("1".to_string()))
        .expression_attribute_values(":most", N(MAX_A_DAY.to_string()))
        .send()
        .await;
    match done {
        Ok(_) => Ok(true),
        Err(e) => {
            let e = e.into_service_error();
            if e.is_conditional_check_failed_exception() { Ok(false) } else { Err(e.to_string()) }
        }
    }
}

/// Counts one question for this day. False if the day is already full.
fn memory_count(questions: &mut HashMap<i64, i64>, day: i64) -> bool {
    let asked = questions.entry(day).or_insert(0);
    if *asked >= MAX_A_DAY {
        return false;
    }
    *asked += 1;
    true
}

/// Finds a visitor. Someone new gets a fresh copy of Riya's week.
fn memory_load(all: &HashMap<String, Saved>, id: &str) -> Saved {
    match all.get(id) {
        Some(saved) => saved.clone(),
        None => Saved { visitor: Visitor::new(), version: 0 },
    }
}

/// Saves only if nobody else saved since we loaded.
fn memory_save(all: &mut HashMap<String, Saved>, id: &str, saved: &Saved) -> Result<(), SaveError> {
    let current = memory_load(all, id).version;
    if current != saved.version {
        return Err(SaveError::Changed);
    }
    let mut next = saved.clone();
    next.version += 1;
    all.insert(id.to_string(), next);
    Ok(())
}
