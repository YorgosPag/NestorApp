/**
 * @fileoverview **Ο κινητήρας του αυτόματου σημείου εστίασης, δεμένος στο `sharp` της εφαρμογής** (ADR-880 · ADR-957 §3.25 Β4).
 * @related ADR-880 · public-shelf-sanitise · lib/listings/photo-focal-point
 * @module services/listings/public-shelf-focal-point
 *
 * 🔑 Ο κινητήρας ζει στο `lib/images/image-focal-point` — **ένας**, κοινός με τα Cloud Functions (ADR-874), όπου ο
 *    trigger ανεβάσματος γράφει το `FileRecord.imageFocalPoint`. Εδώ μένει **μόνο** το δέσιμο: το `sharp` αυτού του
 *    runtime και η καταγραφή της αποτυχίας. Οι παγίδες του `attention` και η μέθοδος τεκμηριώνονται **εκεί**.
 *
 * ⚠️ **SERVER-ONLY** (`sharp` εγγενές).
 */

import sharp from 'sharp';

import { focalPointDetector } from '@/lib/images/image-focal-point';
import { createModuleLogger } from '@/lib/telemetry';

const logger = createModuleLogger('public-shelf-focal-point');

const detector = focalPointDetector(sharp, (error) => {
  logger.debug('Το σημείο προσοχής δεν υπολογίστηκε — η φωτογραφία μένει στο κέντρο', {
    error: error instanceof Error ? error.message : String(error),
  });
});

/** Το σημείο προσοχής ενός αγωγού **ήδη στραμμένου** — για τον καθαριστή, πάνω στην ίδια αποκωδικοποίηση. */
export const detectFocalPoint = detector.detectFocalPoint;

/** Το σημείο προσοχής από bytes — αυτοθεραπεία του ραφιού, πρόταση του επεξεργαστή. */
export const detectFocalPointInBytes = detector.detectFocalPointInBytes;
