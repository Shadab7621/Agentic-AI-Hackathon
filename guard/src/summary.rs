use std::collections::{BTreeSet, HashMap};

use serde::{Deserialize, Serialize};

use crate::recurring::{has, is_known_optional, name_of, same_shop, shop_name, words};
use crate::report::Month;
use crate::types::Payment;
use crate::upload::{BankRow, Direction};

/// A payment this many times bigger than usual is unusual.
pub const UNUSUAL_TIMES: i64 = 5;
/// The money page shows at most this many of each.
const MAX_SHOWN: usize = 20;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Category {
    pub name: String,
    pub limit_paise: i64,
    pub spent_paise: i64,
    pub locked_paise: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Subscription {
    pub name: String,
    pub amount_paise: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Unusual {
    pub date: String,
    pub name: String,
    pub amount_paise: i64,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Goal {
    pub name: String,
    pub target_paise: i64,
    pub saved_paise: i64,
    pub reach_by: String,
}

/// Everything the money page shows.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Overview {
    /// The month this is about, like "2026-12".
    pub month: String,
    pub income_paise: i64,
    pub spent_paise: i64,
    pub categories: Vec<Category>,
    pub subscriptions: Vec<Subscription>,
    pub unusual: Vec<Unusual>,
    pub goals: Vec<Goal>,
    pub summary: String,
}

/// Category, monthly limit in paise, and the words that belong to it.
/// Checked from top to bottom, so "Swiggy Instamart" is groceries.
const CATEGORIES: [(&str, i64, &[&str]); 7] = [
    ("Housing & EMI", 1_900_000, &["rent", "kiraya", "किराया", "emi", "loan", "finserv", "insurance", "lic", "postpaid", "electricity", "broadband"]),
    ("Groceries", 600_000, &["instamart", "groceries", "dmart", "blinkit", "zepto", "bigbasket"]),
    ("Food & Coffee", 350_000, &["swiggy", "zomato", "coffee", "dinner", "lunch", "restaurant"]),
    ("Travel & Commute", 250_000, &["uber", "metro", "rapido", "ola", "indigo", "irctc"]),
    ("Subscriptions", 350_000, &["netflix", "gym", "figma", "spotify", "prime"]),
    ("Health & Dental", 300_000, &["dental", "clinic", "hospital", "pharmacy"]),
    ("Other", 300_000, &[]),
];

/// More subscriptions, next to the ones in `recurring.rs`.
const SUBSCRIPTION_WORDS: [&str; 3] = ["figma", "prime", "postpaid"];

fn has_word(description: &str, any_of: &[&str]) -> bool {
    let text = words(description);
    any_of.iter().any(|word| has(&text, word))
}

/// "UPI/Zomato/dinner" gives "Food & Coffee". Unknown shops give "Other".
fn category_of(description: &str) -> &'static str {
    // "Swiggy One" is a subscription, not food.
    if is_known_optional(description) {
        return "Subscriptions";
    }
    CATEGORIES
        .iter()
        .find(|(_, _, words)| has_word(description, words))
        .map_or("Other", |(name, ..)| *name)
}

fn is_subscription(description: &str) -> bool {
    is_known_optional(description) || has_word(description, &SUBSCRIPTION_WORDS)
}

/// Is this the same bill as one that is coming up? Those count as
/// "locked", so they must not count as "spent" too.
fn is_coming(row: &BankRow, coming: &[Payment]) -> bool {
    let day = |date: &str| date.get(8..).and_then(|d| d.parse::<i64>().ok()).unwrap_or(0);
    let name = name_of(&row.description);
    coming.iter().any(|p| {
        // The 31st and the 1st are neighbours too.
        let apart = (day(&p.date) - day(&row.date)).abs();
        p.name == name && !(4..28).contains(&apart)
    })
}

/// Everything paid to one shop, counted once for the whole file.
struct Times(HashMap<(String, i64), usize>);

impl Times {
    fn count(all: &[BankRow]) -> Self {
        let mut times = HashMap::new();
        for row in all.iter().filter(|r| r.direction == Direction::Debit) {
            *times.entry((same_shop(&row.description), row.amount_paise)).or_insert(0) += 1;
        }
        Self(times)
    }

    /// Was this same amount paid to this same shop at least 3 times?
    fn is_regular(&self, row: &BankRow) -> bool {
        self.0.get(&(same_shop(&row.description), row.amount_paise)).is_some_and(|n| *n >= 3)
    }
}

/// 1234500 paise gives "₹12,345", and 1234550 gives "₹12,345.50".
fn rupees(paise: i64) -> String {
    let part = match paise.abs() % 100 {
        0 => String::new(),
        p => format!(".{p:02}"),
    };
    let digits = (paise.abs() / 100).to_string();
    let (head, tail) = digits.split_at(digits.len().saturating_sub(3));
    let mut groups: Vec<String> = Vec::new();
    let mut head = head.to_string();
    while !head.is_empty() {
        let at = head.len().saturating_sub(2);
        groups.insert(0, head.split_off(at));
    }
    groups.push(tail.to_string());
    let minus = if paise < 0 { "-" } else { "" };
    format!("{minus}₹{}{part}", groups.join(","))
}

/// The month before today: "2027-01-01" gives "2026-12".
fn last_month(today: &str) -> String {
    today
        .parse::<chrono::NaiveDate>()
        .ok()
        .and_then(|d| d.checked_sub_months(chrono::Months::new(1)))
        .map_or_else(String::new, |d| d.to_string()[..7].to_string())
}

/// Works out the money page from the bank file.
pub fn make_overview(all: &[BankRow], month: &Month) -> Overview {
    let in_month = |name: &str| -> Vec<&BankRow> {
        all.iter().filter(|r| !name.is_empty() && r.date.starts_with(name)).collect()
    };
    let mut name = last_month(&month.today);
    let mut rows = in_month(&name);
    let mut when = "Last month";
    if rows.is_empty() {
        // The file may hold only this month.
        name = month.today.get(..7).unwrap_or("").to_string();
        rows = in_month(&name);
        when = "So far this month";
    }
    let times = Times::count(all);
    let (income_paise, spent_paise) = totals(&rows);
    let locked_in = |category: &str| -> i64 {
        // Payment names are short, so look the bill up in the file.
        rows.iter()
            .filter(|r| r.direction == Direction::Debit && is_coming(r, &month.payments))
            .filter(|r| category_of(&r.description) == category)
            .map(|r| r.amount_paise)
            .sum()
    };
    let categories: Vec<Category> = CATEGORIES
        .iter()
        .map(|(name, limit, _)| Category {
            name: name.to_string(),
            limit_paise: *limit,
            spent_paise: spent_on(name, &rows, &month.payments),
            locked_paise: locked_in(name),
        })
        .filter(|c| c.name != "Other" || c.spent_paise > 0 || c.locked_paise > 0)
        .collect();
    let unusual = find_unusual(&rows, all, &times);
    let left = income_paise - spent_paise;
    let mut summary = format!(
        "{when} {} came in and {} went out, so you {} {}.",
        rupees(income_paise),
        rupees(spent_paise),
        if left < 0 { "spent more than you earned by" } else { "kept" },
        rupees(left.abs()),
    );
    if let Some(big) = unusual.first() {
        summary.push_str(&format!(" The biggest surprise was {} at {}.", rupees(big.amount_paise), big.name));
    }
    Overview {
        month: name,
        income_paise,
        spent_paise,
        categories,
        subscriptions: find_subscriptions(&rows, &times),
        unusual,
        goals: vec![Goal {
            name: "New drawing tablet".to_string(),
            target_paise: 1_800_000,
            saved_paise: 620_000,
            reach_by: "2027-07-15".to_string(),
        }],
        summary,
    }
}

fn unusual(row: &BankRow, usual: i64) -> Unusual {
    Unusual {
        date: row.date.clone(),
        name: shop_name(&row.description),
        amount_paise: row.amount_paise,
        reason: format!(
            "About {} times your usual payment of {}.",
            (row.amount_paise + usual / 2) / usual,
            rupees(usual)
        ),
    }
}

/// Money in and money out.
fn totals(rows: &[&BankRow]) -> (i64, i64) {
    let mut income = 0;
    let mut spent = 0;
    for row in rows {
        match row.direction {
            Direction::Credit => income += row.amount_paise,
            Direction::Debit => spent += row.amount_paise,
        }
    }
    (income, spent)
}

/// Money spent on one category, without the bills that are coming up again.
fn spent_on(category: &str, rows: &[&BankRow], coming: &[Payment]) -> i64 {
    let mut total = 0;
    for row in rows {
        if row.direction == Direction::Debit
            && category_of(&row.description) == category
            && !is_coming(row, coming)
        {
            total += row.amount_paise;
        }
    }
    total
}

/// Subscriptions paid this month that were paid at least 3 times.
fn find_subscriptions(rows: &[&BankRow], times: &Times) -> Vec<Subscription> {
    let mut found = Vec::new();
    let mut seen = BTreeSet::new();
    for row in rows {
        if row.direction == Direction::Debit
            && is_subscription(&row.description)
            && times.is_regular(row)
            && found.len() < MAX_SHOWN
            && seen.insert((same_shop(&row.description), row.amount_paise))
        {
            found.push(Subscription {
                name: shop_name(&row.description),
                amount_paise: row.amount_paise,
            });
        }
    }
    found
}

/// Payments this month that are far bigger than usual.
fn find_unusual(rows: &[&BankRow], all: &[BankRow], times: &Times) -> Vec<Unusual> {
    let mut amounts = Vec::new();
    for row in all {
        // A free row says nothing about what she usually pays.
        if row.direction == Direction::Debit && row.amount_paise > 0 && !times.is_regular(row) {
            amounts.push(row.amount_paise);
        }
    }
    if amounts.len() < 5 {
        return Vec::new();
    }
    amounts.sort();
    let usual = amounts[amounts.len() / 2];

    let mut found = Vec::new();
    for row in rows {
        if row.direction == Direction::Debit
            && !times.is_regular(row)
            && row.amount_paise >= usual * UNUSUAL_TIMES
        {
            found.push(unusual(row, usual));
        }
    }
    // The biggest surprise first.
    found.sort_by_key(|u| std::cmp::Reverse(u.amount_paise));
    found.truncate(MAX_SHOWN);
    found
}
