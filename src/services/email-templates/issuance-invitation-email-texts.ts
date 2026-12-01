/**
 * @fileoverview ADR-915 §28 — **τα λόγια** των μηνυμάτων της ανάθεσης έκδοσης: έγκριση (υπεύθυνος) · ανάθεση (επαγγελματίας) ·
 *   ενημέρωση (συνιδιοκτήτης), σε κάθε γλώσσα. Οι **ονομασίες** (έγγραφο · προσόν) **δεν** ζουν εδώ: έρχονται από τα ίδια
 *   κλειδιά locale με την οθόνη (`DOCUMENT_KIND_LABEL_KEYS` · `qualificationText`).
 * @related issuance-invitation-email.ts (ο συνθέτης) · invitation-email-shared.ts (ο σκελετός)
 * @module services/email-templates/issuance-invitation-email-texts
 *
 * 🔒 **Ειλικρίνεια για την προώθηση** (§28 Η-Β6): η γραμμή του συνδέσμου **δεν** υπόσχεται ότι «για άλλον δεν θα δουλέψει» —
 *    χωρίς λογαριασμό, όποιος κρατά τον σύνδεσμο απαντά. Το λέμε, όπως το DocuSign λέει «μην τον προωθήσετε».
 * 🔒 **Διαφάνεια (GDPR άρθρο 14)**: κάθε υποσημείωση λέει **γιατί** το λαμβάνει ο άνθρωπος και πώς λέει «όχι».
 */

import { PRODUCT_NAME } from '@/constants/product-identity';
import type { HumanLanguage } from '@/i18n/languages';
import type { DeliveryReminderMoment } from '@/lib/document-validity/issuance-delivery-reminder';
import type { IssuanceLinkAnswer } from '@/lib/document-validity/issuance-request';

import type { InvitationEmailCoreWording } from './invitation-email-shared';

interface LinkWording extends InvitationEmailCoreWording {
  readonly subject: (document: string, property: string) => string;
  readonly heading: string;
  readonly expiresLabel: string;
}

/**
 * ADR-945 §8.4 Φ2β — **η φωνή του οικοδεσπότη**: όσα λόγια ονομάζουν αυτόν που ζητά (γραφείο ή ιδιώτης) στα μηνύματα
 * που μπορεί να στείλει **και** ο ιδιώτης (αίτημα προς επαγγελματία · υπενθύμιση · απόδειξη). Του γραφείου τα συνθέτει
 * ο συνθέτης από τα **υπάρχοντα** πεδία (κανένα δεύτερο αντίγραφο)· του ιδιώτη ζουν στο `ownerHost`.
 */
export interface IssuanceHostVoice {
  readonly professionalIntro: (host: string, document: string, property: string) => string;
  readonly professionalFootnote: string;
  readonly noteLabel: string;
  readonly accessCode: { readonly howTo: string; readonly boundToAddress: (onlyHtml: string) => string };
  readonly reminderAccessCodeHowTo: string;
  readonly reminderStop: (button: string) => string;
  readonly receiptNotYou: (host: string) => string;
}

