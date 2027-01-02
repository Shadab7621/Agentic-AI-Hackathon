import { INITIAL_FORECAST, INITIAL_MONTH, RECORDED_ATTACKS, sampleAnswer } from './mock-data';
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

const RAW_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
export const API_BASE_URL = RAW_BASE.trim().replace(/\/+$/, '');
/** Without an address the website runs in demo mode, on sample data. */
export const IS_LIVE_API = API_BASE_URL.length > 0;

const NO_CONNECTION = 'We could not reach the server. Check your connection and try again.';

/** The guard's answer and its code. Throws a sentence that can be shown on the screen. */
async function call(
  session: string,
  method: string,
  path: string,
  body?: unknown,
  seconds = 20,
): Promise<{ status: number; data: unknown }> {
  let res: Response;
  let text: string;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Session': session },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(seconds * 1000),
    });
    text = await res.text();
  } catch {
    throw new Error(NO_CONNECTION);
  }
  try {
    return { status: res.status, data: JSON.parse(text) };
  } catch {
    throw new Error(NO_CONNECTION);
  }
}

/** For requests where anything but a 200 is a problem. */
async function must<T>(...args: Parameters<typeof call>): Promise<T> {
  const { status, data } = await call(...args);
  if (status === 200) return data as T;
  const message = (data as { message?: unknown } | null)?.message;
  throw new Error(typeof message === 'string' ? message : NO_CONNECTION);
}

export const apiGetForecast = async (session: string): Promise<ForecastResponse> =>
  IS_LIVE_API ? must(session, 'GET', '/forecast') : INITIAL_FORECAST;

export const apiGetMonth = async (session: string): Promise<MonthResponse> =>
  IS_LIVE_API ? must(session, 'GET', '/month') : INITIAL_MONTH;

/** Newest plan first. */
export async function apiGetActions(session: string): Promise<ProposedAction[]> {
  if (!IS_LIVE_API) return [];
  return (await must<ProposedAction[]>(session, 'GET', '/actions')).reverse();
}

export const apiGetAiSwitch = async (session: string): Promise<AiSwitchResponse> =>
  IS_LIVE_API ? must(session, 'GET', '/ai-switch') : { on: true };

export const apiSetAiSwitch = async (session: string, on: boolean): Promise<AiSwitchResponse> =>
  IS_LIVE_API ? must(session, 'PUT', '/ai-switch', { on }) : { on };

export async function apiPostRows(session: string, payload: PostRowsRequest): Promise<ForecastResponse> {
  if (IS_LIVE_API) return must(session, 'POST', '/rows', payload);
  // No server, so there is nothing that can work out a forecast for another file.
  if (payload.opening_paise === 3155300 && payload.closing_paise === INITIAL_FORECAST.balance_paise) {
    return INITIAL_FORECAST;
  }
  throw new Error('Demo mode has no server, so it can only show Riya’s sample file.');
}

export const apiAsk = async (session: string, question: string, aiOn: boolean): Promise<AskResponse> =>
  IS_LIVE_API
    ? must(session, 'POST', '/ask', { question }, 60)
    : { answer: sampleAnswer(question, aiOn), plan: null };

export async function apiCreateAction(
  session: string,
  skip: string[],
  title: string,
  left_paise: number,
): Promise<ProposedAction> {
  if (IS_LIVE_API) return must(session, 'POST', '/actions', { skip });
  const id = crypto.randomUUID();
  const expires_at = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  return { id, title, skip, left_paise, status: 'pending', hash: id.replaceAll('-', '').repeat(2), expires_at };
}

/** A refusal is a normal answer here, with the rule that said no. */
export async function apiApproveAction(
  session: string,
  action: ProposedAction,
  hash: string,
): Promise<ApproveResponse> {
  if (IS_LIVE_API) {
    const { status, data } = await call(session, 'POST', `/actions/${encodeURIComponent(action.id)}/approve`, { hash });
    if (status === 200 || status === 403) return data as ApproveResponse;
    throw new Error((data as { message?: string } | null)?.message ?? NO_CONNECTION);
  }
  const no = (message: string): ApproveResponse => ({ status: 'refused', rule: 'Not on the allowed list', message });
  if (Date.parse(action.expires_at) <= Date.now()) return no('This plan is more than 30 minutes old. Ask for a new one.');
  if (hash !== action.hash) return no('This is not the plan you were shown.');
  if (action.status !== 'pending') return no('This plan was already used.');
  return { status: 'approved' };
}

export async function apiRejectAction(session: string, id: string): Promise<void> {
  if (IS_LIVE_API) await must(session, 'POST', `/actions/${encodeURIComponent(id)}/reject`);
}

/** Adds one reminder to the demo calendar. Gives back its day. */
export async function apiRemind(session: string, action: ProposedAction): Promise<string> {
  const path = `/actions/${encodeURIComponent(action.id)}/remind`;
  return (await must<{ date: string }>(session, 'POST', path, { hash: action.hash }, 30)).date;
}

export async function apiConfirmAction(session: string, id: string): Promise<void> {
  if (IS_LIVE_API) await must(session, 'POST', `/actions/${encodeURIComponent(id)}/confirm`);
}

export async function apiAttack(session: string, attack_id: string): Promise<AttackResponse> {
  if (IS_LIVE_API) return must(session, 'POST', '/attack', { attack_id });
  const recorded = RECORDED_ATTACKS[attack_id];
  if (!recorded) throw new Error('We do not know this attack.');
  return recorded;
}
