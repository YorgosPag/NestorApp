'use client';

/**
 * @fileoverview **Ο ΕΠΙΘΕΩΡΗΤΗΣ ΤΗΣ ΕΠΙΛΕΓΜΕΝΗΣ ΦΩΤΟΓΡΑΦΙΑΣ** — είδος λήψης, κατεύθυνση/πεδίο ή αποτύπωμα, προτάσεις, αφαίρεση
 *   (ADR-897 Φ3 · Φ5.2 · §3.14).
 * @related CaptureSpotWorkspaceDialog.tsx · DegreeSlider.tsx · CaptureSpotFootprintInspector.tsx · capture-spot-hints.ts
 * @module components/listings/capture-spots/CaptureSpotInspector
 *
 * ⌨️ **Η εναλλακτική χωρίς σύρσιμο** (WCAG 2.5.7) για ό,τι κάνουν οι λαβές της κάτοψης. Η αλλαγή πάει στο **πρόχειρο** —
 *   η αποθήκευση είναι μία, στο τέλος.
 * 🛰️ **Τρία είδη, ένας επιλογέας** (§3.14): «Από το έδαφος» (κώνος) · «Από ψηλά» (αποτύπωμα) · «Δεν έχει θέση» (σχέδια,
 *   έγγραφα — δεν μετρά στο «X από Y»). Αλλαγή είδους **κρατά** θέση και κατεύθυνση: ο άνθρωπος δεν ξαναδουλεύει.
 * 🧭 **Τα μεταδεδομένα ΠΡΟΤΕΙΝΟΥΝ, δεν αποφασίζουν**: πυξίδα (μέσα σε κτίριο ξεφεύγει) και κλίση drone (όχι πάντα ακριβής)
 *   φαίνονται με την τιμή τους και εφαρμόζονται **μόνο** με «Χρήση».
 */

import { Button } from '@/components/ui/button';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { degToRad, normalizeAngleDeg, normalizeAngleDiff, radToDeg } from '@/lib/geometry/angle';
import {
  CAPTURE_EXEMPTION,
  captureKindOf,
  isPlacedCapture,
  MAX_PHOTO_FOV_RAD,
  MIN_PHOTO_FOV_RAD,
  type CaptureDeclaration,
  type CaptureKind,
  type GroundCaptureSpot,
} from '@/lib/listings/photo-capture-spot';
import { withCaptureKind, type PlacementSeed } from '@/lib/listings/photo-capture-spot-edit';

import { seedOfOverheadHint, type CompassHint, type OverheadHint } from './capture-spot-hints';
import {
  applyOverheadSuggestion,
  CaptureSpotFootprintInspector,
  OverheadSuggestion,
  overheadSuggestionApplies,
} from './CaptureSpotFootprintInspector';
import { CaptureSpotSuggestionCard } from './CaptureSpotSuggestionCard';
import { DegreeSlider } from './DegreeSlider';

const K = 'property-market:photoCaptureSpots';
const KINDS: readonly CaptureKind[] = ['ground', 'overhead', 'none'];

/** Κάτω από μία μοίρα η πρόταση **είναι** ήδη η τιμή — κανένα κουμπί που δεν αλλάζει τίποτα. */
const SAME_HEADING_RAD = degToRad(1);

interface CaptureSpotInspectorProps {
  readonly name: string;
  /** Η δήλωση της επιλεγμένης — `null` ⇒ δεν έχει δηλωθεί τίποτα ακόμη. */
  readonly declaration: CaptureDeclaration | null;
  /** Με τι θα γεννηθεί η επόμενη τοποθέτηση (όσο δεν υπάρχει θέση). */
  readonly pendingSeed: PlacementSeed;
  /** Ο σπόρος κάθε είδους με τα **γεγονότα** της φωτογραφίας (πεδίο φακού, αναλογία) — από τον διάλογο. */
  readonly seedOf: (kind: PlacementSeed['kind']) => PlacementSeed;
  readonly compass: CompassHint;
  readonly overhead: OverheadHint;
  /** Ο βορράς της κάτοψης όπου μιλάμε είναι δηλωμένος. */
  readonly northKnown: boolean;
  readonly onChange: (next: CaptureDeclaration | null) => void;
  readonly onPendingSeed: (seed: PlacementSeed) => void;
}

const wholeDegrees = (rad: number) => Math.round(normalizeAngleDeg(radToDeg(rad))) % 360;

function CompassSuggestion({ spot, compass, onChange }: {
  readonly spot: GroundCaptureSpot;
  readonly compass: CompassHint;
  readonly onChange: (next: GroundCaptureSpot) => void;
}) {
  const { t } = useTranslation(['property-market']);
  if (compass.kind === 'needsNorth') {
    return <p className="m-0 text-xs text-muted-foreground">{t(`${K}.north.compassNeedsNorth`)}</p>;
  }
  if (compass.kind !== 'suggest' || Math.abs(normalizeAngleDiff(compass.headingRad - spot.headingRad)) < SAME_HEADING_RAD) {
    return null;
  }
  return (
    <CaptureSpotSuggestionCard onUse={() => onChange({ ...spot, headingRad: compass.headingRad })}>
      <p className="m-0">{t(`${K}.north.compassSuggestion`, { degrees: wholeDegrees(compass.headingRad) })}</p>
    </CaptureSpotSuggestionCard>
  );
}

