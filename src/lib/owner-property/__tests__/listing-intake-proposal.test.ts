/**
 * ADR-960 Φ1 — άγκυρες της πρότασης «Δώσε μας ό,τι έχεις».
 * Κάθε test ονομάζει τον κανόνα του ADR που φυλάει (Α2 · Α3 · Α5 · Α7).
 */

import { floorRefKey } from '@/lib/floor/floor-ref';
import {
  acceptedIntakePatchOf,
  fillableIntakeFieldsOf,
  intakeAcceptanceEffectsOf,
  listingIntakeProposalOf,
} from '@/lib/owner-property/listing-intake-merge';
import {
  LISTING_INTAKE_FIELDS,
  type IntakeCandidate,
} from '@/lib/owner-property/listing-intake-proposal';
import {
  EMPTY_OWNER_PROPERTY_FORM,
  type OwnerPropertyFormValues,
} from '@/lib/owner-property/owner-property-form-values';

const TEXT = { kind: 'text' } as const;
const VOICE = { kind: 'voice' } as const;
const PEA_DOC = { kind: 'document', fileId: 'file_pea' } as const;
const PHOTO = { kind: 'photo', fileId: 'file_photo_3' } as const;

function area(value: number, source: IntakeCandidate['source'], confidence = 0.9): IntakeCandidate {
  return { field: 'areaSqm', value, source, confidence, evidence: null };
}

function formOf(current: Partial<OwnerPropertyFormValues> = {}): OwnerPropertyFormValues {
  return { ...EMPTY_OWNER_PROPERTY_FORM, ...current };
}

function proposalFor(candidates: readonly IntakeCandidate[], current: Partial<OwnerPropertyFormValues> = {}) {
  return listingIntakeProposalOf({ candidates, current: formOf(current), peaFileIds: [] });
}

describe('ADR-960 Α2 — το AI δεν σβήνει δήλωση ανθρώπου', () => {
  it('ο άνθρωπος έγραψε 90, το κείμενο λέει 95 ⇒ conflicts-with-you, και η «αποδοχή όλων» δεν το αγγίζει', () => {
    const proposal = proposalFor([area(95, TEXT)], { areaSqm: 90 });
    expect(proposal.fields.areaSqm?.status).toBe('conflicts-with-you');
    expect(proposal.fields.areaSqm?.current).toBe(90);
    expect(fillableIntakeFieldsOf(proposal)).not.toContain('areaSqm');
    expect(acceptedIntakePatchOf(proposal, fillableIntakeFieldsOf(proposal), formOf({ areaSqm: 90 }))).toEqual({});
  });

  it('μόνο ρητό πάτημα στο συγκεκριμένο πεδίο περνά την πρόταση πάνω από τον άνθρωπο', () => {
    const proposal = proposalFor([area(95, TEXT)], { areaSqm: 90 });
    expect(acceptedIntakePatchOf(proposal, ['areaSqm'], formOf({ areaSqm: 90 }))).toEqual({ areaSqm: 95 });
  });

  it('κενό πεδίο ⇒ fill, και μπαίνει στην «αποδοχή όλων»', () => {
    const proposal = proposalFor([area(95, TEXT)]);
    expect(proposal.fields.areaSqm?.status).toBe('fill');
    expect(acceptedIntakePatchOf(proposal, fillableIntakeFieldsOf(proposal), formOf())).toEqual({ areaSqm: 95 });
  });

  it('ίδια τιμή ⇒ matches, και η αποδοχή δεν αλλάζει τίποτα', () => {
    const proposal = proposalFor([area(95, TEXT)], { areaSqm: '95' });
    expect(proposal.fields.areaSqm?.status).toBe('matches');
    expect(acceptedIntakePatchOf(proposal, ['areaSqm'], formOf({ areaSqm: '95' }))).toEqual({});
  });
});

