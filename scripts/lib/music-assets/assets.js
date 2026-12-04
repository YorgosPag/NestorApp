/**
 * CHECK 3.69 — ΤΟ ΕΙΔΟΣ `music` ΤΗΣ ΜΗΧΑΝΗΣ ΠΡΟΪΟΝΤΙΚΩΝ ΣΤΟΙΧΕΙΩΝ (ADR-805 · ADR-957 §3.19).
 *
 * «Έχει κάθε αρχείο ήχου που **διανέμουμε** δηλωμένη, **επιτρεπόμενη** άδεια — και είναι τα bytes
 * του **ΑΚΡΙΒΩΣ** αυτά για τα οποία διαβάστηκε η άδεια;»
 *
 * 🔑 **ΓΙΑΤΙ Η ΑΠΟΔΕΙΞΗ ΖΕΙ ΣΤΟ ΜΗΤΡΩΟ ΚΑΙ ΟΧΙ ΣΤΟ ΑΡΧΕΙΟ.** Μια γραμματοσειρά κουβαλά την άδειά
 * της στο `name` table· ένα MP3 **όχι αξιόπιστα** (το ID3 το γράφει όποιος θέλει, και συνήθως
 * λείπει). Άρα η απόδειξη είναι ό,τι διάβασε ένας άνθρωπος στη **σελίδα της πηγής** — αυτολεξεί
 * κείμενο άδειας, URL, ημερομηνία — **καρφωμένο στο sha256 των bytes**. Αν αλλάξει ένα byte, η
 * απόδειξη δεν αφορά πια αυτό που διανέμουμε ⇒ `content-drift`. Αν λείπει πεδίο, δεν υπάρχει
 * απόδειξη ⇒ `proof-incomplete`. Και τα δύο ⛔: δεν μπαίνουν ποτέ σε baseline.
 *
 * ⚠️ **Η απογραφή κοιτά ΚΑΘΕ αρχείο ήχου στο ευρετήριο**, όχι μόνο το `public/audio/music/`: ένα
 * ηχητικό αλλού είναι επίσης bytes που διανέμουμε, και ένας φάκελος-φίλτρο θα το έκανε αόρατο —
 * ακριβώς το τυφλό σημείο που γέννησε το ADR-805.
 *
 * ⚠️ Η άδεια κρίνεται από τη **ΜΙΑ** πολιτική (`.license-policy.json`) μέσω της μηχανής — καμία
 * δεύτερη λίστα εδώ.
 *
 * 🔑 **Η ΑΝΑΦΟΡΑ ΔΗΜΙΟΥΡΓΟΥ ΕΙΝΑΙ ΠΑΡΑΓΩΓΗ, ΟΧΙ ΑΡΧΕΙΟ (ADR-957 Δ49)**: η μουσική δεν ταξιδεύει με αρχείο
 * κειμένου άδειας όπως η γραμματοσειρά. Η αναφορά παράγεται από τα πεδία TASL του μητρώου
 * (`src/config/music-credit.ts`) και μπαίνει στο συνοδευτικό κείμενο του βίντεο. Άρα «υπάρχει αναφορά;» =
 * «είναι πλήρες το TASL;» (`attributed`). Πριν, ένα CC-BY κομμάτι με πλήρη απόδειξη έβγαινε ψευδώς
 * `unattributed` (η μηχανή ζητούσε `entry.attribution`).
 *
 * @module scripts/lib/music-assets/assets
 */

'use strict';

const crypto = require('node:crypto');

const engine = require('../product-assets/engine');

const { CORE_STATES } = engine;

/** Το μητρώο: JSON ώστε να το διαβάζουν **και** η πύλη (node) **και** η εφαρμογή. */
const REGISTRY_FILE = 'src/config/music-assets.json';

/** Καταλήξεις που θεωρούνται αρχείο ήχου. */
const AUDIO_EXTENSIONS = /\.(mp3|ogg|oga|opus|m4a|aac|wav|flac|weba)$/i;

/** Οι καταστάσεις του είδους, σε σειρά αναφοράς: ο πυρήνας + δύο δικές του. */
const STATES = {
  DECLARED_ALLOWED: CORE_STATES.DECLARED_ALLOWED,
  UNDECLARED_ASSET: CORE_STATES.UNDECLARED_ASSET,
  ORPHAN_DECLARATION: CORE_STATES.ORPHAN_DECLARATION,
  UNREADABLE_ASSET: CORE_STATES.UNREADABLE_ASSET,
  PROOF_INCOMPLETE: 'proof-incomplete',
  CONTENT_DRIFT: 'content-drift',
  LICENSE_NOT_ALLOWED: CORE_STATES.LICENSE_NOT_ALLOWED,
  UNATTRIBUTED: CORE_STATES.UNATTRIBUTED,
  DECLARED_NOT_TRACKED: CORE_STATES.DECLARED_NOT_TRACKED,
};

