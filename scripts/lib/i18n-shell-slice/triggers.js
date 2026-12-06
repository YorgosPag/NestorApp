/**
 * CHECK 3.34 (ADR-744 §23.9) — ΠΟΙΕΣ αλλαγές του ευρετηρίου αφορούν το i18n shell slice, και με ΠΟΙΑ ορίσματα
 * κρίνεται η πύλη. ΜΙΑ πηγή, καθαρή (χωρίς git, χωρίς typescript), ώστε να τη ρωτούν ο δρομολογητής ΚΑΙ η άγκυρα.
 *
 * 🔴 ΓΙΑΤΙ ΥΠΑΡΧΕΙ (2026-12-06, μέτρο Α της ταχύτητας commit): η 3.34 έτρεχε ΔΥΟ φορές σε κάθε commit με `src/*.ts` ή
 * locale — μία στη Φάση 0.10 του hook (σειριακά, ορίσματα = ACMD ∩ αυτό το regex) και μία στη Φάση 1 (ορίσματα = μόνο
 * τα ACM `.ts/.tsx`). Μετρημένα ~46 s σειριακά για τη δεύτερη, ίδια ερώτηση. Τώρα τρέχει ΜΙΑ φορά, με την ΕΝΩΣΗ
 * (ποτέ την τομή) σκανδαλών και ορισμάτων — το μοτίβο του Bazel: δύο actions με επικαλυπτόμενες εισόδους γίνονται μία.
 *
 * ⚠️ ΟΙ ΔΙΑΓΡΑΦΕΣ (`D`) ΕΙΝΑΙ ΦΟΡΤΙΟΦΟΡΕΣ: ο checker έχει κλάδο «shell module στο manifest που δεν υπάρχει πια», που
 * με μόνο ACM δεν μπορεί να πυροδοτήσει ποτέ. Η 0.10 τον ζωντάνευε με ACMD· εδώ τον κρατά η λίστα `everyChange`
 * (`--no-renames`), που δίνει και τις ΜΕΤΑΝΟΜΑΣΙΕΣ ως «D παλιό + A νέο» — κενό που η 0.10 (με ανίχνευση μετονομασιών
 * ενεργή στο git) είχε κι αυτή: ένα `git mv` shell module έλειπε και από τις δύο κλήσεις.
 */
'use strict';

/** Η κλάση μονοπατιών της πρώην Φάσης 0.10: κάθε module του `src/`, τα locales, τα artifacts και το config. */
const SHELL_SLICE_CHANGE_RE = /^(src\/.*\.(ts|tsx)|src\/i18n\/locales\/(el|en)\/.*\.json|src\/i18n\/generated\/.*|\.i18n-shell-slice\.json)$/;

/** Οι αλλαγές του ευρετηρίου (μαζί οι διαγραφές) που αφορούν το slice. */
function shellSliceChanges(everyChange) {
  return everyChange.filter(f => SHELL_SLICE_CHANGE_RE.test(f));
}

/**
 * Τα ΑΡΧΕΙΑ-ορίσματα της ΜΙΑΣ εκτέλεσης: πρώτα τα `tsFiles` (ώστε η έξοδος να μένει ίδια όπου δεν υπάρχει διαφορά), μετά
 * ό,τι έκρινε η 0.10. Τα locale/generated/config ως ορίσματα είναι no-op για τον checker (`isWalkedSource`)· μετρούν ως σκανδάλη.
 * ⚠️ ΧΩΡΙΣ `--index`, επίτηδες: η σημαία γράφεται ΚΥΡΙΟΛΕΚΤΙΚΑ στη δρομολόγηση, γιατί η CHECK 3.107 τη διαβάζει ΣΤΑΤΙΚΑ
 * από το κείμενο του εκτελεστή (`gate-commit-view/inventory.js`) — κρυμμένη εδώ, η πύλη μετρήθηκε «undeclared» (2026-12-06).
 */
function shellSliceFiles({ tsFiles, everyChange }) {
  return [...new Set([...tsFiles, ...shellSliceChanges(everyChange)])];
}

/**
 * Η ΔΡΟΜΟΛΟΓΗΣΗ της 3.34 στη Φάση 1: τρέχει αν τη σκανδαλίζει ΟΠΟΙΑΔΗΠΟΤΕ από τις δύο πρώην κλήσεις — οι σκανδάλες του
 * δρομολογητή (`baseTriggers`: locales · ACM `.ts` · artifacts/config · καθολικές είσοδοι) Ή οι αλλαγές της 0.10. Ένα
 * commit ΜΟΝΟ-διαγραφής shell module δεν έχει καμία ACM σκανδάλη: χωρίς το δεύτερο σκέλος η πύλη δεν θα έτρεχε καν.
 */
function shellSliceRoute({ baseTriggers, tsFiles, everyChange }) {
  return {
    run: baseTriggers.length > 0 || shellSliceChanges(everyChange).length > 0,
    files: shellSliceFiles({ tsFiles, everyChange }),
  };
}

module.exports = { SHELL_SLICE_CHANGE_RE, shellSliceChanges, shellSliceFiles, shellSliceRoute };
