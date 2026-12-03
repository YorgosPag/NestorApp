'use client';

/**
 * @fileoverview **ΤΙ ΛΕΙΠΕΙ — ΟΛΑ ΜΑΖΙ** (Α14 §17.2), για κάθε φόρμα του ADR-777.
 * @related ADR-777 §7 (Α9 · Α14) · lib/forms/draft-validation.ts · CLAUDE.md N.18
 * @module components/shared/forms/FormIssues
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΤΡΕΙΣ ΟΜΑΔΕΣ, ΓΙΑΤΙ ΕΧΟΥΝ ΤΡΕΙΣ ΔΙΑΦΟΡΕΤΙΚΕΣ ΘΕΡΑΠΕΙΕΣ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * | Ομάδα | Τι λέει στον άνθρωπο |
 * |---|---|
 * | `blockers` | *«λείπει βήμα»* — π.χ. πάτησε «Εντοπισμός». **Δεν είναι άκυρο· δεν είναι ακόμη.** |
 * | `violations` | *«αντιφάσκεις»* — το «έως» πριν το «από», πώληση χωρίς τιμή. **Υπάρχει και είναι λάθος.** |
 * | `malformed` | *«αυτό δεν είναι αριθμός»* — σπάνιο, αλλά δεν σιωπά |
 *
 * Ένα κοινό «η φόρμα δεν είναι έγκυρη» θα τον έστελνε να **ψάξει** — που είναι
 * ακριβώς το φράγμα που η **Α14** δεσμεύτηκε να μη στήσει.
 *
 * ⚠️ **`aria-live="polite"`**: η λίστα αλλάζει καθώς πληκτρολογεί ο άνθρωπος, χωρίς
 * κανένα γεγονός εστίασης. Χωρίς την ανακοίνωση, ο χρήστης αναγνώστη οθόνης θα
 * μάθαινε ότι κάτι λείπει **μόνο** πατώντας ένα κουμπί που δεν αντιδρά.
 *
 * 🔴 **Εξήχθη (ADR-777 Α14, 2026-08-11)**: η φόρμα προσφοράς εμφανίζει τις **ίδιες
 * τρεις** ομάδες με άλλα κλειδιά. Δεύτερη γραφή θα ήταν κλώνος που μπλοκάρει το
 * **CHECK 3.28**, και —χειρότερα— θα απέκλινε στην προσβασιμότητα: η μία λίστα θα
 * ανακοίνωνε και η άλλη όχι, και **και οι δύο θα «δούλευαν»**.
 *
 * 🔑 **Κάθε έλλειψη ΟΔΗΓΕΙ στο πεδίο της — όταν ο καλών ξέρει πού είναι** (ADR-959 §4.3, GOV.UK «Error summary»):
 * με `locate`, η γραμμή γίνεται κουμπί που ανοίγει το βήμα και εστιάζει το πεδίο. Χωρίς `locate` (ή όταν η έλλειψη
 * δεν ανήκει σε πεδίο — π.χ. «συνδέσου»), μένει κείμενο, όπως πριν. Κουμπί και όχι `<a href="#…">`: το πεδίο μπορεί
 * να ζει σε **κρυμμένο** βήμα, που πρέπει πρώτα να ανοίξει — η άγκυρα θα έδειχνε σε κάτι αόρατο.
 */

import React from 'react';

import { SectionFrame } from '@/components/ui/section-frame';
import type { DraftFormValidation } from '@/lib/forms/draft-validation';
import type { DraftFormText } from '@/lib/forms/draft-form-labels';

/**
 * **Οι κωδικοί γίνονται λέξεις — αλλά ΟΧΙ εδώ** (N.11).
 *
 * 🔴 **ΤΟ `keyBase` ΚΑΤΑΡΓΗΘΗΚΕ (2026-08-29).** Ήταν `string` prop από το οποίο
 * χτίζονταν τρία κλειδιά — δηλαδή **άλυτο στατικά**, με `dynamicKeyPolicy` που
 * δήλωνε **και** `demand.*` **και** `offer.*` σε αυτό το **κοινό** αρχείο. Αποτέλεσμα:
 * κάθε διαδρομή με φόρμα κουβαλούσε **και τα δύο** λεξιλόγια *(μετρημένο: 6.072
 * περιττά bytes)*, και **καμία πύλη i18n δεν έβλεπε τα κλειδιά** — ούτε η CHECK 3.8.
 *
 * ⇒ Πλέον δέχεται **έτοιμο κείμενο** από τον μεταφραστή **της βάσης του**. Δες το
 * πλήρες σκεπτικό και τις δύο πηγές της πρακτικής στο `lib/forms/draft-form-labels.ts`.
 *
 * ⚠️ **Καμία κλήση `t()` σε αυτό το αρχείο** — και είναι το ζητούμενο, όχι σύμπτωση.
 */
/** «Πήγαινε εκεί» για μία έλλειψη· `null` ⇒ η έλλειψη δεν ανήκει σε σημείο της φόρμας (μένει κείμενο). */
export type LocateFormIssue = (issue: string) => (() => void) | null;

interface IssueItem {
  readonly issue: string;
  readonly message: string;
}

export function FormIssues<TDraft, TBlocker extends string, TViolation extends string>({
  validation,
  text,
  locate,
}: {
  validation: DraftFormValidation<TDraft, TBlocker, TViolation>;
  text: DraftFormText<TBlocker, TViolation>;
  /** Προαιρετικό (ADR-959 §4.3): κάθε έλλειψη με σημείο γίνεται κουμπί προς αυτό. */
  locate?: LocateFormIssue;
}): React.ReactElement | null {
  if (validation.kind === 'ready') return null;

  const items: readonly IssueItem[] = [
    ...validation.blockers.map((issue) => ({ issue, message: text(issue) })),
    ...validation.violations.map((issue) => ({ issue, message: text(issue) })),
    // Τα `malformed` είναι **ονόματα πεδίων**, όχι μηνύματα: εμφανίζονται μόνο όταν
    // το σχήμα δεν διαβάζεται καθόλου, κατάσταση που η ίδια η φόρμα κάνει σχεδόν
    // αδύνατη (τα αριθμητικά πεδία είναι `type="number"` και ελεγχόμενα).
    ...validation.malformed.map((issue) => ({ issue, message: issue })),
  ];

  if (items.length === 0) return null;

  return (
    <SectionFrame title={text('issuesHeading')} headingLevel="h2" titleSize="sm" gap={2} aria-live="polite">
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-foreground">
        {items.map(({ issue, message }) => (
          <li key={issue}>
            <IssueLine message={message} go={locate?.(issue) ?? null} />
          </li>
        ))}
      </ul>
    </SectionFrame>
  );
}

function IssueLine({ message, go }: { readonly message: string; readonly go: (() => void) | null }): React.ReactElement {
  if (go === null) return <>{message}</>;
  return (
    <button type="button" onClick={go} className="text-left underline underline-offset-2">
      {message}
    </button>
  );
}
