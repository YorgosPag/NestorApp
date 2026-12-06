#!/usr/bin/env node
/**
 * CHECK 3.120 — **Η ΠΥΛΗ ΤΟΥ ΕΝΟΣ ΓΡΑΦΕΑ ΤΟΥ `navigation_companies`** (ADR-801 §2.22).
 *
 * Η ΕΡΩΤΗΣΗ: «αγγίζει κάποιος τον κατάλογο πλοήγησης ΕΞΩ από τον έναν γραφέα — δηλαδή χωρίς τον κριτή εμβέλειας που
 * αποφασίζει "πλατφόρμα ή χώρος", με διπλότυπο και διαγραφή που ξεφεύγουν σε ξένο χώρο;»
 *
 * 🔴 Μετρημένο 2026-12-06: έξι γραφείς χωρίς κοινό σημείο. Η διαγραφή έσβηνε την επαφή σε ΟΛΟΥΣ τους χώρους, ο έλεγχος
 * διπλότυπου ήταν καθολικός, και η αυτόματη καταχώριση της δημιουργίας έργου έγραφε χωρίς χώρο. Οι κανόνες
 * (`write: if false`) κλείνουν τον πελάτη, ΟΧΙ το Admin SDK: ένας δεύτερος `db.collection(COLLECTIONS.NAVIGATION)…set(…)`
 * τα ξανανοίγει όλα.
 *
 * Δύο σύνορα (ίδια κρίση με 3.113, `lib/write-authority/symbol-owner-gate`):
 *   - στο `src/` — κάθε χρήση της συλλογής (και των ψευδωνύμων της) μόνο από δηλωμένο κάτοχο, με λόγο·
 *   - στο MCP — το `navigation_companies` ΟΧΙ στη λίστα απευθείας εγγραφής.
 *
 * @see docs/gates/3.120.md
 */

'use strict';

const { defineSymbolOwnerGate } = require('./lib/write-authority/symbol-owner-gate');
const { MCP_ACCESS_CONTROL, mcpAllowListFindings } = require('./lib/write-authority/mcp-write-allowlist');

const REGISTRY_FILE = '.navigation-company-authority.json';

function mcpFindings(root, input, STATES) {
  return mcpAllowListFindings(input, STATES, {
    forbidden: /['"`]navigation_companies['"`]/,
    detail: '`navigation_companies` στη λίστα απευθείας εγγραφής του MCP — παρακάμπτει τον γραφέα και τον κριτή εμβέλειας',
  });
}

const { measure, report, main, loadRegistry, STATES, BLOCKING } = defineSymbolOwnerGate({
  check: '3.120',
  skipEnv: 'SKIP_NAVIGATION_COMPANY_AUTHORITY',
  ok: 'ο κατάλογος πλοήγησης έχει ΕΝΑΝ γραφέα — κάθε καρφίτσα ξέρει αν είναι της πλατφόρμας ή ενός χώρου',
  registryFile: REGISTRY_FILE,
  outsideState: 'navigation-company-touched-outside-owner',
  extraFindings: mcpFindings,
  report: {
    title: '📌 CHECK 3.120 — Πύλη του ενός γραφέα του καταλόγου πλοήγησης (ADR-801 §2.22)',
    width: 40,
    remedy: [
      'ΘΕΡΑΠΕΙΑ: προσθήκη/αφαίρεση → `addNavigationCompany` / `removeNavigationCompany` (src/server/navigation/navigation-company-writer.ts).',
      `Νέος αναγνώστης = γραμμή στο ${REGISTRY_FILE}, με λόγο. Το MCP δεν γράφει ποτέ απευθείας.`,
    ],
  },
});

if (require.main === module) process.exit(main());

module.exports = { measure, report, main, loadRegistry, STATES, BLOCKING, REGISTRY_FILE, MCP_ACCESS_CONTROL };
