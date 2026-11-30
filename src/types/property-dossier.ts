/**
 * @fileoverview **Ο ΦΑΚΕΛΟΣ ΤΟΥ ΑΚΙΝΗΤΟΥ** — ό,τι αφορά το σπίτι, σε ένα μέρος, πέρα από κάθε αγγελία.
 * @related ADR-866 Ε-1 · §2.8 (Φ1.1) · §5.1 · types/owner-property.ts
 * @module types/property-dossier
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 ΔΥΟ ΟΝΤΟΤΗΤΕΣ, ΔΥΟ ΕΡΩΤΗΣΕΙΣ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Η **αγγελία** (`OwnerProperty`) απαντά *«τι προσφέρω στην αγορά;»* — ζει όσο η **πώληση**.
 * Ο **φάκελος** απαντά *«τι ξέρω για το σπίτι μου;»* — ζει όσο το **σπίτι**: υπάρχει πριν την
 * αγγελία, κατά τη διάρκειά της, και μετά από αυτήν **περνά στον επόμενο κάτοχο** (Φ4 — UK
 * digital property logbook: το βιβλίο συνεχίζει μετά την πώληση). Πολλές αγγελίες στον χρόνο
 * δείχνουν στον **ίδιο** φάκελο (Φ1.3).
 *
 * ────────────────────────────────────────────────────────────────────────────
 * ⛔ ΤΙ ΔΕΝ ΚΡΑΤΑ — ΕΠΙΤΗΔΕΣ (ADR-866 §2.8.5)
 * ────────────────────────────────────────────────────────────────────────────
 *
 * · **Κανένα στοιχείο αγγελίας** (τιμή, διαθέσεις, κοινό) — αυτά αλλάζουν ανά αγγελία.
 * · **Κανένα πεδίο της Φ2** (ΠΕΑ, παροχές) — ζουν στον **κοινό** `PropertySpecificationFields` (§5.4).
 * · **Καμία διεύθυνση ακόμη** — μπαίνει με το Φ1.3, μέσω του υπάρχοντος `OwnerPropertyPlace`,
 *   όχι με δεύτερο σχήμα τόπου.
 *
 * **Layering**: leaf — τύποι και καθαρές συναρτήσεις, καμία εξάρτηση από Firestore ή React.
 */

import type { PropertyTypeCanonical } from '@/constants/property-types';
import type { PropertyHandoverFileDeliverySummary, PropertyHandoverLifecycle } from '@/types/property-handover';
import type { PropertyHandoverProtocolSummary } from '@/types/property-handover-protocol';

// =============================================================================
// 1. ΚΥΚΛΟΣ ΖΩΗΣ
// =============================================================================

/**
 * Οι καταστάσεις του φακέλου (ADR-866 §2.8.7 Δ2).
 *
 * 🔑 **`archived` = «εκτός καθημερινής λίστας, τίποτα δεν χάνεται, επαναφέρεται»** — όπως το
 * archive/restore project του ACC/BIM 360. **Όχι** διαγραφή: φάκελο δεν σβήνει κανένας πελάτης.
 *
 * ⚠️ **Δεν υπάρχει `transferred`, επίτηδες.** Η μεταβίβαση (Φ4) είναι **γεγονός ιστορικού**
 * (ποιος → ποιον, πότε), όχι κατάσταση: ο φάκελος μένει `active` στα χέρια του νέου κατόχου. Και
 * μια τιμή που κανένας κώδικας δεν παράγει θα ήταν νεκρή ως τη Φ4.
 */
export const PROPERTY_DOSSIER_LIFECYCLES = ['active', 'archived'] as const;

export type PropertyDossierLifecycle = (typeof PROPERTY_DOSSIER_LIFECYCLES)[number];

// =============================================================================
// 1β. ΠΡΟΕΛΕΥΣΗ — από πού ήρθε ο φάκελος (ADR-916 Φ-Β · Π2 · Π3)
// =============================================================================

