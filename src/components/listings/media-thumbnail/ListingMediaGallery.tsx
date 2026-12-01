'use client';

/**
 * @fileoverview **Η ΣΥΛΛΟΓΗ των μικρογραφιών μιας λίστας — ΕΝΑΣ θεατής, πλοήγηση στα διπλανά** (ADR-866 §2.14).
 * @related ListingMediaThumbnail.tsx (δηλώνεται εδώ) · ListingMediaLightbox.tsx (ο θεατής) ·
 *   shared/media/lightbox-navigation (το βήμα)
 * @module components/listings/media-thumbnail/ListingMediaGallery
 *
 * 🏆 Google Drive · Google Photos · Zillow: κλικ σε μικρογραφία ⇒ θεατής με «προηγ./επόμ.» στα αρχεία **της ίδιας
 *    ομάδας**, και στο κλείσιμο η λίστα σε αφήνει **στο αρχείο που είδες τελευταίο**, όχι σε εκείνο που άνοιξες.
 *
 * 🔑 **Η σειρά = η σειρά της ΟΘΟΝΗΣ, μετρημένη από το DOM** (`compareDocumentPosition`), όχι δεύτερη λίστα που
 *    συντηρεί ο καλών. Η λίστα έχει ήδη δικούς της κανόνες σειράς (δηλωμένα πρώτα · σχέδια που δεν πηδούν στο τικ,
 *    ADR-897 §3.10)· μια παράλληλη λίστα θα μπορούσε να **διαφωνήσει** μαζί τους. Έτσι το «επόμενο» είναι ΠΑΝΤΑ ό,τι
 *    βλέπει ο άνθρωπος από κάτω.
 * 🔑 **Ομάδα = `kind`** της μικρογραφίας (`photo` · `drawing`): κατόψεις με κατόψεις, φωτογραφίες με φωτογραφίες
 *    (Zillow). Ένας πάροχος ανά οθόνη αρκεί — ο καλών **δεν** χωρίζει τίποτα.
 * ♿ Κλείσιμο ⇒ εστίαση στο κουμπί της μικρογραφίας του **τρέχοντος** αρχείου και κύλιση ώστε να φαίνεται
 *    (`block: 'nearest'` — καμία κύλιση αν ήδη φαίνεται). Χάθηκε η γραμμή ⇒ η κεντρική επαναφορά του διαλόγου.
 * ⚠️ Εκτός παρόχου, η μικρογραφία ανοίγει μόνη της, ένα αρχείο — ίδια με πριν.
 */

import React from 'react';

import type { FileRecord } from '@/types/file-record';

import { ListingMediaLightbox } from './ListingMediaLightbox';
import type { ListingMediaSubject } from './listing-media-subject';
import type { ListingMediaThumbnailKind } from './ListingMediaThumbnail';

/** Ό,τι δηλώνει μια μικρογραφία στη συλλογή — ό,τι χρειάζεται ο θεατής, και το κουμπί της για τη σειρά/εστίαση. */
export interface ListingMediaGalleryEntry {
  /** Η ομάδα πλοήγησης **είναι** το `kind` της μικρογραφίας — μία λέξη, όχι δεύτερη. */
  readonly group: ListingMediaThumbnailKind;
  readonly subject: ListingMediaSubject;
  readonly displayName: string;
  readonly record: FileRecord | null;
  readonly element: HTMLElement | null;
}

interface ListingMediaGalleryApi {
  /** Δήλωση/ανανέωση· επιστρέφει την αποδήλωση. */
  readonly register: (id: string, entry: ListingMediaGalleryEntry) => () => void;
  readonly open: (id: string) => void;
}

const GalleryContext = React.createContext<ListingMediaGalleryApi | null>(null);

/** `null` ⇒ καμία συλλογή γύρω — η μικρογραφία ανοίγει μόνη της. */
export function useListingMediaGallery(): ListingMediaGalleryApi | null {
  return React.useContext(GalleryContext);
}

/**
 * **Τα αρχεία της ομάδας με τη σειρά της οθόνης** — καθαρή συνάρτηση. Χωρίς στοιχείο στο DOM ⇒ στο τέλος
 * (σταθερή ταξινόμηση: κρατά τη σειρά δήλωσης μεταξύ τους).
 */
export function galleryOrderOf(
  entries: ReadonlyMap<string, ListingMediaGalleryEntry>,
  group: ListingMediaThumbnailKind,
): readonly string[] {
  const members = [...entries].filter(([, entry]) => entry.group === group);
  return members
    .sort(([, a], [, b]) => {
      if (a.element === null || b.element === null) return (a.element === null ? 1 : 0) - (b.element === null ? 1 : 0);
      if (a.element === b.element) return 0;
      return a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    })
    .map(([id]) => id);
}

/** Ο προηγούμενος και ο επόμενος της ομάδας (όσοι υπάρχουν) — για προφόρτωση. */
function neighborSubjectsOf(
  entries: ReadonlyMap<string, ListingMediaGalleryEntry>,
  order: readonly string[],
  index: number,
): readonly ListingMediaSubject[] {
  return [order[index - 1], order[index + 1]].flatMap((id) => {
    const entry = id === undefined ? undefined : entries.get(id);
    return entry === undefined ? [] : [entry.subject];
  });
}

export function ListingMediaGallery({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  const entries = React.useRef(new Map<string, ListingMediaGalleryEntry>());
  const [openId, setOpenId] = React.useState<string | null>(null);

  const api = React.useMemo<ListingMediaGalleryApi>(() => ({
    register: (id, entry) => {
      entries.current.set(id, entry);
      return () => { entries.current.delete(id); };
    },
    open: setOpenId,
  }), []);

  const current = openId !== null ? entries.current.get(openId) : undefined;
  const order = current !== undefined ? galleryOrderOf(entries.current, current.group) : [];
  const index = openId !== null ? order.indexOf(openId) : -1;

  /** ♿ Στο κλείσιμο, η εστίαση πάει στη μικρογραφία του αρχείου που φαινόταν **τελευταίο**. */
  const handleCloseAutoFocus = (event: Event) => {
    const element = current?.element;
    if (element === null || element === undefined || !element.isConnected) return;
    event.preventDefault();
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: 'nearest' });
  };

  return (
    <GalleryContext.Provider value={api}>
      {children}
      {current !== undefined && (
        <ListingMediaLightbox
          open
          onOpenChange={(next) => { if (!next) setOpenId(null); }}
          subject={current.subject}
          displayName={current.displayName}
          record={current.record}
          navigation={index < 0 ? undefined : {
            index,
            total: order.length,
            onNavigate: (next) => { const id = order[next]; if (id !== undefined) setOpenId(id); },
            neighbors: neighborSubjectsOf(entries.current, order, index),
          }}
          onCloseAutoFocus={handleCloseAutoFocus}
        />
      )}
    </GalleryContext.Provider>
  );
}
