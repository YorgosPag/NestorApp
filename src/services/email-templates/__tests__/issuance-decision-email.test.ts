/**
 * @jest-environment node
 *
 * @fileoverview ADR-945 §8.4 Φ3α — **το email απόφασης** («αποδέχτηκε / δεν αποδέχτηκε την προσφορά σας») — άγκυρες.
 * @related services/email-templates/issuance-invitation-email.ts (`decision`) · issuance-decision-email-texts.ts
 *
 * Κάθε άρνηση με τον **παρονομαστή** της: η ίδια είσοδος, αλλάζοντας **μόνο** το κρίσιμο πεδίο. Συνθετικά δεδομένα.
 */

jest.mock('server-only', () => ({}));

import { buildIssuanceEmail, type IssuanceEmailInput } from '../issuance-invitation-email';
import { ISSUANCE_DECISION_EMAIL_TEXTS } from '../issuance-decision-email-texts';
import { ISSUANCE_EMAIL_TEXTS } from '../issuance-invitation-email-texts';

type DecisionInput = Extract<IssuanceEmailInput, { kind: 'decision' }>;

const FACTS: DecisionInput['facts'] = {
  host: { kind: 'owner', name: 'Ιδιώτης Συνθετικός' }, propertyLabel: 'Το σπίτι μου', documentKind: 'electrical-installation',
  professionalName: null, credential: { qualification: 'electrical-installer', registryNumber: null }, note: null,
};

function build(overrides: Partial<DecisionInput> = {}) {
  return buildIssuanceEmail({
    kind: 'decision',
    language: 'el',
    facts: FACTS,
    outcome: 'approved',
    quote: { totalMinor: 12_400, revision: 1 },
    hostEmail: null,
    ...overrides,
  });
}

describe('ADR-945 §8.4 Φ3α — email απόφασης: τι λέει', () => {
  it('αποδοχή ⇒ θέμα με το όνομα του ιδιώτη, σύνολο, «τι γίνεται τώρα»', () => {
    const email = build();
    expect(email.subject).toContain('Ιδιώτης Συνθετικός αποδέχτηκε την προσφορά σας');
    expect(email.text).toMatch(/124\s€/);
    expect(email.text).toContain(ISSUANCE_DECISION_EMAIL_TEXTS.el.next.approved.withoutContact);
  });

  it('απόρριψη ⇒ «δεν αποδέχτηκε» και «η ανάθεση δεν προχωρά» — η ΙΔΙΑ είσοδος, μόνο το `outcome`', () => {
    const email = build({ outcome: 'rejected' });
    expect(email.subject).toContain('Ιδιώτης Συνθετικός δεν αποδέχτηκε την προσφορά σας');
    expect(email.text).toContain(ISSUANCE_DECISION_EMAIL_TEXTS.el.next.rejected.withoutContact);
    expect(email.text).not.toContain(ISSUANCE_DECISION_EMAIL_TEXTS.el.next.approved.withoutContact);
  });

  it('χωρίς όνομα ⇒ «Ο ιδιοκτήτης του ακινήτου», ποτέ κενό ή «γραφείο»', () => {
    const email = build({ facts: { ...FACTS, host: { kind: 'owner', name: null } } });
    expect(email.subject.startsWith(ISSUANCE_EMAIL_TEXTS.el.ownerHost.unnamed)).toBe(true);
  });

  it('αναθεώρηση μόνο όταν ΔΕΝ είναι η αρχική', () => {
    expect(build().text).not.toContain(ISSUANCE_DECISION_EMAIL_TEXTS.el.revisionLabel);
    expect(build({ quote: { totalMinor: 12_400, revision: 2 } }).text).toContain(ISSUANCE_DECISION_EMAIL_TEXTS.el.revision('2'));
  });

  it('η σημείωση της απόφασης με τη λέξη του ιδιοκτήτη, και escaped', () => {
    const email = build({ facts: { ...FACTS, note: '<b>Ευχαριστώ</b>' } });
    expect(email.text).toContain(`${ISSUANCE_EMAIL_TEXTS.el.ownerHost.noteLabel}: <b>Ευχαριστώ</b>`);
    expect(email.html).not.toContain('<b>Ευχαριστώ</b>');
  });

  it('στα αγγλικά ⇒ τα αγγλικά λόγια', () => {
    const email = build({ language: 'en' });
    expect(email.subject).toContain('Ιδιώτης Συνθετικός accepted your quote');
    expect(email.text).toContain(ISSUANCE_DECISION_EMAIL_TEXTS.en.next.approved.withoutContact);
  });
});

describe('ADR-945 §8.4 Φ3α — email απόφασης: τι ΔΕΝ λέει', () => {
  it('🔒 κανένα κουμπί και κανένας σύνδεσμος (ο σύνδεσμος της προσφοράς καταναλώθηκε)', () => {
    const email = build();
    expect(email.html).not.toMatch(/<a\s/);
    expect(email.text).not.toMatch(/https?:\/\//);
  });
});

describe('ADR-945 §8.4 Φ3α — email έκβασης: ακύρωση και διεύθυνση του ιδιοκτήτη (έλεγχος browser 2026-12-02)', () => {
  const el = ISSUANCE_DECISION_EMAIL_TEXTS.el;

  it('με διεύθυνση ⇒ γραμμή «Email του ιδιοκτήτη» + «επικοινωνήστε στο email του»· χωρίς ⇒ καμία γραμμή, «θα επικοινωνήσει μαζί σας»', () => {
    const shared = build({ hostEmail: 'owner@example.test' }).text;
    expect(shared).toContain(`${el.contactLabel}: owner@example.test`);
    expect(shared).toContain(el.next.approved.withContact);
    const withheld = build().text;
    expect(withheld).not.toContain(el.contactLabel);
    expect(withheld).toContain(el.next.approved.withoutContact);
  });

  it('ακύρωση ⇒ θέμα «ακύρωσε την ανάθεση», υποσημείωση του συνδέσμου (όχι «δώσατε προσφορά»)', () => {
    const email = build({ outcome: 'cancelled', quote: null });
    expect(email.subject).toContain('Ιδιώτης Συνθετικός ακύρωσε την ανάθεση');
    expect(email.text).toContain(el.footnote.cancelled);
    expect(email.text).not.toContain(el.footnote.approved);
    expect(email.text).not.toContain(el.totalLabel);
  });

  it('ακύρωση μετά από προσφορά ⇒ το σύνολο που ίσχυε· με διεύθυνση ⇒ «συνεννοηθείτε στο email του»', () => {
    const email = build({ outcome: 'cancelled', hostEmail: 'owner@example.test' });
    expect(email.text).toMatch(/124\s€/);
    expect(email.text).toContain(el.next.cancelled.withContact);
  });
});
