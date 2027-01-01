use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};

use crate::forecast::forecast;
use crate::report::Month;
use crate::rules::{Action as Step, Ask, Door, Rulebook};
use crate::types::Level;

/// A plan can be approved for 30 minutes.
pub const VALID_FOR_SECONDS: i64 = 30 * 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Pending,
    Approved,
    Collected,
    Rejected,
    Confirmed,
}

impl Status {
    fn name(self) -> &'static str {
        match self {
            Status::Pending => "pending",
            Status::Approved => "approved",
            Status::Collected => "collected",
            Status::Rejected => "rejected",
            Status::Confirmed => "confirmed",
        }
    }
}

/// One plan waiting for Riya's yes or no.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Plan {
    pub id: String,
    pub owner: String,
    pub title: String,
    pub skip: Vec<String>,
    pub left_paise: i64,
    pub expires_at: i64,
    /// Fingerprint of the month this plan was made from.
    pub month_print: String,
    pub status: Status,
}

/// What we found when we looked at the plan again.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Checks {
    pub expired: bool,
    pub hash_matches: bool,
    pub forecast_unchanged: bool,
    pub is_protected: bool,
}

/// A "no", with the rule that said it and a sentence for the screen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Refusal {
    pub rule: String,
    pub message: String,
}

fn fingerprint(value: serde_json::Value) -> String {
    Sha256::digest(value.to_string()).iter().map(|b| format!("{b:02x}")).collect()
}

/// Changes if the balance or any payment changes.
pub fn month_print(month: &Month) -> String {
    let payments: Vec<_> = month
        .payments
        .iter()
        .map(|p| json!([p.id, p.name, p.date, p.amount_paise, p.level]))
        .collect();
    fingerprint(json!([month.balance_paise, payments]))
}

/// Changes if any detail Riya was shown changes. The status is left out,
/// because it is meant to change.
pub fn plan_hash(plan: &Plan) -> String {
    fingerprint(json!([
        plan.id,
        plan.owner,
        plan.title,
        plan.skip,
        plan.left_paise,
        plan.expires_at,
        plan.month_print,
    ]))
}

/// Is any payment in this plan protected right now? One we cannot find
/// counts as protected, because we cannot be sure.
fn skips_protected(skip: &[String], month: &Month) -> bool {
    skip.iter().any(|id| {
        month
            .payments
            .iter()
            .find(|p| p.id == *id)
            .is_none_or(|p| p.level == Level::Protected)
    })
}

/// Who wants to do what, for the rulebook.
fn ask(door: Door, person: &str, step: Step, plan: &Plan, checks: Checks) -> Ask {
    Ask {
        door,
        person: person.to_string(),
        action: step,
        owner: plan.owner.clone(),
        kind: "skip_debit".to_string(),
        status: plan.status.name().to_string(),
        is_protected: checks.is_protected,
        ai_paused: false,
        proposals_today: 0,
        hash_matches: checks.hash_matches,
        expired: checks.expired,
        forecast_unchanged: checks.forecast_unchanged,
    }
}

fn refusal(rule: String, plan: &Plan, checks: Checks) -> Refusal {
    let message = if checks.is_protected {
        "This plan would skip a protected payment."
    } else if checks.expired {
        "This plan is more than 30 minutes old. Ask for a new one."
    } else if !checks.hash_matches {
        "This is not the plan you were shown."
    } else if !checks.forecast_unchanged {
        "Your balance or payments have changed. Ask for a new plan."
    } else if plan.status == Status::Pending {
        "This plan is not approved yet."
    } else if plan.status == Status::Rejected {
        "You said no to this plan."
    } else {
        "This plan was already used."
    };
    Refusal {
        rule,
        message: message.to_string(),
    }
}

/// Who is proposing, and what the rules need to know about them.
#[derive(Debug, Clone)]
pub struct Proposer {
    pub door: Door,
    pub person: String,
    pub ai_paused: bool,
    pub proposals_today: i64,
}

