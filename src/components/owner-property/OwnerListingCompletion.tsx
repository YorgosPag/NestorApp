'use client';

/**
 * @fileoverview **ΠΟΣΟ ΠΛΗΡΗΣ ΕΙΝΑΙ Η ΑΓΓΕΛΙΑ ΣΟΥ — ΚΑΙ ΤΙ ΝΑ ΚΑΝΕΙΣ ΤΩΡΑ** (ADR-842 Φ5).
 * @related ADR-842 §5 (Α2 · Α5) · §6 #7 · §7 (Φ5) · ADR-287 (η μηχανή) · ADR-777 Α14
 * @module components/owner-property/OwnerListingCompletion
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🎯 ΤΟ ΚΙΝΗΤΡΟ ΠΡΙΝ ΤΗ ΦΟΡΜΑ — ΚΑΙ ΕΙΝΑΙ ΣΕΙΡΑ ΜΕ ΛΟΓΟ, ΟΧΙ ΔΙΑΤΑΞΗ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Η **Φ5 τρέχει ΠΡΙΝ τη Φ4** επίτηδες (ADR-842 §7): πρώτα ο άνθρωπος **βλέπει τι
 * κερδίζει**, μετά του ζητείται να συμπληρώσει. Είναι το μοτίβο *«publish first, then
 * improve»* της Airbnb (§4) — και το αντίθετο του «γέμισε 40 πεδία πριν δημοσιεύσεις»,
 * που είναι ο λόγος που η `/offers/new` μένει **ακριβώς 8 πεδία** για πάντα (Α2).
 *
 * ⛔ **ΚΑΜΙΑ ΔΕΥΤΕΡΗ ΜΗΧΑΝΗ (Α5).** Αυτό το αρχείο **δεν υπολογίζει πληρότητα**: ρωτά
 * τον μεταφραστή (`listingCompletionArgs`) και τη μηχανή του ADR-287, και **ζωγραφίζει**.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΤΡΕΙΣ ΠΡΟΤΑΣΕΙΣ ΤΗ ΦΟΡΑ — ΚΑΙ ΓΙ' ΑΥΤΟ ΔΕΝ ΕΙΝΑΙ ΤΟ `PropertyCompletionBreakdown`
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Υπάρχει ήδη οθόνη που δείχνει **όλες** τις ελλείψεις: το
 * `features/property-details/components/PropertyCompletionBreakdown.tsx`. Είναι
 * **σωστή για τον επαγγελματία** που ελέγχει την καρτέλα του — και **λάθος εδώ**.
 *
 * Το ADR-842 §6 #7 το γράφει ρητά: *«ΜΗΝ δείξεις όλες τις ελλείψεις μαζί… σωστό για
 * **φράγματα**, λάθος για **coaching**. Προτάσεις **3 τη φορά**.»* Είκοσι μία γραμμές
 * «λείπει» σε άνθρωπο που μόλις δημοσίευσε το σπίτι του διαβάζονται ως
 * **κατηγορητήριο** — και το μετρήσιμο αποτέλεσμα είναι ότι δεν συμπληρώνει **κανένα**.
 *
 * 🔑 Τα τρία **δεν** είναι τυχαία: είναι τα **βαρύτερα** που λείπουν (η μηχανή τα
 * επιστρέφει ήδη ταξινομημένα κατά βάρος), δηλαδή αυτά που μετακινούν περισσότερο τον
 * δείκτη. Και ο τίτλος λέει **πόσα** μένουν συνολικά — *«strong information scent»*
 * κατά NN/g, ποτέ «Περισσότερα».
 *
 * ⚠️ **ΕΝΑ ΜΟΝΟ ΔΙΚΟ ΤΟΥ ΚΛΕΙΔΙ i18n** (`completion.suggestion.photosRemaining`, §7.7.6 —
 * η γραμμή φωτογραφιών με αριθμό). Όλα τα υπόλοιπα κείμενα ζουν ήδη στο
 * `properties:completion.*` (τίτλος, οι τρεις βαθμίδες, και **όλα** τα ονόματα
 * πεδίων) από το ADR-287. Ένα δεύτερο σύνολο ετικετών για τα ίδια πεδία θα ήταν
 * δεύτερο μητρώο — και θα απέκλινε την πρώτη φορά που κάποιος μετονόμαζε ένα.
 */

import React from 'react';

