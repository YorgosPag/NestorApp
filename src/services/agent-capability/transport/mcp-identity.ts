/**
 * Ταυτότητα στο σύνορο MCP — από Bearer token σε `CapabilityContext`
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ⛔ ΓΙΑΤΙ ΑΥΤΟ ΔΕΝ ΜΠΗΚΕ ΜΕΣΑ ΣΤΟ `buildRequestContext()`
 * ─────────────────────────────────────────────────────────────────────────────
 * Ο προφανής δρόμος θα ήταν να μάθει το κεντρικό `buildRequestContext()` να
 * δέχεται και OAuth tokens — ένα σημείο, όλα τα routes. **Θα ήταν σοβαρό
 * σφάλμα.** Κάθε route του `src/app/api/` περνά από εκεί· ένα token που ο
 * χρήστης ενέκρινε για `boq:read` θα γινόταν αυτομάτως δεκτό και στο
 * `/api/admin/*`. Αυτό είναι ακριβώς η παραβίαση που το πρότυπο ονομάζει
 * θεμελιώδη:
 *
 * > «When an MCP server doesn't verify that tokens were specifically intended
 * >  for it… it may accept tokens originally issued for other services. This
 * >  breaks a fundamental OAuth security boundary.»
 *
 * Άρα η ανάλυση OAuth ζει **εδώ**, στο ένα path που έχει ακροατήριο. Το
 * `buildRequestContext()` μένει ανέγγιχτο: μηδενική επιφάνεια επίδρασης στα
 * υπόλοιπα ~200 routes.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * ΔΥΟ ΕΙΔΗ ΔΙΑΠΙΣΤΕΥΤΗΡΙΩΝ, ΜΙΑ ΕΞΟΔΟΣ
 * ─────────────────────────────────────────────────────────────────────────────
 * - **OAuth access token** — εξωτερικοί πράκτορες (Claude Desktop, Cursor).
 *   Ελέγχεται ακροατήριο **και** scope.
 * - **Firebase ID token** — δικοί μας καταναλωτές (curl, δικό μας UI). Δεν
 *   περνά από consent γιατί δεν υπάρχει τρίτος: ο χρήστης μιλά στον εαυτό του.
 *
 * ⚠️ Το fallback καλείται **μόνο όταν υπάρχει Bearer token**. Το
 * `buildRequestContext()` έχει σκόπιμο bypass σε `NODE_ENV=development` όταν
 * **δεν** βρει διαπιστευτήρια· καλώντας το χωρίς token, το MCP endpoint θα ήταν
 * τοπικά ορθάνοιχτο και τα tests θα περνούσαν πράσινα χωρίς να ελέγξουν τίποτα.
 *
 * @module services/agent-capability/transport/mcp-identity
 * @see ADR-734 §7.1, ADR-738 §7
 */

import 'server-only';

import type { NextRequest } from 'next/server';

import { buildRequestContext } from '@/lib/auth/auth-context';
import { extractBearerToken } from '@/lib/auth/token-credentials';
import { isAuthenticated, isValidGlobalRole } from '@/lib/auth/types';
import { ADMINISTRATIVE_ROLES } from '@/lib/auth/roles';
import { decideBoundaryCeiling, type RoutePolicy } from '@/lib/auth/route-policy-ceiling';
import { generateRequestId } from '@/services/enterprise-id.service';
import {
  getMcpResourceUri,
  getPublicBaseUrl,
  MCP_REQUIRED_SCOPE,
  OAUTH_PATHS,
  type OAuthScope,
} from '@/lib/oauth/oauth-config';
import { lookupToken } from '@/lib/oauth/oauth-token-store';
import type { CapabilityContext } from '../registry';

// ============================================================================
// ΡΟΛΟΙ
// ============================================================================

