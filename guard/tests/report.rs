use guard::report::{CheckResult, DataCheck, FixType, Month, Status, build_report};
use guard::types::{Level, Payment};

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

/// The sample in docs/TASKS-SIDDHANT.md. The screens are built on it.
#[test]
fn riyas_report_matches_what_the_screens_expect() {
    let expected: serde_json::Value =
        serde_json::from_str(include_str!("data/riya_forecast.json")).unwrap();
    let report = serde_json::to_value(build_report(&riya()).unwrap()).unwrap();
    assert_eq!(report, expected);
}

#[test]
fn with_enough_money_nothing_is_suggested() {
    let mut month = riya();
    month.balance_paise = 5_000_000;
    let report = build_report(&month).unwrap();
    assert_eq!(report.status, Status::Safe);
    assert_eq!(report.first_failure, None);
    assert_eq!(report.total_short_paise, 0);
    assert_eq!(report.add_money, None);
    assert!(report.fixes.is_empty());
}

#[test]
fn a_gap_in_the_upload_is_never_called_safe() {
    let mut month = riya();
    month.balance_paise = 5_000_000;
    for result in [CheckResult::Gap, CheckResult::NotChecked] {
        month.data_check = DataCheck { result, gap_paise: 0 };
        assert_eq!(build_report(&month).unwrap().status, Status::NotChecked);
    }
}

#[test]
fn a_failing_payment_is_shown_even_if_the_upload_has_a_gap() {
    let mut month = riya();
    month.data_check = DataCheck { result: CheckResult::Gap, gap_paise: 10_000 };
    assert_eq!(build_report(&month).unwrap().status, Status::AtRisk);
}

#[test]
fn the_same_fix_is_not_shown_twice() {
    let mut month = riya();
    month.cushion_paise = 0;
    let report = build_report(&month).unwrap();
    assert_eq!(report.fixes.len(), 1);
    assert_eq!(report.fixes[0].kind, FixType::JustEnough);
}

#[test]
fn no_safer_fix_is_shown_when_there_is_none() {
    let mut month = riya();
    month.cushion_paise = 100_000;
    let report = build_report(&month).unwrap();
    assert_eq!(report.fixes.len(), 1);
    assert_eq!(report.fixes[0].kind, FixType::JustEnough);
}

#[test]
fn when_no_skip_is_enough_we_still_say_how_much_to_add() {
    let mut month = riya();
    month.balance_paise = 1_000_000;
    let report = build_report(&month).unwrap();
    assert!(report.fixes.is_empty());
    assert_eq!(report.add_money.unwrap().amount_paise, 1_094_700);
}

#[test]
fn money_is_never_asked_for_in_the_past() {
    let mut month = riya();
    month.today = "2027-01-06".to_string();
    let report = build_report(&month).unwrap();
    assert_eq!(report.add_money.unwrap().by, "2027-01-06");
}
