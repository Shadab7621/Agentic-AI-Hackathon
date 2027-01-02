use std::sync::LazyLock;

use chrono::{DateTime, Days, NaiveDate, SecondsFormat};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::approval::{
    Plan, Proposer, Refusal, Status, approve, collect, confirm, plan_hash, propose,
};
use crate::attack::attack;
use crate::recurring::find_recurring;
use crate::report::{CheckResult, DataCheck, Month, build_report, what_ifs};
use crate::rules::{Action as Step, Ask, Door, Rulebook};
use crate::summary::{Overview, make_overview};
use crate::types::{Level, Payment};
use crate::upload::{BankRow, balance_after, check_rows, clean_text, good_date};

/// Every visitor is Riya, with their own private copy of her month.
const PERSON: &str = "riya";
/// Riya's invented bank file, the same as in demo-data.
const DEMO_ROWS: &str = include_str!("../data/riya_rows.json");
/// "Today" in Riya's story, so that the demo is the same on every day.
const DEMO_TODAY: &str = "2027-01-01";
const MAX_ROWS: usize = 2_000;
/// We remember this many plans for one visitor. The oldest is forgotten first.
pub const MAX_PLANS: usize = 30;
/// One plan can skip at most this many payments.
const MAX_SKIP: usize = 50;
/// Ten crore rupees. Nothing in a personal account should be bigger.
const MAX_PAISE: i64 = 10_000_000_000;

/// Riya's week is the same for everybody, so we work it out only once.
static RIYA: LazyLock<Visitor> = LazyLock::new(Visitor::make);

/// Everything we remember about one visitor.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Visitor {
    pub month: Month,
    pub overview: Overview,
    pub plans: Vec<Plan>,
    pub ai_on: bool,
    pub proposals_today: i64,
    pub proposals_day: String,
}

/// One request from a screen, the AI or n8n.
#[derive(Debug, Clone)]
pub struct Call {
    pub door: Door,
    pub method: String,
    pub path: String,
    pub body: Value,
    pub now: i64,
    pub new_id: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Reply {
    pub code: u16,
    pub body: Value,
}

impl Visitor {
    /// A fresh copy of Riya's week.
    pub fn new() -> Self {
        RIYA.clone()
    }

    /// True while every payment here is one from Riya's invented week.
    /// Somebody's own payments must never reach our demo calendar.
    pub fn is_sample(&self) -> bool {
        self.month.payments.iter().all(|p| RIYA.month.payments.contains(p))
    }

