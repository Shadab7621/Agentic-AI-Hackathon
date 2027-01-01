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
  apiSetAiSwitch,
  IS_LIVE_API,
} from '@/lib/api';
import { previewForecast } from '@/lib/forecast';
import { INITIAL_FORECAST, INITIAL_MONTH } from '@/lib/mock-data';
import type {
  ActionStatus,
  ApproveResponse,
  AskResponse,
  ForecastResponse,
  MonthResponse,
  PostRowsRequest,
  ProposedAction,
} from '@/lib/types';

interface AppContextValue {
  sessionId: string;
  aiOn: boolean;
  isLiveApi: boolean;
  forecast: ForecastResponse;
  month: MonthResponse;
  actions: ProposedAction[];
  activeFixSkip: string[];
  /** True until the first answer from the server. */
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  toggleAi: () => Promise<void>;
  setActiveFixSkip: (skip: string[]) => void;
  ask: (question: string) => Promise<AskResponse>;
  proposeAction: (skip: string[], title: string, leftPaise: number) => Promise<ProposedAction>;
  approveAction: (action: ProposedAction, hash: string) => Promise<ApproveResponse>;
  rejectAction: (id: string) => Promise<void>;
  confirmPausedAction: (id: string) => Promise<void>;
  submitRows: (payload: PostRowsRequest) => Promise<void>;
  startOver: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const SESSION_KEY = 'closecall_session_id';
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

const textOf = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong. Please try again.');

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [sessionId, setSessionId] = useState('');
  const [aiOn, setAiOn] = useState(true);
  const [forecast, setForecast] = useState<ForecastResponse>(INITIAL_FORECAST);
  const [month, setMonth] = useState<MonthResponse>(INITIAL_MONTH);
  const [actions, setActions] = useState<ProposedAction[]>([]);
  const [activeFixSkip, setActiveFixSkip] = useState<string[]>([]);
  const [loading, setLoading] = useState(IS_LIVE_API);
  const [error, setError] = useState<string | null>(null);
  const session = useRef('');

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
      const answer = await apiAsk(session.current, question, aiOn);
      if (answer.plan) await reload();
      return answer;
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
      setActiveFixSkip([]);
    },
    [mark],
  );

  const confirmPausedAction = useCallback(
    async (id: string) => {
      await apiConfirmAction(session.current, id);
      mark(id, 'confirmed');
      setActiveFixSkip([]);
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
    [actions, mark, reload],
  );

  const submitRows = useCallback(
    async (payload: PostRowsRequest) => {
      setForecast(await apiPostRows(session.current, payload));
      setActions([]);
      setActiveFixSkip([]);
      await reload();
    },
    [reload],
  );

  const startOver = useCallback(async () => {
    session.current = newSession();
    setSessionId(session.current);
    setForecast(INITIAL_FORECAST);
    setMonth(INITIAL_MONTH);
    setActions([]);
    setActiveFixSkip([]);
    setAiOn(true);
    await reload();
  }, [reload]);

  const value = useMemo(
    () => ({
      sessionId, aiOn, isLiveApi: IS_LIVE_API, forecast, month, actions, activeFixSkip, loading, error,
      reload, toggleAi, setActiveFixSkip, ask, proposeAction, approveAction, rejectAction,
      confirmPausedAction, submitRows, startOver,
    }),
    [
      sessionId, aiOn, forecast, month, actions, activeFixSkip, loading, error,
      reload, toggleAi, ask, proposeAction, approveAction, rejectAction,
      confirmPausedAction, submitRows, startOver,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
