'use client';

/**
 * @fileoverview ADR-915 §41.5 — **η καρτέλα «Όλα τα έγγραφα»**: προβολές (`?view=`) · ομαδοποίηση (`?group=`) · πυκνός πίνακας.
 * @related RegistryTable.tsx · lib/document-validity/document-registry-view.ts · hooks/document-registry/useRegistryAddress.ts
 * @module components/document-registry/RegistryAllTab
 *
 * 🔑 **Ο άνθρωπος διαλέγει τον άξονα** (§41.1 αιτία β): κατά κατάσταση ο ένας άξονας σκόρπιζε τα έγγραφα του ίδιου
 *    ακινήτου σε πέντε ομάδες. Κατά ακίνητο / είδος είναι **ομαδοποίηση** των ίδιων γραμμών — καμία νέα κρίση.
 * 🔑 Μέσα σε κάθε ομάδα μένει η σειρά του διακομιστή (επείγον πρώτα). Η **άδεια** ομάδα δεν ζωγραφίζεται.
 * 🔑 §41.6 — κάθε ομάδα **συμπτύσσεται** (+ «όλων» στη γραμμή εργαλείων)· η ομάδα **ακινήτου** παίρνει την πλούσια
 *    κεφαλίδα (μικρογραφία μία φορά · τι μπλοκάρει · πλήθη) και οι γραμμές της χάνουν τη στήλη «Ακίνητο».
 */

import React, { useMemo } from 'react';

import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { groupByKey } from '@/utils/collection-utils';
import {
  REGISTRY_ROW_STATES,
  REGISTRY_WINDOW_DAYS,
  registryRowKindOf,
  registryRowPropertyIdOf,
  type RegistryRow,
} from '@/lib/document-validity/document-registry';
import {
  REGISTRY_GROUPINGS,
  REGISTRY_PICKER_VIEWS,
  registryViewTally,
  rowsOfRegistryView,
  type RegistryGrouping,
  type RegistryView,
} from '@/lib/document-validity/document-registry-view';
import type { DocumentRegistryResponse } from '@/services/document-registry/document-registry.types';
import { registryPropertyNameOf } from '@/components/document-registry/RegistryPropertyValue';
import { RegistryTable } from '@/components/document-registry/RegistryTable';
import {
  CollapseAllButton,
  RegistryGroupSection,
  useGroupCollapse,
  type GroupCollapse,
  type GroupHeaderSlots,
} from '@/components/document-registry/RegistryGroupSection';
import { RegistryPropertyGroupHeader } from '@/components/document-registry/RegistryPropertyGroupHeader';
import { LAYOUT_KEYS, REGISTRY_GROUPING_LABEL_KEYS } from '@/components/document-registry/registry-layout-labels';
import {
  CONVEYANCE_NS,
  DOCUMENT_KIND_LABEL_KEYS,
  LEGALITY_NS,
  REGISTRY_KEYS,
  REGISTRY_NS,
  REGISTRY_STATE_LABEL_KEYS,
  REGISTRY_VIEW_LABEL_KEYS,
} from '@/components/document-registry/document-registry-labels';

type Translate = ReturnType<typeof useTranslation>['t'];

interface RowGroup {
  /** `άξονας:τιμή` — μοναδικό και ανάμεσα σε άξονες (κλειδί σύμπτυξης). */
  readonly key: string;
  readonly heading: string;
  readonly rows: readonly RegistryRow[];
  /** Μόνο σε ομάδα ακινήτου με ακίνητο ⇒ πλούσια κεφαλίδα (§41.6). */
  readonly propertyId: string | null;
}

/** Κατά κατάσταση: η σειρά επείγοντος του κλειστού συνόλου. */
function groupsByState(t: Translate, rows: readonly RegistryRow[]): readonly RowGroup[] {
  return REGISTRY_ROW_STATES.map((state) => ({
    key: `state:${state}`, heading: t(REGISTRY_STATE_LABEL_KEYS[state]), rows: rows.filter((row) => row.state === state),
    propertyId: null,
  }));
}

/** Κατά ακίνητο ή είδος: `groupByKey` διατηρεί τη σειρά πρώτης εμφάνισης ⇒ πρώτα η ομάδα με το πιο επείγον. */
function groupsByAxis(t: Translate, rows: readonly RegistryRow[], axis: Exclude<RegistryGrouping, 'state'>, registry: DocumentRegistryResponse) {
  const keyOf = (row: RegistryRow): string =>
    axis === 'kind' ? registryRowKindOf(row) : (registryRowPropertyIdOf(row) ?? '');
  return Object.entries(groupByKey([...rows], keyOf)).map(([key, members]): RowGroup => {
    const first = members[0];
    const heading = axis === 'kind'
      ? t(DOCUMENT_KIND_LABEL_KEYS[registryRowKindOf(first)])
      : (registryPropertyNameOf(t, registryRowPropertyIdOf(first), registry) ?? t(LAYOUT_KEYS.groupNoProperty));
    const propertyId = axis === 'property' && key !== '' ? key : null;
    return { key: `${axis}:${key}`, heading, rows: members, propertyId };
  });
}

