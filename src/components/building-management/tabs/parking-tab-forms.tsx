'use client';

import '@/lib/design-system';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TableCell } from '@/components/ui/table';
import type { ParkingSpotType } from '@/types/parking';
import { PARKING_TYPES } from '@/types/parking';
import { parkingTypeLabelKey } from '@/lib/parking/parking-label-keys';
import { OperationalStatusSelect } from '@/components/shared/unit-status/OperationalStatusSelect';
import { FloorSelect } from '@/components/shared/FloorSelectField';
import { useParkingTabState } from './useParkingTabState';
import { BuildingSpaceEditActions } from '../shared/BuildingSpaceActions';
import { CommercialDraftCell } from '@/components/shared/commercial/CommercialDraftCell';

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
            {PARKING_TYPES.map(pt => (<SelectItem key={pt} value={pt}>{t(parkingTypeLabelKey(pt))}</SelectItem>))}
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
