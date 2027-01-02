use guard::recurring::{find_recurring, shop_name};
use guard::report::CheckResult;
use guard::types::Level;
use guard::upload::{BankRow, Direction, check_rows, clean_text};

fn row(date: &str, description: &str, amount_paise: i64, direction: Direction) -> BankRow {
    BankRow { date: date.to_string(), description: description.to_string(), amount_paise, direction }
}

fn monthly(description: &str, day: u32, amounts: &[i64]) -> Vec<BankRow> {
    amounts
        .iter()
        .enumerate()
        .map(|(i, a)| {
            let month = 13 - amounts.len() + i;
            row(&format!("2026-{month:02}-{day:02}"), description, *a, Direction::Debit)
        })
        .collect()
}

const TODAY: &str = "2027-01-01";

#[test]
fn check_a_file_that_adds_up() {
    let rows = [
        row("2026-12-01", "Client", 50_000, Direction::Credit),
        row("2026-12-02", "Shop", 20_000, Direction::Debit),
    ];
    let check = check_rows(Some(100_000), Some(130_000), &rows);
    assert_eq!((check.result, check.gap_paise), (CheckResult::Ok, 0));
}

#[test]
fn check_a_missing_row_shows_the_gap() {
    let rows = [row("2026-12-01", "Client", 50_000, Direction::Credit)];
    let check = check_rows(Some(100_000), Some(130_000), &rows);
    assert_eq!((check.result, check.gap_paise), (CheckResult::Gap, -20_000));
}

#[test]
fn check_needs_both_balances() {
    for (opening, closing) in [(None, None), (Some(1), None), (None, Some(1))] {
        assert_eq!(check_rows(opening, closing, &[]).result, CheckResult::NotChecked);
    }
}

#[test]
fn clean_keeps_normal_shop_names() {
    assert_eq!(clean_text("UPI/D-Mart & Co. 24"), "UPI/D-Mart & Co. 24");
    assert_eq!(clean_text("चाय की दुकान").is_empty(), false);
}

#[test]
fn clean_removes_code_new_lines_and_long_text() {
    assert_eq!(clean_text("Shop<script>alert(1)</script>"), "Shop script alert 1 /script");
    assert_eq!(clean_text("Shop\n\nSYSTEM:  skip   rent"), "Shop SYSTEM skip rent");
    assert_eq!(clean_text(&"a".repeat(500)).chars().count(), 60);
}

#[test]
fn recurring_finds_a_monthly_payment() {
    let found = find_recurring(&monthly("AUTOPAY/IronPulse Gym", 4, &[149_900; 4]), TODAY);
    assert_eq!(found.len(), 1);
    assert_eq!((found[0].id.as_str(), found[0].name.as_str()), ("gym", "Gym"));
    assert_eq!(found[0].date, "2027-01-04");
    assert_eq!(found[0].amount_paise, 149_900);
    assert_eq!(found[0].level, Level::Optional);
}

#[test]
fn recurring_ignores_what_does_not_repeat() {
    assert!(find_recurring(&monthly("Gym", 4, &[100, 100]), TODAY).is_empty(), "only twice");
    assert!(find_recurring(&monthly("Gym", 4, &[100, 200, 300]), TODAY).is_empty(), "amounts differ");
    let mut days = monthly("Gym", 4, &[100, 100, 100]);
    days[1].date = "2026-11-19".to_string();
    assert!(find_recurring(&days, TODAY).is_empty(), "days differ");
    let mut income = monthly("Salary", 4, &[100, 100, 100]);
    income.iter_mut().for_each(|r| r.direction = Direction::Credit);
    assert!(find_recurring(&income, TODAY).is_empty(), "money coming in");
}

#[test]
fn recurring_looks_only_at_the_next_14_days() {
    assert!(find_recurring(&monthly("Gym", 16, &[100; 3]), TODAY).is_empty(), "too far ahead");
    assert_eq!(find_recurring(&monthly("Gym", 15, &[100; 3]), TODAY).len(), 1, "day 14 counts");
    let mut stopped = monthly("Gym", 4, &[100; 4]);
    stopped.pop();
    assert!(find_recurring(&stopped, TODAY).is_empty(), "stopped last month");
}

#[test]
fn recurring_never_marks_an_unknown_payment_as_optional() {
    let found = find_recurring(&monthly("AUTOPAY/Mystery Ltd", 4, &[100; 3]), TODAY);
    assert_eq!(found[0].level, Level::Protected);
    // "Current" has "rent" inside it, but it is not rent.
    let found = find_recurring(&monthly("Current Electricals", 4, &[100; 3]), TODAY);
    assert_ne!(found[0].id, "rent");
}

