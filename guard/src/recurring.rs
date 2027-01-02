use std::collections::BTreeMap;

use chrono::{Datelike, Days, Months, NaiveDate};

use crate::types::{Level, Payment};
use crate::upload::{BankRow, Direction};

/// How far ahead we look.
pub const DAYS_AHEAD: u64 = 14;

/// Weekends and holidays move a payment by a day or two.
const DAYS_MOVED: i64 = 3;
/// A bank tries a bounced payment again within about this many days.
const DAYS_TO_RETRY: i64 = 10;

/// Words we look for, and what they mean. Checked from top to bottom, so a
/// protected word always wins over an optional one.
const KNOWN: [(&str, &str, &str, Level); 38] = [
    ("insurance", "insurance", "Insurance", Level::Protected),
    ("lic", "insurance", "LIC", Level::Protected),
    ("policy", "insurance", "Insurance", Level::Protected),
    ("laptop emi", "emi", "Laptop EMI", Level::Protected),
    ("emi", "emi", "EMI", Level::Protected),
    ("loan", "emi", "Loan", Level::Protected),
    ("finserv", "emi", "Bajaj Finserv", Level::Protected),
    ("finance", "emi", "Finance", Level::Protected),
    ("credit card", "card", "Credit card", Level::Protected),
    ("rent", "rent", "Rent", Level::Protected),
    ("kiraya", "rent", "Rent", Level::Protected),
    ("किराया", "rent", "Rent", Level::Protected),
    ("maintenance", "maintenance", "Maintenance", Level::Protected),
    ("school", "school", "School fees", Level::Protected),
    ("tuition", "school", "Tuition", Level::Protected),
    ("fees", "school", "Fees", Level::Protected),
    ("postpaid", "phone", "Phone", Level::Protected),
    ("electricity", "electricity", "Electricity", Level::Protected),
    ("water", "water", "Water", Level::Protected),
    ("gas", "gas", "Gas", Level::Protected),
    ("sip", "sip", "SIP", Level::Protected),
    ("mutual fund", "sip", "Mutual fund", Level::Protected),
    ("broadband", "internet", "Internet", Level::Important),
    ("gym", "gym", "Gym", Level::Optional),
    ("cult", "gym", "Cult", Level::Optional),
    ("netflix", "netflix", "Netflix", Level::Optional),
    ("spotify", "spotify", "Spotify", Level::Optional),
    ("prime video", "prime", "Prime Video", Level::Optional),
    ("amazon prime", "prime", "Amazon Prime", Level::Optional),
    ("hotstar", "hotstar", "Hotstar", Level::Optional),
    ("jiohotstar", "hotstar", "JioHotstar", Level::Optional),
    ("sonyliv", "sonyliv", "SonyLIV", Level::Optional),
    ("zee5", "zee5", "ZEE5", Level::Optional),
    ("youtube", "youtube", "YouTube", Level::Optional),
    ("audible", "audible", "Audible", Level::Optional),
    ("apple music", "apple_music", "Apple Music", Level::Optional),
    ("swiggy one", "swiggy_one", "Swiggy One", Level::Optional),
    ("zomato gold", "zomato_gold", "Zomato Gold", Level::Optional),
];

/// Words that mean the bank takes the money by itself.
const AUTOMATIC: [&str; 7] = ["autopay", "nach", "ach", "ecs", "mandate", "si", "standing"];

/// Words the bank adds. They are not the name of a shop.
const BANK_WORDS: [&str; 16] = [
    "upi", "dr", "cr", "p2m", "p2a", "neft", "imps", "rtgs", "pos", "autopay", "nach", "ach",
    "ecs", "mandate", "si", "atm wdl",
];

const MONTH_NAMES: [&str; 12] =
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/// Small letters, with one space between words. The vowel signs of Hindi, Tamil and
/// other Indian languages are not letters in Rust, but they belong to the word.
fn plain(text: &str) -> String {
    // These three are a full stop, a double one and a sign for short words.
    let mark = |c: char| matches!(c, '\u{0964}' | '\u{0965}' | '\u{0970}');
    let keep = |c: char| c.is_alphanumeric() || (('\u{0900}'..='\u{0DFF}').contains(&c) && !mark(c));
    let text: String = text.chars().map(|c| if keep(c) { c } else { ' ' }).collect();
    text.to_lowercase().split_whitespace().collect::<Vec<_>>().join(" ")
}

/// The words to search in. "HouseRent" gives both "houserent" and "house rent".
pub(crate) fn words(description: &str) -> String {
    let mut apart = String::new();
    let mut before = ' ';
    for c in description.chars() {
        if before.is_lowercase() && c.is_uppercase() {
            apart.push(' ');
        }
        apart.push(c);
        before = c;
    }
    format!("{} {}", plain(description), plain(&apart))
}

/// Is this a whole word in the text? "current" does not have "rent".
pub(crate) fn has(words: &str, word: &str) -> bool {
    words.match_indices(word).any(|(at, _)| {
        let (before, after) = (&words[..at], &words[at + word.len()..]);
        (before.is_empty() || before.ends_with(' ')) && (after.is_empty() || after.starts_with(' '))
    })
}

