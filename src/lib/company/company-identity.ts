/**
 * @module lib/company/company-identity
 * @enterprise ADR-964 — Ενιαία ταυτότητα επιχείρησης (στοιχεία + ΚΑΔ ζουν ΜΟΝΟ στην επαφή της εταιρείας)
 *
 * **Η ταυτότητα της επιχείρησης ΔΙΑΒΑΖΕΤΑΙ από την επαφή της εταιρείας — δεν αποθηκεύεται δεύτερη φορά.**
 *
 * 🔴 Ως τις 2026-12-09 η Ρύθμιση Επιχείρησης (`accounting_settings/{companyId}`) κρατούσε **δικό της
 * αντίγραφο** επωνυμίας, ΑΦΜ, ΔΟΥ, ΓΕΜΗ, διεύθυνσης, επικοινωνίας και ΚΑΔ, γεμάτο με «αυτόματη
 * συμπλήρωση» μίας φοράς. Οι δύο εκδοχές είχαν ήδη αποκλίνει (επαφή: κύρια 41.00 + 20 δευτερεύουσες·
 * Ρύθμιση: μόνο 41.00).
 *
 * 🔑 Τώρα (πρακτική Odoo `res.company.partner_id` · ίδιο σχήμα με τους τραπεζικούς λογαριασμούς, ADR-963):
 * η ταυτότητα είναι **προβολή** της επαφής `companies/{id}.selfContact` (ADR-951). Αυτή η καθαρή
 * συνάρτηση είναι ο **ένας** τρόπος να γίνει η επαφή ταυτότητα — και ζητά τους **υπάρχοντες**
 * αναγνώστες της επαφής, όχι αντίγραφά τους:
 * - επωνυμία · ΑΦΜ · ΔΟΥ · διεύθυνση · τηλέφωνο · email ⇒ `extractContactParty` (ο ίδιος που δίνει τον
 *   **πελάτη** του παραστατικού: εκδότης και πελάτης διαβάζονται με τον ίδιο κανόνα «κύριο, αλλιώς πρώτο»)·
 * - ΓΕΜΗ ⇒ `readCompanyScalarFields` (ο πίνακας πεδίων της επαφής, με το κάτοπτρο `registrationNumber`)·
 * - ΚΑΔ ⇒ `resolveActivities` (ό,τι δείχνει η καρτέλα «Δραστηριότητες & ΚΑΔ»).
 *
 * ⚠️ Το `activeFrom` μιας δραστηριότητας της επαφής είναι η **μέρα καταχώρησης** στη φόρμα, όχι η
 * ημερομηνία έναρξης στο μητρώο ΑΑΔΕ — γι' αυτό **δεν** φιλτράρεται ο ΚΑΔ «ανά ημερομηνία»: μια
 * τέτοια κρίση θα απέρριπτε ΚΑΔ που απλώς καταχωρήθηκε αργότερα. Η αλήθεια «ποιος ΚΑΔ ίσχυε» ζει στο
 * **παγωμένο** αντίγραφο του παραστατικού (ADR-964 §4).
 */

import type { Contact } from '@/types/contacts';
import { toKadActivityType, type KadActivity } from '@/types/ContactFormTypes';
import type { KadEntry } from '@/subapps/accounting/types/company';
import { extractContactParty } from '@/subapps/accounting/utils/contact-party';
import { resolveActivities, type ExtendedCompanyContact } from '@/utils/contactForm/fieldMappers/company-activities';
import { readCompanyScalarFields } from '@/utils/contactForm/schema/company-field-schema';

/**
 * Η ρίζα: τα πεδία του προφίλ που **ανήκουν στην επαφή**. Κάθε άλλο πεδίο του προφίλ (νομική μορφή,
 * επάγγελμα, καθεστώς ΦΠΑ, σειρές, εταίροι…) είναι **ρόλος** του Λογιστικού και μένει εκεί.
 */
export const COMPANY_IDENTITY_FIELDS = [
  'businessName',
  'vatNumber',
  'taxOffice',
  'gemiNumber',
  'address',
  'city',
  'postalCode',
  'phone',
  'mobile',
  'email',
  'website',
  'mainKad',
  'secondaryKads',
] as const;

/** Παράγεται από τη ρίζα {@link COMPANY_IDENTITY_FIELDS}. */
export type CompanyIdentityField = (typeof COMPANY_IDENTITY_FIELDS)[number];

