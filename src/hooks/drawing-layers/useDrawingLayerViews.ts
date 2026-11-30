/**
 * @fileoverview **Οι όψεις επιπέδων ενός σχεδίου για τον συνδεδεμένο άνθρωπο** — τελευταία ορατότητα + ονομασμένες όψεις,
 *   ζωντανά σε κάθε συσκευή (ADR-340). Χωρίς σύνδεση (δημόσια σελίδα) ⇒ μόνο για τη συνεδρία, χωρίς καμία γραφή.
 * @related services/drawing-layer-views/drawing-layer-views-transport (το ΜΟΝΟ σημείο Firestore) ·
 *   lib/drawing-layers/drawing-layer-views-model (σχήμα · όρια) · services/user-settings (ADR-341: ίδιο debounce 500ms)
 * @module hooks/drawing-layers/useDrawingLayerViews
 *
 * 🔑 **Αισιόδοξο**: το μάτι αλλάζει την οθόνη ΑΜΕΣΑ· η τρέχουσα ορατότητα γράφεται μετά από 500ms ηρεμίας (Google Docs
 *   autosave), και μια αλλαγή που εκκρεμεί **στέλνεται** (όχι χάνεται) όταν αλλάξει αρχείο ή κλείσει η προβολή.
 * 🔑 **Οι όψεις γράφονται αμέσως**: το Firestore δείχνει τη γραφή στο `onSnapshot` πριν απαντήσει ο server (latency
 *   compensation) — δεύτερη τοπική κατάσταση για αυτές θα ήταν δεύτερη αλήθεια.
 * 🔑 **Η ηχώ του server δεν «πατά» νεότερη τοπική αλλαγή**: η εκκρεμής τιμή μένει μέχρι να επιστρέψει ΙΔΙΑ.
 */

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuthOptional } from '@/auth/contexts/AuthContext';
import { createModuleLogger } from '@/lib/telemetry';
import { generateDrawingLayerViewId } from '@/services/enterprise-id.service';
import {
  EMPTY_DRAWING_LAYER_VIEWS, layerRefsSignature, normalizeViewName, parseDrawingLayerViews,
  DRAWING_LAYER_VIEWS_LIMITS, type DrawingLayerView, type DrawingLayerViewsState,
} from '@/lib/drawing-layers/drawing-layer-views-model';
import type { LayerRef } from '@/lib/drawing-layers/layer-visibility-state';
import type { DrawingLayerViewsTarget } from '@/services/drawing-layer-views/drawing-layer-views-transport';

const logger = createModuleLogger('useDrawingLayerViews');

/** Ίδιο με το `AUTOSAVE_DEBOUNCE_MS` του `UserSettingsRepository` (ADR-341). */
const CURRENT_SAVE_DEBOUNCE_MS = 500;

type Transport = typeof import('@/services/drawing-layer-views/drawing-layer-views-transport');
/** Δυναμικά: ο ανώνυμος επισκέπτης της δημόσιας σελίδας δεν κατεβάζει ποτέ κώδικα Firestore για αυτό. */
const loadTransport = (): Promise<Transport> => import('@/services/drawing-layer-views/drawing-layer-views-transport');

export interface DrawingLayerViewsApi {
  /** `true` ⇔ συνδεδεμένος: οι επιλογές τον ακολουθούν σε κάθε συσκευή. */
  readonly persistent: boolean;
  /**
   * `true` ⇔ το `current` είναι η ΑΠΑΝΤΗΣΗ για αυτό το αρχείο (ήρθε το πρώτο στιγμιότυπο, ή απέτυχε, ή δεν υπάρχει
   * σύνδεση) — όχι η κενή προεπιλογή όσο περιμένουμε. Ο καμβάς το περιμένει πριν το πρώτο καρέ.
   */
  readonly ready: boolean;
  /** Τα κρυφά επίπεδα — `null` = η κατάσταση του εγγράφου. */
  readonly current: readonly LayerRef[] | null;
  readonly views: readonly DrawingLayerView[];
  setCurrent(hidden: readonly LayerRef[] | null): void;
  /** Νέα όψη με το `hidden` — το id της, ή `null` (κενό όνομα · όριο όψεων). */
  saveView(name: string, hidden: readonly LayerRef[]): string | null;
  renameView(id: string, name: string): void;
  deleteView(id: string): void;
}

interface Pending {
  readonly target: DrawingLayerViewsTarget;
  readonly hidden: readonly LayerRef[] | null;
}

const report = (action: string) => (error: unknown) => logger.warn('Drawing layer views write failed', {
  action, error: String(error),
});

