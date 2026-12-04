/**
 * @fileoverview 🏆 **Η γραμμή προς το μοντέλο και η επαλήθευση τεκμηρίου** (ADR-960 Φ2) — καθαρά, χωρίς I/O.
 * @related services/listing-intake/listing-intake-wire.ts · services/listing-intake/listing-intake-grounding.ts
 *
 * | Μετάλλαξη | Άγκυρα που κοκκινίζει |
 * |---|---|
 * | πεδίο του λεξιλογίου χωρίς γραμμή στο σχήμα / χειρόγραφο enum ειδών | Σ1 · Σ2 |
 * | πεδίο ΠΕΑ ή σημείου χάρτη στο σχήμα (Α3/Α5) | Σ3 |
 * | ο έλεγχος «υπάρχει το απόσπασμα;» αφαιρείται | Τ1 |
 * | κανονικοποίηση χωρίς τόνους/πεζά/τελικό σίγμα/κενά | Τ2 |
 * | ελάχιστο μήκος αποσπάσματος αφαιρείται | Τ3 |
 * | βεβαιότητα από το μοντέλο αντί υπολογισμένη | Τ4 |
 * | ο τίτλος (σύνθεση) απαιτεί απόσπασμα | Τ5 |
 * | τιμή εκτός μορφής «διορθώνεται» αντί να πέφτει | Α1 · Α2 |
 */

import { PROPERTY_TYPES } from '@/constants/property-types';
import { floorRefKey } from '@/lib/floor/floor-ref';
import { LISTING_INTAKE_FIELDS } from '@/lib/owner-property/listing-intake-proposal';
import { OFFER_KINDS } from '@/types/property-offers';

import {
  GROUNDED_CONFIDENCE,
  groundedIntakeCandidatesOf,
  groundingTextOf,
  isQuoteGroundedIn,
} from '../listing-intake-grounding';
import { listingIntakeJsonSchema, parseListingIntakeAnswers, type ListingIntakeAnswer } from '../listing-intake-wire';

type SchemaNode = { readonly [key: string]: unknown };
const asNode = (value: unknown): SchemaNode => value as SchemaNode;

const SOURCE_TEXT = 'Πουλάω τριάρι 95 τ.μ. στους Αμπελόκηπους, 2ος όροφος, ζητώ 280 χιλ.';
const TEXT_SOURCE = { kind: 'text' } as const;

const answer = (field: ListingIntakeAnswer['field'], value: unknown, quote: string | null, basis: 'stated' | 'implied' = 'stated'): ListingIntakeAnswer =>
  ({ field, value, quote, basis });

describe('Σ — το σχήμα ΠΑΡΑΓΕΤΑΙ από τα λεξιλόγια', () => {
  const schema = asNode(listingIntakeJsonSchema());
  const properties = asNode(schema.properties);

  it('Σ1 — κάθε πεδίο του λεξιλογίου είναι required, και τίποτα άλλο', () => {
    expect([...(schema.required as string[])].sort()).toEqual([...LISTING_INTAKE_FIELDS].sort());
    expect(Object.keys(properties).sort()).toEqual([...LISTING_INTAKE_FIELDS].sort());
    expect(schema.additionalProperties).toBe(false);
  });

  it('Σ2 — είδη και διαθέσεις = ακριβώς τα PROPERTY_TYPES / OFFER_KINDS', () => {
    const valueOf = (field: string) => asNode(asNode(asNode(properties[field]).properties).value);
    const typeEnum = asNode((valueOf('type').anyOf as unknown[])[0]).enum;
    const kindsEnum = asNode(asNode((valueOf('offerKinds').anyOf as unknown[])[0]).items).enum;
    expect(typeEnum).toEqual([...PROPERTY_TYPES]);
    expect(kindsEnum).toEqual([...OFFER_KINDS]);
  });

  it('Σ3 — καμία κλάση ΠΕΑ και κανένα σημείο χάρτη (Α3/Α5): το μοντέλο δεν μπορεί να τα επιστρέψει', () => {
    const keys = Object.keys(properties).join(' ').toLowerCase();
    expect(keys).not.toMatch(/energy|epc|lat|lng|coord|point/);
  });
});

