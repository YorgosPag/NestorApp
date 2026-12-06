'use strict';
/**
 * **ΜΕΤΡΗΣΗ ΧΡΟΝΟΥ ΤΩΝ ΠΥΛΩΝ της Φάσης 1** — χρόνος τοίχου ανά πύλη (thread ή process), οι πιο αργές στο τέλος,
 * και μία γραμμή JSON ανά εκτέλεση στο `.git/precommit-timing/gates.jsonl` (ΠΟΤΕ σε αρχείο που παρακολουθεί το git).
 *
 * ⚠️ ΜΟΝΟ ΤΥΠΩΜΑ. Δεν αλλάζει τι τρέχει, με ποια σειρά, ούτε τι μπλοκάρει: κάθε αποτυχία της μέτρησης καταπίνεται.
 * Ο χρόνος είναι χρόνος ΤΟΙΧΟΥ από την εκκίνηση της πύλης ως το τέλος της — ο χρόνος αναμονής στην ουρά του
 * `runBounded` ΔΕΝ μετρά, ο ανταγωνισμός για CPU με τις άλλες πύλες ΜΕΤΡΑ. Δηλαδή «πόσο κράτησε εδώ», όχι «πόσο
 * κοστίζει μόνη της».
 *
 * Απενεργοποίηση του JSON: `GATE_TIMING_JSON=0`. Πόσες πύλες τυπώνονται: `GATE_TIMING_TOP` (προεπιλογή 15).
 *
 * @module scripts/lib/gate-timing
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const DIM = '\x1b[2m';
const YELLOW = '\x1b[1;33m';
const NC = '\x1b[0m';
const DEFAULT_TOP = 15;

/** Τυλίγει ένα factory του `runBounded`: ο χρονομετρητής ξεκινά όταν η πύλη ΠΑΙΡΝΕΙ λωρίδα, όχι όταν μπαίνει στην ουρά. */
function timed(kind, factory) {
  return async () => {
    const t0 = process.hrtime.bigint();
    const result = await factory();
    result.kind = kind;
    result.ms = Number((process.hrtime.bigint() - t0) / 1000000n);
    return result;
  };
}

const seconds = ms => `${(ms / 1000).toFixed(1)} s`;

/** Το κείμενο της αναφοράς — καθαρή συνάρτηση, για να ελέγχεται χωρίς τύπωμα. */
function formatTimingReport(results, wallMs, top = DEFAULT_TOP) {
  const measured = results.filter(r => typeof r.ms === 'number');
  if (measured.length === 0) return '';
  const sum = measured.reduce((acc, r) => acc + r.ms, 0);
  const slowest = [...measured].sort((a, b) => b.ms - a.ms).slice(0, top);
  const lines = slowest.map((r, i) =>
    `${DIM}     ${String(i + 1).padStart(2)}. ${seconds(r.ms).padStart(8)}  CHECK ${r.id} (${r.name}) · ${r.kind}${NC}`);
  const parallelism = wallMs > 0 ? (sum / wallMs).toFixed(1) : '—';
  return `${YELLOW}  ⏱️  Φάση 1: τοίχος ${seconds(wallMs)} · άθροισμα πυλών ${seconds(sum)} · μέσος παραλληλισμός ×${parallelism}` +
    ` · οι ${slowest.length} πιο αργές:${NC}\n${lines.join('\n')}\n`;
}

/** Η διαδρομή μέσα στο `.git` (σωστή και σε worktree, όπου το `.git` είναι αρχείο) — ή `null`. */
function timingDir(cwd) {
  const r = spawnSync('git', ['rev-parse', '--git-path', 'precommit-timing'], { cwd, encoding: 'utf8' });
  if (r.status !== 0 || !r.stdout) return null;
  const rel = r.stdout.trim();
  return path.isAbsolute(rel) ? rel : path.join(cwd, rel);
}

/** Μία γραμμή JSON ανά εκτέλεση. Η μέτρηση ΠΟΤΕ δεν μπλοκάρει: κάθε σφάλμα καταπίνεται. */
function appendTimingRecord({ cwd, results, wallMs, concurrency }) {
  if (process.env.GATE_TIMING_JSON === '0') return;
  try {
    const dir = timingDir(cwd);
    if (!dir) return;
    fs.mkdirSync(dir, { recursive: true });
    const record = {
      at: new Date().toISOString(),
      wallMs,
      concurrency,
      gates: results.map(r => ({ id: r.id, name: r.name, kind: r.kind, ms: r.ms, exit: r.exitCode })),
    };
    fs.appendFileSync(path.join(dir, 'gates.jsonl'), `${JSON.stringify(record)}\n`);
  } catch (_) { /* μέτρηση, όχι πύλη */ }
}

/** Τυπώνει την αναφορά και γράφει το JSON. Ποτέ δεν πετά. */
function reportTiming({ cwd, results, wallMs, concurrency }) {
  try {
    const top = Number(process.env.GATE_TIMING_TOP) || DEFAULT_TOP;
    process.stdout.write(formatTimingReport(results, wallMs, top));
  } catch (_) { /* μέτρηση, όχι πύλη */ }
  appendTimingRecord({ cwd, results, wallMs, concurrency });
}

module.exports = { timed, reportTiming, timingDir };