/**
 * **Ο φάκελος γεννήθηκε από παράδοση πώλησης** — ο αγοραστής αποδέχτηκε την πρόσκληση της κατασκευάστριας.
 *
 * 🔑 **Αμετάβλητη ιστορία + ΕΝΑ προβαλλόμενο πεδίο.** Ό,τι λέει **ποιος** και **πότε** γράφεται μία φορά, στην αποδοχή.
 * Το `handoverLifecycle` είναι **προβολή** του κύκλου ζωής της παράδοσης, που τη γράφει **μόνο** ο ένας γραφέας της
 * παράδοσης στην ίδια συναλλαγή: ο αγοραστής **δεν** διαβάζει ποτέ το `property_handovers` (ADR-916 Δ10 — κρατά και
 * τους συνιδιοκτήτες), άρα το «ετοιμάζεται / έτοιμος / ακυρώθηκε» φτάνει σε αυτόν **μόνο** από εδώ.
 *
 * ⚠️ `issuerName` = **στιγμιότυπο** στην αποδοχή, όχι αναφορά: ο φάκελος ζει **εφ' όρου ζωής** — και μετά το κλείσιμο
 * της εταιρείας (Δ2) — άρα δεν μπορεί να εξαρτάται από έγγραφο που ίσως πάψει να υπάρχει.
 */
export interface PropertyDossierHandoverOrigin {
  readonly kind: 'handover';
  readonly handoverId: string;
  readonly issuerCompanyId: string;
  readonly issuerName: string | null;
  readonly acceptedAt: string;
  readonly handoverLifecycle: PropertyHandoverLifecycle;
  /**
   * Φ-Γ1 — **προβολή** της προόδου αντιγραφής («Παραδόθηκαν 12 από 14 έγγραφα»), μόνο στον **κύριο** φάκελο·
   * τη γράφει ο ένας γραφέας της παράδοσης. `null` ⇒ δεν έχει ξεκινήσει.
   */
  readonly fileDelivery: PropertyHandoverFileDeliverySummary | null;
  /**
   * Φ-Γ2 Σ4 — **προβολή** του τελευταίου σφραγισμένου Πρωτοκόλλου παράδοσης, μόνο στον **κύριο** φάκελο· τη γράφει ο
   * γραφέας του πρωτοκόλλου στη συναλλαγή της έκδοσης. `null` ⇒ δεν εκδόθηκε ακόμη.
   */
  readonly protocol: PropertyHandoverProtocolSummary | null;
  /**
   * Φ-Γ1 · Δ4 — φάκελος **παρακολουθήματος** (θέση στάθμευσης · αποθήκη): ο κύριος φάκελος της ίδιας παράδοσης.
   * `null` ⇒ αυτός **είναι** ο κύριος. Χωριστός φάκελος, γιατί μεταπωλείται χωριστά (χωριστός ΚΑΕΚ).
   */
  readonly appurtenanceOf: string | null;
}

/** Κλειστό σύνολο προελεύσεων — σήμερα **μία** (Φ4: η παράδοση ιδιώτη → ιδιώτη θα προσθέσει τη δική της). */
export type PropertyDossierOrigin = PropertyDossierHandoverOrigin;

// =============================================================================
// 1γ. ΠΡΟΕΛΕΥΣΗ ΟΝΟΜΑΤΟΣ — ποιος ονόμασε τον φάκελο (ADR-866 §2.11.8 · Ε-Φ1.3β-3)
// =============================================================================

/**
 * **Ποιος έδωσε το όνομα** — σχήμα Google Docs: το «Untitled document» παίρνει τον τίτλο από το περιεχόμενο **μέχρι** να
 * το ονομάσει άνθρωπος· από εκεί και πέρα **κερδίζει ο άνθρωπος**, πάντα.
 *
 * | Τιμή | Ποιος | Ακολουθεί τον τίτλο της αγγελίας; |
 * |---|---|---|
 * | `placeholder` | κανείς — η φόρμα τον γέννησε πριν γραφτεί τίτλος («Ακίνητο χωρίς όνομα») | **ναι** |
 * | `listing` | ο τίτλος της αγγελίας | **ναι** |
 * | `human` | ο άνθρωπος (διάλογος «Νέος φάκελος» · μετονομασία) ή παράδοση πώλησης | **ποτέ** |
 *
 * 🔴 **Το περιστατικό** (2026-11-30, `pdos_f16d8eba…`): 3/3 φάκελοι της φόρμας έμειναν «Ακίνητο χωρίς όνομα» για πάντα,
 * γιατί ο άνθρωπος ανεβάζει **πριν** γράψει τίτλο και το όνομα πάγωνε στη γέννηση.
 *
 * ⚠️ Το placeholder **αποθηκεύεται** ως κείμενο (όπως το Drive γράφει `name: "Untitled document"`): το `label` ρέει σε
 * ειδοποιήσεις, ίχνη και προσκλήσεις στον διακομιστή, που δεν έχουν τη γλώσσα του αναγνώστη.
 */
