'use client';

/**
 * @fileoverview **Ο πίνακας «Επίπεδα» του gallery — ΕΝΑΣ για PDF (OCG) και DXF** (ADR-340 · ADR-941). Δένει στο πλάι του
 *   σχεδίου (Bluebeam · Acrobat): ο καμβάς στενεύει, δεν σκεπάζεται — και ο τροχός/το σύρσιμο μέσα στον πίνακα δεν
 *   μετακινεί ποτέ το σχέδιο.
 * @related ./useFloorplanLayers (το μοντέλο) · ./FloorplanLayerTree (το δέντρο) · ./FloorplanLayerViews (όψεις · επαναφορά) ·
 *   lib/drawing-layers/drawing-layer-model (`filterLayerTree` · `showAllLayers` · `hideAllLayers`)
 * @module components/shared/files/media/FloorplanLayersPanel
 *
 * 🔑 **Ό,τι γίνεται, λέγεται** (`role="status"`): «κάντε κλικ στο σχέδιο», «βρέθηκε: …», «δεν βρέθηκε επίπεδο», επίπεδα
 *   αποθηκευμένης επιλογής που δεν υπάρχουν πια — ποτέ σιωπηλή αλλαγή.
 * 🔑 Σημασιολογικά στοιχεία (`aside` · `header` · `section role=search` · `footer`), μηδέν inline style, όλα μέσω i18n.
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Crosshair, Layers, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToggleButton } from '@/components/ui/toggle-button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useContainerClass } from '@/hooks/media/useContainerClass';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  filterLayerTree, hideAllLayers, leafKeysOf, showAllLayers, type DrawingLayerNode,
} from '@/lib/drawing-layers/drawing-layer-model';
import { cn } from '@/lib/utils';

import { FloorplanLayerTree } from './FloorplanLayerTree';
import { FloorplanLayerViews } from './FloorplanLayerViews';
import type { FloorplanLayersPanelModel } from './useFloorplanLayers';

const K = 'files-media:floorplan.layers';

export interface FloorplanLayersPanelProps {
  readonly model: FloorplanLayersPanelModel;
  readonly onClose: () => void;
  readonly className?: string;
}

function nameOf(nodes: readonly DrawingLayerNode[], key: string): string | null {
  for (const node of nodes) {
    if (node.key === key) return node.name;
    const inner = nameOf(node.children, key);
    if (inner !== null) return inner;
  }
  return null;
}

function PanelHeader({ model, onClose }: FloorplanLayersPanelProps) {
  const { t } = useTranslation(['files-media']);
  return (
    <header className="flex items-center gap-2 border-b px-3 py-2">
      <Layers className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
        {t(`${K}.toolLabel`)}
        <span className="ml-2 text-xs font-normal text-muted-foreground">{t(model.kind === 'pdf' ? `${K}.kindPdf` : `${K}.kindDxf`)}</span>
      </h2>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" aria-label={t(`${K}.close`)} onClick={onClose}>
            <X className="h-4 w-4" aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t(`${K}.close`)}</TooltipContent>
      </Tooltip>
    </header>
  );
}

function BulkActions({ model }: { readonly model: FloorplanLayersPanelModel }) {
  const { t } = useTranslation(['files-media']);
  const visible = model.leafCount - leafKeysOf(model.tree).filter((key) => model.hidden.has(key)).length;
  return (
    <section className="flex flex-col gap-1.5 border-b px-3 py-2">
      <p className="text-xs text-muted-foreground">{t(`${K}.summary`, { visible, total: model.leafCount })}</p>
      <span className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={model.hidden.size === 0}
          onClick={() => model.setHidden(showAllLayers())}>{t(`${K}.showAll`)}</Button>
        <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={visible === 0}
          onClick={() => model.setHidden(hideAllLayers(model.tree))}>{t(`${K}.hideAll`)}</Button>
        <ToggleButton pressed={model.pick.active} variant="outline" size="sm" className="ml-auto h-7 gap-1 px-2 text-xs"
          onClick={model.pick.active ? model.pick.cancel : model.pick.start}>
          <Crosshair className="h-3.5 w-3.5" aria-hidden />
          {t(`${K}.pick`)}
        </ToggleButton>
      </span>
    </section>
  );
}

/** Η μία γραμμή κατάστασης: τι περιμένει η επιλογή, τι βρήκε — ή τίποτα. */
function PickStatus({ model }: { readonly model: FloorplanLayersPanelModel }) {
  const { t } = useTranslation(['files-media']);
  const { active, result } = model.pick;
  const found = result?.key ? nameOf(model.tree, result.key) : null;
  const message = active ? t(`${K}.pickActive`)
    : result === null ? null
      : found !== null ? t(`${K}.pickFound`, { name: found }) : t(`${K}.pickNone`);
  return (
    <p role="status" className={cn('px-3 text-xs', message ? 'py-1.5 text-muted-foreground' : 'sr-only')}>
      {message}
    </p>
  );
}

