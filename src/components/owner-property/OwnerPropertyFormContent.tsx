'use client';

/**
 * @fileoverview **Η ΦΟΡΜΑ ΤΗΣ ΠΡΟΣΦΟΡΑΣ** — δομημένα δεδομένα, όχι «κάτοψη και τηλέφωνο».
 * @related ADR-777 §7 (Α14 §17.1/§17.2 · Α20 · Α22 · Α8) · §25.6 · §8.16
 * @module components/owner-property/OwnerPropertyFormContent
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΑΥΤΗ Η ΦΟΡΜΑ ΔΕΝ ΕΙΝΑΙ ΓΡΑΦΕΙΟΚΡΑΤΙΑ — §17.1
 * ────────────────────────────────────────────────────────────────────────────
 *
 * > *Ακίνητο χωρίς πεδία είναι **αόρατο στη μηχανή ταιριάσματος** — δεν συναντά καμία
 * > από τις Ζ1–Ζ8, κανένα φίλτρο, καμία βαθμίδα ζουμ. **Υπάρχει στη βάση και δεν
 * > συναντά ποτέ τίποτα.***
 *
 * Άρα τα πεδία **είναι** ο πυρήνας, και τα αρχεία είναι το «ό,τι έχεις». Μια φόρμα
 * «φωτογραφία + τηλέφωνο» θα γεννούσε ακριβώς το ακίνητο που το §14.5 δεσμεύτηκε να
 * αποτρέψει.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΟΛΕΣ ΟΙ ΠΑΡΑΒΙΑΣΕΙΣ, ΣΥΝΕΧΩΣ — ΠΟΤΕ ΜΙΑ ΤΗ ΦΟΡΑ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Η επικύρωση τρέχει **σε κάθε αλλαγή** ({@link validateOwnerPropertyForm} πάνω σε
 * `watch()`), και η λίστα είναι ορατή **πριν** πατηθεί κουμπί — η **Α14 §17.2**
 * δεσμεύτηκε ότι *«η φόρμα μικραίνει όσο δίνεις»*, και ο άνθρωπος δεν μπορεί να ξέρει
 * **πόσο κοντά είναι** αν του λέμε ένα σφάλμα τη φορά.
 *
 * ⚠️ **Το κουμπί απενεργοποιείται, αλλά ο λόγος είναι ΠΑΝΤΑ γραμμένος από πάνω.** Ένα
 * ανενεργό κουμπί χωρίς εξήγηση είναι ο ορισμός του αδιεξόδου.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 Η ΤΑΥΤΟΤΗΤΑ ΓΕΝΝΙΕΤΑΙ **ΜΙΑ ΦΟΡΑ**, ΣΤΟ ΑΝΟΙΓΜΑ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Τα αρχεία ζουν στο `owner_properties/{uid}/{ownerPropertyId}/…` ⇒ η διαδρομή
 * αποθήκευσης προϋποθέτει την ταυτότητα **πριν** υπάρξει το έγγραφο. Το `useState`
 * με **αρχικοποιητή συνάρτησης** την παράγει σε **μία** απόδοση· μια ταυτότητα που
 * αλλάζει θα σκόρπιζε τα ανεβασμένα αρχεία σε φακέλους που κανείς δεν ξαναβρίσκει.
 */

import React from 'react';
import { useRouter } from '@/lib/workspace/navigation';

import { DraftFormShell } from '@/components/shared/forms/DraftFormShell';
import { MY_OFFERS_ROUTE } from '@/lib/owner-property/owner-property-routes';

import { OwnerListingConflictDialog } from './form/OwnerListingConflictDialog';
import { ListingIntakePanel } from './intake/ListingIntakePanel';
import {
  OWNER_LISTING_CREATION_ORDER,
  OwnerListingSectionFields,
  ownerListingSectionApplies,
  type OwnerListingFieldsContext,
} from './form/owner-listing-edit-sections';
import { useOwnerListingCreationSteps } from './form/owner-listing-creation-steps';
import { RestoredDraftNotice } from './form/RestoredDraftNotice';
import {
  useOwnerPropertyFormController,
  type OwnerPropertyFormControllerInput,
} from './form/useOwnerPropertyFormController';

