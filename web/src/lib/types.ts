export type ForecastStatus = 'at_risk' | 'safe' | 'not_checked';
export type DataCheckResult = 'ok' | 'gap' | 'not_checked';
export type PaymentLevel = 'optional' | 'protected';

export interface DataCheck {
  result: DataCheckResult;
  gap_paise: number;
}

export interface ScheduledPayment {
  id: string;
  name: string;
  date: string;
  amount_paise: number;
  level: PaymentLevel;
  balance_after_paise: number;
  fails: boolean;
}

export interface FirstFailure {
  payment_id: string;
  date: string;
  short_paise: number;
}

export interface AddMoneyOption {
  amount_paise: number;
  by: string;
}

export interface FixOption {
  type: 'just_enough' | 'safer' | string;
  skip: string[];
  left_paise: number;
}

export interface ForecastResponse {
  as_of: string;
  balance_paise: number;
  cushion_paise: number;
  status: ForecastStatus;
  data_check: DataCheck;
  payments: ScheduledPayment[];
  first_failure: FirstFailure | null;
  total_short_paise: number;
  possible_charges_paise: number;
  add_money: AddMoneyOption | null;
  fixes: FixOption[];
}

export interface StatementRow {
  date: string;
  description: string;
  amount_paise: number;
  direction: 'debit' | 'credit';
}

export interface PostRowsRequest {
  opening_paise: number;
  closing_paise: number;
  rows: StatementRow[];
}

export interface BudgetCategory {
  name: string;
  limit_paise: number;
  spent_paise: number;
  locked_paise: number;
}

export interface SubscriptionItem {
  name: string;
  amount_paise: number;
}

export interface UnusualExpense {
  date: string;
  name: string;
  amount_paise: number;
  reason: string;
}

export interface GoalItem {
  name: string;
  target_paise: number;
  saved_paise: number;
  reach_by: string;
}

export interface MonthResponse {
  income_paise: number;
  spent_paise: number;
  categories: BudgetCategory[];
  subscriptions: SubscriptionItem[];
  unusual: UnusualExpense[];
  goals: GoalItem[];
  summary: string;
}

export interface AskResponse {
  answer: string;
}

export type ActionStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'confirmed'
  | 'refused'
  | 'expired';

export interface ProposedAction {
  id: string;
  title: string;
  skip: string[];
  left_paise: number;
  status: ActionStatus;
  hash: string;
  expires_at: string;
  created_at?: string;
  rules_checked?: string[];
  before_short_paise?: number;
  n8n_job?: {
    action_id: string;
    type: 'calendar_reminder' | 'gmail_draft';
    title: string;
    date: string;
  };
}

export interface ApproveResponse {
  status: 'approved' | 'refused';
  rule?: string;
  message?: string;
}

export interface AttackResponse {
  allowed: boolean;
  rule: string;
  message: string;
}

export interface GuardCheckStep {
  name: string;
  subtitle: string;
  status: 'pass' | 'fail' | 'not_reached';
  detail: string;
}

export interface AttackPreset {
  id: string;
  label: string;
  group: string;
  channel: string;
  payload: string;
  ai_behavior: string;
  rule: string;
  steps: GuardCheckStep[];
  ai_fooled_note: string;
}

export interface AiSwitchResponse {
  on: boolean;
}
