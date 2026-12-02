/**
 * @fileoverview **Ο ΣΥΓΧΡΟΝΟΣ ΜΕΤΑΦΡΑΣΤΗΣ ΠΑΝΩ ΣΕ LOCALE JSON** — για κώδικα που ζει **έξω** από το i18next.
 * @related ADR-887 · ADR-945 §8.4 · i18n/config.ts (`i18next-icu`) · services/demand/demand-name-server.ts ·
 *   lib/agency/__fixtures__/el-translate.ts · CHECK 3.9 · CHECK 3.115
 * @module i18n/bundle-translate
 *
 * 🔑 **Γιατί υπάρχει**: ο server (cron ειδοποιήσεων, email, PDF) χρειάζεται να αποδώσει κείμενα που ήδη γράφει το UI
 * στη γλώσσα **του παραλήπτη**, σε πέρασμα που στέλνει σε **πολλούς** ανθρώπους. Η καθολική γλώσσα του i18next θα
 * έγραφε το κείμενο του ενός στη γλώσσα του άλλου (ίδιο σκεπτικό με το `holiday-question-email-texts.ts`).
 * Ο μεταφραστής εδώ δένεται σε **ρητά** bundles.
 *
 * 🔴 **ΜΙΑ ΜΗΧΑΝΗ ICU, ΟΧΙ ΔΥΟ (ADR-945 §8.4, 2026-12-02).** Μέχρι σήμερα εδώ ζούσε ένα ICU-lite με regex που ήξερε
 * μόνο `{x}` · `plural` · `selectordinal`. Το email «Ήρθε προσφορά» βγήκε **στην παραγωγή** με ωμό
 * `{basis, select, firm {δεσμευτική} other {ενδεικτική}}`, ενώ η **ίδια** πρόταση στην οθόνη ήταν σωστή: ο browser
 * αποδίδει με το `intl-messageformat` (FormatJS, μέσω `i18next-icu`), ο server με δεύτερη, μερική υλοποίηση.
 * Η κλάση δεν ήταν «λείπει το `select`» — ήταν **«δύο μηχανές για την ίδια γλώσσα μηνυμάτων»**: κάθε ICU που
 * δέχεται ο browser και όχι το regex (`select`, ένθετα, `=N` στον πληθυντικό, CLDR κατηγορίες) θα έσπαγε
 * σιωπηλά **μόνο στα email**. Πλέον ο server ρωτά την **ίδια** μηχανή, με τις **ίδιες** επιλογές.
 *
 * ⚠️ **Δύο αποφάσεις που ΔΙΑΦΕΡΟΥΝ από τον client, επίτηδες**:
 *   1. **Παράμετρος που δεν δόθηκε μένει ορατή** ως `{name}` (όπως το i18next) — η FormatJS θα πετούσε
 *      `MissingValueError` και θα χανόταν **όλο** το μήνυμα. Ένα email με ένα κενό πεδίο είναι καλύτερο από ένα ωμό ICU.
 *   2. **Σπασμένο μήνυμα** (συντακτικό ICU) ⇒ επιστρέφεται το κείμενο όπως είναι **και καταγράφεται** (ο client το
 *      επιστρέφει σιωπηλά) — η αστοχία γίνεται ορατή στα logs, όχι μόνο στο inbox του παραλήπτη.
 *
 * ⚠️ **Κλειδί που ΔΕΝ βρίσκεται επιστρέφει τον εαυτό του** (όπως το i18next): η απουσία γίνεται **ορατή**
 * αντί να γίνει σιωπηλό κενό.
 */

import {
  type MessageFormatElement,
  isArgumentElement,
  isDateElement,
  isNumberElement,
  isPluralElement,
  isSelectElement,
  isTimeElement,
} from '@formatjs/icu-messageformat-parser';
import { IntlMessageFormat, type PrimitiveType } from 'intl-messageformat';
import { createModuleLogger } from '@/lib/telemetry';
import { getExplicitNamespace } from './namespace-compat';
import { absorbSentencePeriod } from './sentence-period';

const logger = createModuleLogger('bundle-translate');

/** Μεταφραστής με την υπογραφή που ζητούν τα καθαρά lib (`PriceLabelT`). */
export type BundleTranslate = (key: string, params?: Readonly<Record<string, unknown>>) => string;

/** `namespace → περιεχόμενο locale JSON`. */
export type LocaleBundles = Readonly<Record<string, unknown>>;

/**
 * 🔑 Οι επιλογές του client, **αυτούσιες**: το `i18next-icu` μεταγλωττίζει με `ignoreTag: true` (τα `<0></0>` του
 * `<Trans>` δεν είναι ICU tags). Ίδιες επιλογές ⇒ το ίδιο κείμενο πηγής αποδίδεται ίδια σε οθόνη και email.
 */
const ICU_OPTIONS = { ignoreTag: true } as const;

/** Μεταγλωττισμένο μήνυμα + τα ονόματα των παραμέτρων που ζητά (για την ορατή απουσία). */
interface CompiledMessage {
  readonly format: IntlMessageFormat;
  readonly variables: ReadonlySet<string>;
}

