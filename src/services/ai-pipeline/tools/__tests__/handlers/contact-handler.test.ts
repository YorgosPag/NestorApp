/**
 * CONTACT HANDLER — Unit Tests (Google-level)
 *
 * Covers:
 * - create_contact: validation, admin-only, duplicate detection
 * - append_contact_info: FINDING-004 (admin blocked), customer positive path
 * - update_contact_field: FINDING-001 (documentNumber prefix), ESCO protection
 *
 * @see QA_AGENT_FINDINGS.md
 */

// ── Shared mocks (must be before handler imports) ──
import '../setup';

import { ContactHandler } from '../../handlers/contact-handler';
import { getAdminFirestore } from '@/lib/firebaseAdmin';
import { FakeFirestore } from '@/test-utils/fake-firestore/fake-firestore';
import { createAdminContext, createCustomerContext } from '../test-utils/context-factory';

// ── Mocked modules for assertions ──
const mockCreateContactServerSide = jest.requireMock(
  '@/services/ai-pipeline/shared/contact-lookup'
).createContactServerSide as jest.Mock;

const mockUpdateContactField = jest.requireMock(
  '@/services/ai-pipeline/shared/contact-lookup'
).updateContactField as jest.Mock;

// ============================================================================
// SETUP
// ============================================================================

