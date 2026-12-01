'use client';

/**
 * @fileoverview **«Φτιάξε ανάγλυφο από ΑΥΤΟ το αρχείο του φακέλου»** — το κανάλι από τη γραμμή του φακέλου προς τη θέση
 * «Ανάγλυφο» (ADR-866 §2.15 Φ3 · ADR-920 §14.14).
 * @related lib/state/createExternalStore (το ΕΝΑ pub/sub) · ./TerrainSurveyImportPanel (ο καταναλωτής: `loadFile`) ·
 *   components/owner-property/form/OwnerListingMediaSlots (ο παραλήπτης: η θέση «Ανάγλυφο») ·
 *   components/owner-property/form/use-dossier-relief-slot (ο αποστολέας: η γραμμή του τοπογραφικού DXF)
 * @module components/terrain/survey-import/terrain-source-request
 *
 * 🔑 **Κλειδί = ο φάκελος** (`dossierId`): τον ξέρουν και οι δύο άκρες — η γραμμή από τον φάκελο που αποδίδει, η θέση
 *   από το `property.dossierId`. Δύο φάκελοι στην ίδια οθόνη δεν μοιράζονται αίτημα.
 * 🔑 **Παραλήπτης πριν από κουμπί**: η γραμμή δείχνει την ενέργεια **μόνο** όταν μια θέση «Ανάγλυφο» έχει δηλωθεί για τον
 *   φάκελο. Έτσι το «ισχύει ανάγλυφο εδώ;» το απαντά **ένας** κριτής (ο καταχωρητής θέσεων, που αποφασίζει αν η θέση
 *   υπάρχει) — η γραμμή δεν ξαναρωτά `ownsItsGround`.
 * 🔑 **Το αίτημα περιμένει τον καταναλωτή**: το σώμα της θέσης είναι τεμπέλικη επιφάνεια· ένα αίτημα που φτάνει πριν
 *   φορτώσει μένει εδώ ως τη στιγμή που το παραλαμβάνει (`takeTerrainSourceRequest`) — κανένα χαμένο πάτημα.
 * 🔑 **Ταυτότητα ανά πάτημα** (`seq`): το ίδιο αρχείο δεύτερη φορά είναι **νέο** αίτημα (π.χ. μετά από «Άλλο αρχείο»).
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { createExternalStore } from '@/lib/state/createExternalStore';

/** Ένα αίτημα: ποιο αρχείο του φακέλου, και από πού διαβάζονται τα bytes του (ο φρουρούμενος proxy του κατόχου). */
export interface TerrainSourceRequest {
  readonly seq: number;
  readonly fileId: string;
  readonly fileName: string;
  readonly url: string;
}

interface ChannelState {
  /** Πόσες θέσεις «Ανάγλυφο» έχουν δηλωθεί ανά φάκελο (μέτρηση, όχι boolean: StrictMode προσαρτά δύο φορές). */
  readonly receivers: ReadonlyMap<string, number>;
  readonly requests: ReadonlyMap<string, TerrainSourceRequest>;
}

const EMPTY: ChannelState = { receivers: new Map(), requests: new Map() };
const channel = createExternalStore<ChannelState>(EMPTY);
let nextSeq = 0;

function withEntry<V>(map: ReadonlyMap<string, V>, key: string, value: V | undefined): ReadonlyMap<string, V> {
  const next = new Map(map);
  if (value === undefined) next.delete(key);
  else next.set(key, value);
  return next;
}

function registerReceiver(dossierId: string): () => void {
  const count = (channel.get().receivers.get(dossierId) ?? 0) + 1;
  channel.set({ ...channel.get(), receivers: withEntry(channel.get().receivers, dossierId, count) });
  return () => {
    const left = (channel.get().receivers.get(dossierId) ?? 1) - 1;
    channel.set({ ...channel.get(), receivers: withEntry(channel.get().receivers, dossierId, left > 0 ? left : undefined) });
  };
}

/** **Η θέση «Ανάγλυφο» δηλώνει ότι παραλαμβάνει** για αυτόν τον φάκελο, όσο είναι προσαρτημένη. */
export function useTerrainSourceReceiver(dossierId: string | null): void {
  useEffect(() => (dossierId === null ? undefined : registerReceiver(dossierId)), [dossierId]);
}

/** Υπάρχει θέση «Ανάγλυφο» που παραλαμβάνει για αυτόν τον φάκελο; */
export function useHasTerrainReceiver(dossierId: string): boolean {
  const snapshot = useCallback(() => channel.get().receivers.has(dossierId), [dossierId]);
  return useSyncExternalStore(channel.subscribe, snapshot, () => false);
}

/** **Στείλε το αρχείο** στη θέση «Ανάγλυφο» του φακέλου — αντικαθιστά κάθε αίτημα που δεν παραλήφθηκε ακόμη. */
export function requestTerrainFromDossierFile(dossierId: string, source: Omit<TerrainSourceRequest, 'seq'>): void {
  nextSeq += 1;
  channel.set({ ...channel.get(), requests: withEntry(channel.get().requests, dossierId, { ...source, seq: nextSeq }) });
}

/**
 * **Ειδοποίηση τη στιγμή του πατήματος** — συγχρονισμένα, πριν από οποιαδήποτε απόδοση. Για ό,τι πρέπει να συμβεί
 * ακόμη κι αν ο καταναλωτής παραλάβει (και σβήσει) το αίτημα στο ίδιο καρέ — π.χ. η κύλιση της θέσης (μετρημένο: με
 * effect πάνω στο `useTerrainSourceRequest` η κύλιση δεν έτρεχε αξιόπιστα, γιατί το σώμα-παιδί παραλάμβανε πρώτο).
 */
export function onTerrainSourceRequest(dossierId: string, listener: (request: TerrainSourceRequest) => void): () => void {
  let seen = channel.get().requests.get(dossierId)?.seq ?? null;
  return channel.subscribe(() => {
    const request = channel.get().requests.get(dossierId);
    if (request === undefined || request.seq === seen) return;
    seen = request.seq;
    listener(request);
  });
}

/** Το αίτημα που περιμένει για τον φάκελο — `null` όταν κανένα. */
export function useTerrainSourceRequest(dossierId: string | null): TerrainSourceRequest | null {
  const snapshot = useCallback(
    () => (dossierId === null ? null : channel.get().requests.get(dossierId) ?? null),
    [dossierId],
  );
  return useSyncExternalStore(channel.subscribe, snapshot, () => null);
}

/** **Παράλαβε** το αίτημα — σβήνεται μόνο αν είναι ακόμη το ίδιο (ένα νεότερο πάτημα δεν χάνεται). */
export function takeTerrainSourceRequest(dossierId: string, seq: number): void {
  if (channel.get().requests.get(dossierId)?.seq !== seq) return;
  channel.set({ ...channel.get(), requests: withEntry(channel.get().requests, dossierId, undefined) });
}

/** Μόνο για tests: καθαρό κανάλι. */
export function resetTerrainSourceChannel(): void {
  nextSeq = 0;
  channel.reset(EMPTY);
}