describe('ADR-960 Α7 — έγγραφα > φωτογραφίες > κείμενο, και η διαφωνία φαίνεται', () => {
  it('ΠΕΑ 82 έναντι κειμένου 95 ⇒ προτείνεται το έγγραφο, με ΟΡΑΤΗ τη διαφωνία και τις δύο πηγές', () => {
    const proposal = proposalFor([area(95, TEXT, 0.99), area(82, PEA_DOC, 0.6)]);
    const field = proposal.fields.areaSqm;
    expect(field?.suggested.value).toBe(82);
    expect(field?.suggested.candidate.source).toEqual(PEA_DOC);
    expect(field?.sourcesDisagree).toBe(true);
    expect(field?.candidates.map((judged) => judged.value)).toEqual([82, 95]);
  });

  it('η φωτογραφία νικά το κείμενο· κείμενο και φωνή ισοβαθμούν και κρίνει η βεβαιότητα', () => {
    expect(proposalFor([area(95, TEXT), area(88, PHOTO)]).fields.areaSqm?.suggested.value).toBe(88);
    expect(proposalFor([area(95, TEXT, 0.5), area(97, VOICE, 0.8)]).fields.areaSqm?.suggested.value).toBe(97);
  });

  it('συμφωνούσες πηγές ⇒ καμία διαφωνία', () => {
    expect(proposalFor([area(95, TEXT), area(95, PEA_DOC)]).fields.areaSqm?.sourcesDisagree).toBe(false);
  });

  it('ντετερμινισμός: ίδια είσοδος σε άλλη σειρά ⇒ ίδια πρόταση', () => {
    const candidates = [area(95, TEXT, 0.7), area(97, VOICE, 0.7), area(82, PEA_DOC, 0.6), area(88, PHOTO, 0.9)];
    expect(proposalFor([...candidates].reverse())).toEqual(proposalFor(candidates));
  });
});

describe('ADR-960 — ο κριτής είναι η πύλη γραφής, όχι δεύτερος έλεγχος', () => {
  it('μη θετικό εμβαδόν, αρνητικά υπνοδωμάτια, μηδενική τιμή ⇒ δεν προτείνονται ποτέ', () => {
    const proposal = proposalFor([
      area(-5, TEXT),
      area(0, PHOTO),
      { field: 'bedrooms', value: -1, source: TEXT, confidence: 0.9, evidence: null },
      { field: 'askingPrice', value: 0, source: TEXT, confidence: 0.9, evidence: null },
    ]);
    expect(proposal.fields).toEqual({});
  });

  it('άγνωστο είδος ακινήτου ⇒ πέφτει· γνωστό ⇒ προτείνεται', () => {
    const typeOf = (value: string) =>
      proposalFor([{ field: 'type', value, source: TEXT, confidence: 0.9, evidence: null }]).fields.type;
    expect(typeOf('διαστημόπλοιο')).toBeUndefined();
    expect(typeOf('apartment')?.suggested.value).toBe('apartment');
  });

  it('όροφος σε οικόπεδο ⇒ πέφτει (η γη δεν έχει όροφο)', () => {
    const floor = { field: 'floorLevel', value: floorRefKey({ number: 2, kind: 'standard' }), source: TEXT, confidence: 0.9, evidence: null } as const;
    expect(proposalFor([floor]).fields.floorLevel?.status).toBe('fill');
    expect(proposalFor([floor], { type: 'plot' }).fields.floorLevel).toBeUndefined();
  });

  it('βεβαιότητα εκτός 0..1 ⇒ η υποψήφια απορρίπτεται', () => {
    expect(proposalFor([area(95, TEXT, 1.5)]).fields.areaSqm).toBeUndefined();
    expect(proposalFor([area(95, TEXT, Number.NaN)]).fields.areaSqm).toBeUndefined();
  });

  it('οι διαθέσεις συγκρίνονται ως σύνολο', () => {
    const proposal = proposalFor(
      [{ field: 'offerKinds', value: ['leaseOut', 'sell'], source: TEXT, confidence: 0.9, evidence: null }],
      { offerKinds: ['sell', 'leaseOut'] },
    );
    expect(proposal.fields.offerKinds?.status).toBe('matches');
  });
});

