'use client';

/**
 * @fileoverview **«Οι φάκελοί μου»** — `/dossiers` (ADR-866 Φ1.2).
 * @related ADR-866 §2.9.6 · §2.9.8 (Δ1-Δ4) · useMyPropertyDossiers.ts · property-dossier-view.ts
 * @module components/property-dossier/MyPropertyDossiersContent
 *
 * 🔑 **Φίλτρο «Ενεργοί · Αρχειοθετημένοι», με πλήθος** (Ε-Φ1.2-2 — ACC «ARCHIVED» filter): ο αρχειοθετημένος φάκελος
 * **φεύγει** από την καθημερινή λίστα (όχι απλώς χαμηλότερα), και το πλήθος λέει ότι «κάτι υπάρχει εκεί» χωρίς κλικ.
 * Radix `Tabs` (WAI-ARIA tablist): το φίλτρο **είναι** επιλογή πάνελ, όχι φόρμα.
 *
 * ⚠️ **Ζωντανή λίστα, καμία αισιόδοξη αντιγραφή**: μετά από αρχειοθέτηση/γέννηση ο φάκελος εμφανίζεται/μετακινείται
 * μόνος του από το `onSnapshot` — **μία** πηγή αλήθειας, όπως οι λίστες του Drive.
 *
 * ⚠️ Κανένα `mx-auto max-w-* p-*`: διάδρομο και μέτρο τα κατέχει το `ShellSurface` του `PrivateSpaceShell` (ADR-797).
 */

import React from 'react';
import '@/lib/design-system';

import { useAuth } from '@/auth/hooks/useAuth';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { COLOR_BRIDGE } from '@/design-system/color-bridge';
import { usePublishRasterRequests } from '@/hooks/owner-property/usePublishRasterRequests';
import routeSlice from '@/i18n/generated/routes/dossiers.el.json';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { registerRouteSlice } from '@/i18n/route-slice';
import { dossierDetailHref } from '@/lib/property-dossier/property-dossier-routes';
import { partitionDossiers } from '@/lib/property-dossier/property-dossier-view';
import { cn } from '@/lib/utils';
import { useRouter } from '@/lib/workspace/navigation';
import { gridPatterns } from '@/styles/design-tokens';
import { useMyDossierFiles } from '@/services/realtime/hooks/useMyDossierFiles';
import { useMyPropertyDossiers } from '@/services/realtime/hooks/useMyPropertyDossiers';
import type { FileRecord } from '@/types/file-record';
import {
  PROPERTY_DOSSIER_LIFECYCLES,
  type PropertyDossier,
  type PropertyDossierLifecycle,
} from '@/types/property-dossier';

import { dossierCoverCandidatesOf, dossierFilesById, type DossierCover } from './property-dossier-cover';
import { PropertyDossierCard } from './PropertyDossierCard';
import { PropertyDossierDialog, type PropertyDossierDialogMode } from './PropertyDossierDialog';
import { usePropertyDossierLifecycle } from './usePropertyDossierLifecycle';

registerRouteSlice(routeSlice);

const NS = 'property-market';
const K = `${NS}:dossier.list`;

/** Άδεια όψη — **εξηγεί** τι είναι (ενεργοί) ή τι σημαίνει η αρχειοθέτηση (αρχειοθετημένοι). */
function EmptyDossiers({ lifecycle }: { readonly lifecycle: PropertyDossierLifecycle }) {
  const { t } = useTranslation([NS]);
  return (
    <Card className="p-4">
      <p className="m-0 font-medium text-foreground">{t(`${K}.empty.${lifecycle}.title`)}</p>
      <p className="mt-1 mb-0 text-sm text-muted-foreground">{t(`${K}.empty.${lifecycle}.body`)}</p>
    </Card>
  );
}

