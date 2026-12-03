'use client';

/**
 * @fileoverview **ΤΟ ΚΕΛΥΦΟΣ ΜΙΑΣ ΦΟΡΜΑΣ ΠΡΟΣΧΕΔΙΟΥ** — κεφαλίδα, ζωντανή λίστα, δύο κουμπιά.
 * @related ADR-777 §7 (Α9 · Α14 §17.2) · lib/forms/draft-validation.ts · CLAUDE.md N.18
 * @module components/shared/forms/DraftFormShell
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΕΞΗΧΘΗ: **ΤΟ CHECK 3.28 ΤΟ ΖΗΤΗΣΕ, ΜΕΣΑ ΣΤΟ ΙΔΙΟ COMMIT**
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Οι δύο φόρμες του ADR-777 (**ζήτηση** Α9 · **προσφορά** Α14) είχαν **τρεις**
 * ταυτόσημες περιοχές — υπογραφή props, σκελετός υποβολής, κεφαλίδα και κουμπιά
 * (52 + 83 + 108 σύμβολα). Είναι το ίδιο μάθημα που η Α9 πλήρωσε **δύο φορές** με το
 * `ToggleOption` και το `DemandOptionsField`: *ο κλώνος δεν είναι το σώμα — είναι η
 * **υπογραφή και το boilerplate**.*
 *
 * 🔑 **Και η εξαγωγή κερδίζει κάτι πέρα από γραμμές**: το «τι κάνει μια φόρμα
 * προσχεδίου» αποφασίζεται **εδώ, μία φορά** — ζωντανή λίστα ελλείψεων, κουμπί που
 * απενεργοποιείται **με τον λόγο γραμμένο από πάνω**, ρητή αποτυχία. Με δύο
 * αντίγραφα, η επόμενη βελτίωση προσβασιμότητας θα έμπαινε στο ένα.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΟΛΕΣ ΟΙ ΕΛΛΕΙΨΕΙΣ, ΣΥΝΕΧΩΣ — ΠΟΤΕ ΜΙΑ ΤΗ ΦΟΡΑ (Α14 §17.2)
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Η επικύρωση τρέχει **σε κάθε αλλαγή** (ο καλών την υπολογίζει πάνω σε `watch()`),
 * και η λίστα είναι ορατή **πριν** πατηθεί κουμπί: *«η φόρμα μικραίνει όσο δίνεις»*,
 * και ο άνθρωπος δεν μπορεί να ξέρει **πόσο κοντά είναι** αν του λέμε ένα σφάλμα τη
 * φορά.
 *
 * ⚠️ **Το κουμπί απενεργοποιείται, αλλά ο λόγος είναι ΠΑΝΤΑ γραμμένος από πάνω**
 * ({@link FormIssues}). Ένα ανενεργό κουμπί χωρίς εξήγηση είναι ο ορισμός του
 * αδιεξόδου.
 */

import React from 'react';
import { FormProvider, type FieldValues, type UseFormReturn } from 'react-hook-form';

import type { DraftFormValidation } from '@/lib/forms/draft-validation';
import { cn } from '@/lib/utils';

import type { ListingCustody } from '@/lib/owner-property/listing-custody';

import { PersonalCustodyNotice } from '../PersonalCustodyNotice';

import { FormIssues, type LocateFormIssue } from './FormIssues';
import type { DraftFormText } from '@/lib/forms/draft-form-labels';


/**
 * Οι τρεις καταστάσεις υποβολής. **Ποτέ** `boolean` + `string`.
 *
 * 🔑 Το `failed` είναι ξεχωριστό από «άκυρη φόρμα»: το πρώτο σημαίνει *«δεν φτάσαμε»*
 * — ο άνθρωπος **ξαναδοκιμάζει το ίδιο**· το δεύτερο *«λείπει κάτι»* — **αλλάζει**
 * κάτι. Ένα κοινό μήνυμα θα τον έστελνε να πειράξει κείμενο που ήταν σωστό.
 */
export type DraftSubmitState = 'idle' | 'saving' | 'failed';

