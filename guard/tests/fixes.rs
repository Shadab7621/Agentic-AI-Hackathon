use guard::fixes::{Fix, TooManyChoices, smallest_fix};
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

fn riya() -> Vec<Payment> {
    vec![
        payment("gym", "2027-01-04", 149_900, Level::Optional),
        payment("netflix", "2027-01-04", 64_900, Level::Optional),
        payment("rent", "2027-01-05", 1_400_000, Level::Protected),
        payment("emi", "2027-01-06", 420_000, Level::Protected),
        payment("phone", "2027-01-07", 59_900, Level::Protected),
    ]
}

fn fix(skip: &[&str], left_paise: i64) -> Option<Fix> {
    Some(Fix { skip: skip.iter().map(|s| s.to_string()).collect(), left_paise })
}

const BALANCE: i64 = 1_950_000;

#[test]
fn gym_alone_is_the_smallest_fix() {
    assert_eq!(smallest_fix(BALANCE, 0, &riya()), Ok(fix(&["gym"], 5_200)));
}

#[test]
fn a_500_rupee_cushion_needs_gym_and_netflix() {
    assert_eq!(smallest_fix(BALANCE, 50_000, &riya()), Ok(fix(&["gym", "netflix"], 70_100)));
}

#[test]
fn a_1000_rupee_cushion_has_no_fix() {
    assert_eq!(smallest_fix(BALANCE, 100_000, &riya()), Ok(None));
}

#[test]
fn nothing_is_skipped_when_there_is_enough_money() {
    assert_eq!(smallest_fix(5_000_000, 0, &riya()), Ok(fix(&[], 2_905_300)));
}

#[test]
fn rent_is_never_skipped_even_if_nothing_else_works() {
    let only_rent = [payment("rent", "2027-01-05", 1_400_000, Level::Protected)];
    assert_eq!(smallest_fix(0, 0, &only_rent), Ok(None));
}

#[test]
fn two_optional_payments_go_before_one_important_one() {
    let payments = [
        payment("internet", "2027-01-04", 800_000, Level::Important),
        payment("app_one", "2027-01-04", 29_900, Level::Optional),
        payment("app_two", "2027-01-04", 29_900, Level::Optional),
    ];
    assert_eq!(smallest_fix(800_000, 0, &payments), Ok(fix(&["app_one", "app_two"], 0)));
}

#[test]
fn the_cheaper_payment_goes_when_either_one_works() {
    let payments = [
        payment("big", "2027-01-04", 50_000, Level::Optional),
        payment("small", "2027-01-04", 30_000, Level::Optional),
    ];
    assert_eq!(smallest_fix(60_000, 0, &payments), Ok(fix(&["small"], 10_000)));
}

#[test]
fn more_than_12_choices_is_reported() {
    let many: Vec<Payment> = (0..13)
        .map(|i| payment(&format!("p{i}"), "2027-01-04", 100, Level::Optional))
        .collect();
    assert_eq!(smallest_fix(0, 0, &many), Err(TooManyChoices));
}