    fn make() -> Self {
        let payment = |id: &str, name: &str, day: u32, amount_paise, level| Payment {
            id: id.to_string(),
            name: name.to_string(),
            date: format!("2027-01-{day:02}"),
            amount_paise,
            level,
        };
        let month = Month {
                today: DEMO_TODAY.to_string(),
                balance_paise: 1_950_000,
                cushion_paise: 50_000,
                possible_charges_paise: 120_000,
                data_check: DataCheck { result: CheckResult::Ok, gap_paise: 0 },
                payments: vec![
                    payment("gym", "Gym", 4, 149_900, Level::Optional),
                    payment("netflix", "Netflix", 4, 64_900, Level::Optional),
                    payment("rent", "Rent", 5, 1_400_000, Level::Protected),
                    payment("emi", "Laptop EMI", 6, 420_000, Level::Protected),
                    payment("phone", "Phone", 7, 59_900, Level::Protected),
                ],
            };
        let rows: Vec<BankRow> = serde_json::from_str(DEMO_ROWS).unwrap_or_default();
        Self {
            overview: make_overview(&rows, &month),
            month,
            plans: Vec::new(),
            ai_on: true,
            proposals_today: 0,
            proposals_day: String::new(),
        }
    }
}

impl Default for Visitor {
    fn default() -> Self {
        Self::new()
    }
}

fn reply(code: u16, body: Value) -> Reply {
    Reply { code, body }
}

fn not_found() -> Reply {
    reply(404, json!({ "message": "Not found" }))
}

fn refused(no: Refusal) -> Reply {
    reply(403, json!({ "status": "refused", "rule": no.rule, "message": no.message }))
}

/// The plan as the approval screen expects it.
fn plan_json(plan: &Plan) -> Value {
    let expires_at = DateTime::from_timestamp(plan.expires_at, 0)
        .map_or_else(String::new, |t| t.to_rfc3339_opts(SecondsFormat::Secs, true));
    json!({
        "id": plan.id,
        "title": plan.title,
        "skip": plan.skip,
        "left_paise": plan.left_paise,
        "status": plan.status,
        "hash": plan_hash(plan),
        "expires_at": expires_at,
    })
}

/// The payment ids in `{ "skip": ["gym"] }`. Repeated ids count once.
/// None means that this is not a list of ids, or that it is far too long.
fn skip_list(body: &Value) -> Option<Vec<String>> {
    let list = body["skip"].as_array()?;
    if list.len() > MAX_SKIP {
        return None;
    }
    let mut skip: Vec<String> = Vec::new();
    for id in list {
        let id = id.as_str()?;
        if !skip.iter().any(|s| s == id) {
            skip.push(id.to_string());
        }
    }
    Some(skip)
}

fn forecast_reply(visitor: &Visitor) -> Reply {
    match build_report(&visitor.month) {
        Ok(report) => reply(200, json!(report)),
        Err(_) => reply(422, json!({ "message": "More than 12 payments could be skipped. We cannot check that many." })),
    }
}

/// The same forecast for the AI, with every "what if she skips this" worked out.
fn forecast_for_ai(visitor: &Visitor) -> Reply {
    let mut answer = forecast_reply(visitor);
    if let Ok(report) = build_report(&visitor.month) {
        answer.body["what_if"] = json!(what_ifs(&visitor.month, &report));
    }
    answer
}

#[derive(Deserialize)]
struct Upload {
    opening_paise: Option<i64>,
    closing_paise: Option<i64>,
    rows: Vec<BankRow>,
}

/// The day we look ahead from. A file that ends in the month before Riya's day
/// uses her day. Any other file starts from the day after its last row.
fn today_for(last_row: &str) -> String {
    let (Ok(last), Ok(demo)) = (last_row.parse::<NaiveDate>(), DEMO_TODAY.parse::<NaiveDate>()) else {
        return DEMO_TODAY.to_string();
    };
    if (0..=31).contains(&(demo - last).num_days()) {
        return DEMO_TODAY.to_string();
    }
    last.checked_add_days(Days::new(1)).unwrap_or(last).to_string()
}

/// Replaces Riya's month with the one in an uploaded bank file.
fn save_rows(visitor: &mut Visitor, call: &Call) -> Reply {
    let bad = |message: &str| reply(400, json!({ "message": message }));
    let Ok(mut upload) = serde_json::from_value::<Upload>(call.body.clone()) else {
        return bad("We could not read this file.");
    };
    if upload.rows.is_empty() || upload.rows.len() > MAX_ROWS {
        return bad("The file must have between 1 and 2,000 rows.");
    }
    let size_ok = |paise: i64| (-MAX_PAISE..=MAX_PAISE).contains(&paise);
    let balances_ok = [upload.opening_paise, upload.closing_paise].into_iter().flatten().all(size_ok);
    let rows_ok = upload
        .rows
        .iter()
        .all(|r| good_date(&r.date) && (0..=MAX_PAISE).contains(&r.amount_paise));
    if !balances_ok || !rows_ok {
        return bad("A row has a wrong date, or an amount above ₹10 crore.");
    }
    // Without a balance we cannot say anything. We never use an old one instead.
    let end = upload.closing_paise.or_else(|| upload.opening_paise.map(|o| balance_after(o, &upload.rows)));
    let Some(balance_paise) = end else {
        return bad("Tell us your balance now. We cannot check your payments without it.");
    };
    for row in &mut upload.rows {
        row.description = clean_text(&row.description);
    }
    upload.rows.sort_by(|a, b| a.date.cmp(&b.date));

    // Work on a copy, so that a file we refuse changes nothing.
    let mut next = visitor.clone();
    let month = &mut next.month;
    month.today = today_for(&upload.rows[upload.rows.len() - 1].date);
    month.data_check = check_rows(upload.opening_paise, upload.closing_paise, &upload.rows);
    month.balance_paise = balance_paise;
    month.payments = find_recurring(&upload.rows, &month.today);
    next.overview = make_overview(&upload.rows, month);
    next.plans.clear();
    let answer = forecast_reply(&next);
    if answer.code == 200 {
        *visitor = next;
    }
    answer
}

/// Riya says no.
fn no(visitor: &mut Visitor, id: &str) -> Reply {
    match visitor.plans.iter_mut().find(|p| p.id == id && p.status == Status::Pending) {
        Some(plan) => {
            plan.status = Status::Rejected;
            reply(200, json!({ "status": "rejected" }))
        }
        None => not_found(),
    }
}

/// Riya says "It's paused". Only now does the forecast count it.
fn paused(rulebook: &Rulebook, visitor: &mut Visitor, call: &Call, id: &str) -> Reply {
    let Some(i) = visitor.plans.iter().position(|p| p.id == id) else {
        return not_found();
    };
    match confirm(rulebook, PERSON, &visitor.plans[i], &visitor.month, call.now) {
        Ok(done) => {
            visitor.month.payments.retain(|p| !done.skip.contains(&p.id));
            visitor.plans[i] = done;
            reply(200, json!({ "status": "confirmed" }))
        }
        Err(no) => refused(no),
    }
}

/// n8n gets the job from an approved plan, once. The reminder is for tomorrow,
/// because a pause should be done early.
fn job(rulebook: &Rulebook, visitor: &mut Visitor, call: &Call, id: &str) -> Reply {
    let Some(i) = visitor.plans.iter().position(|p| p.id == id) else {
        return not_found();
    };
    let shown = call.body["hash"].as_str().unwrap_or("");
    match collect(rulebook, &visitor.plans[i], shown, &visitor.month, call.now) {
        Ok(collected) => {
            let job = json!({
                "action_id": collected.id,
                "type": "calendar_reminder",
                "title": format!("{} in your UPI app", collected.title),
                "date": india_date(call.now, 1),
            });
            visitor.plans[i] = collected;
            reply(200, job)
        }
        Err(no) => refused(no),
    }
}

/// With the AI switched off, the AI cannot even read.
fn ai_may_read(rulebook: &Rulebook, visitor: &Visitor) -> Result<(), Refusal> {
    let answer = rulebook.check(&Ask {
        door: Door::Agent,
        person: PERSON.to_string(),
        action: Step::Read,
        owner: PERSON.to_string(),
        kind: "account".to_string(),
        status: "none".to_string(),
        is_protected: false,
        ai_paused: !visitor.ai_on,
        proposals_today: visitor.proposals_today,
        hash_matches: false,
        expired: false,
        forecast_unchanged: false,
    });
    if answer.allowed {
        return Ok(());
    }
    Err(Refusal { rule: answer.rule, message: "The AI is switched off.".to_string() })
}

/// The real date in India, some days from now.
fn india_date(now: i64, days: i64) -> String {
    const INDIA: i64 = 5 * 3600 + 1800;
    DateTime::from_timestamp(now + INDIA + days * 24 * 3600, 0)
        .map_or_else(String::new, |t| t.date_naive().to_string())
}

/// The daily count starts again at midnight in India.
fn start_new_day(visitor: &mut Visitor, now: i64) {
    let day = india_date(now, 0);
    if visitor.proposals_day != day {
        visitor.proposals_day = day;
        visitor.proposals_today = 0;
    }
}

/// Every request comes through here.
pub fn handle(rulebook: &Rulebook, visitor: &mut Visitor, call: &Call) -> Reply {
    let parts: Vec<&str> = call.path.trim_matches('/').split('/').collect();
    match call.door {
        Door::User => user_door(rulebook, visitor, call, &parts),
        Door::Agent => agent_door(rulebook, visitor, call, &parts),
        Door::Automation => match (call.method.as_str(), parts.as_slice()) {
            ("POST", ["actions", id, "collect"]) => job(rulebook, visitor, call, id),
            _ => not_found(),
        },
    }
}

/// What the screens can ask for.
fn user_door(rulebook: &Rulebook, visitor: &mut Visitor, call: &Call, parts: &[&str]) -> Reply {
    match (call.method.as_str(), parts) {
        ("GET", ["forecast"]) => forecast_reply(visitor),
        ("GET", ["month"]) => reply(200, json!(visitor.overview)),
        ("POST", ["rows"]) => save_rows(visitor, call),
        ("GET", ["actions"]) => reply(200, visitor.plans.iter().map(plan_json).collect()),
        ("POST", ["actions"]) => new_plan(rulebook, visitor, call),
        ("POST", ["actions", id, "approve"]) => yes(rulebook, visitor, call, id),
        ("POST", ["actions", id, "reject"]) => no(visitor, id),
        ("POST", ["actions", id, "confirm"]) => paused(rulebook, visitor, call, id),
        ("POST", ["attack"]) => attack(rulebook, call.now, call.body["attack_id"].as_str().unwrap_or("")),
        ("GET", ["ai-switch"]) => reply(200, json!({ "on": visitor.ai_on })),
        ("PUT", ["ai-switch"]) => {
            let Some(on) = call.body["on"].as_bool() else {
                return reply(400, json!({ "message": "Say true or false." }));
            };
            visitor.ai_on = on;
            reply(200, json!({ "on": visitor.ai_on }))
        }
        _ => not_found(),
    }
}

/// What the AI can ask for. There is no way to approve from here.
fn agent_door(rulebook: &Rulebook, visitor: &mut Visitor, call: &Call, parts: &[&str]) -> Reply {
    if let Err(no) = ai_may_read(rulebook, visitor) {
        return refused(no);
    }

    match (call.method.as_str(), parts) {
        ("GET", ["forecast"]) => forecast_for_ai(visitor),
        ("GET", ["month"]) => reply(200, json!(visitor.overview)),
        ("POST", ["actions"]) => new_plan(rulebook, visitor, call),
        _ => not_found(),
    }
}

/// Makes a plan that waits for Riya.
fn new_plan(rulebook: &Rulebook, visitor: &mut Visitor, call: &Call) -> Reply {
    let Some(skip) = skip_list(&call.body) else {
        return reply(400, json!({ "message": "Tell us which payments to skip." }));
    };
    if call.door == Door::Agent {
        start_new_day(visitor, call.now);
    }
    let by = Proposer {
        door: call.door,
        person: PERSON.to_string(),
        ai_paused: !visitor.ai_on,
        proposals_today: visitor.proposals_today,
    };

    match propose(rulebook, &by, &call.new_id, &skip, &visitor.month, call.now) {
        Err(no) => refused(no),
        Ok(plan) => {
            if call.door == Door::Agent {
                visitor.proposals_today += 1;
            }
            let answer = reply(200, plan_json(&plan));
            if visitor.plans.len() >= MAX_PLANS {
                visitor.plans.remove(0);
            }
            visitor.plans.push(plan);
            answer
        }
    }
}

/// Riya says yes to the exact plan she was shown.
fn yes(rulebook: &Rulebook, visitor: &mut Visitor, call: &Call, id: &str) -> Reply {
    let Some(i) = visitor.plans.iter().position(|p| p.id == id) else {
        return not_found();
    };
    let shown = call.body["hash"].as_str().unwrap_or("");

    match approve(rulebook, PERSON, &visitor.plans[i], shown, &visitor.month, call.now) {
        Ok(approved) => {
            visitor.plans[i] = approved;
            reply(200, json!({ "status": "approved" }))
        }
        Err(no) => refused(no),
    }
}
