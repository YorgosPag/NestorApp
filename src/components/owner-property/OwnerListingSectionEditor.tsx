'use client';

/**
 * @fileoverview **Μία ενότητα της αγγελίας, με τη δική της αποθήκευση** — το μοντέλο του Airbnb Listings tab: η
 * ενότητα **είναι** ο επεξεργαστής, χωρίς «λειτουργία επεξεργασίας» που ανοίγει μακριά φόρμα.
 * @related ADR-946 §3.4 · ADR-953 (αποθήκευση μόνο ό,τι άλλαξε) · ADR-912 §12.12 (ερώτηση εξόδου) ·
 *   `form/useOwnerPropertyFormController` (η ΙΔΙΑ λογική με τη φόρμα δημιουργίας) · `form/owner-listing-edit-sections`
 * @module components/owner-property/OwnerListingSectionEditor
 *
 * 🔑 **Μία φόρμα ανά άνοιγμα ενότητας** ⇒ νέα **βάση** ADR-953 κάθε φορά: η σύγκρουση αφορά μόνο ό,τι άλλαξε **εδώ**.
 *   Ελέγχεται όλο το προσχέδιο (ένας κανόνας, `validateOwnerPropertyForm`)· οι άλλες ενότητες είναι ίσες με τη βάση, άρα
 *   δεν ταξιδεύουν στο diff.
 * 🔴 **Η φόρμα ξαναστήνεται από το ζωντανό έγγραφο ΜΟΝΟ όταν δεν έχει αλλαγές.** Μετά από αποθήκευση αυτό δίνει
 *   φρέσκια βάση· όταν γράψει κάποιος άλλος ενώ πληκτρολογείς, οι δικές σου αλλαγές **μένουν** και η σύγκρουση
 *   λύνεται με τον διάλογο του ADR-953 — ποτέ με σιωπηλή αντικατάσταση.
 */

import React from 'react';

import { DraftFormShell } from '@/components/shared/forms/DraftFormShell';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { ownerPropertyFormFrom } from '@/lib/owner-property/owner-property-form-values';
import { useReportUnsavedEdits, useUnsavedEditsSaver } from '@/providers/DirtyFormProvider';
import type { PublicListingLookup } from '@/services/realtime/hooks/public-listings-source';
import type { OwnerProperty } from '@/types/owner-property';

import { OwnerListingConflictDialog } from './form/OwnerListingConflictDialog';
import { OwnerListingMediaSlots } from './form/OwnerListingMediaSlots';
import {
  OwnerListingSectionFields,
  sectionsWithIssues,
  type OwnerListingEditSectionId,
} from './form/owner-listing-edit-sections';
import { useOwnerPropertyFormController } from './form/useOwnerPropertyFormController';

const K = 'property-market:offer.sectionEdit';

interface SectionEditorProps {
  readonly sectionId: OwnerListingEditSectionId;
  readonly property: OwnerProperty;
  /** Η δημόσια αγγελία, ζωντανά — από τη σελίδα (μία ανάγνωση), για τις θέσεις μέσων με δικές τους πόρτες. */
  readonly publicListing: PublicListingLookup;
  /** Η ετικέτα μιας ενότητας — από το ΙΔΙΟ μητρώο με τη λίστα, ώστε το κουμπί να λέει ό,τι λέει η λίστα. */
  readonly sectionLabel: (sectionId: OwnerListingEditSectionId) => string;
  readonly onOpenSection: (sectionId: OwnerListingEditSectionId) => void;
}

/** Η αναθεώρηση του εγγράφου που αλλάζει σε **κάθε** εγγραφή του (`updatedAt`) και σε κάθε αλλαγή περιεχομένου. */
function revisionOf(property: OwnerProperty): string {
  return `${property.contentEdit?.at ?? ''}|${property.updatedAt}`;
}

/**
 * «Λείπει κάτι σε άλλη ενότητα» — ένα εμπόδιο που **δεν** διορθώνεται εδώ λέγεται μαζί με τον δρόμο προς τα εκεί·
 * ένα ανενεργό κουμπί χωρίς εξήγηση είναι ο ορισμός του αδιεξόδου (Α14 §17.2).
 */
