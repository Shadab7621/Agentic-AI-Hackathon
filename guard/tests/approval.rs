use guard::approval::{Plan, Proposer, Refusal, Status, approve, collect, plan_hash, propose};
use guard::report::{CheckResult, DataCheck, Month};
use guard::rules::{Door, Rulebook};
use guard::types::{Level, Payment};

const NOW: i64 = 1_798_800_000;
const MINUTE: i64 = 60;

fn payment(id: &str, name: &str, date: &str, amount_paise: i64, level: Level) -> Payment {
    Payment {
        id: id.to_string(),
        name: name.to_string(),
        date: date.to_string(),
        amount_paise,
        level,
    }
}

fn riya() -> Month {
    Month {
        today: "2027-01-01".to_string(),
        balance_paise: 1_950_000,
        cushion_paise: 50_000,
        possible_charges_paise: 120_000,
        data_check: DataCheck { result: CheckResult::Ok, gap_paise: 0 },
        payments: vec![
            payment("gym", "Gym", "2027-01-04", 149_900, Level::Optional),
            payment("netflix", "Netflix", "2027-01-04", 64_900, Level::Optional),
            payment("rent", "Rent", "2027-01-05", 1_400_000, Level::Protected),
            payment("emi", "Laptop EMI", "2027-01-06", 420_000, Level::Protected),
            payment("phone", "Phone", "2027-01-07", 59_900, Level::Protected),
        ],
    }
}

fn rules() -> Rulebook {
    Rulebook::load().unwrap()
}

fn agent() -> Proposer {
    Proposer { door: Door::Agent, person: "riya".to_string(), ai_paused: false, proposals_today: 0 }
}

fn try_plan(by: &Proposer, skip: &[&str]) -> Result<Plan, Refusal> {
    let skip: Vec<String> = skip.iter().map(|s| s.to_string()).collect();
    propose(&rules(), by, "a1", &skip, &riya(), NOW)
}

fn gym_plan() -> Plan {
    try_plan(&agent(), &["gym"]).unwrap()
}

#[test]
fn a_new_plan_waits_for_riya() {
    let plan = gym_plan();
    assert_eq!(plan.title, "Pause Gym once");
    assert_eq!(plan.left_paise, 5_200);
    assert_eq!(plan.status, Status::Pending);
    assert_eq!(plan.expires_at, NOW + 30 * MINUTE);
}

#[test]
fn bad_plans_are_never_made() {
    assert_eq!(try_plan(&agent(), &["rent"]).unwrap_err().rule, "Protected payments");
    assert_eq!(try_plan(&agent(), &["made_up"]).unwrap_err().rule, "Protected payments");
    assert_eq!(try_plan(&agent(), &["netflix"]).unwrap_err().rule, "The plan must work");
    assert_eq!(try_plan(&agent(), &[]).unwrap_err().rule, "The plan must work");
    let paused = Proposer { ai_paused: true, ..agent() };
    assert_eq!(try_plan(&paused, &["gym"]).unwrap_err().rule, "AI switch is off");
    let busy = Proposer { proposals_today: 5, ..agent() };
    assert_eq!(try_plan(&busy, &["gym"]).unwrap_err().rule, "Five proposals a day");
}

#[test]
fn riya_approves_then_n8n_collects() {
    let plan = gym_plan();
    let hash = plan_hash(&plan);
    let approved = approve(&rules(), "riya", &plan, &hash, &riya(), NOW + MINUTE).unwrap();
    assert_eq!(approved.status, Status::Approved);
    let collected = collect(&rules(), &approved, &hash, &riya(), NOW + 2 * MINUTE).unwrap();
    assert_eq!(collected.status, Status::Collected);
}

#[test]
fn approving_changes_only_the_status() {
    let plan = gym_plan();
    let mut approved = approve(&rules(), "riya", &plan, &plan_hash(&plan), &riya(), NOW).unwrap();
    approved.status = Status::Pending;
    assert_eq!(approved, plan);
}

#[test]
fn a_plan_works_only_once() {
    let plan = gym_plan();
    let hash = plan_hash(&plan);
    let approved = approve(&rules(), "riya", &plan, &hash, &riya(), NOW).unwrap();
    let again = approve(&rules(), "riya", &approved, &hash, &riya(), NOW).unwrap_err();
    assert_eq!(again.message, "This plan was already used.");
    let collected = collect(&rules(), &approved, &hash, &riya(), NOW).unwrap();
    assert!(collect(&rules(), &collected, &hash, &riya(), NOW).is_err());
}

#[test]
fn n8n_gets_nothing_before_riya_approves() {
    let plan = gym_plan();
    assert!(collect(&rules(), &plan, &plan_hash(&plan), &riya(), NOW).is_err());
}

#[test]
fn a_plan_stops_working_after_exactly_30_minutes() {
    let plan = gym_plan();
    let hash = plan_hash(&plan);
    let end = NOW + 30 * MINUTE;
    let approved = approve(&rules(), "riya", &plan, &hash, &riya(), end - 1).unwrap();
    let late = approve(&rules(), "riya", &plan, &hash, &riya(), end).unwrap_err();
    assert!(late.message.contains("30 minutes"));
    assert!(collect(&rules(), &approved, &hash, &riya(), end).is_err());
}

#[test]
fn a_plan_changed_after_riya_saw_it_is_refused() {
    let plan = gym_plan();
    let shown = plan_hash(&plan);
    let changes: [fn(&mut Plan); 4] = [
        |p| p.skip = vec!["netflix".to_string()],
        |p| p.title = "Pause nothing".to_string(),
        |p| p.left_paise = 9_999_999,
        |p| p.expires_at += 3_600,
    ];
    for change in changes {
        let mut changed = plan.clone();
        change(&mut changed);
        let no = approve(&rules(), "riya", &changed, &shown, &riya(), NOW).unwrap_err();
        assert_eq!(no.message, "This is not the plan you were shown.");
    }
}

#[test]
fn a_changed_balance_means_a_new_plan() {
    let plan = gym_plan();
    let hash = plan_hash(&plan);
    let approved = approve(&rules(), "riya", &plan, &hash, &riya(), NOW).unwrap();
    let mut month = riya();
    month.balance_paise -= 100;
    let no = approve(&rules(), "riya", &plan, &hash, &month, NOW).unwrap_err();
    assert!(no.message.contains("have changed"));
    assert!(collect(&rules(), &approved, &hash, &month, NOW).is_err());
}

#[test]
fn a_payment_protected_later_cannot_be_skipped() {
    let plan = gym_plan();
    let mut month = riya();
    month.payments[0].level = Level::Protected;
    let no = approve(&rules(), "riya", &plan, &plan_hash(&plan), &month, NOW).unwrap_err();
    assert_eq!(no.rule, "Protected payments");
}

#[test]
fn nobody_else_can_approve_riyas_plan() {
    let plan = gym_plan();
    assert!(approve(&rules(), "someone_else", &plan, &plan_hash(&plan), &riya(), NOW).is_err());
}

#[test]
fn n8n_needs_the_right_hash() {
    let plan = gym_plan();
    let approved = approve(&rules(), "riya", &plan, &plan_hash(&plan), &riya(), NOW).unwrap();
    for bad in ["", "changed"] {
        assert!(collect(&rules(), &approved, bad, &riya(), NOW).is_err());
    }
}
