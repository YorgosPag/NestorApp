/**
 * @fileoverview 🏷️ **ΕΤΙΚΕΤΕΣ-ΚΥΚΛΟΙ ΠΟΥ ΔΕΝ ΚΑΘΟΝΤΑΙ ΠΟΤΕ Η ΜΙΑ ΠΑΝΩ ΣΤΗΝ ΑΛΛΗ** — καθαρή τοποθέτηση χωρίς σύγκρουση
 *   για στρογγυλά σήματα δίπλα σε σημεία (ADR-897 §3.15). Χωρίς DOM, χωρίς React, σε όποιες μονάδες δίνει ο καλών.
 * @related components/listings/capture-spots/CaptureSpotLayer.tsx (πρώτος καταναλωτής) · lib/geometry/view-cone
 * @module lib/geometry/circle-label-placement
 *
 * 🗺️ **Το πρότυπο της χαρτογραφίας** (Imhof · Christensen–Marks–Shieber · Mapbox `text-variable-anchor`): κάθε ετικέτα
 *   έχει **ταξινομημένες υποψήφιες θέσεις**· με τη σειρά προτεραιότητας, παίρνει την πρώτη που δεν συγκρούεται με ό,τι
 *   έχει ήδη τοποθετηθεί. Άπληστο και **ντετερμινιστικό**: ίδια είσοδος ⇒ ίδια διάταξη, οι ετικέτες δεν «χορεύουν».
 * 🧭 **Η προτιμώμενη πλευρά πρώτη**: οι γωνίες δοκιμάζονται κατά απόσταση από την προτίμηση (0, +Δ, −Δ, +2Δ, …), και μετά
 *   σε μεγαλύτερη ακτίνα. Ετικέτα έξω από την προεπιλογή της το λέει (`displaced`) ⇒ ο καλών τραβά **γραμμή οδηγό**.
 * 🕸️ **Σύμπτωση ⇒ βεντάλια** (spiderfy, Google Maps · Leaflet): σημεία που επικαλύπτονται κατά πάνω από τη μισή τελεία
 *   παίρνουν **ισαπέχουσες** θέσεις γύρω από την προτίμηση του πρώτου, όχι ό,τι τύχει από την άπληστη αναζήτηση.
 *   ⚠️ **Δεν είναι το spiderfy που απορρίπτει το `lib/maps/map-pick.ts`**: εκεί ανοίγουν τα **σημεία**, άρα αγγελίες
 *   ζωγραφίζονται εκεί που δεν είναι. Εδώ τα σημεία μένουν **ακριβώς** στη θέση τους· ανοίγουν μόνο οι **ετικέτες**, με
 *   γραμμή οδηγό προς το αληθινό σημείο. Κανένα ψέμα θέσης.
 * 🚧 **Εμπόδια**: οι ετικέτες που έχουν ήδη τοποθετηθεί, **όλα** τα σημεία (μια ετικέτα δεν κρύβει ποτέ σημείο — εξαίρεση
 *   τα σημεία της ίδιας βεντάλιας, που ούτως ή άλλως κάθονται το ένα πάνω στο άλλο) και τα όρια της επιφάνειας. Αν καμία
 *   υποψήφια δεν είναι ελεύθερη, κερδίζει εκείνη μέσα στα όρια με τις λιγότερες συγκρούσεις.
 */

