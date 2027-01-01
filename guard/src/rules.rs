use cedar_policy::{
    Authorizer, Context, Decision, Entities, EntityUid, PolicySet, Request, Schema, ValidationMode,
    Validator,
};
use serde_json::json;

const RULES: &str = include_str!("../rules/rules.cedar");
const SCHEMA: &str = include_str!("../rules/schema.cedarschema");

/// Who is asking. This is set by the door the request came through,
/// never by anything written in the request.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Door {
    User,
    Agent,
    Automation,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Read,
    ProposeAction,
    ConfirmRule,
    Approve,
    Claim,
    ConfirmDone,
}

impl Action {
    fn name(self) -> &'static str {
        match self {
            Action::Read => "read",
            Action::ProposeAction => "propose_action",
            Action::ConfirmRule => "confirm_rule",
            Action::Approve => "approve",
            Action::Claim => "claim",
            Action::ConfirmDone => "confirm_done",
        }
    }
}

/// Everything the rules need to know about one request.
#[derive(Debug, Clone)]
pub struct Ask {
    pub door: Door,
    /// The person signed in, or the person the AI is working for.
    pub person: String,
    pub action: Action,
    pub owner: String,
    pub kind: String,
    pub status: String,
    pub is_protected: bool,
    pub ai_paused: bool,
    pub proposals_today: i64,
    pub hash_matches: bool,
    pub expired: bool,
    pub forecast_unchanged: bool,
}

/// The answer, and the name of the rule that refused it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Answer {
    pub allowed: bool,
    pub rule: String,
}

pub struct Rulebook {
    rules: PolicySet,
    schema: Schema,
}

impl Rulebook {
    /// Loads the rules and refuses to start if any of them does not make sense.
    pub fn load() -> Result<Self, String> {
        let rules: PolicySet = RULES.parse().map_err(|e| format!("rules.cedar: {e}"))?;
        let (schema, _) =
            Schema::from_cedarschema_str(SCHEMA).map_err(|e| format!("schema: {e}"))?;
        let report = Validator::new(schema.clone()).validate(&rules, ValidationMode::Strict);
        if !report.validation_passed() {
            let problems: Vec<String> = report.validation_errors().map(|e| e.to_string()).collect();
            return Err(problems.join("\n"));
        }
        Ok(Self { rules, schema })
    }

    /// Checks one request. If anything goes wrong, the answer is no.
    pub fn check(&self, ask: &Ask) -> Answer {
        self.decide(ask).unwrap_or_else(|_| refuse("Could not check this request"))
    }

    fn decide(&self, ask: &Ask) -> Result<Answer, Box<dyn std::error::Error>> {
        let (kind, id, attrs) = match ask.door {
            Door::User => ("User", ask.person.as_str(), json!({})),
            Door::Agent => (
                "Agent",
                "close_call",
                json!({ "acting_for": { "__entity": { "type": "User", "id": ask.person } } }),
            ),
            Door::Automation => ("Automation", "n8n", json!({})),
        };
        let who = json!({ "type": kind, "id": id });
        let item = json!({ "type": "Item", "id": "this" });
        let action = json!({ "type": "Action", "id": ask.action.name() });

        let entities = Entities::from_json_value(
            json!([
                { "uid": who, "attrs": attrs, "parents": [] },
                { "uid": item, "parents": [], "attrs": {
                    "owner": { "__entity": { "type": "User", "id": ask.owner } },
                    "kind": ask.kind,
                    "status": ask.status,
                    "is_protected": ask.is_protected,
                } },
            ]),
            Some(&self.schema),
        )?;
        let action = EntityUid::from_json(action)?;
        let facts = Context::from_json_value(
            json!({
                "ai_paused": ask.ai_paused,
                "proposals_today": ask.proposals_today,
                "hash_matches": ask.hash_matches,
                "expired": ask.expired,
                "forecast_unchanged": ask.forecast_unchanged,
            }),
            Some((&self.schema, &action)),
        )?;
        let request = Request::new(
            EntityUid::from_json(who)?,
            action,
            EntityUid::from_json(item)?,
            facts,
            Some(&self.schema),
        )?;

        let response = Authorizer::new().is_authorized(&request, &self.rules, &entities);
        // Cedar ignores a rule that hits an error. For us that must mean no.
        if response.diagnostics().errors().next().is_some() {
            return Ok(refuse("Could not check this request"));
        }

        let mut names: Vec<String> = response
            .diagnostics()
            .reason()
            .filter_map(|id| self.rules.annotation(id, "id"))
            .map(|name| name.to_string())
            .collect();
        names.sort();

        Ok(match (response.decision(), names.first()) {
            (Decision::Allow, name) => Answer {
                allowed: true,
                rule: name.cloned().unwrap_or_default(),
            },
            (Decision::Deny, Some(name)) => refuse(name),
            (Decision::Deny, None) => refuse("Not on the allowed list"),
        })
    }
}

fn refuse(rule: &str) -> Answer {
    Answer {
        allowed: false,
        rule: rule.to_string(),
    }
}