/** ⛔ Δεν μπαίνουν ΠΟΤΕ σε baseline (πρότυπο CHECK 3.44). */
const BLOCKING = [...engine.CORE_BLOCKING, STATES.PROOF_INCOMPLETE, STATES.CONTENT_DRIFT];

/** 🔴 Ratchet κατά ταυτότητα. */
const RATCHETED = [...engine.CORE_RATCHETED];

// ─── Η απόδειξη: τα πεδία του μητρώου ─────────────────────────────────────────

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isHttpsUrl = (v) => isText(v) && /^https:\/\/\S+$/.test(v);
const isPositiveInt = (v) => Number.isInteger(v) && v > 0;
const isSha256 = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Η αλυσίδα παραγωγής: ΤΙ εργαλείο, σε ΠΟΙΟ build, ΠΟΙΟ script του repo, με ΠΟΙΑ ορίσματα. */
const isTranscodeRecipe = (v) => isPlainObject(v)
  && isText(v.tool)
  && typeof v.windowsBuild === 'string' && /^\d+\.\d+\.\d+$/.test(v.windowsBuild)
  && typeof v.script === 'string' && /^scripts\/\S+$/.test(v.script)
  && Array.isArray(v.args) && v.args.length > 0 && v.args.every(isText);

/**
 * `transcode: null` σημαίνει «διανέμουμε την ΠΗΓΗ αυτούσια» — τότε η πηγή ΠΡΕΠΕΙ να είναι τα ίδια
 * bytes με το παράγωγο. Αλλιώς ένα `null` θα έσβηνε σιωπηλά τον κρίκο «άδεια πηγής → αυτά τα bytes».
 */
const isTranscodeField = (v, record) => (v === null
  ? record.sourceSha256 === record.sha256 && record.sourceBytes === record.bytes
  : isTranscodeRecipe(v));

/**
 * Το συμβόλαιο της απόδειξης — κάθε πεδίο με τον έλεγχό του `(τιμή, εγγραφή)`. ⚠️ Τα
 * `bytes`/`sha256` δεν είναι «μεταδεδομένα»: είναι η **άγκυρα** που δένει την απόδειξη με τα
 * συγκεκριμένα bytes που διανέμουμε (το ΠΑΡΑΓΩΓΟ). Τα `sourceSha256`/`sourceBytes` δένουν την
 * άδεια με τα bytes που ΔΙΑΒΑΣΤΗΚΕ (η πηγή), και το `transcode` είναι ο κρίκος ανάμεσά τους.
 * `licenseText` = τα πρότυπα αυτολεξεί (wikitext)· `licenseTextRendered` = ό,τι έδειχνε η σελίδα.
 */
const PROOF_FIELDS = Object.freeze({
  id: (v) => isText(v) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v),
  title: isText,
  artist: isText,
  performer: isText,
  credit: isText,
  sourceUrl: isHttpsUrl,
  spdx: (v) => isText(v) && /^(?:[A-Za-z0-9.+-]+|LicenseRef-[A-Za-z0-9.-]+)$/.test(v),
  licenseUrl: isHttpsUrl,
  licenseText: isText,
  licenseTextRendered: isText,
  checkedOn: (v) => isText(v) && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)),
  sourceSha256: isSha256,
  sourceBytes: isPositiveInt,
  transcode: isTranscodeField,
  sha256: isSha256,
  bytes: isPositiveInt,
  durationSec: (v) => typeof v === 'number' && Number.isFinite(v) && v > 0,
  sampleRate: isPositiveInt,
  contentIdRisk: (v) => v === 'none-known' || v === 'registered',
  curated: (v) => typeof v === 'boolean',
});

/** Τα πεδία που λείπουν ή είναι άκυρα, σε σταθερή σειρά. */
function invalidProofFields(entry) {
  const record = isPlainObject(entry) ? entry : {};
  return Object.entries(PROOF_FIELDS)
    .filter(([field, valid]) => !valid(record[field], record))
    .map(([field]) => field);
}

/**
 * Τα πεδία της αναφοράς δημιουργού κατά Creative Commons (TASL: Title · Author · Source · License). Ο δημιουργός είναι ΔΥΟ: ο
 * συνθέτης (`artist`) και ο ερμηνευτής (`performer`), γιατί η ηχογράφηση είναι δικό της έργο. Η αναφορά ΠΑΡΑΓΕΤΑΙ από αυτά τα πεδία
 * (`src/config/music-credit.ts`), άρα «υπάρχει αναφορά» = «είναι έγκυρα». Ελέγχονται με τους ΙΔΙΟΥΣ ελέγχους του `PROOF_FIELDS`,
 * χωρίς δεύτερο ελεγκτή. ⚠️ Σήμερα είναι υποσύνολο του PROOF_FIELDS, άρα το ελλιπές TASL πιάνεται πρώτα ως ⛔ `proof-incomplete`.
 * Αυτό εδώ είναι το δίχτυ, αν κάποιο πεδίο βγει ποτέ από την απόδειξη (άγκυρα Μ17/Μ18).
 */
