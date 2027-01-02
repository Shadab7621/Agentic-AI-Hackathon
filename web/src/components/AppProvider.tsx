'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  apiApproveAction,
  apiAsk,
  apiConfirmAction,
  apiCreateAction,
  apiGetActions,
  apiGetAiSwitch,
  apiGetForecast,
  apiGetMonth,
  apiPostRows,
  apiRejectAction,
  apiRemind,
  apiSetAiSwitch,
  IS_LIVE_API,
} from '@/lib/api';
import { previewForecast } from '@/lib/forecast';
import { INITIAL_FORECAST, INITIAL_MONTH } from '@/lib/mock-data';
import { NO_CHOICE, type Choice } from '@/lib/week';
import type {
  ActionStatus,
  ApproveResponse,
  ForecastResponse,
  MonthResponse,
  PostRowsRequest,
  ProposedAction,
} from '@/lib/types';

/** One line in the Ask box. Only "ai" came from an AI. */
export interface ChatLine {
  from: 'you' | 'ai' | 'code';
  text: string;
  /** The AI prepared a plan, and it waits for a yes. */
  hasPlan?: boolean;
}

interface AppContextValue {
  sessionId: string;
  aiOn: boolean;
  isLiveApi: boolean;
  forecast: ForecastResponse;
  month: MonthResponse;
  actions: ProposedAction[];
  /** What the week is being previewed with. */
  choice: Choice;
  /** The visitor said that they will add the money themselves. */
  willAdd: boolean;
  /** False for Riya's sample week. */
  isOwnFile: boolean;
  chat: ChatLine[];
  asking: boolean;
  /** True until the first answer from the server. */
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  toggleAi: () => Promise<void>;
  setChoice: (choice: Choice) => void;
  setWillAdd: (yes: boolean) => void;
  ask: (question: string) => Promise<void>;
  proposeAction: (skip: string[], title: string, leftPaise: number) => Promise<ProposedAction>;
  approveAction: (action: ProposedAction, hash: string) => Promise<ApproveResponse>;
  rejectAction: (id: string) => Promise<void>;
  confirmPausedAction: (id: string) => Promise<void>;
  /** Adds one reminder to the demo calendar. Gives back its day. */
  remind: (action: ProposedAction) => Promise<string>;
  submitRows: (payload: PostRowsRequest) => Promise<void>;
  startOver: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const SESSION_KEY = 'closecall_session_id';
const OWN_FILE_KEY = 'closecall_own_file';
/** "cc_" and a whole random id. Anybody who can guess it could open this visitor's data. */
const GOOD_SESSION = /^cc_[0-9a-f-]{36}$/;

function newSession(): string {
  const id = `cc_${crypto.randomUUID()}`;
  try {
    localStorage.setItem(SESSION_KEY, id);
  } catch {
    // A private window may not allow saving. The id then lasts until the page is closed.
  }
  return id;
}

function savedSession(): string {
  try {
    const saved = localStorage.getItem(SESSION_KEY) ?? '';
    if (GOOD_SESSION.test(saved)) return saved;
  } catch {
    // The same private window.
  }
  return newSession();
}

/** Remembers, for the words on the page only, that this visitor uploaded something. */
function markOwnFile(yes: boolean) {
  try {
    if (yes) localStorage.setItem(OWN_FILE_KEY, '1');
    else localStorage.removeItem(OWN_FILE_KEY);
  } catch {
    // The same private window.
  }
}

function hasOwnFile(): boolean {
  try {
    return localStorage.getItem(OWN_FILE_KEY) === '1';
  } catch {
    return false;
  }
}

const textOf = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Please try again.');

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [sessionId, setSessionId] = useState('');
  const [aiOn, setAiOn] = useState(true);
  const [forecast, setForecast] = useState<ForecastResponse>(INITIAL_FORECAST);
  const [month, setMonth] = useState<MonthResponse>(INITIAL_MONTH);
  const [actions, setActions] = useState<ProposedAction[]>([]);
  const [choice, pickChoice] = useState<Choice>(NO_CHOICE);
  const [willAdd, setWillAdd] = useState(false);
  const [isOwnFile, setIsOwnFile] = useState(false);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [asking, setAsking] = useState(false);
  const [loading, setLoading] = useState(IS_LIVE_API);
  const [error, setError] = useState<string | null>(null);
  const session = useRef('');

  const setChoice = useCallback((next: Choice) => {
    pickChoice(next);
    setWillAdd(false);
  }, []);

  /** Gets everything again. In demo mode there is nothing to get. */
  const refresh = useCallback(async () => {
    if (!IS_LIVE_API) return;
    const id = session.current;
    const [f, m, a, s] = await Promise.all([
      apiGetForecast(id),
      apiGetMonth(id),
      apiGetActions(id),
      apiGetAiSwitch(id),
    ]);
    if (id !== session.current) return;
    setForecast(f);
    setMonth(m);
    setActions(a);
    setAiOn(s.on);
    setLoading(false);
    setError(null);
  }, []);