function GroundInspector({ spot, compass, onChange }: {
  readonly spot: GroundCaptureSpot;
  readonly compass: CompassHint;
  readonly onChange: (next: GroundCaptureSpot) => void;
}) {
  const { t } = useTranslation(['property-market']);
  return (
    <>
      <DegreeSlider id="capture-spot-direction" label={t(`${K}.direction`)} min={0} max={359}
        value={wholeDegrees(spot.headingRad)}
        onValue={(degrees) => onChange({ ...spot, headingRad: degToRad(degrees) })} />
      <CompassSuggestion spot={spot} compass={compass} onChange={onChange} />
      <DegreeSlider id="capture-spot-fov" label={t(`${K}.fieldOfView`)}
        min={Math.ceil(radToDeg(MIN_PHOTO_FOV_RAD))} max={Math.floor(radToDeg(MAX_PHOTO_FOV_RAD))}
        value={Math.round(radToDeg(spot.fovRad))} onValue={(degrees) => onChange({ ...spot, fovRad: degToRad(degrees) })} />
    </>
  );
}

/** Ο επιλογέας είδους — ο ΕΝΑΣ δρόμος προς κάθε από τα τρία (καμία κρυφή κατάσταση). */
function KindPicker({ value, onValue }: { readonly value: CaptureKind; readonly onValue: (kind: CaptureKind) => void }) {
  const { t } = useTranslation(['property-market']);
  const labels: Readonly<Record<CaptureKind, string>> = {
    ground: t(`${K}.kind.ground`),
    overhead: t(`${K}.kind.overhead`),
    none: t(`${K}.kind.none`),
  };
  return (
    <SegmentedControl value={value} onValueChange={onValue} aria-label={t(`${K}.kind.label`)}>
      {KINDS.map((kind) => <SegmentedControlItem key={kind} value={kind}>{labels[kind]}</SegmentedControlItem>)}
    </SegmentedControl>
  );
}

/** Η αλλαγή είδους — πάνω σε θέση την **μετατρέπει**· χωρίς θέση ορίζει με τι θα γεννηθεί η επόμενη. */
function changeKind(kind: CaptureKind, props: CaptureSpotInspectorProps): void {
  const { declaration, seedOf, onChange, onPendingSeed } = props;
  if (kind === 'none') return onChange(CAPTURE_EXEMPTION);
  if (isPlacedCapture(declaration)) return onChange(withCaptureKind(declaration, seedOf(kind)));
  if (declaration !== null) onChange(null);
  onPendingSeed(seedOf(kind));
}

/** Η πρόταση «από ψηλά» — πάνω σε θέση την εφαρμόζει· χωρίς θέση γίνεται ο σπόρος της πρώτης τοποθέτησης. */
function OverheadHintCard(props: CaptureSpotInspectorProps) {
  const { declaration, overhead, pendingSeed, seedOf, northKnown, onChange, onPendingSeed } = props;
  if (declaration?.kind === 'none') return null;
  const placed = isPlacedCapture(declaration) ? declaration : null;
  const target = placed?.kind === 'overhead' ? placed : null;
  if (!overheadSuggestionApplies(overhead, target)) return null;
  const seeded = seedOfOverheadHint(overhead);
  // Ήδη δεκτή για την επόμενη τοποθέτηση ⇒ τίποτα νέο να προτείνει.
  const accepted = placed === null && pendingSeed.kind === 'overhead'
    && pendingSeed.extent === seeded.extent && pendingSeed.headingRad === seeded.headingRad;
  if (accepted) return null;
  const use = () => {
    if (placed === null) return onPendingSeed({ ...seedOf('overhead'), ...seeded });
    const asOverhead = withCaptureKind(placed, seedOf('overhead'));
    if (asOverhead.kind === 'overhead') onChange(applyOverheadSuggestion(asOverhead, overhead));
  };
  return <OverheadSuggestion hint={overhead} northKnown={northKnown} onUse={use} />;
}

function InspectorBody(props: CaptureSpotInspectorProps) {
  const { t } = useTranslation(['property-market']);
  const { name, declaration, pendingSeed, compass, onChange } = props;
  if (declaration?.kind === 'none') return <p className="m-0 text-sm text-muted-foreground">{t(`${K}.exemptHint`, { name })}</p>;
  if (declaration === null) {
    // ⚠️ Κάθε κλειδί **ρητό** (ποτέ `t(μεταβλητή)`): ο αναλυτής του route slice (CHECK 3.34) πρέπει να το δει.
    const hint = pendingSeed.kind === 'overhead' ? t(`${K}.footprint.placeHint`, { name }) : t(`${K}.placeHint`, { name });
    return <p className="m-0 text-sm text-muted-foreground">{hint}</p>;
  }
  return (
    <>
      {declaration.kind === 'overhead'
        ? <CaptureSpotFootprintInspector spot={declaration} onChange={onChange} />
        : <GroundInspector spot={declaration} compass={compass} onChange={onChange} />}
      <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => onChange(null)}>
        {t(`${K}.remove`)}
      </Button>
    </>
  );
}

export function CaptureSpotInspector(props: CaptureSpotInspectorProps) {
  const kind = props.declaration === null ? props.pendingSeed.kind : captureKindOf(props.declaration);
  return (
    <section className="flex flex-col gap-3" aria-label={props.name}>
      <KindPicker value={kind} onValue={(next) => changeKind(next, props)} />
      <OverheadHintCard {...props} />
      <InspectorBody {...props} />
    </section>
  );
}