/**
 * Οι καθολικοί ρόλοι που το capability layer θεωρεί διαχειριστικούς.
 *
 * ✅ **Η παγίδα που περιέγραφε αυτό το σχόλιο ΔΕΝ ΥΠΑΡΧΕΙ ΠΙΑ** (ADR-801 Φάση 3):
 * το `isAdminRole()` του `security-policy.ts` — λίστα `['admin','broker',
 * 'builder']`, **άλλο λεξιλόγιο** από παλαιότερο σύστημα ρόλων, που επέστρεφε
 * `false` για `'company_admin'` — **διαγράφηκε** μαζί με το `ADMIN_ROLES` του,
 * αφού μετρήθηκε ότι είχε **μηδέν** καταναλωτές. *Ένα σχόλιο δεν είναι
 * φρουρός* (CHECK 3.36): η αφαίρεση του δολώματος είναι η θεραπεία.
 *
 * ✅ **ADR-801 §2.18 — η κρίση ζει στον κριτή, όχι σε δική μας λίστα.** Η ερώτηση
 * *«ποιον θεωρεί διαχειριστή το επίπεδο ικανοτήτων του AI agent;»* είναι το ταβάνι
 * `ADMINISTRATIVE_ROLES`, το ίδιο με των διαχειριστικών πορτών. Ρωτιέται ο
 * `decideBoundaryCeiling` πάνω σε **μία** δήλωση. Μετακινείται στο `decideCapability`
 * όταν αποκτήσει τη δική του ικανότητα στο `PERMISSIONS`.
 */
export const AGENT_ADMIN_CAPABILITY = {
  requiredGlobalRoles: ADMINISTRATIVE_ROLES,
} as const satisfies RoutePolicy;

/**
 * Το `globalRole` της εγγραφής token είναι `string` (από τη βάση): άγνωστη τιμή ⇒
 * όχι διαχειριστής. Η εγγραφή token δεν κουβαλά MFA· η δήλωση δεν το απαιτεί.
 */
function isAdminGlobalRole(globalRole: string, mfaEnrolled: boolean): boolean {
  return (
    isValidGlobalRole(globalRole) &&
    decideBoundaryCeiling({ globalRole, mfaEnrolled }, AGENT_ADMIN_CAPABILITY).verdict === 'granted'
  );
}

// ============================================================================
// ΑΠΟΤΕΛΕΣΜΑΤΑ
// ============================================================================

export type IdentityFailureKind = 'unauthenticated' | 'invalid_token' | 'insufficient_scope';

export interface IdentityFailure {
  readonly kind: IdentityFailureKind;
  readonly status: 401 | 403;
  /** Έτοιμη τιμή για τον header `WWW-Authenticate`. */
  readonly challenge: string;
}

export type McpIdentity =
  | { readonly ok: true; readonly context: CapabilityContext; readonly scopes: readonly OAuthScope[] }
  | { readonly ok: false; readonly failure: IdentityFailure };

// ============================================================================
// CHALLENGES
// ============================================================================

function resourceMetadataUrl(): string {
  return `${getPublicBaseUrl()}${OAUTH_PATHS.WELL_KNOWN_PRM}`;
}

/**
 * `401` challenge — RFC 9728 §5.1.
 *
 * Το `resource_metadata` είναι ο **μοναδικός** τρόπος που ένας client μαθαίνει
 * πού να ζητήσει token. Το `scope` προστίθεται κατά SHOULD του προτύπου, ώστε
 * ο client να ζητήσει το ελάχιστο αντί για ό,τι υπάρχει.
 */
export function buildUnauthenticatedChallenge(): string {
  return `Bearer resource_metadata="${resourceMetadataUrl()}", scope="${MCP_REQUIRED_SCOPE}"`;
}

/**
 * `401` challenge για token που **προσκομίστηκε αλλά δεν ισχύει** — RFC 6750 §3.1.
 *
 * ⚠️ **Η διάκριση από το `buildUnauthenticatedChallenge()` δεν είναι φιλολογική.**
 * Το RFC 6750 ορίζει ότι το 401 *χωρίς* `error` σημαίνει «δεν έστειλες
 * διαπιστευτήρια», ενώ το `error="invalid_token"` σημαίνει «το έστειλες, είναι
 * άχρηστο». Οι MCP clients αντιδρούν **διαφορετικά**: το πρώτο τους λέει να
 * ξεκινήσουν ροή discovery + συγκατάθεσης· το δεύτερο, να **ανανεώσουν σιωπηλά**
 * με το refresh token. Χωρίς τη διάκριση, ένα access token που απλώς έληξε μετά
 * από μία ώρα εμφανίζεται στον client ως «δεν έχεις πρόσβαση» — και ο χρήστης
 * καλείται να ξαναδώσει συγκατάθεση για κάτι που ήδη ενέκρινε.
 *
 * ⚠️ Το `error_description` είναι **ενιαίο επίτηδες**. Ο `lookupToken()` ελέγχει
 * με συγκεκριμένη σειρά ώστε ένα ληγμένο token για λάθος ακροατήριο να μην
 * αποκαλύπτει ποιο από τα δύο έφταιγε· αν το αντιγράφαμε εδώ ανά `rejection`,
 * ο header θα ξανάνοιγε ακριβώς αυτό το κανάλι πληροφορίας.
 */
