/**
 * Σπορά χώρου **με τη διεύθυνσή του** — ΕΝΑ βήμα για κάθε σπορέα του emulator.
 *
 * 🔴 **ΔΥΟ ΕΓΓΡΑΦΑ, ΟΧΙ ΕΝΑ** (ADR-819 §4.3): ακριβώς τα δύο που γράφει και το
 * `workspace-provisioning.ts` στην παραγωγή —
 *
 * | έγγραφο | ρόλος |
 * |---|---|
 * | `companies/<id>.alias` | ο **γραφέας** της διεύθυνσης το διαβάζει *(`workspace-segment.ts`, ανάγνωση κατά κλειδί)* |
 * | `workspace_aliases/<σκελετός>` | ο **αναγνώστης** της διεύθυνσης το λύνει *(`resolveAlias`)* |
 *
 * ⚠️ **Λείψει το ένα, ο χρήστης βλέπει σφάλμα** — χωρίς το πρώτο δεν κατασκευάζεται
 * διεύθυνση (`[SEGMENT] Χώρος χωρίς διεύθυνση`)· χωρίς το δεύτερο κατασκευάζεται
 * διεύθυνση **που δεν λύνεται**.
 *
 * ⚠️ **Γιατί κοινό βήμα** (ADR-963, επαλήθευση 2026-12-09): ο demo σπορέας έγραφε
 * σκέτο `companies/<id>` χωρίς ψευδώνυμο, ενώ το `comp_demo_emulator` δεν είναι
 * έγκυρη enterprise ταυτότητα ⇒ ο χώρος **δεν είχε διεύθυνση** και κάθε σελίδα
 * έσκαγε. Η αναλλοίωτη *«κάθε χώρος έχει διεύθυνση»* ζει πλέον σε ΜΙΑ θέση.
 *
 * ⚠️ **Ο σκελετός ΕΙΝΑΙ το κλειδί** του δεύτερου εγγράφου και **δεν** αποθηκεύεται
 * ως πεδίο μέσα του (`WorkspaceAliasRecord`). Δίνεται παγωμένος από τον καλούντα,
 * γιατί το `lib/unicode/skeleton.ts` είναι `server-only` και δεν επιλύεται εδώ
 * (βλ. `COMPANY_ALIAS_KEY` στο `personas.ts`).
 */

import { FieldValue, type Firestore } from 'firebase-admin/firestore';

export interface AddressableWorkspaceCompany {
  readonly companyId: string;
  readonly name: string;
  /** Καθαρά λατινικό (`judgeAliasShape` απορρίπτει ανάμειξη σεναρίων). */
  readonly alias: string;
  /** `skeleton(alias)` — το κλειδί του `workspace_aliases/`. */
  readonly aliasKey: string;
}

export async function seedAddressableCompany(db: Firestore, company: AddressableWorkspaceCompany): Promise<void> {
  await db.collection('companies').doc(company.companyId).set(
    {
      name: company.name,
      status: 'active',
      alias: company.alias,
      createdAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  await db.collection('workspace_aliases').doc(company.aliasKey).set(
    {
      companyId: company.companyId,
      alias: company.alias,
      current: true,
      createdAt: FieldValue.serverTimestamp(),
      retiredAt: null,
    },
    { merge: true },
  );
}
