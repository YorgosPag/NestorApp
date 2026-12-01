'use client';

/**
 * @fileoverview **Το δέντρο του πίνακα «Επίπεδα»** — ARIA tree (WAI-ARIA APG Tree View) με μάτι, «μόνο αυτό», μετρητή
 *   περιεχομένου και σήμανση κενών (ADR-340).
 * @related ./FloorplanLayersPanel (ο κάτοχος) · ./useFloorplanLayers (`FloorplanLayersPanelModel`) ·
 *   lib/drawing-layers/drawing-layer-model (οι πράξεις: toggle · isolate · κατάσταση κόμβου) · lib/a11y/tree-navigation
 *   (ο ΕΝΑΣ πυρήνας πληκτρολογίου — πρότυπο: file-manager/PdfOutlineTree)
 * @module components/shared/files/media/FloorplanLayerTree
 *
 * 🔑 **Πληκτρολόγιο (APG)**: ↑↓ Home End · → ← άνοιγμα/κλείσιμο ομάδας · **Space/Enter** = μάτι · **Alt+Enter** = μόνο αυτό.
 *   Roving tabindex: ΕΝΑ στοιχείο στο Tab· τα κουμπιά της γραμμής είναι για ποντίκι (`tabIndex=-1`), όπως ορίζει το APG.
 * 🔑 **Η κατάσταση λέγεται, δεν χρωματίζεται μόνο**: `aria-checked` true/false/**mixed** (ομάδα με μερικά κρυφά) + εικονίδιο
 *   ματιού ανοιχτό/κλειστό + αχνό κείμενο.
 * 🔑 **Hover ή εστίαση σε γραμμή ⇒ τονισμός στον καμβά** (Figma)· «Επιλογή από το σχέδιο» ⇒ η γραμμή αποκαλύπτεται και εστιάζεται.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { ChevronRight, Eye, EyeOff, Focus } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { nextTreeAction, type TreeNavItem } from '@/lib/a11y/tree-navigation';
import {
  isGroupNode, isolateLayerNode, layerNodeState, toggleLayerNode, type DrawingLayerNode, type LayerNodeState,
} from '@/lib/drawing-layers/drawing-layer-model';
import { cn } from '@/lib/utils';

import type { FloorplanLayersPanelModel } from './useFloorplanLayers';

const K = 'files-media:floorplan.layers';

export interface FloorplanLayerTreeProps {
  readonly model: FloorplanLayersPanelModel;
  /** Το δέντρο μετά την αναζήτηση. */
  readonly nodes: readonly DrawingLayerNode[];
  /** Με αναζήτηση όλες οι ομάδες ανοιχτές — αλλιώς ένα ταίριασμα θα έμενε κρυμμένο. */
  readonly searching: boolean;
}

const ARIA_CHECKED: Readonly<Record<LayerNodeState, 'true' | 'false' | 'mixed'>> = {
  on: 'true', off: 'false', mixed: 'mixed',
};

function flatten(nodes: readonly DrawingLayerNode[]): DrawingLayerNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

/** Οι πρόγονοι (ομάδες) του κλειδιού, από τη ρίζα — κενό όταν είναι στη ρίζα ή δεν υπάρχει. */
function ancestorsOf(nodes: readonly DrawingLayerNode[], key: string): string[] | null {
  for (const node of nodes) {
    if (node.key === key) return [];
    const inner = ancestorsOf(node.children, key);
    if (inner) return [node.key, ...inner];
  }
  return null;
}

function visibleItems(
  nodes: readonly DrawingLayerNode[], open: (key: string) => boolean, parentId: string | null = null,
): TreeNavItem[] {
  return nodes.flatMap((node) => {
    const group = isGroupNode(node);
    const expanded = group && open(node.key);
    const item: TreeNavItem = { id: node.key, parentId, hasChildren: group, expanded };
    return expanded ? [item, ...visibleItems(node.children, open, node.key)] : [item];
  });
}

