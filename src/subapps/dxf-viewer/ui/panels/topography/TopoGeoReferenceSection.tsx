'use client';

/**
 * ADR-650 M10 — «Γεωαναφορά»: κουμπώνει το αρχιτεκτονικό DXF πάνω στο τοπογραφικό
 * (Revit Shared Coordinates). Δύο δρόμοι, όπως αποφάσισε ο Giorgio:
 *   - «Αυτόματο κούμπωμα» — robust-center μετατόπιση (γρήγορη εκτίμηση, Εύρημα #1).
 *   - «Κοινό σημείο» — pick γνωστού σημείου στο σχέδιο + πληκτρολόγηση ΕΓΣΑ (1 σημείο =
 *     μετατόπιση· 2 σημεία = + στροφή). Rigid (χωρίς κλίμακα).
 *
 * Το transform είναι per-project (ένα IfcSite, ADR-369 `basePoint`/`northRotation`):
 * optimistic `setGeoReference` (οι ισοϋψείς κουμπώνουν live) + debounce-free persist στο
 * Project. LOW-freq consumer (ADR-040 — επιτρεπτό `useSyncExternalStore`).
 *
 * i18n `dxf-viewer-panels` (`topography.geoRef.*`), no inline styles, semantic structure.
 */

import * as React from 'react';
import { useTranslation } from '@/i18n';
import type { Point2D } from '../../../rendering/types/Types';
import { useLevels } from '../../../systems/levels';
import { resolveActiveProjectScope } from '../../../systems/levels/level-floor-resolution';
import { toolStateStore, useActiveTool } from '../../../stores/ToolStateStore';
import { getTopoState } from '../../../systems/topography/TopoPointStore';
import {
  getGeoReference, setGeoReference, subscribeGeoReference,
} from '../../../systems/geo-referencing/geo-reference-store';
import {
  getGeoRefPickState, subscribeGeoRefPick, armGeoRefPick, disarmGeoRefPick, clearGeoRefPicks,
  type GeoRefPickSlot,
} from '../../../systems/geo-referencing/geo-ref-pick-store';
import {
  fromOnePointPair, fromTwoPointPairs, pointPairScaleRatio,
} from '../../../systems/geo-referencing/geo-transform';
import {
  autoMatchToSurvey, proposeRobustCenterAlignment, type GeoMatchResult,
} from '../../../systems/geo-referencing/geo-auto-match';
import { TopoGeoMatchResultCard } from './TopoGeoMatchResultCard';
import {
  persistProjectGeoReference, clearProjectGeoReference,
} from '../../../systems/geo-referencing/geo-reference-persistence';
import styles from './TopographyPanel.module.css';

const M_TO_MM = 1000;
const MM_TO_M = 0.001;

interface Status { readonly text: string; readonly error: boolean }
interface EgsaInput { x: string; y: string }
type TFn = ReturnType<typeof useTranslation>['t'];

function parseNum(s: string): number | null {
  const v = Number(s);
  return s.trim() !== '' && Number.isFinite(v) ? v : null;
}

/** EGSA metres → canonical-mm world point, or `null` if either axis is blank/invalid. */
function egsaToWorldMm(e: EgsaInput): Point2D | null {
  const x = parseNum(e.x);
  const y = parseNum(e.y);
  return x !== null && y !== null ? { x: x * M_TO_MM, y: y * M_TO_MM } : null;
}

