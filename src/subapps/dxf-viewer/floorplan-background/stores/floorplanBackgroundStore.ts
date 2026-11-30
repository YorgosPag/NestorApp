import { create } from 'zustand';
import { subscribeWithSelector, devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import type {
  FloorplanBackground,
  ProviderSource,
  ProviderId,
  BackgroundTransform,
  NaturalBounds,
  ProviderMetadata,
  CalibrationData,
  Point2D,
} from '../providers/types';
import { DEFAULT_BACKGROUND_TRANSFORM } from '../providers/types';
import { getProvider } from '../providers/provider-registry';
import type { IFloorplanBackgroundProvider } from '../providers/IFloorplanBackgroundProvider';
import { generateFloorplanBackgroundId } from '@/services/enterprise-id.service';
import { clamp01 } from '../../utils/scalar-math';
import { pageScaleOf, type FileMeasurementScale, type PageMeasurementScale } from '@/lib/files/measurement-scale';
import { BACKGROUND_SCALE_PAGE } from '../geometry/background-file-scale';

// ── Slot: per-floor state (no provider — class instances live outside immer) ──

export interface FloorSlot {
  background: FloorplanBackground | null;
  isLoading: boolean;
  error: string | null;
  /**
   * ADR-340 §3.13 Β — η κλίμακα του ΑΡΧΕΙΟΥ του υποβάθρου (η ΜΙΑ αλήθεια, `FileRecord.measurementScale`, με την
   * αναθεώρησή της για το CAS της αναίρεσης), όπως την έστειλε ο server. **Προβολή**, όχι πεδίο του υποβάθρου.
   */
  fileScale: FileMeasurementScale | null;
}

// ── Replace request: emitted when a floor already has a background ─────────────

export interface PendingReplaceRequest {
  floorId: string;
  source: ProviderSource;
  providerId: ProviderId;
}

// ── Calibration session: active while the user picks reference points ────────────

/** Πόσα σημεία ζητά το τρέχον βήμα: 2 = μία αναφορά (A, B), 4 = και δεύτερη (C, D). */
export type CalibrationPointTarget = 2 | 4;

/**
 * ADR-929 Φ5.2 — τα σημεία είναι σε συντεταγμένες **σκηνής**, ήδη με OSNAP από τον κεντρικό αγωγό
 * κλικ (`canvas-click-calibration.ts`). Πριν ήταν pixel οθόνης: ένα pan/zoom ανάμεσα στο A και στο B
 * άλλαζε σιωπηλά τη μέτρηση.
 */
export interface CalibrationSession {
  floorId: string;
  points: Point2D[];
  target: CalibrationPointTarget;
}

/** Οι ετικέτες των σημείων με τη σειρά των κλικ — σύμβολα του καμβά, όχι λέξεις (ίδια σε κάθε γλώσσα). */
export const CALIBRATION_POINT_LABELS = ['A', 'B', 'C', 'D'] as const;

/** Η ετικέτα του σημείου που ζητείται τώρα, ή `null` όταν το βήμα είναι πλήρες. */
export function nextCalibrationPointLabel(session: CalibrationSession | null): string | null {
  if (!session || session.points.length >= session.target) return null;
  return CALIBRATION_POINT_LABELS[session.points.length] ?? null;
}

/** Συμπληρώθηκαν τα σημεία του τρέχοντος βήματος; (τότε ανοίγει ο διάλογος). */
export function isCalibrationPickComplete(session: CalibrationSession | null): boolean {
  return session !== null && session.points.length >= session.target;
}

// ── Store types ───────────────────────────────────────────────────────────────

interface StoreState {
  floors: Record<string, FloorSlot>;
  activeFloorId: string | null;
  pendingReplaceRequest: PendingReplaceRequest | null;
  calibrationSession: CalibrationSession | null;
}

interface StoreActions {
  addBackground(floorId: string, source: ProviderSource, providerId: ProviderId): Promise<void>;
  removeBackground(floorId: string): Promise<void>;
  setTransform(floorId: string, transform: Partial<BackgroundTransform>): void;
  setOpacity(floorId: string, opacity: number): void;
  setVisible(floorId: string, visible: boolean): void;
  setLocked(floorId: string, locked: boolean): void;
  setActiveFloor(floorId: string | null): void;
  confirmReplace(): Promise<void>;
  cancelReplace(): void;
  startCalibration(floorId: string): void;
  /** Προσθέτει ένα σημείο σκηνής στο τρέχον βήμα (αγνοείται όταν το βήμα είναι πλήρες). */
  addCalibrationPoint(world: Point2D): void;
  /** Από τον διάλογο: «προσθήκη δεύτερου μήκους» ⇒ ξαναοπλίζει την επιλογή για C, D. */
  requestSecondCalibrationReference(): void;
  /** Esc: στη δεύτερη αναφορά γυρίζει στον διάλογο με την πρώτη· αλλιώς ακυρώνει. */
  stepBackCalibration(): void;
  cancelCalibration(): void;
  /** Εφαρμόζει τη λυμένη τοποθέτηση + την εγγραφή βαθμονόμησης και κλείνει τη συνεδρία. */
  applyCalibration(floorId: string, transform: BackgroundTransform, calibrationData: CalibrationData): void;
  /** Internal: load without replace-check. Use addBackground from outside. */
  _loadBackground(floorId: string, source: ProviderSource, providerId: ProviderId): Promise<void>;
  /**
   * Phase 7: hydrate from a server-persisted background. Loads the provider
   * binary via the supplied source (typically `kind: 'url'`) and adopts the
   * server-provided id/companyId/fileId/createdBy/transform/calibration/etc.
   */
  _hydratePersistedBackground(
    floorId: string, persisted: FloorplanBackground, source: ProviderSource, fileScale: FileMeasurementScale | null,
  ): Promise<void>;
  /**
   * ADR-929 Φ5.2γ — υιοθετεί θέση + βαθμονόμηση (+ ό,τι άλλο έστειλε ο server) χωρίς να ξαναφορτώσει
   * τον provider. Το καλεί μόνο η πράξη βαθμονόμησης: επιτυχία (απάντηση server) ή επαναφορά.
   */
  _adoptPlacement(floorId: string, placement: AdoptedPlacement): void;
}

/**
 * Ό,τι αλλάζει μια βαθμονόμηση: θέση + βαθμονόμηση, και (ADR-340 §3.13 Β) η κλίμακα του ΑΡΧΕΙΟΥ όπως την άφησε η ΙΔΙΑ
 * συναλλαγή. `fileScale` απούσα ⇒ μένει ως έχει · `null` ⇒ το αρχείο δεν έχει πια κλίμακα (ADR-929 §6.24: η αναίρεση μιας
 * πρώτης βαθμονόμησης επαναφέρει και την κλίμακα του αρχείου).
 */
export type AdoptedPlacement = Pick<FloorplanBackground, 'transform' | 'calibration'>
  & Partial<Pick<FloorplanBackground, 'updatedAt' | 'updatedBy'>>
  & { readonly fileScale?: FileMeasurementScale | null };

type FloorplanBackgroundStoreType = StoreState & StoreActions;

// ── Module-level provider map (outside immer — class instances) ───────────────

const _floorProviders = new Map<string, IFloorplanBackgroundProvider>();

export function getFloorProvider(floorId: string): IFloorplanBackgroundProvider | null {
  return _floorProviders.get(floorId) ?? null;
}

// ── Hydrate dedup: per-floorId in-flight promise map ──────────────────────────
// Two parallel call sites (CanvasSection + FloorplanBackgroundPanel) both
// trigger `_hydratePersistedBackground` for the same floor. Without dedup the
// PdfPageProvider singleton renders twice concurrently → pdfjs cancels the
// first render ("Rendering cancelled, page 1"). This map collapses concurrent
// hydrates into a single shared promise.

const _hydrateInFlight = new Map<string, Promise<void>>();

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildProviderMetadata(metadata: Record<string, unknown>): ProviderMetadata {
  return {
    imageOrientation: typeof metadata.imageOrientation === 'number'
      ? metadata.imageOrientation
      : undefined,
    imageMimeType: typeof metadata.imageMimeType === 'string'
      ? metadata.imageMimeType
      : undefined,
    imageDecoderUsed: metadata.imageDecoderUsed === 'utif' ? 'utif' : 'native',
    pdfPageNumber: typeof metadata.pdfPageNumber === 'number'
      ? metadata.pdfPageNumber
      : undefined,
  };
}

function buildBackground(
  floorId: string,
  providerId: ProviderId,
  naturalBounds: NaturalBounds,
  metadata: Record<string, unknown>,
): FloorplanBackground {
  const now = Date.now();
  return {
    id: generateFloorplanBackgroundId(),
    companyId: '',      // Phase 3: in-memory only — populated in Phase 7 (persistence)
    floorId,
    fileId: '',         // Phase 3: in-memory only — populated in Phase 7 (persistence)
    providerId,
    providerMetadata: buildProviderMetadata(metadata),
    naturalBounds,
    transform: { ...DEFAULT_BACKGROUND_TRANSFORM },
    calibration: null,
    opacity: 1,
    visible: true,
    locked: false,
    createdAt: now,
    updatedAt: now,
    createdBy: '',      // Phase 3: in-memory only
    updatedBy: '',
  };
}

function clampOpacity(v: number): number {
  return clamp01(v);
}

// ADR-583 / N.18 — `_hydratePersistedBackground` and `_loadBackground` shared the
// same loading-init and error-catch slot construction; centralised as SSoT slots.

/** FloorSlot for a load that just started. */
function loadingSlot(): FloorSlot {
  return { background: null, isLoading: true, error: null, fileScale: null };
}

/** FloorSlot for a failed load, normalising the thrown value to a message. */
function errorSlot(err: unknown): FloorSlot {
  return { background: null, isLoading: false, error: err instanceof Error ? err.message : String(err), fileScale: null };
}

// ── Store ─────────────────────────────────────────────────────────────────────

export const useFloorplanBackgroundStore = create<FloorplanBackgroundStoreType>()(
  devtools(
    subscribeWithSelector(
      immer((set, get) => ({
        // ── Initial state ─────────────────────────────────────────────────────

        floors: {},
        activeFloorId: null,
        pendingReplaceRequest: null,
        calibrationSession: null,

        // ── Public actions ────────────────────────────────────────────────────

        addBackground: async (floorId, source, providerId) => {
          const existing = get().floors[floorId];
          if (existing?.background) {
            set((draft) => {
              draft.pendingReplaceRequest = { floorId, source, providerId };
            });
            return;
          }
          await get()._loadBackground(floorId, source, providerId);
        },

        removeBackground: async (floorId) => {
          const provider = _floorProviders.get(floorId);
          if (provider) {
            await Promise.resolve(provider.dispose());
            _floorProviders.delete(floorId);
          }
          set((draft) => {
            delete draft.floors[floorId];
          });
        },

        setTransform: (floorId, partial) => {
          set((draft) => {
            const slot = draft.floors[floorId];
            if (!slot?.background) return;
            Object.assign(slot.background.transform, partial);
            slot.background.updatedAt = Date.now();
          });
        },

        setOpacity: (floorId, opacity) => {
          set((draft) => {
            const slot = draft.floors[floorId];
            if (!slot?.background) return;
            slot.background.opacity = clampOpacity(opacity);
            slot.background.updatedAt = Date.now();
          });
        },

        setVisible: (floorId, visible) => {
          set((draft) => {
            const slot = draft.floors[floorId];
            if (!slot?.background) return;
            slot.background.visible = visible;
          });
        },

        setLocked: (floorId, locked) => {
          set((draft) => {
            const slot = draft.floors[floorId];
            if (!slot?.background) return;
            slot.background.locked = locked;
          });
        },

        setActiveFloor: (floorId) => {
          set((draft) => {
            draft.activeFloorId = floorId;
          });
        },

        confirmReplace: async () => {
          const req = get().pendingReplaceRequest;
          if (!req) return;
          set((draft) => { draft.pendingReplaceRequest = null; });
          await get().removeBackground(req.floorId);
          await get()._loadBackground(req.floorId, req.source, req.providerId);
        },

        cancelReplace: () => {
          set((draft) => { draft.pendingReplaceRequest = null; });
        },

        startCalibration: (floorId) => {
          set((draft) => {
            draft.calibrationSession = { floorId, points: [], target: 2 };
          });
        },

        addCalibrationPoint: (world) => {
          set((draft) => {
            const session = draft.calibrationSession;
            if (!session || session.points.length >= session.target) return;
            session.points.push({ x: world.x, y: world.y });
          });
        },

        requestSecondCalibrationReference: () => {
          set((draft) => {
            const session = draft.calibrationSession;
            if (session && session.points.length === 2) session.target = 4;
          });
        },

        stepBackCalibration: () => {
          set((draft) => {
            const session = draft.calibrationSession;
            if (session && session.target === 4) {
              session.points = session.points.slice(0, 2);
              session.target = 2;
            } else {
              draft.calibrationSession = null;
            }
          });
        },

        cancelCalibration: () => {
          set((draft) => { draft.calibrationSession = null; });
        },

        applyCalibration: (floorId, transform, calibrationData) => {
          set((draft) => {
            const slot = draft.floors[floorId];
            if (!slot?.background) return;
            slot.background.transform = { ...transform };
            slot.background.calibration = calibrationData;
            slot.background.updatedAt = Date.now();
            draft.calibrationSession = null;
          });
        },

        // ── Internal ─────────────────────────────────────────────────────────

        _adoptPlacement: (floorId, placement) => {
          set((draft) => {
            const slot = draft.floors[floorId];
            const bg = slot?.background;
            if (!slot || !bg) return;
            bg.transform = { ...placement.transform };
            bg.calibration = placement.calibration;
            if (placement.fileScale !== undefined) slot.fileScale = placement.fileScale;
            if (placement.updatedAt !== undefined) bg.updatedAt = placement.updatedAt;
            if (placement.updatedBy !== undefined) bg.updatedBy = placement.updatedBy;
          });
        },

        _hydratePersistedBackground: async (floorId, persisted, source, fileScale) => {
          // Idempotent short-circuit: same persisted background already loaded — only the file scale may be newer.
          const existingSlot = get().floors[floorId];
          if (
            existingSlot?.background?.id === persisted.id &&
            existingSlot.background.fileId === persisted.fileId &&
            !existingSlot.isLoading
          ) {
            set((draft) => { const slot = draft.floors[floorId]; if (slot) slot.fileScale = fileScale; });
            return;
          }

          // Race-safe dedup: collapse concurrent hydrates for the same floor.
          const inFlight = _hydrateInFlight.get(floorId);
          if (inFlight) return inFlight;

          const promise = (async () => {
            set((draft) => {
              draft.floors[floorId] = loadingSlot();
            });

            try {
              const provider = getProvider(persisted.providerId);
              const result = await provider.loadAsync(source);
              if (!result.success || !result.bounds) {
                throw new Error(result.error ?? 'Provider load failed');
              }
              _floorProviders.set(floorId, provider);
              set((draft) => {
                draft.floors[floorId] = {
                  background: { ...persisted },
                  isLoading: false,
                  error: null,
                  fileScale,
                };
              });
            } catch (err) {
              set((draft) => {
                draft.floors[floorId] = errorSlot(err);
              });
            }
          })().finally(() => {
            _hydrateInFlight.delete(floorId);
          });

          _hydrateInFlight.set(floorId, promise);
          return promise;
        },

        _loadBackground: async (floorId, source, providerId) => {
          set((draft) => {
            draft.floors[floorId] = loadingSlot();
          });

          try {
            const provider = getProvider(providerId);
            const result = await provider.loadAsync(source);

            if (!result.success || !result.bounds) {
              throw new Error(result.error ?? 'Provider load failed');
            }

            const background = buildBackground(
              floorId,
              providerId,
              result.bounds,
              result.metadata ?? {},
            );

            _floorProviders.set(floorId, provider);

            set((draft) => {
              // Τοπικό, ακόμη χωρίς αρχείο ⇒ καμία κλίμακα αρχείου.
              draft.floors[floorId] = { background, isLoading: false, error: null, fileScale: null };
            });
          } catch (err) {
            set((draft) => {
              draft.floors[floorId] = errorSlot(err);
            });
          }
        },
      }))
    ),
    {
      name: 'floorplan-background-store',
      enabled: process.env.NODE_ENV === 'development',
    }
  )
);

/**
 * Event-time ανάγνωση (ADR-040: getter, όχι στιγμιότυπο) του υποβάθρου ενός ορόφου — για ελεγκτές χωρίς React
 * (ADR-929 Φ5: η τοποθέτηση διαβάζεται ΤΗ ΣΤΙΓΜΗ της πράξης, ώστε μια βαθμονόμηση στο μεταξύ να μετρά).
 */
export function getFloorBackground(floorId: string): FloorplanBackground | null {
  return useFloorplanBackgroundStore.getState().floors[floorId]?.background ?? null;
}

/**
 * Event-time: η κλίμακα του ΑΡΧΕΙΟΥ του υποβάθρου ενός ορόφου (ADR-340 §3.13 Β) — το δεύτερο όρισμα του
 * `resolveRasterPixelScale`. `null` ⇒ το αρχείο δεν έχει (ή δεν έχει φορτωθεί) κλίμακα.
 */
export function getFloorFileScale(floorId: string): PageMeasurementScale | null {
  return pageScaleOf(getFloorFileMeasurementScale(floorId), BACKGROUND_SCALE_PAGE);
}

/** Event-time: ολόκληρη η κλίμακα του αρχείου (με την αναθεώρηση) — το «πριν» της αναίρεσης (§6.24). */
export function getFloorFileMeasurementScale(floorId: string): FileMeasurementScale | null {
  return useFloorplanBackgroundStore.getState().floors[floorId]?.fileScale ?? null;
}

/**
 * Event-time (ADR-040 κανόνας #2): ζητά ο καμβάς σημείο βαθμονόμησης ΤΩΡΑ; Τη ρωτά ο κεντρικός
 * αγωγός κλικ (`useCanvasClickHandler`) — ποτέ στιγμιότυπο από render.
 */
export function isCalibrationPicking(): boolean {
  const session = useFloorplanBackgroundStore.getState().calibrationSession;
  return session !== null && !isCalibrationPickComplete(session);
}

/** Event-time: ο ενεργός όροφος υποβάθρου (το κλειδί του `useFloorplanBackgroundForLevel`). */
export function getActiveBackgroundFloorId(): string | null {
  return useFloorplanBackgroundStore.getState().activeFloorId;
}

// ── Selectors ─────────────────────────────────────────────────────────────────

export const selectFloorSlot = (floorId: string) =>
  (s: FloorplanBackgroundStoreType): FloorSlot | undefined => s.floors[floorId];

export const selectActiveFloorId = (s: FloorplanBackgroundStoreType): string | null =>
  s.activeFloorId;

export const selectPendingReplaceRequest = (s: FloorplanBackgroundStoreType): PendingReplaceRequest | null =>
  s.pendingReplaceRequest;

export const selectCalibrationSession = (s: FloorplanBackgroundStoreType): CalibrationSession | null =>
  s.calibrationSession;
