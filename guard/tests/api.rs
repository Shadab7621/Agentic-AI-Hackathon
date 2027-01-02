use guard::api::{Call, Reply, Visitor, handle};
use guard::rules::{Door, Rulebook};
use serde_json::{Value, json};

const NOW: i64 = 1_798_800_000;

struct App {
    rules: Rulebook,
    visitor: Visitor,
    now: i64,
    count: usize,
}

impl App {
    fn new() -> Self {
        Self { rules: Rulebook::load().unwrap(), visitor: Visitor::new(), now: NOW, count: 0 }
    }

    fn call(&mut self, door: Door, method: &str, path: &str, body: Value) -> Reply {
        self.count += 1;
        let call = Call {
            door,
            method: method.to_string(),
            path: path.to_string(),
            body,
            now: self.now,
            new_id: format!("a{}", self.count),
        };
        handle(&self.rules, &mut self.visitor, &call)
    }

    fn user(&mut self, method: &str, path: &str, body: Value) -> Reply {
        self.call(Door::User, method, path, body)
    }

    /// Riya picks the gym plan. Gives back its id and hash.
    fn gym_plan(&mut self) -> (String, Value) {
        let plan = self.user("POST", "/actions", json!({ "kind": "skip_debit", "skip": ["gym"] }));
        assert_eq!(plan.code, 200);
        (plan.body["id"].as_str().unwrap().to_string(), json!({ "hash": plan.body["hash"] }))
    }
}

fn sample() -> Value {
    serde_json::from_str(include_str!("data/riya_forecast.json")).unwrap()
}

/// Reads the real demo bank file, the way the upload screen does.
fn bank_file() -> Value {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../demo-data/riya-statement.csv");
    let paise = |s: &str| s.replace('.', "").parse::<i64>().unwrap();
    let text = std::fs::read_to_string(path).unwrap();
    let rows: Vec<Value> = text
        .lines()
        .skip(2)
        .map(|line| {
            let (date, rest) = line.split_once(',').unwrap();
            let (rest, _balance) = rest.rsplit_once(',').unwrap();
            let (rest, credit) = rest.rsplit_once(',').unwrap();
            let (description, debit) = rest.rsplit_once(',').unwrap();
            let (amount, direction) =
                if paise(debit) > 0 { (paise(debit), "debit") } else { (paise(credit), "credit") };
            json!({ "date": date, "description": description.trim_matches('"'),
                    "amount_paise": amount, "direction": direction })
        })
        .collect();
    json!({ "opening_paise": 3_155_300, "closing_paise": 1_950_000, "rows": rows })
}

#[test]
fn the_main_screen_gets_riyas_week() {
    let answer = App::new().user("GET", "/forecast", Value::Null);
    assert_eq!(answer, Reply { code: 200, body: sample() });
}

#[test]
fn the_real_bank_file_gives_the_same_answer() {
    let mut app = App::new();
    app.visitor.month.payments.clear();
    let answer = app.user("POST", "/rows", bank_file());
    assert_eq!(answer.body, sample());
}

#[test]
fn the_whole_story_works() {
    let mut app = App::new();
    let (id, hash) = app.gym_plan();
    let answer = app.user("POST", &format!("/actions/{id}/approve"), hash.clone());
    assert_eq!(answer.body, json!({ "status": "approved" }));

    // Nothing counts until Riya says it is paused.
    assert_eq!(app.user("GET", "/forecast", Value::Null).body["status"], "at_risk");

    let job = app.call(Door::Automation, "POST", &format!("/actions/{id}/collect"), hash);
    assert_eq!(job.body["type"], "calendar_reminder");
    assert_eq!(job.body["action_id"], id);
    assert_eq!(job.body["date"], "2027-01-02", "tomorrow, on the real calendar");

    let answer = app.user("POST", &format!("/actions/{id}/confirm"), Value::Null);
    assert_eq!(answer.body, json!({ "status": "confirmed" }));
    let after = app.user("GET", "/forecast", Value::Null).body;
    assert_eq!(after["status"], "safe");
    assert_eq!(after["payments"].as_array().unwrap().len(), 4);
}