describe('Τ — η επαλήθευση τεκμηρίου', () => {
  it('Τ1 — απόσπασμα που ΔΕΝ υπάρχει στο κείμενο ⇒ η υποψήφια πέφτει (επινοημένη τιμή)', () => {
    const candidates = groundedIntakeCandidatesOf(
      [answer('areaSqm', 95, '95 τ.μ.'), answer('askingPrice', 300000, 'ζητώ 300 χιλ.')],
      SOURCE_TEXT,
      TEXT_SOURCE,
    );
    expect(candidates.map((c) => c.field)).toEqual(['areaSqm']);
  });

  it('Τ1β — απάντηση χωρίς απόσπασμα ⇒ πέφτει', () => {
    expect(groundedIntakeCandidatesOf([answer('areaSqm', 95, null)], SOURCE_TEXT, TEXT_SOURCE)).toEqual([]);
  });

  it('Τ2 — τόνοι, κεφαλαία, τελικό σίγμα και κενά ΔΕΝ ρίχνουν σωστό απόσπασμα', () => {
    const grounded = groundingTextOf(SOURCE_TEXT);
    expect(isQuoteGroundedIn('ΣΤΟΥΣ  ΑΜΠΕΛΟΚΗΠΟΥΣ', grounded)).toBe(true);
    expect(isQuoteGroundedIn('στους αμπελοκηπους', grounded)).toBe(true);
    expect(groundingTextOf('Άρης   Ούς')).toBe('αρησ ουσ');
  });

  it('Τ3 — απόσπασμα κάτω από 3 χαρακτήρες δεν αποδεικνύει τίποτα', () => {
    const grounded = groundingTextOf(SOURCE_TEXT);
    expect(isQuoteGroundedIn('2ο', grounded)).toBe(false);
    expect(isQuoteGroundedIn('2ος', grounded)).toBe(true);
  });

  it('Τ4 — η βεβαιότητα ΥΠΟΛΟΓΙΖΕΤΑΙ από τη βάση, και το απόσπασμα γίνεται τεκμήριο', () => {
    const [stated, implied] = groundedIntakeCandidatesOf(
      [answer('areaSqm', 95, '95 τ.μ.', 'stated'), answer('bedrooms', 2, 'τριάρι', 'implied')],
      SOURCE_TEXT,
      TEXT_SOURCE,
    );
    expect(stated).toMatchObject({ field: 'areaSqm', value: 95, confidence: GROUNDED_CONFIDENCE.stated, evidence: '95 τ.μ.' });
    expect(implied).toMatchObject({ field: 'bedrooms', value: 2, confidence: GROUNDED_CONFIDENCE.implied, source: TEXT_SOURCE });
  });

  it('Τ5 — ο τίτλος είναι σύνθεση: περνά χωρίς απόσπασμα, με τη χαμηλότερη βεβαιότητα', () => {
    const [title] = groundedIntakeCandidatesOf([answer('title', 'Τριάρι στους Αμπελόκηπους', null)], SOURCE_TEXT, TEXT_SOURCE);
    expect(title).toMatchObject({ field: 'title', confidence: GROUNDED_CONFIDENCE.composed });
  });
});

describe('Α — ανάγνωση: ό,τι δεν έχει τη μορφή του πεδίου πέφτει, ποτέ δεν «διορθώνεται»', () => {
  it('Α1 — σώμα που δεν είναι αντικείμενο ⇒ καμία απάντηση, καμία εξαίρεση· null τιμή ή άγνωστη βάση ⇒ πέφτει', () => {
    expect(parseListingIntakeAnswers('όχι json')).toEqual([]);
    expect(parseListingIntakeAnswers(null)).toEqual([]);
    const answers = parseListingIntakeAnswers({
      areaSqm: { value: 95, quote: '95 τ.μ.', basis: 'stated' },
      bedrooms: { value: null, quote: null, basis: 'stated' },
      askingPrice: { value: 280000, quote: '280 χιλ.', basis: 'guessed' },
    });
    expect(answers).toEqual([answer('areaSqm', 95, '95 τ.μ.')]);
  });

  it('Α2 — είδος εκτός λεξιλογίου, άγνωστη διάθεση, μη αριθμός ⇒ πέφτουν· γνωστές διαθέσεις χωρίς διπλότυπα', () => {
    const candidates = groundedIntakeCandidatesOf(
      [
        answer('type', 'castle', 'τριάρι'),
        answer('offerKinds', ['sell', 'barter'], 'Πουλάω'),
        answer('areaSqm', '95', '95 τ.μ.'),
        answer('offerKinds', ['sell', 'sell'], 'Πουλάω'),
      ],
      SOURCE_TEXT,
      TEXT_SOURCE,
    );
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({ field: 'offerKinds', value: ['sell'] });
  });

  it('Α3 — η στάθμη γίνεται το ΕΝΑ κλειδί της φόρμας (floorRefKey)', () => {
    const [floor] = groundedIntakeCandidatesOf(
      [answer('floorLevel', { number: 2, kind: null }, '2ος όροφος')],
      SOURCE_TEXT,
      TEXT_SOURCE,
    );
    expect(floor).toMatchObject({ field: 'floorLevel', value: floorRefKey({ number: 2, kind: null }) });
  });
});
