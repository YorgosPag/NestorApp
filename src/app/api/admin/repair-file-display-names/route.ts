/**
 * =============================================================================
 * ΕΠΙΣΚΕΥΗ ΑΥΤΟΜΑΤΩΝ ΟΝΟΜΑΤΩΝ ΑΡΧΕΙΩΝ — PROTECTED ROUTE (bypass role only)
 * =============================================================================
 *
 * GET  → dry-run: ποια ονόματα / ετικέτες / δεσμοί θα άλλαζαν, χωρίς καμία εγγραφή.
 * POST → εκτέλεση (σφραγίδα CDC μέσω `flushInBatches`, audit από τον envelope — ADR-704).
 *
 * Τι: ονόματα που έγραψε ο server χωρίς μεταφραστή («floorplans floor-floorplan - SP»), η παλιά χειρόγραφη
 * ετικέτα ορόφου («… - Όροφος 3 - floor-3») και αρχεία ορόφου χωρίς `linkedTo` στο κτίριο. Ποτέ μετονομασία
 * ανθρώπου — βλ. `lib/files/file-display-name-repair`.
 *
 * @see ADR-031 · ADR-887
 */

import 'server-only';

import { createMigrationRoute } from '@/lib/admin-migration-runner';
import { runFileDisplayNameRepair } from '@/server/files/file-display-name-repair.server';

export const maxDuration = 300;

export const { GET, POST } = createMigrationRoute({
  name: 'repair-file-display-names',
  // CHECK 3.78 (ADR-855) — η βαθμίδα δηλωμένη εδώ, ορατή στην ανασκόπηση· ο τύπος την κλειδώνει σε ό,τι επιβάλλει η factory.
  category: 'SENSITIVE',
  run: async (db, { dryRun, performer }) => {
    const report = await runFileDisplayNameRepair(db, dryRun, performer);
    return {
      body: { ...report },
      audit: {
        scanned: report.scanned,
        repaired: report.repairs.length,
        written: report.written,
        missingLabels: report.missingLabels.length,
        repairedIds: report.repairs.map((r) => r.id),
      },
    };
  },
});
