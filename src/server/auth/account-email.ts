import 'server-only';

/**
 * @fileoverview ADR-945 §8.4 Φ3α — **η επιβεβαιωμένη διεύθυνση ενός λογαριασμού, για να τη δώσουμε σε τρίτον**.
 * @related server/auth/mailbox-proof-custody.ts (η αυθεντία του «αποδεδειγμένου γραμματοκιβωτίου») ·
 *   server/issuance-invitations/issuance-owner-direct.ts (ο πρώτος καλών: στοιχεία ιδιοκτήτη μετά την αποδοχή)
 * @module server/auth/account-email
 *
 * 🔑 **Μόνο από το Auth, μόνο επιβεβαιωμένη** (`emailVerified`): μια διεύθυνση που δίνουμε σε άλλον άνθρωπο πρέπει να είναι
 *    του κατόχου — ποτέ από token (μπορεί να είναι μπαγιάτικο, ADR-853 §15), ποτέ ανεπιβεβαίωτη.
 * ⚠️ **Δεν πετά ποτέ**: καλείται μετά από γεγονός που έχει ήδη καταγραφεί· «δεν ξέρουμε» = `null`, και ο καλών λέει
 *    την αλήθεια που μένει («θα επικοινωνήσει μαζί σας»).
 */

import { getAdminAuth } from '@/lib/firebaseAdmin';
import { normaliseChannelEmail } from '@/lib/contact/channel-email';
import { getErrorMessage } from '@/lib/error-utils';
import { createModuleLogger } from '@/lib/telemetry';

const logger = createModuleLogger('account-email');

/** Η επιβεβαιωμένη, κανονικοποιημένη διεύθυνση του λογαριασμού — ή `null` (καμία · ανεπιβεβαίωτη · το Auth δεν απάντησε). */
export async function readVerifiedAccountEmail(uid: string): Promise<string | null> {
  try {
    const record = await getAdminAuth().getUser(uid);
    const email = record.email?.trim() ?? '';
    return record.emailVerified && email !== '' ? normaliseChannelEmail(email) : null;
  } catch (error) {
    logger.warn('Ο λογαριασμός δεν διαβάστηκε — δεν δίνεται διεύθυνση', { error: getErrorMessage(error) });
    return null;
  }
}
