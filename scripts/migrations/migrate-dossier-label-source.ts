/**
 * =============================================================================
 * ΜΕΤΑΠΤΩΣΗ — η προέλευση του ονόματος κάθε φακέλου ακινήτου (ADR-866 §2.11.8)
 * =============================================================================
 *
 * **Γιατί**: ως τις 2026-11-30 το όνομα του φακέλου πάγωνε στη γέννηση. Η φόρμα αγγελίας τον γεννά στο πρώτο ανέβασμα,
 * πριν γραφτεί τίτλος ⇒ 3/3 φάκελοι έμειναν «Ακίνητο χωρίς όνομα» (π.χ. `pdos_f16d8eba…`). Πλέον ο φάκελος ακολουθεί
 * τον τίτλο της αγγελίας **μέχρι** να τον μετονομάσει άνθρωπος (`labelSource`).
 *
 * 🔑 **Δεν είναι προϋπόθεση του deploy**: χωρίς `labelSource` ο αναγνώστης λέει `human` (ασφαλές — τίποτα δεν
 * μετονομάζεται). Η μετάπτωση απλώς δίνει την αληθινή προέλευση, και στους placeholder με αγγελία τον τίτλο της.
 *
 * ┌─ ΣΥΜΒΟΛΑΙΟ ────────────────────────────────────────────────────────────────┐
 * │ 🔒 Η απόφαση ΔΕΝ γράφεται εδώ: ο ΕΝΑΣ `planDossierLabelSource` (jest).     │
 * │ 🔒 Γράφει ΜΟΝΟ `labelSource` (+ `label`/`updatedAt` όταν αλλάζει όνομα).    │
 * │ 🔒 Ιδεμποτική: ξανα-κρίση ΜΕΣΑ στη συναλλαγή· δεύτερο τρέξιμο = 0 γραφές.  │
 * │ 🔒 Ίχνος `updated` στο προσωπικό βιβλίο ΜΟΝΟ όταν άλλαξε όνομα (ADR-195).  │
 * │ ⛔ Τρέχει με --apply ΜΟΝΟ με ρητή εντολή Giorgio.                          │
 * └────────────────────────────────────────────────────────────────────────────┘
 *
 * USAGE:
 * ```bash
 * npm run migrate:dossier-label-source               # ξηρό: τι θα γραφτεί
 * npm run migrate:dossier-label-source -- --apply    # γραφή
 * ```
 */

import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';

import { COLLECTIONS } from '@/config/firestore-collections';
import elMarket from '@/i18n/locales/el/property-market.json';
import enMarket from '@/i18n/locales/en/property-market.json';
import { nowISO } from '@/lib/date-local';
import { planDossierLabelSource } from '@/lib/property-dossier/plan-dossier-label-source';
import { propertyDossierFromDocument } from '@/lib/property-dossier/property-dossier-from-document';
import { recordPropertyDossierWrite } from '@/services/property-dossier/property-dossier-audit';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const admin = require('firebase-admin');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { initAdminApp } = require('../_shared/firebaseAdminOps');

const APPLY = process.argv.slice(2).includes('--apply');

/** Το προεπιλεγμένο όνομα σε ΚΑΘΕ γλώσσα — ο φάκελος κρατά το κείμενο της γλώσσας του ανθρώπου που τον γέννησε. */
const PLACEHOLDERS: ReadonlySet<string> = new Set([
  elMarket.offer.media.dossier.untitled,
  enMarket.offer.media.dossier.untitled,
]);

/** Φάκελος → τίτλος της αγγελίας που τον δηλώνει (η πιο πρόσφατη, αν είναι πολλές). */
async function listingTitlesByDossier(db: AdminFirestore): Promise<ReadonlyMap<string, string>> {
  const snapshot = await db.collection(COLLECTIONS.OWNER_PROPERTIES).get();
  const latest = new Map<string, { readonly title: string; readonly at: string }>();
  for (const doc of snapshot.docs) {
    const { dossierId, title, updatedAt } = doc.data() as { dossierId?: unknown; title?: unknown; updatedAt?: unknown };
    if (typeof dossierId !== 'string' || typeof title !== 'string') continue;
    const at = typeof updatedAt === 'string' ? updatedAt : '';
    const seen = latest.get(dossierId);
    if (seen === undefined || at > seen.at) latest.set(dossierId, { title, at });
  }
  return new Map([...latest].map(([id, { title }]) => [id, title]));
}

/** Ξανα-κρίνει μέσα στη συναλλαγή και γράφει· ίχνος μόνο όταν άλλαξε το όνομα. */
async function applyOne(db: AdminFirestore, id: string, listingTitle: string | null): Promise<void> {
  const ref = db.collection(COLLECTIONS.PROPERTY_DOSSIERS).doc(id);
  const changed = await db.runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data() ?? {};
    const planned = planDossierLabelSource(data, listingTitle, PLACEHOLDERS);
    if (planned.kind === 'noop') return null;
    const renamed = planned.fields.label !== undefined;
    tx.update(ref, renamed ? { ...planned.fields, updatedAt: nowISO() } : { ...planned.fields });
    return renamed ? propertyDossierFromDocument(data, id) : null;
  });
  if (changed === null) return;
  const after = propertyDossierFromDocument((await ref.get()).data(), id);
  if (after !== null) await recordPropertyDossierWrite(after, { performedBy: after.userId, before: changed });
}

async function main(): Promise<void> {
  const { db, projectId } = initAdminApp(admin) as { db: AdminFirestore; projectId: string };
  console.log(`\n🗂️  Προέλευση ονόματος φακέλων — ADR-866 §2.11.8`);
  console.log(`   έργο: ${projectId} · τρόπος: ${APPLY ? '✍️  ΓΡΑΦΗ (--apply)' : '👁️  ΞΗΡΟ ΤΡΕΞΙΜΟ'}`);

  const titles = await listingTitlesByDossier(db);
  const snapshot = await db.collection(COLLECTIONS.PROPERTY_DOSSIERS).get();
  const tally = new Map<string, number>();
  for (const doc of snapshot.docs) {
    const listingTitle = titles.get(doc.id) ?? null;
    const planned = planDossierLabelSource(doc.data(), listingTitle, PLACEHOLDERS);
    if (planned.kind === 'noop') continue;
    tally.set(planned.why, (tally.get(planned.why) ?? 0) + 1);
    // ⚠️ Μόνο ταυτότητα + απόφαση στο log — κανένα όνομα: τα ονόματα φακέλων είναι δεδομένα ανθρώπων.
    console.log(`   ${doc.id}: ${planned.why} → ${planned.fields.labelSource}`);
    if (APPLY) await applyOne(db, doc.id, listingTitle);
  }
  console.log(`   φάκελοι: ${snapshot.size} · ${JSON.stringify(Object.fromEntries(tally))}`);
  if (!APPLY) console.log('\n   (χωρίς γραφή — το --apply τρέχει ΜΟΝΟ με εντολή Giorgio)');
  process.exit(0);
}

void main();
