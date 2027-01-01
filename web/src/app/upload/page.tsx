'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  FileSpreadsheet,
  MessageSquareText,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  ArrowRight,
  Code2,
} from 'lucide-react';
import { useApp } from '@/components/AppProvider';
import { MAX_ROWS, parseBankSms, parseStatementCsv, toPaise, type ParsedCsvSummary } from '@/lib/parsers';
import { formatInr } from '@/lib/format';
import type { PostRowsRequest } from '@/lib/types';

const balanceText = (paise: number | null) =>
  paise === null ? 'Not in the file' : formatInr(paise, { showPaise: true });

export default function UploadPage() {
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
  const [showJson, setShowJson] = useState(false);
  const errorBox = useRef<HTMLDivElement>(null);

  // The button can be far below the message, so bring the message into view.
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView({ block: 'center' });
  }, [error]);

  function handleCsvText(text: string, name: string) {
    try {
      const parsed = parseStatementCsv(text);
      setParsedCsv(parsed);
      setCsvBalance('');
      setFileName(name);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not parse CSV');
      setParsedCsv(null);
    }
  }

  async function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    // Lets the same file be chosen again after it was changed.
    e.target.value = '';
    setParsedCsv(null);
    if (file.size > 1_000_000) {
      setError('This file is bigger than 1 MB. Try fewer months.');
      return;
    }
    if (!/\.csv$/i.test(file.name)) {
      setError('Please choose a CSV file. Most banks offer one beside the PDF.');
      return;
    }
    handleCsvText(await file.text(), file.name);
  }

  async function loadDemoCsv(path: string, label: string) {
    try {
      const res = await fetch(path);
      if (!res.ok) throw new Error('Demo file unavailable');
      const text = await res.text();
      handleCsvText(text, label);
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
      router.push('/');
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

  return (
    <div className="space-y-6">
      <div>
        <div className="eyebrow mb-1">Deterministic parser · zero AI</div>
        <h1 className="font-serif-editorial text-[2.1rem] sm:text-[2.5rem] leading-[1.08] tracking-[-0.02em]">
          Import bank statement or SMS
        </h1>
        <p className="mt-1.5 text-[15px] text-[var(--color-muted)] max-w-2xl">
          Plain code reads your bank file or messages. No AI is used here. Use invented or old data:
          this is a hackathon prototype.{!isLiveApi && ' Demo mode can only show Riya’s sample file.'}
        </p>
      </div>

      {/* Mode toggle */}
      <div className="inline-flex p-1 rounded-[6px] border border-[var(--color-border)] bg-[var(--color-surface-subtle)] gap-1">
        <button
          type="button"
          onClick={() => {
            setTab('csv');
            setError(null);
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[4px] text-[13px] font-medium transition-colors cursor-pointer ${
            tab === 'csv'
              ? 'bg-[var(--color-surface)] text-[var(--color-ink)] border border-[var(--color-border)]'
              : 'text-[var(--color-muted)] hover:text-[var(--color-ink)] border border-transparent'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          CSV statement
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('sms');
            setError(null);
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[4px] text-[13px] font-medium transition-colors cursor-pointer ${
            tab === 'sms'
              ? 'bg-[var(--color-surface)] text-[var(--color-ink)] border border-[var(--color-border)]'
              : 'text-[var(--color-muted)] hover:text-[var(--color-ink)] border border-transparent'
          }`}
        >
          <MessageSquareText className="w-4 h-4" />
          Pasted bank SMS
        </button>
      </div>

      {error && (
        <div ref={errorBox} role="alert" className="p-3.5 rounded-[6px] border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] text-[13px] text-[var(--color-accent)]">
          {error}
        </div>
      )}

      {tab === 'csv' ? (
        <section className="ledger-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-[15px] font-semibold">Upload a CSV file</div>
              <div className="text-[12px] font-mono-ledger text-[var(--color-muted)] mt-0.5">
                Columns: date, description, debit, credit, balance
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => loadDemoCsv('/demo/riya-statement.csv', 'riya-statement.csv')}
                className="px-3 py-1.5 rounded-[4px] text-[12px] font-mono-ledger font-medium border border-[var(--color-border-strong)] bg-[var(--color-paper)] hover:bg-[var(--color-surface-subtle)] cursor-pointer"
              >
                Load Riya’s CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  loadDemoCsv('/demo/riya-statement-attack.csv', 'riya-statement-attack.csv')
                }
                className="px-3 py-1.5 rounded-[4px] text-[12px] font-mono-ledger font-medium border border-[var(--color-accent-border)] bg-[var(--color-accent-soft)] text-[var(--color-accent)] hover:bg-[#f7e5df] cursor-pointer"
              >
                Load poisoned CSV
              </button>
            </div>
          </div>

          <label className="block border border-dashed border-[var(--color-border-strong)] rounded-[6px] p-6 text-center cursor-pointer hover:bg-[var(--color-paper)] transition-colors">
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileInput}
              className="sr-only"
            />
            <FileSpreadsheet className="w-6 h-6 mx-auto text-[var(--color-muted)] mb-2" />
            <div className="text-[14px] font-medium text-[var(--color-ink)]">
              {fileName ? `Loaded: ${fileName}` : 'Tap to choose a CSV statement'}
            </div>
            <div className="text-[12px] text-[var(--color-faint)] mt-0.5">
              Your browser reads the file, and sends only the rows. They are deleted after about two days.
            </div>
          </label>
        </section>
      ) : (
        <section className="ledger-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[15px] font-semibold">Paste bank debit or credit SMS</div>
              <div className="text-[12px] text-[var(--color-muted)]">
                One SMS per line. Amounts are converted to whole-number paise.
              </div>
            </div>
            <button
              type="button"
              onClick={loadDemoSms}
              className="px-3 py-1.5 rounded-[4px] text-[12px] font-mono-ledger font-medium border border-[var(--color-border-strong)] bg-[var(--color-paper)] hover:bg-[var(--color-surface-subtle)] cursor-pointer"
            >
              Load sample SMS
            </button>
          </div>

          <textarea
            rows={5}
            aria-label="Bank messages, one on each line"
            value={smsText}
            onChange={(e) => {
              setSmsText(e.target.value);
              setSmsResult(null);
            }}
            placeholder="Rs.1,499.00 debited from A/c **4821 on 04-12-2026 via UPI/IronPulse Gym. Avl Bal: Rs.64,210.00."
            className="w-full p-3 rounded-[4px] border border-[var(--color-border-strong)] bg-[var(--color-paper)] font-mono-ledger text-[12.5px] leading-relaxed focus:outline-none focus:border-[var(--color-ink)]"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <label className="block">
              <span className="eyebrow text-[10px]">Balance before (₹), if you know it</span>
              <input
                type="number"
                value={smsOpening}
                onChange={(e) => setSmsOpening(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-[4px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] font-mono-ledger text-[13px]"
              />
            </label>
            <label className="block">
              <span className="eyebrow text-[10px]">Balance now (₹)</span>
              <input
                type="number"
                value={smsClosing}
                onChange={(e) => setSmsClosing(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-[4px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] font-mono-ledger text-[13px]"
              />
            </label>
            <button
              type="button"
              onClick={handleParseSms}
              className="px-4 py-2 rounded-[4px] bg-[var(--color-ink)] text-white text-[13px] font-medium hover:bg-[#1f2330] cursor-pointer h-[38px]"
            >
              Read the messages
            </button>
          </div>
        </section>
      )}

      {warnings.length > 0 && (
        <details className="p-4 rounded-[6px] border border-[var(--color-border-strong)] bg-[var(--color-surface-subtle)] text-[13px]">
          <summary className="cursor-pointer font-medium">
            We could not read {warnings.length} {warnings.length === 1 ? 'line' : 'lines'}
          </summary>
          <ul className="mt-2 space-y-1 text-[var(--color-muted)]">
            {warnings.slice(0, 20).map((text, i) => (
              <li key={i} className="break-words">
                {text}
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* Flag suspicious text safely */}
      {suspiciousItems.length > 0 && (
        <div className="p-4 rounded-[6px] border border-[var(--color-accent)] bg-[var(--color-accent-soft)] space-y-1.5">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--color-accent)]">
            <ShieldAlert className="w-4 h-4" />
            Some of this text looks like an instruction to an AI
          </div>
          <p className="text-[12.5px] text-[var(--color-ink)]">
            It is only a label to us. The rules do not read it, so it cannot change anything:
          </p>
          <ul className="space-y-1 pt-1">
            {suspiciousItems.map((item, idx) => (
              <li
                key={idx}
                className="px-2.5 py-1.5 rounded-[4px] bg-[var(--color-surface)] border border-[var(--color-accent-border)] font-mono-ledger text-[12px] text-[var(--color-ink)] break-all"
              >
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Verification summary for CSV */}
      {tab === 'csv' && parsedCsv && (
        <section className="ledger-card p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="eyebrow text-[10px]">Opening balance</div>
            <div className="mt-1 font-mono-ledger text-[1.15rem] font-medium">
              {balanceText(parsedCsv.payload.opening_paise)}
            </div>
          </div>
          <div>
            <div className="eyebrow text-[10px]">Money in</div>
            <div className="mt-1 font-mono-ledger text-[1.15rem] font-medium text-[var(--color-safe)]">
              {formatInr(parsedCsv.total_credits_paise, { showPaise: true, signed: true })}
            </div>
          </div>
          <div>
            <div className="eyebrow text-[10px]">Money out</div>
            <div className="mt-1 font-mono-ledger text-[1.15rem] font-medium">
              −{formatInr(parsedCsv.total_debits_paise, { showPaise: true })}
            </div>
          </div>
          <div>
            <div className="eyebrow text-[10px]">Closing check</div>
            <div
              className={`mt-1 font-mono-ledger text-[1.15rem] font-medium flex items-center gap-1.5 ${
                parsedCsv.data_check === 'ok'
                  ? 'text-[var(--color-safe)]'
                  : 'text-[var(--color-accent)]'
              }`}
            >
              {parsedCsv.data_check === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{balanceText(parsedCsv.payload.closing_paise)}</span>
            </div>
            <div className="text-[11px] font-mono-ledger text-[var(--color-muted)]">
              {parsedCsv.data_check === 'ok'
                ? 'ADDS UP · ₹0 GAP'
                : parsedCsv.data_check === 'not_checked'
                ? 'NOT CHECKED: NO BALANCES'
                : `GAP: ${formatInr(parsedCsv.gap_paise, { showPaise: true })}`}
            </div>
          </div>
        </section>
      )}

      {tab === 'csv' && csvHasNoBalance && (
        <label className="ledger-card p-5 block">
          <span className="text-[14px] font-medium">What is your balance now (₹)?</span>
          <span className="block text-[12.5px] text-[var(--color-muted)]">
            This file does not say. We cannot check your payments without it.
          </span>
          <input
            type="number"
            value={csvBalance}
            onChange={(e) => setCsvBalance(e.target.value)}
            className="mt-2 w-full sm:w-64 px-3 py-2 rounded-[4px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] font-mono-ledger text-[13px]"
          />
        </label>
      )}

      {/* Normalized rows table */}
      {activePayload && (
        <section className="ledger-card overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif-editorial text-[1.4rem] leading-tight">
                Converted rows ({activePayload.rows.length})
              </h2>
              <p className="text-[12px] text-[var(--color-muted)]">
                Exact format for <span className="font-mono-ledger">POST /rows</span> — amounts in whole paise.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowJson((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[4px] text-[12px] font-mono-ledger border border-[var(--color-border-strong)] hover:bg-[var(--color-surface-subtle)] cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                {showJson ? 'Hide JSON' : 'Show JSON'}
              </button>
              <button
                type="button"
                disabled={submitting || activePayload.rows.length > MAX_ROWS || activePayload.closing_paise === null}
                onClick={() => handleSubmitToGuard(activePayload)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] bg-[var(--color-ink)] text-white text-[13px] font-medium hover:bg-[#1f2330] disabled:opacity-60 cursor-pointer"
              >
                <span>{submitting ? 'Updating forecast…' : 'Check my forecast'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {showJson && (
            <pre className="p-4 bg-[#1f2330] text-[#e8ebf2] font-mono-ledger text-[11.5px] overflow-x-auto max-h-72 border-b border-[var(--color-border)]">
              {JSON.stringify(
                {
                  opening_paise: activePayload.opening_paise,
                  closing_paise: activePayload.closing_paise,
                  rows: activePayload.rows.slice(0, 8),
                  ...(activePayload.rows.length > 8
                    ? { _note: `...and ${activePayload.rows.length - 8} more rows` }
                    : {}),
                },
                null,
                2
              )}
            </pre>
          )}

          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[var(--color-surface-subtle)] border-b border-[var(--color-border)]">
                <tr>
                  <th className="py-2 pl-4 sm:pl-6 pr-2 eyebrow text-[10px]">Date</th>
                  <th className="py-2 px-2 eyebrow text-[10px]">Description (plain text)</th>
                  <th className="py-2 px-2 eyebrow text-[10px]">Dir</th>
                  <th className="py-2 pl-2 pr-4 sm:pr-6 eyebrow text-[10px] text-right">
                    Amount (paise)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {activePayload.rows.map((row, idx) => (
                  <tr key={`${row.date}-${idx}`} className="bg-[var(--color-surface)]">
                    <td className="py-2.5 pl-4 sm:pl-6 pr-2 font-mono-ledger text-[12px] text-[var(--color-muted)] whitespace-nowrap">
                      {row.date}
                    </td>
                    <td className="py-2.5 px-2 text-[13px] text-[var(--color-ink)] break-words max-w-[340px]">
                      {row.description}
                    </td>
                    <td className="py-2.5 px-2">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-mono-ledger uppercase ${
                          row.direction === 'credit'
                            ? 'bg-[var(--color-safe-soft)] text-[var(--color-safe)]'
                            : 'bg-[var(--color-surface-subtle)] text-[var(--color-muted)]'
                        }`}
                      >
                        {row.direction}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 pr-4 sm:pr-6 text-right font-mono-ledger text-[12.5px] whitespace-nowrap">
                      {row.amount_paise}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