function groupsOf(t: Translate, rows: readonly RegistryRow[], grouping: RegistryGrouping, registry: DocumentRegistryResponse) {
  const groups = grouping === 'state' ? groupsByState(t, rows) : groupsByAxis(t, rows, grouping, registry);
  return groups.filter((group) => group.rows.length > 0);
}

interface ToolbarProps {
  readonly view: RegistryView;
  readonly grouping: RegistryGrouping;
  readonly tally: Readonly<Record<RegistryView, number>>;
  readonly onView: (next: RegistryView) => void;
  readonly onGrouping: (next: RegistryGrouping) => void;
}

function Toolbar({ view, grouping, tally, onView, onGrouping, collapse }: ToolbarProps & { readonly collapse: GroupCollapse }): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS, CONVEYANCE_NS, LEGALITY_NS]);
  return (
    <section className="flex flex-col gap-3" aria-label={t(REGISTRY_KEYS.filterLabel)}>
      {/* Προβολή κατάστασης (από κάρτα) ⇒ κανένα τσιπ πατημένο — την πατημένη τη δείχνει η κάρτα. */}
      <SegmentedControl value={view} onValueChange={onView} aria-label={t(REGISTRY_KEYS.filterLabel)}>
        {REGISTRY_PICKER_VIEWS.map((option) => (
          <SegmentedControlItem key={option} value={option} size="sm">
            {t(REGISTRY_KEYS.filterOption, {
              label: t(REGISTRY_VIEW_LABEL_KEYS[option], { days: REGISTRY_WINDOW_DAYS }), count: tally[option],
            })}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      <section className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl value={grouping} onValueChange={onGrouping} aria-label={t(LAYOUT_KEYS.groupingLabel)}>
          {REGISTRY_GROUPINGS.map((option) => (
            <SegmentedControlItem key={option} value={option} size="sm">{t(REGISTRY_GROUPING_LABEL_KEYS[option])}</SegmentedControlItem>
          ))}
        </SegmentedControl>
        <CollapseAllButton collapse={collapse} />
      </section>
    </section>
  );
}

export interface RegistryAllTabProps extends Omit<ToolbarProps, 'tally'> {
  readonly registry: DocumentRegistryResponse;
  readonly onOpen: (rowId: string) => void;
}

/** Η απλή κεφαλίδα (κατάσταση · είδος · «χωρίς ακίνητο»): όνομα + πλήθος + σύμπτυξη. */
function PlainGroupHeader({ group, headingId, toggle }: GroupHeaderSlots & { readonly group: RowGroup }): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS, CONVEYANCE_NS, LEGALITY_NS]);
  return (
    <header className="flex items-center justify-between gap-2">
      <h2 id={headingId} className="m-0 text-lg font-semibold text-foreground">
        {group.heading}{' '}
        <span className="text-sm font-normal text-muted-foreground">{t(REGISTRY_KEYS.groupCount, { count: group.rows.length })}</span>
      </h2>
      {toggle}
    </header>
  );
}

interface GroupProps {
  readonly group: RowGroup;
  readonly registry: DocumentRegistryResponse;
  readonly collapse: GroupCollapse;
  readonly onOpen: (rowId: string) => void;
}

function RowGroupSection({ group, registry, collapse, onOpen }: GroupProps): React.ReactElement {
  const { propertyId } = group;
  const renderHeader = (slots: GroupHeaderSlots): React.ReactNode =>
    propertyId === null
      ? <PlainGroupHeader group={group} {...slots} />
      : <RegistryPropertyGroupHeader propertyId={propertyId} name={group.heading} rows={group.rows} registry={registry} {...slots} />;
  return (
    <RegistryGroupSection
      name={group.heading} open={collapse.isOpen(group.key)}
      onOpenChange={(open) => collapse.setOpen(group.key, open)} renderHeader={renderHeader}
    >
      <RegistryTable rows={group.rows} registry={registry} onOpen={onOpen} omitProperty={propertyId !== null} />
    </RegistryGroupSection>
  );
}

export function RegistryAllTab({ registry, view, grouping, onView, onGrouping, onOpen }: RegistryAllTabProps): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS, CONVEYANCE_NS, LEGALITY_NS]);
  const tally = useMemo(() => registryViewTally(registry.rows, registry.asOf), [registry]);
  const groups = useMemo(
    () => groupsOf(t, rowsOfRegistryView(registry.rows, view, registry.asOf), grouping, registry),
    [t, registry, view, grouping],
  );
  const keys = useMemo(() => groups.map((group) => group.key), [groups]);
  const collapse = useGroupCollapse(keys);
  return (
    <section className="flex flex-col gap-4">
      <Toolbar view={view} grouping={grouping} tally={tally} onView={onView} onGrouping={onGrouping} collapse={collapse} />
      {groups.length === 0 ? <p className="m-0 text-sm text-muted-foreground">{t(REGISTRY_KEYS.filterEmpty)}</p> : null}
      {groups.map((group) => (
        <RowGroupSection key={group.key} group={group} registry={registry} collapse={collapse} onOpen={onOpen} />
      ))}
    </section>
  );
}
