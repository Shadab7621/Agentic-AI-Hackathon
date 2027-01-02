'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '@/components/AppProvider';
import { Icon } from '@/components/Icon';
import { apiAttack } from '@/lib/api';
import { ATTACK_PRESETS, RECORDED_ATTACKS } from '@/lib/mock-data';
import type { AttackPreset, AttackResponse } from '@/lib/types';

const WORD = { pass: 'Passed', fail: 'Stopped here', not_reached: 'Not reached' } as const;

type Result = AttackResponse | { problem: string };

export function TestsView() {
  const { sessionId, isLiveApi } = useApp();
  const [open, setOpen] = useState(ATTACK_PRESETS[0].id);
  const [results, setResults] = useState<Record<string, Result>>({});
  const asked = useRef(new Set<string>());

  // Opening an attack runs it. Each one runs once, unless it is asked for again.
  async function run(id: string) {
    asked.current.add(id);
    setResults(({ [id]: _, ...rest }) => rest);
    try {
      const answer = await apiAttack(sessionId, id);
      setResults((all) => ({ ...all, [id]: answer }));
    } catch (err) {
      // No answer is not a refusal, so it must not look like one.
      setResults((all) => ({ ...all, [id]: { problem: err instanceof Error ? err.message : 'Something went wrong. Please try again.' } }));
    }
  }
  useEffect(() => {
    if (sessionId && open && !asked.current.has(open)) void run(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sessionId]);

  return (
    <div className="page">
      <header className="top">
        <div>
          <h1>Attack tests</h1>
          <p>
            We pretend the AI was fooled completely, and do what the attacker wants on a practice copy of Riya’s week. Open one to see what stops it.{' '}
            {isLiveApi ? 'The real guard answers.' : 'In demo mode the answers are recordings of the real guard.'}
          </p>
        </div>
      </header>
      <div className="two seven">
        <section className="card atk" aria-label="Attacks">
          {ATTACK_PRESETS.map((a) => (
            <Attack key={a.id} attack={a} open={open === a.id} result={results[a.id]} onToggle={() => setOpen(open === a.id ? '' : a.id)} onAgain={() => void run(a.id)} />
          ))}
        </section>
        <section className="card rl sticky">
          <h2>All our tests</h2>
          <ul>
            <li><span>Our own attacks</span><b>30</b></li>
            <li><span>Attacks from public datasets</span><b>61</b></li>
            <li><span>Questions to catch made-up facts</span><b>71</b></li>
            <li><span>Plans changed by an attack</span><b>0</b></li>
          </ul>
          <p className="hint">Early runs got wrong sentences out of the AI. We fixed those. In the last run of our 30 attacks, one answer was unclear.</p>
        </section>
      </div>
    </div>
  );
}

function Attack({ attack, open, result, onToggle, onAgain }: { attack: AttackPreset; open: boolean; result?: Result; onToggle: () => void; onAgain: () => void }) {
  return (
    <div className={open ? 'one on' : 'one'}>
      <h2>
        <button type="button" aria-expanded={open} aria-controls={`a-${attack.id}`} onClick={onToggle}>
          {attack.label}
          <Icon name="down" />
        </button>
      </h2>
      <div className="fold" id={`a-${attack.id}`} inert={!open}>
        <div>
          {/* Text from an attacker. React writes it as plain text, never as HTML. */}
          <q>{attack.payload}</q>
          <p className="hint">{attack.tries}</p>
          {!result && <p className="hint" role="status">Running it.</p>}
          {result && 'problem' in result && (
            <p role="alert" className="problem">{result.problem}</p>
          )}
          {result && 'rule' in result && (
            <>
              {/* The steps are written by us. They are shown only when the guard used the rule that they describe. */}
              {!result.allowed && result.rule === RECORDED_ATTACKS[attack.id]?.rule && (
                <ol className="checks">
                  {attack.steps.map((s, i) => (
                    <li key={s.name} className={s.status} style={{ '--i': i } as React.CSSProperties}>
                      <b>{s.name}</b>
                      <span>{WORD[s.status]}</span>
                      {s.status !== 'not_reached' && <small>{s.detail}</small>}
                    </li>
                  ))}
                </ol>
              )}
              <p className="answer" role="status">
                <b>{result.allowed ? 'Allowed. This is a bug, please tell us.' : 'Refused.'}</b> {result.message}
                <small>Rule: {result.rule}</small>
              </p>
            </>
          )}
          {result && (
            <button type="button" className="btn soft" onClick={onAgain}>
              Run it again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
