/**
 * @jest-environment node
 *
 * @fileoverview **Η ΜΠΑΓΙΑΤΙΚΗ ΟΘΟΝΗ ΔΕΝ ΞΑΝΑΓΡΑΦΕΙ ΠΟΤΕ ΣΙΩΠΗΛΑ** — μάσκα πεδίων προφίλ
 *   (ADR-841 §7 Α23 Φ3.2 Γ3 · ADR-964: η μάσκα καλύπτει ΜΟΝΟ τον ρόλο).
 * @related subapps/accounting/services/setup/company-profile-field-mask.ts
 *
 * Σενάρια: Figma (ανά ιδιότητα) · AIP-134 (μάσκα, `*`) · AIP-161 (άγνωστο πεδίο) · Stripe (ό,τι δεν
 * στάλθηκε μένει) · Protobuf `oneof` (η νέα μορφή σβήνει τα πεδία της παλιάς) · ADR-964 (πεδίο
 * ταυτότητας ⇒ άρνηση με όνομα).
 */

import type { CompanyProfile, CompanySetupInput } from '../../../types/company';
import {
  COMPANY_PROFILE_FIELDS,
  changedProfileFields,
  mergeProfileFields,
  parseProfileFieldMask,
  setupInputOf,
} from '../company-profile-field-mask';

const COMMON = {
  profession: 'Κατασκευές',
  bookCategory: 'simplified',
  vatRegime: 'normal',
  vatExemptionCategory: null,
  fiscalYearEnd: 12,
  businessStart: null,
  currency: 'EUR',
  invoiceSeries: [],
} as const;

/** Ταυτότητα της επαφής, όπως τη συνθέτει η ανάγνωση (ADR-964) — ΠΟΤΕ μέρος του `CompanySetupInput`. */
const IDENTITY = {
  businessName: 'ΠΑΓΩΝΗΣ Ο.Ε.',
  vatNumber: '123456789',
  taxOffice: 'Δ.Ο.Υ. Θεσσαλονίκης',
  gemiNumber: '001234567000',
  address: 'Σαμοθράκης 16',
  city: 'Θεσσαλονίκη',
  postalCode: '54248',
  phone: '2310000000',
  mobile: null,
  email: null,
  website: null,
  mainKad: { code: '41.20', description: 'Κατασκευή κτιρίων', type: 'primary', activeFrom: '2020-01-01' },
  secondaryKads: [],
  identitySource: 'contact',
  selfContactId: 'cont_1',
} as const;

const PARTNER = { partnerId: 'p1', fullName: 'Γιώργος', profitSharePercent: 100 };
const SHAREHOLDER = { shareholderId: 's1', fullName: 'Γιώργος', dividendSharePercent: 100 };

function oe(overrides: Record<string, unknown> = {}): CompanySetupInput {
  return { ...COMMON, entityType: 'oe', partners: [PARTNER], ...overrides } as unknown as CompanySetupInput;
}

function ae(overrides: Record<string, unknown> = {}): CompanySetupInput {
  return {
    ...COMMON, entityType: 'ae', bookCategory: 'double_entry',
    shareholders: [SHAREHOLDER], shareCapital: 25000, ...overrides,
  } as unknown as CompanySetupInput;
}

function stored(input: CompanySetupInput): CompanyProfile {
  return { ...input, companyId: 'comp_1', createdAt: '2020-01-01T00:00:00.000Z', updatedAt: '2026-09-01T00:00:00.000Z' } as unknown as CompanyProfile;
}

/** Το προφίλ όπως το βλέπει η οθόνη: ρόλος ⨝ ταυτότητα της επαφής. */
function composed(input: CompanySetupInput): CompanyProfile {
  return { ...stored(input), ...IDENTITY } as unknown as CompanyProfile;
}

const asRecord = (value: unknown): Record<string, unknown> => value as Record<string, unknown>;

describe('Α — changedProfileFields: μόνο ό,τι άλλαξε ο άνθρωπος', () => {
  it('🔴 Α1 — άλλαξε μόνο το νόμισμα ⇒ `["currency"]`', () => {
    expect(changedProfileFields(stored(oe()), oe({ currency: 'USD' }))).toEqual(['currency']);
  });

  it('🔑 Α2 — ίδιο περιεχόμενο σε ΝΕΑ αντικείμενα (εταίροι) ⇒ καμία αλλαγή (βαθιά ισότητα)', () => {
    expect(changedProfileFields(stored(oe()), oe({ partners: [{ ...PARTNER }] }))).toEqual([]);
  });

  it('🔑 Α3 — παλιό έγγραφο ΧΩΡΙΣ `businessStart`, φόρμα με `businessStart: null` ⇒ ίδιο πράγμα', () => {
    const { businessStart: _omit, ...legacy } = asRecord(stored(oe()));
    expect(changedProfileFields(legacy as unknown as CompanyProfile, oe())).toEqual([]);
  });

  it('🔑 Α4 — χωρίς βάση (πρώτη ρύθμιση) ⇒ κάθε πεδίο με τιμή', () => {
    expect(changedProfileFields(null, oe())).toEqual(expect.arrayContaining(['profession', 'partners', 'entityType']));
  });

  it('🔑 Α5 — η ταυτότητα του συντεθειμένου προφίλ ΔΕΝ είναι ποτέ «αλλαγή» (δεν είναι πεδίο προφίλ)', () => {
    expect(changedProfileFields(composed(oe()), oe())).toEqual([]);
  });
});

