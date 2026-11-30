'use client';

/**
 * @fileoverview **Οι όψεις επιπέδων του πίνακα «Επίπεδα»** — ονομασμένες καταστάσεις ορατότητας (Bluebeam «Configurations»)
 *   και η «Επαναφορά» στην κατάσταση του εγγράφου (Acrobat «Reset to initial visibility») — ADR-340.
 * @related ./useFloorplanLayers (`activeViewId` · πράξεις) · hooks/drawing-layers/useDrawingLayerViews (η μνήμη) ·
 *   lib/drawing-layers/drawing-layer-views-model (όρια — ίδια με τους κανόνες Firestore)
 * @module components/shared/files/media/FloorplanLayerViews
 *
 * 🔑 **Η επιλογή του dropdown ΔΕΝ είναι δική του κατάσταση**: δείχνει την όψη που ταυτίζεται με ό,τι φαίνεται τώρα, αλλιώς
 *   «Κατάσταση εγγράφου» (όταν συμπίπτει με το αρχείο), αλλιώς «Προσαρμοσμένη». Ένα μάτι που αλλάζει ⇒ το dropdown ακολουθεί.
 * 🔑 Η «Κατάσταση εγγράφου» δεν μετονομάζεται ούτε διαγράφεται — δεν είναι όψη, είναι το ίδιο το αρχείο.
 * 🔑 Radix Select (ADR-001)· καμία κενή τιμή `SelectItem` (CHECK 3.48)· μηδέν inline style.
 */

import { useState, type FormEvent } from 'react';
import { Pencil, RotateCcw, Save, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { DRAWING_LAYER_VIEWS_LIMITS } from '@/lib/drawing-layers/drawing-layer-views-model';
import { handleInlineRenameKey } from '@/lib/ui/inline-rename-keyboard';

import type { FloorplanLayersPanelModel } from './useFloorplanLayers';

const K = 'files-media:floorplan.layers';
const DOCUMENT_VALUE = 'document';
const CUSTOM_VALUE = 'custom';

type Editing = { readonly mode: 'save' } | { readonly mode: 'rename'; readonly id: string } | null;

function IconButton({ label, onClick, disabled, children }: {
  readonly label: string; readonly onClick: () => void; readonly disabled?: boolean; readonly children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-8 w-8 shrink-0 p-0" aria-label={label} onClick={onClick} disabled={disabled}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function ViewNameForm({ initial, submitLabel, onSubmit, onCancel }: {
  readonly initial: string; readonly submitLabel: string;
  readonly onSubmit: (name: string) => void; readonly onCancel: () => void;
}) {
  const { t } = useTranslation(['files-media']);
  const [name, setName] = useState(initial);
  const confirm = () => { if (name.trim().length > 0) onSubmit(name); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    confirm();
  };
  return (
    <form className="flex flex-col gap-1.5" onSubmit={submit}>
      <Label htmlFor="floorplan-layer-view-name" className="text-xs">{t(`${K}.views.nameLabel`)}</Label>
      <Input id="floorplan-layer-view-name" autoFocus value={name} maxLength={DRAWING_LAYER_VIEWS_LIMITS.maxNameLength}
        placeholder={t(`${K}.views.namePlaceholder`)} onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => handleInlineRenameKey(event, { onConfirm: confirm, onCancel })} />
      <span className="flex justify-end gap-1">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>{t(`${K}.views.cancel`)}</Button>
        <Button type="submit" size="sm" disabled={name.trim().length === 0}>{submitLabel}</Button>
      </span>
    </form>
  );
}

function ViewSelect({ model }: { readonly model: FloorplanLayersPanelModel }) {
  const { t } = useTranslation(['files-media']);
  const custom = model.activeViewId === null && !model.atDocumentState;
  const value = model.activeViewId ?? (custom ? CUSTOM_VALUE : DOCUMENT_VALUE);
  const onChange = (next: string) => {
    if (next === DOCUMENT_VALUE) model.resetToDocument();
    else if (next !== CUSTOM_VALUE) model.applyView(next);
  };
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={t(`${K}.views.label`)} className="h-8 min-w-0 flex-1 text-sm"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value={DOCUMENT_VALUE}>{t(`${K}.views.document`)}</SelectItem>
        {model.views.map((view) => <SelectItem key={view.id} value={view.id}>{view.name}</SelectItem>)}
        {custom && <SelectItem value={CUSTOM_VALUE} disabled>{t(`${K}.views.custom`)}</SelectItem>}
      </SelectContent>
    </Select>
  );
}

function ViewActions({ model, onEdit }: { readonly model: FloorplanLayersPanelModel; readonly onEdit: (editing: Editing) => void }) {
  const { t } = useTranslation(['files-media']);
  const active = model.views.find((view) => view.id === model.activeViewId) ?? null;
  const full = model.views.length >= DRAWING_LAYER_VIEWS_LIMITS.maxViews;
  return (
    <>
      <IconButton label={full ? t(`${K}.views.limit`, { max: DRAWING_LAYER_VIEWS_LIMITS.maxViews }) : t(`${K}.views.save`)}
        disabled={full} onClick={() => onEdit({ mode: 'save' })}>
        <Save className="h-4 w-4" aria-hidden />
      </IconButton>
      {active && (
        <>
          <IconButton label={t(`${K}.views.rename`, { name: active.name })} onClick={() => onEdit({ mode: 'rename', id: active.id })}>
            <Pencil className="h-4 w-4" aria-hidden />
          </IconButton>
          <IconButton label={t(`${K}.views.delete`, { name: active.name })} onClick={() => model.deleteView(active.id)}>
            <Trash2 className="h-4 w-4" aria-hidden />
          </IconButton>
        </>
      )}
    </>
  );
}

export function FloorplanLayerViews({ model }: { readonly model: FloorplanLayersPanelModel }) {
  const { t } = useTranslation(['files-media']);
  const [editing, setEditing] = useState<Editing>(null);
  const renaming = editing?.mode === 'rename' ? model.views.find((view) => view.id === editing.id) ?? null : null;
  const submit = (name: string) => {
    if (editing?.mode === 'rename') model.renameView(editing.id, name);
    else model.saveView(name);
    setEditing(null);
  };
  return (
    <fieldset className="flex flex-col gap-2 border-b px-3 py-2">
      <legend className="sr-only">{t(`${K}.views.label`)}</legend>
      <span className="flex items-center gap-1">
        <ViewSelect model={model} />
        <ViewActions model={model} onEdit={setEditing} />
        <IconButton label={t(`${K}.resetHint`)} disabled={model.atDocumentState} onClick={model.resetToDocument}>
          <RotateCcw className="h-4 w-4" aria-hidden />
        </IconButton>
      </span>
      {editing && (
        <ViewNameForm key={editing.mode === 'rename' ? editing.id : 'save'} initial={renaming?.name ?? ''}
          submitLabel={t(editing.mode === 'rename' ? `${K}.views.confirmRename` : `${K}.views.confirmSave`)}
          onSubmit={submit} onCancel={() => setEditing(null)} />
      )}
    </fieldset>
  );
}
