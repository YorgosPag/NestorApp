'use client';

/**
 * @fileoverview 📏 **Η φόρμα «Ορισμός κλίμακας»** — πάνω από το σχέδιο, όσο ο άνθρωπος πατά τα σημεία (ADR-340 §3.13).
 * @related ./use-scale-calibration-tool (η κατάσταση και οι πράξεις) · ./ScaleCalibrationButton (το άνοιγμα)
 * @module components/shared/files/media/calibration/ScaleCalibrationPanel
 *
 * Τρεις δρόμοι, ο πιο σίγουρος πρώτος:
 *   1. **Δηλωμένη στο PDF** (AutoCAD/Revit/ArchiCAD/Bluebeam) — ένα κλικ.
 *   2. **Τυποποιημένη κλίμακα** (1:50 · 1:100) — από το φυσικό μέγεθος της σελίδας.
 *   3. **Δύο σημεία + γνωστή απόσταση** — με πρόταση κουμπώματος σε τυποποιημένη κλίμακα και μέτρηση ελέγχου.
 * 🎨 Μηδέν inline style (N.3) · σημασιολογικά στοιχεία (`aside` · `form` · `fieldset`) · κανένα σκληροκωδικευμένο κείμενο (N.11).
 */

import { useCallback, useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleButton } from '@/components/ui/toggle-button';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { CALIBRATION_UNITS, pixelDistance, type CalibrationUnit } from '@/lib/geometry/scale-calibration';
import {
  STANDARD_SCALE_RATIOS,
  SCALE_CHECK_WARN_RATIO,
  nearestStandardRatio,
  ratioOfMetresPerSourceWidth,
} from '@/lib/files/measurement-scale';
import { cn } from '@/lib/utils';

import type { KnownDistance, ScaleCalibrationTool } from './use-scale-calibration-tool';
import { MEASUREMENT_SCALE_ERROR_KEY } from './use-file-measurement-scale';

const K = 'floorplan.scale';

const UNIT_LABEL_KEY: Readonly<Record<CalibrationUnit, string>> = {
  mm: 'floorplan.calibrate.unitMm',
  cm: 'floorplan.calibrate.unitCm',
  m: 'floorplan.calibrate.unitM',
};

/** Ό,τι πληκτρολογείται για ένα τμήμα — ως κείμενο, ώστε το κενό πεδίο να μη γίνει «0». */
interface DistanceDraft {
  readonly value: string;
  readonly unit: CalibrationUnit;
}

const EMPTY_DRAFT: DistanceDraft = { value: '', unit: 'm' };

function knownOf(draft: DistanceDraft): KnownDistance | null {
  const distance = Number(draft.value);
  return Number.isFinite(distance) && distance > 0 ? { distance, unit: draft.unit } : null;
}

const roundRatio = (ratio: number): string => (ratio >= 100 ? Math.round(ratio).toString() : ratio.toFixed(1));

interface DistanceFieldsProps {
  readonly id: string;
  readonly draft: DistanceDraft;
  readonly onChange: (next: DistanceDraft) => void;
}

function DistanceFields({ id, draft, onChange }: DistanceFieldsProps) {
  const { t } = useTranslation(['files-media']);
  return (
    <fieldset className="grid grid-cols-[1fr_auto] items-end gap-2">
      <Label htmlFor={`${id}-distance`} className="col-span-2 text-xs">{t(`${K}.knownDistance`)}</Label>
      <Input id={`${id}-distance`} type="number" min={0} step="any" inputMode="decimal" value={draft.value}
        placeholder={t('floorplan.calibrate.realDistancePlaceholder')}
        onChange={(event) => onChange({ ...draft, value: event.target.value })} />
      <Select value={draft.unit} onValueChange={(value) => onChange({ ...draft, unit: CALIBRATION_UNITS.find((u) => u === value) ?? 'm' })}>
        <SelectTrigger aria-label={t('floorplan.calibrate.unitLabel')} className="w-28"><SelectValue /></SelectTrigger>
        <SelectContent>
          {CALIBRATION_UNITS.map((unit) => <SelectItem key={unit} value={unit}>{t(UNIT_LABEL_KEY[unit])}</SelectItem>)}
        </SelectContent>
      </Select>
    </fieldset>
  );
}

/** Δρόμος 1 — ό,τι δηλώνει ήδη το PDF. */
function EmbeddedSection({ tool }: { readonly tool: ScaleCalibrationTool }) {
  const { t } = useTranslation(['files-media']);
  const embedded = tool.facts?.embedded ?? [];
  if (embedded.length === 0) return null;
  return (
    <section className="space-y-1">
      <h4 className="text-xs font-medium">{t(`${K}.embeddedTitle`)}</h4>
      {embedded.slice(0, 3).map((fact, index) => (
        <Button key={index} type="button" size="sm" variant="secondary" className="w-full justify-start"
          disabled={tool.store.saving} onClick={() => void tool.saveEmbedded(fact)}>
          {t(`${K}.embeddedUse`, { label: fact.label || t(`${K}.embeddedUnnamed`) })}
        </Button>
      ))}
    </section>
  );
}