describe('ContactHandler', () => {
  let handler: ContactHandler;
  let mockDb: FakeFirestore;

  beforeEach(() => {
    handler = new ContactHandler();
    mockDb = new FakeFirestore();
    (getAdminFirestore as jest.Mock).mockReturnValue(mockDb);
    jest.clearAllMocks();
  });

  // ==========================================================================
  // create_contact
  // ==========================================================================

  describe('create_contact', () => {
    test('should create individual contact with valid data', async () => {
      const ctx = createAdminContext();
      mockCreateContactServerSide.mockResolvedValue({
        contactId: 'cont_new_001',
        displayName: 'Δημήτριος Οικονόμου',
      });

      const result = await handler.execute('create_contact', {
        contactType: 'individual',
        firstName: 'Δημήτριος',
        lastName: 'Οικονόμου',
      }, ctx);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(expect.objectContaining({
        contactId: 'cont_new_001',
        displayName: 'Δημήτριος Οικονόμου',
      }));
    });

    test('should reject creation when not admin', async () => {
      const ctx = createCustomerContext();

      const result = await handler.execute('create_contact', {
        contactType: 'individual',
        firstName: 'Test',
        lastName: 'User',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('admin');
    });

    test('should reject individual without firstName and lastName', async () => {
      const ctx = createAdminContext();

      const result = await handler.execute('create_contact', {
        contactType: 'individual',
        firstName: '',
        lastName: '',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('firstName');
    });

    test('should reject invalid phone format', async () => {
      const ctx = createAdminContext();

      const result = await handler.execute('create_contact', {
        contactType: 'individual',
        firstName: 'Test',
        lastName: 'User',
        phone: '123', // Too short
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('τηλέφωνο');
    });

    test('should reject invalid email format', async () => {
      const ctx = createAdminContext();

      const result = await handler.execute('create_contact', {
        contactType: 'individual',
        firstName: 'Test',
        lastName: 'User',
        email: 'not-an-email',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('email');
    });

    test('should handle duplicate contact detection', async () => {
      const ctx = createAdminContext();
      mockCreateContactServerSide.mockRejectedValue(
        new Error('DUPLICATE_CONTACT|||[{"contactId":"cont_existing","displayName":"Δημήτριος Οικονόμου"}]')
      );

      const result = await handler.execute('create_contact', {
        contactType: 'individual',
        firstName: 'Δημήτριος',
        lastName: 'Οικονόμου',
      }, ctx);

      expect(result.success).toBe(false);
      const data = result.data as Record<string, unknown>;
      expect(data.duplicateDetected).toBe(true);
      expect(data.matches).toHaveLength(1);
    });
  });

  // ==========================================================================
  // append_contact_info — FINDING-004 regression tests
  // ==========================================================================

  describe('append_contact_info', () => {
    /**
     * FINDING-004 FIX VERIFICATION: Admin CAN now append phone/email
     * by providing contactId in args.
     */
    test('should allow admin to append phone with contactId — FINDING-004 fixed', async () => {
      const ctx = createAdminContext({ contactMeta: null });
      mockDb.seedCollection('contacts', {
        'cont_target': {
          companyId: 'test-company-001',
          phones: [],
        },
      });

      const result = await handler.execute('append_contact_info', {
        contactId: 'cont_target',
        fieldType: 'phone',
        value: '6974050026',
        label: 'κινητό',
      }, ctx);

      expect(result.success).toBe(true);
      const doc = mockDb.getData('contacts', 'cont_target');
      expect(doc?.phones).toEqual([
        expect.objectContaining({ number: '6974050026', type: 'mobile' }),
      ]);
    });

    test('should reject admin append when contactId missing — FINDING-004', async () => {
      const ctx = createAdminContext({ contactMeta: null });

      const result = await handler.execute('append_contact_info', {
        fieldType: 'phone',
        value: '6974050026',
        label: 'κινητό',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('contactId');
    });

    test('should reject customer append when contactMeta missing', async () => {
      const ctx = createCustomerContext({
        contactMeta: { contactId: '', displayName: '', firstName: '', primaryPersona: null, linkedPropertyIds: [], projectRoles: [] },
      });

      const result = await handler.execute('append_contact_info', {
        fieldType: 'phone',
        value: '6974050026',
      }, ctx);

      expect(result.success).toBe(false);
    });

    test('should append phone to customer contact', async () => {
      const ctx = createCustomerContext();
      // Seed the contact document
      mockDb.seedCollection('contacts', {
        'cont_test_001': {
          companyId: 'test-company-001',
          firstName: 'Δημήτριος',
          lastName: 'Οικονόμου',
          phones: [],
          emails: [],
        },
      });

      const result = await handler.execute('append_contact_info', {
        fieldType: 'phone',
        value: '6974050026',
        label: 'κινητό',
      }, ctx);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(expect.objectContaining({
        fieldType: 'phone',
        value: '6974050026',
        added: true,
      }));

      // Verify Firestore was updated with correct phone entry
      const updatedDoc = mockDb.getData('contacts', 'cont_test_001');
      expect(updatedDoc?.phones).toEqual([
        expect.objectContaining({ number: '6974050026', type: 'mobile' }),
      ]);
    });

    test('should append email to customer contact', async () => {
      const ctx = createCustomerContext();
      mockDb.seedCollection('contacts', {
        'cont_test_001': {
          companyId: 'test-company-001',
          emails: [],
          phones: [],
        },
      });

      const result = await handler.execute('append_contact_info', {
        fieldType: 'email',
        value: 'dimitrios@example.com',
        label: 'προσωπικό',
      }, ctx);

      expect(result.success).toBe(true);
      const updatedDoc = mockDb.getData('contacts', 'cont_test_001');
      expect(updatedDoc?.emails).toEqual([
        expect.objectContaining({ email: 'dimitrios@example.com', type: 'personal' }),
      ]);
    });

    test('should reject duplicate phone', async () => {
      const ctx = createCustomerContext();
      mockDb.seedCollection('contacts', {
        'cont_test_001': {
          companyId: 'test-company-001',
          phones: [{ number: '6974050026', type: 'mobile', isPrimary: false }],
        },
      });

      const result = await handler.execute('append_contact_info', {
        fieldType: 'phone',
        value: '6974050026',
        label: 'κινητό',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('υπάρχει ήδη');
    });

    test('should reject duplicate email', async () => {
      const ctx = createCustomerContext();
      mockDb.seedCollection('contacts', {
        'cont_test_001': {
          companyId: 'test-company-001',
          emails: [{ email: 'test@example.com', type: 'personal', isPrimary: false }],
        },
      });

      const result = await handler.execute('append_contact_info', {
        fieldType: 'email',
        value: 'test@example.com',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('υπάρχει ήδη');
    });

    test('should resolve Greek phone labels to English', async () => {
      const ctx = createCustomerContext();
      mockDb.seedCollection('contacts', {
        'cont_test_001': {
          companyId: 'test-company-001',
          phones: [],
        },
      });

      const result = await handler.execute('append_contact_info', {
        fieldType: 'phone',
        value: '2310123456',
        label: 'σπίτι',
      }, ctx);

      expect(result.success).toBe(true);
      const updatedDoc = mockDb.getData('contacts', 'cont_test_001');
      expect(updatedDoc?.phones).toEqual([
        expect.objectContaining({ number: '2310123456', type: 'home' }),
      ]);
    });

    test('should reject invalid phone format in append', async () => {
      const ctx = createCustomerContext();
      mockDb.seedCollection('contacts', {
        'cont_test_001': { companyId: 'test-company-001', phones: [] },
      });

      const result = await handler.execute('append_contact_info', {
        fieldType: 'phone',
        value: '123',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('τηλέφωνο');
    });

    /**
     * ADR-332 D20: μια προϋπάρχουσα ΚΕΝΗ εγγραφή διεύθυνσης (γεννημένη από τη
     * φόρμα πριν μπει η δικλείδα) δεν επιτρέπεται να επιβιώσει στο append ούτε
     * να κρατήσει το `isPrimary` — αλλιώς η νέα, πραγματική διεύθυνση μένει για
     * πάντα δευτερεύουσα πίσω από ένα κενό.
     */
    test('should drop a pre-existing blank address and make the real one primary', async () => {
      const ctx = createCustomerContext();
      mockDb.seedCollection('contacts', {
        'cont_test_001': {
          companyId: 'test-company-001',
          addresses: [
            { street: '', number: '', city: '', postalCode: '', country: 'GR', type: 'work', isPrimary: true, label: 'headquarters' },
          ],
        },
      });

      const result = await handler.execute('append_contact_info', {
        fieldType: 'address',
        value: 'Ορφέως 7, 69100 Κομοτηνή',
      }, ctx);

      expect(result.success).toBe(true);
      const updatedDoc = mockDb.getData('contacts', 'cont_test_001');
      const addresses = updatedDoc?.addresses as Array<Record<string, unknown>>;
      expect(addresses).toHaveLength(1);
      expect(addresses[0]).toEqual(expect.objectContaining({ street: 'Ορφέως', isPrimary: true }));
    });

    test('should keep a real existing address and append the new one as secondary', async () => {
      const ctx = createCustomerContext();
      mockDb.seedCollection('contacts', {
        'cont_test_001': {
          companyId: 'test-company-001',
          addresses: [
            { street: 'Ονειροπόλων', number: '42', city: 'Θεσσαλονίκη', postalCode: '54624', country: 'GR', type: 'work', isPrimary: true },
          ],
        },
      });

      const result = await handler.execute('append_contact_info', {
        fieldType: 'address',
        value: 'Ορφέως 7, 69100 Κομοτηνή',
      }, ctx);

      expect(result.success).toBe(true);
      const addresses = mockDb.getData('contacts', 'cont_test_001')?.addresses as Array<Record<string, unknown>>;
      expect(addresses).toHaveLength(2);
      expect(addresses[0]).toEqual(expect.objectContaining({ street: 'Ονειροπόλων', isPrimary: true }));
      expect(addresses[1]).toEqual(expect.objectContaining({ street: 'Ορφέως', isPrimary: false }));
    });

    /**
     * ADR-332 §D30 Φάση 2: ως τώρα ο πράκτορας έγραφε ΜΟΝΟ στο παράγωγο `addresses[]`. Η φόρμα
     * διαβάζει πρώτα την αυθεντική λίστα ⇒ η διεύθυνση δεν φαινόταν, και το επόμενο save την έσβηνε.
     */
    test('appends to the AUTHORITATIVE list and derives `addresses[]` from it (one source)', async () => {
      const ctx = createCustomerContext();
      mockDb.seedCollection('contacts', {
        'cont_test_001': {
          companyId: 'test-company-001',
          type: 'company',
          customFields: {
            gemiStatus: 'Ενεργή',
            companyAddresses: [
              { id: 'addr_hq', type: 'headquarters', street: 'Αγγελάκη', number: '5', postalCode: '54621', city: 'Θεσσαλονίκη', neighborhood: 'Κέντρο' },
            ],
          },
          // Μπαγιάτικο παράγωγο: δεν επιτρέπεται να γίνει πηγή.
          addresses: [{ street: 'Παλιά', number: '1', city: 'Χ', postalCode: '', country: 'GR', type: 'work', isPrimary: true }],
        },
      });

      const result = await handler.execute('append_contact_info', {
        fieldType: 'address',
        value: 'Ορφέως 7, 69100 Κομοτηνή',
      }, ctx);

      expect(result.success).toBe(true);
      const doc = mockDb.getData('contacts', 'cont_test_001') as Record<string, unknown>;
      const customFields = doc.customFields as Record<string, unknown>;
      const list = customFields.companyAddresses as Array<Record<string, unknown>>;
      expect(list).toHaveLength(2);
      expect(list[0]).toEqual(expect.objectContaining({ id: 'addr_hq', street: 'Αγγελάκη', neighborhood: 'Κέντρο' }));
      expect(list[1]).toEqual(expect.objectContaining({ type: 'branch', street: 'Ορφέως', number: '7', postalCode: '69100', city: 'Κομοτηνή' }));
      expect(typeof list[1].id).toBe('string');
      // Τα αδελφά customFields μένουν (διαδρομή πεδίου, όχι αντικατάσταση χάρτη).
      expect(customFields.gemiStatus).toBe('Ενεργή');
      const derived = doc.addresses as Array<Record<string, unknown>>;
      expect(derived.map((a) => a.street)).toEqual(['Αγγελάκη', 'Ορφέως']);
      expect(derived[0]).toEqual(expect.objectContaining({ neighborhood: 'Κέντρο', isPrimary: true }));
    });

    test('first address of an individual is `home` in the list (ADR-319 type of the kind)', async () => {
      const ctx = createCustomerContext();
      mockDb.seedCollection('contacts', {
        'cont_test_001': { companyId: 'test-company-001', type: 'individual' },
      });

      await handler.execute('append_contact_info', { fieldType: 'address', value: 'Ορφέως 7, 69100 Κομοτηνή' }, ctx);

      const doc = mockDb.getData('contacts', 'cont_test_001') as Record<string, unknown>;
      const list = (doc.customFields as Record<string, unknown>).companyAddresses as Array<Record<string, unknown>>;
      expect(list).toEqual([expect.objectContaining({ type: 'home', street: 'Ορφέως' })]);
    });
  });

  // ==========================================================================
  // update_contact_field — FINDING-001 + ESCO protection
  // ==========================================================================

  describe('update_contact_field', () => {
    /**
     * FINDING-001 REGRESSION: documentNumber prefix must be preserved.
     * The handler passes value as-is via updateContactField() — the stripping
     * in production happens at AI level, not handler level. This test documents
     * that the handler does NOT strip the prefix.
     */
    test('should preserve documentNumber prefix — FINDING-001', async () => {
      const ctx = createAdminContext();
      mockDb.seedCollection('contacts', {
        'cont_001': { companyId: 'test-company-001', documentNumber: '' },
      });
      mockUpdateContactField.mockResolvedValue(undefined);

      const result = await handler.execute('update_contact_field', {
        contactId: 'cont_001',
        field: 'documentNumber',
        value: 'ΑΚ 582946',
      }, ctx);

      expect(result.success).toBe(true);
      // Verify the EXACT value was passed to updateContactField (no stripping)
      expect(mockUpdateContactField).toHaveBeenCalledWith(
        'cont_001',
        'documentNumber',
        'ΑΚ 582946',
        // ADR-195 — φορέας, όχι ελεύθερο κείμενο: ο βοηθός ως διεργασία της μηχανής.
        expect.objectContaining({ kind: 'process', processId: 'system:ai-agent' }),
      );
    });

    test('should block ESCO-protected fields in update', async () => {
      const ctx = createAdminContext();
      mockDb.seedCollection('contacts', {
        'cont_001': { companyId: 'test-company-001' },
      });

      // 'profession' is in CONTACT_UPDATABLE_FIELDS but blocked by ESCO protection
      const result = await handler.execute('update_contact_field', {
        contactId: 'cont_001',
        field: 'profession',
        value: 'test',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('set_contact_esco');
    });

    test('should allow non-ESCO fields in update (vatNumber, employer)', async () => {
      const ctx = createAdminContext();
      mockDb.seedCollection('contacts', {
        'cont_001': { companyId: 'test-company-001' },
      });
      mockUpdateContactField.mockResolvedValue(undefined);

      const result = await handler.execute('update_contact_field', {
        contactId: 'cont_001',
        field: 'vatNumber',
        value: '123456789',
      }, ctx);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(expect.objectContaining({
        field: 'vatNumber',
        value: '123456789',
        updated: true,
      }));
    });

    // ADR-948 §8 — το σύνορο εισόδου: ετικέτα σε οποιαδήποτε γλώσσα ⇒ κωδικός της ρίζας· άγνωστη ⇒ άρνηση.
    test.each([
      ['Συνεταιρισμός', 'syndicate'],
      ['Cooperative', 'syndicate'],
      ['ΑΕ', 'ae'],
    ])('legalForm %p is written as the root code %p', async (value, code) => {
      const ctx = createAdminContext();
      mockDb.seedCollection('contacts', { 'cont_001': { companyId: 'test-company-001' } });
      mockUpdateContactField.mockResolvedValue(undefined);

      const result = await handler.execute('update_contact_field', { contactId: 'cont_001', field: 'legalForm', value }, ctx);

      expect(result.success).toBe(true);
      expect(mockUpdateContactField).toHaveBeenCalledWith('cont_001', 'legalForm', code, expect.anything());
    });

    test('legalForm outside the vocabulary is refused, never guessed', async () => {
      const ctx = createAdminContext();
      mockDb.seedCollection('contacts', { 'cont_001': { companyId: 'test-company-001' } });

      const result = await handler.execute('update_contact_field', {
        contactId: 'cont_001',
        field: 'legalForm',
        value: 'Ναυτική Εταιρεία',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('legalForm must be one of');
    });

    test('should reject update when not admin', async () => {
      const ctx = createCustomerContext();

      const result = await handler.execute('update_contact_field', {
        contactId: 'cont_001',
        field: 'vatNumber',
        value: '123',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('admin');
    });

    test('should reject update when contact not found', async () => {
      const ctx = createAdminContext();
      // No contacts seeded — doc doesn't exist

      const result = await handler.execute('update_contact_field', {
        contactId: 'cont_nonexistent',
        field: 'vatNumber',
        value: '123',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('δεν βρέθηκε');
    });

    test('should reject invalid field name', async () => {
      const ctx = createAdminContext();

      const result = await handler.execute('update_contact_field', {
        contactId: 'cont_001',
        field: 'invalidField',
        value: 'test',
      }, ctx);

      expect(result.success).toBe(false);
      expect(result.error).toContain('field must be one of');
    });

    test('FIND-U: should block taxOffice when vatNumber was updated in same request', async () => {
      const ctx = createAdminContext();
      mockDb.seedCollection('contacts', {
        'cont_001': { companyId: 'test-company-001', type: 'company' },
      });
      mockUpdateContactField.mockResolvedValue(undefined);

      // Step 1: Update vatNumber — should succeed
      const vatResult = await handler.execute('update_contact_field', {
        contactId: 'cont_001',
        field: 'vatNumber',
        value: '094519370',
      }, ctx);
      expect(vatResult.success).toBe(true);

      // Step 2: AI tries to auto-set taxOffice — should be BLOCKED
      const doyResult = await handler.execute('update_contact_field', {
        contactId: 'cont_001',
        field: 'taxOffice',
        value: '1317',
      }, ctx);
      expect(doyResult.success).toBe(false);
      expect(doyResult.error).toContain('ΔΟΥ');
      expect(doyResult.error).toContain('ΑΦΜ');
    });

    test('FIND-U: should allow taxOffice when vatNumber was NOT updated', async () => {
      const ctx = createAdminContext();
      mockDb.seedCollection('contacts', {
        'cont_001': { companyId: 'test-company-001', type: 'company' },
      });
      mockUpdateContactField.mockResolvedValue(undefined);

      // Directly update taxOffice without prior vatNumber — should work
      const result = await handler.execute('update_contact_field', {
        contactId: 'cont_001',
        field: 'taxOffice',
        value: '1301',
      }, ctx);
      expect(result.success).toBe(true);
    });
  });
});
