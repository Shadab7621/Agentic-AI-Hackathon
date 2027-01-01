use guard::forecast::forecast;
use guard::types::{Level, Payment};

fn payment(id: &str, date: &str, amount_paise: i64, level: Level) -> Payment {
    Payment {
        id: id.to_string(),
        name: id.to_string(),
        date: date.to_string(),
        amount_paise,
        level,
    }
}

// Riya's week, in the wrong order on purpose.
fn riya() -> Vec<Payment> {
    vec![
        payment("phone", "2027-01-07", 59_900, Level::Protected),
        payment("gym", "2027-01-04", 149_900, Level::Optional),
        payment("rent", "2027-01-05", 1_400_000, Level::Protected),
        payment("netflix", "2027-01-04", 64_900, Level::Optional),
        payment("emi", "2027-01-06", 420_000, Level::Protected),
    ]
}

const BALANCE: i64 = 1_950_000;

#[test]
fn doing_nothing_makes_the_emi_fail() {
    let rows = forecast(BALANCE, &riya(), &[]);
    let balances: Vec<i64> = rows.iter().map(|r| r.balance_after_paise).collect();
    assert_eq!(balances, [1_800_100, 1_735_200, 335_200, -84_800, -144_700]);

    let first = rows.iter().find(|r| r.fails).unwrap();
    assert_eq!(first.id, "emi");
    assert_eq!(first.date, "2027-01-06");
}

#[test]
fn skipping_the_gym_saves_the_month() {
    let rows = forecast(BALANCE, &riya(), &["gym".to_string()]);
    assert_eq!(rows.len(), 4);
    assert!(rows.iter().all(|r| !r.fails));
    assert_eq!(rows.last().unwrap().balance_after_paise, 5_200);
}

#[test]
fn skipping_only_netflix_is_not_enough() {
    let rows = forecast(BALANCE, &riya(), &["netflix".to_string()]);
    assert_eq!(rows.last().unwrap().balance_after_paise, -79_800);
}

#[test]
fn a_balance_of_exactly_zero_does_not_fail() {
    let one = [payment("gym", "2027-01-04", 149_900, Level::Optional)];
    assert!(!forecast(149_900, &one, &[])[0].fails);
}

#[test]
fn no_payments_gives_no_rows() {
    assert!(forecast(BALANCE, &[], &[]).is_empty());
}