/** Δρόμος 2 — τυποποιημένη κλίμακα, μόνο όταν ξέρουμε το φυσικό μέγεθος της σελίδας. */
function PresetSection({ tool, check }: { readonly tool: ScaleCalibrationTool; readonly check: KnownDistance | null }) {
  const { t } = useTranslation(['files-media']);
  const [ratio, setRatio] = useState<string>('');
  if (tool.facts === null) return null;
  return (
    <section className="space-y-1">
      <h4 className="text-xs font-medium">{t(`${K}.presetTitle`)}</h4>
      <span className="flex gap-2">
        <Select value={ratio === '' ? undefined : ratio} onValueChange={setRatio}>
          <SelectTrigger aria-label={t(`${K}.presetTitle`)} className="flex-1">
            <SelectValue placeholder={t(`${K}.presetPlaceholder`)} />
          </SelectTrigger>
          <SelectContent>
            {STANDARD_SCALE_RATIOS.map((value) => (
              <SelectItem key={value} value={String(value)}>{t(`${K}.presetOption`, { ratio: value })}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" size="sm" disabled={ratio === '' || tool.store.saving}
          onClick={() => void tool.savePreset(Number(ratio), check)}>
          {t(`${K}.presetApply`)}
        </Button>
      </span>
    </section>
  );
}

interface ReferenceSummaryProps {
  readonly tool: ScaleCalibrationTool;
  readonly known: KnownDistance | null;
  readonly check: KnownDistance | null;
}

/** Η μέτρηση αναφοράς: pixel · ισοδύναμη κλίμακα · πρόταση κουμπώματος. */
function ReferenceSummary({ tool, known, check }: ReferenceSummaryProps) {
  const { t } = useTranslation(['files-media']);
  if (tool.reference === null) return <p className="m-0 text-xs text-muted-foreground">{t(`${K}.pickHint`)}</p>;
  const pixels = Math.round(pixelDistance(tool.reference.a, tool.reference.b));
  const metres = known === null ? null : tool.metresFromReference(known);
  const ratio = metres === null || tool.facts === null ? null : ratioOfMetresPerSourceWidth(metres, tool.facts.pageWidthPt);
  const snap = ratio === null ? null : nearestStandardRatio(ratio);
  return (
    <section className="space-y-1 text-xs">
      <p className="m-0 text-muted-foreground">{t(`${K}.measured`, { pixels })}</p>
      {ratio !== null && <p className="m-0">{t(`${K}.ratioApprox`, { ratio: roundRatio(ratio) })}</p>}
      {snap !== null && ratio !== null && Math.abs(ratio - snap) > 0.05 && (
        <Button type="button" size="sm" variant="outline" disabled={tool.store.saving}
          onClick={() => void tool.savePreset(snap, check)}>
          {t(`${K}.snapTo`, { ratio: snap })}
        </Button>
      )}
    </section>
  );
}

interface CheckSectionProps {
  readonly tool: ScaleCalibrationTool;
  readonly draft: DistanceDraft;
  readonly onDraft: (next: DistanceDraft) => void;
  readonly metres: number | null;
}

/** Η μέτρηση ελέγχου — δεύτερη γνωστή απόσταση, απόκλιση σε %. */
function CheckSection({ tool, draft, onDraft, metres }: CheckSectionProps) {
  const { t } = useTranslation(['files-media']);
  const checking = tool.target === 'check';
  const known = knownOf(draft);
  const deviation = metres === null || known === null ? null : tool.checkDeviation(metres, known);
  return (
    <section className="space-y-2">
      <ToggleButton pressed={checking} size="sm" variant="ghost"
        onClick={() => tool.setTarget(checking ? 'reference' : 'check')}>
        {t(`${K}.checkToggle`)}
      </ToggleButton>
      {checking && tool.check === null && <p className="m-0 text-xs text-muted-foreground">{t(`${K}.pickCheckHint`)}</p>}
      {tool.check !== null && <DistanceFields id="scale-check" draft={draft} onChange={onDraft} />}
      {deviation !== null && (
        <p role="status" className={cn('m-0 text-xs', Math.abs(deviation) > SCALE_CHECK_WARN_RATIO ? 'text-destructive' : 'text-muted-foreground')}>
          {t(`${K}.checkDeviation`, { percent: (deviation * 100).toFixed(2) })}{' '}
          {t(Math.abs(deviation) > SCALE_CHECK_WARN_RATIO ? `${K}.checkWarn` : `${K}.checkOk`)}
        </p>
      )}
    </section>
  );
}

const ERROR_KEY = MEASUREMENT_SCALE_ERROR_KEY;

/** Η τρέχουσα κλίμακα: επιβεβαίωση (κληρονομημένη) · καθαρισμός. */
function CurrentScaleActions({ tool }: { readonly tool: ScaleCalibrationTool }) {
  const { t } = useTranslation(['files-media']);
  const { status } = tool.resolved;
  const page = { page: 1 } as const;
  if (status !== 'calibrated' && status !== 'inherited' && status !== 'mismatch') return null;
  return (
    <span className="flex flex-wrap gap-2">
      {status === 'inherited' && (
        <Button type="button" size="sm" variant="secondary" disabled={tool.store.saving}
          onClick={() => void tool.store.send({ op: 'confirm', ...page })}>
          {t(`${K}.confirmInherited`)}
        </Button>
      )}
      <Button type="button" size="sm" variant="ghost" disabled={tool.store.saving}
        onClick={() => void tool.store.send({ op: 'clear', ...page })}>
        {t(`${K}.clear`)}
      </Button>
    </span>
  );
}

/** Σφάλμα (σταθερό αναγνωριστικό → μήνυμα) · Ακύρωση · Αποθήκευση. */
function PanelFooter({ tool, canSave }: { readonly tool: ScaleCalibrationTool; readonly canSave: boolean }) {
  const { t } = useTranslation(['files-media']);
  const { error, saving } = tool.store;
  return (
    <>
      {error !== null && <p role="alert" className="m-0 text-xs text-destructive">{t(`${K}.error.${ERROR_KEY[error]}`)}</p>}
      <footer className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" onClick={tool.stop} disabled={saving}>
          {t('floorplan.calibrate.cancel')}
        </Button>
        <Button type="submit" size="sm" disabled={!canSave || saving}>
          {saving ? t('floorplan.calibrate.saving') : t('floorplan.calibrate.save')}
        </Button>
      </footer>
    </>
  );
}

export interface ScaleCalibrationPanelProps {
  readonly tool: ScaleCalibrationTool;
  readonly className?: string;
}

/**
 * Ο τροχός του ζουμ ακούγεται **native** στο πλαίσιο (`use-wheel-zoom`, `passive: false`) — ένα React `onWheel` εδώ θα
 * έφτανε αργά. Native ακροατής στο ίδιο το `aside` σταματά τη φυσαλίδα πριν φτάσει στο πλαίσιο.
 */
function useWheelGuard() {
  return useCallback((node: HTMLElement | null) => {
    node?.addEventListener('wheel', (event) => event.stopPropagation(), { passive: true });
  }, []);
}

export function ScaleCalibrationPanel({ tool, className }: ScaleCalibrationPanelProps) {
  const { t } = useTranslation(['files-media']);
  const wheelGuard = useWheelGuard();
  const [reference, setReference] = useState<DistanceDraft>(EMPTY_DRAFT);
  const [check, setCheck] = useState<DistanceDraft>(EMPTY_DRAFT);
  const known = knownOf(reference);
  const knownCheck = tool.check === null ? null : knownOf(check);
  const metres = known === null ? null : tool.metresFromReference(known);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (known !== null) void tool.saveTwoPoint(known, knownCheck);
  };

  return (
    // ⚠️ Η φόρμα κάθεται ΜΕΣΑ στο πλαίσιο του ζουμ: πάτημα και τροχός εδώ ανήκουν στη φόρμα, όχι στην κάτοψη.
    <aside ref={wheelGuard} aria-label={t(`${K}.panelAria`)} onMouseDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
      className={cn('w-80 space-y-3 rounded-md border border-border bg-popover p-3 text-popover-foreground shadow-md', className)}>
      <h3 className="m-0 text-sm font-semibold">{t(`${K}.toolLabel`)}</h3>
      <p className="m-0 text-xs text-muted-foreground">{t(`${K}.status.${tool.resolved.status}`)}</p>
      <CurrentScaleActions tool={tool} />
      <EmbeddedSection tool={tool} />
      <PresetSection tool={tool} check={knownCheck} />
      <form onSubmit={onSubmit} className="space-y-3">
        <ReferenceSummary tool={tool} known={known} check={knownCheck} />
        {tool.reference !== null && <DistanceFields id="scale-reference" draft={reference} onChange={setReference} />}
        {tool.reference !== null && <CheckSection tool={tool} draft={check} onDraft={setCheck} metres={metres} />}
        <PanelFooter tool={tool} canSave={metres !== null} />
      </form>
    </aside>
  );
}