export function TopoGeoReferenceSection(): React.JSX.Element {
  const { t } = useTranslation('dxf-viewer-panels');
  const { levels, currentLevelId, getLevelScene, saveContext } = useLevels();
  const pickActive = useActiveTool() === 'geo-ref-anchor';

  const pick = React.useSyncExternalStore(subscribeGeoRefPick, getGeoRefPickState, getGeoRefPickState);
  const geo = React.useSyncExternalStore(subscribeGeoReference, getGeoReference, getGeoReference);

  const [egsa, setEgsa] = React.useState<[EgsaInput, EgsaInput]>([{ x: '', y: '' }, { x: '', y: '' }]);
  const [status, setStatus] = React.useState<Status | null>(null);
  /** ADR-650 §M10e — the proposal awaiting the engineer's «Εφαρμογή». Never auto-applied. */
  const [match, setMatch] = React.useState<GeoMatchResult | null>(null);
  /** ADR-650 §M10e v24 — the matcher is a few hundred ms of blocking work· see `onAutoMatch`. */
  const [matching, setMatching] = React.useState(false);

  const projectId = resolveActiveProjectScope({ saveContext, levels, currentLevelId }).projectId; // ADR-957 §3.4

  const onEgsa = React.useCallback((slot: GeoRefPickSlot, axis: 'x' | 'y', value: string) => {
    setEgsa((prev) => {
      const next: [EgsaInput, EgsaInput] = [{ ...prev[0] }, { ...prev[1] }];
      next[slot][axis] = value;
      return next;
    });
  }, []);

  const onArm = React.useCallback((slot: GeoRefPickSlot) => {
    armGeoRefPick(slot);
    toolStateStore.selectTool('geo-ref-anchor');
  }, []);

  const persist = React.useCallback(async (g: ReturnType<typeof getGeoReference>) => {
    if (!projectId || !g) return;
    try {
      await persistProjectGeoReference(projectId, g);
    } catch {
      setStatus({ text: t('topography.geoRef.status.saveError'), error: true });
    }
  }, [projectId, t]);

  /**
   * ADR-782 §15 — «Αυτόματο κούμπωμα» is a PROPOSAL, exactly like the matcher.
   *
   * 🔴 It used to call `setGeoReference` + `persist` here and report SUCCESS, without the
   * estimate ever being scored. Measured on a real project: it moved `Project.basePoint`
   * **23,185 m** and said «ολοκληρώθηκε», while the same subsystem's verifier would have
   * answered «0 inliers από 84, απαιτούνται 26». Nothing writes from this handler any more —
   * the evidence goes to the same card, and «Εφαρμογή» is the engineer's.
   */
  const onAutoAlign = React.useCallback(() => {
    const scene = currentLevelId ? getLevelScene(currentLevelId) : null;
    const surveyPoints = getTopoState().surfaces.existing.points;
    if (!scene || scene.entities.length === 0 || surveyPoints.length === 0) {
      setStatus({ text: t('topography.geoRef.status.autoNoData'), error: true });
      return;
    }
    setStatus(null);
    setMatch(proposeRobustCenterAlignment({
      entities: scene.entities,
      layersById: scene.layersById,
      ...(scene.sourceOrigin ? { sourceOrigin: scene.sourceOrigin } : {}),
      surveyPoints,
    }));
  }, [currentLevelId, getLevelScene, t]);

  const onAutoMatch = React.useCallback(() => {
    const scene = currentLevelId ? getLevelScene(currentLevelId) : null;
    const surveyPoints = getTopoState().surfaces.existing.points;
    if (!scene || scene.entities.length === 0 || surveyPoints.length === 0) {
      setStatus({ text: t('topography.geoRef.match.noData'), error: true });
      return;
    }
    setStatus(null);
    setMatching(true);

    // ADR-650 §M10e v24 — the match is SYNCHRONOUS and, measured on a 1 900-entity drawing,
    // ~250 ms when it finds an answer and ~570 ms when it proves there is none. React does not
    // paint between `setMatching(true)` and a blocking call in the same tick, so without this
    // the button would sit silent for the whole run and the user would read that as «nothing
    // happened» and click again. Two frames is the idiom that guarantees the busy label has
    // actually reached the screen. `startTransition` cannot help: there is no interruptible
    // render here, only one long call.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      try {
        setMatch(autoMatchToSurvey({
          entities: scene.entities,
          layersById: scene.layersById,
          ...(scene.sourceOrigin ? { sourceOrigin: scene.sourceOrigin } : {}),
          surveyPoints,
        }));
      } finally {
        // `finally`, so a throw inside the matcher cannot leave the panel permanently busy.
        setMatching(false);
      }
    }));
  }, [currentLevelId, getLevelScene, t]);

  const onApplyMatch = React.useCallback(async () => {
    if (!match?.geo) return;
    setGeoReference(match.geo);
    await persist(match.geo);
    setMatch(null);
    setStatus({ text: t('topography.geoRef.match.applied'), error: false });
  }, [match, persist, t]);

  const onDismissMatch = React.useCallback(() => setMatch(null), []);

  const onApply = React.useCallback(async () => {
    const p0 = pick.points[0];
    const w0 = egsaToWorldMm(egsa[0]);
    if (!p0 || !w0) {
      setStatus({ text: t('topography.geoRef.status.needPoint'), error: true });
      return;
    }
    const p1 = pick.points[1];
    const w1 = egsaToWorldMm(egsa[1]);
    const next = p1 && w1 ? fromTwoPointPairs(p0, p1, w0, w1) : fromOnePointPair(p0, w0);
    if (p1 && w1) {
      const ratio = pointPairScaleRatio(p0, p1, w0, w1);
      if (Math.abs(ratio - 1) > 0.05) {
        setStatus({ text: t('topography.geoRef.scaleWarn', { ratio: ratio.toFixed(3) }), error: true });
      }
    }
    setGeoReference(next);
    await persist(next);
    setStatus((s) => s?.error ? s : { text: t('topography.geoRef.status.applied'), error: false });
  }, [pick.points, egsa, persist, t]);

  const onClear = React.useCallback(async () => {
    setGeoReference(null);
    clearGeoRefPicks();
    setEgsa([{ x: '', y: '' }, { x: '', y: '' }]);
    if (pickActive) toolStateStore.deselectTool();
    if (projectId) {
      try { await clearProjectGeoReference(projectId); } catch { /* keep optimistic clear */ }
    }
    setStatus({ text: t('topography.geoRef.status.cleared'), error: false });
  }, [pickActive, projectId, t]);

  const activeLabel = geo
    ? t('topography.geoRef.active', {
        x: (geo.originWorld.x * MM_TO_M).toFixed(2),
        y: (geo.originWorld.y * MM_TO_M).toFixed(2),
        rot: geo.rotationDeg.toFixed(2),
      })
    : t('topography.geoRef.inactive');

  return (
    <section className={styles.field}>
      <h3 className={styles.label}>{t('topography.geoRef.title')}</h3>
      <p className={styles.subtitle}>{t('topography.geoRef.hint')}</p>

      <section className={styles.field}>
        <h3 className={styles.label}>{t('topography.geoRef.match.title')}</h3>
        <p className={styles.subtitle}>{t('topography.geoRef.match.hint')}</p>
        <button
          type="button"
          className={styles.generateButton}
          onClick={onAutoMatch}
          disabled={matching}
          aria-busy={matching}
        >
          {t(matching ? 'topography.geoRef.match.running' : 'topography.geoRef.match.run')}
        </button>
      </section>

      <button type="button" className={styles.generateButton} onClick={onAutoAlign}>
        {t('topography.geoRef.autoAlign')}
      </button>
      <p className={styles.subtitle}>{t('topography.geoRef.autoAlignHint')}</p>

      {/* ONE card for BOTH producers, below both buttons. It used to live inside the matcher's
          section — with «Αυτόματο κούμπωμα» now proposing too, a card rendered there would
          describe the button underneath it. */}
      {match && (
        <TopoGeoMatchResultCard result={match} onApply={onApplyMatch} onDismiss={onDismissMatch} />
      )}

      <PointRow slot={0} labelKey="topography.geoRef.point1" local={pick.points[0]}
        armed={pickActive && pick.armedSlot === 0} egsa={egsa[0]} onArm={onArm} onEgsa={onEgsa} t={t} />
      <PointRow slot={1} labelKey="topography.geoRef.point2" local={pick.points[1]}
        armed={pickActive && pick.armedSlot === 1} egsa={egsa[1]} onArm={onArm} onEgsa={onEgsa} t={t} />

      <div className={styles.row}>
        <button type="button" className={styles.generateButton} onClick={onApply} disabled={!pick.points[0]}>
          {t('topography.geoRef.apply')}
        </button>
        <button type="button" className={styles.generateButton} onClick={onClear}>
          {t('topography.geoRef.clear')}
        </button>
      </div>

      <p className={styles.status}>{activeLabel}</p>
      {status && (
        <p className={`${styles.status} ${status.error ? styles.statusError : ''}`}>{status.text}</p>
      )}
    </section>
  );
}

