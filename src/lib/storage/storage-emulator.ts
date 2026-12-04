/**
 * @fileoverview **Ο εξομοιωτής Firebase Storage — ΕΝΑ σημείο για τη σημαία και την προέλευσή του.**
 * @module lib/storage/storage-emulator
 * @related lib/firebase (σύνδεση client) · lib/storage/storage-object-url (ταξινόμηση URL) ·
 *   lib/contacts/company-photos (μόνιμη διεύθυνση φωτογραφίας)
 *
 * 🔑 **ΜΙΑ σημαία, δύο πλευρές.** Το `NEXT_PUBLIC_USE_FIREBASE_EMULATOR` το παράγει το `next.config.js` από το
 *    `FIREBASE_AUTH_EMULATOR_HOST` (`env`), άρα το βλέπουν **και** ο client **και** ο server. Κανένα δεύτερο env.
 * ⚠️ **Κυριολεκτική ανάγνωση ΠΑΝΤΑ** (`process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR`), ποτέ `process.env[name]`:
 *    ο bundler αντικαθιστά μόνο το κυριολεκτικό μέλος. Μετρημένο 2026-08-25 (`lib/firebase.ts`): runtime lookup στον
 *    browser ⇒ `undefined` ⇒ ο client μιλούσε στην ΠΑΡΑΓΩΓΗ ενώ η σημαία έλεγε «εξομοιωτής».
 * 🔑 Η σημαία διαβάζεται **τη στιγμή της κλήσης**, όχι κατά τη φόρτωση του module — ώστε τα tests να ελέγχουν και τις
 *    δύο καταστάσεις.
 * ⚠️ **Καθαρό module**: κανένα import του Firebase SDK — το διαβάζουν και καθαρές βιβλιοθήκες του server.
 */

/**
 * Πού ακούει ο εξομοιωτής Storage.
 *
 * 🔑 **Αυθεντία = `firebase.json` → `emulators.storage.port`.** Η σταθερά είναι προβολή του· η άγκυρα
 *    `__tests__/storage-emulator.test.ts` αποτυγχάνει αν αποκλίνουν.
 */
export const STORAGE_EMULATOR = { host: 'localhost', port: 9199 } as const;

/**
 * **Τρέχει η εφαρμογή πάνω στους εξομοιωτές;**
 *
 * ⚠️ **Ο ΜΟΝΟΣ δεύτερος αναγνώστης της σημαίας είναι το `lib/firebase.ts`**, που τη διαβάζει κυριολεκτικά ΕΠΙΤΗΔΕΣ: η
 *    πύλη `scripts/__tests__/firebase-emulator-destination.test.js` (Κ3, `POSITIVE_GATE` :261) ελέγχει με AST ότι η
 *    σύνδεση ζει μέσα σε `if` με το κείμενο `NEXT_PUBLIC_USE_FIREBASE_EMULATOR === 'true'`. Η μετάβασή του εδώ θέλει
 *    χωριστή απόφαση για την πύλη. Κανένας τρίτος αναγνώστης.
 */
export function isFirebaseEmulatorEnabled(): boolean {
  return process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === 'true';
}

/**
 * Η προέλευση (`http://host:port`) του εξομοιωτή Storage — **`null` όταν η σημαία είναι κλειστή**, ώστε στην παραγωγή
 * καμία διεύθυνση εξομοιωτή να μην αναγνωρίζεται ποτέ.
 */
export function storageEmulatorOrigin(): string | null {
  return isFirebaseEmulatorEnabled() ? `http://${STORAGE_EMULATOR.host}:${STORAGE_EMULATOR.port}` : null;
}
