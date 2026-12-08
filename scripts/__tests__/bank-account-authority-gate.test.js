/**
 * @fileoverview Άγκυρες του CHECK 3.121 — ο ένας γραφέας των τραπεζικών λογαριασμών (ADR-963 §4.6).
 *
 * Κάθε κριτήριο δοκιμάζεται ΚΑΙ στο «πυροδοτεί» ΚΑΙ στο «σιωπά» — πύλη που δεν μπορεί να κοκκινίσει είναι σχόλιο
 * (ADR-587 §6.1). Και η καλωδίωση μετριέται στο ΠΡΑΓΜΑΤΙΚΟ δέντρο.
 */

'use strict';

const gate = require('../check-bank-account-authority');
const { sourceFileOf } = require('../lib/write-authority/ast');

function findingsOf(code, rel = 'src/services/rogue.ts') {
  return gate.findingsIn(sourceFileOf(rel, code), rel).map((f) => f.state);
}

function memoryInput(files) {
  return { read: (rel) => (rel in files ? files[rel] : null), exists: (rel) => rel in files };
}

const CLOSED_RULES = `
    match /contacts/{contactId} {
      allow read: if isAuthenticated();
      match /bank_accounts/{accountId} {
        function canAccessParentContact() { return isAuthenticated(); }
        allow read: if canAccessParentContact();
        // allow create: if true;  ← σχόλιο, όχι κανόνας
        allow create, update, delete: if false;
      }
    }
    match /accounting_bank_accounts/{docId} {
      allow read:   if canReadAccounting(resource.data.companyId);
      allow create, update, delete: if false;
    }
    match /accounting_fixed_assets/{docId} {
      allow create: if canCreateAccounting();
    }`;
const MCP = "const WRITE_ALLOWED_COLLECTIONS = new Set([\n  'contacts',\n  // 'bank_accounts' σε σχόλιο\n]);";
const AI = 'export const ALLOWED_WRITE_COLLECTIONS = new Set([\n  COLLECTIONS.CONTACTS,\n]);';
const HEALTHY_TREE = {
  [gate.IDENTITY_STAGES]: 'tx.create(ref, doc);',
  [gate.IDENTITY_WRITER]: 'await db.runTransaction(async (tx) => {});',
  [gate.ROLE_WRITER]: 'tx.set(ref, role);',
  [gate.RULES_FILE]: CLOSED_RULES,
  'mcp-server/src/security/access-control.ts': MCP,
  [gate.AI_EXECUTOR]: AI,
};
const wiringOf = (overrides) => gate.wiringFindings('/', memoryInput({ ...HEALTHY_TREE, ...overrides })).map((f) => f.state);

describe('Κ1 — οι σταθερές ΜΟΝΟ στους δηλωμένους κατόχους', () => {
  it('⛔ ρόλος/ταυτότητα έξω από τους κατόχους (και ως ανάγνωση)', () => {
    expect(findingsOf('db.collection(COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS).doc(id).update({ isDefaultForInvoices: true });'))
      .toEqual([gate.STATES.CONSTANT_OUTSIDE]);
    expect(findingsOf('ref.collection(SUBCOLLECTIONS.BANK_ACCOUNTS).doc(id).update({ isPrimary: true });'))
      .toEqual([gate.STATES.CONSTANT_OUTSIDE]);
  });

  it('✅ γραφείς και δηλωμένοι αναγνώστες', () => {
    expect(findingsOf('db.collection(COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS)', gate.ROLE_WRITER)).toEqual([gate.STATES.OWNER]);
    expect(findingsOf('x.collection(SUBCOLLECTIONS.BANK_ACCOUNTS)', gate.IDENTITY_STAGES)).toEqual([gate.STATES.OWNER]);
    expect(findingsOf('const c = SUBCOLLECTIONS.BANK_ACCOUNTS;', 'src/services/banking/BankAccountsService.ts'))
      .toEqual([gate.STATES.OWNER]);
  });

  it('✅ ο αναγνώστης της ΜΙΑΣ σταθεράς ΔΕΝ δικαιούται την άλλη', () => {
    expect(findingsOf('const c = COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS;', 'src/services/banking/BankAccountsService.ts'))
      .toEqual([gate.STATES.CONSTANT_OUTSIDE]);
  });

  it('✅ η διαδρομή API με το ίδιο όνομα ΔΕΝ είναι συλλογή · σχόλιο δεν είναι χρήση', () => {
    expect(findingsOf('apiClient.get(API_ROUTES.ACCOUNTING.BANK_ACCOUNTS.LIST);')).toEqual([]);
    expect(findingsOf('// COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS γράφεται μόνο στον ρόλο\nconst x = 1;')).toEqual([]);
  });
});