/** Η κατάσταση της μπάρας αποθήκευσης μιας ενότητας σελίδας (ADR-946 §3.4). Τα κείμενα έρχονται μεταφρασμένα. */
export interface DraftFormSectionFooter {
  /** Η φόρμα έχει αλλαγές που δεν αποθηκεύτηκαν. */
  readonly dirty: boolean;
  /** Μία γραμμή κατάστασης δίπλα στα κουμπιά («Μη αποθηκευμένες αλλαγές» · «Αποθηκεύτηκε»)· `null` ⇒ τίποτα. */
  readonly status: string | null;
  readonly discardLabel: string;
}

/**
 * **Η φόρμα σε βήματα** (ADR-959): μία ενότητα στην οθόνη, πλοήγηση βημάτων από πάνω, «Προηγούμενο · Επόμενο», και
 * η καταχώρηση **μόνο** στο τελευταίο βήμα (έλεγχος). Τα κείμενα έρχονται μεταφρασμένα.
 *
 * 🔑 Η λίστα ελλείψεων ({@link FormIssues}) φαίνεται **στο τελευταίο βήμα**, εκεί όπου πατιέται το κουμπί· στα
 * υπόλοιπα, την κατάσταση κάθε βήματος τη λέει η πλοήγηση (✓ · ⚠). Απόν ⇒ η κλασική φόρμα, αμετάβλητη.
 */
export interface DraftFormSteps {
  /** Η πλοήγηση βημάτων (`StepRail`), χτισμένη από τον καλούντα. */
  readonly rail: React.ReactNode;
  /**
   * ADR-959 §6 — **η κάθετη λίστα βημάτων του desktop** (`SectionNavList` με σήματα βήματος): από τη βαθμίδα
   * `pane-split` και πάνω παίρνει τη θέση της ράγας, αριστερά της στήλης — το **ίδιο** σχήμα με τη σελίδα της οντότητας
   * (ADR-946). Η οριζόντια ράγα έκοβε τις ετικέτες στα 6 βήματα (Visa Design: «όχι πάνω από έξι οριζόντια»).
   * Απόν ⇒ μόνο η ράγα, όπως πριν.
   */
  readonly outline?: React.ReactNode;
  /** «Βήμα 2 από 6 · Τοποθεσία» — ο τίτλος του ορατού βήματος. */
  readonly heading: string;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly prevLabel: string;
  readonly nextLabel: string;
  /** Κάθε έλλειψη της λίστας → «άνοιξε το βήμα της και εστίασε το πεδίο» (ADR-959 §4.3). */
  readonly locateIssue?: LocateFormIssue;
}

/**
 * Τα props που **κάθε** φόρμα προσχεδίου δέχεται.
 *
 * ⚠️ Δηλωμένα εδώ ώστε οι δύο (και οι επόμενες) να μη γράψουν την **ίδια υπογραφή**
 * ξανά — ήταν το ένα από τα τρία ευρήματα του CHECK 3.28.
 */
export interface DraftFormProps<TValues> {
  /** Οι αρχικές τιμές — κενή φόρμα, ή οι τιμές υπάρχουσας οντότητας. */
  readonly initialValues?: TValues;
  /** `null` = δημιουργία· διαφορετικά η ταυτότητα που ενημερώνεται. */
  readonly editingId?: string | null;
}

export function DraftFormShell<
  TValues extends FieldValues,
  TDraft,
  TBlocker extends string,
  TViolation extends string,