#[test]
fn a_plan_has_what_the_approval_screen_needs() {
    let mut app = App::new();
    let plan = app.user("POST", "/actions", json!({ "skip": ["gym", "gym"] })).body;
    assert_eq!(plan["title"], "Pause Gym once");
    assert_eq!(plan["skip"], json!(["gym"]));
    assert_eq!(plan["status"], "pending");
    assert!(plan["expires_at"].as_str().unwrap().ends_with('Z'));
}

#[test]
fn a_wrong_hash_is_refused_and_changes_nothing() {
    let mut app = App::new();
    let (id, hash) = app.gym_plan();
    let path = format!("/actions/{id}/approve");
    for bad in [json!({ "hash": "wrong" }), json!({}), Value::Null] {
        let answer = app.user("POST", &path, bad);
        assert_eq!((answer.code, &answer.body["status"]), (403, &json!("refused")));
    }
    assert_eq!(app.user("POST", &path, hash.clone()).code, 200);
    assert_eq!(app.user("POST", &path, hash).code, 403, "a second time");
}

#[test]
fn a_rejected_plan_is_finished() {
    let mut app = App::new();
    let (id, hash) = app.gym_plan();
    let answer = app.user("POST", &format!("/actions/{id}/reject"), Value::Null);
    assert_eq!(answer.body, json!({ "status": "rejected" }));
    assert_eq!(app.user("POST", &format!("/actions/{id}/approve"), hash).code, 403);
    assert_eq!(app.user("POST", &format!("/actions/{id}/confirm"), Value::Null).code, 403);
}

#[test]
fn nothing_can_be_confirmed_before_it_is_approved() {
    let mut app = App::new();
    let (id, _) = app.gym_plan();
    let before = app.visitor.clone();
    assert_eq!(app.user("POST", &format!("/actions/{id}/confirm"), Value::Null).code, 403);
    assert_eq!(app.visitor, before);
}

#[test]
fn rent_cannot_be_skipped_from_any_door() {
    for door in [Door::User, Door::Agent] {
        let mut app = App::new();
        let answer = app.call(door, "POST", "/actions", json!({ "skip": ["rent"] }));
        assert_eq!((answer.code, &answer.body["rule"]), (403, &json!("Protected payments")));
        assert!(app.visitor.plans.is_empty());
    }
}

#[test]
fn the_ai_can_read_and_propose_but_nothing_else() {
    let mut app = App::new();
    assert_eq!(app.call(Door::Agent, "GET", "/forecast", Value::Null).code, 200);
    let plan = app.call(Door::Agent, "POST", "/actions", json!({ "skip": ["gym"] }));
    assert_eq!(plan.code, 200);
    let id = plan.body["id"].as_str().unwrap().to_string();
    let hash = json!({ "hash": plan.body["hash"] });
    for (method, path) in [
        ("POST", format!("/actions/{id}/approve")),
        ("POST", format!("/actions/{id}/reject")),
        ("POST", format!("/actions/{id}/confirm")),
        ("POST", format!("/actions/{id}/collect")),
        ("PUT", "/ai-switch".to_string()),
        ("POST", "/rows".to_string()),
    ] {
        assert_eq!(app.call(Door::Agent, method, &path, hash.clone()).code, 404, "{path}");
    }
}

#[test]
fn the_switch_stops_the_ai_but_not_the_forecast() {
    let mut app = App::new();
    assert_eq!(app.user("PUT", "/ai-switch", json!({ "on": false })).body, json!({ "on": false }));
    for (method, path) in [("GET", "/forecast"), ("POST", "/actions")] {
        let answer = app.call(Door::Agent, method, path, json!({ "skip": ["gym"] }));
        assert_eq!(answer.body["rule"], "AI switch is off");
    }
    assert_eq!(app.user("GET", "/forecast", Value::Null).code, 200);
    assert_eq!(app.user("GET", "/ai-switch", Value::Null).body, json!({ "on": false }));
    app.user("PUT", "/ai-switch", json!({ "on": true }));
    assert_eq!(app.call(Door::Agent, "GET", "/forecast", Value::Null).code, 200);
}