/** Τα αρχεία όλων των φακέλων, ανά φάκελο — ή `null` όταν **δεν διαβάστηκαν** (φορτώνουν · η ανάγνωση απέτυχε). */
type DossierFilesIndex = ReadonlyMap<string, readonly FileRecord[]> | null;

const NO_FILES: readonly FileRecord[] = [];

/** Οι υποψήφιοι εξωφύλλου ενός φακέλου από το ευρετήριο της λίστας — `'unknown'` όταν δεν υπάρχει ευρετήριο να ρωτηθεί. */
function coversFrom(index: DossierFilesIndex, dossier: PropertyDossier): readonly DossierCover<FileRecord>[] | 'unknown' {
  return index === null ? 'unknown' : dossierCoverCandidatesOf(dossier, index.get(dossier.id) ?? NO_FILES);
}

/**
 * **Τα σχέδια που είναι ΤΩΡΑ εξώφυλλο** — μόνο γι' αυτά ζητείται εικόνα δημοσίευσης από τη λίστα (ADR-866 §2.13 · ADR-922).
 * 🔑 Όχι για κάθε σχέδιο κάθε φακέλου: κάθε απόδοση σέρνει bytes και CPU, και εδώ φαίνεται **ένα** αρχείο ανά κάρτα.
 */
function coverDrawingsOf(dossiers: readonly PropertyDossier[], index: DossierFilesIndex): readonly FileRecord[] {
  if (index === null) return NO_FILES;
  const drawings: FileRecord[] = [];
  for (const dossier of dossiers) {
    const cover = dossierCoverCandidatesOf(dossier, index.get(dossier.id) ?? NO_FILES)[0];
    if (cover?.kind === 'drawing') drawings.push(cover.file);
  }
  return drawings;
}

interface DossierListProps {
  readonly dossiers: readonly PropertyDossier[];
  readonly lifecycle: PropertyDossierLifecycle;
  readonly onRename: (dossier: PropertyDossier) => void;
  readonly files: DossierFilesIndex;
}

function DossierList({ dossiers, lifecycle, onRename, files }: DossierListProps) {
  const controls = usePropertyDossierLifecycle();
  if (dossiers.length === 0) return <EmptyDossiers lifecycle={lifecycle} />;
  return (
    // Πλέγμα καρτών που κλιμακώνεται με το **διαθέσιμο** πλάτος (Drive «Folders»): μία στήλη στο κινητό, όσες
    // χωρούν από 20rem και πάνω σε φαρδιά οθόνη. `min(…,100%)` ⇒ καμία οριζόντια κύλιση κάτω από 20rem.
    <ul className={`m-0 grid list-none gap-3 p-0 ${gridPatterns.cards.media}`}>
      {dossiers.map((dossier, index) => (
        <li key={dossier.id}>
          <PropertyDossierCard
            dossier={dossier}
            lifecycle={controls}
            onRename={onRename}
            covers={coversFrom(files, dossier)}
            priority={index === 0}
          />
        </li>
      ))}
    </ul>
  );
}

