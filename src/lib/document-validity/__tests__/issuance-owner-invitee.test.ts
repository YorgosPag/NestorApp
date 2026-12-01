/**
 * ADR-945 Δ4β — άγκυρες του **επαγγελματία του ιδιώτη** (`invitee`) στη ΜΙΑ μηχανή:
 * - ο ιδιώτης προτείνει τον δικό του επαγγελματία ⇒ `proposed` (κανένα μήνυμα πλατφόρμας: δεν έχει εισερχόμενα)·
 * - ο ιδιώτης στέλνει **μόνο** σύνδεσμο email, **μόνο** στον δικό του επαγγελματία·
 * - ο επαγγελματίας απαντά/προσφέρει με τον σύνδεσμο (ίδιος actor `link`), ο ιδιώτης εγκρίνει ο ίδιος (`owner-self`)·
 * - το γραφείο δεν ονομάζει ποτέ `invitee`, ο ιδιώτης ποτέ επαφή (η άγκυρα του Φ3α μένει)·
 * - η κατάταξη προτείνει πρώτο τον ίδιο επαγγελματία στην επόμενη λήξη, χωριστά ανά είδος καλούντα.
 */

import {
  issuanceStageOf,
  reduceIssuance,
  type IssuanceAction,
  type IssuanceActor,
  type IssuanceAssignmentRecord,
} from '@/lib/document-validity/issuance-assignment';
import { rankIssuanceCandidates, rankIssuanceProfessionals, type IssuanceRosterEntry } from '@/lib/document-validity/issuance-candidates';
import { professionalKeyOf, professionalReferenceOf, type IssuanceProfessional } from '@/lib/document-validity/issuance-professional';
import type { QuoteTerms } from '@/lib/document-validity/issuance-quote';
import { professionalSchema } from '@/services/document-registry/issuance-assignment-schema';

const NOW = '2026-12-01T09:00:00.000Z';
const OWNER: IssuanceActor = { kind: 'owner', uid: 'uid_private', nowIso: NOW };
const OFFICE: IssuanceActor = { kind: 'office', uid: 'uid_agent', nowIso: NOW };
const LINK: IssuanceActor = { kind: 'link', invitationId: 'inv_1', verifiedBy: 'link', nowIso: NOW };
const INSPECTOR = { qualification: 'energy-inspector-registered', registryNumber: null } as const;
const MINE: IssuanceProfessional = { kind: 'invitee', inviteeId: 'opro_1' };
const PROPOSE_MINE: IssuanceAction = { kind: 'propose', professional: MINE, credential: INSPECTOR };
const PROPOSE_SHOWCASE: IssuanceAction = { kind: 'propose', professional: { kind: 'workspace', companyId: 'comp_pro' }, credential: INSPECTOR };
const PROPOSE_CONTACT: IssuanceAction = { kind: 'propose', professional: { kind: 'contact', contactId: 'cont_pro' }, credential: INSPECTOR };
const LINK_NOTIFY: IssuanceAction = { kind: 'notify', channel: 'email', invitationId: 'inv_1', note: null, verification: 'link' };
const PHONE_NOTIFY: IssuanceAction = { kind: 'notify', channel: 'phone', invitationId: null, note: null, verification: null };
const BARE_EMAIL_NOTIFY: IssuanceAction = { kind: 'notify', channel: 'email', invitationId: null, note: null, verification: null };
const TERMS: QuoteTerms = {
  basis: 'firm', amountMinor: 12_000, vatRatePercent: 24, vatIncluded: false,
  validUntil: '2026-12-31', scope: ['issuance', 'registration'], note: null, deliveryBusinessDays: 5, advance: null,
};
const QUOTE: IssuanceAction = { kind: 'quote', terms: TERMS };
const OWNER_APPROVES: IssuanceAction = {
  kind: 'decide', outcome: 'approved', channel: null, note: null, ownerContactId: null, quoteRevision: 1, ownerAttestation: null,
};

