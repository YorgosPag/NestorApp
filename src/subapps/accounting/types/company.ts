/**
 * @fileoverview Accounting Subapp — Company Profile Types
 * @description Τύποι για το προφίλ επιχείρησης και ρύθμιση λογιστικού (M-001 Company Setup)
 * @author Claude Code (Anthropic AI) + Γιώργος Παγώνης
 * @created 2026-02-09
 * @version 1.0.0
 * @see ADR-ACC-000 §2 Company Data
 * @compliance CLAUDE.md Enterprise Standards — zero `any`
 */

import type { InvoiceSeries } from './invoice';
import type { KadCatalogVersion } from '@/lib/kad/kad-types';
import type { EntityType, Partner, Member, Shareholder } from './entity';
import type { CompanyIdentity, CompanyIdentitySource } from '@/lib/company/company-identity';

// ============================================================================
// ΚΑΔ — Κωδικοί Αριθμοί Δραστηριότητας
// ============================================================================

/** Εγγραφή ΚΑΔ (Κωδικός Αριθμός Δραστηριότητας) */
export interface KadEntry {
  /** Κωδικός ΚΑΔ (π.χ. "71112000") */
  code: string;
  /** Περιγραφή δραστηριότητας (π.χ. "Υπηρεσίες αρχιτεκτόνων για κτίρια") */
  description: string;
  /** Τύπος: κύρια ή δευτερεύουσα */
  type: 'primary' | 'secondary';
  /** Ημερομηνία έναρξης (ISO 8601) */
  activeFrom: string;
  /** Κατάλογος προέλευσης· απουσία ⇒ ΚΑΔ 2008 (δείχνεται με σήμα «απαιτεί αντιστοίχιση»). */
  catalog?: KadCatalogVersion;
}

/** Κατηγορία βιβλίων: Β' Απλογραφικά (`simplified`) ή Γ' Διπλογραφικά (`double_entry`) */
export type BookCategory = 'simplified' | 'double_entry';

// ============================================================================
// ΕΝΑΡΞΗ ΕΡΓΑΣΙΩΝ — η ρίζα της μειωμένης προκαταβολής (ADR-ACC-023 §1 · ADR-ACC-024 §6.1 α)
// ============================================================================

/**
 * Προέλευση της επιχείρησης κατά την έναρξη.
 *
 * - `new` — πραγματικά νέα δραστηριότητα.
 * - `continuation` — **όχι** νέα: νομικό πρόσωπο από μετατροπή/συγχώνευση (ν.4172/2013 άρθρο 71 §3),
 *   ή φυσικό πρόσωπο που είχε ήδη αποκτήσει επιχειρηματικό εισόδημα στο παρελθόν (άρθρο 69 §1).
 */
export const BUSINESS_START_ORIGINS = ['new', 'continuation'] as const;

/** Παράγεται από τη ρίζα {@link BUSINESS_START_ORIGINS}. */
export type BusinessStartOrigin = (typeof BUSINESS_START_ORIGINS)[number];

/**
 * Έναρξη εργασιών της επιχείρησης (όπως στο μητρώο TAXISnet). Η μείωση της προκαταβολής ανήκει στην
 * **επιχείρηση** και **υπολογίζεται** από εδώ — ποτέ χειροκίνητη επιλογή ανά εταίρο.
 */
export interface BusinessStart {
  /** Ημερομηνία έναρξης εργασιών (ISO 8601, `YYYY-MM-DD`) */
  date: string;
  /** Νέα δραστηριότητα ή συνέχεια προηγούμενης */
  origin: BusinessStartOrigin;
}

// ============================================================================
// ΚΑΘΕΣΤΩΣ ΦΠΑ — ADR-ACC-003 §22.4 (κανόνες: services/setup/company-vat-regime)
// ============================================================================

/** Καθεστώς ΦΠΑ της επιχείρησης: κανονικό ή απαλλασσόμενο. */
export const COMPANY_VAT_REGIMES = ['normal', 'exempt'] as const;

/** Παράγεται από τη ρίζα {@link COMPANY_VAT_REGIMES}. */
export type CompanyVatRegime = (typeof COMPANY_VAT_REGIMES)[number];

// ============================================================================
// COMPANY PROFILE BASE — Κοινά πεδία για όλες τις μορφές
// ============================================================================

