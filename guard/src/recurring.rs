use std::collections::BTreeMap;

use chrono::{Datelike, Days, Months, NaiveDate};

use crate::types::{Level, Payment};
use crate::upload::{BankRow, Direction};

/// How far ahead we look.
pub const DAYS_AHEAD: u64 = 14;

/// Words we look for, and what they mean. Checked from top to bottom.
const KNOWN: [(&str, &str, &str, Level); 12] = [
    ("insurance", "insurance", "Insurance", Level::Protected),
    ("laptop emi", "emi", "Laptop EMI", Level::Protected),
    ("emi", "emi", "EMI", Level::Protected),
    ("loan", "emi", "Loan", Level::Protected),
    ("rent", "rent", "Rent", Level::Protected),
    ("postpaid", "phone", "Phone", Level::Protected),
    ("electricity", "electricity", "Electricity", Level::Important),
    ("broadband", "internet", "Internet", Level::Important),
    ("gym", "gym", "Gym", Level::Optional),
    ("netflix", "netflix", "Netflix", Level::Optional),
    ("spotify", "spotify", "Spotify", Level::Optional),
    ("prime video", "prime", "Prime Video", Level::Optional),
];

/// Day of the month: "2026-12-04" gives 4.
fn day(date: &str) -> u32 {
    date.parse::<NaiveDate>().map_or(0, |d| d.day())
}

/// The same day next month: "2026-12-04" gives "2027-01-04".
fn next_month(date: &str) -> String {
    date.parse::<NaiveDate>()
        .ok()
        .and_then(|d| d.checked_add_months(Months::new(1)))
        .map_or_else(String::new, |d| d.to_string())
}

/// The last day we look at.
fn last_day(today: &str) -> String {
    today
        .parse::<NaiveDate>()
        .ok()
        .and_then(|d| d.checked_add_days(Days::new(DAYS_AHEAD)))
        .map_or_else(String::new, |d| d.to_string())
}

/// Gives a payment its id, name and level. One we do not know is
/// "important", so we never suggest skipping it first.
fn make_payment(description: &str, date: String, amount_paise: i64, number: usize) -> Payment {
    let text = description.to_lowercase();
    let words: Vec<&str> = text.split(|c: char| !c.is_alphanumeric()).collect();
    let spaced = format!(" {} ", words.join(" "));
    let known = KNOWN.iter().find(|(word, ..)| spaced.contains(&format!(" {word} ")));
    let (id, name, level) = match known {
        Some((_, id, name, level)) => (id.to_string(), name.to_string(), *level),
        None => (format!("payment_{number}"), description.to_string(), Level::Important),
    };
    Payment { id, name, date, amount_paise, level }
}

/// Two payments must never share an id, or skipping one would skip both.
fn make_ids_different(payments: &mut [Payment]) {
    for i in 1..payments.len() {
        if payments[..i].iter().any(|p| p.id == payments[i].id) {
            payments[i].id = format!("{}_{i}", payments[i].id);
        }
    }
}

/// Finds payments that repeat every month, and when each is due next.
pub fn find_recurring(rows: &[BankRow], today: &str) -> Vec<Payment> {
    let mut found = find(rows, today);
    found.sort_by(|a, b| a.date.cmp(&b.date));
    make_ids_different(&mut found);
    found
}

fn find(rows: &[BankRow], today: &str) -> Vec<Payment> {
    let mut groups: BTreeMap<&str, Vec<&BankRow>> = BTreeMap::new();
    for row in rows {
        if row.direction == Direction::Debit {
            groups.entry(row.description.as_str()).or_default().push(row);
        }
    }

    let mut found = Vec::new();
    for (description, group) in groups {
        if group.len() < 3 {
            continue;
        }

        let last = group[group.len() - 1];
        if !group.iter().all(|r| r.amount_paise == last.amount_paise) {
            continue;
        }
        if !group.iter().all(|r| day(&r.date) == day(&last.date)) {
            continue;
        }

        let next = next_month(&last.date);
        if next.as_str() < today || next > last_day(today) {
            continue;
        }

        found.push(make_payment(
            description,
            next,
            last.amount_paise,
            found.len() + 1,
        ));
    }

    found
}
