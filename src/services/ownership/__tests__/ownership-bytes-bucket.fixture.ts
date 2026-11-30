/**
 * Ψεύτικος κάδος GCS για τις άγκυρες κατοχής (ADR-900 §3.8.2) — καταγράφει τον διακόπτη `temporaryHold` ανά αντικείμενο,
 * ώστε καμία σουίτα να μην αγγίζει πραγματικό Storage. **Χωρίς** εισαγωγές υπηρεσιών: φορτώνεται μέσα από το
 * `jest.mock('@/server/files/file-record-bucket', …)` κάθε σουίτας (`jest.requireActual`), πριν από τον κώδικα που κρίνει.
 */

/** `storagePath → temporaryHold` — η **τελευταία** τιμή που έγραψε ο κώδικας. */
export const heldBytes = new Map<string, boolean>();

export const fakeFileRecordBucketModule = {
  fileRecordBucket: () => ({
    file: (path: string) => ({
      setMetadata: async ({ temporaryHold }: { readonly temporaryHold: boolean }) => {
        heldBytes.set(path, temporaryHold);
      },
    }),
  }),
};