/**
 * Κοινά πεδία του **ρόλου** του Λογιστικού — ό,τι αποθηκεύεται στο `accounting_settings/{companyId}`
 * (ADR-439 Phase 2) και γράφει η Ρύθμιση Επιχείρησης.
 *
 * 🔑 ADR-964: η **ταυτότητα** (επωνυμία, ΑΦΜ, ΔΟΥ, ΓΕΜΗ, διεύθυνση, επικοινωνία, ΚΑΔ) **ΔΕΝ** είναι πεδίο
 * αυτού του τύπου — ζει στην επαφή της εταιρείας και **συντίθεται** στο {@link CompanyProfile} στην
 * ανάγνωση. Άρα ο πελάτης δεν μπορεί καν να τη στείλει για εγγραφή: το {@link CompanyProfileField}
 * παράγεται από εδώ, και ο μεταγλωττιστής αρνείται ό,τι λείπει.
 */
interface CompanyRoleBase {
  // ── Βασικά Στοιχεία ─────────────────────────────────────────────────────
  /** Νομική μορφή επιχείρησης */
  entityType: EntityType;
  /**
   * Επάγγελμα — **κείμενο που τυπώνεται στο παραστατικό** (π.χ. "Αρχιτέκτονας Μηχανικός"). Ρόλος του
   * Λογιστικού, όχι ταυτότητα: κενό ⇒ η οθόνη προτείνει την περιγραφή του κύριου ΚΑΔ της επαφής.
   */
  profession: string;

  // ── Φορολογικά ──────────────────────────────────────────────────────────
  /** Κατηγορία βιβλίων: Β' Απλογραφικά ή Γ' Διπλογραφικά */
  bookCategory: BookCategory;
  /** Καθεστώς ΦΠΑ: Κανονικό ή Απαλλαγμένο */
  vatRegime: CompanyVatRegime;
  /**
   * **Ποια** απαλλαγή (κωδικός ΑΑΔΕ §8.3, `VAT_EXEMPTION_REASONS`) — μόνο όταν `vatRegime === 'exempt'`
   * (ADR-ACC-003 §22.4). Η νέα γραμμή τιμολογίου ξεκινά 0% με αυτή την αιτία. Απούσα σε παλιά προφίλ.
   */
  vatExemptionCategory?: number | null;
  /** Μήνας λήξης φορολογικού έτους (12 = Δεκέμβριος) */
  fiscalYearEnd: number;
  /** Νόμισμα (πάντα EUR για Ελλάδα) */
  currency: 'EUR';
  /**
   * Έναρξη εργασιών — `null` όταν δεν έχει δηλωθεί (παλιά προφίλ). Χωρίς έναρξη ο φόρος υπολογίζει
   * **πλήρη** προκαταβολή: ποτέ μικρότερη υποχρέωση από την πραγματική.
   */
  businessStart: BusinessStart | null;

  // ── Σειρές Τιμολογίων ──────────────────────────────────────────────────
  /** Σειρές αρίθμησης τιμολογίων */
  invoiceSeries: InvoiceSeries[];

  // ── Metadata ────────────────────────────────────────────────────────────
  /** Ημερομηνία δημιουργίας (ISO 8601) */
  createdAt: string;
  /** Ημερομηνία τελευταίας ενημέρωσης (ISO 8601) */
  updatedAt: string;
}

// ============================================================================
// SOLE PROPRIETOR — Ατομική Επιχείρηση
// ============================================================================

export interface SoleProprietorRole extends CompanyRoleBase {
  entityType: 'sole_proprietor';
  /** Κατηγορία ασφαλιστικών εισφορών (1η–6η) */
  efkaCategory: 1 | 2 | 3 | 4 | 5 | 6;
}

// ============================================================================
// OE — Ομόρρυθμη Εταιρεία (General Partnership)
// ============================================================================

export interface OECompanyRole extends CompanyRoleBase {
  entityType: 'oe';
  /** Εταίροι ΟΕ */
  partners: Partner[];
}

// ============================================================================
// EPE — Εταιρεία Περιορισμένης Ευθύνης (LLC)
// ============================================================================

export interface EPECompanyRole extends CompanyRoleBase {
  entityType: 'epe';
  /** Μέλη ΕΠΕ */
  members: Member[];
  /** Μετοχικό κεφάλαιο (EUR) */
  shareCapital: number;
}

