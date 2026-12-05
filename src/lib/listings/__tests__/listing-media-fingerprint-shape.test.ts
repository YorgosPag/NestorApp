/**
 * @fileoverview 🧬 **Η ΜΟΡΦΗ ΤΟΥ ΑΠΟΤΥΠΩΜΑΤΟΣ ΕΙΝΑΙ ΔΕΜΕΝΗ ΜΕ ΤΗΝ ΕΚΔΟΣΗ ΤΟΥ** — ADR-845 §7.17 Α5.
 * @related lib/listings/listing-media-fingerprint.ts (ο κανόνας «αλλαγή στο τι μπαίνει ⇒ νέα έκδοση»)
 *
 * 🔴 **ΓΙΑΤΙ ΥΠΑΡΧΕΙ**: ο κανόνας ζούσε μόνο σε σχόλιο. Το `drawing` της κάτοψης και το `envelope` του εδάφους
 * (ADR-920 §14.13) μπήκαν στο υλικό **χωρίς** νέα έκδοση ⇒ η βραδινή συμφιλίωση της 2026-11-29 είδε την αγγελία
 * `prop_48a7caf6-…` `stale` και έγραψε σφάλμα «ΠΟΡΤΑ ΠΟΥ ΞΕΦΥΓΕ», ενώ καμία πόρτα δεν ξέφυγε: άλλαξε ο **κώδικας**.
 * Με νέα έκδοση το παλιό αποτύπωμα θα διαβαζόταν `unknown` — αναμενόμενο, όχι σφάλμα.
 *
 * 🔑 **Πώς δουλεύει**: ένα **πλήρες** δείγμα ανά είδος υλικού (ο τύπος αναγκάζει κάθε είδος και κάθε πεδίο της πηγής)
 * ⇒ τα μονοπάτια κλειδιών της κανονικής μορφής ⇒ σύγκριση με τη μορφή που είναι **καρφωμένη στην τρέχουσα έκδοση**.
 *
 * ⚠️ **Ποτέ μην αλλάξεις μια γραμμή που ήδη υπάρχει στο {@link PINNED_SHAPES}.** Νέο ή χαμένο πεδίο ⇒ ανέβασε το
 * `MEDIA_FINGERPRINT_VERSION` **και** πρόσθεσε νέα γραμμή με τη νέα μορφή. Το test αυτό δεν μπορεί να εμποδίσει την
 * επεξεργασία μιας παλιάς γραμμής — μόνο να κάνει την παράλειψη της έκδοσης κόκκινη.
 *
 * ⚠️ **Όριο**: ο τύπος αναγκάζει τα πεδία του πρώτου επιπέδου της πηγής και του υλικού· ένα **προαιρετικό** πεδίο
 * μέσα σε εμφωλευμένο αντικείμενο (π.χ. στο `FloorPlateUnit`) το βλέπει μόνο αν το δείγμα το γεμίσει.
 */

import { FLOOR_PLATE_SELF_STATE } from '@/lib/listings/floor-plate/floor-plate-state';
import type { ListingMaterial, ListingMaterialKind } from '@/lib/listings/listing-material';
import type { PublicShelfSource } from '@/services/upload/utils/storage-path-public-shelf';

import { mediaFingerprintInput, stampOf } from '../listing-media-fingerprint';

type FullSource<K extends ListingMaterialKind> = Required<PublicShelfSource<Extract<ListingMaterial, { kind: K }>>>;

/** Ό,τι κοινό έχει κάθε πηγή, γεμάτο — **κάθε** προαιρετικό πεδίο του `PublicShelfSource` (`Required`). */
const COMMON = {
  privateStoragePath: 'companies/c/files/f.jpg',
  focalPoint: { x: 0.5, y: 0.5 },
  sourceFileId: 'file_a',
  captureSpot: { floorplanFileId: 'file_b', x: 0.1, y: 0.2, headingRad: 0, fovRad: 1 },
  caption: { subject: 'exterior', text: 'κείμενο' },
  northRad: 0.5,
  storagePlacement: 'eu-originals',
  // 🍞 ADR-922 §3.8 — πηγαίνει στις ΣΥΝΤΑΓΕΣ, άρα ΔΕΝ εμφανίζεται στη μορφή των πηγών (Μ3).
  bakeInputs: ['dxf-publish-raster:sha256:abc'],
  // 🤖 ADR-880 §6 #4 — το αυτόματο του asset: ΣΥΝΤΑΓΕΣ, όπως το `bakeInputs` ⇒ ούτε αυτό στη μορφή των πηγών (Μ3).
  assetFocalPoint: { x: 0.2, y: 0.8 },
} as const;

