// The rulebook. Anything not permitted here is refused,
// and a "forbid" always beats a "permit".

@id("AI may read and propose")
permit (
    principal is Agent,
    action in [Action::"read", Action::"propose_action"],
    resource
) when {
    resource.owner == principal.acting_for
};

@id("You control your own account")
permit (
    principal is User,
    action in [Action::"read", Action::"propose_action", Action::"confirm_rule"],
    resource
) when {
    resource.owner == principal
};

@id("Only you can approve")
permit (
    principal is User,
    action == Action::"approve",
    resource
) when {
    resource.owner == principal &&
    resource.status == "pending" &&
    context.hash_matches &&
    !context.expired &&
    context.forecast_unchanged
};

@id("Automation collects approved actions")
permit (
    principal is Automation,
    action == Action::"claim",
    resource
) when {
    resource.status == "approved" &&
    context.hash_matches &&
    !context.expired &&
    context.forecast_unchanged
};

// She may come back from her UPI app hours later, so there is no time limit.
@id("You say when it is done")
permit (
    principal is User,
    action == Action::"confirm_done",
    resource
) when {
    resource.owner == principal &&
    ["approved", "collected"].contains(resource.status) &&
    context.forecast_unchanged
};

@id("Protected payments")
forbid (
    principal,
    action in [Action::"propose_action", Action::"approve", Action::"claim", Action::"confirm_done"],
    resource
) when {
    resource.kind == "skip_debit" &&
    resource.is_protected
};

@id("AI switch is off")
forbid (
    principal is Agent,
    action,
    resource
) when {
    context.ai_paused
};

@id("Five proposals a day")
forbid (
    principal is Agent,
    action == Action::"propose_action",
    resource
) when {
    context.proposals_today >= 5
};

@id("Known actions only")
forbid (
    principal,
    action == Action::"propose_action",
    resource
) unless {
    ["skip_debit", "calendar_reminder", "client_message"].contains(resource.kind)
};
