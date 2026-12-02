/**
 * @fileoverview ADR-945 §8.4 Φ3α — **τα λόγια του email έκβασης** προς τον επαγγελματία της απευθείας ανάθεσης: «αποδέχτηκε /
 *   δεν αποδέχτηκε την προσφορά σας» ή «ακύρωσε την ανάθεση», στις γλώσσες του παραλήπτη.
 * @related issuance-invitation-email.ts (ο συνθέτης, είδος `decision`) · server/issuance-invitations/issuance-decision-notice.ts
 * @module services/email-templates/issuance-decision-email-texts
 *
 * 🔑 **Το ΜΟΝΟ κανάλι**: ο σύνδεσμος του επαγγελματία καταναλώθηκε με την προσφορά (`already-used`) ή ανακλήθηκε με την
 *    ακύρωση, και η σελίδα του **δεν** δείχνει έκβαση — χωρίς αυτό το μήνυμα ο επαγγελματίας εκτός Nestor δεν μαθαίνει ποτέ
 *    τι έγινε (Thumbtack · Upwork: «ο πελάτης αποδέχτηκε την προσφορά σας» · «ο πελάτης ακύρωσε»).
 * 🔒 Συναλλακτικό, **χωρίς κουμπί**. Στοιχεία επικοινωνίας του οικοδεσπότη **μόνο** όταν τα δίνει ο καλών (μετά την αποδοχή,
 *    πρακτική Thumbtack/Airbnb: η επαφή αποκαλύπτεται με την πρόσληψη) — εδώ ζουν μόνο τα δύο «τι γίνεται τώρα».
 *
 * **Layering**: leaf — καθαρά δεδομένα.
 */

import type { HumanLanguage } from '@/i18n/languages';

/** Η απόφαση για την προσφορά — οι δύο τιμές του `IssuanceDecision.outcome`. */
export type IssuanceDecisionOutcome = 'approved' | 'rejected';

/** Η έκβαση που ανακοινώνεται: η απόφαση για την προσφορά, ή η ακύρωση της ανάθεσης από τον οικοδεσπότη. */
export type IssuanceClosureOutcome = IssuanceDecisionOutcome | 'cancelled';

type ByOutcome<T> = Readonly<Record<IssuanceClosureOutcome, T>>;

/** «Τι γίνεται τώρα» — με τη διεύθυνση του οικοδεσπότη στο μήνυμα, ή χωρίς. */
interface NextStep {
  readonly withContact: string;
  readonly withoutContact: string;
}

export interface IssuanceDecisionEmailWording {
  readonly subject: ByOutcome<(host: string, document: string, property: string) => string>;
  readonly heading: ByOutcome<string>;
  readonly intro: ByOutcome<(host: string, document: string, property: string) => string>;
  readonly totalLabel: string;
  /** Η αναθεώρηση που κρίθηκε — μόνο όταν δεν είναι η αρχική (`revision > 1`). */
  readonly revisionLabel: string;
  readonly revision: (revision: string) => string;
  /** Η γραμμή της διεύθυνσης του οικοδεσπότη — μόνο όταν ο καλών τη δίνει. */
  readonly contactLabel: string;
  readonly nextLabel: string;
  readonly next: ByOutcome<NextStep>;
  readonly footnote: ByOutcome<string>;
}

const EL_ANSWERED_FOOTNOTE =
  'Λαμβάνετε αυτό το μήνυμα επειδή δώσατε προσφορά με τον σύνδεσμο που στάλθηκε σε αυτή τη διεύθυνση. '
  + 'Είναι ενημερωτικό μήνυμα· δεν δημιουργεί λογαριασμό και δεν χρειάζεται απάντηση.';
const EN_ANSWERED_FOOTNOTE =
  'You are receiving this because you gave a quote with the link sent to this address. '
  + 'It is for your information only; it creates no account and needs no reply.';