/// Makes a new plan that waits for Riya. Nothing happens until she approves.
pub fn propose(
    rulebook: &Rulebook,
    by: &Proposer,
    id: &str,
    skip: &[String],
    month: &Month,
    now: i64,
) -> Result<Plan, Refusal> {
    let names: Vec<&str> = month
        .payments
        .iter()
        .filter(|p| skip.contains(&p.id))
        .map(|p| p.name.as_str())
        .collect();
    let left_paise = forecast(month.balance_paise, &month.payments, skip)
        .iter()
        .map(|r| r.balance_after_paise)
        .min()
        .unwrap_or(month.balance_paise);
    let plan = Plan {
        id: id.to_string(),
        owner: by.person.clone(),
        title: format!("Pause {} once", names.join(" + ")),
        skip: skip.to_vec(),
        left_paise,
        expires_at: now + VALID_FOR_SECONDS,
        month_print: month_print(month),
        status: Status::Pending,
    };
    let checks = Checks {
        expired: false,
        hash_matches: true,
        forecast_unchanged: true,
        is_protected: skips_protected(skip, month),
    };
    let question = Ask {
        ai_paused: by.ai_paused,
        proposals_today: by.proposals_today,
        ..ask(by.door, &by.person, Step::ProposeAction, &plan, checks)
    };
    let answer = rulebook.check(&question);
    if !answer.allowed {
        return Err(refusal(answer.rule, &plan, checks));
    }
    if skip.is_empty() || left_paise < 0 {
        return Err(Refusal {
            rule: "The plan must work".to_string(),
            message: "This plan would not stop a payment from failing.".to_string(),
        });
    }
    Ok(plan)
}

/// Looks at the plan again, just before something happens.
fn check_again(plan: &Plan, shown_hash: &str, month: &Month, now: i64) -> Checks {
    Checks {
        expired: now >= plan.expires_at,
        hash_matches: shown_hash == plan_hash(plan),
        forecast_unchanged: month_print(month) == plan.month_print,
        is_protected: skips_protected(&plan.skip, month),
    }
}

/// Riya says yes to the exact plan she was shown.
pub fn approve(
    rulebook: &Rulebook,
    person: &str,
    plan: &Plan,
    shown_hash: &str,
    month: &Month,
    now: i64,
) -> Result<Plan, Refusal> {
    let checks = check_again(plan, shown_hash, month, now);
    let answer = rulebook.check(&ask(Door::User, person, Step::Approve, plan, checks));
    if !answer.allowed {
        return Err(refusal(answer.rule, plan, checks));
    }
    let mut approved = plan.clone();
    approved.status = Status::Approved;
    Ok(approved)
}

/// Riya says that she paused it in her UPI app.
pub fn confirm(
    rulebook: &Rulebook,
    person: &str,
    plan: &Plan,
    month: &Month,
    now: i64,
) -> Result<Plan, Refusal> {
    let mut checks = check_again(plan, &plan_hash(plan), month, now);
    checks.expired = false;
    let answer = rulebook.check(&ask(Door::User, person, Step::ConfirmDone, plan, checks));
    if !answer.allowed {
        return Err(refusal(answer.rule, plan, checks));
    }
    let mut confirmed = plan.clone();
    confirmed.status = Status::Confirmed;
    Ok(confirmed)
}

/// n8n collects an approved plan, once.
pub fn collect(
    rulebook: &Rulebook,
    plan: &Plan,
    shown_hash: &str,
    month: &Month,
    now: i64,
) -> Result<Plan, Refusal> {
    let checks = check_again(plan, shown_hash, month, now);
    let answer = rulebook.check(&ask(Door::Automation, "n8n", Step::Claim, plan, checks));
    if !answer.allowed {
        return Err(refusal(answer.rule, plan, checks));
    }
    let mut collected = plan.clone();
    collected.status = Status::Collected;
    Ok(collected)
}