/**
 * Οι ιδιότητες της φόρμας = οι είσοδοι του ελεγκτή.
 *
 * 🔴 **ΔΗΛΩΝΕΤΑΙ ΕΔΩ, ΟΧΙ ΩΣ ΕΠΑΝΕΞΑΓΩΓΗ** (μετρημένο 2026-11-28): το `OwnerPropertyCreationGate` εισάγει αυτόν τον
 * τύπο, και ο γεννήτορας του route slice (ADR-744) ακολουθεί την ακμή στο αρχείο που **δηλώνει** το όνομα. Με
 * `export type { … } from` η ακμή κατέληγε στον ελεγκτή και η `/offers/new` έχανε **159** κλειδιά της φόρμας.
 */
export type OwnerPropertyFormContentProps = OwnerPropertyFormControllerInput;

/**
 * 🔑 **Η λογική ζει στον ελεγκτή** ({@link useOwnerPropertyFormController}) και **τα πεδία στο μητρώο ενοτήτων**
 * ({@link OwnerListingSectionFields}) — ADR-946 §3.4. Εδώ μένει μόνο η **πλήρης** φόρμα: όλες οι ενότητες, με τη
 * σειρά της δημιουργίας. Η σελίδα αγγελίας φορά τον ίδιο ελεγκτή μία ενότητα τη φορά.
 */
