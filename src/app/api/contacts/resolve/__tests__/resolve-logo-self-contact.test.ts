/**
 * @fileoverview `setContactLogoIfEmpty` ΔΕΝ γράφει ποτέ στην επαφή του χώρου (ADR-951 §4.8).
 *
 * Η επαφή του χώρου ΔΕΙΧΝΕΙ το λογότυπο του χώρου· το δικό της `logoURL` είναι κρυφό ιστορικό που ξαναφαίνεται στην
 * αποσύνδεση. Ένα λογότυπο από email/AI δεν το γεμίζει σιωπηλά. Κάθε άλλη επαφή: η ίδια συμπεριφορά με πριν.
 */

jest.mock('server-only', () => ({}));

var update = jest.fn();
var contactData: Record<string, unknown> = {};
jest.mock('@/lib/firebaseAdmin', () => ({
  getAdminFirestore: () => ({
    collection: () => ({ doc: () => ({ get: async () => ({ exists: true, data: () => contactData }), update }) }),
  }),
  FieldValue: { serverTimestamp: () => 'ts' },
}));
jest.mock('@/services/entity-audit.service', () => ({ EntityAuditService: { recordChange: jest.fn() } }));
jest.mock('@/services/banking/bank-accounts-server.service', () => ({ BankAccountsServerService: {} }));

var identity = { selfContact: null as null | { contactId: string; linkedAt: string; linkedBy: string }, brandLogo: null };
jest.mock('@/server/company/workspace-identity-read.server', () => ({ readWorkspaceIdentity: async () => identity }));

import type { ResolvedPerformer } from '@/server/lib/performer-stamp';
import { setContactLogoIfEmpty } from '../resolve-helpers';

const PERFORMER = { id: 'u_1', name: 'Α', kind: 'user' } as unknown as ResolvedPerformer;
const LOGO = 'https://example.com/logo.png';

beforeEach(() => {
  jest.clearAllMocks();
  contactData = { companyId: 'comp_a', type: 'company' };
  identity = { selfContact: null, brandLogo: null };
});

describe('setContactLogoIfEmpty', () => {
  it('Λ1 κοινή επαφή χωρίς λογότυπο ⇒ γράφεται (αμετάβλητη συμπεριφορά)', async () => {
    await setContactLogoIfEmpty('cont_x', 'comp_a', PERFORMER, LOGO);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ logoURL: LOGO }));
  });

  it('Λ2 🔴 η επαφή του χώρου ⇒ ΚΑΜΙΑ εγγραφή, ακόμη κι αν δεν έχει δικό της logoURL', async () => {
    identity = { selfContact: { contactId: 'cont_self', linkedAt: 't', linkedBy: 'u_1' }, brandLogo: null };
    await setContactLogoIfEmpty('cont_self', 'comp_a', PERFORMER, LOGO);
    expect(update).not.toHaveBeenCalled();
  });

  it('Λ3 άλλη επαφή σε χώρο με δεσμό ⇒ γράφεται κανονικά', async () => {
    identity = { selfContact: { contactId: 'cont_self', linkedAt: 't', linkedBy: 'u_1' }, brandLogo: null };
    await setContactLogoIfEmpty('cont_x', 'comp_a', PERFORMER, LOGO);
    expect(update).toHaveBeenCalledTimes(1);
  });
});
