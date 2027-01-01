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

/// Opening balance + money in - money out must equal the closing balance.
/// Pasted SMS has no opening or closing balance, so it cannot be checked.
pub fn check_rows(opening: Option<i64>, closing: Option<i64>, rows: &[BankRow]) -> DataCheck {
    let (Some(opening), Some(closing)) = (opening, closing) else {
        return DataCheck {
            result: CheckResult::NotChecked,
            gap_paise: 0,
        };
    };

    let mut total = opening;
    for row in rows {
        match row.direction {
            Direction::Credit => total += row.amount_paise,
            Direction::Debit => total -= row.amount_paise,
        }
    }

    let gap = closing - total;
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
        if c.is_alphanumeric() || "-/&.".contains(c) {
            clean.push(c);
        } else {
            clean.push(' ');
        }
    }

    let words: Vec<&str> = clean.split_whitespace().collect();
    words.join(" ").chars().take(MAX_TEXT).collect()
}