fn digits(word: &str) -> usize {
    word.chars().filter(char::is_ascii_digit).count()
}

/// A reference number, a year or a month, like "432198", "2026" or "dec26".
fn changes_each_month(word: &str) -> bool {
    let year = word.len() == 4 && word.starts_with("20") && digits(word) == 4;
    let letters = word.trim_end_matches(|c: char| c.is_ascii_digit());
    digits(word) >= 5 || year || MONTH_NAMES.contains(&letters)
}

/// The same shop, whatever reference number the bank added:
/// "UPI/DR/432198/Netflix" and "UPI/DR/907711/Netflix" are one shop.
pub fn same_shop(description: &str) -> String {
    let text = plain(description);
    let kept: Vec<&str> = text.split(' ').filter(|w| !changes_each_month(w)).collect();
    if kept.is_empty() { text } else { kept.join(" ") }
}

/// The id, name and level of a payment we know by its words.
fn known(description: &str) -> Option<(&'static str, &'static str, Level)> {
    let text = words(description);
    KNOWN
        .iter()
        .find(|(word, ..)| has(&text, word))
        .map(|(_, id, name, level)| (*id, *name, *level))
}

/// Is this one of the subscriptions we know, such as Hotstar or Zomato Gold?
pub(crate) fn is_known_optional(description: &str) -> bool {
    known(description).is_some_and(|(.., level)| level == Level::Optional)
}

/// "UPI/DR/432198/Zomato/dinner" gives "Zomato".
pub fn shop_name(description: &str) -> String {
    let is_name = |part: &&str| {
        let text = plain(part);
        !text.is_empty()
            && !BANK_WORDS.contains(&text.as_str())
            && !text.split(' ').all(|w| digits(w) >= 5)
    };
    let mut parts: Vec<&str> = description.split('/').map(str::trim).collect();
    // Some banks write "UPI-SWIGGY-..." instead.
    if let [only] = parts[..] {
        let first = plain(only.split('-').next().unwrap_or(""));
        if BANK_WORDS.contains(&first.as_str()) {
            parts = only.split('-').map(str::trim).collect();
        }
    }
    parts.into_iter().find(is_name).unwrap_or(description).to_string()
}

/// The name we show for a payment: "AUTOPAY/Netflix India" gives "Netflix".
pub fn name_of(description: &str) -> String {
    known(description).map_or_else(|| shop_name(description), |(_, name, _)| name.to_string())
}

/// Gives a payment its id, name and level. One we do not know is protected:
/// it could be a loan or a fee, so we never suggest skipping it.
fn make_payment(description: &str, date: String, amount_paise: i64, number: usize) -> Payment {
    let (id, level) = match known(description) {
        Some((id, _, level)) => (id.to_string(), level),
        None => (format!("payment_{number}"), Level::Protected),
    };
    Payment { id, name: name_of(description), date, amount_paise, level }
}

/// Two payments must never share an id, or skipping one would skip both.
fn make_ids_different(payments: &mut [Payment]) {
    for i in 1..payments.len() {
        if payments[..i].iter().any(|p| p.id == payments[i].id) {
            payments[i].id = format!("{}_{i}", payments[i].id);
        }
    }
}

/// One row of a shop, with its date already read.
type Paid<'a> = (NaiveDate, &'a BankRow);

/// Is `date` about one month before `later`? A weekend may move it a little.
fn a_month_before(date: NaiveDate, later: NaiveDate) -> bool {
    later
        .checked_sub_months(Months::new(1))
        .is_some_and(|expected| (date - expected).num_days().abs() <= DAYS_MOVED)
}

/// Finds the same payment one month and two months before the newest row,
/// and takes all three out of `rows`. `rows` must be sorted by date.
/// `alike` says whether two amounts can be the same bill.
fn take_three<'a>(
    rows: &mut Vec<Paid<'a>>,
    newest: usize,
    alike: impl Fn(i64, i64) -> bool,
) -> Option<[Paid<'a>; 3]> {
    let before = |later: usize| {
        (0..later).rev().find(|&i| {
            a_month_before(rows[i].0, rows[later].0)
                && alike(rows[i].1.amount_paise, rows[newest].1.amount_paise)
        })
    };
    let middle = before(newest)?;
    let oldest = before(middle)?;
    let (c, b, a) = (rows.remove(newest), rows.remove(middle), rows.remove(oldest));
    Some([a, b, c])
}

/// The day this payment usually happens. If it is always the last day of the
/// month, that is 31, which becomes 28, 29 or 30 in a shorter month.
fn usual_day(three: &[Paid; 3]) -> u32 {
    let is_last_day = |d: NaiveDate| d.succ_opt().is_some_and(|next| next.day() == 1);
    if three.iter().all(|(d, _)| is_last_day(*d)) {
        return 31;
    }
    let times = |day: u32| three.iter().filter(|(d, _)| d.day() == day).count();
    three
        .iter()
        .map(|(d, _)| d.day())
        .max_by_key(|day| (times(*day), std::cmp::Reverse(*day)))
        .unwrap_or(1)
}

