'use client';

/**
 * @fileoverview **Οι καρτέλες του φακέλου ακινήτου** — τέσσερις καρτέλες αρχείων + Ιστορικό, **κανένα** νέο συστατικό αρχείων.
 * @related ADR-866 Φ1.2 · §2.9.3 (Κ1 · Κ4) · §2.9.1 Α6 · ADR-588 (κέλυφος) · ADR-195 (ιστορικό)
 * @module components/property-dossier/PropertyDossierTabs
 *
 * 🔑 **Το ίδιο κέλυφος με τις θέσεις στάθμευσης και τις αποθήκες** (`EntityMediaFilesTab`) — διαφέρουν η **σύνδεση**
 * (`propertyDossierMediaBinding`, κάτοχος-άνθρωπος) και το **εύρος** (`propertyDossierMediaTab`: τύποι εγγράφου από την
 * όψη του ενός καταλόγου, ADR-866 §2.10 Β1). Τα αρχεία γράφονται στο `people/{uid}/entities/property_dossier/{pdos}/…`
 * από τη μηχανή της Φ0, χωρίς δεύτερο αγωγό.
 *
 * 🔑 **Ιστορικό = `ActivityTab` στο ΠΡΟΣΩΠΙΚΟ βιβλίο** (`ledger: 'personal'`): ο φάκελος είναι πάντα προσωπικός
 * (Ε-Φ1.1-1), άρα το βιβλίο **δεν** κρίνεται ανά φάκελο — σε αντίθεση με την αγγελία, που μπορεί να είναι εταιρική.
 */

import React from 'react';
import '@/lib/design-system';

import { ActivityTab } from '@/components/shared/audit/ActivityTab';
import { FileItemActionsProvider } from '@/components/shared/files/file-item-actions';
import { EntityMediaFilesTab } from '@/components/space-management/shared/tabs/EntityMediaFilesTab';
import { propertyDossierMediaBinding } from '@/lib/files/media-tabs/entity-media-binding';
import type { PropertyDossierFileTab } from '@/config/upload-entry-points/entries-property-dossier';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { PropertyDossier } from '@/types/property-dossier';
import { propertyDossierMediaTab } from '@/lib/property-dossier/property-dossier-media';
import type { PropertyDossierTabName } from './property-dossier-tab-names';
import { usePropertyDossierCoverExtension } from './usePropertyDossierCover';

const NS = 'property-market';

interface DossierTabProps {
  readonly dossier: PropertyDossier;
}

/** Μία καρτέλα αρχείων = σύνδεση φακέλου + ρύθμιση καρτέλας (ανά είδος ακινήτου). Ένα σημείο, τέσσερις χρήσεις. */
function DossierFilesTab({ dossier, tab }: DossierTabProps & { readonly tab: PropertyDossierFileTab }) {
  // 🖼️ ADR-866 §2.13.2 — ο φάκελος **δηλώνει** στην υποδοχή του κελύφους τι προσθέτει σε κάθε αρχείο («Ορισμός ως
  //    εξώφυλλο» · σήμα «Εξώφυλλο»)· το κέλυφος δεν μαθαίνει τη λέξη «εξώφυλλο».
  const coverExtension = usePropertyDossierCoverExtension(dossier);
  return (
    <FileItemActionsProvider resolve={coverExtension}>
      <EntityMediaFilesTab binding={propertyDossierMediaBinding(dossier)} media={propertyDossierMediaTab(tab, dossier.type)} />
    </FileItemActionsProvider>
  );
}

export function PropertyDossierFloorplanTab({ dossier }: DossierTabProps) {
  return <DossierFilesTab dossier={dossier} tab="floorplan" />;
}

export function PropertyDossierDocumentsTab({ dossier }: DossierTabProps) {
  return <DossierFilesTab dossier={dossier} tab="documents" />;
}

export function PropertyDossierPhotosTab({ dossier }: DossierTabProps) {
  return <DossierFilesTab dossier={dossier} tab="photos" />;
}

export function PropertyDossierVideosTab({ dossier }: DossierTabProps) {
  return <DossierFilesTab dossier={dossier} tab="videos" />;
}

const HISTORY_HEADING_ID = 'property-dossier-history-lead';

/** Ιστορικό — ποιος άλλαξε τι, πότε· το βλέπει **μόνο** ο κάτοχος (κανόνας `entity_audit_trail_personal`). */
export function PropertyDossierHistoryTab({ dossier }: DossierTabProps) {
  const { t } = useTranslation([NS]);
  return (
    <section aria-describedby={HISTORY_HEADING_ID} className="flex flex-col gap-2 p-2">
      <p id={HISTORY_HEADING_ID} className="m-0 text-sm text-muted-foreground">
        {t(`${NS}:dossier.history.lead`)}
      </p>
      <ActivityTab entityType="property_dossier" entityId={dossier.id} ledger="personal" />
    </section>
  );
}

/** Όνομα καρτέλας → συστατικό. Το `Record` δίνει εξαντλητικότητα: νέο όνομα χωρίς καρτέλα δεν μεταγλωττίζεται. */
const PROPERTY_DOSSIER_TABS: Readonly<Record<PropertyDossierTabName, React.ComponentType<DossierTabProps>>> = {
  PropertyDossierFloorplanTab,
  PropertyDossierDocumentsTab,
  PropertyDossierPhotosTab,
  PropertyDossierVideosTab,
  PropertyDossierHistoryTab,
};

/**
 * ADR-280 §11.8 Β4.3 — ο **ένας** δέκτης του ορίου: η επιφάνεια `PropertyDossierTab` (`dossier-surfaces.tsx`) φορτώνει
 * αυτό το module μία φορά, με τα κείμενά του, όποια καρτέλα κι αν ανοίξει πρώτη. Ένα όριο, μία γραμμή στον χάρτη.
 */
export function PropertyDossierTab({ name, dossier }: DossierTabProps & { readonly name: PropertyDossierTabName }) {
  const Tab = PROPERTY_DOSSIER_TABS[name];
  return <Tab dossier={dossier} />;
}