>({
  text,
  custody,
  form,
  editing,
  validation,
  submitState,
  onSubmit,
  onCancel,
  section,
  steps,
  titledByHost = false,
  notice,
  children,
}: {
  /**
   * **Τα κείμενα, έτοιμα** — ποτέ κλειδιά, ποτέ ρίζα λεξιλογίου.
   *
   * 🔴 **ΑΝΤΙΚΑΤΕΣΤΗΣΕ ΤΟ `keyBase: string` (2026-08-29).** Το παλιό σχόλιο εδώ
   * υποστήριζε το `keyBase` λέγοντας ότι *«με οκτώ συμβολοσειρές, η κλήση θα ήταν
   * πάλι δίδυμο — ο κλώνος θα μετακινούνταν στην υπογραφή»*. **Η ένσταση ήταν σωστή
   * και λύθηκε αλλού**: η κλήση περνά **ΕΝΑ** αντικείμενο, που το παράγει ο **ένας**
   * hook της βάσης του (`useOfferFormLabels` · `useDemandFormLabels`). Το δίδυμο δεν
   * μετακινήθηκε — **δεν υπάρχει**.
   *
   * ⚠️ Το τίμημα του `keyBase` **δεν** ήταν αισθητικό: το κλειδί γινόταν άλυτο
   * στατικά, η `dynamicKeyPolicy` δήλωνε **και τις δύο** βάσεις σε **κοινό** αρχείο,
   * και **κάθε** διαδρομή με φόρμα κουβαλούσε **και τα δύο** λεξιλόγια. Πλήρες
   * σκεπτικό + οι δύο πηγές της πρακτικής: `lib/forms/draft-form-labels.ts`.
   */
  text: DraftFormText<TBlocker, TViolation>;
  /**
   * **Σε ποιον χώρο γράφει η πόρτα αυτής της φόρμας** (ADR-820 §5.2).
   *
   * 🔴 **ΥΠΟΧΡΕΩΤΙΚΟ, ΚΑΙ ΕΙΝΑΙ ΤΟ ΟΛΟ ΝΟΗΜΑ.** Το ίδιο `OwnerPropertyFormContent`
   * σερβίρει **και** τον ιδιώτη (`/offers/new`) **και** το γραφείο
   * (`/o/<χώρος>/listings/mandates/new`, μέσω `BrokeredListingPageContent`) — δύο
   * ακροατήρια, **δύο διαφορετικοί χώροι**. Ένα προαιρετικό πεδίο με προεπιλογή
   * `'personal'` θα έλεγε **ψέματα σιωπηλά** στη μία από τις δύο. Έτσι, μια νέα
   * φόρμα προσχεδίου **δεν μπορεί να ξεχάσει** να απαντήσει: δεν χτίζει.
   *
   * ⚠️ **Το υπάρχον λεξιλόγιο** (`ListingCustody['kind']`, `lib/owner-property/
   * listing-custody.ts`), ποτέ τέταρτο όνομα δίπλα σε `WorkspaceOwner` ·
   * `ApiActor` · `ListingCustody` (ADR-820 §6 #2).
   */
  custody: ListingCustody['kind'];
  form: UseFormReturn<TValues>;
  /** `true` όταν επεξεργαζόμαστε υπάρχουσα οντότητα — αλλάζει τίτλο και ετικέτα. */
  editing: boolean;
  validation: DraftFormValidation<TDraft, TBlocker, TViolation>;
  submitState: DraftSubmitState;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  /**
   * **Μία ενότητα σελίδας, όχι ολόκληρη φόρμα** (ADR-946 §3.4): χωρίς κεφαλίδα, με κολλητή μπάρα αποθήκευσης· ο
   * `onCancel` σημαίνει τότε «απόρριψη των αλλαγών». Απόν ⇒ η κλασική φόρμα, αμετάβλητη.
   */
  section?: DraftFormSectionFooter;
  /** **Φόρμα σε βήματα** (ADR-959)· απόν ⇒ όλα τα πεδία σε μία σελίδα, όπως πριν. */
  steps?: DraftFormSteps;
  /**
   * Η σελίδα που φιλοξενεί τη φόρμα έχει **ήδη** δικό της `h1` (π.χ. «Νέα αγγελία για πελάτη»)· η κεφαλίδα του
   * κελύφους θα ήταν δεύτερος κύριος τίτλος (ADR-959 §2 — μετρήθηκαν δύο `h1` στην `/listings/mandates/new`).
   */
  titledByHost?: boolean;
  /**
   * Ειδοποίηση **για όλη τη φόρμα** (π.χ. «Επαναφέραμε το προσχέδιό σου»), πάνω από τα βήματα και τα πεδία
   * (ADR-959 §4.5). Μέσα στα `children` θα ζούσε **μέσα** στο ορατό βήμα — κάτω από την πλοήγηση, σαν να αφορά μόνο
   * εκείνο. GOV.UK «Notification banner»: στην κορυφή, πριν από ό,τι αφορά.
   */
  notice?: React.ReactNode;
  /** Τα πεδία **αυτής** της φόρμας — το μόνο που πραγματικά διαφέρει. */
  children: React.ReactNode;
}): React.ReactElement {
  const stepHeadingRef = useStepHeadingFocus(steps?.heading);
  // ⚠️ Το Enter μέσα σε πεδίο υποβάλλει τη φόρμα· πριν από το τελευταίο βήμα σημαίνει «Επόμενο», ποτέ «Καταχώρηση».
  const handleSubmit = (event: React.FormEvent<HTMLFormElement>): void => {
    if (steps !== undefined && !steps.isLast) {
      event.preventDefault();
      steps.onNext();
      return;
    }
    onSubmit(event);
  };
  const showIssues = steps === undefined || steps.isLast;

  return (
    <FormProvider {...form}>
      <form onSubmit={handleSubmit} className={cn('flex flex-col gap-4', formColumnClass(steps))}>
        {/* Ενότητα σελίδας ⇒ τον τίτλο τον δίνει ήδη η στήλη (`SectionListDetail`, `h2`)· δεύτερος θα ήταν θόρυβος. */}
        {section === undefined && !titledByHost && (
          <header className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold text-foreground">
              {editing ? text('editTitle') : text('title')}
            </h1>
            <p className="text-sm text-muted-foreground">{text('lead')}</p>
          </header>
        )}

        {/*
          🔑 **Η ΔΗΛΩΣΗ ΧΩΡΟΥ — ΕΔΩ, ΜΙΑ ΦΟΡΑ, ΓΙΑ ΟΛΕΣ ΤΙΣ ΦΟΡΜΕΣ** (ADR-820 §5.2).

          Οι **προσωπικές** πόρτες *(ζήτηση Α9 · προσφορά Α14)* γράφουν
          `authorCompanyId: null`, δηλαδή **προσωπική θεματοφυλακή** — **και για τον
          υπάλληλο γραφείου**. Η σημασιολογία ήταν σωστή και **αόρατη**.

          🔴 **ΚΑΙ ΔΕΝ ΕΙΝΑΙ ΟΛΕΣ ΟΙ ΦΟΡΜΕΣ ΠΡΟΣΩΠΙΚΕΣ.** Το ίδιο
          `OwnerPropertyFormContent` σερβίρει **και** τη διαδρομή **της εντολής**
          (`BrokeredListingPageContent`), όπου ο υπάλληλος ενεργεί **όντως για το
          γραφείο**. Γι' αυτό ο χώρος έρχεται ως **υποχρεωτικό** `custody` από τον
          καλούντα: **η ΠΟΡΤΑ ξέρει, το κέλυφος όχι**. Η πρώτη γραφή απέδιδε τη
          δήλωση **άνευ όρων** και θα έλεγε στον μεσίτη το **αντίθετο** από την
          αλήθεια — το βρήκε ο **γεννήτορας** των route slices, όχι η κρίση.

          ⛔ **ΜΗΝ το γράψεις μέσα στην κάθε φόρμα.** Θα ήταν το κλασικό λάθος του
          **N.18** — *«κεντρικοποιείς το Α, γράφεις Β+Γ ως δίδυμα»* — και θα το έπιανε
          το `jscpd:diff` στο ίδιο commit. Είναι ακριβώς ο λόγος που γεννήθηκε αυτό το
          αρχείο (γρ. 9: το CHECK 3.28 το ζήτησε).

          🔑 **ΠΑΝΩ από τα πεδία, ΚΑΤΩ από την κεφαλίδα**: ο άνθρωπος οφείλει να ξέρει
          σε ποιον χώρο ενεργεί **πριν** αρχίσει να γράφει, όχι αφού πατήσει υποβολή.
          Το ίδιο αρχείο το έχει ήδη αποφασίσει για τις ελλείψεις (§17.2): *«η λίστα
          είναι ορατή ΠΡΙΝ πατηθεί κουμπί»*.

          ⚠️ **Αυτοκρύβεται** — και για τη ροή εντολής, και για όποιον δεν έχει
          γραφείο. **Και οι δύο** κρίσεις ζουν **μέσα** του, όχι εδώ: ένα
          `hasOrganization()` εδώ θα ήταν **δεύτερη ανάγνωση** της ίδιας ταυτότητας
          (ADR-749), και το `ShellUtilities` έχει ήδη γράψει γιατί: *«ΜΗΝ προσθέσεις
          εδώ `useAuth()` για να αποφασίσεις αν να τον δείξεις»*.
        */}
        <PersonalCustodyNotice custody={custody} />

        {notice}

        <StepsLayout steps={steps}>
        {steps !== undefined && (
          <>
            {/* Με κάθετη λίστα, η ράγα μένει μόνο σε στενό χώρο — ποτέ δύο πλοηγήσεις βημάτων ταυτόχρονα. */}
            {steps.outline === undefined ? steps.rail : <div className="pane-split:hidden">{steps.rail}</div>}
            <h2 ref={stepHeadingRef} tabIndex={-1} className="text-lg font-semibold text-foreground outline-none">
              {steps.heading}
            </h2>
          </>
        )}

        {children}

        {showIssues && <FormIssues validation={validation} text={text} locate={steps?.locateIssue} />}

        {submitState === 'failed' && (
          <p aria-live="polite" className="text-sm text-foreground">
            {text('failed')}
          </p>
        )}

        {steps !== undefined && !steps.isLast ? (
          <StepFooter steps={steps} cancelLabel={text('cancel')} onCancel={onCancel} />
        ) : section === undefined ? (
          <div className="flex flex-wrap gap-3">
            {steps !== undefined && (
              <button type="button" onClick={steps.onPrev} className={SECONDARY_CLASS}>
                {steps.prevLabel}
              </button>
            )}
            <button
              type="submit"
              disabled={validation.kind !== 'ready' || submitState === 'saving'}
              className={SUBMIT_CLASS}
            >
              {submitState === 'saving'
                ? text('saving')
                : editing
                  ? text('save')
                  : text('submit')}
            </button>
            <button type="button" onClick={onCancel} className={SECONDARY_CLASS}>
              {text('cancel')}
            </button>
          </div>
        ) : (
          <SectionSaveBar
            section={section}
            canSave={validation.kind === 'ready'}
            saving={submitState === 'saving'}
            saveLabel={submitState === 'saving' ? text('saving') : text('save')}
            onDiscard={onCancel}
          />
        )}
        </StepsLayout>
      </form>
    </FormProvider>
  );
}

