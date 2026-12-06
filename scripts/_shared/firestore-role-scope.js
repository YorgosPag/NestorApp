'use strict';

/**
 * CHECK 3.35 — ΚΑΝΟΝΑΣ 5 (R5): «ο ΡΟΛΟΣ του καλούντος αποφασίζει ΑΝ εφαρμόζεται το φίλτρο χώρου».
 *
 * Χωριστό module από τον σαρωτή (μία ευθύνη): ο σαρωτής κρίνει «υπάρχει φίλτρο;» (R1–R3), εδώ
 * κρίνεται «ποιος αποφασίζει αν εφαρμόζεται;». Καλείται ΜΕΤΑ τον R2, πάνω στο ίδιο σημείο.
 *
 * @module scripts/_shared/firestore-role-scope
 * @see ADR-747 §R5 · ADR-702 §10 · ADR-801 §2.11 (ο ορισμός «συνθήκη ρόλου καλούντος»)
 */

const ts = require('typescript');

// «Συνθήκη ΑΠΟΚΛΕΙΣΤΙΚΑ ρόλου καλούντος» έχει ΗΔΗ έναν ορισμό, του CHECK 3.68 (Κ1′). Δεύτερος εδώ
// θα απέκλινε σιωπηλά (το `isSuperAdmin` του ενός, το `ctx.globalRole !==` του άλλου).
const { isCallerRoleExpression, collectRoleLocals } = require('../lib/authority-registry/role-guards');

// ---------------------------------------------------------------------------
// ΚΑΝΟΝΑΣ 5 — ο ΡΟΛΟΣ του καλούντος αποφασίζει ΑΝ εφαρμόζεται το φίλτρο χώρου (ADR-747 §R5)
// ---------------------------------------------------------------------------
//
// 🔴 Το κενό που άφησε περάσει 6 διαδρομές (ADR-702 §10): ο R2 ρωτά «υπάρχει `where(companyId)`;»
// ΑΝΑ ΣΗΜΕΙΟ (επίτηδες, βλ. `tenantShapeOf`). Ένα `where(companyId)` μέσα σε `if (!isSuperAdmin)`
// μετρούσε πράσινο· και το εναλλακτικό `collection(X).get()` στον κλάδο του ρόλου μετρούσε «εκτός
// εμβέλειας» (χωρίς where). Το ερώτημα που έλειπε: **ποιος αποφασίζει αν εφαρμόζεται;** Η μόνη
// νόμιμη απάντηση είναι το SSoT εμβέλειας (ADR-702 · ADR-356), που τιμά τη δήλωση χώρου. Ο ρόλος
// μόνος του ΔΕΝ ξέρει σε ποιον χώρο στέκεται ο καλών.
//
// ⚠️ ΤΙ ΔΕΝ ΕΙΝΑΙ R5: `if (filterCompanyId)` (τιμή από το SSoT) · ο προαιρετικός μισθωτής των
// βοηθών του ADR-742 (κλάδος = ο κόμβος του βοηθού, όχι `if`) · ο ρόλος που ΑΡΝΕΙΤΑΙ πριν το
// ερώτημα (Κ1′ του 3.68) · boolean ΠΑΡΑΜΕΤΡΟΣ (δεν ξέρουμε από πού ήρθε — η άγνοια δεν είναι ενοχή).

/** Η συνθήκη ενός κόμβου-κλάδου, ή `null` όταν ο «κλάδος» είναι βοηθός SSoT. */
function branchCondition(node) {
  if (ts.isIfStatement(node)) return node.expression;
  if (ts.isConditionalExpression(node)) return node.condition;
  return null;
}

function isRoleBranch(node, roleLocals) {
  const cond = branchCondition(node);
  return cond !== null && isCallerRoleExpression(cond, roleLocals);
}

/** Ζει ο κόμβος (μέσα στη συνάρτησή του) στο σώμα κλάδου που αποφασίζει ο ρόλος; */
function insideRoleBranch(node, roleLocals) {
  for (let n = node; n && n.parent; n = n.parent) {
    const p = n.parent;
    if (ts.isFunctionLike(p)) return false;
    const inBody = (ts.isIfStatement(p) && (p.thenStatement === n || p.elseStatement === n))
      || (ts.isConditionalExpression(p) && (p.whenTrue === n || p.whenFalse === n));
    if (inBody && isRoleBranch(p, roleLocals)) return true;
  }
  return false;
}

function isWithin(node, ancestor) {
  for (let n = node; n; n = n.parent) if (n === ancestor) return true;
  return false;
}

const R5_CURE ='θεραπεία: resolveTenantListScopeFromUrl + tenantScopedCollection(scope) (λίστα) '
  + 'ή resolveSuperAdminProjectScope (δεδομένα έργου) — ADR-702 §10';

/**
 * Μετατρέπει το κριμένο σημείο σε R5 όταν ο ρόλος αποφασίζει την εμβέλειά του. Κρίνεται ΜΕΤΑ τον
 * R2, και μόνο σε συλλογή με μισθωτή `companyId`: εξαίρεση με λόγο, υποσυλλογή κάτω από `.doc()`
 * και `mode: none` μένουν ό,τι ήταν.
 */
function withRoleScope(site, roleLocals, judged) {
  if (judged.status === 'exempt' || judged.tenantMode !== 'companyId' || site.docScoped) return judged;
  const tenantClauses = site.clauses.filter((cl) => cl.field === 'companyId');
  let detail = null;
  // (α) Το φίλτρο είναι ΥΠΟ ΣΥΝΘΗΚΗ μόνο αν η ρίζα ζει ΕΞΩ από τον κλάδο του: ολόκληρο ερώτημα μέσα
  // στο `else` ενός `if (isSuperAdmin)` φιλτράρει ΠΑΝΤΑ όταν τρέχει — το ελάττωμα είναι ο ΑΔΕΛΦΟΣ
  // του χωρίς φίλτρο, που τον πιάνει το (β). Μετρημένο: χωρίς αυτόν τον όρο, 2 ευρήματα για 1 βλάβη.
  const conditional = (cl) => cl.branch && isRoleBranch(cl.branch.id, roleLocals)
    && !(site.rootNode && isWithin(site.rootNode, cl.branch.id));
  if (tenantClauses.some(conditional)) {
    detail = 'το where(companyId) εφαρμόζεται ΜΟΝΟ σε κλάδο που αποφασίζει ο ρόλος του καλούντος';
  } else if (tenantClauses.length === 0 && site.rootNode && insideRoleBranch(site.rootNode, roleLocals)) {
    detail = 'ερώτημα ΧΩΡΙΣ φίλτρο χώρου μέσα σε κλάδο που αποφασίζει ο ρόλος του καλούντος';
  }
  if (detail === null) return judged;
  return { ...judged, rule: 'R5-role-scope', status: 'role-scoped', detail: `${detail} — ${R5_CURE}` };
}

module.exports = { withRoleScope, collectRoleLocals };