function step(record: IssuanceAssignmentRecord | null, action: IssuanceAction, actor: IssuanceActor): IssuanceAssignmentRecord {
  const reduced = reduceIssuance('energy-certificate', record, null, action, actor);
  if (!reduced.ok) throw new Error(`${action.kind}: ${reduced.refusal}`);
  return reduced.record;
}

function refusalOf(record: IssuanceAssignmentRecord | null, action: IssuanceAction, actor: IssuanceActor): string | null {
  const reduced = reduceIssuance('energy-certificate', record, null, action, actor);
  return reduced.ok ? null : reduced.refusal;
}

const proposedMine = (): IssuanceAssignmentRecord => step(null, PROPOSE_MINE, OWNER);
const sentMine = (): IssuanceAssignmentRecord => step(proposedMine(), LINK_NOTIFY, OWNER);

describe('ADR-945 Δ4β — ο ιδιώτης φέρνει τον δικό του επαγγελματία', () => {
  it('πρόταση ⇒ `proposed`, ΧΩΡΙΣ μήνυμα πλατφόρμας (ο επαγγελματίας του δεν έχει εισερχόμενα)', () => {
    const record = proposedMine();
    expect(issuanceStageOf(record)).toBe('proposed');
    expect(record.notice).toBeNull();
    expect(record.professional).toEqual(MINE);
  });

  it('σύνδεσμος email από τον ιδιώτη ⇒ `sent`, με το `invitationId` του συνδέσμου', () => {
    const record = sentMine();
    expect(issuanceStageOf(record)).toBe('sent');
    expect(record.notice).toMatchObject({ channel: 'email', invitationId: 'inv_1', byUid: 'uid_private', verification: 'link' });
  });

  it('η ίδια πρόταση ξανά ⇒ ιδεμποτής (`changed: false`)', () => {
    const again = reduceIssuance('energy-certificate', proposedMine(), null, PROPOSE_MINE, OWNER);
    expect(again).toMatchObject({ ok: true, changed: false });
  });

  it('ολόκληρη η ροή: σύνδεσμος → προσφορά με τον σύνδεσμο → έγκριση από τον ίδιο τον ιδιώτη (`owner-self`)', () => {
    const quoted = step(sentMine(), QUOTE, LINK);
    expect(issuanceStageOf(quoted)).toBe('quoted');
    const approved = step(quoted, OWNER_APPROVES, OWNER);
    expect(approved.decision).toMatchObject({ outcome: 'approved', basis: 'owner-self', uid: 'uid_private' });
  });

  it('🔴 «τον πήρα τηλέφωνο» ή email ΧΩΡΙΣ σύνδεσμο ⇒ `actor-refused` (θα πάγωνε στο `sent`: κανείς δεν καταγράφει απάντηση)', () => {
    expect(refusalOf(proposedMine(), PHONE_NOTIFY, OWNER)).toBe('actor-refused');
    expect(refusalOf(proposedMine(), BARE_EMAIL_NOTIFY, OWNER)).toBe('actor-refused');
  });
});

describe('ADR-945 Δ4β — ποιος ονομάζει ποιον, ποιος ειδοποιεί ποιον', () => {
  it('🔴 ο ιδιώτης ΔΕΝ προσκαλεί επαφή — η άγκυρα του Φ3α μένει', () => {
    expect(refusalOf(null, PROPOSE_CONTACT, OWNER)).toBe('actor-refused');
  });

  it('🔴 το γραφείο ΔΕΝ ονομάζει «επαγγελματία του ιδιώτη»', () => {
    expect(refusalOf(null, PROPOSE_MINE, OFFICE)).toBe('actor-refused');
  });

  it('🔴 ο ιδιώτης ΔΕΝ στέλνει σύνδεσμο σε βιτρίνα (την ειδοποιεί ήδη η πλατφόρμα)', () => {
    const showcase = step(null, PROPOSE_SHOWCASE, OWNER);
    expect(refusalOf(showcase, LINK_NOTIFY, OWNER)).toBe('actor-refused');
  });

  it('η ροή του γραφείου μένει ίδια: πρόταση επαφής + ενημέρωση χωρίς σύνδεσμο', () => {
    const proposed = step(null, PROPOSE_CONTACT, OFFICE);
    expect(issuanceStageOf(step(proposed, PHONE_NOTIFY, OFFICE))).toBe('sent');
  });
});

