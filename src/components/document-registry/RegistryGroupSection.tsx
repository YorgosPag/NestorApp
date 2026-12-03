'use client';

/**
 * @fileoverview ADR-915 §41.6 — **μία ομάδα του πίνακα, συμπτυσσόμενη** (κάθε άξονας: κατάσταση · ακίνητο · είδος) και η
 *   κατάσταση σύμπτυξης όλων των ομάδων.
 * @related RegistryAllTab.tsx (ο καταναλωτής) · RegistryPropertyGroupHeader.tsx (η κεφαλίδα ακινήτου) · ui/collapsible
 * @module components/document-registry/RegistryGroupSection
 *
 * 🏆 **Airtable · Odoo · DevExtreme**: ομάδα που κλείνει από την κεφαλίδα της· **Asana/Airtable**: «σύμπτυξη/ανάπτυξη
 *    όλων» — το πιο συχνό αίτημα χρηστών σε ομαδοποιημένες λίστες. Εδώ και τα δύο.
 * 🔑 **Radix `Collapsible`** (`@/components/ui/collapsible`): `aria-expanded` + `aria-controls` στο κουμπί, και το
 *    περιεχόμενο **ξεκρεμιέται** όταν κλείσει (ο πίνακας της κλειστής ομάδας δεν αποδίδεται).
 * 🔑 **Το κουμπί λέει ΠΟΙΑ ομάδα** («Σύμπτυξη: Μεζονέτα 95 τ.μ.») — δέκα κουμπιά «Σύμπτυξη» δεν διακρίνονται με αναγνώστη οθόνης.
 * 🔑 **Μνήμη σελίδας, όχι διεύθυνση**: η σύμπτυξη είναι στιγμιαία εστίαση, όχι κάτι που μοιράζεσαι με σύνδεσμο
 *    (αντίθετα με `?group=`). Κλειδί = `άξονας:ομάδα`, άρα η αλλαγή άξονα δεν «κληρονομεί» λάθος κλειστές ομάδες.
 * ⚠️ **Γιατί ΟΧΙ το `useKanbanCollapse`** (ADR-930, αποθηκευμένο ανά συσκευή): εκείνο υποθέτει **κλειστό, σταθερό** σύνολο
 *    στηλών (στάδια) και φιλτράρει τις επιλογές στις γνωστές κατά το mount. Εδώ οι ομάδες είναι **ανοιχτό** σύνολο (κάθε
 *    ακίνητο του χαρτοφυλακίου) που αλλάζει με την προβολή — αποθήκευση θα έχανε επιλογές ή θα μεγάλωνε χωρίς όριο.
 */

import React, { useCallback, useId, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { TOUCH_TARGET_MIN } from '@/design-system/touch-target';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { LAYOUT_KEYS } from '@/components/document-registry/registry-layout-labels';
import { CONVEYANCE_NS, LEGALITY_NS, REGISTRY_NS } from '@/components/document-registry/document-registry-labels';

export interface GroupCollapse {
  readonly isOpen: (key: string) => boolean;
  readonly setOpen: (key: string, open: boolean) => void;
  /** Όλες οι ορατές ομάδες κλειστές — το κουμπί της γραμμής εργαλείων λέει τότε «Ανάπτυξη όλων». */
  readonly allCollapsed: boolean;
  readonly toggleAll: () => void;
}

/** Η κατάσταση σύμπτυξης των ομάδων που φαίνονται τώρα (`keys`). Προεπιλογή: όλες ανοιχτές. */
export function useGroupCollapse(keys: readonly string[]): GroupCollapse {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const isOpen = useCallback((key: string) => !collapsed.has(key), [collapsed]);
  const setOpen = useCallback((key: string, open: boolean) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (open) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const allCollapsed = keys.length > 0 && keys.every((key) => collapsed.has(key));
  const toggleAll = useCallback(() => {
    setCollapsed((current) => {
      const next = new Set(current);
      const collapseNow = !keys.every((key) => current.has(key));
      for (const key of keys) {
        if (collapseNow) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }, [keys]);
  return useMemo(() => ({ isOpen, setOpen, allCollapsed, toggleAll }), [isOpen, setOpen, allCollapsed, toggleAll]);
}

/** Το κουμπί «Σύμπτυξη/Ανάπτυξη όλων» της γραμμής εργαλείων. */
export function CollapseAllButton({ collapse }: { readonly collapse: GroupCollapse }): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS, CONVEYANCE_NS, LEGALITY_NS]);
  return (
    <Button type="button" variant="ghost" size="sm" className={TOUCH_TARGET_MIN} onClick={collapse.toggleAll}>
      {t(collapse.allCollapsed ? LAYOUT_KEYS.groupExpandAll : LAYOUT_KEYS.groupCollapseAll)}
    </Button>
  );
}

/** Τι δίνει η ενότητα στην κεφαλίδα: το `id` της επικεφαλίδας (για `aria-labelledby`) και το κουμπί σύμπτυξης. */
export interface GroupHeaderSlots {
  readonly headingId: string;
  readonly toggle: React.ReactNode;
}

interface RegistryGroupSectionProps {
  /** Το όνομα της ομάδας σε απλό κείμενο — για την ετικέτα του κουμπιού. */
  readonly name: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly renderHeader: (slots: GroupHeaderSlots) => React.ReactNode;
  readonly children: React.ReactNode;
}

function GroupToggle({ name, open }: { readonly name: string; readonly open: boolean }): React.ReactElement {
  const { t } = useTranslation([REGISTRY_NS, CONVEYANCE_NS, LEGALITY_NS]);
  return (
    <CollapsibleTrigger asChild>
      <Button
        type="button" variant="ghost" size="icon" className={`${TOUCH_TARGET_MIN} shrink-0`}
        aria-label={t(open ? LAYOUT_KEYS.groupCollapse : LAYOUT_KEYS.groupExpand, { name })}
      >
        <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform motion-reduce:transition-none ${open ? '' : '-rotate-90'}`} />
      </Button>
    </CollapsibleTrigger>
  );
}

export function RegistryGroupSection({ name, open, onOpenChange, renderHeader, children }: RegistryGroupSectionProps): React.ReactElement {
  const headingId = useId();
  return (
    <Collapsible asChild open={open} onOpenChange={onOpenChange}>
      <section aria-labelledby={headingId} className="flex flex-col gap-2">
        {renderHeader({ headingId, toggle: <GroupToggle name={name} open={open} /> })}
        <CollapsibleContent>{children}</CollapsibleContent>
      </section>
    </Collapsible>
  );
}