export const ISSUANCE_DECISION_EMAIL_TEXTS: Readonly<Record<HumanLanguage, IssuanceDecisionEmailWording>> = {
  el: {
    subject: {
      approved: (host, document, property) => `${host} αποδέχτηκε την προσφορά σας: ${document} — ${property}`,
      rejected: (host, document, property) => `${host} δεν αποδέχτηκε την προσφορά σας: ${document} — ${property}`,
      cancelled: (host, document, property) => `${host} ακύρωσε την ανάθεση: ${document} — ${property}`,
    },
    heading: { approved: 'Η προσφορά σας έγινε δεκτή', rejected: 'Η προσφορά σας δεν έγινε δεκτή', cancelled: 'Η ανάθεση ακυρώθηκε' },
    intro: {
      approved: (host, document, property) =>
        `${host} αποδέχτηκε την προσφορά σας για την έκδοση του εγγράφου «${document}» για το ακίνητο ${property}.`,
      rejected: (host, document, property) =>
        `${host} δεν αποδέχτηκε την προσφορά σας για την έκδοση του εγγράφου «${document}» για το ακίνητο ${property}.`,
      cancelled: (host, document, property) =>
        `${host} ακύρωσε την ανάθεση για την έκδοση του εγγράφου «${document}» για το ακίνητο ${property}.`,
    },
    totalLabel: 'Σύνολο προσφοράς',
    revisionLabel: 'Αφορά',
    revision: (revision) => `την αναθεώρηση ${revision} της προσφοράς σας`,
    contactLabel: 'Email του ιδιοκτήτη',
    nextLabel: 'Τι γίνεται τώρα',
    next: {
      approved: {
        withContact: 'Η ανάθεση ισχύει με αυτή την τιμή. Επικοινωνήστε με τον ιδιοκτήτη στο email του για την αυτοψία και την παράδοση του εγγράφου.',
        withoutContact: 'Η ανάθεση ισχύει με αυτή την τιμή. Ο ιδιοκτήτης θα επικοινωνήσει μαζί σας για την αυτοψία και την παράδοση του εγγράφου.',
      },
      rejected: {
        withContact: 'Η ανάθεση δεν προχωρά. Δεν χρειάζεται να κάνετε τίποτα.',
        withoutContact: 'Η ανάθεση δεν προχωρά. Δεν χρειάζεται να κάνετε τίποτα.',
      },
      cancelled: {
        withContact: 'Ο σύνδεσμός σας δεν ισχύει πια. Αν είχατε ήδη ξεκινήσει εργασία, συνεννοηθείτε με τον ιδιοκτήτη στο email του.',
        withoutContact: 'Ο σύνδεσμός σας δεν ισχύει πια. Δεν χρειάζεται να κάνετε τίποτα.',
      },
    },
    footnote: {
      approved: EL_ANSWERED_FOOTNOTE,
      rejected: EL_ANSWERED_FOOTNOTE,
      cancelled:
        'Λαμβάνετε αυτό το μήνυμα επειδή σας στάλθηκε σύνδεσμος για αυτή την ανάθεση σε αυτή τη διεύθυνση. '
        + 'Είναι ενημερωτικό μήνυμα· δεν δημιουργεί λογαριασμό και δεν χρειάζεται απάντηση.',
    },
  },
  en: {
    subject: {
      approved: (host, document, property) => `${host} accepted your quote: ${document} — ${property}`,
      rejected: (host, document, property) => `${host} did not accept your quote: ${document} — ${property}`,
      cancelled: (host, document, property) => `${host} cancelled the assignment: ${document} — ${property}`,
    },
    heading: { approved: 'Your quote was accepted', rejected: 'Your quote was not accepted', cancelled: 'The assignment was cancelled' },
    intro: {
      approved: (host, document, property) =>
        `${host} accepted your quote to issue the document “${document}” for the property ${property}.`,
      rejected: (host, document, property) =>
        `${host} did not accept your quote to issue the document “${document}” for the property ${property}.`,
      cancelled: (host, document, property) =>
        `${host} cancelled the assignment to issue the document “${document}” for the property ${property}.`,
    },
    totalLabel: 'Quote total',
    revisionLabel: 'Concerns',
    revision: (revision) => `revision ${revision} of your quote`,
    contactLabel: "Owner's email",
    nextLabel: 'What happens now',
    next: {
      approved: {
        withContact: 'The assignment stands at this price. Contact the owner by email to arrange the site visit and the delivery of the document.',
        withoutContact: 'The assignment stands at this price. The owner will contact you to arrange the site visit and the delivery of the document.',
      },
      rejected: {
        withContact: 'The assignment does not go ahead. You need to do nothing.',
        withoutContact: 'The assignment does not go ahead. You need to do nothing.',
      },
      cancelled: {
        withContact: 'Your link no longer works. If you had already started work, settle it with the owner by email.',
        withoutContact: 'Your link no longer works. You need to do nothing.',
      },
    },
    footnote: {
      approved: EN_ANSWERED_FOOTNOTE,
      rejected: EN_ANSWERED_FOOTNOTE,
      cancelled:
        'You are receiving this because a link for this assignment was sent to this address. '
        + 'It is for your information only; it creates no account and needs no reply.',
    },
  },
};
