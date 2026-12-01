'use client';

/**
 * @fileoverview **Η ΔΙΑΤΑΞΗ μιας γραμμής αρχείου της αγγελίας — δύο γραμμές, ο τίτλος πρώτος** (ADR-866 §2.13.3).
 * @related ADR-866 §2.12 · §2.13.3 · components/shared/TruncatedText
 * @module components/owner-property/form/OwnerPropertyFileRow
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΥΠΑΡΧΕΙ — ΜΕΤΡΗΜΕΝΟ, ΟΧΙ ΜΑΝΤΕΜΕΝΟ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Οι δύο γραμμές (φακέλου · παλιού `media[]`) έβαζαν **τα πάντα σε ΕΝΑ `flex-wrap`** με τίτλο `flex-1`
 * (= `flex: 1 1 0%`). Βάση `0` ⇒ ο τίτλος **δεν ζητά ποτέ χώρο**, άρα το `flex-wrap` δεν βρίσκει λόγο να
 * αναδιπλώσει: σε γραμμή 1422px τα σταθερά στοιχεία πήραν 1387px και ο τίτλος **34px** (χρειαζόταν 325).
 *
 * 🏆 Google Drive · Dropbox · Zillow (διαχείριση αγγελίας): **το όνομα ζει στη δική του γραμμή**, οι ενέργειες
 *    από κάτω. Ο τίτλος δεν διαγωνίζεται ποτέ με τα κουμπιά για πλάτος.
 *
 * 🔑 **Η διάταξη ζει ΜΙΑ φορά, εδώ** — οι δύο γραμμές δίνουν μόνο περιεχόμενο. Το λάθος ήταν **αντιγραμμένο** στα δύο
 *    αδέλφια· με κοινό κέλυφος δεν μπορεί να ξαναγεννηθεί στο ένα χωρίς το άλλο.
 *
 * 📐 Πάνω: τίτλος (`basis-48 grow`) + `meta` (είδος · προειδοποιήσεις). Η βάση **12rem** είναι ο λόγος ύπαρξης: το
 *    `flex-wrap` αναδιπλώνει το `meta` **κάτω από τον τίτλο** πριν ο τίτλος πέσει κάτω από 12rem· σε φαρδιά γραμμή ο
 *    τίτλος παίρνει όλο το υπόλοιπο (`grow`). Κάτω: οι ενέργειες, **κάτω από τον τίτλο, δίπλα στη μικρογραφία**.
 *    Τίποτα δεν κρύβεται, τίποτα δεν πάει σε μενού — όλες οι γραμμές ίδιο σχήμα, με ή χωρίς προειδοποίηση.
 * 🧱 Σημασιολογία: `<article>` = το αρχείο · `<header>` = όνομα και ταυτότητα · `<footer>` = οι ενέργειές του.
 */

import React from 'react';

import { TruncatedText } from '@/components/shared/TruncatedText';

interface OwnerPropertyFileRowProps {
  /** Η μικρογραφία — στήλη αριστερά, ύψος και των δύο γραμμών. */
  readonly thumbnail: React.ReactNode;
  readonly title: string;
  /** Δίπλα στον τίτλο: ετικέτα είδους, προειδοποίηση ανάλυσης. Αναδιπλώνεται κάτω από τον τίτλο όταν δεν χωρά. */
  readonly meta?: React.ReactNode;
  /** Η γραμμή ενεργειών — δημοσίευση, εστίαση, λεζάντα, «πρώτη». */
  readonly children: React.ReactNode;
}

export function OwnerPropertyFileRow({
  thumbnail,
  title,
  meta,
  children,
}: OwnerPropertyFileRowProps): React.ReactElement {
  return (
    <li className="flex items-start gap-x-3 border-b border-border py-2 text-sm text-foreground last:border-b-0">
      {thumbnail}
      <article className="flex min-w-0 flex-1 flex-col gap-y-1">
        <header className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <TruncatedText text={title} className="basis-48 grow" />
          {meta}
        </header>
        <footer className="flex flex-wrap items-center gap-x-3 gap-y-1">{children}</footer>
      </article>
    </li>
  );
}