/** Η ταυτότητα της επιχείρησης όπως τη λέει η επαφή της — ποτέ αποθηκευμένη αλλού. */
export interface CompanyIdentity {
  readonly businessName: string;
  readonly vatNumber: string;
  readonly taxOffice: string;
  /** `null` = η επαφή δεν δηλώνει αριθμό ΓΕΜΗ (π.χ. ελεύθερος επαγγελματίας). */
  readonly gemiNumber: string | null;
  /** Οδός + αριθμός της έδρας. */
  readonly address: string;
  readonly city: string;
  readonly postalCode: string;
  readonly phone: string | null;
  readonly mobile: string | null;
  readonly email: string | null;
  readonly website: string | null;
  /** `null` = η επαφή δεν έχει κύριο ΚΑΔ — ποτέ κενή εγγραφή που «μοιάζει» με ΚΑΔ. */
  readonly mainKad: KadEntry | null;
  readonly secondaryKads: readonly KadEntry[];
}

/** Από πού ήρθε η ταυτότητα που διαβάστηκε. */
export const COMPANY_IDENTITY_SOURCES = ['contact', 'legacy'] as const;

/**
 * - `contact` — η επαφή της εταιρείας (η μία αλήθεια).
 * - `legacy` — δεν υπάρχει ακόμη σύνδεση με επαφή: διαβάζεται το παλιό αντίγραφο της Ρύθμισης,
 *   **μόνο για ανάγνωση**, ώστε τίποτα να μη σπάσει πριν ο άνθρωπος συνδέσει την επαφή.
 */
export type CompanyIdentitySource = (typeof COMPANY_IDENTITY_SOURCES)[number];

export function isCompanyIdentityField(field: string): field is CompanyIdentityField {
  return (COMPANY_IDENTITY_FIELDS as readonly string[]).includes(field);
}

/** Η μία μετατροπή «δραστηριότητα επαφής → εγγραφή ΚΑΔ». */
export function kadEntryOf(activity: KadActivity): KadEntry {
  return {
    code: activity.code,
    description: activity.description ?? '',
    type: toKadActivityType(activity.type, 'secondary'),
    activeFrom: activity.activeFrom ?? '',
    ...(activity.catalog ? { catalog: activity.catalog } : {}),
  };
}

interface ContactKads {
  readonly mainKad: KadEntry | null;
  readonly secondaryKads: readonly KadEntry[];
}

/** Κύριος = ο πρώτος τύπου `primary`· κάθε άλλος (και δεύτερος «κύριος» από παλιά δεδομένα) δευτερεύων. */
function contactKadsOf(contact: Contact): ContactKads {
  const entries = resolveActivities(contact as ExtendedCompanyContact)
    .filter((activity) => typeof activity?.code === 'string' && activity.code.trim() !== '')
    .map(kadEntryOf);
  const main = entries.find((entry) => entry.type === 'primary') ?? null;
  const secondary = entries
    .filter((entry) => entry !== main)
    .map((entry) => (entry.type === 'secondary' ? entry : { ...entry, type: 'secondary' as const }));
  return { mainKad: main, secondaryKads: secondary };
}

/** Κινητό = τηλέφωνο τύπου `mobile` που ΔΕΝ είναι ήδη το κύριο τηλέφωνο. */
function mobileOf(contact: Contact, phone: string | null): string | null {
  const mobile = (contact.phones ?? []).find(
    (entry) => entry.type === 'mobile' && entry.number.trim() !== '' && entry.number !== phone,
  );
  return mobile?.number ?? null;
}

function websiteOf(contact: Contact): string | null {
  const site = (contact.websites ?? []).find((entry) => typeof entry.url === 'string' && entry.url.trim() !== '');
  return site?.url ?? null;
}

function gemiNumberOf(contact: Contact): string | null {
  const { gemiNumber } = readCompanyScalarFields(contact as unknown as Readonly<Record<string, unknown>>);
  return gemiNumber.trim() === '' ? null : gemiNumber.trim();
}

/** **Επαφή → ταυτότητα επιχείρησης.** Καθαρή συνάρτηση: ίδια επαφή ⇒ ίδια ταυτότητα. */
export function projectCompanyIdentity(contact: Contact): CompanyIdentity {
  const party = extractContactParty(contact);
  return {
    businessName: party.name.trim(),
    vatNumber: (party.vatNumber ?? '').trim(),
    taxOffice: (party.taxOffice ?? '').trim(),
    gemiNumber: gemiNumberOf(contact),
    address: party.street.trim(),
    city: (party.city ?? '').trim(),
    postalCode: (party.postalCode ?? '').trim(),
    phone: party.phone,
    mobile: mobileOf(contact, party.phone),
    email: party.email,
    website: websiteOf(contact),
    ...contactKadsOf(contact),
  };
}

/** Όλοι οι ΚΑΔ της ταυτότητας, κύριος πρώτος. */
export function identityKads(identity: Pick<CompanyIdentity, 'mainKad' | 'secondaryKads'>): readonly KadEntry[] {
  return identity.mainKad ? [identity.mainKad, ...identity.secondaryKads] : [...identity.secondaryKads];
}