/** Η ζωντανή κατάσταση του εγγράφου του `target` — ή η κενή, όσο δεν υπάρχει στόχος. */
function useServerViews(target: DrawingLayerViewsTarget | null): { value: DrawingLayerViewsState; ready: boolean } {
  const [state, setState] = useState<{ key: string; value: DrawingLayerViewsState } | null>(null);
  const key = target ? `${target.uid}\u0000${target.fileId}` : null;
  useEffect(() => {
    if (!target || key === null) return;
    let stop: (() => void) | null = null;
    let live = true;
    void loadTransport().then((transport) => {
      if (!live) return;
      stop = transport.subscribeLayerViews(
        target,
        (raw) => setState({ key, value: parseDrawingLayerViews(raw) }),
        (error) => {
          logger.warn('Drawing layer views subscription failed', { error: error.message });
          // Αποτυχία = απάντηση («δεν ξέρουμε τίποτα» ⇒ το έγγραφο): ο καμβάς δεν μένει να περιμένει.
          setState((prev) => (prev?.key === key ? prev : { key, value: EMPTY_DRAWING_LAYER_VIEWS }));
        },
      );
    });
    return () => { live = false; stop?.(); };
    // Το `key` ΕΙΝΑΙ ο στόχος (uid + fileId): νέο αντικείμενο με ίδιο περιεχόμενο δεν ξαναστήνει τη συνδρομή.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const mine = state !== null && state.key === key;
  return { value: mine ? state.value : EMPTY_DRAWING_LAYER_VIEWS, ready: mine };
}

/** Η τρέχουσα ορατότητα: αισιόδοξη τοπικά, γραμμένη μετά από ηρεμία, ποτέ χαμένη σε αλλαγή αρχείου. */
function useDebouncedCurrent(target: DrawingLayerViewsTarget | null, serverCurrent: readonly LayerRef[] | null) {
  const [pending, setPending] = useState<Pending | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queued = useRef<Pending | null>(null);

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const next = queued.current;
    queued.current = null;
    if (next) void loadTransport().then((t) => t.writeCurrentLayers(next.target, next.hidden)).catch(report('current'));
  }, []);

  // Αλλαγή αρχείου / unmount ⇒ η εκκρεμής αλλαγή του προηγούμενου ΣΤΕΛΝΕΤΑΙ τώρα.
  useEffect(() => flush, [target?.uid, target?.fileId, flush]);

  // Η ηχώ του server έφερε ΤΗΝ ΙΔΙΑ τιμή ⇒ η αισιόδοξη δεν χρειάζεται πια.
  const echoed = pending !== null && layerRefsSignature(pending.hidden) === layerRefsSignature(serverCurrent);
  useEffect(() => { if (echoed && queued.current === null) setPending(null); }, [echoed]);

  const set = useCallback((hidden: readonly LayerRef[] | null) => {
    if (!target) return;
    const next = { target, hidden };
    setPending(next);
    queued.current = next;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, CURRENT_SAVE_DEBOUNCE_MS);
  }, [target, flush]);

  const mine = pending !== null && pending.target.uid === target?.uid && pending.target.fileId === target?.fileId;
  return { current: mine ? pending.hidden : serverCurrent, set };
}

/** Οι όψεις χωρίς σύνδεση: μόνο για τη συνεδρία, ανά αρχείο. */
function useSessionViews(fileId: string | null) {
  const [byFile, setByFile] = useState<ReadonlyMap<string, DrawingLayerViewsState>>(new Map());
  const state = (fileId && byFile.get(fileId)) || EMPTY_DRAWING_LAYER_VIEWS;
  const update = useCallback((change: (prev: DrawingLayerViewsState) => DrawingLayerViewsState) => {
    if (!fileId) return;
    setByFile((prev) => new Map(prev).set(fileId, change(prev.get(fileId) ?? EMPTY_DRAWING_LAYER_VIEWS)));
  }, [fileId]);
  return { state, update };
}

function newView(name: string, hidden: readonly LayerRef[]): DrawingLayerView {
  const now = Date.now();
  return { id: generateDrawingLayerViewId(), name, hidden: [...hidden], createdAt: now, updatedAt: now };
}

export function useDrawingLayerViews(fileId: string | null): DrawingLayerViewsApi {
  const auth = useAuthOptional();
  const uid = auth?.user?.uid ?? null;
  // ΕΝΑ αντικείμενο ανά (χρήστη, αρχείο): σταθερή ταυτότητα ⇒ σταθερές πράξεις για όποιον τις κρατά σε memo.
  const target = useMemo(() => (uid && fileId ? { uid, fileId } : null), [uid, fileId]);
  const { value: server, ready: serverReady } = useServerViews(target);
  const remote = useDebouncedCurrent(target, server.current);
  const session = useSessionViews(target ? null : fileId);
  const { update: updateSession } = session;
  const { set: setRemote } = remote;
  const views = target ? server.views : session.state.views;

  const saveView = useCallback((name: string, hidden: readonly LayerRef[]): string | null => {
    const clean = normalizeViewName(name);
    if (!clean || views.length >= DRAWING_LAYER_VIEWS_LIMITS.maxViews) return null;
    const view = newView(clean, hidden);
    if (target) void loadTransport().then((t) => t.writeLayerView(target, view)).catch(report('saveView'));
    else updateSession((prev) => ({ ...prev, views: [...prev.views, view] }));
    return view.id;
  }, [target, views.length, updateSession]);

  const renameView = useCallback((id: string, name: string) => {
    const clean = normalizeViewName(name);
    const view = views.find((candidate) => candidate.id === id);
    if (!clean || !view) return;
    const renamed = { ...view, name: clean, updatedAt: Date.now() };
    if (target) void loadTransport().then((t) => t.writeLayerView(target, renamed)).catch(report('renameView'));
    else updateSession((prev) => ({ ...prev, views: prev.views.map((v) => (v.id === id ? renamed : v)) }));
  }, [target, views, updateSession]);

  const deleteView = useCallback((id: string) => {
    if (target) void loadTransport().then((t) => t.deleteLayerView(target, id)).catch(report('deleteView'));
    else updateSession((prev) => ({ ...prev, views: prev.views.filter((v) => v.id !== id) }));
  }, [target, updateSession]);

  const setCurrent = useCallback((hidden: readonly LayerRef[] | null) => {
    if (target) setRemote(hidden);
    else updateSession((prev) => ({ ...prev, current: hidden }));
  }, [target, setRemote, updateSession]);

  return {
    persistent: target !== null,
    ready: target === null || serverReady,
    current: target ? remote.current : session.state.current,
    views, setCurrent, saveView, renameView, deleteView,
  };
}
