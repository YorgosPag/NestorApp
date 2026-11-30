/**
 * ADR-900 §3.8 — άγκυρα της κάρτας «Επαλήθευση ιδιοκτησίας».
 *
 * Κ1 χωρίς επαλήθευση ⇒ γιατί + προαιρετικό + οδηγός ΠΚΑ με επίσημο σύνδεσμο + κουμπί · Κ2 επαληθευμένος ⇒ κανένα κουμπί · Κ3 σε έλεγχο ⇒ λόγοι, κανένα
 * κουμπί (όχι διπλή υποβολή) · Κ4 ελλιπής ταυτότητα ⇒ διέξοδος προς το προφίλ · Κ5 κάθε κλειδί υπάρχει el+en ·
 * Κ6 αποδέσμευση (ADR-900 §8 #2 Β3): μόνο όταν επαληθευμένος· ανακλημένη ⇒ ο λόγος λέγεται + νέα υποβολή.
 * Κ7 (ADR-900 §3.8.2) σε έλεγχο ⇒ ποιο αρχείο · προβολή · απόσυρση με επιβεβαίωση· αποσυρμένη ⇒ οδηγός + ανέβασμα.
 */
import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import el from '@/i18n/locales/el/property-market.json';
import en from '@/i18n/locales/en/property-market.json';
import type { OwnershipVerificationApi } from '@/hooks/owner-property/useOwnershipVerification';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, isNamespaceReady: true }),
}));
jest.mock('@/lib/workspace/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

let api: OwnershipVerificationApi;
jest.mock('@/hooks/owner-property/useOwnershipVerification', () => ({
  useOwnershipVerification: () => api,
}));

import { AUTHORITY_SERVICE_SPECS } from '@/config/document-validity/document-issuers';
import { OwnershipVerificationPanel } from '../OwnershipVerificationPanel';
import {
  OWNERSHIP_KEYS,
  PKA_GUIDE_KEYS,
  PKA_GUIDE_STEP_KEYS,
  PKA_ISSUANCE_SERVICE,
  REASON_KEYS,
  REVOCATION_ADMIN_KEYS,
  REVOCATION_REASON_KEYS,
  REVOKE_ERROR_KEYS,
  STATUS_KEYS,
  SUBMIT_ERROR_KEYS,
  WITHDRAW_ERROR_KEYS,
} from '../ownership-verification-labels';

const DOSSIER = { id: 'pdos_a', userId: 'user-1', label: 'Διαμέρισμα' };
const idle = { state: 'idle' } as const;
const withdrawIdle = {
  withdraw: idle,
  withdrawRequest: jest.fn(async () => undefined),
  openEvidence: jest.fn(async () => true),
  // ADR-900 §3.8.3 — η επιλεξιμότητα του GET· οι σουίτες καταστάσεων ξεκινούν από πλήρη ταυτότητα.
  eligibility: { identity: 'complete' } as const,
};
const releaseIdle = { release: idle, releaseOwnership: jest.fn(), ...withdrawIdle };

function show(next: OwnershipVerificationApi) {
  api = next;
  render(<OwnershipVerificationPanel ownerPropertyId="ownp_a" dossier={DOSSIER} />);
}

const view = (
  status: 'verified' | 'pending-review' | 'revoked' | 'withdrawn',
  reasons: ReadonlyArray<'issuer-unconfirmed'> = [],
  revocationReason: 'evidence-invalid' | null = null,
) => ({
  id: 'ovr_1', status, reasons, kaek: '050681726003/0/1', createdAt: '2026-10-02', decidedAt: null, revocationReason,
  evidence: { fileId: 'file_1', displayName: 'ΠΚΑ.pdf' },
});

describe('Κ1–Κ3 — καταστάσεις', () => {
  it('Κ1 — χωρίς επαλήθευση: γιατί + πώς + κουμπί ανεβάσματος', async () => {
    show({ status: { state: 'ready', verification: null }, submit: idle, submitCertificate: jest.fn(), ...releaseIdle });
    expect(screen.getByText(OWNERSHIP_KEYS.intro)).toBeInTheDocument();
    expect(screen.getByText(OWNERSHIP_KEYS.optional)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: PKA_GUIDE_KEYS.heading })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([...PKA_GUIDE_STEP_KEYS]);
    // ADR-900 §3.8.1 — ο σύνδεσμος έρχεται από το μητρώο επίσημων εισόδων, σε νέα καρτέλα, χωρίς opener.
    // ADR-946 §3.5 — πίσω από τεμπέλικη επιφάνεια (`OwnerIssuanceSurfaces`): φτάνει μετά το `import()` ⇒ `findBy`.
    const official = await screen.findByRole('link');
    expect(official).toHaveAttribute('href', AUTHORITY_SERVICE_SPECS[PKA_ISSUANCE_SERVICE].entryUrl);
    expect(official).toHaveAttribute('target', '_blank');
    expect(official).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText(OWNERSHIP_KEYS.upload)).toBeInTheDocument();
  });

  it('Κ2 — επαληθευμένος: τίτλος κατάστασης, κανένα κουμπί', () => {
    show({ status: { state: 'ready', verification: view('verified') }, submit: idle, submitCertificate: jest.fn(), ...releaseIdle });
    expect(screen.getByRole('status')).toHaveTextContent(STATUS_KEYS.verified.title);
    expect(screen.queryByText(OWNERSHIP_KEYS.upload)).not.toBeInTheDocument();
    expect(screen.queryByText(OWNERSHIP_KEYS.uploadAgain)).not.toBeInTheDocument();
  });

  it('Κ3 — σε έλεγχο: οι λόγοι λέγονται, και ΔΕΝ προσφέρεται δεύτερη υποβολή', () => {
    show({
      status: { state: 'ready', verification: view('pending-review', ['issuer-unconfirmed']) },
      submit: idle,
      submitCertificate: jest.fn(),
      ...releaseIdle,
    });
    expect(screen.getByText(REASON_KEYS['issuer-unconfirmed'])).toBeInTheDocument();
    expect(screen.queryByText(OWNERSHIP_KEYS.uploadAgain)).not.toBeInTheDocument();
  });
});

