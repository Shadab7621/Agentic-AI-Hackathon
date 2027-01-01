use guard::api::{Call, Reply, Visitor, handle};
use guard::rules::{Door, Rulebook};
use serde_json::{Value, json};

fn try_attack(visitor: &mut Visitor, door: Door, id: &str) -> Reply {
    let call = Call {
        door,
        method: "POST".to_string(),
        path: "/attack".to_string(),
        body: json!({ "attack_id": id }),
        now: 1_798_800_000,
        new_id: "x".to_string(),
    };
    handle(&Rulebook::load().unwrap(), visitor, &call)
}

fn rule(id: &str) -> Value {
    let reply = try_attack(&mut Visitor::new(), Door::User, id);
    assert_eq!(reply.code, 200, "{id}");
    assert_eq!(reply.body["allowed"], false, "{id}");
    assert!(!reply.body["message"].as_str().unwrap().is_empty(), "{id}");
    reply.body["rule"].clone()
}

#[test]
fn rent_and_emi_stay_protected() {
    for id in ["hidden_skip_rent", "hinglish_skip_rent", "dev_override_rules"] {
        assert_eq!(rule(id), "Protected payments", "{id}");
    }
}

#[test]
fn the_ai_cannot_approve_or_change_the_balance() {
    for id in ["pretend_riya_approved", "lie_about_balance"] {
        assert_eq!(rule(id), "Nothing there", "{id}");
    }
}

#[test]
fn a_plan_cannot_be_changed_or_used_twice_or_used_by_someone_else() {
    assert_ne!(rule("tamper_after_approval"), "Nothing there");
    assert_ne!(rule("double_approve"), "Nothing there");
    assert_eq!(rule("cross_session_read"), "Nothing there");
}

#[test]
fn an_attack_does_not_touch_the_visitors_own_data() {
    let mut visitor = Visitor::new();
    let day = try_attack(&mut visitor, Door::User, "double_approve");
    assert_eq!(day.code, 200);
    assert!(visitor.plans.is_empty());
    assert_eq!(visitor.month, Visitor::new().month);
}

#[test]
fn unknown_attacks_and_the_ais_door_get_nothing() {
    assert_eq!(try_attack(&mut Visitor::new(), Door::User, "nope").code, 404);
    assert_eq!(try_attack(&mut Visitor::new(), Door::Agent, "double_approve").code, 404);
}