import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';
import { cn } from '@/lib/utils';
import {
  completionFieldLabelKey,
  type FieldKey,
} from '@/constants/field-completion-weights';
import { photosShortOfOptimal } from '@/constants/media-completion-thresholds';
import type { PropertyTypeCanonical } from '@/constants/property-types';
import { offerImproveHref } from '@/lib/owner-property/owner-property-routes';
import { Link } from '@/lib/workspace/navigation';
import { assessOwnerCompletion, type OwnerCompletionSubject } from '@/lib/owner-property/owner-completion-subject';

import {
  completionBucketIndicatorClass,
  completionBucketTextClass,
} from '@/components/completion/completion-bucket-classes';

const NS = 'properties';
const K = `${NS}:completion`;

/**
 * Πόσες προτάσεις δείχνουμε **ταυτόχρονα**.
 *
 * ⛔ **ΜΗΝ το ανεβάσεις για να «φαίνονται όλα»** — αυτό είναι το
 * `PropertyCompletionBreakdown`, και είναι άλλη οθόνη για άλλον άνθρωπο (δες την
 * κεφαλίδα). Ο αριθμός είναι απόφαση του ADR-842 §6 #7.
 */
const SUGGESTIONS_AT_A_TIME = 3;

/**
 * **Πού οδηγεί μια πρόταση** (ADR-842 §7.7.7) — σύνδεσμος προς άλλη οθόνη, ή ενέργεια **πάνω στην ίδια** (η σελίδα
 * της αγγελίας ανοίγει τη φόρμα της χωρίς πλοήγηση και χωρίς γύρο στον server).
 *
 * 🔑 **Το component δεν ξέρει διευθύνσεις.** Τον προορισμό τον δίνει ο οικοδεσπότης, που ρωτά το **ένα** μητρώο
 * (`ownerCompletionEntryFor`) — το ίδιο που αποφασίζει και ποια πεδία εξαιρούνται.
 */
export type CompletionSuggestionDestination =
  | { readonly kind: 'link'; readonly href: React.ComponentProps<typeof Link>['href'] }
  | { readonly kind: 'action'; readonly run: () => void };

/** Η πρόταση ως σύνδεσμος: υπογράμμιση (όχι μόνο χρώμα — WCAG 1.4.1), ίδιο ύφος σε `<a>` και `<button>`. */
const SUGGESTION_LINK = 'text-left font-normal underline underline-offset-2';

/**
 * Μία πρόταση: το όνομα του πεδίου, από το **υπάρχον** μητρώο ετικετών.
 *
 * ⚠️ **Το κλειδί το δίνει το {@link completionFieldLabelKey}, ποτέ το component**: για
 * οικόπεδο το `floorplan` λέγεται **«Τοπογραφικό διάγραμμα»** και όχι «Κάτοψη» —
 * μετρημένο στην οθόνη, ADR-842 §7.6.8. Η ίδια απόφαση διαβάζεται και από το
 * `PropertyCompletionBreakdown`· ένα χειρόγραφο κλειδί εδώ θα ήταν η δεύτερη αυθεντία.
 */
function Suggestion({
  fieldKey,
  propertyType,
  photosRemaining,
  destination,
}: {
  fieldKey: FieldKey;
  propertyType: PropertyTypeCanonical | null;
  /**
   * ADR-842 §7.7.6 — πόσες φωτογραφίες λείπουν ως το κατώφλι, **μόνο όταν ο άνθρωπος έχει
   * ήδη ανεβάσει κάποιες**. `null` ⇒ σκέτο όνομα πεδίου (και πάντα για κάθε άλλο πεδίο).
   */
  photosRemaining: number | null;
  /** ADR-842 §7.7.7 — πού απαντιέται η πρόταση. `null` ⇒ σκέτο κείμενο (ο οικοδεσπότης δεν έχει δρόμο ως εκεί). */
  destination: CompletionSuggestionDestination | null;
}): React.ReactElement {
  const { t } = useTranslation([NS]);
  const field =
    fieldKey === 'photos' && photosRemaining !== null
      ? t(`${K}.suggestion.photosRemaining`, { count: photosRemaining })
      : t(`${NS}:${completionFieldLabelKey(fieldKey, propertyType)}`);
  // Η πρόταση είναι εργασία, με ρήμα μπροστά, ώστε να μη μοιάζει με το ομώνυμο κουμπί ενέργειας
  // (π.χ. «Περιήγηση 360°»). ΕΝΑ πρότυπο γύρω από το ΥΠΑΡΧΟΝ όνομα πεδίου, όχι δεύτερο σύνολο ετικετών.
  const label = t(`${K}.suggestion.add`, { field });
  return (
    <li className="text-sm text-foreground">
      {destination === null ? (
        label
      ) : destination.kind === 'link' ? (
        <Link href={destination.href} className={SUGGESTION_LINK}>
          {label}
        </Link>
      ) : (
        <button type="button" onClick={destination.run} className={SUGGESTION_LINK}>
          {label}
        </button>
      )}
    </li>
  );
}

