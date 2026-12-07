'use client';

import { useMemo } from 'react';
import '@/lib/design-system';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TableCell } from '@/components/ui/table';
import { Check, X } from 'lucide-react';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';
import type { ParkingSpotType, ParkingLocationZone } from '@/types/parking';
import { PARKING_TYPES, PARKING_LOCATION_ZONES } from '@/types/parking';
import { OPERATIONAL_STATUS_SELECT_OPTIONS } from '@/lib/spaces/space-operational-draft';
import { OperationalStatusSelect } from '@/components/shared/unit-status/OperationalStatusSelect';
import { FloorSelect } from '@/components/shared/FloorSelectField';
import { useParkingTabState } from './useParkingTabState';
import { BuildingSpaceEditActions } from '../shared/BuildingSpaceActions';
import { CommercialDraftCell } from '@/components/shared/commercial/CommercialDraftCell';
import { LabeledSelect } from '@/components/shared/forms/LabeledSelect';
import type { LabelKeyOption } from '@/lib/forms/select-options';
import { translateOptions } from '@/lib/forms/translate-options';
import type { OperationalStatus } from '@/constants/operational-statuses';

const PARKING_TYPE_OPTIONS: ReadonlyArray<LabelKeyOption<ParkingSpotType>> =
  PARKING_TYPES.map((value) => ({ value, labelKey: `types.${value}` }));
const PARKING_ZONE_OPTIONS: ReadonlyArray<LabelKeyOption<ParkingLocationZone>> =
  PARKING_LOCATION_ZONES.map((value) => ({ value, labelKey: `locationZone.${value}` }));

interface ParkingCreateFormProps {
  state: ReturnType<typeof useParkingTabState>;
  t: (key: string, options?: Record<string, string>) => string;
  colors: ReturnType<typeof useSemanticColors>;
}

export function ParkingCreateForm({ state, t, colors }: ParkingCreateFormProps) {
  const typeOptions = useMemo(() => translateOptions(PARKING_TYPE_OPTIONS, t), [t]);
  const statusOptions = useMemo(() => translateOptions(OPERATIONAL_STATUS_SELECT_OPTIONS, t), [t]);
  const zoneOptions = useMemo(() => translateOptions(PARKING_ZONE_OPTIONS, t), [t]);
  return (
    <form
      className="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-2"
      onSubmit={(e) => { e.preventDefault(); state.handleCreate(); }}
    >
      <fieldset className="grid grid-cols-3 gap-2">
        <label className="flex flex-col gap-1">
          <span className={cn("text-xs font-medium", colors.text.muted)}>
            {t('general.fields.spotName')} *
          </span>
          <Input
            value={state.createNumber}
            onChange={(e) => state.handleCreateNumberChange(e.target.value)}
            placeholder="P-001"
            className="h-9"
            disabled={state.creating}
            autoFocus
          />
        </label>
        {/* N.0.2 — το ΕΝΑ «ετικέτα + Select» (`LabeledSelect`), όχι τρία χειρόγραφα δίδυμα· `''` ⇒ `null` (placeholder). */}
        <LabeledSelect<ParkingSpotType>
          size="sm"
          label={t('general.fields.type')}
          value={state.createType || null}
          options={typeOptions}
          onChange={state.handleCreateTypeChange}
          disabled={state.creating}
        />
        {/* ADR-777 §8.60.20 — λειτουργική κατάσταση (ίδιο λεξιλόγιο με τα ακίνητα)· η διάθεση ΔΕΝ δηλώνεται εδώ. */}
        <LabeledSelect<OperationalStatus>
          size="sm"
          label={t('properties-enums:unitStatus.operational')}
          value={state.createStatus || null}
          options={statusOptions}
          onChange={state.setCreateStatus}
          disabled={state.creating}
        />
      </fieldset>

      {/* ADR-777 §8.60.18 — καμία τιμή στη γέννηση: νέα θέση = εκτός αγοράς μέχρι να δηλωθεί διάθεση. */}
      <fieldset className="grid grid-cols-3 gap-2">
        <LabeledSelect<ParkingLocationZone>
          size="sm"
          label={t('locationZone.label')}
          value={state.createLocationZone || null}
          options={zoneOptions}
          onChange={state.setCreateLocationZone}
          disabled={state.creating}
          placeholder={t('locationZone.placeholder')}
        />
        <label className="flex flex-col gap-1">
          <span className={cn("text-xs font-medium", colors.text.muted)}>
            {t('general.fields.floor')}
          </span>
          <FloorSelect
            buildingId={state.buildingId}
            value={state.createFloorId}
            onChange={(selection) => state.setCreateFloorId(selection?.floorId ?? '')}
            triggerClassName="h-9"
            disabled={state.creating}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={cn("text-xs font-medium", colors.text.muted)}>m²</span>
          <Input
            type="number" step="0.01"
            value={state.createArea}
            onChange={(e) => state.handleCreateAreaChange(e.target.value)}
            placeholder="12"
            className="h-9"
            disabled={state.creating}
          />
        </label>
      </fieldset>

      <label className="flex flex-col gap-1">
        <span className={cn("text-xs font-medium", colors.text.muted)}>
          {t('general.notes')}
        </span>
        <Textarea
          value={state.createNotes}
          onChange={(e) => state.setCreateNotes(e.target.value)}
          placeholder={t('general.notes')}
          className="h-16 resize-none"
          disabled={state.creating}
        />
      </label>

      <nav className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={state.resetCreateForm} disabled={state.creating}>
          <X className="mr-1 h-4 w-4" />
          {t('header.cancel')}
        </Button>
        <Button type="submit" size="sm" disabled={!state.createNumber.trim() || state.creating}>
          {state.creating ? <Spinner size="small" color="inherit" className="mr-1" /> : <Check className="mr-1 h-4 w-4" />}
          {t('header.save')}
        </Button>
      </nav>
    </form>
  );
}

