/**
 * @fileoverview **ΕΠΙΛΟΓΕΣ ΛΙΣΤΑΣ: ΜΟΝΟ ΤΥΠΟΙ** — `{ value, label }` (έτοιμη ετικέτα) και `{ value, labelKey }` (κλειδί i18n).
 * @related ADR-588 (Φ3 της ενοποίησης «Select με ετικέτα» — αντικατέστησε το `SelectOption` του `OptionSelectField`) · ADR-884 §4.10
 * @module lib/forms/select-options
 *
 * 🔑 Οι κατάλογοι επιλογών ζουν σε config/`lib` **χωρίς** μεταφραστή (`parking-general-tab-config`,
 *    `space-operational-draft` κ.λπ.): κρατούν το **κλειδί**. Η οθόνη τα μεταφράζει **μία φορά** με το `translateOptions`
 *    (`./translate-options`) και τα δίνει στο `@/components/shared/forms/LabeledSelect`.
 * 🔑 Δύο ονόματα για δύο σχήματα: ίδιο όνομα (`SelectOption`) με άλλο σχήμα ήταν η σύγκρουση που έφερνε το αυτόματο
 *    import του IDE.
 * 🔑 **Γιατί ΔΥΟ αρχεία (CHECK 3.34 G):** η πύλη του i18n shell slice ακολουθεί το **module**, όχι το `import type`. Όταν η
 *    `translateOptions` ζούσε εδώ, κάθε διαδρομή που ήθελε **μόνο τον τύπο** (`NewImportPanel` · `TourPlacementForm` ·
 *    `TourRoomFields`) έφτανε σε μια δυναμική `t(option.labelKey)` και η πύλη τη μετρούσε ανεπίλυτη. Εδώ μένουν **μόνο τύποι**
 *    και η συνάρτηση ζει στο `./translate-options`. Έτσι η διαδρομή που θέλει μόνο τύπο δεν τραβά τον μεταφραστή.
 *    ⚠️ ΜΗΝ προσθέσεις συνάρτηση εδώ.
 *
 * **Layering**: leaf — καμία εξάρτηση από React ή από `components/` (το `lib` δεν κοιτάζει προς τα πάνω· το `LabeledSelect`
 * εισάγει από εδώ).
 */

/** Μία επιλογή με **ήδη μεταφρασμένη** ετικέτα. */
export interface SelectOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

/** Μία επιλογή: η αποθηκευμένη τιμή + το κλειδί i18n της ετικέτας της. */
export interface LabelKeyOption<T extends string = string> {
  readonly value: T;
  readonly labelKey: string;
}
