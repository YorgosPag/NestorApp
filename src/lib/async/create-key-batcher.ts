/**
 * @fileoverview **Συνένωση αιτημάτων ανά κλειδί** (πρότυπο DataLoader) — πολλά `load(key)` μέσα σε ένα σύντομο χρονικό
 *   παράθυρο γίνονται **ΜΙΑ** κλήση του `fetchBatch`, και κάθε καλών παίρνει πίσω **μόνο** τη δική του τιμή.
 * @related hooks/properties/usePropertyPreview.ts (πρώτος καταναλωτής · ADR-958 §3.4)
 * @module lib/async/create-key-batcher
 *
 * 🏆 **DataLoader (graphql/dataloader)**: συνένωση στο ίδιο tick + αφαίρεση διπλοτύπων. Εδώ **χρονικό παράθυρο** αντί για
 *   tick, γιατί στο UI τα αιτήματα έρχονται σε διαδοχικά καρέ (π.χ. κεφαλίδες που πλησιάζουν την οθόνη η μία μετά την άλλη).
 * 🔑 **Ανώτατο μέγεθος παρτίδας** (`maxBatch`): γεμάτη παρτίδα φεύγει **αμέσως**, χωρίς να περιμένει το παράθυρο — το
 *   συμβόλαιο του διακομιστή έχει όριο ταυτοτήτων, και ο batcher δεν το ξεπερνά ποτέ.
 * 🔑 **Απουσία ≠ αποτυχία παρτίδας**: κλειδί που λείπει από την απάντηση απορρίπτεται **μόνο αυτό**
 *   ({@link KeyBatchMissingError})· σφάλμα της κλήσης απορρίπτει όλη την παρτίδα.
 * ⚠️ **Χωρίς κρυφή μνήμη, επίτηδες**: η μνήμη και το «ένα αίτημα ανά ταυτότητα» ανήκουν στον καταναλωτή
 *   (`createStaleCache` + `inflight`)· εδώ μόνο η συνένωση — μία ευθύνη.
 */

/** Το κλειδί δεν επιστράφηκε από το `fetchBatch` (π.χ. απούσα ή ξένη οντότητα). */
export class KeyBatchMissingError extends Error {
  constructor(readonly key: string) {
    super(`KEY_BATCH_MISSING:${key}`);
    this.name = 'KeyBatchMissingError';
  }
}

export interface KeyBatcherOptions<V> {
  /** Μία κλήση για όλα τα κλειδιά της παρτίδας· επιστρέφει όσα βρέθηκαν, ανά κλειδί. */
  readonly fetchBatch: (keys: readonly string[]) => Promise<Readonly<Record<string, V>>>;
  /** Το πολύ τόσα κλειδιά ανά κλήση — ίδιο με το όριο του συμβολαίου του διακομιστή. */
  readonly maxBatch: number;
  /** Πόσο περιμένει η παρτίδα για συντρόφους (ms). */
  readonly windowMs: number;
}

export interface KeyBatcher<V> {
  readonly load: (key: string) => Promise<V>;
}

interface Waiter<V> {
  readonly resolve: (value: V) => void;
  readonly reject: (cause: unknown) => void;
}

/** Μοιράζει την απάντηση μιας παρτίδας στους αναμένοντες της. */
function settleBatch<V>(waiters: ReadonlyMap<string, readonly Waiter<V>[]>, found: Readonly<Record<string, V>>): void {
  for (const [key, list] of waiters) {
    const has = Object.prototype.hasOwnProperty.call(found, key);
    for (const waiter of list) {
      if (has) waiter.resolve(found[key]);
      else waiter.reject(new KeyBatchMissingError(key));
    }
  }
}

function failBatch<V>(waiters: ReadonlyMap<string, readonly Waiter<V>[]>, cause: unknown): void {
  for (const list of waiters.values()) for (const waiter of list) waiter.reject(cause);
}

export function createKeyBatcher<V>({ fetchBatch, maxBatch, windowMs }: KeyBatcherOptions<V>): KeyBatcher<V> {
  let pending = new Map<string, Waiter<V>[]>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = (): void => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (pending.size === 0) return;
    const waiters = pending;
    pending = new Map();
    fetchBatch([...waiters.keys()]).then(
      (found) => settleBatch(waiters, found),
      (cause: unknown) => failBatch(waiters, cause),
    );
  };

  const load = (key: string): Promise<V> =>
    new Promise<V>((resolve, reject) => {
      const list = pending.get(key);
      if (list !== undefined) list.push({ resolve, reject });
      else pending.set(key, [{ resolve, reject }]);
      if (pending.size >= maxBatch) flush();
      else if (timer === null) timer = setTimeout(flush, windowMs);
    });

  return { load };
}