const SAMPLES: { readonly [K in ListingMaterialKind]: FullSource<K> } = {
  photo: { ...COMMON, material: { kind: 'photo' } },
  floorplan: {
    ...COMMON,
    material: { kind: 'floorplan', at: '2026-11-29T00:00:00.000Z', provenance: 'declared', drawing: 'floor-plan' },
  },
  model: { ...COMMON, material: { kind: 'model' } },
  video: { ...COMMON, material: { kind: 'video' } },
  floorPlate: {
    ...COMMON,
    material: {
      kind: 'floorPlate',
      at: '2026-11-29T00:00:00.000Z',
      provenance: 'measured',
      units: [{ outline: [0, 0, 1, 1], state: FLOOR_PLATE_SELF_STATE, listingId: 'prop_x' }],
    },
  },
  terrain: { ...COMMON, material: { kind: 'terrain', envelope: 'shown' } },
};

const COMMON_PATHS = [
  'caption.subject', 'caption.text',
  'captureSpot.floorplanFileId', 'captureSpot.fovRad', 'captureSpot.headingRad', 'captureSpot.x', 'captureSpot.y',
  'focalPoint.x', 'focalPoint.y',
  'material.kind', 'northRad', 'privateStoragePath', 'sourceFileId', 'storagePlacement',
] as const;

type Shape = { readonly [K in ListingMaterialKind]: readonly string[] };

/** **Η μορφή κάθε έκδοσης.** Μια γραμμή που ήδη υπάρχει **δεν αλλάζει ποτέ** — νέα μορφή ⇒ νέα έκδοση ⇒ νέα γραμμή. */
const PINNED_SHAPES: Readonly<Record<string, Shape>> = {
  v3: {
    photo: [...COMMON_PATHS],
    floorplan: [...COMMON_PATHS, 'material.at', 'material.drawing', 'material.provenance'],
    model: [...COMMON_PATHS],
    video: [...COMMON_PATHS],
    floorPlate: [
      ...COMMON_PATHS, 'material.at', 'material.provenance',
      'material.units[].listingId', 'material.units[].outline', 'material.units[].state',
    ],
    terrain: [...COMMON_PATHS, 'material.envelope'],
  },
};

/** Τα μονοπάτια των φύλλων της κανονικής μορφής — πίνακας αντικειμένων ⇒ `[]`, πίνακας τιμών ⇒ φύλλο. */
function leafPaths(value: unknown, prefix: string): string[] {
  if (Array.isArray(value)) {
    const objects = value.filter((item): item is object => typeof item === 'object' && item !== null);
    return objects.length === 0 ? [prefix] : [...new Set(objects.flatMap((item) => leafPaths(item, `${prefix}[]`)))];
  }
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) => leafPaths(child, prefix === '' ? key : `${prefix}.${key}`));
}

function shapeOf(source: PublicShelfSource): string[] {
  const [canonical] = JSON.parse(mediaFingerprintInput([source])) as unknown[];
  return leafPaths(canonical, '').sort();
}

const currentVersion = stampOf('0'.repeat(64), '0'.repeat(64)).split(':')[0];

describe('ADR-845 §7.17 Α5 — η μορφή του αποτυπώματος είναι δεμένη με την έκδοσή του', () => {
  it('Μ1 — η τρέχουσα έκδοση έχει καρφωμένη μορφή', () => {
    expect(Object.keys(PINNED_SHAPES)).toContain(currentVersion);
  });

  it.each(Object.keys(SAMPLES) as ListingMaterialKind[])(
    '🔴 Μ2 — %s: νέο ή χαμένο πεδίο ⇒ ανέβασε το MEDIA_FINGERPRINT_VERSION και πρόσθεσε γραμμή στο PINNED_SHAPES',
    (kind) => {
      expect(shapeOf(SAMPLES[kind])).toEqual([...PINNED_SHAPES[currentVersion][kind]].sort());
    },
  );

  it('🍞 Μ3 (ADR-922 §3.8 · ADR-880 §6 #4) — οι είσοδοι ψησίματος ΚΑΙ το αυτόματο του asset ΔΕΝ μπαίνουν στη μορφή των πηγών', () => {
    for (const sample of Object.values(SAMPLES)) {
      expect(shapeOf(sample).some((path) => path.startsWith('bakeInputs') || path.startsWith('assetFocalPoint'))).toBe(false);
    }
  });
});