// ============================================================================
// AE — Ανώνυμη Εταιρεία (Corporation / SA)
// ============================================================================

export interface AECompanyRole extends CompanyRoleBase {
  entityType: 'ae';
  /** Μέτοχοι ΑΕ (ενσωματώνει και μέλη ΔΣ) */
  shareholders: Shareholder[];
  /** Μετοχικό κεφάλαιο (EUR) — ελάχιστο 25.000€ (Ν.4548/2018) */
  shareCapital: number;
}

// ============================================================================
// DISCRIMINATED UNION — ρόλος (αποθηκευμένος) ⨝ ταυτότητα (της επαφής) = CompanyProfile
// ============================================================================

/** Ο **αποθηκευμένος** ρόλος του Λογιστικού — Ατομική vs ΟΕ vs ΕΠΕ vs ΑΕ. */
export type CompanyRole = SoleProprietorRole | OECompanyRole | EPECompanyRole | AECompanyRole;

/**
 * Η ταυτότητα όπως τη βλέπει το προφίλ: τα πεδία της επαφής **και** από πού ήρθαν (ADR-964).
 * Μόνο για ανάγνωση — κανένας γραφέας του προφίλ δεν τη δέχεται.
 */
export interface CompanyIdentityView extends CompanyIdentity {
  readonly identitySource: CompanyIdentitySource;
  /** Η επαφή της εταιρείας (`companies/{id}.selfContact`), ή `null` όταν δεν έχει συνδεθεί ακόμη. */
  readonly selfContactId: string | null;
}

/** Ό,τι δείχνει η οθόνη της Ρύθμισης: ο ρόλος (ή `null`, πρώτη ρύθμιση) και η ταυτότητα — πάντα. */
export interface CompanySetupView {
  readonly profile: CompanyProfile | null;
  readonly identity: CompanyIdentityView;
}

export type SoleProprietorProfile = SoleProprietorRole & CompanyIdentityView;
export type OECompanyProfile = OECompanyRole & CompanyIdentityView;
export type EPECompanyProfile = EPECompanyRole & CompanyIdentityView;
export type AECompanyProfile = AECompanyRole & CompanyIdentityView;

/**
 * Discriminated union: CompanyProfile = ρόλος ⨝ ταυτότητα (πρακτική Odoo `res.company` ⨝ `partner_id`).
 *
 * Backward compatibility: docs χωρίς entityType → 'sole_proprietor' στο repository.
 */
export type CompanyProfile = SoleProprietorProfile | OECompanyProfile | EPECompanyProfile | AECompanyProfile;

// ============================================================================
// INPUT TYPES
// ============================================================================

/**
 * Input για δημιουργία/ενημέρωση company setup — **μόνο ο ρόλος** (ADR-964): η ταυτότητα γράφεται
 * μόνο στην επαφή της εταιρείας. Εξαιρεί auto-generated πεδία (timestamps).
 *
 * Distributive Omit: διατηρεί discriminated union (entityType discriminant)
 */
export type SoleProprietorSetupInput = Omit<SoleProprietorRole, 'createdAt' | 'updatedAt'>;
export type OESetupInput = Omit<OECompanyRole, 'createdAt' | 'updatedAt'>;
export type EPESetupInput = Omit<EPECompanyRole, 'createdAt' | 'updatedAt'>;
export type AESetupInput = Omit<AECompanyRole, 'createdAt' | 'updatedAt'>;
export type CompanySetupInput = SoleProprietorSetupInput | OESetupInput | EPESetupInput | AESetupInput;

// ============================================================================
// FIELD MASK — ADR-841 §7 Α23 Φ3.2 Γ3 (κανόνες: services/setup/company-profile-field-mask)
// ============================================================================

/** Κάθε κλειδί **κάθε** μέλους της ένωσης (το σκέτο `keyof` δίνει μόνο τα κοινά). */
type KeysOfUnion<T> = T extends unknown ? keyof T : never;

/** Ένα πεδίο του προφίλ που γράφει ο άνθρωπος — **χωρίς** `createdAt/updatedAt/companyId`. */
export type CompanyProfileField = KeysOfUnion<CompanySetupInput>;

/** Η μάσκα: `undefined` = πλήρης αντικατάσταση (παλιός πελάτης, AIP-134 `*`). */
export type CompanyProfileFieldMask = readonly CompanyProfileField[] | undefined;
