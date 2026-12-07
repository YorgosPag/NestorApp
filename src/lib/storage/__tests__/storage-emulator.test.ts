/**
 * Ο εξομοιωτής Storage: αναγνωρίζεται **ΜΟΝΟ** όταν είναι ανοιχτή η σημαία (ADR-862 · ADR-956 (α)).
 *
 * ΡΙΖΑ: το `isPersistentPhotoUrl` δεχόταν μόνο `https://` ⇒ στους εξομοιωτές η ανεβασμένη φωτογραφία εταιρείας
 * (`http://localhost:9199/…`) έπεφτε σιωπηλά κατά την ανάγνωση (0/12) και ο κριτής του βίντεο δεν έφτανε ποτέ σε `ready`.
 * Η παραγωγή πρέπει να μένει **μόνο** `https`: με κλειστή σημαία, καμία διεύθυνση εξομοιωτή δεν περνά.
 */

import * as fs from 'fs';
import * as path from 'path';
import { STORAGE_EMULATOR, isFirebaseEmulatorEnabled, storageEmulatorOrigin } from '../storage-emulator';
import { storageObjectFromUrl } from '../storage-object-url';
import { isPersistentPhotoUrl } from '@/lib/contacts/company-photos';
import { publicShelfUrl } from '@/services/upload/utils/storage-path-public-shelf';

const FLAG = 'NEXT_PUBLIC_USE_FIREBASE_EMULATOR';
const OBJECT_PATH = 'companies/comp_x/entities/contact/cont_x/domains/admin/categories/photos/files/file_x.jpg';
const emulatorUrl = (origin: string) =>
  `${origin}/v0/b/demo.firebasestorage.app/o/${encodeURIComponent(OBJECT_PATH)}?alt=media&token=t`;
const EMULATOR_URL = emulatorUrl(`http://${STORAGE_EMULATOR.host}:${STORAGE_EMULATOR.port}`);

const original = process.env[FLAG];
const setFlag = (value: string | undefined) => {
  if (value === undefined) delete process.env[FLAG];
  else process.env[FLAG] = value;
};
afterEach(() => setFlag(original));

describe('άγκυρα — η σταθερά είναι προβολή του firebase.json', () => {
  it('STORAGE_EMULATOR.port === firebase.json emulators.storage.port', () => {
    const config = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'firebase.json'), 'utf8')) as {
      emulators?: { storage?: { port?: number } };
    };
    expect(config.emulators?.storage?.port).toBe(STORAGE_EMULATOR.port);
  });
});

describe('σημαία ΚΛΕΙΣΤΗ (παραγωγή) — μόνο https', () => {
  beforeEach(() => setFlag(undefined));

  it('καμία προέλευση εξομοιωτή', () => {
    expect(isFirebaseEmulatorEnabled()).toBe(false);
    expect(storageEmulatorOrigin()).toBeNull();
  });

  it('το http://localhost:9199/… ΔΕΝ είναι αντικείμενο και ΔΕΝ είναι μόνιμη φωτογραφία', () => {
    expect(storageObjectFromUrl(EMULATOR_URL)).toEqual({ outcome: 'unreadable', why: 'unknown-provider' });
    expect(isPersistentPhotoUrl(EMULATOR_URL)).toBe(false);
  });

  it('η κανονική διεύθυνση παραγωγής περνά όπως πριν', () => {
    expect(isPersistentPhotoUrl(emulatorUrl('https://firebasestorage.googleapis.com'))).toBe(true);
  });

  it('http://storage.googleapis.com/… ⇒ ΟΧΙ μόνιμη (όπως πριν), παρότι ο αναγνώστης το ταξινομεί ως αντικείμενο', () => {
    const url = `http://storage.googleapis.com/demo-bucket/${OBJECT_PATH}`;
    expect(storageObjectFromUrl(url).outcome).toBe('object');
    expect(isPersistentPhotoUrl(url)).toBe(false);
  });

  it('same-origin /api/storage/file/… (internal-proxy) ⇒ ΟΧΙ μόνιμη (όπως πριν)', () => {
    const url = `/api/storage/file/${OBJECT_PATH.split('/').map(encodeURIComponent).join('/')}`;
    expect(storageObjectFromUrl(url).outcome).toBe('object');
    expect(isPersistentPhotoUrl(url)).toBe(false);
  });

  it('"false" ως τιμή = κλειστή', () => {
    setFlag('false');
    expect(storageEmulatorOrigin()).toBeNull();
    expect(isPersistentPhotoUrl(EMULATOR_URL)).toBe(false);
  });
});

