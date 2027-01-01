use crate::types::Payment;

/// One line of the forecast: a payment, and the balance after it is taken.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Row {
    pub id: String,
    pub date: String,
    pub balance_after_paise: i64,
    pub fails: bool,
}

/// Works out the balance after each payment, in date order.
/// `skip` holds the ids of payments to leave out.
pub fn forecast(balance_paise: i64, payments: &[Payment], skip: &[String]) -> Vec<Row> {
    let mut kept = Vec::new();
    for payment in payments {
        if !skip.contains(&payment.id) {
            kept.push(payment);
        }
    }

    kept.sort_by(|a, b| a.date.cmp(&b.date));

    let mut balance = balance_paise;
    let mut rows = Vec::new();

    for payment in kept {
        balance -= payment.amount_paise;
        rows.push(Row {
            id: payment.id.clone(),
            date: payment.date.clone(),
            balance_after_paise: balance,
            fails: balance < 0,
        });
    }

    rows
}
