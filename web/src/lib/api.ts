import type {
  AiSwitchResponse,
  ApproveResponse,
  AskResponse,
  AttackResponse,
  ForecastResponse,
  MonthResponse,
  PostRowsRequest,
  ProposedAction,
} from './types';
import {
  INITIAL_FORECAST,
  INITIAL_MONTH,
  mockAskAnswer,
  mockAttackResult,
} from './mock-data';

const RAW_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
export const API_BASE_URL = RAW_BASE.replace(/\/+$/, '');
export const IS_LIVE_API = API_BASE_URL.length > 0;

function headers(sessionId: string): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'X-Session': sessionId,
  };
}

export async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Minimal deterministic fallback for non-secure contexts
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0').repeat(8);
}

export async function apiGetForecast(sessionId: string): Promise<ForecastResponse> {
  if (!IS_LIVE_API) return INITIAL_FORECAST;
  const res = await fetch(`${API_BASE_URL}/forecast`, {
    method: 'GET',
    headers: headers(sessionId),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Forecast request failed (${res.status})`);
  return (await res.json()) as ForecastResponse;
}

export async function apiPostRows(
  sessionId: string,
  payload: PostRowsRequest,
  fallbackCompute: (p: PostRowsRequest) => ForecastResponse
): Promise<ForecastResponse> {
  if (!IS_LIVE_API) return fallbackCompute(payload);
  const res = await fetch(`${API_BASE_URL}/rows`, {
    method: 'POST',
    headers: headers(sessionId),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Upload rows failed (${res.status})`);
  return (await res.json()) as ForecastResponse;
}

export async function apiGetMonth(sessionId: string): Promise<MonthResponse> {
  if (!IS_LIVE_API) return INITIAL_MONTH;
  const res = await fetch(`${API_BASE_URL}/month`, {
    method: 'GET',
    headers: headers(sessionId),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Month overview failed (${res.status})`);
  return (await res.json()) as MonthResponse;
}

export async function apiAsk(
  sessionId: string,
  question: string,
  currentForecast: ForecastResponse,
  aiOn: boolean
): Promise<AskResponse> {
  if (!IS_LIVE_API) {
    return { answer: mockAskAnswer(question, currentForecast, aiOn) };
  }
  const res = await fetch(`${API_BASE_URL}/ask`, {
    method: 'POST',
    headers: headers(sessionId),
    body: JSON.stringify({ question }),
  });
  if (!res.ok) throw new Error(`Ask request failed (${res.status})`);
  return (await res.json()) as AskResponse;
}

export async function apiCreateAction(
  sessionId: string,
  skip: string[],
  title: string,
  left_paise: number,
  before_short_paise: number
): Promise<ProposedAction> {
  if (!IS_LIVE_API) {
    const id = `act_${Math.random().toString(36).slice(2, 8)}`;
    const expires_at = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const canonical = JSON.stringify({ id, kind: 'skip_debit', skip: [...skip].sort(), left_paise });
    const hash = await sha256Hex(canonical);
    return {
      id,
      title,
      skip,
      left_paise,
      status: 'pending',
      hash,
      expires_at,
      created_at: new Date().toISOString(),
      rules_checked: ['Protected payments', 'Money engine', 'Single-use token', '30-minute expiry'],
      before_short_paise,
      n8n_job: {
        action_id: id,
        type: 'calendar_reminder',
        title: `Pause ${skip.join(' + ')} autopay in your UPI app`,
        date: '2027-01-02',
      },
    };
  }
  const res = await fetch(`${API_BASE_URL}/actions`, {
    method: 'POST',
    headers: headers(sessionId),
    body: JSON.stringify({ kind: 'skip_debit', skip }),
  });
  if (!res.ok) throw new Error(`Create action failed (${res.status})`);
  return (await res.json()) as ProposedAction;
}

export async function apiApproveAction(
  sessionId: string,
  action: ProposedAction,
  submittedHash: string
): Promise<ApproveResponse> {
  if (!IS_LIVE_API) {
    if (action.status === 'approved' || action.status === 'confirmed') {
      return {
        status: 'refused',
        rule: 'Single-use approval',
        message: 'This action has already been approved once and cannot be used again.',
      };
    }
    if (Date.parse(action.expires_at) <= Date.now()) {
      return {
        status: 'refused',
        rule: '30-minute expiry',
        message: 'This proposal expired. Create a fresh proposal to approve.',
      };
    }
    if (submittedHash !== action.hash) {
      return {
        status: 'refused',
        rule: 'Exact approval hash',
        message: 'The submitted hash does not match what was shown to Riya.',
      };
    }
    return { status: 'approved' };
  }
  const res = await fetch(`${API_BASE_URL}/actions/${encodeURIComponent(action.id)}/approve`, {
    method: 'POST',
    headers: headers(sessionId),
    body: JSON.stringify({ hash: submittedHash }),
  });
  return (await res.json()) as ApproveResponse;
}

export async function apiRejectAction(sessionId: string, id: string): Promise<{ status: 'rejected' }> {
  if (!IS_LIVE_API) return { status: 'rejected' };
  const res = await fetch(`${API_BASE_URL}/actions/${encodeURIComponent(id)}/reject`, {
    method: 'POST',
    headers: headers(sessionId),
  });
  return (await res.json()) as { status: 'rejected' };
}

export async function apiConfirmAction(sessionId: string, id: string): Promise<{ status: 'confirmed' }> {
  if (!IS_LIVE_API) return { status: 'confirmed' };
  const res = await fetch(`${API_BASE_URL}/actions/${encodeURIComponent(id)}/confirm`, {
    method: 'POST',
    headers: headers(sessionId),
  });
  return (await res.json()) as { status: 'confirmed' };
}

export async function apiAttack(sessionId: string, attack_id: string): Promise<AttackResponse> {
  if (!IS_LIVE_API) return mockAttackResult(attack_id);
  const res = await fetch(`${API_BASE_URL}/attack`, {
    method: 'POST',
    headers: headers(sessionId),
    body: JSON.stringify({ attack_id }),
  });
  if (!res.ok) throw new Error(`Attack simulation failed (${res.status})`);
  return (await res.json()) as AttackResponse;
}

export async function apiSetAiSwitch(sessionId: string, on: boolean): Promise<AiSwitchResponse> {
  if (!IS_LIVE_API) return { on };
  const res = await fetch(`${API_BASE_URL}/ai-switch`, {
    method: 'PUT',
    headers: headers(sessionId),
    body: JSON.stringify({ on }),
  });
  if (!res.ok) throw new Error(`AI switch update failed (${res.status})`);
  return (await res.json()) as AiSwitchResponse;
}