/** Ανοιχτές ομάδες (αρχικά όλες: 34 επίπεδα χωρούν, κανείς δεν ψάχνει σε κλειστά) + εστίαση + αποκάλυψη μετά από επιλογή. */
function useTreeState(model: FloorplanLayersPanelModel) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [focusId, setFocusId] = useState<string | null>(null);
  /** Γραμμή που πρέπει να πάρει την εστίαση μόλις υπάρξει στο DOM (μετά το άνοιγμα των προγόνων της). */
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const toggle = useCallback((key: string, open?: boolean) => setCollapsed((prev) => {
    const next = new Set(prev);
    if (open ?? next.has(key)) next.delete(key); else next.add(key);
    return next;
  }), []);
  const picked = model.pick.result;
  useEffect(() => {
    if (!picked?.key) return;
    const ancestors = ancestorsOf(model.tree, picked.key) ?? [];
    setCollapsed((prev) => (ancestors.some((key) => prev.has(key))
      ? new Set([...prev].filter((key) => !ancestors.includes(key))) : prev));
    setFocusId(picked.key);
    setPendingFocus(picked.key);
    // Μόνο νέα απάντηση (seq) — όχι κάθε αλλαγή του δέντρου (μετρητές που φτάνουν αργότερα).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);
  return { collapsed, toggle, focusId, setFocusId, pendingFocus, clearPendingFocus: () => setPendingFocus(null) };
}

function LayerContentCount({ node }: { readonly node: DrawingLayerNode }) {
  const { t } = useTranslation(['files-media']);
  if (node.contentCount === null) return null;
  if (node.contentCount > 0) {
    return <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t(`${K}.items`, { count: node.contentCount })}</span>;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="outline" className="shrink-0 px-1.5 py-0 text-[0.65rem] font-normal text-muted-foreground">
          {t(`${K}.empty`)}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>{t(`${K}.emptyHint`)}</TooltipContent>
    </Tooltip>
  );
}

interface RowContext {
  readonly model: FloorplanLayersPanelModel;
  readonly collapsed: ReadonlySet<string>;
  readonly searching: boolean;
  readonly tabStopId: string | null;
  readonly toggleGroup: (key: string) => void;
  readonly onFocusItem: (key: string) => void;
}

