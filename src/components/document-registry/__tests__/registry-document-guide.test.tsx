/**
 * @fileoverview ADR-915 §47 — **ο οδηγός μόνιμης υποχρέωσης** («Τι είναι η ΥΔΕ και πώς την παίρνετε»).
 *
 * 🔴 Δύο επίπεδα: (1) το **μητρώο** (`document-guides.ts`) — οι ενέργειες και η ισχύς **παράγονται** από τον κατάλογο,
 *    και οι τιμές της ΥΑ 101195/2021 καρφώνονται εδώ ως νόμος (Α 120 · Β 60 · Γ 24 μήνες)· (2) η **απόδοση** — αληθινό
 *    `RegistryDocumentGuide`, με `t` που επιστρέφει κλειδί (+ παραμέτρους) και σύνορο πλοήγησης ως απλό `<a>`.
 */

import { render, screen, within } from '@testing-library/react';
import React from 'react';

import { RegistryDocumentGuide, type DocumentGuideSubject } from '../RegistryDocumentGuide';
import { knownProfessionalStepOf } from '../RegistryKnownProfessionalStep';
import { DOCUMENT_GUIDE_KEYS, DOCUMENT_GUIDE_TEXT_KEYS, KNOWN_PROFESSIONAL_KEYS } from '../document-guide-labels';
import { CLASSIFICATION_LABEL_KEYS, NEXT_STEP_KEYS } from '../document-registry-labels';
import { documentIssuerSearchHref } from '@/components/mandate/agency-directory-route';
import {
  currentValidityByClassification,
  documentGuideActions,
  GUIDED_DOCUMENT_KINDS,
  isGuidedDocumentKind,
} from '@/config/document-validity/document-guides';
import { DOCUMENT_KINDS, documentKindSpec } from '@/config/document-validity/document-validity';
import { documentObtainSteps } from '@/lib/document-validity/document-next-step';
import { documentExpiryHref } from '@/lib/document-validity/document-registry-view';
import { issuanceKeyOf } from '@/lib/document-validity/issuance-assignment';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
  }),
}));