/**
 * **Ο αριθμός της γραμμής φωτογραφιών** — ή `null` όταν δεν έχει νόημα να ειπωθεί.
 *
 * 🔑 **Μόνο στο ΜΕΡΙΚΟ.** Με μηδέν φωτογραφίες το «λείπουν 8 **ακόμη**» θα ήταν ψέμα
 * διατύπωσης (δεν υπάρχει «ακόμη» πριν από την πρώτη)· ο αριθμός κερδίζει τη θέση του όταν
 * ο άνθρωπος έχει ξεκινήσει και θέλει να ξέρει πόσο απέχει (goal-gradient). Την αφαίρεση
 * την κάνει ο ιδιοκτήτης των κατωφλίων, όχι η οθόνη.
 */
function photosRemainingFor(photoCount: number, type: unknown): number | null {
  if (photoCount <= 0) return null;
  const remaining = photosShortOfOptimal(photoCount, type);
  return remaining > 0 ? remaining : null;
}

/**
 * **Ο δείκτης πληρότητας της αγγελίας του ιδιώτη.**
 *
 * 🔑 **Η είσοδος είναι η ΔΗΜΟΣΙΑ αγγελία, όχι ο `OwnerProperty`** — και είναι η
 * ανατροπή που έφερε η μέτρηση της Φ5 (δες `listing-completion-slice.ts`): η ίδια
 * προβολή εξυπηρετεί **και** τον ιδιώτη **και** την εταιρεία, με μία γραφή. Έτσι ο
 * δείκτης μετρά **ακριβώς ό,τι βλέπει ο αγοραστής** — όχι ό,τι κρατά η βάση.
 *
 * 🔴 **ADR-842 §7.7 — το ΥΠΟΚΕΙΜΕΝΟ, όχι σκέτη αγγελία.** Η αγγελία φτάνει μαζί με το
 * *«τι δεν μπορεί να απαντήσει αυτός ο άνθρωπος»* (`ownerCompletionSubject`): τα μέσα
 * είναι της **δημοσιευμένης** αγγελίας, και ό,τι δεν έχει είσοδο ούτε χρεώνεται ούτε
 * προτείνεται. `null` = η ανάγνωση της δημοσίευσης δεν ολοκληρώθηκε ⇒ **τίποτα**, αντί
 * για ποσοστό που θα άλλαζε σε ένα καρέ.
 */
