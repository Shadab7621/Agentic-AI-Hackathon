use crate::forecast::forecast;
use crate::types::{Level, Payment};

/// More choices than this would take too long to try.
pub const MAX_CHOICES: usize = 12;

/// A group of payments to skip, and the lowest balance if they are skipped.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fix {
    pub skip: Vec<String>,
    pub left_paise: i64,
}

/// There are too many payments to try every group. Never drop one silently.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TooManyChoices;

/// Finds the least painful group of payments to skip, so that the balance
/// never drops below the cushion. `Ok(None)` means no group is enough.
pub fn smallest_fix(
    balance_paise: i64,
    cushion_paise: i64,
    payments: &[Payment],
) -> Result<Option<Fix>, TooManyChoices> {
    let choices: Vec<&Payment> = payments.iter().filter(|p| p.can_skip()).collect();
    if choices.len() > MAX_CHOICES {
        return Err(TooManyChoices);
    }

    let mut best = None;
    let mut best_pain = (usize::MAX, usize::MAX, i64::MAX);

    for group in 0..(1 << choices.len()) {
        let mut skip = Vec::new();
        let mut important = 0;
        let mut total = 0;

        for (i, payment) in choices.iter().enumerate() {
            if group & (1 << i) != 0 {
                skip.push(payment.id.clone());
                if payment.level == Level::Important {
                    important += 1;
                }
                total += payment.amount_paise;
            }
        }

        let rows = forecast(balance_paise, payments, &skip);
        let lowest = rows
            .iter()
            .map(|r| r.balance_after_paise)
            .min()
            .unwrap_or(balance_paise);

        if lowest < cushion_paise {
            continue;
        }

        let pain = (important, skip.len(), total);
        if pain < best_pain {
            best_pain = pain;
            best = Some(Fix {
                skip,
                left_paise: lowest,
            });
        }
    }

    Ok(best)
}
