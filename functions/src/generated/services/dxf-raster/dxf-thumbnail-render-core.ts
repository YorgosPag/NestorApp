// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/dxf-thumbnail-render-core.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:73ab8031a1f5d0ebd5a34f788a084e40aa7ef4d3aae7b70f3e20a311c5b061b4

/**
 * =============================================================================
 * Η ΑΠΟΔΟΣΗ ΤΗΣ ΜΙΚΡΟΓΡΑΦΙΑΣ DXF — ο ΕΝΑΣ πυρήνας, δύο προσαρμογείς (ADR-922 §3.12)
 * =============================================================================
 *
 * Δύο παραγωγοί αποδίδουν τη μικρογραφία στον server: τα Cloud Functions (εισαγωγή + ουρά ανανέωσης) και το Next
 * self-heal (ανάγνωση βιτρίνας · μεταφορά). Ως το §3.12 ήταν **δύο αδελφά αντίγραφα** με **δύο διαφορετικά λάθη**
 * (το ένα διάβαζε τη σκηνή της εισαγωγής, το άλλο τον λάθος κάδο). Εδώ ζει η **σειρά** και οι **κρίσεις**· οι
 * προσαρμογείς δίνουν μόνο I/O (κάδοι, Firestore, ραστεροποιητής) ως θύρες.
 *
 * Σειρά — και γιατί:
 * 1. σχέδιο (`thumbnailRenderPlanOf`): ποια σκηνή δείχνει **σήμερα** η εγγραφή, πού πάει η εικόνα, ποια έκδοση·
 * 2. απόδοση στη μνήμη (η ΜΙΑ συνταγή `thumbnailSceneOf`)·
 * 3. **επανέλεγχος έκδοσης ακριβώς πριν το ανέβασμα** — νεότερη αποθήκευση ⇒ `superseded` (την αναλαμβάνει η δική
 *    της εργασία, που τρέχει `DXF_THUMBNAIL_SETTLE_SECONDS` αργότερα ⇒ **μετά** από το δικό μας ανέβασμα· το PNG δεν
 *    γυρίζει ποτέ σε παλιότερη εικόνα)·
 * 4. ανέβασμα στο ντετερμινιστικό όνομα·
 * 5. σφραγίδα με CAS (`mayStampThumbnail` μέσα στο transaction του προσαρμογέα).
 *
 * ⚠️ Φορητό: προβάλλεται αυτούσιο στα Functions (ADR-874) ⇒ **μόνο** σχετικές εισαγωγές προβεβλημένων modules.
 *
 * @module services/dxf-raster/dxf-thumbnail-render-core
 */

import { decodeProcessedJsonBytes } from '../../lib/dxf/decode-processed-json';
import { processedSceneFromJson } from '../../lib/dxf/processed-scene';
import {
  DXF_THUMBNAIL_METHOD,
  thumbnailRenderPlanOf,
  thumbnailSceneOf,
  type ThumbnailObjectRef,
  type ThumbnailStampLike,
} from './dxf-thumbnail-recipe';
import type { DxfSceneInput } from './svg-from-dxf-scene';
import { ensureCadFontsRegistered, sceneNeedsCadFonts, type CadFontBytesOf } from './cad-fonts/cad-font-files';

/** Ό,τι γράφεται στην εγγραφή — η σφραγίδα ολόκληρη, σε ΕΝΑ σημείο. */
export interface DxfThumbnailStamp {
  readonly thumbnailUrl: string;
  readonly thumbnailStoragePath: string;
  readonly thumbnailMethod: number;
  /** `null` ⇒ απόδοση χωρίς έκδοση σκηνής (εισαγωγή) — το πεδίο δεν γράφεται. */
  readonly thumbnailSourceRevision: number | null;
}

export interface DxfRasterOutput {
  readonly png: Buffer;
  readonly svgStats: {
    readonly renderedEntities: number;
    readonly skippedEntities: number;
    /** ADR-922 §3.14 — what was NOT painted, per type (never a silent «some»). */
    readonly skippedByType: Readonly<Record<string, number>>;
  };
}

/** Οι θύρες I/O — ό,τι διαφέρει ανάμεσα σε Functions και Next. */
export interface DxfThumbnailRenderPorts {
  readonly download: (ref: ThumbnailObjectRef) => Promise<Buffer>;
  readonly rasterize: (scene: DxfSceneInput) => DxfRasterOutput;
  /** Το `revision` της εγγραφής **τώρα** (`undefined` ⇒ η εγγραφή χάθηκε). */
  readonly currentRevision: () => Promise<number | null | undefined>;
  /** Ανεβάζει το PNG και επιστρέφει το URL λήψης (νέο token ανά απόδοση). */
  readonly upload: (ref: ThumbnailObjectRef, png: Buffer) => Promise<string>;
  /** Γράφει τη σφραγίδα σε transaction **μόνο αν** `mayStampThumbnail` — `false` ⇒ αρνήθηκε. */
  readonly stamp: (stamp: DxfThumbnailStamp) => Promise<boolean>;
  /** ADR-922 §5.1 — τα bytes των όψεων του καταλόγου (τα ίδια `.ttf` με τον καμβά· η ρίζα είναι του runtime). */
  readonly fontBytesOf: CadFontBytesOf;
}

