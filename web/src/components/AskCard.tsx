'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AiSwitch } from './AiSwitch';
import { useApp } from './AppProvider';

export function AskCard({ tall = false }: { tall?: boolean }) {
  const { forecast, chat, asking, ask, aiOn, isLiveApi } = useApp();
  const [question, setQuestion] = useState('');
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
          <p className="empty">Write in English, Hindi or Hinglish. The AI explains your week. It can’t approve anything.</p>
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
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(question);
        }}
      >
        <input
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