jest.mock('@/lib/workspace/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

const YDE = 'electrical-installation' as const;
const CONFIRM = 'Επιβεβαίωση';

describe('μητρώο οδηγών — όλα παράγωγα του καταλόγου', () => {
  it('οδηγό έχει ΜΟΝΟ ό,τι δηλώνεται στο μητρώο', () => {
    for (const kind of DOCUMENT_KINDS) {
      expect(isGuidedDocumentKind(kind)).toBe((GUIDED_DOCUMENT_KINDS as readonly string[]).includes(kind));
    }
    expect(isGuidedDocumentKind(YDE)).toBe(true);
  });

  it('ΥΔΕ: ΠΡΩΤΑ «έχετε ήδη σε ισχύ;», ΜΕΤΑ ο γνωστός επαγγελματίας, ΜΕΤΑ «Βρες επαγγελματία»', () => {
    const lookup = documentKindSpec(YDE).publicLookup;
    expect(lookup).not.toBeNull();
    expect(documentGuideActions(YDE)).toEqual([
      { kind: 'check-existing', url: lookup?.url },
      { kind: 'assign-professional', documentKind: YDE },
      { kind: 'find-professional', documentKind: YDE },
    ]);
  });

  it('§47.1 — ΕΝΑΣ κανόνας: οι ενέργειες απόκτησης του οδηγού = `documentObtainSteps` (ίδιες με το «Επόμενο βήμα»)', () => {
    for (const kind of GUIDED_DOCUMENT_KINDS) {
      expect(documentGuideActions(kind).filter((action) => action.kind !== 'check-existing')).toEqual(documentObtainSteps(kind));
    }
  });

  it('§47.1 — η μορφή του γνωστού επαγγελματία: ο δρόμος του server × η απόφαση', () => {
    expect(knownProfessionalStepOf('company', 'required')).toBe('assign-link');
    expect(knownProfessionalStepOf('company', null)).toBe('after-confirm');
    // ADR-945 §8.4 Φ3α — ίδιος κανόνας με το γραφείο: ανάθεση μόνο μετά την «Επιβεβαίωση» (§35 Μ3).
    expect(knownProfessionalStepOf('personal', null)).toBe('direct-after-confirm');
    expect(knownProfessionalStepOf('personal', 'required')).toBe('direct');
    expect(knownProfessionalStepOf('company', 'not-required')).toBeNull();
    expect(knownProfessionalStepOf('personal', 'not-required')).toBeNull();
    expect(knownProfessionalStepOf(null, null)).toBeNull();
  });

  it('ισχύς ανά κατηγορία = το ΙΣΧΥΟΝ καθεστώς (ΥΑ 101195/2021): Α 10 · Β 5 · Γ 2 έτη — όχι το παλιό 14/7/7', () => {
    expect(currentValidityByClassification(YDE)).toEqual([
      { classification: 'A', months: 120 },
      { classification: 'B', months: 60 },
      { classification: 'C', months: 24 },
    ]);
  });

  it('είδος χωρίς κατηγορίες ⇒ `null` (κανένα «έως …» επινοημένο)', () => {
    const unclassified = DOCUMENT_KINDS.filter((kind) => kind !== YDE);
    expect(unclassified.length).toBeGreaterThan(0);
    for (const kind of unclassified) expect(currentValidityByClassification(kind)).toBeNull();
  });
});

describe('απόδοση — το ΙΔΙΟ κουτί με το ΠΚΑ, με στοιχεία από τον κατάλογο', () => {
  const PENDING: DocumentGuideSubject = { propertyId: 'prop_1', assignment: 'company', decision: null };
  const show = (subject: DocumentGuideSubject = PENDING) =>
    render(<RegistryDocumentGuide kind={YDE} confirmLabel={CONFIRM} subject={subject} />);
  const text = DOCUMENT_GUIDE_TEXT_KEYS[YDE];

  it('τίτλος · τι είναι · ισχύς ανά κατηγορία σε έτη · κόστος · πότε χρειάζεται νέα', () => {
    show();
    const guide = screen.getByRole('region', { name: text.heading });
    expect(within(guide).getByText(text.whatIs)).toBeInTheDocument();
    expect(within(guide).getByText(DOCUMENT_GUIDE_KEYS.validityHeading)).toBeInTheDocument();
    for (const [classification, count] of [['A', 10], ['B', 5], ['C', 2]] as const) {
      const years = `${DOCUMENT_GUIDE_KEYS.validityYears} ${JSON.stringify({ count })}`;
      const line = JSON.stringify({ classification: CLASSIFICATION_LABEL_KEYS[classification], years });
      expect(within(guide).getByText(`${DOCUMENT_GUIDE_KEYS.validityClass} ${line}`)).toBeInTheDocument();
    }
    expect(within(guide).getByText(text.cost)).toBeInTheDocument();
    expect(within(guide).getByText(text.renewWhen)).toBeInTheDocument();
  });

  it('τα 4 βήματα με τη σειρά του πολίτη· το τελευταίο ΟΝΟΜΑΖΕΙ το κουμπί της κάρτας', () => {
    show();
    const ordered = screen.getAllByRole('list').find((list) => list.tagName === 'OL');
    expect(ordered).toBeDefined();
    const steps = within(ordered as HTMLElement).getAllByRole('listitem');
    expect(steps.map((li) => li.textContent)).toEqual(text.steps.map((key) => `${key} ${JSON.stringify({ confirm: CONFIRM })}`));
  });

  it('ενέργειες: έλεγχος ΔΕΔΔΗΕ σε νέα καρτέλα χωρίς opener · «Βρες» φιλτραρισμένο στο προσόν', () => {
    show();
    const actions = screen.getByRole('list', { name: DOCUMENT_GUIDE_KEYS.actionsHeading });
    const [check, find] = within(actions).getAllByRole('link');
    expect(check).toHaveAttribute('href', documentKindSpec(YDE).publicLookup?.url);
    expect(check).toHaveAttribute('target', '_blank');
    expect(check).toHaveAttribute('rel', 'noopener noreferrer');
    expect(check).toHaveTextContent(text.checkExisting);
    expect(find).toHaveAttribute('href', documentIssuerSearchHref(YDE, null));
    expect(find).toHaveTextContent(NEXT_STEP_KEYS.findProfessional);
    expect(within(actions).getByText(NEXT_STEP_KEYS.findProfessionalAnywhere)).toBeInTheDocument();
  });

  /** Το κείμενο του `t` του mock για ένα κλειδί του γνωστού επαγγελματία (προσόν + κουμπί κάρτας). */
  const knownLine = (key: string) => (content: string): boolean => content.startsWith(`${key} `);

  it('§47.1 γραφείο, ΠΡΙΝ την επιβεβαίωση ⇒ γραμμή «πατήστε Επιβεβαίωση και αναθέστε του», ΠΡΙΝ το «Βρες» — κανένα κουμπί προς κενό', () => {
    show();
    const actions = screen.getByRole('list', { name: DOCUMENT_GUIDE_KEYS.actionsHeading });
    const items = within(actions).getAllByRole('listitem');
    expect(knownLine(KNOWN_PROFESSIONAL_KEYS.afterConfirm)(items[1].textContent ?? '')).toBe(true);
    expect(items[1]).toHaveTextContent(CONFIRM);
    expect(within(items[1]).queryByRole('link')).toBeNull();
    expect(items[2]).toHaveTextContent(NEXT_STEP_KEYS.findProfessional);
  });

  it('§47.1 γραφείο, ΜΕΤΑ την επιβεβαίωση ⇒ σύνδεσμος βάθους στην ΜΙΑ φόρμα ανάθεσης του μητρώου (`?doc=` κλειδί υποκειμένου)', () => {
    show({ propertyId: 'prop_1', assignment: 'company', decision: 'required' });
    const assign = screen.getByRole('link', { name: KNOWN_PROFESSIONAL_KEYS.assign });
    expect(assign).toHaveAttribute('href', documentExpiryHref(undefined, { doc: issuanceKeyOf('prop_1', YDE) }));
    expect(screen.getByText(knownLine(KNOWN_PROFESSIONAL_KEYS.assignHint))).toBeInTheDocument();
  });

  it('§47.1 ιδιώτης ΠΡΙΝ την επιβεβαίωση (ADR-945 §8.4 Φ3α) ⇒ «πατήστε Επιβεβαίωση», κανένα κουμπί προς κενό', () => {
    show({ propertyId: 'ownp_1', assignment: 'personal', decision: null });
    expect(screen.getByText(knownLine(KNOWN_PROFESSIONAL_KEYS.directAfterConfirm))).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: KNOWN_PROFESSIONAL_KEYS.assign })).toBeNull();
  });

  it('§47.1 ιδιώτης ΜΕΤΑ την επιβεβαίωση ⇒ μία φράση που ονομάζει το κουμπί της κάρτας — όχι δεύτερο κουμπί στον οδηγό', () => {
    show({ propertyId: 'ownp_1', assignment: 'personal', decision: 'required' });
    expect(screen.getByText(knownLine(KNOWN_PROFESSIONAL_KEYS.direct))).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: KNOWN_PROFESSIONAL_KEYS.assign })).toBeNull();
  });

  it('§47.1 «δεν χρειάζεται» ⇒ καμία ενέργεια γνωστού επαγγελματία', () => {
    show({ propertyId: 'prop_1', assignment: 'company', decision: 'not-required' });
    for (const key of Object.values(KNOWN_PROFESSIONAL_KEYS)) expect(screen.queryByText(knownLine(key))).toBeNull();
  });
});
