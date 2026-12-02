/**
 * @fileoverview ADR-945 §8.4 Φ3α — **η φωνή της σελίδας του συνδέσμου ανά οικοδεσπότη**: το γραφείο (§27/§28) ή ο ίδιος ο
 *   ιδιοκτήτης στη δική του απευθείας ανάθεση (Δ4β). Ό,τι λέει «το γραφείο» λέγεται «ο ιδιοκτήτης» όταν ζητά ο ιδιοκτήτης.
 * @related types/issuance-invitation.ts (`IssuanceHost`) · services/email-templates/issuance-invitation-email-texts.ts
 *   (`IssuanceHostVoice`, η ίδια διάκριση στο email) · DocumentRequestCard.tsx · DocumentRequestCodeStep.tsx
 * @module app/(auth)/document-request/document-request-host-texts
 *
 * 🔑 Σελίδα και email δεν διαφωνούν ποτέ για το **ποιος ζητά**: ο οικοδεσπότης έρχεται από το ίδιο πλαίσιο συνδέσμου.
 * 🔑 Οι σελίδες **αποτυχίας** (`DocumentRequestFailureState`) ΔΕΝ περνούν από εδώ: η άρνηση γεννιέται στον κοινό πυρήνα
 *    προσκλήσεων πριν διαβαστεί ο οικοδεσπότης ⇒ μιλούν για «όποιον σας έστειλε τον σύνδεσμο» (DocuSign: «contact the
 *    sender») — αληθινό για κάθε οικοδεσπότη, χωρίς καμία αποκάλυψη.
 * ⚠️ Τριαδικός **μέσα** στο `t(…)` με κυριολεκτικά κλειδιά: ο στατικός επιλυτής του route slice (CHECK 3.34) λύνει μόνο
 *    αυτή τη μορφή.
 */

import type { useTranslation } from '@/i18n/hooks/useTranslation';
import type { IssuanceHost } from '@/types/issuance-invitation';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Τα λόγια της σελίδας που ονομάζουν τον οικοδεσπότη — ένα σημείο, ίδια κρίση για κάθε φράση. */
export interface DocumentRequestHostTexts {
  /** Ο όρος της γραμμής «Γραφείο / Ιδιοκτήτης: <όνομα>». */
  readonly term: string;
  readonly notYou: string;
  readonly noteLabel: string;
  readonly recordedOnly: string;
  /** Ο όρος της γραμμής της σημείωσης του οικοδεσπότη. */
  readonly note: string;
  /** «Ενημερώθηκε» μετά την απάντηση. */
  readonly told: string;
  /** Η εισαγωγή του αιτήματος προσφοράς (§42). */
  readonly quoteIntro: string;
  /**
   * Η υποσημείωση του φακέλου προσφοράς: τι δεν βλέπει ακόμη ο επαγγελματίας και πώς μαθαίνει τη συνέχεια. Ο ιδιοκτήτης
   * δεν κρύβει το όνομά του, δεν έχει γραφείο και δεν δίνει χώρο στον invitee (Φ4) — άρα άλλη αλήθεια, όχι άλλη διατύπωση.
   */
  readonly briefPrivacy: string;
  /** §29 — «Δεν έχετε κωδικό; Τηλεφωνήστε στο γραφείο / στον ιδιοκτήτη»: ο οικοδεσπότης είναι γνωστός στην πύλη. */
  readonly noCode: string;
}

export function documentRequestHostTexts(t: Translate, host: IssuanceHost): DocumentRequestHostTexts {
  const owner = host.kind === 'owner';
  return {
    term: t(owner ? 'document-request:ownerHost.term' : 'document-request:facts.office'),
    notYou: t(owner ? 'document-request:ownerHost.notYou' : 'document-request:page.notYou'),
    noteLabel: t(owner ? 'document-request:ownerHost.noteLabel' : 'document-request:page.noteLabel'),
    recordedOnly: t(owner ? 'document-request:ownerHost.recordedOnly' : 'document-request:page.recordedOnly'),
    note: t(owner ? 'document-request:ownerHost.note' : 'document-request:facts.note'),
    told: t(owner ? 'document-request:ownerHost.told' : 'document-request:done.officeTold'),
    quoteIntro: t(owner ? 'document-request:ownerHost.quoteIntro' : 'document-request:professional.quoteIntro'),
    briefPrivacy: t(owner ? 'document-request:ownerHost.briefPrivacy' : 'document-request:brief.privacy'),
    noCode: t(owner ? 'document-request:ownerHost.noCode' : 'document-request:code.noCode'),
  };
}

/** §29 — η εισαγωγή της πύλης κωδικού: ποιος είπε τον κωδικό τηλεφωνικά, με το όνομά του αν το ξέρουμε. */
export function documentRequestCodeIntro(t: Translate, host: IssuanceHost): string {
  if (host.kind === 'owner') {
    return host.name === null ? t('document-request:ownerHost.codeIntroUnnamed') : t('document-request:ownerHost.codeIntro', { owner: host.name });
  }
  return host.name === null ? t('document-request:code.introUnnamed') : t('document-request:code.intro', { office: host.name });
}