describe('ADR-960 Φ3 — οι συνέπειες της αποδοχής φαίνονται και εφαρμόζονται μαζί', () => {
  const price = { field: 'askingPrice', value: 280000, source: TEXT, confidence: 0.9, evidence: null } as const;

  it('τιμή πώλησης χωρίς τσεκαρισμένη «Πώληση» ⇒ η διάθεση επιλέγεται ΜΑΖΙ, ως ένωση με ό,τι υπάρχει', () => {
    const form = formOf({ offerKinds: ['leaseOut'] });
    const proposal = listingIntakeProposalOf({ candidates: [price], current: form, peaFileIds: [] });
    expect(acceptedIntakePatchOf(proposal, ['askingPrice'], form)).toEqual({
      askingPrice: 280000,
      offerKinds: ['leaseOut', 'sell'],
    });
    expect(intakeAcceptanceEffectsOf(proposal, ['askingPrice'], form).addedOfferKinds).toEqual(['sell']);
  });

  it('η διάθεση ήδη τσεκαρισμένη ⇒ καμία επιπλέον αλλαγή', () => {
    const proposal = proposalFor([price], { offerKinds: ['sell'] });
    expect(acceptedIntakePatchOf(proposal, ['askingPrice'], formOf({ offerKinds: ['sell'] }))).toEqual({ askingPrice: 280000 });
    expect(intakeAcceptanceEffectsOf(proposal, ['askingPrice'], formOf({ offerKinds: ['sell'] })).addedOfferKinds).toEqual([]);
  });

  it('το κείμενο θέσης αλλάζει ⇒ το παλιό σημείο σβήνεται και η θέση δηλώνεται — ποτέ σημείο από όνομα (Α5)', () => {
    const pinned = { placeAnswer: 'declined', placeQuery: '', placePoint: { lat: 37.98, lng: 23.73 }, placeAccuracy: 'exact', placeAreaId: 'area_1' } as const;
    const query = { field: 'placeQuery', value: 'Αμπελόκηποι, Αθήνα', source: TEXT, confidence: 0.6, evidence: null } as const;
    const form = formOf({ ...pinned, placePoint: { ...pinned.placePoint } });
    const proposal = listingIntakeProposalOf({ candidates: [query], current: form, peaFileIds: [] });
    expect(acceptedIntakePatchOf(proposal, ['placeQuery'], form)).toEqual({
      placeQuery: 'Αμπελόκηποι, Αθήνα',
      placeAnswer: 'declared',
      placePoint: null,
      placeAccuracy: null,
      placeAreaId: null,
    });
    expect(intakeAcceptanceEffectsOf(proposal, ['placeQuery'], form).clearsPlacePoint).toBe(true);
  });
});

describe('ADR-960 Α3 + Α5 — τι ΔΕΝ προτείνεται ποτέ', () => {
  it('η λίστα πεδίων δεν περιέχει ΠΕΑ ούτε σημείο/δεσμό χάρτη', () => {
    const fields: readonly string[] = LISTING_INTAKE_FIELDS;
    for (const forbidden of ['energy', 'placePoint', 'placeRef', 'placeAreaId', 'placeAccuracy']) {
      expect(fields).not.toContain(forbidden);
    }
  });

  it('τα ΠΕΑ δρομολογούνται στην υπάρχουσα εισαγωγή — χωρίς διπλά, ταξινομημένα', () => {
    const proposal = listingIntakeProposalOf({
      candidates: [],
      current: EMPTY_OWNER_PROPERTY_FORM,
      peaFileIds: ['file_b', 'file_a', 'file_b'],
    });
    expect(proposal.peaFileIds).toEqual(['file_a', 'file_b']);
    expect(proposal.fields).toEqual({});
  });
});
