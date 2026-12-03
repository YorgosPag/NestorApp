'use client';

/**
 * @fileoverview **Κεφαλίδα με την ταυτότητα ενός ακινήτου** — μικρογραφία στα αριστερά, ό,τι δώσει ο καταναλωτής στα δεξιά
 *   (όνομα · σύνοψη), και ανάμεσα η γραμμή «τύπος · εμβαδόν · όροφος». Πρώτος καταναλωτής: η κεφαλίδα ομάδας ακινήτου
 *   των «Λήξεων εγγράφων» (ADR-915 §41.5 · ADR-958 §3.5).
 * @related PropertyPreviewHeaderParts.tsx · PropertyHoverPreview.tsx (το ίδιο ιδίωμα δυναμικού συνόρου)
 * @module components/properties/preview/PropertyPreviewHeader
 *
 * 🏆 **Όπως Linear/Gmail «Group by», και πάνω από αυτούς**: η εικόνα του ακινήτου **μία φορά**, στην κεφαλίδα της ομάδας —
 *   όχι σε κάθε γραμμή (ίδια εικόνα πέντε φορές = θόρυβος). Στην αφή, όπου δεν υπάρχει hover (ADR-958 §2), η κεφαλίδα
 *   είναι η προεπισκόπηση.
 * 🔑 **Δυναμικό σύνορο** (`next/dynamic`), όπως η κάρτα hover: ο κώδικας, τα δεδομένα και το λεξιλόγιο ακινήτων **δεν**
 *   μπαίνουν στη στατική κλειστότητα της σελίδας-ξενιστή (ADR-744 §15 · CHECK 3.34)· τα δύο κομμάτια ζουν στο ΙΔΙΟ chunk.
 * 🔑 **Μόνο κοντά στην οθόνη** (`useNearViewport`, μανδαλωμένο): 40 ομάδες σε μια λίστα δεν σημαίνουν 40 φορτώσεις — όσες
 *   φτάνουν κοντά στην οθόνη μαζί, φεύγουν μαζί σε ΕΝΑ αίτημα.
 * 🔑 Το κέλυφος κρατά **σταθερό** πλαίσιο μικρογραφίας πριν φορτώσει οτιδήποτε — καμία μετατόπιση διάταξης.
 */

import React from 'react';
import dynamic from 'next/dynamic';

import { useNearViewport } from '@/hooks/useNearViewport';
import { LISTING_CARD_ASPECT_CLASS } from '@/components/search-results/listing-card-frame';

/**
 * Το πλάτος της μικρογραφίας — ⚠️ **ίδιο** με το `THUMB_SIZES` των κομματιών (5rem · 7rem από `sm`). Στατικό literal: το
 * Tailwind διαβάζει το αρχείο, δεν το εκτελεί.
 */
const THUMB_WIDTH_CLASS = 'w-20 shrink-0 sm:w-28';

/** Ο ΕΝΑΣ φορτωτής του chunk — και τα δύο κομμάτια ζητούν το ίδιο. */
const loadParts = () => import('./PropertyPreviewHeaderParts');

/** Όσο κατεβαίνει το chunk: το ΙΔΙΟ πλαίσιο, χωρίς περιεχόμενο. */
function ThumbFrame(): React.ReactElement {
  return <span aria-hidden="true" className={`${LISTING_CARD_ASPECT_CLASS} block w-full rounded-md bg-muted`} />;
}

const PreviewThumbnail = dynamic(() => loadParts().then((module) => module.PreviewThumbnail), {
  ssr: false,
  loading: ThumbFrame,
});
const PreviewDetailsLine = dynamic(() => loadParts().then((module) => module.PreviewDetailsLine), { ssr: false });

interface PropertyPreviewHeaderProps {
  /** `prop_*` ή `ownp_*` — η πόρτα της προεπισκόπησης κρίνει κηδεμονία και για τα δύο. */
  readonly propertyId: string;
  /** Η επικεφαλίδα (όνομα ακινήτου, συνήθως `h2`/`h3` με σύνδεσμο) — πρώτη στη στήλη κειμένου. */
  readonly heading: React.ReactNode;
  /** Ό,τι ακολουθεί τη γραμμή στοιχείων (π.χ. σύνοψη εγγράφων). */
  readonly children?: React.ReactNode;
  /** Χειριστήριο στα δεξιά (π.χ. σύμπτυξη ομάδας). */
  readonly trailing?: React.ReactNode;
}

export function PropertyPreviewHeader({ propertyId, heading, children, trailing }: PropertyPreviewHeaderProps): React.ReactElement {
  const [ref, near] = useNearViewport<HTMLElement>();
  return (
    <header ref={ref} className="flex items-start gap-3">
      {/* Θήκη πλάτους, όχι `figure`: το εξώφυλλο/ο χάρτης είναι ήδη `figure` — όχι φωλιασμένα. */}
      <span className={`block ${THUMB_WIDTH_CLASS}`}>
        {near ? <PreviewThumbnail propertyId={propertyId} /> : <ThumbFrame />}
      </span>
      <section className="flex min-w-0 flex-1 flex-col gap-1">
        {heading}
        {near ? <PreviewDetailsLine propertyId={propertyId} /> : null}
        {children}
      </section>
      {trailing}
    </header>
  );
}