describe('ADR-945 Δ4β — το σύνορο του δίσκου και το κλειδί', () => {
  it('το σχήμα δέχεται `invitee` και απορρίπτει κενό `inviteeId`', () => {
    expect(professionalSchema.parse(MINE)).toEqual(MINE);
    expect(professionalSchema.safeParse({ kind: 'invitee', inviteeId: '' }).success).toBe(false);
  });

  it('κλειδί με πρόθεμα: ίδιο id σε άλλο είδος ΔΕΝ συμπίπτει', () => {
    expect(professionalKeyOf(MINE)).toBe('invitee:opro_1');
    expect(professionalKeyOf({ kind: 'contact', contactId: 'opro_1' })).not.toBe(professionalKeyOf(MINE));
    expect(professionalReferenceOf(MINE)).toBe('invitee:opro_1');
  });
});

describe('ADR-945 Δ4β — στην επόμενη λήξη προτείνεται πρώτος', () => {
  // Πραγματικές ροές μέσα από τον ΙΔΙΟ μειωτή — κανένα χειροποίητο ρεκόρ.
  const OFFICE_APPROVES: IssuanceAction = {
    kind: 'decide', outcome: 'approved', channel: 'phone', note: null, ownerContactId: 'cont_lead', quoteRevision: 1, ownerAttestation: null,
  };
  const approvedMine = (): IssuanceAssignmentRecord => step(step(sentMine(), QUOTE, LINK), OWNER_APPROVES, OWNER);
  const approvedContact = (): IssuanceAssignmentRecord =>
    step(step(step(step(null, PROPOSE_CONTACT, OFFICE), PHONE_NOTIFY, OFFICE), QUOTE, OFFICE), OFFICE_APPROVES, OFFICE);
  const entry = (record: IssuanceAssignmentRecord, proposedAt: string): IssuanceRosterEntry =>
    ({ propertyId: 'p_old', documentKind: 'energy-certificate', record: { ...record, proposedAt } });
  const roster: readonly IssuanceRosterEntry[] = [
    entry(approvedMine(), '2025-01-10T00:00:00.000Z'),
    entry(approvedContact(), '2025-02-10T00:00:00.000Z'),
  ];

  it('ο ιδιώτης βλέπει τον δικό του επαγγελματία, με το προσόν που ήδη δηλώθηκε', () => {
    const ranked = rankIssuanceProfessionals(roster, {
      kind: 'energy-certificate', propertyId: 'p_new', exclude: null, accepts: (p) => p.kind === 'invitee',
    });
    expect(ranked).toEqual([{
      professional: MINE,
      reasons: [{ kind: 'previously-assigned', count: 1, lastAt: '2025-01-10T00:00:00.000Z' }],
      credential: INSPECTOR,
    }]);
  });

  it('όποιος μόλις αρνήθηκε εξαιρείται', () => {
    expect(rankIssuanceProfessionals(roster, {
      kind: 'energy-certificate', propertyId: 'p_new', exclude: MINE, accepts: (p) => p.kind === 'invitee',
    })).toEqual([]);
  });

  it('το γραφείο βλέπει ΜΟΝΟ επαφές — αμετάβλητο σχήμα §27', () => {
    expect(rankIssuanceCandidates(roster, { kind: 'energy-certificate', propertyId: 'p_new', excludeContactId: null }))
      .toEqual([{ contactId: 'cont_pro', reasons: [{ kind: 'previously-assigned', count: 1, lastAt: '2025-02-10T00:00:00.000Z' }], credential: INSPECTOR }]);
  });
});
