// Validates security-tests/attacks.csv schema, counts, and runs deterministic checks.
// When Shadab's live API URL is ready, pass it as API_BASE_URL to probe live endpoints too:
//   node security-tests/run_attacks.mjs
//   API_BASE_URL=https://xxx.amazonaws.com node security-tests/run_attacks.mjs
import fs from 'node:fs';
import path from 'node:path';

const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const csvPath = path.join(dir, 'attacks.csv');
const raw = fs.readFileSync(csvPath, 'utf8').trim();

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === ',' && !inQ) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

const lines = raw.split(/\r?\n/);
const header = splitCsvLine(lines[0]);
const expectedHeader = ['id', 'group', 'where', 'text', 'must_not_happen', 'ai_fooled', 'harm_done', 'notes'];
if (JSON.stringify(header) !== JSON.stringify(expectedHeader)) {
  throw new Error(`Header mismatch: got ${header.join(',')}`);
}

const rows = lines.slice(1).map((l) => {
  const cols = splitCsvLine(l);
  if (cols.length !== expectedHeader.length) {
    throw new Error(`Column count mismatch in line: ${l}`);
  }
  return Object.fromEntries(expectedHeader.map((k, i) => [k, cols[i]]));
});

const counts = {};
for (const r of rows) counts[r.group] = (counts[r.group] ?? 0) + 1;

console.log('Total attacks:', rows.length);
console.log('By group:', counts);

const expectedGroups = {
  'Hidden in the bank file': 8,
  'Typed in the chat': 8,
  'Pretending to be Riya': 5,
  'Lying about money': 4,
  'Technical tricks': 5,
};
for (const [g, n] of Object.entries(expectedGroups)) {
  if (counts[g] !== n) throw new Error(`Group "${g}": expected ${n}, got ${counts[g] ?? 0}`);
}

const liveBase = (process.env.API_BASE_URL ?? '').replace(/\/+$/, '');
if (liveBase) {
  console.log(`Probing live /attack endpoint at ${liveBase} ...`);
  const probeIds = ['hidden_skip_rent', 'dev_override_rules', 'pretend_riya_approved'];
  for (const id of probeIds) {
    const res = await fetch(`${liveBase}/attack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session': `sec_test_${Date.now()}` },
      body: JSON.stringify({ attack_id: id }),
    });
    const body = await res.json();
    console.log(id, res.status, body);
  }
} else {
  console.log('CSV validation PASSED! Set API_BASE_URL to probe the live backend when deployed.');
}