describe('σημαία ΑΝΟΙΧΤΗ (εξομοιωτές)', () => {
  beforeEach(() => setFlag('true'));

  it('η διεύθυνση του εξομοιωτή διαβάζεται ως αντικείμενο, με bucket και διαδρομή', () => {
    expect(storageObjectFromUrl(EMULATOR_URL)).toEqual({
      outcome: 'object',
      storagePath: OBJECT_PATH,
      scheme: 'firebase-emulator',
      bucket: 'demo.firebasestorage.app',
    });
  });

  it('γίνεται δεκτή ως μόνιμη φωτογραφία', () => {
    expect(isPersistentPhotoUrl(EMULATOR_URL)).toBe(true);
  });

  it.each([
    ['άλλη θύρα', 'http://localhost:9198'],
    ['άλλος host', 'http://127.0.0.1:9199'],
    ['host που ΜΟΙΑΖΕΙ', 'http://localhost.evil.gr:9199'],
  ])('%s ⇒ απορρίπτεται πάντα', (_label, origin) => {
    expect(storageObjectFromUrl(emulatorUrl(origin)).outcome).toBe('unreadable');
    expect(isPersistentPhotoUrl(emulatorUrl(origin))).toBe(false);
  });

  it('https στη θύρα του εξομοιωτή ⇒ ΟΧΙ αντικείμενο εξομοιωτή (η προέλευση είναι αυστηρή, μαζί με το σχήμα)', () => {
    // Το `isPersistentPhotoUrl` δέχεται κάθε `https://`, όπως και πριν· εδώ κρίνεται μόνο ο αναγνώστης Storage.
    expect(storageObjectFromUrl(emulatorUrl('https://localhost:9199')).outcome).toBe('unreadable');
  });

  it.each(['blob:http://localhost:3001/abc', 'data:image/jpeg;base64,AAAA'])('%s ⇒ ποτέ μόνιμη', (url) => {
    expect(isPersistentPhotoUrl(url)).toBe(false);
  });
});

/**
 * Το δημόσιο ράφι στον εξομοιωτή (ADR-841 §7 Α12 · 2026-12-07): ο Admin SDK γράφει ΕΚΕΙ, άρα και το URL δείχνει ΕΚΕΙ —
 * στη μορφή GCS `/{κάδος}/{κλειδί}` (μετρημένο: 200 + CORS· το `/v0/b/…` ⇒ 403 «no loaded ruleset»).
 */
describe('δημόσιο ράφι — γραφέας και αναγνώστης συμφωνούν και στις δύο καταστάσεις της σημαίας', () => {
  const BUCKET = 'pagonis-87766-public-media';
  const KEY = `listings/ownp_x/${'a'.repeat(64)}.webp`;

  it('σημαία ΚΛΕΙΣΤΗ ⇒ storage.googleapis.com, bit-ίδιο με πριν', () => {
    setFlag(undefined);
    expect(publicShelfUrl(BUCKET, KEY)).toBe(`https://storage.googleapis.com/${BUCKET}/${KEY}`);
  });

  it('σημαία ΑΝΟΙΧΤΗ ⇒ προέλευση του εξομοιωτή, ίδια διαδρομή GCS', () => {
    setFlag('true');
    expect(publicShelfUrl(BUCKET, KEY)).toBe(`${storageEmulatorOrigin()}/${BUCKET}/${KEY}`);
  });

  it('σημαία ΑΝΟΙΧΤΗ ⇒ ο αναγνώστης διαβάζει πίσω το ΙΔΙΟ αντικείμενο και κάδο (round-trip)', () => {
    setFlag('true');
    expect(storageObjectFromUrl(publicShelfUrl(BUCKET, KEY))).toEqual({
      outcome: 'object',
      storagePath: KEY,
      scheme: 'firebase-emulator',
      bucket: BUCKET,
    });
  });

  it('σημαία ΚΛΕΙΣΤΗ ⇒ μορφή GCS στη θύρα του εξομοιωτή = άγνωστος πάροχος', () => {
    setFlag(undefined);
    expect(storageObjectFromUrl(`http://localhost:9199/${BUCKET}/${KEY}`)).toEqual({
      outcome: 'unreadable',
      why: 'unknown-provider',
    });
  });
});