const TASL_FIELDS = Object.freeze(['title', 'artist', 'performer', 'sourceUrl', 'spdx', 'licenseUrl']);

function hasCompleteTasl(entry) {
  const record = isPlainObject(entry) ? entry : {};
  return TASL_FIELDS.every((field) => PROOF_FIELDS[field](record[field], record));
}

// ─── Η απόδειξη: τα bytes ─────────────────────────────────────────────────────

/**
 * Υπογραφές μορφής — η μορφή κρίνεται από τα **bytes**, όχι από την κατάληξη. Ένα αρχείο που
 * λέγεται `.mp3` αλλά δεν είναι ήχος (σελίδα HTML σφάλματος από λήψη) γίνεται `unreadable-asset`.
 */
const AUDIO_SIGNATURES = [
  (b) => b.length >= 3 && b.toString('latin1', 0, 3) === 'ID3',
  (b) => b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0,
  (b) => b.length >= 4 && b.toString('latin1', 0, 4) === 'OggS',
  (b) => b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE',
  (b) => b.length >= 4 && b.toString('latin1', 0, 4) === 'fLaC',
  (b) => b.length >= 8 && b.toString('latin1', 4, 8) === 'ftyp',
  (b) => b.length >= 4 && b.readUInt32BE(0) === 0x1a45dfa3,
];

const looksLikeAudio = (buf) => AUDIO_SIGNATURES.some((match) => match(buf));

/** Η απόδειξη των bytes ΤΗΣ ΟΨΗΣ (ADR-924): `{ missing }` · `{ unreadable }` · `{ sha256, bytes }`. */
function readEvidence(repoRoot, relPath, input = engine.inputOf(repoRoot)) {
  const buf = input.readBytes(relPath);
  if (buf === null) return { missing: true };
  if (!looksLikeAudio(buf)) return { unreadable: 'τα bytes δεν είναι γνωστή μορφή ήχου' };
  return { sha256: crypto.createHash('sha256').update(buf).digest('hex'), bytes: buf.length };
}

/** Η δήλωση απέναντι στα bytes: πλήρης απόδειξη, και για ΑΥΤΑ τα bytes. */
function verifyDeclared(ev, entry) {
  const invalid = invalidProofFields(entry);
  if (invalid.length) {
    return [STATES.PROOF_INCOMPLETE,
      `η απόδειξη άδειας είναι ελλιπής — λείπουν ή είναι άκυρα: ${invalid.join(', ')}`];
  }
  if (ev.sha256 !== entry.sha256 || ev.bytes !== entry.bytes) {
    return [STATES.CONTENT_DRIFT,
      `τα bytes ΔΕΝ είναι αυτά για τα οποία διαβάστηκε η άδεια (μητρώο ${entry.sha256.slice(0, 12)}… / ${entry.bytes} B · αρχείο ${ev.sha256.slice(0, 12)}… / ${ev.bytes} B)`];
  }
  return { spdx: entry.spdx, label: `${entry.artist} — ${entry.title} (${entry.performer})` };
}

/** Το είδος `music`. */
const MUSIC_KIND = Object.freeze({
  gate: '3.69',
  registryFile: REGISTRY_FILE,
  states: STATES,
  undeclaredDetail: 'διανέμεται αρχείο ήχου που ΚΑΝΕΙΣ δεν δήλωσε — καμία απόδειξη άδειας για αυτά τα bytes',
  shippedOf: (files) => files.filter((f) => AUDIO_EXTENSIONS.test(f)),
  readEvidence,
  verifyDeclared,
  attributed: hasCompleteTasl,
  unattributedDetail: 'το μητρώο δεν έχει πλήρες TASL (τίτλος · συνθέτης · ερμηνευτής · πηγή · άδεια) για να παραχθεί η αναφορά',
});

// ─── Πρόσοψη ──────────────────────────────────────────────────────────────────

const takeInventory = (repoRoot, override = {}, input = engine.inputOf(repoRoot)) =>
  engine.takeInventory(MUSIC_KIND, repoRoot, override, input);

const judge = (inv) => engine.judge(MUSIC_KIND, inv);

module.exports = {
  REGISTRY_FILE, STATES, BLOCKING, RATCHETED, PROOF_FIELDS,
  invalidProofFields, readEvidence, TASL_FIELDS, hasCompleteTasl,
  takeInventory, judge,
};