/// The usual day that is nearest to one month after the newest payment.
fn next_due(newest: NaiveDate, day: u32) -> Option<NaiveDate> {
    let about = newest.checked_add_months(Months::new(1))?;
    let first = about.with_day(1)?;
    let months = [first.checked_sub_months(Months::new(1))?, first, first.checked_add_months(Months::new(1))?];
    months
        .into_iter()
        .filter_map(|m| (28..=day.max(28)).rev().find_map(|d| m.with_day(d.min(day))))
        .min_by_key(|d| (*d - about).num_days().abs())
}

/// The amount to expect. If the last two were different, we expect the
/// biggest of the three: too careful is better.
fn expected_amount(three: &[Paid; 3]) -> i64 {
    let [a, b, c] = three.map(|(_, row)| row.amount_paise);
    if b == c { c } else { a.max(b).max(c) }
}

/// Finds payments that repeat every month, and when each is due next.
pub fn find_recurring(rows: &[BankRow], today: &str) -> Vec<Payment> {
    let Ok(today) = today.parse::<NaiveDate>() else {
        return Vec::new();
    };
    let Some(last_day) = today.checked_add_days(Days::new(DAYS_AHEAD)) else {
        return Vec::new();
    };

    // A payment that bounced or was refunded still counts, because the bank
    // will try to take it again next month.
    let mut shops: BTreeMap<String, Vec<Paid>> = BTreeMap::new();
    for row in rows {
        if let (Direction::Debit, 1.., Ok(date)) = (row.direction, row.amount_paise, row.date.parse()) {
            shops.entry(same_shop(&row.description)).or_default().push((date, row));
        }
    }

    let mut found = Vec::new();
    for mut shop in shops.into_values() {
        shop.sort_by_key(|(date, _)| *date);
        for three in series(&mut shop) {
            let (newest, row) = three[2];
            let Some(mut due) = next_due(newest, usual_day(&three)) else {
                continue;
            };
            // A few days late usually means a weekend. It is still coming.
            if due < today && (today - due).num_days() <= DAYS_MOVED {
                due = today;
            }
            if (today..=last_day).contains(&due) {
                let number = found.len() + 1;
                found.push(make_payment(&row.description, due.to_string(), expected_amount(&three), number));
            }
        }
    }
    found.sort_by(|a, b| a.date.cmp(&b.date));
    make_ids_different(&mut found);
    found
}

/// A bill that bounced and was taken again a few days later is still one bill.
fn taken_again(later: &Paid, earlier: &Paid) -> bool {
    later.1.amount_paise == earlier.1.amount_paise && (later.0 - earlier.0).num_days() <= DAYS_TO_RETRY
}

/// Every monthly payment to one shop. There can be two, like two loans.
fn series<'a>(shop: &mut Vec<Paid<'a>>) -> Vec<[Paid<'a>; 3]> {
    let Some((end, last)) = shop.last().copied() else {
        return Vec::new();
    };
    let automatic = known(&last.description).is_some()
        || AUTOMATIC.iter().any(|word| has(&words(&last.description), word));
    let must_be_paid = known(&last.description).is_some_and(|(.., level)| level == Level::Protected);
    let mut bills = shop.clone();
    bills.dedup_by(|later, earlier| taken_again(later, earlier));
    let once_a_month = bills.windows(2).all(|two| (two[1].0 - two[0].0).num_days() > 20);
    // An old payment cannot be due again, so start only from the last month.
    let recent = |date: NaiveDate| (end - date).num_days() <= 31 + DAYS_MOVED;

    if !automatic {
        // You may buy the same coffee often. Only once a month looks like a bill.
        let all = shop.clone();
        shop.retain(|(date, row)| {
            let near = |d: &NaiveDate| (*date - *d).num_days().abs() <= 20;
            all.iter().filter(|(d, r)| r.amount_paise == row.amount_paise && near(d)).count() == 1
        });
    }

    let mut found = Vec::new();
    let mut take_all = |shop: &mut Vec<Paid<'a>>, alike: fn(i64, i64) -> bool| {
        let mut i = shop.len();
        while i > 0 {
            i -= 1;
            if i < shop.len() && recent(shop[i].0) {
                if let Some(three) = take_three(shop, i, alike) {
                    found.push(three);
                    i = shop.len();
                }
            }
        }
    };
    // First the exact amounts. Then a phone bill, or a price that went up.
    take_all(shop, |a, b| a == b);
    if automatic {
        take_all(shop, |a, b| a.max(b) <= a.min(b) + a.min(b) / 2);
    }
    // An electricity or card bill can double. If a bill that must be paid comes
    // once a month, any amount counts: missing it would be worse.
    if must_be_paid && once_a_month {
        shop.dedup_by(|later, earlier| taken_again(later, earlier));
        take_all(shop, |_, _| true);
    }
    found
}