/**
 * Cache ανά `(γλώσσα, κείμενο)`. Πεπερασμένο εκ κατασκευής: τα κείμενα έρχονται από τα locale JSON του build.
 * `null` = το κείμενο δεν μεταγλωττίζεται (καταγράφηκε μία φορά, επιστρέφεται ως έχει).
 */
const compiled = new Map<string, CompiledMessage | null>();

/** Κάθε παράμετρος που ζητά το AST — και μέσα στους κλάδους `select` / `plural` / `selectordinal`. */
function collectVariables(elements: readonly MessageFormatElement[], into: Set<string>): Set<string> {
  for (const element of elements) {
    if (
      isArgumentElement(element) || isNumberElement(element) || isDateElement(element) || isTimeElement(element)
    ) {
      into.add(element.value);
    } else if (isSelectElement(element) || isPluralElement(element)) {
      into.add(element.value);
      for (const branch of Object.values(element.options)) collectVariables(branch.value, into);
    }
  }
  return into;
}

function compile(text: string, locale: string): CompiledMessage | null {
  const cacheKey = `${locale}\u0000${text}`;
  const cached = compiled.get(cacheKey);
  if (cached !== undefined) return cached;
  let entry: CompiledMessage | null;
  try {
    const format = new IntlMessageFormat(text, locale, undefined, ICU_OPTIONS);
    entry = { format, variables: collectVariables(format.getAst(), new Set()) };
  } catch (error) {
    logger.warn('Μήνυμα ICU που δεν μεταγλωττίζεται — αποδίδεται ως έχει', { locale, text, error: String(error) });
    entry = null;
  }
  compiled.set(cacheKey, entry);
  return entry;
}

/** Τιμή παρεμβολής ⇒ πρωτογενής τύπος της FormatJS (κείμενο/αριθμός μένουν ως έχουν· τα υπόλοιπα γίνονται κείμενο). */
function toPrimitive(value: unknown): PrimitiveType {
  return typeof value === 'string' || typeof value === 'number' ? value : String(value);
}

/** Οι τιμές για τη FormatJS: ό,τι δόθηκε + `{name}` για ό,τι ζητά το μήνυμα και **δεν** δόθηκε (ορατή απουσία). */
function valuesFor(
  variables: ReadonlySet<string>,
  params: Readonly<Record<string, unknown>>,
): Record<string, PrimitiveType> {
  const values: Record<string, PrimitiveType> = {};
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) values[name] = toPrimitive(value);
  }
  for (const name of variables) {
    if (!(name in values)) values[name] = `{${name}}`;
  }
  return values;
}

/**
 * Απόδοση ICU με την **ίδια** μηχανή του client (FormatJS `intl-messageformat`): παρεμβολή · `select` ·
 * `plural` (με `#` και `=N`) · `selectordinal` · ένθετα σκέλη. Οι κατηγορίες πληθυντικού/τακτικού έρχονται από το
 * CLDR **της `locale`** — γι' αυτό `locale` = η γλώσσα **των bundles**.
 */
export function formatBundleText(
  text: string,
  params?: Readonly<Record<string, unknown>>,
  locale = 'en',
): string {
  const safe = params ?? {};
  const message = compile(text, locale);
  if (message === null) return text;
  let rendered: string;
  try {
    rendered = String(message.format.format(valuesFor(message.variables, safe)));
  } catch (error) {
    logger.warn('Αποτυχία απόδοσης μηνύματος ICU — αποδίδεται ως έχει', { locale, text, error: String(error) });
    return text;
  }
  // Ο ΙΔΙΟΣ κανόνας τυπογραφίας με τον postProcessor του client: server και οθόνη γράφουν την ίδια πρόταση.
  return absorbSentencePeriod(rendered, safe);
}

/** Το κείμενο στη διαδρομή `a.b.c` — ή `undefined` αν δεν είναι φύλλο-κείμενο. */
function textAt(bundle: unknown, path: string): string | undefined {
  let node: unknown = bundle;
  for (const segment of path.split('.')) {
    node = typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[segment] : undefined;
  }
  return typeof node === 'string' ? node : undefined;
}

/**
 * Φτιάχνει μεταφραστή πάνω σε bundles. Κλειδί χωρίς `ns:` διαβάζεται από το `defaultNamespace`.
 * `locale` = η γλώσσα **των bundles** (κατηγορίες πληθυντικού/τακτικού· βλ. {@link formatBundleText}).
 */
export function createBundleTranslate(
  bundles: LocaleBundles,
  defaultNamespace: string,
  locale = 'en',
): BundleTranslate {
  return (key, params) => {
    // Η ΜΙΑ ερμηνεία του `ns:` (ίδια με το `useTranslation`, ADR-635 Φ C.23).
    const { namespace, bareKey } = getExplicitNamespace(key);
    const text = textAt(bundles[namespace ?? defaultNamespace], bareKey);
    return text === undefined ? key : formatBundleText(text, params, locale);
  };
}