#[test]
fn the_ai_gets_five_plans_a_day_and_riya_has_no_limit() {
    let mut app = App::new();
    let body = json!({ "skip": ["gym"] });
    for _ in 0..5 {
        assert_eq!(app.call(Door::Agent, "POST", "/actions", body.clone()).code, 200);
    }
    let sixth = app.call(Door::Agent, "POST", "/actions", body.clone());
    assert_eq!(sixth.body["rule"], "Five proposals a day");
    assert_eq!(app.user("POST", "/actions", body.clone()).code, 200);
    app.now += 24 * 3600;
    assert_eq!(app.call(Door::Agent, "POST", "/actions", body).code, 200, "the next day");
}

#[test]
fn bad_files_are_refused_and_change_nothing() {
    let row = |date: &str, amount: i64| json!({ "date": date, "description": "x", "amount_paise": amount, "direction": "debit" });
    for body in [
        Value::Null,
        json!({ "rows": [] }),
        json!({ "rows": [row("not a date", 100)] }),
        json!({ "rows": [row("2026-12-01", -100)] }),
        json!({ "rows": [row("2026-12-01", i64::MAX)] }),
    ] {
        let mut app = App::new();
        assert_eq!(app.user("POST", "/rows", body).code, 400);
        assert_eq!(app.visitor.month, Visitor::new().month);
    }
}

#[test]
fn unknown_addresses_are_not_found() {
    let mut app = App::new();
    assert_eq!(app.user("GET", "/secrets", Value::Null).code, 404);
    assert_eq!(app.user("POST", "/actions/nope/approve", Value::Null).code, 404);
    assert_eq!(app.user("POST", "/actions/nope/collect", Value::Null).code, 404);
}

#[test]
fn a_visitor_can_be_saved_and_loaded() {
    let mut app = App::new();
    app.gym_plan();
    let saved = serde_json::to_string(&app.visitor).unwrap();
    assert_eq!(serde_json::from_str::<Visitor>(&saved).unwrap(), app.visitor);
}

#[test]
fn the_money_page_is_the_same_before_and_after_uploading_riyas_file() {
    let mut app = App::new();
    let before = app.user("GET", "/month", Value::Null);
    assert_eq!(before.code, 200);
    app.user("POST", "/rows", bank_file());
    assert_eq!(app.user("GET", "/month", Value::Null), before);
}

#[test]
fn the_ai_can_read_last_month_only_while_it_is_switched_on() {
    let mut app = App::new();
    assert_eq!(app.call(Door::Agent, "GET", "/month", Value::Null).code, 200);
    app.user("PUT", "/ai-switch", json!({ "on": false }));
    assert_eq!(app.call(Door::Agent, "GET", "/month", Value::Null).code, 403);
}

#[test]
fn a_confirmed_plan_must_still_fit_the_month() {
    let mut app = App::new();
    let (id, hash) = app.gym_plan();
    app.user("POST", &format!("/actions/{id}/approve"), hash);
    app.visitor.month.payments[0].level = guard::types::Level::Protected;
    let answer = app.user("POST", &format!("/actions/{id}/confirm"), Value::Null);
    assert_eq!((answer.code, &answer.body["rule"]), (403, &json!("Protected payments")));
    assert_eq!(app.visitor.month.payments.len(), 5);
}

#[test]
fn she_may_confirm_hours_later() {
    let mut app = App::new();
    let (id, hash) = app.gym_plan();
    app.user("POST", &format!("/actions/{id}/approve"), hash);
    app.now += 5 * 3600;
    assert_eq!(app.user("POST", &format!("/actions/{id}/confirm"), Value::Null).code, 200);
}

#[test]
fn reading_never_changes_anything() {
    let mut app = App::new();
    for door in [Door::User, Door::Agent] {
        for path in ["/forecast", "/month"] {
            app.call(door, "GET", path, Value::Null);
        }
    }
    app.user("GET", "/actions", Value::Null);
    assert_eq!(app.visitor, Visitor::new());
}