const SUBMIT_CLASS =
  'rounded-md border border-border bg-card px-4 py-2 font-medium text-foreground disabled:opacity-50';
const SECONDARY_CLASS = 'rounded-md border border-border px-4 py-2 font-medium text-foreground disabled:opacity-50';

/**
 * **Η στήλη της φόρμας σε βήματα** (ADR-959): μία στήλη περιορισμένου πλάτους. Μια φόρμα απλωμένη σε 2.400 px κάνει
 * το μάτι να ταξιδεύει από ετικέτα σε πεδίο (NN/g «Web Form Design» · Carbon «Forms»).
 *
 * 🔑 **Το πλάτος από την ΚΛΙΜΑΚΑ, όχι χειρόγραφο** (ADR-797 · CHECK 3.63): `spacing.layout.measure.wide` (80ch), ίδιο
 * σχήμα με το `ListingDetailContent`. ⛔ Όχι `<ShellSurface measure>` εδώ: μέσα στο κέλυφος του `(app)` θα ήταν
 * δεύτερη επιφάνεια ⇒ δεύτερο εσωτερικό κενό (`padding-inline: var(--shell-gutter)`).
 */
const FORM_COLUMN_CLASS = 'w-full max-w-[calc(var(--spacing-layout-measure-wide)*1ch)]';