interface PointRowProps {
  readonly slot: GeoRefPickSlot;
  readonly labelKey: string;
  readonly local: Point2D | null;
  readonly armed: boolean;
  readonly egsa: EgsaInput;
  readonly onArm: (slot: GeoRefPickSlot) => void;
  readonly onEgsa: (slot: GeoRefPickSlot, axis: 'x' | 'y', value: string) => void;
  readonly t: TFn;
}

function PointRow(props: PointRowProps): React.JSX.Element {
  const { slot, labelKey, local, armed, egsa, onArm, onEgsa, t } = props;
  const localLabel = local
    ? t('topography.geoRef.picked', { x: (local.x * MM_TO_M).toFixed(2), y: (local.y * MM_TO_M).toFixed(2) })
    : t('topography.geoRef.notPicked');
  return (
    <section className={styles.field}>
      <h3 className={styles.label}>{t(labelKey)}</h3>
      <button
        type="button"
        className={`${styles.generateButton} ${armed ? styles.toolActive : ''}`}
        onClick={() => onArm(slot)}
        aria-pressed={armed}
      >
        {t(armed ? 'topography.geoRef.picking' : 'topography.geoRef.pick')}
      </button>
      <p className={styles.status}>{localLabel}</p>
      <div className={styles.row}>
        <input
          className={styles.input} type="number" inputMode="decimal"
          placeholder={t('topography.geoRef.egsaX')} aria-label={t('topography.geoRef.egsaX')}
          value={egsa.x} onChange={(e) => onEgsa(slot, 'x', e.target.value)}
        />
        <input
          className={styles.input} type="number" inputMode="decimal"
          placeholder={t('topography.geoRef.egsaY')} aria-label={t('topography.geoRef.egsaY')}
          value={egsa.y} onChange={(e) => onEgsa(slot, 'y', e.target.value)}
        />
      </div>
    </section>
  );
}