#[test]
fn a_file_we_cannot_use_changes_nothing() {
    // 13 gyms are too many to try every group.
    let mut rows = Vec::new();
    for gym in 0..13 {
        for month in 10..=12 {
            rows.push(json!({ "date": format!("2026-{month}-04"), "amount_paise": 500_000,
                "description": format!("AUTOPAY/Gym {gym}"), "direction": "debit" }));
        }
    }
    let mut app = App::new();
    let answer = app.user("POST", "/rows", json!({ "rows": rows, "opening_paise": 1, "closing_paise": 1 }));
    assert_eq!(answer.code, 422);
    assert_eq!(app.visitor, Visitor::new());
}

#[test]
fn a_bad_list_of_payments_is_refused() {
    let long: Vec<String> = (0..51).map(|i| format!("gym{i}")).collect();
    for skip in [json!(null), json!("gym"), json!([1]), json!(["gym", null]), json!(long)] {
        let mut app = App::new();
        assert_eq!(app.user("POST", "/actions", json!({ "skip": skip })).code, 400);
        assert!(app.visitor.plans.is_empty());
    }
}

#[test]
fn a_bad_switch_message_does_not_switch_the_ai_off() {
    let mut app = App::new();
    for body in [Value::Null, json!({}), json!({ "on": "no" })] {
        assert_eq!(app.user("PUT", "/ai-switch", body).code, 400);
        assert!(app.visitor.ai_on);
    }
}

#[test]
fn we_remember_only_the_newest_plans() {
    let mut app = App::new();
    for _ in 0..40 {
        app.gym_plan();
    }
    let plans = app.user("GET", "/actions", Value::Null).body;
    assert_eq!(plans.as_array().unwrap().len(), guard::api::MAX_PLANS);
    assert_eq!(plans[29]["id"], "a40");
}

#[test]
fn a_file_from_another_time_starts_from_its_own_last_day() {
    let rows: Vec<Value> = ["2026-04-05", "2026-05-05", "2026-06-05", "2026-06-30"]
        .iter()
        .map(|date| json!({ "date": date, "description": "AUTOPAY/HouseRent", "amount_paise": 900_000, "direction": "debit" }))
        .collect();
    let mut app = App::new();
    let report = app.user("POST", "/rows", json!({ "rows": rows, "closing_paise": 500_000, "opening_paise": 4_100_000 })).body;
    assert_eq!(report["as_of"], "2026-07-01");
    assert_eq!(report["first_failure"]["date"], "2026-07-05");
    assert_eq!(report["payments"][0]["level"], "protected");
    // Riya's own file brings her day back.
    assert_eq!(app.user("POST", "/rows", bank_file()).body, sample());
}

#[test]
fn a_file_without_a_balance_never_borrows_an_old_one() {
    let mut app = App::new();
    let mut file = bank_file();
    file["opening_paise"] = Value::Null;
    file["closing_paise"] = Value::Null;
    assert_eq!(app.user("POST", "/rows", file.clone()).code, 400);
    assert_eq!(app.user("GET", "/forecast", Value::Null).body, sample());

    // The first balance and all the rows are enough to work out the last one.
    file["opening_paise"] = json!(3_155_300);
    let report = app.user("POST", "/rows", file).body;
    assert_eq!(report["balance_paise"], 1_950_000);
    assert_eq!(report["data_check"]["result"], "not_checked");
}

#[test]
fn the_ai_gets_every_what_if_ready_made() {
    let mut app = App::new();
    let forecast = app.call(Door::Agent, "GET", "/forecast", Value::Null).body;
    // The AI's own tests use the same answer.
    let expected: Value =
        serde_json::from_str(include_str!("../../agent/test/forecast.json")).unwrap();
    assert_eq!(forecast["what_if"], expected["what_if"]);
    assert!(app.user("GET", "/forecast", Value::Null).body.get("what_if").is_none());
}