/**
 * ADR-959 §6 — με κάθετη λίστα βημάτων η στήλη των πεδίων **κρατά** τα 80ch της· η φόρμα μεγαλώνει κατά τη στήλη
 * βημάτων (16rem, ίδια με το `SectionListDetail`) + το κενό (1.5rem = `gap-6`). Κάτω από το `pane-split` η λίστα
 * κρύβεται ⇒ το ταβάνι μένει το απλό.
 */
const FORM_WITH_OUTLINE_CLASS = cn(
  FORM_COLUMN_CLASS,
  'pane-split:max-w-[calc(var(--spacing-layout-measure-wide)*1ch+17.5rem)]',
);

function formColumnClass(steps: DraftFormSteps | undefined): string | undefined {
  if (steps === undefined) return undefined;
  return steps.outline === undefined ? FORM_COLUMN_CLASS : FORM_WITH_OUTLINE_CLASS;
}

/**
 * Η διάταξη των βημάτων: χωρίς κάθετη λίστα ⇒ τίποτα (τα παιδιά στη ροή της φόρμας, όπως πριν)· με λίστα ⇒ πλέγμα
 * δύο στηλών από το `pane-split`, λίστα αριστερά **κολλητή** όσο κυλά το βήμα (ίδιες κλάσεις κομματιών με το
 * `SectionListDetail`: `sticky top-4 self-start`).
 */