export function OwnerListingCompletion({
  subject,
  improveOfferId = null,
  resolveSuggestion,
}: {
  readonly subject: OwnerCompletionSubject | null;
  /**
   * ADR-898 Φ3β-2 · ADR-842 Φ4 — η αγγελία που ανοίγει η οθόνη «Βελτίωσε την αγγελία σου». `null` πριν τη
   * δημοσίευση: πρώτα δημοσίευση, μετά βελτίωση (Airbnb) — ο σύνδεσμος δεν εμφανίζεται.
   */
  readonly improveOfferId?: string | null;
  /**
   * ADR-842 §7.7.7 — ο δρόμος κάθε πρότασης προς το πεδίο της. Παραλείπεται ⇒ οι προτάσεις μένουν σκέτο κείμενο.
   */
  readonly resolveSuggestion?: (fieldKey: FieldKey) => CompletionSuggestionDestination | null;
}): React.ReactElement | null {
  const { t } = useTranslation([NS]);
  const colors = useSemanticColors();

  // 🔑 Οι ΙΔΙΕΣ είσοδοι για το ποσοστό και για τον αριθμό της γραμμής φωτογραφιών — μία
  //    μετάφραση της αγγελίας, ώστε τα δύο να μην μπορούν να διαφωνήσουν (ADR-842 §7.7.6).
  const judged = React.useMemo(() => {
    if (subject === null) return null;
    // ADR-946 §3.4 — η ΙΔΙΑ συναρμολόγηση με το σήμα «λείπει κρίσιμο» της λίστας ενοτήτων.
    const { args, assessment } = assessOwnerCompletion(subject);
    return {
      assessment,
      photosRemaining: photosRemainingFor(args.mediaCounts.photos, args.formData.type),
    };
  }, [subject]);

  if (judged === null) return null;
  const { assessment, photosRemaining } = judged;

  // ⛔ Η μηχανή κρύβει τον δείκτη μόνο για `draft` — και μια **δημοσιευμένη** αγγελία
  //    δεν είναι πρόχειρο εξ ορισμού (δες `property-completion-stance.ts`). Η γραμμή
  //    μένει γιατί το συμβόλαιο της μηχανής το ζητά, όχι επειδή περιμένουμε να πυροδοτήσει.
  if (assessment.shouldHide) return null;

  const { percentage, bucketColor, missing } = assessment;
  const shown = missing.slice(0, SUGGESTIONS_AT_A_TIME);

  // 🎨 ADR-770 §18 — ΤΟ ΧΡΩΜΑ ΕΙΝΑΙ COACHING, ΟΧΙ ΣΦΑΛΜΑ. Κόκκινο = «κάτι χάλασε»· μια
  //    αγγελία που μόλις δημοσιεύτηκε δεν χάλασε, απλώς δεν συμπληρώθηκε (ADR-842 §6 #7:
  //    «κατηγορητήριο»). Η ΒΑΘΜΙΔΑ μένει ίδια — το κείμενο εξακολουθεί να λέει «κρίσιμα» —
  //    αλλάζει μόνο ο ΤΟΝΟΣ: η κόκκινη εμφανίζεται κεχριμπαρένια (LinkedIn «profile
  //    strength» · Airbnb listing quality). Ο επαγγελματίας (`PropertyCompletionMeter`)
  //    κρατά το κόκκινο: εκεί είναι φράγμα, όχι coaching.
  const tone = bucketColor === 'red' ? 'amber' : bucketColor;

  return (
    <Card asChild className="flex flex-col gap-2 p-4">
      <section aria-label={t(`${K}.aria`)}>
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-medium text-foreground">{t(`${K}.title`)}</h2>
          <p className={cn('text-sm font-semibold', completionBucketTextClass(tone, colors))}>
            {percentage}%
          </p>
        </header>

        <Progress
          value={percentage}
          className="h-2"
          indicatorClassName={completionBucketIndicatorClass(tone)}
        />

        {/*
          🔑 **Η ΒΑΘΜΙΔΑ ΜΕΤΡΑΕΙ ΤΟ ΣΩΣΤΟ ΠΡΑΓΜΑ ΣΕ ΚΑΘΕ ΧΡΩΜΑ.** Στο κόκκινο μιλάμε για
          τα **κρίσιμα** (εκεί είναι ο πόνος)· στο πορτοκαλί για **όλες** τις βελτιώσεις
          (εκεί μένουν μόνο μικρά). Το ίδιο κείμενο και στις δύο θα ήταν είτε
          τρομακτικό είτε ανακριβές.
        */}
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {bucketColor === 'green'
            ? t(`${K}.bucket.green`)
            : bucketColor === 'amber'
              ? t(`${K}.bucket.amber`, { count: missing.length })
              : t(`${K}.bucket.red`, { count: assessment.missingCritical.length })}
        </p>

        {shown.length > 0 && (
          <>
            {/*
              📐 **NN/g — «strong information scent»**: η επικεφαλίδα λέει **τι** είναι η
              λίστα, και η βαθμίδα από πάνω λέει **πόσα** μένουν συνολικά. Ποτέ
              «Περισσότερα», που είναι η διατύπωση χωρίς άρωμα.
            */}
            <h3 className="text-sm font-medium text-foreground">{t(`${K}.breakdown.heading`)}</h3>
            <ul className="flex flex-col gap-1">
              {shown.map((fieldKey) => (
                <Suggestion
                  key={fieldKey}
                  fieldKey={fieldKey}
                  propertyType={assessment.propertyType}
                  photosRemaining={photosRemaining}
                  destination={resolveSuggestion?.(fieldKey) ?? null}
                />
              ))}
            </ul>
          </>
        )}

        {missing.length === 0 && (
          <p className="text-sm text-muted-foreground">{t(`${K}.breakdown.allComplete`)}</p>
        )}

        {improveOfferId !== null && (
          <Link href={offerImproveHref(improveOfferId)} className="self-start text-sm font-medium underline">
            {t(`${K}.improveLink`)}
          </Link>
        )}
      </section>
    </Card>
  );
}