function RowIconButton({ label, onClick, children, className }: {
  readonly label: string; readonly onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  readonly children: React.ReactNode; readonly className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" tabIndex={-1} aria-label={label} onClick={onClick}
          className={cn('shrink-0 rounded-sm p-1 text-muted-foreground hover:bg-muted hover:text-foreground', className)}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function LayerRowLine({ node, state, open, ctx }: {
  readonly node: DrawingLayerNode; readonly state: LayerNodeState; readonly open: boolean; readonly ctx: RowContext;
}) {
  const { t } = useTranslation(['files-media']);
  const { model } = ctx;
  const group = isGroupNode(node);
  const onEye = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    model.setHidden(event.altKey ? isolateLayerNode(model.tree, node) : toggleLayerNode(node, model.hidden));
    // ADR-955 Δ15 — ο δείκτης μένει πάνω στη γραμμή μετά το κλικ: ο τονισμός (που δείχνει και τα κρυφά) θα ζωγράφιζε
    // ακόμη το layer που μόλις κρύφτηκε, σαν να μην κρύφτηκε. Σβήνει εδώ· ξανανάβει μόνο όταν ο δείκτης ξαναμπεί.
    model.setHoveredKey(null);
  };
  return (
    <div className={cn('group/row flex items-center gap-1 rounded-sm py-0.5 pr-1 text-sm',
      model.hoveredKey === node.key ? 'bg-accent' : 'hover:bg-muted', state === 'off' && 'text-muted-foreground')}>
      {group ? (
        <button type="button" tabIndex={-1} aria-hidden onClick={(event) => { event.stopPropagation(); ctx.toggleGroup(node.key); }}
          className="shrink-0 rounded-sm p-0.5 hover:bg-muted">
          <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-90')} />
        </button>
      ) : <span aria-hidden className="w-[18px] shrink-0" />}
      <RowIconButton label={t(state === 'on' ? `${K}.hideLayer` : `${K}.showLayer`, { name: node.name })} onClick={onEye}>
        {state === 'off' ? <EyeOff className="h-3.5 w-3.5" aria-hidden /> : <Eye className={cn('h-3.5 w-3.5', state === 'mixed' && 'opacity-60')} aria-hidden />}
      </RowIconButton>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{node.name}</span>
        {/* ADR-955 Δ16 — η «Description» του αρχείου (AutoCAD Layer Properties Manager), δεύτερη αχνή γραμμή. */}
        {node.description && <span className="truncate text-xs text-muted-foreground">{node.description}</span>}
      </span>
      <LayerContentCount node={node} />
      <RowIconButton label={t(`${K}.isolateLayer`, { name: node.name })} className="opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
        onClick={(event) => { event.stopPropagation(); model.setHidden(isolateLayerNode(model.tree, node)); }}>
        <Focus className="h-3.5 w-3.5" aria-hidden />
      </RowIconButton>
    </div>
  );
}

function LayerRow({ node, depth, ctx }: { readonly node: DrawingLayerNode; readonly depth: number; readonly ctx: RowContext }) {
  const { model } = ctx;
  const group = isGroupNode(node);
  const open = group && (ctx.searching || !ctx.collapsed.has(node.key));
  const state = layerNodeState(node, model.hidden);
  return (
    <li
      role="treeitem"
      aria-level={depth}
      aria-expanded={group ? open : undefined}
      aria-checked={ARIA_CHECKED[state]}
      aria-label={node.name}
      aria-keyshortcuts="Space Alt+Enter"
      tabIndex={node.key === ctx.tabStopId ? 0 : -1}
      data-layer-key={node.key}
      onFocus={(event) => { if (event.target === event.currentTarget) ctx.onFocusItem(node.key); }}
      onMouseEnter={(event) => { event.stopPropagation(); model.setHoveredKey(node.key); }}
      onClick={(event) => { event.stopPropagation(); ctx.onFocusItem(node.key); }}
      className="outline-none [&:focus-visible>div]:ring-2 [&:focus-visible>div]:ring-ring"
    >
      <LayerRowLine node={node} state={state} open={open} ctx={ctx} />
      {group && open && (
        <ul role="group" className="m-0 list-none pl-3">
          {node.children.map((child) => <LayerRow key={child.key} node={child} depth={depth + 1} ctx={ctx} />)}
        </ul>
      )}
    </li>
  );
}

/** Space/Enter ⇒ μάτι · Alt+Enter ⇒ μόνο αυτό · βέλη/Home/End ⇒ ο πυρήνας του APG. */
function useTreeKeyboard(
  model: FloorplanLayersPanelModel, nodes: readonly DrawingLayerNode[], items: readonly TreeNavItem[],
  tabStopId: string | null, state: ReturnType<typeof useTreeState>, treeRef: React.RefObject<HTMLUListElement | null>,
) {
  return (event: KeyboardEvent<HTMLUListElement>) => {
    if (tabStopId === null) return;
    const node = flatten(nodes).find((candidate) => candidate.key === tabStopId);
    if (node && (event.key === ' ' || event.key === 'Enter')) {
      event.preventDefault();
      model.setHidden(event.altKey ? isolateLayerNode(model.tree, node) : toggleLayerNode(node, model.hidden));
      return;
    }
    const action = nextTreeAction(items, tabStopId, event.key);
    if (!action) return;
    event.preventDefault();
    if (action.kind !== 'focus') { state.toggle(action.id, action.kind === 'expand'); return; }
    state.setFocusId(action.id);
    treeRef.current?.querySelector<HTMLElement>(`[data-layer-key="${CSS.escape(action.id)}"]`)?.focus();
  };
}

export function FloorplanLayerTree({ model, nodes, searching }: FloorplanLayerTreeProps) {
  const { t } = useTranslation(['files-media']);
  const state = useTreeState(model);
  const { collapsed, focusId, setFocusId } = state;
  const treeRef = useRef<HTMLUListElement | null>(null);
  const items = useMemo(() => visibleItems(nodes, (key) => searching || !collapsed.has(key)), [nodes, searching, collapsed]);
  const tabStopId = items.some((item) => item.id === focusId) ? focusId : items[0]?.id ?? null;
  const onKeyDown = useTreeKeyboard(model, nodes, items, tabStopId, state, treeRef);

  // Η γραμμή που βρέθηκε με «Επιλογή από το σχέδιο» εστιάζεται και έρχεται στο οπτικό πεδίο — μόλις υπάρξει στο DOM.
  const { pendingFocus, clearPendingFocus } = state;
  useEffect(() => {
    if (pendingFocus === null) return;
    const row = treeRef.current?.querySelector<HTMLElement>(`[data-layer-key="${CSS.escape(pendingFocus)}"]`);
    if (!row) return;
    row.focus();
    row.scrollIntoView({ block: 'nearest' });
    clearPendingFocus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFocus, items]);

  const ctx: RowContext = {
    model, collapsed, searching, tabStopId, toggleGroup: (key) => state.toggle(key), onFocusItem: setFocusId,
  };
  const { setHoveredKey } = model;
  return (
    <ul ref={treeRef} role="tree" aria-label={t(`${K}.panelAria`)} onKeyDown={onKeyDown}
      onMouseLeave={() => setHoveredKey(null)}
      onFocus={(event) => { const key = event.target.getAttribute('data-layer-key'); if (key) setHoveredKey(key); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setHoveredKey(null); }}
      className="m-0 min-h-0 flex-1 list-none overflow-y-auto overscroll-contain p-1">
      {nodes.map((node) => <LayerRow key={node.key} node={node} depth={1} ctx={ctx} />)}
    </ul>
  );
}
