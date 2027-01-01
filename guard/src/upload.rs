use serde::{Deserialize, Serialize};

use crate::report::{CheckResult, DataCheck};

/// The longest shop name we keep.
pub const MAX_TEXT: usize = 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    Debit,
    Credit,
}

/// One line of a bank file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BankRow {
    pub date: String,
    pub description: String,
    pub amount_paise: i64,
    pub direction: Direction,
}

/// Is this a real date, written like "2026-12-04"?
/// Rows are sorted as text, so "2026-12-4" would end up in the wrong place.
pub fn good_date(date: &str) -> bool {
    date.parse::<chrono::NaiveDate>().is_ok_and(|d| d.to_string() == date)
}

/// The balance after all these rows.
pub fn balance_after(opening: i64, rows: &[BankRow]) -> i64 {
    rows.iter().fold(opening, |balance, row| match row.direction {
        Direction::Credit => balance + row.amount_paise,
        Direction::Debit => balance - row.amount_paise,
    })
}

/// Opening balance + money in - money out must equal the closing balance.
/// Pasted SMS has no opening or closing balance, so it cannot be checked.
pub fn check_rows(opening: Option<i64>, closing: Option<i64>, rows: &[BankRow]) -> DataCheck {
    let (Some(opening), Some(closing)) = (opening, closing) else {
        return DataCheck {
            result: CheckResult::NotChecked,
            gap_paise: 0,
        };
    };

    let gap = closing - balance_after(opening, rows);
    let result = if gap == 0 {
        CheckResult::Ok
    } else {
        CheckResult::Gap
    };

    DataCheck {
        result,
        gap_paise: gap,
    }
}

/// Makes text from a bank file safe to store. The AI reads it later.
pub fn clean_text(text: &str) -> String {
    let mut clean = String::new();
    for c in text.chars() {
        // The vowel signs of Hindi, Tamil and other Indian languages are not
        // "alphanumeric", but without them the words are broken.
        let indian_sign = ('\u{0900}'..='\u{0DFF}').contains(&c);
        if c.is_alphanumeric() || indian_sign || "-/&.".contains(c) {
            clean.push(c);
        } else if c == '\u{200C}' || c == '\u{200D}' {
            // Invisible joiners inside Indian words. Leave them out.
        } else {
            clean.push(' ');
        }
    }

    let words: Vec<&str> = clean.split_whitespace().collect();
    words.join(" ").chars().take(MAX_TEXT).collect()
}