/** Το φίλτρο + τα δύο πάνελ. Προεπιλογή: **ενεργοί** — εκεί ζει η καθημερινή δουλειά. */
function DossierFilter({ dossiers, onRename, files }: Pick<DossierListProps, 'dossiers' | 'onRename' | 'files'>) {
  const { t } = useTranslation([NS]);
  const partitioned = partitionDossiers(dossiers);
  return (
    <Tabs defaultValue="active" className="flex flex-col gap-4">
      <TabsList aria-label={t(`${K}.filterLabel`)} className="self-start">
        {PROPERTY_DOSSIER_LIFECYCLES.map((lifecycle) => (
          <TabsTrigger key={lifecycle} value={lifecycle}>
            {t(`${K}.filter.${lifecycle}`)} ({partitioned[lifecycle].length})
          </TabsTrigger>
        ))}
      </TabsList>
      {PROPERTY_DOSSIER_LIFECYCLES.map((lifecycle) => (
        <TabsContent key={lifecycle} value={lifecycle} className="m-0">
          <DossierList dossiers={partitioned[lifecycle]} lifecycle={lifecycle} onRename={onRename} files={files} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

function DossiersBody({ onRename }: { readonly onRename: DossierListProps['onRename'] }) {
  const { t } = useTranslation([NS]);
  const { user } = useAuth();
  const state = useMyPropertyDossiers(user?.uid ?? null);
  // 🖼️ ADR-866 §2.13 — ΜΙΑ ζωντανή ανάγνωση αρχείων για όλες τις κάρτες. Η λίστα **δεν** την περιμένει: οι κάρτες
  //    εμφανίζονται με ουδέτερο πλαίσιο και το εξώφυλλο έρχεται όταν απαντήσει — αποτυχία της δεν ρίχνει τη λίστα.
  const fileState = useMyDossierFiles(user?.uid ?? null);
  const files = React.useMemo(
    () => (fileState.state === 'ready' ? dossierFilesById(fileState.items) : null),
    [fileState],
  );
  // 🖼️ §2.13 — σχέδιο-εξώφυλλο χωρίς εικόνα δημοσίευσης ⇒ τη ζητά η λίστα (ο ΙΔΙΟΣ αιτών με τη φόρμα αγγελίας)· ως τότε
  //    φαίνεται η μικρογραφία του ανεβάσματος, και το παράγωγο του server την αντικαθιστά όταν γυρίσει από τον ακροατή.
  const coverDrawings = React.useMemo(
    () => (state.state === 'ready' ? coverDrawingsOf(state.items, files) : NO_FILES),
    [state, files],
  );
  usePublishRasterRequests(coverDrawings);
  switch (state.state) {
    case 'anonymous':
      return <p className="text-foreground">{t(`${NS}:demand.space.signInNeeded`)}</p>;
    case 'loading':
      return <p className="text-muted-foreground">{t(`${K}.loading`)}</p>;
    case 'error':
      return <p className="text-foreground">{t(`${K}.error`)}</p>;
    case 'ready':
      return <DossierFilter dossiers={state.items} onRename={onRename} files={files} />;
  }
}

export function MyPropertyDossiersContent(): React.ReactElement {
  const { t } = useTranslation([NS]);
  const router = useRouter();
  const [dialog, setDialog] = React.useState<PropertyDossierDialogMode | null>(null);
  return (
    // 🗂️ `data-shell-span="full"` — λίστα φακέλων, **όχι πρόζα** (ίδιος λόγος με τη σελίδα του φακέλου): το πλάτος
    // ζητιέται από το κέλυφος με όνομα, ο διάδρομος μένει.
    <main data-shell-span="full" className="flex w-full flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <hgroup className="flex flex-col gap-2">
          <h1 className="m-0 text-2xl font-semibold text-foreground">{t(`${K}.title`)}</h1>
          <p className="m-0 text-sm text-muted-foreground">{t(`${K}.lead`)}</p>
        </hgroup>
        <button
          type="button"
          onClick={() => setDialog({ kind: 'create' })}
          className={cn('rounded-md px-4 py-2 font-medium', COLOR_BRIDGE.action.primary)}
        >
          {t(`${K}.create`)}
        </button>
      </header>
      <DossiersBody onRename={(dossier) => setDialog({ kind: 'rename', dossier })} />
      <PropertyDossierDialog
        mode={dialog}
        onClose={() => setDialog(null)}
        onSaved={(saved) => {
          // Νέος φάκελος ⇒ άνοιξέ τον (Figma/Notion: το νέο στοιχείο ανοίγει — η επόμενη κίνηση είναι να ανεβάσεις
          // αρχεία)· μετονομασία ⇒ μένεις στη λίστα.
          if (dialog?.kind === 'create') router.push(dossierDetailHref(saved.id));
        }}
      />
    </main>
  );
}