  const reload = useCallback(async () => {
    try {
      await refresh();
    } catch (err) {
      setError(textOf(err));
    }
  }, [refresh]);

  useEffect(() => {
    session.current = savedSession();
    setSessionId(session.current);
    // Demo mode keeps nothing after a reload, so there it is always the sample week.
    if (IS_LIVE_API) setIsOwnFile(hasOwnFile());
    void reload();
  }, [reload]);

  const toggleAi = useCallback(async () => {
    try {
      setAiOn((await apiSetAiSwitch(session.current, !aiOn)).on);
      setError(null);
    } catch (err) {
      setError(textOf(err));
    }
  }, [aiOn]);

  const ask = useCallback(
    async (question: string) => {
      const id = session.current;
      const add = (line: ChatLine) => id === session.current && setChat((all) => [...all, line]);
      add({ from: 'you', text: question });
      setAsking(true);
      try {
        const answer = await apiAsk(id, question, aiOn);
        add({ from: IS_LIVE_API && aiOn ? 'ai' : 'code', text: answer.answer, hasPlan: answer.plan !== null });
        if (answer.plan) await reload();
      } catch (err) {
        add({ from: 'code', text: `${textOf(err)} The forecast and the fixes still work.` });
      } finally {
        setAsking(false);
      }
    },
    [aiOn, reload],
  );

  const proposeAction = useCallback(async (skip: string[], title: string, leftPaise: number) => {
    const created = await apiCreateAction(session.current, skip, title, leftPaise);
    setActions((all) => [created, ...all]);
    return created;
  }, []);

  const mark = useCallback((id: string, status: ActionStatus) => {
    setActions((all) => all.map((a) => (a.id === id ? { ...a, status } : a)));
  }, []);

  const approveAction = useCallback(
    async (action: ProposedAction, hash: string) => {
      const answer = await apiApproveAction(session.current, action, hash);
      if (answer.status === 'approved') mark(action.id, 'approved');
      return answer;
    },
    [mark],
  );

  const rejectAction = useCallback(
    async (id: string) => {
      await apiRejectAction(session.current, id);
      mark(id, 'rejected');
      setChoice(NO_CHOICE);
    },
    [mark, setChoice],
  );

  const remind = useCallback(
    async (action: ProposedAction) => {
      const date = await apiRemind(session.current, action);
      mark(action.id, 'collected');
      return date;
    },
    [mark],
  );

  const confirmPausedAction = useCallback(
    async (id: string) => {
      await apiConfirmAction(session.current, id);
      mark(id, 'confirmed');
      setChoice(NO_CHOICE);
      if (IS_LIVE_API) return reload();
      const skip = actions.find((a) => a.id === id)?.skip ?? [];
      setForecast((f) => {
        const next = previewForecast(f, skip);
        const safe = next.total_short_paise === 0;
        return {
          ...next,
          payments: next.payments.filter((p) => !skip.includes(p.id)),
          fixes: safe ? [] : f.fixes,
          add_money: safe ? null : f.add_money,
        };
      });
    },
    [actions, mark, reload, setChoice],
  );

  const submitRows = useCallback(
    async (payload: PostRowsRequest) => {
      setForecast(await apiPostRows(session.current, payload));
      setActions([]);
      setChat([]);
      setChoice(NO_CHOICE);
      setIsOwnFile(true);
      markOwnFile(true);
      await reload();
    },
    [reload, setChoice],
  );

  const startOver = useCallback(async () => {
    session.current = newSession();
    setSessionId(session.current);
    setForecast(INITIAL_FORECAST);
    setMonth(INITIAL_MONTH);
    setActions([]);
    setChat([]);
    setChoice(NO_CHOICE);
    setIsOwnFile(false);
    markOwnFile(false);
    setAiOn(true);
    await reload();
  }, [reload, setChoice]);

  const value = useMemo(
    () => ({
      sessionId, aiOn, isLiveApi: IS_LIVE_API, forecast, month, actions, choice, willAdd, isOwnFile, chat, asking,
      loading, error, reload, toggleAi, setChoice, setWillAdd, ask, proposeAction, approveAction, rejectAction,
      confirmPausedAction, remind, submitRows, startOver,
    }),
    [
      sessionId, aiOn, forecast, month, actions, choice, willAdd, isOwnFile, chat, asking,
      loading, error, reload, toggleAi, setChoice, ask, proposeAction, approveAction, rejectAction,
      confirmPausedAction, remind, submitRows, startOver,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