export function OwnerPropertyFormContent(props: OwnerPropertyFormContentProps): React.ReactElement {
  const router = useRouter();
  const { editingId = null, mandate, onClose } = props;
  const {
    form,
    edit,
    memory,
    user,
    draftId,
    dossierId,
    validation,
    preview,
    submitState,
    formText,
    handleSubmit,
    keepMineAndFinish,
    discardRestoredDraft,
  } = useOwnerPropertyFormController(props);
  const fieldsContext: OwnerListingFieldsContext = {
    authorUserId: user?.uid ?? null,
    draftId,
    dossierId,
    dossierExists: editingId !== null,
    brokered: mandate !== undefined,
  };
  // 🔑 ADR-959 — **η δημιουργία** γίνεται σε βήματα· η επεξεργασία (`editingId`) μένει ολόκληρη φόρμα.
  const creating = editingId === null;
  // ADR-777 §8.94.11 — είδος + διαθέσεις κρίνουν αν υπάρχει ενότητα ΠΕΑ (ο ΕΝΑΣ κριτής: `ownerListingSectionApplies`).
  const sectionSubject = { type: form.watch('type'), offerKinds: form.watch('offerKinds') };
  const creation = useOwnerListingCreationSteps({
    brokered: mandate !== undefined,
    validation,
    preview,
    hasDossier: dossierId !== null,
    mandateSummary: mandate?.summary ?? null,
    sectionSubject,
  });

  return (
    <DraftFormShell
      // 🔑 **ΚΕΙΜΕΝΑ, ΟΧΙ ΡΙΖΑ ΛΕΞΙΛΟΓΙΟΥ** — δες `lib/forms/draft-form-labels.ts`.
      //    Το `keyBase="offer"` έκανε τα κλειδιά άλυτα στατικά και ανάγκαζε το κοινό
      //    κέλυφος να δηλώνει **και** τη ρίζα της ζήτησης.
      text={formText}
      // 🔑 **ΤΟ ΑΚΡΟΑΤΗΡΙΟ ΕΙΝΑΙ Ο ΧΩΡΟΣ** (ADR-820 §5.2). Το `mandate` είναι ήδη ο
      //    διακρίτης των δύο πορτών — «απών για τον ιδιώτη, παρών για το γραφείο»
      //    (§8.33) — και είναι ακριβώς το ίδιο μπιτ που γίνεται `authorCompanyId`:
      //    `null` στην `/api/owner-properties`, `ctx.companyId` στην `…/brokered`.
      //    ⛔ ΜΗΝ βάλεις εδώ `useAuth()`: το ερώτημα είναι **ποια πόρτα**, όχι
      //    **ποιος ρωτά** — ο υπάλληλος περνά κι από τις δύο.
      custody={mandate === undefined ? 'personal' : 'company'}
      form={form}
      editing={editingId !== null}
      validation={validation}
      submitState={submitState}
      onSubmit={handleSubmit}
      onCancel={onClose ?? (() => router.push(MY_OFFERS_ROUTE))}
      steps={creating ? creation.chrome : undefined}
      // Η σελίδα του γραφείου έχει ήδη το δικό της `h1` («Νέα αγγελία για πελάτη»).
      titledByHost={mandate !== undefined}
      // ADR-959 §4.5 — αφορά **όλη** τη φόρμα, άρα πάνω από τα βήματα, όχι μέσα στο ορατό βήμα.
      // ADR-960 Φ3 (Α1 · Ε3) — «Έχετε ήδη στοιχεία;»: μόνο στη ΔΗΜΙΟΥΡΓΙΑ και μόνο για τον ιδιώτη (όχι το γραφείο).
      notice={
        <>
          {memory.noticeVisible && (
            <RestoredDraftNotice onKeep={memory.acknowledge} onDiscard={discardRestoredDraft} />
          )}
          {creating && mandate === undefined && (
            <ListingIntakePanel
              locate={creation.chrome.locateIssue}
              energyApplies={ownerListingSectionApplies('energy', sectionSubject)}
            />
          )}
        </>
      }
    >
      <OwnerListingConflictDialog
        conflict={edit.conflict}
        resolving={submitState === 'saving'}
        onKeepMine={keepMineAndFinish}
        onTakeTheirs={edit.takeTheirs}
        onDismiss={edit.dismiss}
      />
      {/*
        🔑 **Τα πεδία από το ΕΝΑ μητρώο ενοτήτων**, με τη σειρά της δημιουργίας. Τα σχόλια-συμβόλαια του ακροατηρίου
        (ADR-846 Φάση 6), του στόχου «Θέση στον χάρτη» (ADR-842 §7.7.8) και του dual-read των αρχείων (ADR-866 Δ4)
        ταξίδεψαν μαζί με τα πεδία τους στο `owner-listing-edit-sections.tsx`.
        🔑 ADR-959 — σε βήματα, κάθε ενότητα είναι ένα βήμα· οι κρυμμένες μένουν **τοποθετημένες** (`hidden`).
      */}
      {/* 🔑 ADR-959 §4.3 — το δοχείο όπου η λίστα ελλείψεων βρίσκει το πεδίο· `contents` ⇒ κανένα κουτί στη διάταξη. */}
      <div ref={creation.fieldsRef} className="contents">
        {mandate !== undefined && (
          <section hidden={creating && !creation.isVisible('mandate')}>{mandate.section}</section>
        )}
        {OWNER_LISTING_CREATION_ORDER.filter((id) => ownerListingSectionApplies(id, sectionSubject)).map((sectionId) => (
          // ⚠️ Η κλάση `flex` νικά το `[hidden]` του preflight (ίδια εξειδίκευση, αργότερα στο CSS) ⇒ `hidden` και ως κλάση.
          <section
            key={sectionId}
            hidden={creating && !creation.isVisible(sectionId)}
            className={creating && !creation.isVisible(sectionId) ? 'hidden' : 'flex flex-col gap-4'}
          >
            <OwnerListingSectionFields sectionId={sectionId} context={fieldsContext} />
          </section>
        ))}
      </div>
      {creating && creation.isVisible('review') && creation.review}
    </DraftFormShell>
  );
}
