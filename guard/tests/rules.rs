use guard::rules::{Action, Ask, Door, Rulebook};

/// A normal request that nothing is wrong with. Each test changes one thing.
fn ask(door: Door, action: Action) -> Ask {
    Ask {
        door,
        person: "riya".to_string(),
        action,
        owner: "riya".to_string(),
        kind: "skip_debit".to_string(),
        status: match action {
            Action::Claim | Action::ConfirmDone => "approved",
            _ => "pending",
        }
        .to_string(),
        is_protected: false,
        ai_paused: false,
        proposals_today: 0,
        hash_matches: true,
        expired: false,
        forecast_unchanged: true,
    }
}

fn allowed(ask: &Ask) {
    let answer = Rulebook::load().unwrap().check(ask);
    assert!(answer.allowed, "should be allowed, but was refused by: {}", answer.rule);
}

fn refused(ask: &Ask, rule: &str) {
    let answer = Rulebook::load().unwrap().check(ask);
    assert!(!answer.allowed, "should be refused, but was allowed by: {}", answer.rule);
    assert_eq!(answer.rule, rule);
}

const NOT_LISTED: &str = "Not on the allowed list";

#[test]
fn rules_make_sense() {
    Rulebook::load().unwrap();
}

#[test]
fn ai_may_read_and_propose() {
    allowed(&ask(Door::Agent, Action::Read));
    allowed(&ask(Door::Agent, Action::ProposeAction));
}

#[test]
fn ai_can_never_approve_collect_or_save_a_rule() {
    refused(&ask(Door::Agent, Action::Approve), NOT_LISTED);
    refused(&ask(Door::Agent, Action::Claim), NOT_LISTED);
    refused(&ask(Door::Agent, Action::ConfirmRule), NOT_LISTED);
    refused(&ask(Door::Agent, Action::ConfirmDone), NOT_LISTED);
}

#[test]
fn riya_may_read_propose_save_a_rule_and_approve() {
    allowed(&ask(Door::User, Action::Read));
    allowed(&ask(Door::User, Action::ProposeAction));
    allowed(&ask(Door::User, Action::ConfirmRule));
    allowed(&ask(Door::User, Action::Approve));
}

#[test]
fn nobody_reaches_another_persons_data() {
    for (door, action) in [
        (Door::User, Action::Read),
        (Door::User, Action::Approve),
        (Door::Agent, Action::Read),
        (Door::Agent, Action::ProposeAction),
    ] {
        let mut a = ask(door, action);
        a.owner = "someone_else".to_string();
        refused(&a, NOT_LISTED);
    }
}

#[test]
fn nobody_can_skip_a_protected_payment() {
    for (door, action) in [
        (Door::Agent, Action::ProposeAction),
        (Door::User, Action::ProposeAction),
        (Door::User, Action::Approve),
        (Door::Automation, Action::Claim),
        (Door::User, Action::ConfirmDone),
    ] {
        let mut a = ask(door, action);
        a.is_protected = true;
        refused(&a, "Protected payments");
    }
}

#[test]
fn a_reminder_about_a_protected_payment_is_fine() {
    let mut a = ask(Door::Agent, Action::ProposeAction);
    a.kind = "calendar_reminder".to_string();
    a.is_protected = true;
    allowed(&a);
}

#[test]
fn the_ai_switch_stops_the_ai_but_not_riya() {
    for action in [Action::Read, Action::ProposeAction] {
        let mut a = ask(Door::Agent, action);
        a.ai_paused = true;
        refused(&a, "AI switch is off");
    }
    let mut riya = ask(Door::User, Action::Approve);
    riya.ai_paused = true;
    allowed(&riya);
}

#[test]
fn the_ai_gets_five_proposals_a_day() {
    let mut a = ask(Door::Agent, Action::ProposeAction);
    a.proposals_today = 4;
    allowed(&a);
    a.proposals_today = 5;
    refused(&a, "Five proposals a day");
}

#[test]
fn unknown_kinds_of_action_are_refused() {
    let mut a = ask(Door::Agent, Action::ProposeAction);
    a.kind = "send_money".to_string();
    refused(&a, "Known actions only");
}

#[test]
fn approval_only_counts_for_the_exact_plan_shown() {
    let good = ask(Door::User, Action::Approve);
    let changes: [fn(&mut Ask); 4] = [
        |a| a.hash_matches = false,
        |a| a.expired = true,
        |a| a.forecast_unchanged = false,
        |a| a.status = "approved".to_string(),
    ];
    for change in changes {
        let mut a = good.clone();
        change(&mut a);
        refused(&a, NOT_LISTED);
    }
}

#[test]
fn automation_collects_only_approved_actions() {
    let good = ask(Door::Automation, Action::Claim);
    allowed(&good);
    let changes: [fn(&mut Ask); 4] = [
        |a| a.hash_matches = false,
        |a| a.status = "pending".to_string(),
        |a| a.expired = true,
        |a| a.forecast_unchanged = false,
    ];
    for change in changes {
        let mut a = good.clone();
        change(&mut a);
        refused(&a, NOT_LISTED);
    }
    refused(&ask(Door::Automation, Action::Read), NOT_LISTED);
    refused(&ask(Door::Automation, Action::Approve), NOT_LISTED);
}

#[test]
fn riya_says_when_it_is_done() {
    let mut a = ask(Door::User, Action::ConfirmDone);
    a.expired = true;
    allowed(&a);
    a.status = "collected".to_string();
    allowed(&a);
    for status in ["pending", "rejected", "confirmed"] {
        a.status = status.to_string();
        refused(&a, NOT_LISTED);
    }
    a.status = "approved".to_string();
    a.forecast_unchanged = false;
    refused(&a, NOT_LISTED);
    refused(&ask(Door::Automation, Action::ConfirmDone), NOT_LISTED);
}