describe('Κ2 — η διαδρομή γραμμένη με το χέρι', () => {
  it("⛔ `collection('accounting_bank_accounts')` · διαδρομή `contacts/x/bank_accounts`", () => {
    expect(findingsOf("db.collection('accounting_bank_accounts').doc(id).set(data);")).toEqual([gate.STATES.LITERAL_PATH]);
    expect(findingsOf("db.doc(`contacts/${id}/bank_accounts/${acc}`);")).toEqual([]);
    expect(findingsOf("db.doc('contacts/c1/bank_accounts/a1').delete();")).toEqual([gate.STATES.LITERAL_PATH]);
  });

  it('✅ όνομα πεδίου ιστορικού / ετικέτα audit δεν είναι διαδρομή', () => {
    expect(findingsOf("changes.push({ field: 'bank_accounts', oldValue, newValue });")).toEqual([]);
    expect(findingsOf("await auditWrite(ctx, 'bank_accounts', id, 'create', {});")).toEqual([]);
  });
});

describe('Κ3 — εξαίρεση ΜΟΝΟ με λόγο', () => {
  const write = "db.collection('accounting_bank_accounts').doc(id).set(data);";
  it('✅ με λόγο · ⛔ χωρίς', () => {
    expect(findingsOf(`// bank-account-authority-exempt: μεταφορά ADR-963 §6, μίας χρήσης\n${write}`)).toEqual([gate.STATES.EXEMPT]);
    expect(findingsOf(`// bank-account-authority-exempt:\n${write}`)).toEqual([gate.STATES.EXEMPT_NO_REASON]);
  });
});

describe('Κ4 + Κ5 — καλωδίωση και πόρτες', () => {
  it('✅ υγιές δέντρο ⇒ κανένα εύρημα (σχόλια δεν ανοίγουν πόρτα, γειτονικό μπλοκ δεν μετρά)', () => {
    expect(wiringOf({})).toEqual([]);
  });

  it('⛔ γραφέας χωρίς την απόδειξή του · δηλωμένο αρχείο που λείπει', () => {
    expect(wiringOf({ [gate.IDENTITY_WRITER]: 'await ref.update({});' })).toEqual([gate.STATES.OWNER_UNPROVEN]);
    const missing = { ...HEALTHY_TREE };
    delete missing[gate.ROLE_WRITER];
    expect(gate.wiringFindings('/', memoryInput(missing)).map((f) => f.state)).toEqual([gate.STATES.SOURCE_DRIFT]);
  });

  it('⛔ κανόνες: ο browser γράφει ταυτότητα ή ρόλο', () => {
    const identityOpen = CLOSED_RULES.replace(
      'allow create, update, delete: if false;\n      }', 'allow update: if canAccessParentContact();\n      }');
    expect(wiringOf({ [gate.RULES_FILE]: identityOpen })).toEqual([gate.STATES.OUTSIDE]);
    const roleOpen = CLOSED_RULES.replace(
      'allow create, update, delete: if false;\n    }\n    match /accounting_fixed', 'allow create: if canCreateAccounting();\n    }\n    match /accounting_fixed');
    expect(wiringOf({ [gate.RULES_FILE]: roleOpen })).toEqual([gate.STATES.OUTSIDE]);
  });

  it('⛔ κανόνες χωρίς μπλοκ ⇒ δεν κρίνει στα τυφλά', () => {
    expect(wiringOf({ [gate.RULES_FILE]: 'match /other/{id} {}' })).toEqual([gate.STATES.SOURCE_DRIFT, gate.STATES.SOURCE_DRIFT]);
  });

  it('⛔ MCP και AI γράφουν λογαριασμούς απευθείας', () => {
    expect(wiringOf({ 'mcp-server/src/security/access-control.ts': MCP.replace("'contacts',", "'contacts',\n  'accounting_bank_accounts',") }))
      .toEqual([gate.STATES.OUTSIDE]);
    expect(wiringOf({ [gate.AI_EXECUTOR]: AI.replace('COLLECTIONS.CONTACTS,', 'COLLECTIONS.CONTACTS,\n  COLLECTIONS.ACCOUNTING_BANK_ACCOUNTS,') }))
      .toEqual([gate.STATES.OUTSIDE]);
  });
});

describe('Το ΠΡΑΓΜΑΤΙΚΟ δέντρο', () => {
  it('πράσινο — και ο σαρωτής ΕΙΔΕ τους γραφείς (αλλιώς το «0» σημαίνει «δεν κοίταξα»)', () => {
    const { findings } = gate.measure();
    expect(findings.filter((f) => gate.BLOCKING.includes(f.state))).toEqual([]);
    const owners = new Set(findings.filter((f) => f.state === gate.STATES.OWNER).map((f) => f.file));
    expect(owners.has(gate.ROLE_WRITER)).toBe(true);
    expect(owners.has(gate.IDENTITY_STAGES)).toBe(true);
  });
});