export type DxfThumbnailRenderOutcome =
  | {
      readonly status: 'rendered';
      readonly thumbnailUrl: string;
      readonly pngBytes: number;
      readonly rendered: number;
      readonly skipped: number;
      readonly skippedByType: Readonly<Record<string, number>>;
      readonly excludedOutliers: number;
      readonly sourceRevision: number | null;
    }
  /** Νεότερη αποθήκευση πρόλαβε (ή η εγγραφή χάθηκε) — καμία εγγραφή. */
  | { readonly status: 'superseded' }
  /** Νεότερη σφραγίδα γράφτηκε ενώ αποδίδαμε — η δική μας δεν γράφεται. */
  | { readonly status: 'stamp-refused' };

/** Το σχέδιο αποτυγχάνει μόνο όταν η εγγραφή δεν έχει **ούτε** πρωτότυπο **ούτε** σκηνή. */
export class NoDxfSceneToRenderError extends Error {
  constructor(readonly fileId: string) {
    super(`DXF record ${fileId} has neither an original nor a scene to render`);
    this.name = 'NoDxfSceneToRenderError';
  }
}

function sceneFromBytes(bytes: Buffer, path: string): DxfSceneInput {
  let json: unknown;
  try {
    json = JSON.parse(decodeProcessedJsonBytes(bytes));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`DXF scene JSON is not valid JSON at ${path}: ${msg}`);
  }
  const scene = processedSceneFromJson(json);
  if (!scene) throw new Error(`DXF scene at ${path} has no entities`);
  return scene;
}

/** **Ο πυρήνας.** Πετά σε αποτυχία ανάγνωσης/απόδοσης — ο καλών αποφασίζει αν ξαναδοκιμάζει. */
export async function renderDxfThumbnailWith(
  fileId: string,
  record: ThumbnailStampLike,
  ports: DxfThumbnailRenderPorts,
): Promise<DxfThumbnailRenderOutcome> {
  const plan = thumbnailRenderPlanOf(record);
  if (!plan) throw new NoDxfSceneToRenderError(fileId);

  const stored = sceneFromBytes(await ports.download(plan.source), plan.source.path);
  // ADR-922 §5.1 — οι όψεις του καμβά ΠΡΙΝ το πλαίσιο και τα pixels (Next self-heal ΚΑΙ Cloud Functions: ο ίδιος πυρήνας).
  // Αποτυχία ⇒ πετά ⇒ ξαναδοκιμή: ποτέ μικρογραφία χωρίς κείμενα με τη σφραγίδα της νέας μεθόδου.
  if (sceneNeedsCadFonts(stored.entities)) await ensureCadFontsRegistered(ports.fontBytesOf);
  const { scene, framing } = thumbnailSceneOf(stored);
  const raster = ports.rasterize(scene);

  if ((await ports.currentRevision()) !== plan.sourceRevision) return { status: 'superseded' };

  const thumbnailUrl = await ports.upload(plan.target, raster.png);
  const stamped = await ports.stamp({
    thumbnailUrl,
    thumbnailStoragePath: plan.target.path,
    thumbnailMethod: DXF_THUMBNAIL_METHOD,
    thumbnailSourceRevision: plan.sourceRevision,
  });
  if (!stamped) return { status: 'stamp-refused' };

  return {
    status: 'rendered',
    thumbnailUrl,
    pngBytes: raster.png.byteLength,
    rendered: raster.svgStats.renderedEntities,
    skipped: raster.svgStats.skippedEntities,
    skippedByType: raster.svgStats.skippedByType,
    excludedOutliers: framing.excludedOutliers,
    sourceRevision: plan.sourceRevision,
  };
}

/** Τα πεδία της σφραγίδας όπως γράφονται στην εγγραφή (το `null` της έκδοσης **παραλείπεται**, δεν σβήνει τίποτα). */
export function thumbnailStampFields(stamp: DxfThumbnailStamp): Record<string, string | number> {
  return {
    thumbnailUrl: stamp.thumbnailUrl,
    thumbnailStoragePath: stamp.thumbnailStoragePath,
    thumbnailMethod: stamp.thumbnailMethod,
    ...(stamp.thumbnailSourceRevision === null ? {} : { thumbnailSourceRevision: stamp.thumbnailSourceRevision }),
  };
}

/** Το URL λήψης Firebase ενός αντικειμένου με token — ένα σημείο για τους δύο προσαρμογείς. */
export function firebaseDownloadUrl(bucketName: string, path: string, token: string): string {
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}