function UnmatchedNotice({ names }: { readonly names: readonly string[] }) {
  const { t } = useTranslation(['files-media']);
  if (names.length === 0) return null;
  return (
    <p role="status" className="mx-3 my-1.5 rounded-sm bg-muted px-2 py-1.5 text-xs text-muted-foreground">
      {t(`${K}.unmatched`, { count: names.length, names: names.join(' · ') })}
    </p>
  );
}

export function FloorplanLayersPanel({ model, onClose, className }: FloorplanLayersPanelProps) {
  const { t } = useTranslation(['files-media']);
  const [query, setQuery] = useState('');
  const nodes = useMemo(() => filterLayerTree(model.tree, query), [model.tree, query]);
  // Ό,τι βρέθηκε στο σχέδιο πρέπει να φαίνεται στη λίστα: η αναζήτηση που το κρύβει καθαρίζει.
  const pickedKey = model.pick.result?.key ?? null;
  useEffect(() => {
    if (pickedKey !== null && !leafKeysOf(nodes).includes(pickedKey)) setQuery('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.pick.result]);

  return (
    <aside aria-label={t(`${K}.panelAria`)} className={cn('flex min-h-0 flex-col bg-background', className)}>
      <PanelHeader model={model} onClose={onClose} />
      <FloorplanLayerViews model={model} />
      <section role="search" className="border-b px-3 py-2">
        <Label htmlFor="floorplan-layer-search" className="sr-only">{t(`${K}.searchLabel`)}</Label>
        <Input id="floorplan-layer-search" type="search" value={query} className="h-8 text-sm"
          placeholder={t(`${K}.searchPlaceholder`)} onChange={(event) => setQuery(event.target.value)} />
      </section>
      <BulkActions model={model} />
      <PickStatus model={model} />
      <UnmatchedNotice names={model.unmatched} />
      {nodes.length > 0
        ? <FloorplanLayerTree model={model} nodes={nodes} searching={query.trim().length > 0} />
        : <p className="flex-1 px-3 py-4 text-sm text-muted-foreground">{t(`${K}.noResults`, { query })}</p>}
      {!model.persistent && (
        <footer className="border-t px-3 py-2 text-xs text-muted-foreground">{t(`${K}.sessionOnly`)}</footer>
      )}
    </aside>
  );
}

/**
 * Κάτω από αυτό το πλάτος (rem) ο πίνακας δεν χωρά δίπλα στο σχέδιο χωρίς να το πνίξει (κάτοψη < ~23rem) ⇒ πάει από κάτω,
 * όπως τα φύλλα επιπέδων των εφαρμογών κινητού (Google Maps «Layers»).
 */
const LAYERS_DOCK_SIDE_MIN_REM = 40;

export interface FloorplanLayersDockProps {
  /** `null` ⇒ κλειστός πίνακας: το σχέδιο παίρνει όλο τον χώρο. */
  readonly model: FloorplanLayersPanelModel | null;
  readonly onClose: () => void;
  /** Το σχέδιο (το `<figure>` του καμβά). */
  readonly children: ReactNode;
}

/**
 * Σχέδιο + πίνακας «Επίπεδα» σε ΜΙΑ διάταξη: δίπλα όταν χωρά, από κάτω όταν όχι — το κρίνει ο χώρος του περιέκτη, όχι
 * το παράθυρο (ADR-912 §2.1). Ο πίνακας είναι ΕΞΩ από το `<figure>`, άρα τα gestures ζουμ/μετατόπισης δεν τον αγγίζουν.
 */
export function FloorplanLayersDock({ model, onClose, children }: FloorplanLayersDockProps) {
  const ref = useRef<HTMLElement>(null);
  const side = useContainerClass(ref, LAYERS_DOCK_SIDE_MIN_REM, { zeroWidth: 'measuring' }) !== 'narrow';
  return (
    <section ref={ref} className={cn('flex min-h-0 flex-1', side ? 'flex-row' : 'flex-col')}>
      {children}
      {model && (
        <FloorplanLayersPanel model={model} onClose={onClose}
          className={side ? 'w-72 shrink-0 border-l' : 'max-h-[50%] shrink-0 border-t'} />
      )}
    </section>
  );
}