function StepsLayout({
  steps,
  children,
}: {
  readonly steps: DraftFormSteps | undefined;
  readonly children: React.ReactNode;
}): React.ReactElement {
  if (steps?.outline === undefined) return <>{children}</>;
  return (
    <div className="flex flex-col gap-4 pane-split:grid pane-split:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] pane-split:gap-6">
      <div className="hidden pane-split:sticky pane-split:top-4 pane-split:block pane-split:self-start">
        {steps.outline}
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </div>
  );
}

/**
 * Η εστίαση πηγαίνει στον τίτλο του βήματος **όταν αλλάζει βήμα** — ο αναγνώστης οθόνης ακούει πού βρίσκεται, και
 * το βήμα έρχεται στην οθόνη (το ίδιο το `focus()` κυλά). ⚠️ **Όχι στο πρώτο άνοιγμα**: εκεί θα έκλεβε την εστίαση.
 */
function useStepHeadingFocus(heading: string | undefined): React.RefObject<HTMLHeadingElement | null> {
  const ref = React.useRef<HTMLHeadingElement | null>(null);
  const previous = React.useRef(heading);
  React.useEffect(() => {
    if (heading === undefined || previous.current === heading) return;
    previous.current = heading;
    ref.current?.focus();
  }, [heading]);
  return ref;
}

/** Τα κουμπιά ενός ενδιάμεσου βήματος: Προηγούμενο · Επόμενο · Ακύρωση. Η καταχώρηση ζει μόνο στο τελευταίο. */
function StepFooter({
  steps,
  cancelLabel,
  onCancel,
}: {
  readonly steps: DraftFormSteps;
  readonly cancelLabel: string;
  readonly onCancel: () => void;
}): React.ReactElement {
  return (
    <div className="flex flex-wrap gap-3">
      {!steps.isFirst && (
        <button type="button" onClick={steps.onPrev} className={SECONDARY_CLASS}>
          {steps.prevLabel}
        </button>
      )}
      <button type="button" onClick={steps.onNext} className={SUBMIT_CLASS}>
        {steps.nextLabel}
      </button>
      <button type="button" onClick={onCancel} className={SECONDARY_CLASS}>
        {cancelLabel}
      </button>
    </div>
  );
}

/**
 * **Η μπάρα αποθήκευσης της επεξεργασίας ανά ενότητα** (ADR-946 §3.4) — το μοτίβο του Shopify *Save Bar*: κολλά στο
 * κάτω μέρος της στήλης όσο κυλάς, λέει **σε μία γραμμή** αν υπάρχουν αλλαγές, και προσφέρει Απόρριψη · Αποθήκευση.
 *
 * 🔑 **Χωρίς αλλαγές, τίποτα δεν πατιέται** — ούτε η αποθήκευση (θα έστελνε κενό diff, ADR-953) ούτε η απόρριψη.
 * 🔑 **`sticky`, ΟΧΙ `fixed`**: μένει μέσα στη στήλη της ενότητας και κρατά τον χώρο της στο τέλος της ροής — ίδιο
 *   δόγμα με την κάτω μπάρα του κινητού (`record-action-bar`), χωρίς μαντεμένο `padding-bottom`.
 */
function SectionSaveBar({
  section,
  canSave,
  saving,
  saveLabel,
  onDiscard,
}: {
  readonly section: DraftFormSectionFooter;
  readonly canSave: boolean;
  readonly saving: boolean;
  readonly saveLabel: string;
  readonly onDiscard: () => void;
}): React.ReactElement {
  return (
    <footer
      className={cn(
        'sticky bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-[var(--z-index-sticky)]',
        'flex flex-wrap items-center gap-3 rounded-xl border bg-background p-3 shadow-lg',
      )}
    >
      <p aria-live="polite" className="m-0 min-w-0 flex-1 text-sm text-muted-foreground">
        {section.status}
      </p>
      <button type="button" onClick={onDiscard} disabled={!section.dirty || saving} className={SECONDARY_CLASS}>
        {section.discardLabel}
      </button>
      <button type="submit" disabled={!section.dirty || !canSave || saving} className={SUBMIT_CLASS}>
        {saveLabel}
      </button>
    </footer>
  );
}