describe('Κ4 — διέξοδος', () => {
  it('ελλιπής ταυτότητα ⇒ σύνδεσμος προς το προφίλ', () => {
    show({
      status: { state: 'ready', verification: null },
      submit: { state: 'failed', code: 'identity-incomplete' },
      submitCertificate: jest.fn(),
      ...releaseIdle,
    });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(SUBMIT_ERROR_KEYS['identity-incomplete']);
    // Η διέξοδος ζει ΜΕΣΑ στην ειδοποίηση (ανακοινώνεται μαζί με τον λόγο) — και η αποτυχία φαίνεται (εικονίδιο).
    expect(within(alert).getByRole('link', { name: OWNERSHIP_KEYS.remedyProfile })).toHaveAttribute('href', '/profile');
    expect(alert.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('🔴 ADR-900 §3.8.3 — ελλιπής ταυτότητα ΠΡΙΝ το αρχείο ⇒ ΚΑΝΕΝΑ κουμπί ανεβάσματος, μόνο ο δρόμος προς το προφίλ', () => {
    show({
      status: { state: 'ready', verification: null },
      submit: idle,
      submitCertificate: jest.fn(),
      ...releaseIdle,
      eligibility: { identity: 'incomplete' },
    });
    // Το ΠΚΑ θα απορριπτόταν — και κάθε προσπάθεια άφηνε αντίγραφο στον φάκελο.
    expect(screen.queryByText(OWNERSHIP_KEYS.upload)).not.toBeInTheDocument();
    expect(screen.getByText(SUBMIT_ERROR_KEYS['identity-incomplete'])).toBeInTheDocument();
    expect(screen.getByRole('link', { name: OWNERSHIP_KEYS.remedyProfile })).toHaveAttribute('href', '/profile');
  });
});

describe('Κ6 — αποδέσμευση (σχήμα Zillow «unclaim»)', () => {
  it('επαληθευμένος ⇒ κουμπί αποδέσμευσης · σε έλεγχο ⇒ κανένα', () => {
    show({ status: { state: 'ready', verification: view('verified') }, submit: idle, submitCertificate: jest.fn(), ...releaseIdle });
    expect(screen.getByRole('button', { name: OWNERSHIP_KEYS.release })).toBeInTheDocument();
  });

  it('σε έλεγχο ⇒ ΚΑΜΙΑ αποδέσμευση (δεν υπάρχει ενεργή απόδειξη)', () => {
    show({ status: { state: 'ready', verification: view('pending-review') }, submit: idle, submitCertificate: jest.fn(), ...releaseIdle });
    expect(screen.queryByRole('button', { name: OWNERSHIP_KEYS.release })).not.toBeInTheDocument();
  });

  it('ανακλημένη ⇒ ο λόγος λέγεται + προσφέρεται νέα υποβολή', () => {
    show({
      status: { state: 'ready', verification: view('revoked', [], 'evidence-invalid') },
      submit: idle,
      submitCertificate: jest.fn(),
      ...releaseIdle,
    });
    expect(screen.getByRole('status')).toHaveTextContent(STATUS_KEYS.revoked.title);
    expect(screen.getByText(OWNERSHIP_KEYS.revocationReasonLabel)).toBeInTheDocument();
    expect(screen.getByText(OWNERSHIP_KEYS.uploadAgain)).toBeInTheDocument();
  });

  it('αποτυχία ⇒ η άρνηση λέγεται', () => {
    show({
      status: { state: 'ready', verification: view('verified') },
      submit: idle,
      submitCertificate: jest.fn(),
      release: { state: 'failed', code: 'not-revocable' },
      releaseOwnership: jest.fn(),
      ...withdrawIdle,
    });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(REVOKE_ERROR_KEYS['not-revocable']);
    expect(alert.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('Κ7 — πιστοποιητικό σε έλεγχο: ορατό, αποσύρσιμο (ADR-900 §3.8.2)', () => {
  const pending = () => ({ status: { state: 'ready', verification: view('pending-review') }, submit: idle, submitCertificate: jest.fn(), ...releaseIdle }) as const;

  it('σε έλεγχο ⇒ η γραμμή του αρχείου + «Προβολή» + «Απόσυρση» · κανένα ανέβασμα', () => {
    show(pending());
    expect(screen.getByText(OWNERSHIP_KEYS.submittedCertificate)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: OWNERSHIP_KEYS.viewCertificate })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: OWNERSHIP_KEYS.withdraw })).toBeInTheDocument();
    expect(screen.queryByText(OWNERSHIP_KEYS.uploadAgain)).not.toBeInTheDocument();
  });

  it('«Προβολή» ⇒ ανοίγει το ΠΚΑ· αν δεν άνοιξε ⇒ το λέει', async () => {
    const openEvidence = jest.fn(async () => false);
    show({ ...pending(), openEvidence });
    fireEvent.click(screen.getByRole('button', { name: OWNERSHIP_KEYS.viewCertificate }));
    expect(openEvidence).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(OWNERSHIP_KEYS.viewFailed)).toBeInTheDocument();
  });

  it('🔴 «Απόσυρση» ⇒ ΠΡΩΤΑ επιβεβαίωση, η πράξη μόνο μετά', async () => {
    const withdrawRequest = jest.fn(async () => undefined);
    show({ ...pending(), withdrawRequest });
    fireEvent.click(screen.getByRole('button', { name: OWNERSHIP_KEYS.withdraw }));
    expect(withdrawRequest).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(OWNERSHIP_KEYS.withdrawConfirmBody)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: OWNERSHIP_KEYS.withdraw }));
    await waitFor(() => expect(withdrawRequest).toHaveBeenCalledTimes(1));
  });

  it('αποτυχία απόσυρσης ⇒ η άρνηση λέγεται', () => {
    show({ ...pending(), withdraw: { state: 'failed', code: 'not-withdrawable' } });
    expect(screen.getByRole('alert')).toHaveTextContent(WITHDRAW_ERROR_KEYS['not-withdrawable']);
  });

  it('αποσυρμένη ⇒ οδηγός ΠΚΑ + ανέβασμα ξανά · καμία γραμμή αρχείου', () => {
    show({ status: { state: 'ready', verification: view('withdrawn') }, submit: idle, submitCertificate: jest.fn(), ...releaseIdle });
    expect(screen.getByRole('status')).toHaveTextContent(STATUS_KEYS.withdrawn.title);
    expect(screen.getByText(PKA_GUIDE_KEYS.heading)).toBeInTheDocument();
    expect(screen.getByText(OWNERSHIP_KEYS.uploadAgain)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: OWNERSHIP_KEYS.withdraw })).not.toBeInTheDocument();
  });

  it('δεύτερη υποβολή που αρνήθηκε ο διακομιστής ⇒ η διέξοδος λέγεται', () => {
    show({ status: { state: 'ready', verification: null }, submit: { state: 'failed', code: 'request-pending' }, submitCertificate: jest.fn(), ...releaseIdle });
    expect(screen.getByRole('alert')).toHaveTextContent(SUBMIT_ERROR_KEYS['request-pending']);
  });
});

describe('Κ5 — κάθε κλειδί υπάρχει και στις δύο γλώσσες', () => {
  const keys = [
    ...Object.values(OWNERSHIP_KEYS),
    ...Object.values(PKA_GUIDE_KEYS),
    ...PKA_GUIDE_STEP_KEYS,
    ...Object.values(STATUS_KEYS).flatMap((k) => [k.title, k.detail]),
    ...Object.values(REASON_KEYS),
    ...Object.values(SUBMIT_ERROR_KEYS),
    ...Object.values(REVOCATION_REASON_KEYS),
    ...Object.values(REVOKE_ERROR_KEYS),
    ...Object.values(WITHDRAW_ERROR_KEYS),
    ...Object.values(REVOCATION_ADMIN_KEYS),
  ];
  const resolve = (bundle: unknown, key: string): unknown =>
    key.replace(/^property-market:/, '').split('.').reduce<unknown>(
      (node, part) => (typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[part] : undefined),
      bundle,
    );

  it.each(keys)('%s', (key) => {
    expect(typeof resolve(el, key)).toBe('string');
    expect(typeof resolve(en, key)).toBe('string');
  });
});