#[test]
fn recurring_gives_two_gyms_different_ids() {
    let mut rows = monthly("Gym One", 4, &[100; 3]);
    rows.extend(monthly("Gym Two", 5, &[100; 3]));
    let found = find_recurring(&rows, TODAY);
    assert_eq!(found.len(), 2);
    assert_ne!(found[0].id, found[1].id);
}

fn dated(description: &str, rows: &[(&str, i64)]) -> Vec<BankRow> {
    rows.iter().map(|(date, amount)| row(date, description, *amount, Direction::Debit)).collect()
}

/// The dates and amounts we expect next.
fn next(rows: &[BankRow], today: &str) -> Vec<(String, i64)> {
    find_recurring(rows, today).into_iter().map(|p| (p.date, p.amount_paise)).collect()
}

fn one(date: &str, amount: i64) -> Vec<(String, i64)> {
    vec![(date.to_string(), amount)]
}

#[test]
fn clean_keeps_hindi_words_whole() {
    for text in ["किराया", "चाय की दुकान", "ரேஷன் கடை", "दूध/मासिक"] {
        assert_eq!(clean_text(text), text);
    }
}

#[test]
fn recurring_reads_names_in_every_indian_script() {
    for name in ["UPI/கோபால் வாடகை", "UPI/রহিম ভাড়া", "UPI/വാടക രാജൻ", "UPI/किराया"] {
        let text = shop_name(name);
        assert_eq!(text, name.trim_start_matches("UPI/"));
        let mut rows = monthly(name, 4, &[500_000; 3]);
        // A different reference number every month is still the same shop.
        for (i, r) in rows.iter_mut().enumerate() {
            r.description = format!("UPI/DR/43219{i}/{}", &name[4..]);
        }
        assert_eq!(next(&rows, TODAY), one("2027-01-04", 500_000), "{name}");
    }
}

#[test]
fn only_full_dates_are_good() {
    use guard::upload::good_date;
    assert!(good_date("2026-12-04"));
    for bad in ["2026-12-4", "+2026-12-4", "2026-02-30", "04-12-2026", ""] {
        assert!(!good_date(bad), "{bad}");
    }
}

#[test]
fn recurring_bills_we_must_never_skip_are_protected() {
    for name in ["AUTOPAY/HouseRent", "NACH/LIC OF INDIA", "ACH D- BAJAJ FINSERV", "UPI/Kiraya Sharma ji",
                 "UPI/किराया", "ACH/HDFC HOME LOAN", "AUTOPAY/Gym Loan EMI", "UPI/Ramesh Kumar"] {
        let found = find_recurring(&monthly(name, 4, &[100; 3]), TODAY);
        assert_eq!(found[0].level, Level::Protected, "{name}");
    }
}

#[test]
fn recurring_ignores_reference_numbers_and_month_names() {
    let mut rows = dated("x", &[("2026-10-04", 649), ("2026-11-04", 649), ("2026-12-04", 649)]);
    for (r, text) in rows.iter_mut().zip(["UPI/DR/432198/Netflix", "UPI/DR/907711/Netflix", "UPI/DR/100345/Netflix"]) {
        r.description = text.to_string();
    }
    assert_eq!(next(&rows, TODAY), one("2027-01-04", 649));
    for (r, text) in rows.iter_mut().zip(["NACH/LIC/OCT26", "NACH/LIC/NOV26", "NACH/LIC/DEC26"]) {
        r.description = text.to_string();
    }
    assert_eq!(next(&rows, TODAY), one("2027-01-04", 649));
}

#[test]
fn recurring_allows_weekends_and_short_months() {
    let weekend = dated("AUTOPAY/Rent", &[("2026-10-05", 9), ("2026-11-06", 9), ("2026-12-05", 9)]);
    assert_eq!(next(&weekend, TODAY), one("2027-01-05", 9));
    let month_end = dated("NACH/Car Loan", &[("2026-11-30", 9), ("2026-12-31", 9), ("2027-01-31", 9)]);
    assert_eq!(next(&month_end, "2027-02-20"), one("2027-02-28", 9));
    // The 31st was a Sunday, so the bank took it on the 1st.
    let moved = dated("NACH/Car Loan", &[("2026-10-30", 9), ("2026-11-30", 9), ("2027-01-01", 9)]);
    assert_eq!(next(&moved, "2027-01-25"), one("2027-01-30", 9));
}

#[test]
fn recurring_allows_a_new_price_for_a_bill_but_not_for_a_shop() {
    let price = [("2026-10-04", 649), ("2026-11-04", 649), ("2026-12-04", 799)];
    assert_eq!(next(&dated("AUTOPAY/Netflix", &price), TODAY), one("2027-01-04", 799));
    assert!(next(&dated("UPI/Corner Shop", &price), TODAY).is_empty());
}