export interface IssuanceEmailWording {
  /** ADR-945 §8.4 Φ2β — ο ιδιώτης ως οικοδεσπότης (απευθείας ανάθεση στον δικό του επαγγελματία). */
  readonly ownerHost: IssuanceHostVoice & { readonly unnamed: string };
  readonly approval: LinkWording & {
    readonly intro: (office: string, professional: string, document: string, property: string) => string;
    readonly professionalLabel: string;
    readonly credentialLabel: string;
    readonly registryNumber: (credential: string, number: string) => string;
    readonly coOwnersLabel: string;
  };
  readonly professional: LinkWording & {
    readonly intro: (office: string, document: string, property: string) => string;
  };
  readonly coOwner: {
    readonly subject: (document: string, property: string) => string;
    readonly heading: string;
    readonly intro: (office: string, professional: string, document: string, property: string, lead: string) => string;
    readonly footnote: string;
  };
  /**
   * §29 — ο σύνδεσμος ζητά **και** κωδικό: πώς τον παίρνει ο άνθρωπος (ποτέ ο ίδιος ο κωδικός — το email είναι το **πρώτο**
   * κανάλι), και η γραμμή προώθησης αλλάζει: με κωδικό, «όποιος τον έχει απαντά» δεν ισχύει πια.
   */
  readonly accessCode: {
    readonly label: string;
    readonly howTo: string;
    readonly boundToAddress: (onlyHtml: string) => string;
  };
  /**
   * §30 — **η απόδειξη απάντησης**, στη διεύθυνση όπου στάλθηκε ο σύνδεσμος (πρότυπο DocuSign «Completed» + ειδοποίηση
   * ασφαλείας «δεν ήσασταν εσείς;»). Λέει **τι** καταγράφηκε, **πότε** και **πώς** αποδείχθηκε η ταυτότητα· ποτέ σύνδεσμο.
   */
  readonly receipt: {
    readonly subject: (document: string, property: string) => string;
    readonly heading: string;
    readonly intro: Readonly<Record<IssuanceLinkAnswer, (document: string, property: string, professional: string) => string>>;
    readonly recordedAtLabel: string;
    readonly verifiedLabel: string;
    readonly verifiedByCode: string;
    readonly verifiedByLink: string;
    readonly commentLabel: string;
    readonly notYouLabel: string;
    readonly notYou: (office: string) => string;
    readonly footnote: string;
  };
  /**
   * §31 — **η υπενθύμιση** (DocuSign / Adobe Sign «Reminder»): το **ίδιο** μήνυμα, με θέμα που λέει ότι είναι υπενθύμιση,
   * πότε στάλθηκε το αίτημα, και πώς σταματούν οι υπενθυμίσεις (GDPR άρθρο 21 — ο άνθρωπος λέει «όχι» με μία κίνηση).
   * 🔒 Ο κωδικός πρόσβασης **ποτέ** — δεν τον έχουμε (μόνο HMAC), και το email είναι το πρώτο κανάλι.
   */
  readonly reminder: {
    readonly subject: (original: string) => string;
    readonly heading: Readonly<Record<'approval' | 'professional', string>>;
    readonly sentLabel: string;
    readonly accessCodeHowTo: string;
    readonly stopLabel: string;
    /** `button` = η ετικέτα του κουμπιού άρνησης **από το locale της σελίδας** — ό,τι διαβάζει, αυτό βλέπει. */
    readonly stop: (button: string) => string;
  };
  /**
   * §39 — **ο χώρος της ανάθεσης** (πρόσκληση σε λογαριασμό μετά το «Αναλαμβάνω»): το ίδιο το email πρόσκλησης
   * (επαναποστολή από το γραφείο) **και** η γραμμή «επόμενο βήμα» της απόδειξης. Ο σύνδεσμος είναι δεμένος στη
   * διεύθυνση **και** σε λογαριασμό με επαληθευμένο email — η προώθηση δεν δίνει τίποτα σε τρίτον.
   */
  readonly space: LinkWording & {
    readonly intro: (office: string, document: string, property: string) => string;
    readonly nextLabel: string;
    readonly next: string;
  };
  /**
   * ADR-943 §5.9 — η απόδειξη έγκρισης **με προκαταβολή**: ένα κουμπί προς την πληρωμή, με τον **ίδιο** σύνδεσμο που
   * ενέκρινε (μόνο ο κάτοχός του πληρώνει· τα χρήματα κρατούνται από τον πάροχο ως την έναρξη).
   */
  readonly advancePayment: InvitationEmailCoreWording & {
    readonly nextLabel: string;
    readonly next: string;
    readonly expiresLabel: string;
  };
  /**
   * §45 Φ3 — **η υπενθύμιση παράδοσης** στον επαγγελματία (Vanta «due-date reminder» · DocuSign «Remind»): η στιγμή
   * (πριν · σήμερα · μετά · χωρίς προθεσμία) αλλάζει θέμα, επικεφαλίδα και εισαγωγή. Με χώρο ⇒ κουμπί «Άνοιγμα χώρου»
   * (δεμένο σε λογαριασμό)· χωρίς ⇒ καμία διεύθυνση, μόνο «ενημερώστε το γραφείο». 🔒 Ποτέ τηλέφωνο/email του γραφείου
   * (Ε-9′) και ποτέ η ημέρα της υπογραφής — είναι υπόθεση του ιδιοκτήτη, όχι του επαγγελματία.
   */
  readonly deliveryReminder: InvitationEmailCoreWording & {
    readonly subject: Readonly<Record<DeliveryReminderMoment, (document: string, property: string) => string>>;
    readonly heading: Readonly<Record<DeliveryReminderMoment, string>>;
    readonly intro: Readonly<Record<DeliveryReminderMoment, (office: string, document: string, property: string) => string>>;
    readonly dueLabel: string;
    readonly nextLabel: string;
    readonly nextInSpace: string;
    readonly nextNoSpace: string;
  };
  readonly noteLabel: string;
  readonly unnamedOffice: string;
  readonly unnamedProperty: string;
  readonly unnamedPerson: string;
}

