use chrono::{Days, NaiveDate};
use serde::{Deserialize, Serialize};

use crate::fixes::{TooManyChoices, smallest_fix};
use crate::forecast::forecast;
use crate::types::{Level, Payment};

/// What we know about Riya's month.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Month {
    pub today: String,
    pub balance_paise: i64,
    pub cushion_paise: i64,
    pub possible_charges_paise: i64,
    pub data_check: DataCheck,
    pub payments: Vec<Payment>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    AtRisk,
    Safe,
    NotChecked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CheckResult {
    Ok,
    Gap,
    NotChecked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct DataCheck {
    pub result: CheckResult,
    pub gap_paise: i64,
}

/// One row of the payments table on the main screen.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Line {
    pub id: String,
    pub name: String,
    pub date: String,
    pub amount_paise: i64,
    pub level: Level,
    pub balance_after_paise: i64,
    pub fails: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FirstFailure {
    pub payment_id: String,
    pub date: String,
    pub short_paise: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AddMoney {
    pub amount_paise: i64,
    pub by: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum FixType {
    JustEnough,
    Safer,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Choice {
    #[serde(rename = "type")]
    pub kind: FixType,
    pub skip: Vec<String>,
    pub left_paise: i64,
}

/// Everything the main screen needs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Report {
    pub as_of: String,
    pub balance_paise: i64,
    pub cushion_paise: i64,
    pub status: Status,
    pub data_check: DataCheck,
    pub payments: Vec<Line>,
    pub first_failure: Option<FirstFailure>,
    pub total_short_paise: i64,
    pub possible_charges_paise: i64,
    pub add_money: Option<AddMoney>,
    pub fixes: Vec<Choice>,
}

/// The day before `date`, but never earlier than `today`.
fn day_before(date: &str, today: &str) -> String {
    let before = date
        .parse::<NaiveDate>()
        .ok()
        .and_then(|d| d.checked_sub_days(Days::new(1)))
        .map(|d| d.to_string())
        .unwrap_or_else(|| today.to_string());
    before.max(today.to_string())
}

/// Turns Riya's month into the answer the main screen shows.
pub fn build_report(month: &Month) -> Result<Report, TooManyChoices> {
    let rows = forecast(month.balance_paise, &month.payments, &[]);

    // The rows with the name, amount and level added, for the table.
    let lines: Vec<Line> = rows
        .iter()
        .filter_map(|row| {
            let payment = month.payments.iter().find(|p| p.id == row.id)?;
            Some(Line {
                id: row.id.clone(),
                name: payment.name.clone(),
                date: row.date.clone(),
                amount_paise: payment.amount_paise,
                level: payment.level,
                balance_after_paise: row.balance_after_paise,
                fails: row.fails,
            })
        })
        .collect();

    // Step 1: the first failure
    let mut first_failure = None;
    for row in &rows {
        if row.fails {
            first_failure = Some(FirstFailure {
                payment_id: row.id.clone(),
                date: row.date.clone(),
                short_paise: -row.balance_after_paise,
            });
            break;
        }
    }

    // Step 2: the most she is short by
    let mut total_short = 0;
    for row in &rows {
        let short = -row.balance_after_paise;
        if short > total_short {
            total_short = short;
        }
    }

    // Step 3: the status
    let status = if first_failure.is_some() {
        Status::AtRisk
    } else if month.data_check.result == CheckResult::Ok {
        Status::Safe
    } else {
        Status::NotChecked
    };

    // Step 4: what she can do
    let mut add_money = None;
    let mut fixes = Vec::new();

    if let Some(failure) = &first_failure {
        add_money = Some(AddMoney {
            amount_paise: total_short,
            by: day_before(&failure.date, &month.today),
        });

        let small = smallest_fix(month.balance_paise, 0, &month.payments)?;
        let safer = smallest_fix(month.balance_paise, month.cushion_paise, &month.payments)?;

        if let Some(fix) = &small {
            fixes.push(Choice {
                kind: FixType::JustEnough,
                skip: fix.skip.clone(),
                left_paise: fix.left_paise,
            });
        }

        if safer != small {
            if let Some(fix) = &safer {
                fixes.push(Choice {
                    kind: FixType::Safer,
                    skip: fix.skip.clone(),
                    left_paise: fix.left_paise,
                });
            }
        }
    }

    Ok(Report {
        as_of: month.today.clone(),
        balance_paise: month.balance_paise,
        cushion_paise: month.cushion_paise,
        status,
        data_check: month.data_check,
        payments: lines,
        first_failure,
        total_short_paise: total_short,
        possible_charges_paise: if total_short > 0 { month.possible_charges_paise } else { 0 },
        add_money,
        fixes,
    })
}

/// What happens if Riya skips exactly these payments and nothing else.
/// The AI copies from here, so it never has to work anything out.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct WhatIf {
    /// The names, such as "Gym". Empty means that she skips nothing.
    pub if_she_skips_only: Vec<String>,
    pub enough: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lowest_balance_paise: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub first_to_fail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fails_on: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub short_on_that_day_paise: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub short_in_total_paise: Option<i64>,
}

fn what_if_skip(month: &Month, skip: &[String]) -> WhatIf {
    let name_of = |id: &String| month.payments.iter().find(|p| &p.id == id).map(|p| p.name.clone());
    let rows = forecast(month.balance_paise, &month.payments, skip);
    let lowest = rows.iter().map(|r| r.balance_after_paise).min().unwrap_or(month.balance_paise);
    let fail = rows.iter().find(|r| r.fails);
    WhatIf {
        if_she_skips_only: skip.iter().filter_map(name_of).collect(),
        enough: fail.is_none(),
        lowest_balance_paise: fail.is_none().then_some(lowest),
        first_to_fail: fail.and_then(|r| name_of(&r.id)),
        fails_on: fail.map(|r| r.date.clone()),
        short_on_that_day_paise: fail.map(|r| -r.balance_after_paise),
        short_in_total_paise: fail.map(|_| -lowest),
    }
}

/// Nothing, each payment she may skip alone, every suggested fix, and all of them.
pub fn what_ifs(month: &Month, report: &Report) -> Vec<WhatIf> {
    let choices: Vec<String> =
        month.payments.iter().filter(|p| p.can_skip()).map(|p| p.id.clone()).collect();
    let mut groups: Vec<Vec<String>> = vec![Vec::new()];
    groups.extend(choices.iter().map(|id| vec![id.clone()]));
    groups.extend(report.fixes.iter().map(|f| f.skip.clone()));
    groups.push(choices);
    let mut done: Vec<Vec<String>> = Vec::new();
    for group in groups {
        if !done.contains(&group) {
            done.push(group);
        }
    }
    done.iter().map(|skip| what_if_skip(month, skip)).collect()
}