export const PROPERTY_DOSSIER_LABEL_SOURCES = ['placeholder', 'listing', 'human'] as const;

export type PropertyDossierLabelSource = (typeof PROPERTY_DOSSIER_LABEL_SOURCES)[number];

/** Φρουρός για τιμές **από έγγραφο ή δίκτυο** — ποτέ `as`. */
export function isPropertyDossierLabelSource(value: unknown): value is PropertyDossierLabelSource {
  return (PROPERTY_DOSSIER_LABEL_SOURCES as readonly unknown[]).includes(value);
}

// =============================================================================
// 2. Η ΟΝΤΟΤΗΤΑ
// =============================================================================

/** Ο φάκελος, όπως αποθηκεύεται στο `property_dossiers/{id}`. */
export interface PropertyDossier {
  /** Enterprise id (`pdos_*`) — N.6, **ποτέ** `addDoc`. Το προ-γεννά ο πελάτης (§2.8.7 Δ4). */
  readonly id: string;
  /**
   * Ο **κάτοχος** — το μέλος `{ userId }` της `CustodyScope` (ADR-866 §2.8.7 Δ1).
   *
   * 🔴 **ΟΧΙ `authorUserId`**: εκείνο σημαίνει «ποιος **έγραψε**» και είναι αμετάβλητο (ADR-777
   * §8.33). Ο φάκελος **αλλάζει χέρια** (Φ4) — όπως ο ρόλος `owner` στο Google Drive αλλάζει πάνω
   * στο **ίδιο** αρχείο. Και με αυτό το όνομα, το `custodyScopeFromData(φάκελος)` απαντά χωρίς
   * μετάφραση, όπως για τα προσωπικά αρχεία του.
   */
  readonly userId: string;
  /** Ό,τι λέει ο άνθρωπος το σπίτι του («Διαμέρισμα Καλαμαριάς»). Πάντα μη κενό μετά το `trim`. */
  readonly label: string;
  /** **Ποιος έδωσε το όνομα** (ADR-866 §2.11.8) — κρίνει αν ακολουθεί τον τίτλο της αγγελίας. Βλ. {@link PropertyDossierLabelSource}. */
  readonly labelSource: PropertyDossierLabelSource;
  /**
   * Το είδος — **ίδιο όνομα και λεξιλόγιο** με το `OwnerProperty.type`, ώστε η γέννηση από αγγελία
   * (Φ1.3) να είναι **αντιγραφή**, όχι μετάφραση. `null` όπως και εκεί: δεν είναι γνωστό.
   */
  readonly type: PropertyTypeCanonical | null;
  readonly lifecycle: PropertyDossierLifecycle;
  /** `null` ⇒ τον γέννησε ο ίδιος ο άνθρωπος («Νέος φάκελος» · αγγελία ιδιώτη). Βλ. {@link PropertyDossierHandoverOrigin}. */
  readonly origin: PropertyDossierOrigin | null;
  /**
   * 🖼️ ADR-866 §2.13.2 — το αρχείο που **ο άνθρωπος** όρισε ως εξώφυλλο, ή `null` = αυτόματο (πρώτη φωτογραφία → πρώτο
   * σχέδιο). **Παράκαμψη, όχι αλήθεια**: αν το αρχείο πάει στον κάδο ή πάψει να απεικονίζεται, η κρίση
   * (`dossierCoverCandidatesOf`) γυρίζει σιωπηλά στο αυτόματο — το πεδίο δεν «σπάει» ποτέ την κάρτα.
   */
  readonly coverFileId: string | null;
  /** ISO — `nowISO()`, όπως η αγγελία. */
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * **Ό,τι συντάσσει ο άνθρωπος** — και **μόνο** αυτό.
 *
 * ⚠️ Ο κάτοχος, η ταυτότητα, ο κύκλος ζωής και οι χρόνοι **δεν είναι στον τύπο**, άρα δεν μπορούν
 * να σταλούν από το δίκτυο — η ίδια άμυνα με τον κανόνα Firestore (`write: false`), αλλά στη
 * μεταγλώττιση. Ίδιο ιδίωμα με το `OwnerPropertyDraft`.
 */
export interface PropertyDossierDraft {
  readonly label: string;
  readonly type: PropertyTypeCanonical | null;
}

/** Ποιος και με ποια ταυτότητα — **από τον διακομιστή**, ποτέ από το σώμα του αιτήματος. */
export interface PropertyDossierBirth {
  readonly id: string;
  readonly userId: string;
}

/**
 * **Ο νέος φάκελος.** Γεννιέται `active`, με `createdAt === updatedAt`.
 *
 * ⚠️ Ο χρόνος **δίνεται**, δεν διαβάζεται εδώ: όταν ο φάκελος γεννιέται μέσα στη δέσμη της
 * αγγελίας (Φ1.3), οι δύο εγγραφές πρέπει να λένε την **ίδια** στιγμή.
 */
export function newPropertyDossier(
  birth: PropertyDossierBirth,
  draft: PropertyDossierDraft,
  now: string,
  origin: PropertyDossierOrigin | null = null,
  labelSource: PropertyDossierLabelSource = 'human',
): PropertyDossier {
  return {
    id: birth.id,
    userId: birth.userId,
    label: draft.label.trim(),
    labelSource,
    type: draft.type,
    lifecycle: 'active',
    origin,
    coverFileId: null,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * **Μια μεταβολή φακέλου** (ADR-866 Φ1.2 · Ε-Φ1.2-1) — κλειστό σύνολο, **δύο** πράξεις:
 * · `details` — μετονομασία / διόρθωση είδους (ό,τι συντάσσει ο άνθρωπος — `PropertyDossierDraft`)·
 * · `lifecycle` — αρχειοθέτηση / επαναφορά (Ε-Φ1.1-2· **καμία** διαγραφή).
 *
 * ⚠️ **Χωριστές, όχι ένα ελεύθερο `Partial<PropertyDossier>`**: η αρχειοθέτηση **δεν** ξανακρίνει τα
 * invariants του ονόματος (ο άνθρωπος πρέπει να μπορεί να αρχειοθετήσει φάκελο **ακόμη κι αν** το όνομά
 * του έγινε άκυρο στο μεταξύ με αλλαγή κανόνα), ενώ η μετονομασία τα κρίνει **πάντα**.
 */
export type PropertyDossierChange =
  | { readonly kind: 'details'; readonly draft: PropertyDossierDraft }
  | { readonly kind: 'lifecycle'; readonly lifecycle: PropertyDossierLifecycle }
  /** 🖼️ §2.13.2 — «Ορισμός ως εξώφυλλο» (`string`) · «Επαναφορά αυτόματου» (`null`). Την επιλεξιμότητα την κρίνει ο γραφέας. */
  | { readonly kind: 'cover'; readonly coverFileId: string | null };

/**
 * **Η επόμενη κατάσταση** μετά από μια μεταβολή — καθαρή, η **ίδια** για τον γραφέα και για κάθε οθόνη.
 *
 * 🔑 Επιστρέφει **τον ίδιο** φάκελο (ίδια αναφορά) όταν η μεταβολή **δεν αλλάζει τίποτα** — έτσι ο γραφέας
 * κρίνει «ιδεμπότητο ⇒ καμία εγγραφή, κανένα ίχνος» με μια σύγκριση αναφοράς, χωρίς δεύτερο κριτή
 * ισότητας που θα μπορούσε να αποκλίνει. Το `updatedAt` αλλάζει **μόνο** όταν αλλάζει κάτι.
 */
export function applyPropertyDossierChange(
  current: PropertyDossier,
  change: PropertyDossierChange,
  now: string,
): PropertyDossier {
  if (change.kind === 'lifecycle') {
    return change.lifecycle === current.lifecycle
      ? current
      : { ...current, lifecycle: change.lifecycle, updatedAt: now };
  }
  if (change.kind === 'cover') {
    return change.coverFileId === current.coverFileId
      ? current
      : { ...current, coverFileId: change.coverFileId, updatedAt: now };
  }
  const label = change.draft.label.trim();
  if (label === current.label && change.draft.type === current.type) return current;
  // 🔑 Μετονομασία από άνθρωπο ⇒ `human`: από εδώ και πέρα ο τίτλος της αγγελίας δεν τον αγγίζει (§2.11.8).
  const labelSource = label === current.label ? current.labelSource : 'human';
  return { ...current, label, labelSource, type: change.draft.type, updatedAt: now };
}

/**
 * **Ο τίτλος της αγγελίας φτάνει στον φάκελο** (ADR-866 §2.11.8) — καθαρή, η **ίδια** για τη γέννηση αγγελίας και για
 * κάθε αλλαγή τίτλου. Επιστρέφει **τον ίδιο** φάκελο (ίδια αναφορά) όταν δεν αλλάζει τίποτα ⇒ ο γραφέας κρίνει
 * «καμία εγγραφή, κανένα ίχνος» με σύγκριση αναφοράς, όπως στο {@link applyPropertyDossierChange}.
 *
 * - `human` ⇒ **ποτέ** αλλαγή: ο άνθρωπος κερδίζει.
 * - κενός τίτλος ⇒ καμία αλλαγή (ένα placeholder δεν γίνεται κενό όνομα).
 */
export function applyListingTitle(current: PropertyDossier, title: string, now: string): PropertyDossier {
  if (current.labelSource === 'human') return current;
  const label = propertyDossierLabelFrom(title);
  if (label === '') return current;
  if (label === current.label && current.labelSource === 'listing') return current;
  return { ...current, label, labelSource: 'listing', updatedAt: now };
}

// =============================================================================
// 3. ΤΙ ΔΕΝ ΕΠΙΤΡΕΠΕΤΑΙ ΝΑ ΥΠΑΡΞΕΙ
// =============================================================================

/** Το μέγιστο μήκος ονόματος — αρκετό για «Μεζονέτα Πανοράματος, 2ος–3ος», όχι για κείμενο. */
export const PROPERTY_DOSSIER_LABEL_MAX = 120;

/**
 * Οι παραβιάσεις, ως **κλειστό σύνολο κωδικών** — κωδικοί, όχι μηνύματα: το μήνυμα ζει στα locale
 * (N.11), ίδιο ιδίωμα με τα `OWNER_PROPERTY_INVARIANTS`.
 *
 * ⚠️ Ζουν **εδώ** και όχι σε χωριστό αρχείο (όπως `owner-property-invariants.ts`): δύο κωδικοί που
 * κρίνουν ένα πεδίο δεν είναι δεύτερη ευθύνη· θα χωρίσουν όταν ο φάκελος αποκτήσει κανόνες μεταξύ πεδίων.
 */
export const PROPERTY_DOSSIER_INVARIANTS = ['label-required', 'label-too-long'] as const;

export type PropertyDossierInvariant = (typeof PROPERTY_DOSSIER_INVARIANTS)[number];

/** Φρουρός για τιμές **από το δίκτυο** (σώμα 422) — ποτέ `as`: ένας άγνωστος κωδικός δεν γίνεται ωμό κλειδί i18n. */
export function isPropertyDossierInvariant(value: unknown): value is PropertyDossierInvariant {
  return (PROPERTY_DOSSIER_INVARIANTS as readonly unknown[]).includes(value);
}

/**
 * **Όλες** οι παραβιάσεις ενός προσχεδίου — η **ίδια** συνάρτηση τρέχει η φόρμα (για να δείξει) και
 * η πύλη γραφής (γιατί δεν εμπιστεύεται καμία φόρμα).
 */
export function propertyDossierInvariantViolations(
  draft: PropertyDossierDraft,
): PropertyDossierInvariant[] {
  const label = draft.label.trim();
  if (label === '') return ['label-required'];
  return label.length > PROPERTY_DOSSIER_LABEL_MAX ? ['label-too-long'] : [];
}

/**
 * **Όνομα φακέλου από ελεύθερο κείμενο** (ADR-866 Φ1.3) — π.χ. τον τίτλο της αγγελίας που τον γεννά.
 *
 * 🔑 Κόβει σε **χαρακτήρες** (`Array.from`), όχι σε μονάδες UTF-16, ώστε ένα emoji στο όριο να μη σπάσει στη μέση·
 * μετά ξανακόβει ώσπου να χωρά στο **ίδιο** μέτρο που κρίνει το invariant (`length`). Κενό αποτέλεσμα ⇒ ο καλών
 * οφείλει να δώσει όνομα — εδώ **δεν** επινοείται κείμενο (N.11: το προεπιλεγμένο όνομα είναι του locale, στον πελάτη).
 */
export function propertyDossierLabelFrom(text: string): string {
  const characters = Array.from(text.trim()).slice(0, PROPERTY_DOSSIER_LABEL_MAX);
  while (characters.join('').length > PROPERTY_DOSSIER_LABEL_MAX) characters.pop();
  return characters.join('').trim();
}
