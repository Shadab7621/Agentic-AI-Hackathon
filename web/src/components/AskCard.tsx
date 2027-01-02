'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { formatInr } from '@/lib/format';
import { readStatementFile, toPaise, type ParsedCsvSummary } from '@/lib/parsers';
import { AiSwitch } from './AiSwitch';
import { useApp } from './AppProvider';
import { Icon } from './Icon';

interface Attachment {
  name: string;
  parsed?: ParsedCsvSummary;
  problem?: string;
  /** The week is now made from this file. */
  used?: boolean;
}

/** The file that the visitor attached. Plain code reads it, the AI never does, and nothing is sent before the button. */
function Attached({ file, onChange }: { file: Attachment | null; onChange: (file: Attachment | null) => void }) {
  const { submitRows, isOwnFile, isLiveApi } = useApp();
  const [balance, setBalance] = useState('');
  const [busy, setBusy] = useState(false);
  if (!file || (file.used && isLiveApi && !isOwnFile)) return null;

  const { parsed, problem, used } = file;
  const asks = parsed?.payload.closing_paise === null;
  const closing = asks ? (balance.trim() === '' ? null : toPaise(balance)) : (parsed?.payload.closing_paise ?? null);
  const odd = parsed?.suspicious_rows.length ?? 0;

  async function use() {
    if (!parsed) return;
    setBusy(true);
    try {
      await submitRows({ ...parsed.payload, closing_paise: closing });
      onChange({ ...file!, problem: undefined, used: true });
    } catch (err) {
      onChange({ ...file!, problem: err instanceof Error ? err.message : 'Something went wrong. Please try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="attached">
      <p role="status">
        {/* The name of a file is not trusted either. React writes it as plain text. */}
        <b>{file.name}</b>
        {problem && <small className="problem">{problem}</small>}
        {!problem && used && <small>Your week now comes from this file.</small>}
        {!problem && !used && parsed && (
          <small>
            {parsed.payload.rows.length} payments read{closing !== null && `, balance ${formatInr(closing)}`}. Nothing is sent yet.
            {odd > 0 && ` ${odd === 1 ? 'One line talks' : `${odd} lines talk`} to an AI. To us that is only a name on a payment.`}
          </small>
        )}
      </p>
      {asks && !used && (
        <input type="number" inputMode="decimal" aria-label="Your balance now, in rupees" placeholder="Your balance now (₹)" value={balance} onChange={(e) => setBalance(e.target.value)} />
      )}
      <div className="stack">
        {parsed && !used && (
          <button type="button" className="btn blue" disabled={busy || closing === null} onClick={() => void use()}>
            {busy ? 'Working it out' : 'Use this file'}
          </button>
        )}
        {used && (
          <Link className="btn blue" href="/week">
            See my week
          </Link>
        )}
        <button type="button" className="btn soft" disabled={busy} onClick={() => onChange(null)}>
          {used ? 'Close' : 'Remove'}
        </button>
      </div>
    </div>
  );
}

export function AskCard({ tall = false }: { tall?: boolean }) {
  const { forecast, chat, asking, ask, aiOn, isLiveApi } = useApp();
  const [question, setQuestion] = useState('');
  const [file, setFile] = useState<Attachment | null>(null);
  const thread = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = thread.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [chat.length, asking]);

  const failing = forecast.payments.find((p) => p.id === forecast.first_failure?.payment_id);
  const samples = [
    failing && `Why will ${failing.name} bounce?`,
    forecast.payments.some((p) => p.id === 'netflix') && failing && 'Is pausing Netflix enough?',
    forecast.payments.some((p) => p.id === 'rent') && 'Can I skip rent?',
    'What was unusual last month?',
  ].filter((q): q is string => Boolean(q) && !chat.some((line) => line.text === q));

  async function attach(picked: File) {
    try {
      setFile({ name: picked.name, parsed: await readStatementFile(picked) });
    } catch (err) {
      setFile({ name: picked.name, problem: err instanceof Error ? err.message : 'We could not read this file.' });
    }
  }

  function send(text: string) {
    const q = text.trim();
    if (!q || asking) return;
    setQuestion('');
    void ask(q);
  }

  return (
    <section className={tall ? 'card ask tall-ask' : 'card ask'} aria-labelledby="ask-title">
      <div className="hd">
        <h2 id="ask-title">Ask about this week</h2>
        <AiSwitch />
      </div>
      {!isLiveApi && aiOn && <p className="hint">Demo mode: these answers were written in advance, not by an AI.</p>}
      <div ref={thread} className="thread" role="log" tabIndex={0} aria-label="Questions and answers" data-lenis-prevent>
        {chat.length === 0 && (
          <p className="empty">Write in English, Hindi or Hinglish. The AI explains your week. It can’t approve anything. To ask about your own money, attach the CSV file from your bank.</p>
        )}
        {chat.map((line, i) => (
          <div key={i} className={line.from === 'you' ? 'say q' : 'say a'}>
            <p>{line.text}</p>
            {line.hasPlan && (
              <Link className="btn blue" href="/approvals">
                Look at the plan
              </Link>
            )}
          </div>
        ))}
        {asking && (
          <div className="say a wait" aria-label="Waiting for the answer">
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
      <div className="chips">
        {samples.map((q) => (
          <button key={q} type="button" disabled={asking} onClick={() => send(q)}>
            {q}
          </button>
        ))}
      </div>
      <Attached file={file} onChange={setFile} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(question);
        }}
      >
        <label className="btn soft attach" title="Attach a CSV file">
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              // Lets the same file be chosen again after it was changed.
              e.target.value = '';
              if (picked) void attach(picked);
            }}
          />
          <Icon name="clip" />
          <span className="sr">Attach the CSV file from your bank</span>
        </label>
        <input
          id="question"
          name="question"
          aria-label="Your question"
          placeholder="Type a question"
          autoComplete="off"
          enterKeyHint="send"
          maxLength={500}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button className="btn blue" disabled={asking}>
          Ask
        </button>
      </form>
    </section>
  );
}