function ElsewhereIssues({
  sections,
  sectionLabel,
  onOpenSection,
}: {
  readonly sections: readonly OwnerListingEditSectionId[];
  readonly sectionLabel: SectionEditorProps['sectionLabel'];
  readonly onOpenSection: SectionEditorProps['onOpenSection'];
}): React.ReactElement | null {
  const { t } = useTranslation(['property-market']);
  if (sections.length === 0) return null;
  return (
    <aside aria-live="polite" className="flex flex-col gap-2 rounded-md border border-border p-3">
      <p className="m-0 text-sm text-foreground">{t(`${K}.elsewhere`)}</p>
      <ul className="flex flex-wrap gap-2">
        {sections.map((id) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => onOpenSection(id)}
              className="rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground underline"
            >
              {sectionLabel(id)}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Η φόρμα της ενότητας. Ξαναστήνεται από τον γονέα (`key`) — δες την κεφαλίδα. */
function SectionForm({
  sectionId,
  property,
  sectionLabel,
  onOpenSection,
  justSaved,
  onDirtyChange,
  onSaved,
}: SectionEditorProps & {
  readonly justSaved: boolean;
  readonly onDirtyChange: (dirty: boolean) => void;
  readonly onSaved: () => void;
}): React.ReactElement {
  const { t } = useTranslation(['property-market']);
  // ⚠️ `onClose` = «τι γίνεται μετά την αποθήκευση»: εδώ η φόρμα ΜΕΝΕΙ, και οι τιμές της γίνονται η νέα «καθαρή» κατάσταση.
  const controller = useOwnerPropertyFormController({
    initialValues: ownerPropertyFormFrom(property),
    editingId: property.id,
    previousOffers: property.offers,
    existingDossierId: property.dossierId ?? null,
    baseContentAt: property.contentEdit?.at ?? null,
    onClose: () => {
      controller.form.reset(controller.form.getValues());
      onSaved();
    },
  });
  const { form, edit, validation, submitState } = controller;
  const dirty = form.formState.isDirty;

  React.useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useReportUnsavedEdits(dirty);
  useUnsavedEditsSaver(dirty, controller.submit);

  const elsewhere = sectionsWithIssues(validation).filter((id) => id !== sectionId);
  const status = dirty ? t(`${K}.unsaved`) : justSaved ? t(`${K}.saved`) : null;

  return (
    <DraftFormShell
      text={controller.formText}
      custody="personal"
      form={form}
      editing
      validation={validation}
      submitState={submitState}
      onSubmit={controller.handleSubmit}
      onCancel={() => form.reset()}
      section={{ dirty, status, discardLabel: t(`${K}.discard`) }}
    >
      <OwnerListingConflictDialog
        conflict={edit.conflict}
        resolving={submitState === 'saving'}
        onKeepMine={controller.keepMineAndFinish}
        onTakeTheirs={edit.takeTheirs}
        onDismiss={edit.dismiss}
      />
      <OwnerListingSectionFields
        sectionId={sectionId}
        context={{
          authorUserId: controller.user?.uid ?? null,
          draftId: controller.draftId,
          dossierId: controller.dossierId,
          dossierExists: true,
          brokered: false,
        }}
      />
      <ElsewhereIssues sections={elsewhere} sectionLabel={sectionLabel} onOpenSection={onOpenSection} />
    </DraftFormShell>
  );
}

/**
 * Ο επεξεργαστής μιας ενότητας. Κρατά ό,τι πρέπει να **επιβιώσει** το ξαναστήσιμο της φόρμας: ποια αναθεώρηση του
 * εγγράφου δείχνει, αν έχει αλλαγές, και το «Αποθηκεύτηκε» της τελευταίας αποθήκευσης.
 */
export function OwnerListingSectionEditor(props: SectionEditorProps): React.ReactElement {
  const revision = revisionOf(props.property);
  const [shown, setShown] = React.useState(revision);
  const [dirty, setDirty] = React.useState(false);
  const [justSaved, setJustSaved] = React.useState(false);

  React.useEffect(() => {
    if (!dirty && revision !== shown) setShown(revision);
  }, [dirty, revision, shown]);

  const handleDirtyChange = React.useCallback((next: boolean) => {
    setDirty(next);
    if (next) setJustSaved(false);
  }, []);

  return (
    <>
      <SectionForm
        key={`${props.sectionId}:${shown}`}
        {...props}
        justSaved={justSaved}
        onDirtyChange={handleDirtyChange}
        onSaved={() => setJustSaved(true)}
      />
      {/* ADR-866 §2.15 Φ2 — ανάγλυφο και περιήγηση γράφονται από δικές τους πόρτες: ΕΞΩ από τη φόρμα της ενότητας. */}
      {props.sectionId === 'photos' && (
        <OwnerListingMediaSlots property={props.property} publicListing={props.publicListing} />
      )}
    </>
  );
}