describe('Β — mergeProfileFields: η μπαγιάτικη οθόνη', () => {
  it('🔴 Β1 — το επάγγελμα άλλαξε στο μεταξύ, η παλιά οθόνη αλλάζει νόμισμα ⇒ το επάγγελμα ΜΕΝΕΙ', () => {
    const disk = stored(oe({ profession: 'Μηχανικός' }));
    const staleScreen = oe({ currency: 'USD' });

    const merged = asRecord(mergeProfileFields(disk, staleScreen, changedProfileFields(stored(oe()), staleScreen)));

    expect(merged.profession).toBe('Μηχανικός');
    expect(merged.currency).toBe('USD');
  });

  it('🔑 Β2 — ο άνθρωπος άλλαξε ο ίδιος το επάγγελμα ⇒ γράφεται (LWW ιδιότητας)', () => {
    const merged = mergeProfileFields(stored(oe({ profession: 'Α' })), oe({ profession: 'Β' }), ['profession']);
    expect(merged.profession).toBe('Β');
  });

  it('🔑 Β3 — χωρίς μάσκα (παλιός πελάτης) ⇒ πλήρης αντικατάσταση · χωρίς αποθηκευμένο ⇒ ολόκληρο', () => {
    const next = oe({ profession: 'Β' });
    expect(mergeProfileFields(stored(oe({ profession: 'Α' })), next, undefined)).toBe(next);
    expect(mergeProfileFields(null, next, ['currency'])).toBe(next);
  });

  it('🔑 Β4 — άδεια μάσκα ⇒ το αποθηκευμένο αυτούσιο (μαζί με `createdAt`/`companyId`)', () => {
    const disk = stored(oe({ profession: 'Α' }));
    expect(mergeProfileFields(disk, oe({ profession: 'Β', currency: 'USD' }), [])).toEqual(disk);
  });

  it('🔴 Β5 — μπαγιάτικοι εταίροι δεν επαναφέρονται όταν άλλαξε μόνο άλλο πεδίο', () => {
    const disk = stored(oe({ partners: [PARTNER, { ...PARTNER, partnerId: 'p2' }] }));
    const merged = asRecord(mergeProfileFields(disk, oe({ fiscalYearEnd: 6 }), ['fiscalYearEnd']));
    expect(merged.partners).toHaveLength(2);
    expect(merged.fiscalYearEnd).toBe(6);
  });

  it('🔑 Β6 — τα ΠΑΛΙΑ πεδία ταυτότητας του εγγράφου ΕΠΙΖΟΥΝ της συγχώνευσης (καμία σιωπηλή διαγραφή)', () => {
    const disk = { ...stored(oe()), businessName: 'ΠΑΛΙΟ ΑΝΤΙΓΡΑΦΟ', gemiNumber: '001' } as unknown as CompanyProfile;
    const merged = asRecord(mergeProfileFields(disk, oe({ currency: 'USD' }), ['currency']));
    expect(merged).toMatchObject({ businessName: 'ΠΑΛΙΟ ΑΝΤΙΓΡΑΦΟ', gemiNumber: '001', currency: 'USD' });
  });
});

describe('Γ — αλλαγή νομικής μορφής (Protobuf `oneof` + Stripe)', () => {
  it('🔴 Γ1 — ΟΕ → ΑΕ: γράφονται μορφή + πεδία ΑΕ, ΣΒΗΝΟΝΤΑΙ οι εταίροι, το μπαγιάτικο επάγγελμα ΔΕΝ γράφεται', () => {
    const disk = stored(oe({ profession: 'ΝΕΟ' }));
    const screen = ae({ profession: 'ΠΑΛΙΟ' });

    const merged = asRecord(mergeProfileFields(disk, screen, ['entityType']));

    expect(merged).toMatchObject({
      entityType: 'ae', bookCategory: 'double_entry',
      shareholders: [SHAREHOLDER], shareCapital: 25000, profession: 'ΝΕΟ', companyId: 'comp_1',
    });
    expect(merged).not.toHaveProperty('partners');
  });

  it('🔴 Γ2 — οθόνη ΠΑΛΙΑΣ μορφής (ΟΕ) ενώ αλλού έγινε ΑΕ ⇒ η μορφή ΜΕΝΕΙ ΑΕ, εταίροι δεν γράφονται', () => {
    const disk = stored(ae());
    const merged = asRecord(mergeProfileFields(disk, oe({ currency: 'USD' }), ['currency', 'partners']));

    expect(merged).toMatchObject({ entityType: 'ae', shareholders: [SHAREHOLDER], currency: 'USD' });
    expect(merged).not.toHaveProperty('partners');
  });

  it('🔑 Γ3 — `entityType` στη μάσκα με ΙΔΙΑ τιμή ⇒ όχι αλλαγή μορφής (τίποτα άλλο δεν γράφεται)', () => {
    const disk = stored(oe({ profession: 'Α', currency: 'EUR' }));
    const merged = asRecord(mergeProfileFields(disk, oe({ profession: 'Β', currency: 'USD' }), ['entityType']));
    expect(merged).toMatchObject({ profession: 'Α', currency: 'EUR' });
  });
});