export interface LabelCircle {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

/** Ένα σημείο που θέλει ετικέτα. Γωνία: 0 = πάνω, δεξιόστροφα (όπως το `pointAlongHeading`). */
export interface LabelAnchor extends LabelCircle {
  readonly preferredAngleRad: number;
}

export interface CircleLabelPlacementInput {
  /** Τα σημεία με ετικέτα, **με τη σειρά προτεραιότητας** (ο πρώτος παίρνει την προτίμησή του). */
  readonly anchors: readonly LabelAnchor[];
  /** Άλλα σημεία χωρίς ετικέτα, που καμία ετικέτα δεν πρέπει να σκεπάσει. */
  readonly obstacles?: readonly LabelCircle[];
  readonly labelRadius: number;
  /** Κενό ανάμεσα σε σημείο και ετικέτα — του δικού της και κάθε ξένου. */
  readonly gap: number;
  /** Ελάχιστο κενό ανάμεσα σε δύο ετικέτες. */
  readonly padding: number;
  readonly bounds: { readonly width: number; readonly height: number };
}

export interface LabelPlacement {
  readonly x: number;
  readonly y: number;
  /** `true` ⇒ η ετικέτα δεν είναι στην προεπιλογή της — ο καλών τραβά γραμμή οδηγό προς το σημείο. */
  readonly displaced: boolean;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

interface Fan {
  readonly leader: LabelAnchor;
  readonly members: ReadonlySet<LabelCircle>;
  readonly slot: number;
  readonly count: number;
  readonly radius: number;
}

const TAU = Math.PI * 2;
const RING_COUNT = 4;
const MIN_RING_ANGLES = 8;
const EPSILON = 1e-6;

function along(origin: Point, angleRad: number, distance: number): Point {
  return { x: origin.x + Math.sin(angleRad) * distance, y: origin.y - Math.cos(angleRad) * distance };
}

const pitchOf = (input: CircleLabelPlacementInput): number => input.labelRadius * 2 + input.padding;
const baseDistance = (radius: number, input: CircleLabelPlacementInput): number => radius + input.gap + input.labelRadius;

/** Η προεπιλογή: στην προτιμώμενη γωνία, ακριβώς έξω από το σημείο. */
function defaultOf(anchor: LabelAnchor, input: CircleLabelPlacementInput): Point {
  return along(anchor, anchor.preferredAngleRad, baseDistance(anchor.radius, input));
}

/** 0, +Δ, −Δ, +2Δ, … — η μετατόπιση της θέσης `index` γύρω από την προτίμηση, δεξιόστροφα πρώτα. */
function alternating(index: number, step: number): number {
  return Math.ceil(index / 2) * step * (index % 2 === 1 ? 1 : -1);
}

/** Ομάδες σύμπτωσης: κέντρα πιο κοντά από τη μεγαλύτερη ακτίνα τους. Αρχηγός = ο πρώτος σε προτεραιότητα. */
function fansOf(anchors: readonly LabelAnchor[]): (Fan | null)[] {
  const leaders: number[] = [];
  const group = anchors.map((anchor, index) => {
    const leader = leaders.find((candidate) => {
      const other = anchors[candidate];
      return Math.hypot(other.x - anchor.x, other.y - anchor.y) <= Math.max(other.radius, anchor.radius);
    });
    if (leader !== undefined) return leader;
    leaders.push(index);
    return index;
  });
  return anchors.map((_, index) => {
    const indices = group.flatMap((leader, member) => (leader === group[index] ? [member] : []));
    if (indices.length < 2) return null;
    const members = new Set<LabelCircle>(indices.map((member) => anchors[member]));
    const radius = Math.max(...indices.map((member) => anchors[member].radius));
    return { leader: anchors[group[index]], members, slot: indices.indexOf(index), count: indices.length, radius };
  });
}

/**
 * Η θέση στη βεντάλια. Ακτίνα: η πρώτη θέση, ή όση χρειάζεται ώστε `n` ετικέτες να μην αγγίζονται (`n · βήμα ≤ 2π`).
 * Βήμα: το **στενότερο** που χωρά, ώστε οι ετικέτες να μένουν μαζεμένες γύρω από την προτιμώμενη πλευρά.
 */
function fanCandidate(fan: Fan, input: CircleLabelPlacementInput): Point {
  const pitch = pitchOf(input);
  const distance = Math.max(baseDistance(fan.radius, input), pitch / (2 * Math.sin(Math.PI / fan.count)));
  const step = 2 * Math.asin(Math.min(1, pitch / (2 * distance)));
  return along(fan.leader, fan.leader.preferredAngleRad + alternating(fan.slot, step), distance);
}

/** Δακτύλιοι γύρω από το σημείο, ο καθένας με όσες θέσεις χωρούν (τουλάχιστον ανά 45°), η προτίμηση πρώτη. */
function ringCandidates(anchor: LabelAnchor, input: CircleLabelPlacementInput): Point[] {
  const pitch = pitchOf(input);
  const points: Point[] = [];
  for (let ring = 0; ring < RING_COUNT; ring += 1) {
    const distance = baseDistance(anchor.radius, input) + ring * pitch;
    const count = Math.max(MIN_RING_ANGLES, Math.floor((TAU * distance) / pitch));
    for (let index = 0; index < count; index += 1) {
      points.push(along(anchor, anchor.preferredAngleRad + alternating(index, TAU / count), distance));
    }
  }
  return points;
}

function inBounds(point: Point, input: CircleLabelPlacementInput): boolean {
  const r = input.labelRadius - EPSILON;
  return point.x - r >= 0 && point.y - r >= 0 && point.x + r <= input.bounds.width && point.y + r <= input.bounds.height;
}

interface Scene {
  readonly input: CircleLabelPlacementInput;
  readonly dots: readonly LabelCircle[];
  readonly placed: readonly Point[];
}

function conflicts(point: Point, own: LabelAnchor, exempt: ReadonlySet<LabelCircle>, scene: Scene): number {
  const { input } = scene;
  const labelClear = pitchOf(input) - EPSILON;
  const hitsLabel = scene.placed.filter((label) => Math.hypot(label.x - point.x, label.y - point.y) < labelClear).length;
  const hitsDot = scene.dots.filter((dot) => (dot === own || !exempt.has(dot))
    && Math.hypot(dot.x - point.x, dot.y - point.y) < baseDistance(dot.radius, input) - EPSILON).length;
  return hitsLabel + hitsDot;
}

/** Η πρώτη ελεύθερη θέση, αλλιώς εκείνη μέσα στα όρια με τις λιγότερες συγκρούσεις, αλλιώς η προεπιλογή. */
function choose(anchor: LabelAnchor, fan: Fan | null, scene: Scene): Point {
  const candidates = fan === null ? ringCandidates(anchor, scene.input)
    : [fanCandidate(fan, scene.input), ...ringCandidates(anchor, scene.input)];
  const exempt = fan?.members ?? new Set<LabelCircle>();
  let best: { readonly point: Point; readonly score: number } | null = null;
  for (const point of candidates) {
    if (!inBounds(point, scene.input)) continue;
    const score = conflicts(point, anchor, exempt, scene);
    if (score === 0) return point;
    if (best === null || score < best.score) best = { point, score };
  }
  return best?.point ?? defaultOf(anchor, scene.input);
}

/**
 * Τοποθετεί μία ετικέτα ανά σημείο. Το αποτέλεσμα έχει τη **σειρά της εισόδου** (`anchors[i]` ⇒ `result[i]`).
 * Κόστος O(n² · υποψήφιες) — για δεκάδες σημεία αμελητέο, και καθαρό: ασφαλές μέσα σε `useMemo`.
 */
export function placeCircleLabels(input: CircleLabelPlacementInput): LabelPlacement[] {
  const dots: readonly LabelCircle[] = [...input.anchors, ...(input.obstacles ?? [])];
  const fans = fansOf(input.anchors);
  const placed: LabelPlacement[] = [];
  input.anchors.forEach((anchor, index) => {
    const point = choose(anchor, fans[index], { input, dots, placed });
    const home = defaultOf(anchor, input);
    placed.push({ x: point.x, y: point.y, displaced: Math.hypot(point.x - home.x, point.y - home.y) > EPSILON * 1e3 });
  });
  return placed;
}