/** ⚠️ `Record<HumanLanguage, …>`, ποτέ `Partial` — νέα γλώσσα δεν μεταγλωττίζεται χωρίς τα λόγια της. */
export const ISSUANCE_EMAIL_TEXTS: Readonly<Record<HumanLanguage, IssuanceEmailWording>> = {
  el: {
    ownerHost: {
      unnamed: 'Ο ιδιοκτήτης του ακινήτου',
      professionalIntro: (owner, document, property) =>
        `${owner} σας ζητά προσφορά για την έκδοση του εγγράφου «${document}» για το ακίνητο ${property}. `
        + 'Σας επέλεξε απευθείας ο ιδιοκτήτης· η ανάθεση γίνεται μόνο αν εγκρίνει την τιμή σας.',
      professionalFootnote:
        'Λαμβάνετε αυτό το μήνυμα επειδή ο ιδιοκτήτης του ακινήτου σάς δήλωσε ως τον επαγγελματία του. '
        + 'Η απάντηση δεν δημιουργεί λογαριασμό και δεν δίνει πρόσβαση σε άλλα στοιχεία.',
      noteLabel: 'Σημείωση του ιδιοκτήτη',
      accessCode: {
        howTo: 'Θα σας ζητηθεί 6ψήφιος κωδικός, που σας λέει ο ιδιοκτήτης τηλεφωνικά. Δεν στέλνεται ποτέ με email.',
        boundToAddress: (onlyHtml) =>
          `Ο σύνδεσμος είναι προσωπικός και ισχύει ${onlyHtml} για αυτό το αίτημα, μαζί με τον κωδικό που σας είπε ο ιδιοκτήτης — μην τον προωθήσετε.`,
      },
      reminderAccessCodeHowTo: 'Χρησιμοποιήστε τον κωδικό που σας είπε ο ιδιοκτήτης. Αν τον χάσατε, ζητήστε του να ξαναστείλει το αίτημα.',
      reminderStop: (button) => `Πατήστε «${button}» στον σύνδεσμο ή ενημερώστε τον ιδιοκτήτη — οι υπενθυμίσεις σταματούν αμέσως.`,
      receiptNotYou: (owner) => `Επικοινωνήστε αμέσως με όποιον σας έστειλε το αίτημα (${owner}).`,
    },
    approval: {
      subject: (document, property) => `Η απόφασή σας: ${document} — ${property}`,
      heading: 'Χρειάζεται η απόφασή σας',
      intro: (office, professional, document, property) =>
        `${office} σας στέλνει προσφορά επαγγελματία (${professional}) για το έγγραφο «${document}» του ακινήτου ${property}. `
        + 'Η απόφαση — πρόσωπο και τιμή — είναι δική σας.',
      professionalLabel: 'Επαγγελματίας',
      credentialLabel: 'Προσόν (όπως το δήλωσε το γραφείο)',
      registryNumber: (credential, number) => `${credential} · αρ. μητρώου ${number}`,
      coOwnersLabel: 'Ενημερώνονται επίσης',
      expiresLabel: 'Ο σύνδεσμος λήγει στις',
      cta: 'Δείτε και αποφασίστε',
      onlyWord: 'μόνο',
      boundToAddress: (onlyHtml) =>
        `Ο σύνδεσμος είναι προσωπικός και ισχύει ${onlyHtml} για αυτή την απόφαση — μην τον προωθήσετε: όποιος τον έχει μπορεί να απαντήσει.`,
      footnote:
        'Λαμβάνετε αυτό το μήνυμα επειδή το γραφείο σάς έχει καταχωρίσει ως υπεύθυνο ιδιοκτήτη για τα έγγραφα του ακινήτου. '
        + 'Τίποτα δεν ανατίθεται χωρίς τη δική σας απόφαση· αν δεν σας αφορά, αγνοήστε το ή ενημερώστε το γραφείο.',
    },
    professional: {
      subject: (document, property) => `Αίτημα προσφοράς: ${document} — ${property}`,
      heading: 'Σας ζητούν προσφορά για την έκδοση ενός εγγράφου',
      intro: (office, document, property) =>
        `${office} σας ζητά προσφορά για την έκδοση του εγγράφου «${document}» για το ακίνητο ${property}. `
        + 'Η ανάθεση γίνεται μόνο αν ο ιδιοκτήτης εγκρίνει την τιμή σας.',
      expiresLabel: 'Ο σύνδεσμος λήγει στις',
      cta: 'Δείτε το ακίνητο και δώστε προσφορά',
      onlyWord: 'μόνο',
      boundToAddress: (onlyHtml) =>
        `Ο σύνδεσμος είναι προσωπικός και ισχύει ${onlyHtml} για αυτή την ανάθεση — μην τον προωθήσετε: όποιος τον έχει μπορεί να απαντήσει.`,
      footnote:
        'Λαμβάνετε αυτό το μήνυμα επειδή είστε στις επαφές του γραφείου ως επαγγελματίας. '
        + 'Η απάντηση δεν δημιουργεί λογαριασμό και δεν δίνει πρόσβαση σε άλλα στοιχεία.',
    },
    coOwner: {
      subject: (document, property) => `Για την ενημέρωσή σας: ${document} — ${property}`,
      heading: 'Για την ενημέρωσή σας',
      intro: (office, professional, document, property, lead) =>
        `${office} πρότεινε επαγγελματία (${professional}) για το έγγραφο «${document}» του ακινήτου ${property}. `
        + `Την απόφαση την έχει ${lead}, ως υπεύθυνος ιδιοκτήτης για τα έγγραφα του ακινήτου.`,
      footnote:
        'Λαμβάνετε αυτό το μήνυμα επειδή το γραφείο σάς έχει καταχωρίσει ως συνιδιοκτήτη. Δεν χρειάζεται καμία ενέργεια· '
        + 'για αντίρρηση, επικοινωνήστε με το γραφείο ή με τον υπεύθυνο ιδιοκτήτη.',
    },
    accessCode: {
      label: 'Κωδικός πρόσβασης',
      howTo: 'Θα σας ζητηθεί 6ψήφιος κωδικός, που σας λέει το γραφείο τηλεφωνικά. Δεν στέλνεται ποτέ με email.',
      boundToAddress: (onlyHtml) =>
        `Ο σύνδεσμος είναι προσωπικός και ισχύει ${onlyHtml} για αυτό το αίτημα, μαζί με τον κωδικό που σας είπε το γραφείο — μην τον προωθήσετε.`,
    },
    receipt: {
      subject: (document, property) => `Καταγράψαμε την απάντησή σας: ${document} — ${property}`,
      heading: 'Καταγράψαμε την απάντησή σας',
      intro: {
        approve: (document, property, professional) =>
          `Εγκρίνατε την προσφορά και την ανάθεση του εγγράφου «${document}» για το ακίνητο ${property}. Επαγγελματίας: ${professional}.`,
        reject: (document, property, professional) =>
          `Δεν εγκρίνατε την ανάθεση του εγγράφου «${document}» για το ακίνητο ${property}. Επαγγελματίας: ${professional}.`,
        accept: (document, property) => `Αναλάβατε την έκδοση του εγγράφου «${document}» για το ακίνητο ${property}.`,
        decline: (document, property) => `Αρνηθήκατε την έκδοση του εγγράφου «${document}» για το ακίνητο ${property}.`,
        quote: (document, property) => `Στείλατε προσφορά για την έκδοση του εγγράφου «${document}» για το ακίνητο ${property}.`,
      },
      recordedAtLabel: 'Καταγράφηκε στις',
      verifiedLabel: 'Ταυτοποίηση',
      verifiedByCode: 'Με τον σύνδεσμο και τον κωδικό πρόσβασης',
      verifiedByLink: 'Με τον σύνδεσμο που στάλθηκε σε αυτή τη διεύθυνση',
      commentLabel: 'Το σχόλιό σας',
      notYouLabel: 'Δεν ήσασταν εσείς;',
      notYou: (office) => `Επικοινωνήστε αμέσως με το γραφείο που σας έστειλε το αίτημα (${office}).`,
      footnote:
        'Λαμβάνετε αυτή την επιβεβαίωση επειδή δόθηκε απάντηση με τον σύνδεσμο που στάλθηκε σε αυτή τη διεύθυνση. '
        + 'Είναι ενημερωτικό μήνυμα· δεν χρειάζεται καμία ενέργεια.',
    },
    reminder: {
      subject: (original) => `Υπενθύμιση: ${original}`,
      heading: { approval: 'Περιμένουμε ακόμη την απόφασή σας', professional: 'Περιμένουμε ακόμη την απάντησή σας' },
      sentLabel: 'Το αίτημα στάλθηκε στις',
      accessCodeHowTo: 'Χρησιμοποιήστε τον κωδικό που σας είπε το γραφείο. Αν τον χάσατε, ζητήστε από το γραφείο να ξαναστείλει το αίτημα.',
      stopLabel: 'Δεν θέλετε άλλες υπενθυμίσεις;',
      stop: (button) => `Πατήστε «${button}» στον σύνδεσμο ή ενημερώστε το γραφείο — οι υπενθυμίσεις σταματούν αμέσως.`,
    },
    advancePayment: {
      nextLabel: 'Επόμενο βήμα: η προκαταβολή',
      next: 'Η προσφορά που εγκρίνατε ζητά προκαταβολή. Πληρώνεται με τον ίδιο σύνδεσμο· τα χρήματα κρατούνται από τον '
        + 'πάροχο πληρωμών και αποδίδονται στον επαγγελματία μόνο μετά την έναρξη (αυτοψία) και 48 ώρες χωρίς αντίρρηση.',
      expiresLabel: 'Ο σύνδεσμος πληρωμής λήγει στις',
      cta: 'Πληρωμή προκαταβολής',
      onlyWord: 'μόνο',
      boundToAddress: (onlyHtml) => `Ο σύνδεσμος είναι ${onlyHtml} δικός σας — μην τον προωθήσετε.`,
      footnote: 'Ποτέ δεν σας ζητάμε στοιχεία κάρτας με email· η πληρωμή γίνεται στη σελίδα του αδειοδοτημένου παρόχου.',
    },
    space: {
      subject: (document, property) => `Ο χώρος της ανάθεσης: ${document} — ${property}`,
      heading: 'Ο χώρος της ανάθεσης σας περιμένει',
      intro: (office, document, property) =>
        `${office} σας άνοιξε χώρο συνεργασίας για την έκδοση του εγγράφου «${document}» του ακινήτου ${property}.`,
      expiresLabel: 'Ο σύνδεσμος εισόδου λήγει στις',
      nextLabel: 'Επόμενο βήμα',
      next:
        `Η συνεργασία γίνεται μέσα στο ${PRODUCT_NAME}: ανοίξτε τον χώρο της ανάθεσης με λογαριασμό σε αυτή τη διεύθυνση. `
        + 'Η εγγραφή παίρνει περίπου 2 λεπτά· θα σας ζητηθεί ο αριθμός μητρώου σας.',
      cta: 'Ανοίξτε τον χώρο της ανάθεσης',
      onlyWord: 'μόνο',
      boundToAddress: (onlyHtml) =>
        `Ο σύνδεσμος ανοίγει ${onlyHtml} με λογαριασμό σε αυτή τη διεύθυνση email — προωθημένος δεν λειτουργεί για άλλον.`,
      footnote:
        'Ο χώρος δίνει πρόσβαση μόνο σε αυτή την ανάθεση, όχι στο γραφείο. Τα στοιχεία επικοινωνίας σας δεν φαίνονται '
        + 'σε κανέναν χωρίς τη δική σας επιλογή.',
    },
    deliveryReminder: {
      subject: {
        upcoming: (document, property) => `Υπενθύμιση: η παράδοση λήγει σύντομα — ${document} — ${property}`,
        'due-today': (document, property) => `Υπενθύμιση: η παράδοση λήγει σήμερα — ${document} — ${property}`,
        overdue: (document, property) => `Η παράδοση καθυστερεί — ${document} — ${property}`,
        'no-due-date': (document, property) => `Υπενθύμιση για την παράδοση — ${document} — ${property}`,
      },
      heading: {
        upcoming: 'Η προθεσμία παράδοσης πλησιάζει',
        'due-today': 'Η προθεσμία παράδοσης λήγει σήμερα',
        overdue: 'Η προθεσμία παράδοσης πέρασε',
        'no-due-date': 'Πώς πάει η έκδοση;',
      },
      intro: {
        upcoming: (office, document, property) =>
          `${office} σας υπενθυμίζει ότι πλησιάζει η προθεσμία παράδοσης του εγγράφου «${document}» για το ακίνητο ${property}.`,
        'due-today': (office, document, property) =>
          `${office} σας υπενθυμίζει ότι σήμερα λήγει η προθεσμία παράδοσης του εγγράφου «${document}» για το ακίνητο ${property}.`,
        overdue: (office, document, property) =>
          `${office} σας ενημερώνει ότι η προθεσμία παράδοσης του εγγράφου «${document}» για το ακίνητο ${property} πέρασε.`,
        'no-due-date': (office, document, property) =>
          `${office} ρωτά για την πρόοδο της έκδοσης του εγγράφου «${document}» για το ακίνητο ${property}.`,
      },
      dueLabel: 'Προθεσμία παράδοσης',
      nextLabel: 'Τι χρειάζεται',
      nextInSpace: 'Ανεβάστε το έγγραφο ή ενημερώστε το γραφείο για νέα ημερομηνία, μέσα από τον χώρο της ανάθεσης.',
      nextNoSpace: 'Παραδώστε το έγγραφο στο γραφείο ή ενημερώστε το για νέα ημερομηνία.',
      cta: 'Άνοιγμα χώρου',
      onlyWord: 'μόνο',
      boundToAddress: (onlyHtml) =>
        `Ο σύνδεσμος ανοίγει ${onlyHtml} με τον λογαριασμό σας — προωθημένος δεν λειτουργεί για άλλον.`,
      footnote:
        'Λαμβάνετε αυτό το μήνυμα επειδή αναλάβατε την έκδοση. Οι υπενθυμίσεις σταματούν μόλις το γραφείο καταχωρίσει '
        + 'το έγγραφο ή αλλάξει την ανάθεση.',
    },
    noteLabel: 'Σημείωση του γραφείου',
    unnamedOffice: 'Το γραφείο',
    unnamedProperty: 'σας',
    unnamedPerson: 'επαγγελματία',
  },
  en: {
    ownerHost: {
      unnamed: 'The property owner',
      professionalIntro: (owner, document, property) =>
        `${owner} asks you for a quote to issue the document “${document}” for the property ${property}. `
        + 'The owner chose you directly; the assignment is made only if they approve your price.',
      professionalFootnote:
        'You are receiving this because the property owner named you as their professional. '
        + 'Answering does not create an account and gives no access to any other data.',
      noteLabel: 'Note from the owner',
      accessCode: {
        howTo: 'You will be asked for a 6-digit code, which the owner tells you by phone. It is never sent by email.',
        boundToAddress: (onlyHtml) =>
          `This link is personal and works ${onlyHtml} for this request, together with the code the owner gave you — do not forward it.`,
      },
      reminderAccessCodeHowTo: 'Use the code the owner gave you. If you lost it, ask them to send the request again.',
      reminderStop: (button) => `Choose “${button}” on the link or tell the owner — the reminders stop right away.`,
      receiptNotYou: (owner) => `Contact the person who sent you the request (${owner}) right away.`,
    },
    approval: {
      subject: (document, property) => `Your decision: ${document} — ${property}`,
      heading: 'Your decision is needed',
      intro: (office, professional, document, property) =>
        `${office} sends you the quote of ${professional} for the document “${document}” of the property ${property}. `
        + 'The decision — person and price — is yours.',
      professionalLabel: 'Professional',
      credentialLabel: 'Qualification (as declared by the office)',
      registryNumber: (credential, number) => `${credential} · registry no. ${number}`,
      coOwnersLabel: 'Also informed',
      expiresLabel: 'The link expires on',
      cta: 'Review and decide',
      onlyWord: 'only',
      boundToAddress: (onlyHtml) =>
        `This link is personal and works ${onlyHtml} for this decision — do not forward it: whoever has it can answer.`,
      footnote:
        'You are receiving this because the office has recorded you as the owner responsible for this property’s documents. '
        + 'Nothing is assigned without your decision; if this is not for you, ignore it or tell the office.',
    },
    professional: {
      subject: (document, property) => `Request for quote: ${document} — ${property}`,
      heading: 'You are asked for a quote to issue a document',
      intro: (office, document, property) =>
        `${office} asks you for a quote to issue the document “${document}” for the property ${property}. `
        + 'The assignment is made only if the owner approves your price.',
      expiresLabel: 'The link expires on',
      cta: 'See the property and give a quote',
      onlyWord: 'only',
      boundToAddress: (onlyHtml) =>
        `This link is personal and works ${onlyHtml} for this assignment — do not forward it: whoever has it can answer.`,
      footnote:
        'You are receiving this because you are in the office’s contacts as a professional. '
        + 'Answering does not create an account and gives no access to any other data.',
    },
    coOwner: {
      subject: (document, property) => `For your information: ${document} — ${property}`,
      heading: 'For your information',
      intro: (office, professional, document, property, lead) =>
        `${office} proposed ${professional} for the document “${document}” of the property ${property}. `
        + `The decision rests with ${lead}, as the owner responsible for the property’s documents.`,
      footnote:
        'You are receiving this because the office has recorded you as a co-owner. No action is needed; '
        + 'to object, contact the office or the responsible owner.',
    },
    accessCode: {
      label: 'Access code',
      howTo: 'You will be asked for a 6-digit code, which the office tells you by phone. It is never sent by email.',
      boundToAddress: (onlyHtml) =>
        `This link is personal and works ${onlyHtml} for this request, together with the code the office gave you — do not forward it.`,
    },
    receipt: {
      subject: (document, property) => `We recorded your answer: ${document} — ${property}`,
      heading: 'We recorded your answer',
      intro: {
        approve: (document, property, professional) =>
          `You approved the quote and the assignment of the document “${document}” for the property ${property}. Professional: ${professional}.`,
        reject: (document, property, professional) =>
          `You did not approve the assignment of the document “${document}” for the property ${property}. Professional: ${professional}.`,
        accept: (document, property) => `You accepted to issue the document “${document}” for the property ${property}.`,
        decline: (document, property) => `You declined to issue the document “${document}” for the property ${property}.`,
        quote: (document, property) => `You sent a quote to issue the document “${document}” for the property ${property}.`,
      },
      recordedAtLabel: 'Recorded on',
      verifiedLabel: 'Identity check',
      verifiedByCode: 'With the link and the access code',
      verifiedByLink: 'With the link sent to this address',
      commentLabel: 'Your comment',
      notYouLabel: 'Was this not you?',
      notYou: (office) => `Contact the office that sent you the request (${office}) right away.`,
      footnote:
        'You are receiving this confirmation because an answer was given with the link sent to this address. '
        + 'It is for your information; no action is needed.',
    },
    reminder: {
      subject: (original) => `Reminder: ${original}`,
      heading: { approval: 'We are still waiting for your decision', professional: 'We are still waiting for your answer' },
      sentLabel: 'The request was sent on',
      accessCodeHowTo: 'Use the code the office gave you. If you lost it, ask the office to send the request again.',
      stopLabel: 'No more reminders?',
      stop: (button) => `Choose “${button}” on the link or tell the office — the reminders stop right away.`,
    },
    advancePayment: {
      nextLabel: 'Next step: the advance',
      next: 'The quote you approved asks for an advance. It is paid with the same link; the money is held by the payment '
        + 'provider and released to the professional only after the start (site visit) and 48 hours without objection.',
      expiresLabel: 'The payment link expires on',
      cta: 'Pay the advance',
      onlyWord: 'only',
      boundToAddress: (onlyHtml) => `This link is for you ${onlyHtml} — do not forward it.`,
      footnote: 'We never ask for card details by email; payment happens on the licensed payment provider’s page.',
    },
    space: {
      subject: (document, property) => `The assignment space: ${document} — ${property}`,
      heading: 'Your assignment space is ready',
      intro: (office, document, property) =>
        `${office} opened a collaboration space for issuing the document “${document}” for the property ${property}.`,
      expiresLabel: 'The entry link expires on',
      nextLabel: 'Next step',
      next:
        `The collaboration happens inside ${PRODUCT_NAME}: open the assignment space with an account on this address. `
        + 'Signing up takes about 2 minutes; you will be asked for your registry number.',
      cta: 'Open the assignment space',
      onlyWord: 'only',
      boundToAddress: (onlyHtml) =>
        `The link opens ${onlyHtml} with an account on this email address — forwarded, it will not work for anyone else.`,
      footnote:
        'The space gives access to this assignment only, not to the office. Your contact details are not shown '
        + 'to anyone without your own choice.',
    },
    deliveryReminder: {
      subject: {
        upcoming: (document, property) => `Reminder: delivery is due soon — ${document} — ${property}`,
        'due-today': (document, property) => `Reminder: delivery is due today — ${document} — ${property}`,
        overdue: (document, property) => `Delivery is overdue — ${document} — ${property}`,
        'no-due-date': (document, property) => `Delivery reminder — ${document} — ${property}`,
      },
      heading: {
        upcoming: 'The delivery deadline is approaching',
        'due-today': 'The delivery deadline is today',
        overdue: 'The delivery deadline has passed',
        'no-due-date': 'How is the issuance going?',
      },
      intro: {
        upcoming: (office, document, property) =>
          `${office} reminds you that the delivery deadline for the document “${document}” of the property ${property} is approaching.`,
        'due-today': (office, document, property) =>
          `${office} reminds you that the delivery deadline for the document “${document}” of the property ${property} is today.`,
        overdue: (office, document, property) =>
          `${office} lets you know that the delivery deadline for the document “${document}” of the property ${property} has passed.`,
        'no-due-date': (office, document, property) =>
          `${office} asks about the progress of the document “${document}” for the property ${property}.`,
      },
      dueLabel: 'Delivery deadline',
      nextLabel: 'What is needed',
      nextInSpace: 'Upload the document, or tell the office about a new date, from the assignment space.',
      nextNoSpace: 'Deliver the document to the office, or let them know about a new date.',
      cta: 'Open the space',
      onlyWord: 'only',
      boundToAddress: (onlyHtml) =>
        `The link opens ${onlyHtml} with your account — forwarded, it will not work for anyone else.`,
      footnote:
        'You receive this message because you took on the issuance. Reminders stop as soon as the office records '
        + 'the document or changes the assignment.',
    },
    noteLabel: 'Note from the office',
    unnamedOffice: 'The office',
    unnamedProperty: 'of yours',
    unnamedPerson: 'a professional',
  },
};