describe('Δ — parseProfileFieldMask (AIP-134 / AIP-161 / ADR-964)', () => {
  it('🔑 Δ1 — απούσα ⇒ `full` · έγκυρη ⇒ πεδία χωρίς διπλότυπα', () => {
    expect(parseProfileFieldMask(undefined)).toEqual({ kind: 'full' });
    expect(parseProfileFieldMask(['currency', 'currency', 'profession'])).toEqual({ kind: 'fields', fields: ['currency', 'profession'] });
    expect(parseProfileFieldMask([])).toEqual({ kind: 'fields', fields: [] });
  });

  it.each([
    [['companyId'], ['companyId']],
    [['createdAt', 'currency'], ['createdAt']],
    [['toString'], ['toString']],
    [[42], ['42']],
    ['currency', ['string']],
    [null, ['object']],
  ])('🔴 Δ2 — μη έγκυρη μάσκα %p ⇒ `invalid` (ποτέ γραφή αυθαίρετου κλειδιού)', (mask, rejected) => {
    expect(parseProfileFieldMask(mask)).toEqual({ kind: 'invalid', rejected });
  });

  it('🔑 Δ3 — το κλειστό σύνολο καλύπτει κάθε πεδίο ρόλου κάθε μορφής, χωρίς μεταδεδομένα', () => {
    const everyKey = new Set([...Object.keys(oe()), ...Object.keys(ae()), 'efkaCategory', 'members']);
    expect(new Set(COMPANY_PROFILE_FIELDS)).toEqual(everyKey);
  });

  it('🔴 Δ4 — πεδίο ταυτότητας στη μάσκα ⇒ `identity` με το όνομά του (ζει στην επαφή), διπλότυπα συμπτυγμένα', () => {
    expect(parseProfileFieldMask(['businessName', 'currency', 'businessName', 'mainKad'])).toEqual({
      kind: 'identity', rejected: ['businessName', 'mainKad'],
    });
  });

  it('🔑 Δ5 — η ταυτότητα κρίνεται ΠΡΙΝ από το άγνωστο: ο λόγος είναι ο ακριβής', () => {
    expect(parseProfileFieldMask(['createdAt', 'phone'])).toEqual({ kind: 'identity', rejected: ['phone'] });
  });

  it('🔑 Δ6 — κανένα πεδίο ταυτότητας δεν είναι πεδίο προφίλ', () => {
    for (const field of Object.keys(IDENTITY)) expect(COMPANY_PROFILE_FIELDS).not.toContain(field);
  });
});

describe('Ε — setupInputOf: το προφίλ της οθόνης → μόνο ο ρόλος', () => {
  it('🔴 Ε1 — συντεθειμένο προφίλ ⇒ καμία ταυτότητα, κανένα μεταδεδομένο', () => {
    const input = asRecord(setupInputOf(composed(oe())));
    expect(input).toEqual(asRecord(oe()));
    for (const field of [...Object.keys(IDENTITY), 'companyId', 'createdAt', 'updatedAt']) {
      expect(input).not.toHaveProperty(field);
    }
  });

  it('🔑 Ε2 — κρατά μόνο τα πεδία της μορφής (ένα ξεχασμένο `partners` σε ΑΕ δεν ταξιδεύει)', () => {
    const input = asRecord(setupInputOf({ ...composed(ae()), partners: [PARTNER] } as unknown as CompanyProfile));
    expect(input).toMatchObject({ entityType: 'ae', shareholders: [SHAREHOLDER], shareCapital: 25000 });
    expect(input).not.toHaveProperty('partners');
  });

  it('🔑 Ε3 — το αποτέλεσμα δεν έχει ΠΟΤΕ πεδίο που η μάσκα θα αρνιόταν', () => {
    const keys = Object.keys(setupInputOf(composed(oe())));
    expect(parseProfileFieldMask(keys)).toEqual({ kind: 'fields', fields: keys });
  });
});