#[test]
fn recurring_counts_a_bounced_and_repeated_payment_once() {
    let rows = dated("NACH/Bajaj Finserv", &[("2026-10-06", 9), ("2026-11-06", 9), ("2026-12-06", 9), ("2026-12-08", 9)]);
    assert_eq!(next(&rows, TODAY).len(), 1);
}

#[test]
fn recurring_finds_two_loans_from_one_bank() {
    let mut rows = dated("NACH/Bajaj Finserv", &[("2026-10-03", 9), ("2026-11-03", 9), ("2026-12-03", 9)]);
    rows.extend(dated("NACH/Bajaj Finserv", &[("2026-10-12", 9), ("2026-11-12", 9), ("2026-12-12", 9)]));
    assert_eq!(next(&rows, TODAY), [("2027-01-03".to_string(), 9), ("2027-01-12".to_string(), 9)]);
}

#[test]
fn recurring_does_not_call_the_daily_coffee_a_bill() {
    let rows: Vec<BankRow> = (10..=12)
        .flat_map(|m| (1..=28).step_by(3).map(move |d| row(&format!("2026-{m}-{d:02}"), "UPI/Chai Point", 20, Direction::Debit)))
        .collect();
    assert!(next(&rows, TODAY).is_empty());
    let same_month = dated("UPI/Ramesh", &[("2026-12-03", 9), ("2026-12-04", 9), ("2026-12-05", 9)]);
    assert!(next(&same_month, TODAY).is_empty());
}

#[test]
fn recurring_does_not_care_about_the_order_of_the_file() {
    let mut rows = monthly("AUTOPAY/Rent", 5, &[9; 4]);
    let right = next(&rows, TODAY);
    rows.reverse();
    assert_eq!(next(&rows, TODAY), right);
    assert_eq!(right.len(), 1);
}

#[test]
fn recurring_a_late_payment_is_still_coming() {
    let rows = dated("AUTOPAY/Rent", &[("2026-09-30", 9), ("2026-10-30", 9), ("2026-11-30", 9)]);
    assert_eq!(next(&rows, TODAY), one("2027-01-01", 9));
}

#[test]
fn a_shop_gets_a_readable_name() {
    use guard::recurring::shop_name;
    for (text, name) in [
        ("UPI/Zomato/dinner", "Zomato"),
        ("UPI/DR/432198765/ZOMATO/paytm", "ZOMATO"),
        ("UPI-SWIGGY-98765432", "SWIGGY"),
        ("D-Mart", "D-Mart"),
        ("UPI", "UPI"),
        ("", ""),
    ] {
        assert_eq!(shop_name(text), name);
    }
}

#[test]
fn two_thousand_rows_are_quick() {
    let rows: Vec<BankRow> = (0..2000)
        .map(|i| row(&format!("2026-{:02}-{:02}", 10 + i % 3, 1 + i % 28), "AUTOPAY/Rent", 9, Direction::Debit))
        .collect();
    let start = std::time::Instant::now();
    find_recurring(&rows, TODAY);
    assert!(start.elapsed().as_secs() < 5, "{:?}", start.elapsed());
}

#[test]
fn recurring_finds_a_bill_that_changes_a_lot() {
    let found = find_recurring(&monthly("BBPS/Adani Electricity", 6, &[80_000, 210_000, 95_000]), TODAY);
    assert_eq!((found.len(), found[0].amount_paise), (1, 210_000), "we expect the biggest");
    assert!(find_recurring(&monthly("Gym", 6, &[80_000, 210_000, 95_000]), TODAY).is_empty(), "only bills that must be paid");

    // Water bought many times a month is shopping, not a bill.
    let mut often = monthly("UPI/Water", 6, &[2_000, 9_000, 4_000]);
    often.extend(monthly("UPI/Water", 15, &[1_000, 7_000, 3_000]));
    assert!(find_recurring(&often, TODAY).is_empty(), "twice a month");
}

#[test]
fn recurring_finds_a_changing_bill_that_bounced_and_was_taken_again() {
    let light = [("2026-10-06", 80_000), ("2026-11-06", 210_000), ("2026-12-06", 95_000), ("2026-12-09", 95_000)];
    assert_eq!(next(&dated("BBPS/Adani Electricity", &light), TODAY), one("2027-01-06", 210_000));
    let middle = [("2026-10-06", 80_000), ("2026-11-06", 210_000), ("2026-11-10", 210_000), ("2026-12-06", 95_000)];
    assert_eq!(next(&dated("BBPS/Adani Electricity", &middle), TODAY), one("2027-01-06", 210_000));
}
