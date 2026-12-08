/**
 * ΤΟ ΠΕΡΙΒΑΛΛΟΝ ΕΚΤΕΛΕΣΗΣ ΤΟΥ knip — ΕΝΑ ΣΗΜΕΙΟ (CHECK 3.22 · G15 · deadcode:delete)
 *
 * 🔴 ΤΟ ΠΕΡΙΣΤΑΤΙΚΟ (2026-12-08). Το CHECK 3.22 μπλόκαρε commit **δύο φορές στις δύο** με
 * `RangeError: Array buffer allocation failed` μέσα στο `oxc-parser` — καμία ετυμηγορία, όχι
 * εύρημα. Αιτία: ο parser του knip τρέχει σε «raw transfer», που δεσμεύει **ένα `ArrayBuffer`
 * 6 GiB** ανά buffer (`oxc-parser/src-js/raw-transfer/common.js`, `createBuffer`). Στο Linux είναι
 * μόνο εικονική μνήμη· στα **Windows** χρεώνεται στο όριο δέσμευσης (RAM + pagefile), οπότε
 * υπό πίεση μνήμης η δέσμευση **αρνείται**. Είναι γνωστό και τεκμηριωμένο πρόβλημα του knip:
 * https://knip.dev/reference/known-issues («Raw transfer memory errors» — «Windows with
 * Node.js >=22»), με επίσημη θεραπεία `KNIP_DISABLE_RAW_TRANSFER=1` (knip ≥ 6.20.0).
 *
 * Η θεραπεία **δεν** χαλαρώνει τον έλεγχο: το knip περνά στην κανονική διαδρομή του parser,
 * με το ίδιο AST και την ίδια ανάλυση — μόνο πιο αργά. Γι' αυτό κλείνει **μόνο** στα Windows·
 * στο CI (Linux) η γρήγορη διαδρομή μένει.
 *
 * ⚠️ **ΚΑΘΕ spawn του knip περνά `env: knipEnv()`.** Άγκυρα: `scripts/__tests__/knip-env.test.js`
 * σαρώνει τα `scripts/**` για spawn του knip χωρίς αυτό. Ρητή τιμή του ανθρώπου στο περιβάλλον
 * (π.χ. `KNIP_DISABLE_RAW_TRANSFER=0` για μέτρηση) **κερδίζει** — δεν την πατάμε.
 *
 * @module scripts/lib/knip/env
 */

'use strict';

/** Η μεταβλητή που αναγνωρίζει το knip (≥ 6.20.0, `dist/typescript/ast-nodes.js`). */
const DISABLE_RAW_TRANSFER_VAR = 'KNIP_DISABLE_RAW_TRANSFER';

/** Πλατφόρμες όπου η δέσμευση 6 GiB χρεώνεται στο όριο δέσμευσης και αποτυγχάνει υπό πίεση. */
const RAW_TRANSFER_UNSAFE_PLATFORMS = new Set(['win32']);

/**
 * Το περιβάλλον με το οποίο τρέχει κάθε knip.
 * @param {{platform?: string, baseEnv?: NodeJS.ProcessEnv}} [options]
 * @returns {NodeJS.ProcessEnv}
 */
function knipEnv({ platform = process.platform, baseEnv = process.env } = {}) {
  const env = { ...baseEnv };
  if (RAW_TRANSFER_UNSAFE_PLATFORMS.has(platform) && env[DISABLE_RAW_TRANSFER_VAR] === undefined) {
    env[DISABLE_RAW_TRANSFER_VAR] = '1';
  }
  return env;
}

module.exports = { knipEnv, DISABLE_RAW_TRANSFER_VAR, RAW_TRANSFER_UNSAFE_PLATFORMS };
