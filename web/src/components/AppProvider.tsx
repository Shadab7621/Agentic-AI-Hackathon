'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiApproveAction,
  apiConfirmAction,
  apiCreateAction,
  apiGetForecast,
  apiGetMonth,
  apiPostRows,
  apiRejectAction,
  apiSetAiSwitch,
  IS_LIVE_API,
} from '@/lib/api';
import { computeForecast, INITIAL_FORECAST, INITIAL_MONTH } from '@/lib/mock-data';
import type {
  ApproveResponse,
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
  loading: boolean;
  error: string | null;
  toggleAi: () => Promise<void>;
  setActiveFixSkip: (skip: string[]) => void;
  proposeAction: (skip: string[], title: string, leftPaise: number) => Promise<ProposedAction>;
  approveAction: (action: ProposedAction, hash: string) => Promise<ApproveResponse>;
  rejectAction: (id: string) => Promise<void>;
  confirmPausedAction: (id: string) => Promise<void>;
  submitRows: (payload: PostRowsRequest) => Promise<ForecastResponse>;
  resetDemo: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const SESSION_KEY = 'short_month_session_id';

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sm_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `sm_${Math.random().toString(36).slice(2, 14)}`;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [sessionId, setSessionId] = useState<string>('sm_demo');
  const [aiOn, setAiOn] = useState<boolean>(true);
  const [forecast, setForecast] = useState<ForecastResponse>(INITIAL_FORECAST);
  const [month, setMonth] = useState<MonthResponse>(INITIAL_MONTH);
  const [actions, setActions] = useState<ProposedAction[]>([]);
  const [activeFixSkip, setActiveFixSkip] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let sid = '';
    try {
      sid = localStorage.getItem(SESSION_KEY) ?? '';
      if (!sid) {
        sid = generateSessionId();
        localStorage.setItem(SESSION_KEY, sid);
      }
    } catch {
      sid = generateSessionId();
    }
    setSessionId(sid);

    if (IS_LIVE_API) {
      setLoading(true);
      Promise.all([apiGetForecast(sid), apiGetMonth(sid)])
        .then(([f, m]) => {
          setForecast(f);
          setMonth(m);
          setError(null);
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'Could not load live data');
        })
        .finally(() => setLoading(false));
    }
  }, []);

  const toggleAi = useCallback(async () => {
    const next = !aiOn;
    setAiOn(next);
    try {
      const res = await apiSetAiSwitch(sessionId, next);
      setAiOn(res.on);
    } catch (err) {
      setAiOn(!next);
      setError(err instanceof Error ? err.message : 'Could not update AI switch');
    }
  }, [aiOn, sessionId]);

  const proposeAction = useCallback(
    async (skip: string[], title: string, leftPaise: number) => {
      const created = await apiCreateAction(
        sessionId,
        skip,
        title,
        leftPaise,
        forecast.total_short_paise
      );
      setActions((prev) => [created, ...prev]);
      return created;
    },
    [sessionId, forecast.total_short_paise]
  );

  const approveAction = useCallback(
    async (action: ProposedAction, hash: string): Promise<ApproveResponse> => {
      const res = await apiApproveAction(sessionId, action, hash);
      if (res.status === 'approved') {
        setActions((prev) =>
          prev.map((a) => (a.id === action.id ? { ...a, status: 'approved' } : a))
        );
        setActiveFixSkip(action.skip);
      }
      return res;
    },
    [sessionId]
  );

  const rejectAction = useCallback(
    async (id: string) => {
      await apiRejectAction(sessionId, id);
      setActions((prev) => prev.map((a) => (a.id === id ? { ...a, status: 'rejected' } : a)));
      setActiveFixSkip([]);
    },
    [sessionId]
  );

  const confirmPausedAction = useCallback(
    async (id: string) => {
      await apiConfirmAction(sessionId, id);
      setActions((prev) => prev.map((a) => (a.id === id ? { ...a, status: 'confirmed' } : a)));
    },
    [sessionId]
  );

  const submitRows = useCallback(
    async (payload: PostRowsRequest) => {
      const result = await apiPostRows(sessionId, payload, (p) => {
        const credits = p.rows
          .filter((r) => r.direction === 'credit')
          .reduce((acc, r) => acc + r.amount_paise, 0);
        const debits = p.rows
          .filter((r) => r.direction === 'debit')
          .reduce((acc, r) => acc + r.amount_paise, 0);
        const computedClosing = p.opening_paise + credits - debits;
        const gap = p.closing_paise - computedClosing;
        return computeForecast(p.closing_paise, [], gap);
      });
      setForecast(result);
      setActiveFixSkip([]);
      return result;
    },
    [sessionId]
  );

  const resetDemo = useCallback(() => {
    setForecast(INITIAL_FORECAST);
    setMonth(INITIAL_MONTH);
    setActions([]);
    setActiveFixSkip([]);
    setAiOn(true);
    setError(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        sessionId,
        aiOn,
        isLiveApi: IS_LIVE_API,
        forecast,
        month,
        actions,
        activeFixSkip,
        loading,
        error,
        toggleAi,
        setActiveFixSkip,
        proposeAction,
        approveAction,
        rejectAction,
        confirmPausedAction,
        submitRows,
        resetDemo,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
