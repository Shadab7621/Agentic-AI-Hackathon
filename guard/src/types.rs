use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Level {
    Protected,
    Important,
    Optional,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Payment {
    pub id: String,
    pub name: String,
    pub date: String,
    pub amount_paise: i64,
    pub level: Level,
}

impl Payment {
    pub fn can_skip(&self) -> bool {
        self.level != Level::Protected
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn payment(level: Level) -> Payment {
        Payment {
            id: "gym".to_string(),
            name: "Gym".to_string(),
            date: "2027-01-04".to_string(),
            amount_paise: 149_900,
            level,
        }
    }

    #[test]
    fn protected_payment_cannot_be_skipped() {
        assert!(!payment(Level::Protected).can_skip());
    }

    #[test]
    fn optional_and_important_can_be_skipped() {
        assert!(payment(Level::Optional).can_skip());
        assert!(payment(Level::Important).can_skip());
    }
}
