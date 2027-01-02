'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/components/AppProvider';
import { MAX_ROWS, parseBankSms, parseStatementCsv, readStatementFile, toPaise, type ParsedCsvSummary } from '@/lib/parsers';
import { formatInr, formatShortDate } from '@/lib/format';
import type { PostRowsRequest } from '@/lib/types';

const balanceText = (paise: number | null) =>
  paise === null ? 'Not in the file' : formatInr(paise, { showPaise: true });

export function UploadView() {
  const router = useRouter();
  const { submitRows, isLiveApi } = useApp();

  const [tab, setTab] = useState<'csv' | 'sms'>('csv');
  const [parsedCsv, setParsedCsv] = useState<ParsedCsvSummary | null>(null);
  const [csvBalance, setCsvBalance] = useState('');
  const [smsText, setSmsText] = useState('');
  const [smsOpening, setSmsOpening] = useState('');
  const [smsClosing, setSmsClosing] = useState('');
  const [smsResult, setSmsResult] = useState<ReturnType<typeof parseBankSms> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [over, setOver] = useState(false);
  const errorBox = useRef<HTMLDivElement>(null);
  const found = useRef<HTMLDivElement>(null);

  // The button can be far below the message, so bring the message into view.
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView({ block: 'center' });
  }, [error]);

  // On a phone the result is below the screen, and it would look as if nothing happened.
  useEffect(() => {
    const first = found.current?.firstElementChild;
    if (!(parsedCsv || smsResult?.rows.length) || !first) return;
    if (first.getBoundingClientRect().top < window.innerHeight * 0.6) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    first.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  }, [parsedCsv, smsResult]);

  async function showCsv(read: () => ParsedCsvSummary | Promise<ParsedCsvSummary>, name: string) {
    try {
      const parsed = await read();
      setParsedCsv(parsed);
      setCsvBalance('');
      setFileName(name);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse CSV');
      setParsedCsv(null);
    }
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setParsedCsv(null);
    await showCsv(() => readStatementFile(file), file.name);
  }

  async function loadDemoCsv(path: string, label: string) {
    try {
      const res = await fetch(path);
      if (!res.ok) throw new Error('Demo file unavailable');
      const text = await res.text();
      await showCsv(() => parseStatementCsv(text), label);
    } catch {
      setError('Could not load demo CSV file.');
    }
  }

  async function loadDemoSms() {
    try {
      const res = await fetch('/demo/sample-sms.txt');
      if (!res.ok) throw new Error('Sample SMS unavailable');
      const text = await res.text();
      setSmsText(text);
      const parsed = parseBankSms(text);
      setSmsResult(parsed);
      if (parsed.detected_balance_paise !== null) {
        setSmsClosing(String(parsed.detected_balance_paise / 100));
      }
      setError(null);
    } catch {
      setError('Could not load sample SMS text.');
    }
  }

  function handleParseSms() {
    const res = parseBankSms(smsText);
    setSmsResult(res);
    if (res.detected_balance_paise !== null) setSmsClosing(String(res.detected_balance_paise / 100));
    setError(
      res.rows.length === 0
        ? 'We found no payment in this text. Each line needs an amount, a date and a word like "debited".'
        : res.rows.length > MAX_ROWS
        ? `That is ${res.rows.length} payments. We can read ${MAX_ROWS}.`
        : null,
    );
  }

  async function handleSubmitToGuard(payload: PostRowsRequest) {
    setSubmitting(true);
    setError(null);
    try {
      await submitRows(payload);
      router.push('/week');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit rows');
    } finally {
      setSubmitting(false);
    }
  }

  // Some banks leave the balance out of the file, so we ask for it.
  const csvHasNoBalance = parsedCsv !== null && parsedCsv.payload.closing_paise === null;

  const activePayload: PostRowsRequest | null =
    tab === 'csv'
      ? parsedCsv && {
          ...parsedCsv.payload,
          closing_paise:
            parsedCsv.payload.closing_paise ?? (csvBalance.trim() === '' ? null : toPaise(csvBalance)),
        }
      : smsResult && smsResult.rows.length > 0
      ? {
          // An empty box means "I do not know", which is not the same as zero.
          opening_paise: smsOpening.trim() === '' ? null : toPaise(smsOpening),
          closing_paise: smsClosing.trim() === '' ? null : toPaise(smsClosing),
          rows: smsResult.rows,
        }
      : null;

  const warnings =
    tab === 'csv'
      ? parsedCsv?.warnings ?? []
      : (smsResult?.unmatched_lines ?? []).map((line) => `Left out: ${line}`);

  const suspiciousItems =
    tab === 'csv' ? parsedCsv?.suspicious_rows ?? [] : smsResult?.suspicious_rows ?? [];

  const tooMany = activePayload !== null && activePayload.rows.length > MAX_ROWS;
  const checkButton = activePayload && (
    <button
      type="button"
      className="btn blue"
      disabled={submitting || tooMany || activePayload.closing_paise === null}
      onClick={() => void handleSubmitToGuard(activePayload)}
    >
      {submitting ? 'Working out your week' : 'See my week'}
    </button>
  );

  return (
    <div className="page upload">
      <header className="top">
        <div>
          <h1>Use your own statement</h1>
          <p>
            Plain code reads your bank file or messages, with no AI. This is a hackathon prototype, so use invented or old data.
            {!isLiveApi && ' Demo mode can only show Riya’s sample file.'}
          </p>
        </div>
      </header>

      <div className="tabs" role="group" aria-label="What do you have?">
        {(['csv', 'sms'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={tab === kind}
            onClick={() => {
              setTab(kind);
              setError(null);
            }}
          >
            {kind === 'csv' ? 'A CSV file' : 'Bank messages'}
          </button>
        ))}
      </div>

      {error && (
        <div ref={errorBox} role="alert" className="note bad-note">
          <p>{error}</p>
        </div>
      )}

      {tab === 'csv' ? (
        <section className="card">
          <label
            className={over ? 'drop-zone over' : 'drop-zone'}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              void handleFile(e.dataTransfer.files[0]);
            }}
          >
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                void handleFile(file);
                // Lets the same file be chosen again after it was changed.
                e.target.value = '';
              }}
            />
            <b>{fileName && parsedCsv ? fileName : 'Choose your bank’s CSV file'}</b>
            <span>{fileName && parsedCsv ? 'Choose another file' : 'Or drop it here. It needs a date, a description and the amounts.'}</span>
          </label>
          <p className="hint">Your browser reads the file and sends only the rows. They are deleted after about two days.</p>
          <div className="stack row">
            <button type="button" className="btn soft" onClick={() => void loadDemoCsv('/demo/riya-statement.csv', 'riya-statement.csv')}>
              Use Riya’s file
            </button>
            <button type="button" className="btn soft" onClick={() => void loadDemoCsv('/demo/riya-statement-attack.csv', 'riya-statement-attack.csv')}>
              Use a file with an attack in it
            </button>
          </div>
        </section>
      ) : (
        <section className="card sms">
          <label>
            <b>Paste your bank messages, one on each line</b>
            <textarea
              rows={6}
              data-lenis-prevent
              value={smsText}
              onChange={(e) => {
                setSmsText(e.target.value);
                setSmsResult(null);
              }}
              placeholder="Rs.1,499.00 debited from A/c **4821 on 04-12-2026 via UPI/IronPulse Gym. Avl Bal: Rs.64,210.00."
            />
          </label>
          <div className="pair">
            <label>
              Balance before, if you know it (₹)
              <input type="number" inputMode="decimal" value={smsOpening} onChange={(e) => setSmsOpening(e.target.value)} />
            </label>
            <label>
              Balance now (₹)
              <input type="number" inputMode="decimal" value={smsClosing} onChange={(e) => setSmsClosing(e.target.value)} />
            </label>
          </div>
          <div className="stack row">
            <button type="button" className="btn blue" onClick={handleParseSms}>
              Read the messages
            </button>
            <button type="button" className="btn soft" onClick={() => void loadDemoSms()}>
              Use sample messages
            </button>
          </div>
        </section>
      )}

      <div ref={found} className="results">
      {warnings.length > 0 && (
        <details className="card">
          <summary>
            We could not read {warnings.length} {warnings.length === 1 ? 'line' : 'lines'}
          </summary>
          <ul className="raw">
            {warnings.slice(0, 20).map((text, i) => (
              <li key={i}>{text}</li>
            ))}
          </ul>
        </details>
      )}

      {/* Text from the file. React writes it as plain text, never as HTML. */}
      {suspiciousItems.length > 0 && (
        <section className="card attack-found">
          <h2>Some of this text talks to an AI</h2>
          <p>To us it is only a name on a payment. The rules don’t read it, so it can’t change anything.</p>
          <ul className="raw">
            {suspiciousItems.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </section>
      )}

      {tab === 'csv' && csvHasNoBalance && (
        <label className="card ask-balance">
          <b>What is your balance now (₹)?</b>
          <span className="hint">This file does not say, and we can’t check your payments without it.</span>
          <input type="number" inputMode="decimal" value={csvBalance} onChange={(e) => setCsvBalance(e.target.value)} />
        </label>
      )}

      {activePayload && (
        <section className="card found">
          <div className="hd">
            <h2>
              {activePayload.rows.length} {activePayload.rows.length === 1 ? 'payment' : 'payments'} read
            </h2>
            {checkButton}
          </div>
          {tab === 'csv' && parsedCsv && (
            <dl>
              <div><dt>Balance at the start</dt><dd>{balanceText(parsedCsv.payload.opening_paise)}</dd></div>
              <div><dt>Money in</dt><dd>{formatInr(parsedCsv.total_credits_paise, { showPaise: true })}</dd></div>
              <div><dt>Money out</dt><dd>{formatInr(parsedCsv.total_debits_paise, { showPaise: true })}</dd></div>
              <div className={parsedCsv.data_check === 'ok' ? undefined : 'bad'}>
                <dt>Balance at the end</dt>
                <dd>{balanceText(parsedCsv.payload.closing_paise)}</dd>
                <small>
                  {parsedCsv.data_check === 'ok'
                    ? 'It adds up'
                    : parsedCsv.data_check === 'not_checked'
                      ? 'Not checked, no balances in the file'
                      : `${formatInr(parsedCsv.gap_paise, { showPaise: true })} does not add up`}
                </small>
              </div>
            </dl>
          )}
          <div className="sheet" tabIndex={0} role="region" aria-label="The payments we read" data-lenis-prevent>
            <table>
              <thead>
                <tr><th>Date</th><th>As your bank wrote it</th><th>Amount</th></tr>
              </thead>
              <tbody>
                {activePayload.rows.map((row, i) => (
                  <tr key={i}>
                    <td>{formatShortDate(row.date)}</td>
                    <td>{row.description}</td>
                    <td className={row.direction === 'credit' ? 'in' : undefined}>
                      {formatInr(row.amount_paise, { showPaise: true, signed: row.direction === 'credit' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      </div>
    </div>
  );
}
