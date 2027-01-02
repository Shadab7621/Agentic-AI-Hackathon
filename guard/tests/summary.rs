use guard::api::Visitor;
use guard::report::Month;
use guard::summary::{Category, Overview, make_overview};
use guard::upload::{BankRow, Direction};

fn row(date: &str, description: &str, amount_paise: i64, direction: Direction) -> BankRow {
    BankRow { date: date.to_string(), description: description.to_string(), amount_paise, direction }
}

fn month() -> Month {
    Visitor::new().month
}

/// Riya's real December, from the demo bank file.
fn december() -> Overview {
    Visitor::new().overview
}

fn category(overview: &Overview, name: &str) -> Category {
    overview.categories.iter().find(|c| c.name == name).unwrap().clone()
}

fn small_shops() -> Vec<BankRow> {
    (1..=6)
        .map(|i| row(&format!("2026-12-{i:02}"), &format!("UPI/Shop {i}"), 1_000, Direction::Debit))
        .collect()
}

#[test]
fn part1_totals_for_december() {
    assert_eq!(december().income_paise, 1_450_000);
    assert_eq!(december().spent_paise, 4_288_200);
}

#[test]
fn part1_other_months_do_not_count() {
    let rows = [
        row("2026-11-30", "UPI/Shop", 500, Direction::Debit),
        row("2026-12-01", "UPI/Shop", 700, Direction::Debit),
        row("2027-01-01", "NEFT/Client", 900, Direction::Credit),
    ];
    let overview = make_overview(&rows, &month());
    assert_eq!((overview.income_paise, overview.spent_paise), (0, 700));
}

#[test]
fn part2_categories_match_the_money_page() {
    let overview = december();
    for (name, spent, locked) in [
        ("Housing & EMI", 0, 1_879_900),
        ("Groceries", 344_500, 0),
        ("Food & Coffee", 193_000, 0),
        ("Travel & Commute", 141_000, 0),
        ("Subscriptions", 135_000, 214_800),
        ("Health & Dental", 1_380_000, 0),
    ] {
        let c = category(&overview, name);
        assert_eq!((c.spent_paise, c.locked_paise), (spent, locked), "{name}");
    }
}

#[test]
fn part2_every_rupee_is_counted_once() {
    let overview = december();
    let sum: i64 = overview.categories.iter().map(|c| c.spent_paise + c.locked_paise).sum();
    assert_eq!(sum, overview.spent_paise);
}

#[test]
fn part3_subscriptions_are_found() {
    let found = december().subscriptions;
    let names: Vec<(&str, i64)> = found.iter().map(|s| (s.name.as_str(), s.amount_paise)).collect();
    assert_eq!(names, [
        ("IronPulse Gym Mumbai", 149_900),
        ("Netflix India", 64_900),
        ("Jio Postpaid Mobile", 59_900),
        ("Figma Pro Subscription", 135_000),
    ]);
}

#[test]
fn part3_two_payments_are_not_a_subscription_yet() {
    let rows = [
        row("2026-11-04", "UPI/Spotify", 11_900, Direction::Debit),
        row("2026-12-04", "UPI/Spotify", 11_900, Direction::Debit),
    ];
    assert!(make_overview(&rows, &month()).subscriptions.is_empty());
}

#[test]
fn part4_only_the_dentist_is_unusual() {
    let found = december().unusual;
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].name, "SmileCare Dental Clinic - Emergency");
    assert_eq!(found[0].amount_paise, 1_380_000);
}

#[test]
fn part4_exactly_five_times_counts() {
    for (amount, count) in [(4_999, 0), (5_000, 1)] {
        let mut rows = small_shops();
        rows.push(row("2026-12-20", "UPI/Big Shop", amount, Direction::Debit));
        assert_eq!(make_overview(&rows, &month()).unusual.len(), count, "{amount}");
    }
}