interface ParkingEditRowProps {
  state: ReturnType<typeof useParkingTabState>;
  t: (key: string, options?: Record<string, string>) => string;
}

export function ParkingEditRow({ state, t }: ParkingEditRowProps) {
  return (
    <>
      <TableCell>
        <Input value={state.editNumber} onChange={(e) => state.setEditNumber(e.target.value)} className="h-8" disabled={state.saving} />
      </TableCell>
      <TableCell>
        <Select value={state.editType} onValueChange={(v) => state.setEditType(v as ParkingSpotType)} disabled={state.saving}>
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            {PARKING_TYPES.map(pt => (<SelectItem key={pt} value={pt}>{t(`types.${pt}`)}</SelectItem>))}
          </SelectContent>
        </Select>
      </TableCell>
      <TableCell>
        <FloorSelect
          buildingId={state.buildingId}
          value={state.editFloorId}
          onChange={(selection) => state.setEditFloorId(selection?.floorId ?? '')}
          fallbackFloor={state.editFloorId ? undefined : state.editLegacyFloor}
          triggerClassName="h-8"
          disabled={state.saving}
        />
      </TableCell>
      <TableCell>
        <Input type="number" step="0.01" value={state.editArea} onChange={(e) => state.setEditArea(e.target.value)} className="h-8 w-16" disabled={state.saving} />
      </TableCell>
      <TableCell>
        {/* ADR-777 §8.60.18 — διάθεση + τιμή ανά ρόλο, ο ΙΔΙΟΣ επεξεργαστής με την κάρτα «Διάθεση & τιμή». */}
        <CommercialDraftCell commercial={state.commercial} disabled={state.saving} idPrefix={`parking-row-${state.editingId}`} />
      </TableCell>
      <TableCell>
        {/* ADR-777 §8.60.20 — ΜΟΝΟ λειτουργική κατάσταση· «Πωλημένη/Κρατημένη» ανήκουν στη συναλλαγή. */}
        <OperationalStatusSelect value={state.editStatus} onValueChange={state.setEditStatus} disabled={state.saving} />
      </TableCell>
      <TableCell>
        <BuildingSpaceEditActions
          onSave={state.handleSaveEdit}
          onCancel={state.cancelEdit}
          saving={state.saving}
          canSave={Boolean(state.editNumber.trim())}
        />
      </TableCell>
    </>
  );
}