export function buildInvalidTokenChallenge(): string {
  return (
    `Bearer error="invalid_token", ` +
    `error_description="The access token is expired, revoked, or otherwise invalid", ` +
    `resource_metadata="${resourceMetadataUrl()}", scope="${MCP_REQUIRED_SCOPE}"`
  );
}

/** `403` challenge για ανεπαρκές scope — RFC 6750 §3.1 + βήμα step-up. */
export function buildInsufficientScopeChallenge(): string {
  return (
    `Bearer error="insufficient_scope", scope="${MCP_REQUIRED_SCOPE}", ` +
    `resource_metadata="${resourceMetadataUrl()}"`
  );
}

function unauthenticated(): McpIdentity {
  return {
    ok: false,
    failure: { kind: 'unauthenticated', status: 401, challenge: buildUnauthenticatedChallenge() },
  };
}

function invalidToken(): McpIdentity {
  return {
    ok: false,
    failure: { kind: 'invalid_token', status: 401, challenge: buildInvalidTokenChallenge() },
  };
}

function insufficientScope(): McpIdentity {
  return {
    ok: false,
    failure: { kind: 'insufficient_scope', status: 403, challenge: buildInsufficientScopeChallenge() },
  };
}

// ============================================================================
// ΑΝΑΛΥΣΗ
// ============================================================================

/**
 * Bearer token → `CapabilityContext`.
 *
 * Σειρά: OAuth πρώτα (είναι η κανονική διαδρομή για εξωτερικούς πράκτορες),
 * Firebase δεύτερο. Ένα OAuth token που απορρίφθηκε για **ακροατήριο** ή
 * **ανάκληση** δεν πέφτει σε fallback — θα ήταν σαν να λέμε «δεν είσαι δεκτός
 * ως πράκτορας, ας δούμε μήπως περνάς ως χρήστης», δηλαδή παράκαμψη του ίδιου
 * ελέγχου που μόλις απέτυχε. Μόνο το `not_found` (δηλαδή «δεν είναι καν δικό
 * μας OAuth token») συνεχίζει προς Firebase.
 */
export async function resolveMcpIdentity(request: NextRequest): Promise<McpIdentity> {
  const token = extractBearerToken(request);
  if (token === null) return unauthenticated();

  const audience = getMcpResourceUri();
  const lookup = await lookupToken(token, 'access', audience);

  if (lookup.ok) {
    const { record } = lookup;
    if (!record.scopes.includes(MCP_REQUIRED_SCOPE)) return insufficientScope();

    return {
      ok: true,
      scopes: record.scopes,
      context: {
        companyId: record.companyId,
        isAdmin: isAdminGlobalRole(record.globalRole, false),
        requestId: generateRequestId(),
      },
    };
  }

  if (lookup.rejection !== 'not_found') return invalidToken();

  return resolveFirebaseIdentity(request);
}

/**
 * Διαδρομή για **δικούς μας** καταναλωτές (Firebase ID token / session cookie).
 *
 * Δεν εμπλέκεται scope: ο χρήστης δεν εξουσιοδοτεί τρίτον, μιλά ο ίδιος. Το
 * scope είναι έννοια *ανάθεσης*· χωρίς ανάθεση δεν έχει τι να περιορίσει.
 */
async function resolveFirebaseIdentity(request: NextRequest): Promise<McpIdentity> {
  const ctx = await buildRequestContext(request);
  // `invalid_token`, όχι `unauthenticated`: εδώ φτάνουμε **μόνο** όταν υπήρχε
  // Bearer token (βλ. `resolveMcpIdentity`). Αν το Firebase το απορρίψει, ο
  // client έστειλε διαπιστευτήριο που δεν ισχύει — δεν παρέλειψε να στείλει.
  if (!isAuthenticated(ctx)) return invalidToken();

  return {
    ok: true,
    scopes: [MCP_REQUIRED_SCOPE],
    context: {
      companyId: ctx.companyId,
      isAdmin: isAdminGlobalRole(ctx.globalRole, ctx.mfaEnrolled),
      requestId: generateRequestId(),
    },
  };
}