#[test]
fn part4_money_coming_in_is_never_unusual() {
    let mut rows = small_shops();
    rows.push(row("2026-12-20", "NEFT/Client", 9_000_000, Direction::Credit));
    assert!(make_overview(&rows, &month()).unusual.is_empty());
}

#[test]
fn part4_too_few_payments_to_know() {
    let rows = [
        row("2026-12-01", "UPI/Shop", 100, Direction::Debit),
        row("2026-12-02", "UPI/Big Shop", 900_000, Direction::Debit),
    ];
    assert!(make_overview(&rows, &month()).unusual.is_empty());
}

#[test]
fn an_empty_file_does_not_crash() {
    let overview = make_overview(&[], &month());
    assert_eq!((overview.income_paise, overview.spent_paise), (0, 0));
}

#[test]
fn a_file_with_only_this_month_is_not_shown_as_empty() {
    let mut month = month();
    month.today = "2026-12-20".to_string();
    let rows = [row("2026-12-04", "UPI/Shop", 1_000, Direction::Debit)];
    let overview = make_overview(&rows, &month);
    assert_eq!((overview.month.as_str(), overview.spent_paise), ("2026-12", 1_000));
    assert!(overview.summary.starts_with("So far this month"));
    assert_eq!(december().month, "2026-12");
}

#[test]
fn free_rows_do_not_break_the_usual_amount() {
    let mut rows = small_shops();
    rows.iter_mut().for_each(|r| r.amount_paise = 0);
    rows.push(row("2026-12-20", "UPI/Shop", 2, Direction::Debit));
    assert!(make_overview(&rows, &month()).unusual.is_empty());

    // Many free rows and a few normal ones: only the big payment is a surprise.
    for (day, amount) in [(10, 20_000), (11, 21_000), (12, 22_000), (13, 23_000), (14, 300_000)] {
        rows.push(row(&format!("2026-12-{day}"), &format!("UPI/Shop{day}"), amount, Direction::Debit));
    }
    let found = make_overview(&rows, &month()).unusual;
    assert_eq!(found.iter().map(|u| u.amount_paise).collect::<Vec<_>>(), [300_000]);
}

#[test]
fn part3_every_subscription_we_know_is_found() {
    for name in ["UPI/Swiggy One", "AUTOPAY/JioHotstar", "UPI/SonyLIV", "UPI/YouTube Premium", "UPI/Zomato Gold"] {
        let rows: Vec<BankRow> = ["2026-10-09", "2026-11-09", "2026-12-09"]
            .iter()
            .map(|date| row(date, name, 29_900, Direction::Debit))
            .collect();
        let overview = make_overview(&rows, &Month { payments: Vec::new(), ..month() });
        assert_eq!(overview.subscriptions.len(), 1, "{name}");
        assert_eq!(category(&overview, "Subscriptions").spent_paise, 29_900, "{name}");
    }
}

#[test]
fn a_shop_with_the_price_and_day_of_a_bill_is_not_that_bill() {
    let rows = [row("2026-12-04", "UPI/Corner Shop", 149_900, Direction::Debit)];
    let overview = make_overview(&rows, &month());
    assert_eq!(category(&overview, "Other").spent_paise, 149_900);
}

#[test]
fn a_subscription_paid_twice_in_a_month_is_shown_once() {
    let rows: Vec<BankRow> = ["2026-11-04", "2026-12-04", "2026-12-05"]
        .iter()
        .map(|d| row(d, "AUTOPAY/Spotify", 11_900, Direction::Debit))
        .collect();
    assert_eq!(make_overview(&rows, &month()).subscriptions.len(), 1);
}

#[test]
fn paise_are_not_lost_in_the_summary() {
    let rows = [row("2026-12-04", "UPI/Shop", 1_234_550, Direction::Debit)];
    let summary = make_overview(&rows, &month()).summary;
    assert!(summary.contains("₹12,345.50 went out"), "{summary}");
    assert!(summary.contains("more than you earned by ₹12,345.50"), "{summary}");
}
