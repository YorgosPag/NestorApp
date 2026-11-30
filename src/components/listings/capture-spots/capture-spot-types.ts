/**
 * @fileoverview **Οι τύποι του χώρου εργασίας σημείων λήψης** — χωρίς καμία οθόνη (ADR-897 Φ3).
 * @module components/listings/capture-spots/capture-spot-types
 *
 * 🔴 **ΓΙΑΤΙ ΧΩΡΙΣΤΟ ΑΡΧΕΙΟ (CHECK 3.34 Κ2, ADR-744)**: ο φιλοξενούμενος (`CaptureSpotControl`, η φόρμα του φακέλου, το
 *   πάνελ του γραφείου) χρειάζεται **μόνο τα σχήματα**. Αν τα εισήγαγε από τον διάλογο ή τη λίστα, η στατική κλειστότητα
 *   του route slice θα περνούσε το όριο `next/dynamic` και θα κουβαλούσε **όλα** τα κλειδιά του χώρου εργασίας στο πρώτο
 *   καρέ — μετρημένο: `/o/[workspace]/listings/mandates/new` 21.801 > 19.860 και `/offers/[offerId]` 32.711 > 31.056.
 */

import type { MeasurementScaleSubject } from '@/lib/files/measurement-scale';
import type { SourceFrame } from '@/lib/listings/capture-spot-frame';

import type { FocalPointPhoto } from '../focal-point/use-photo-source';
import type { ListingMediaSubject } from '../media-thumbnail/listing-media-subject';

/** Μια φωτογραφία της αγγελίας, όπως τη χρειάζεται ο επεξεργαστής. */
export interface CaptureSpotPhoto {
  readonly id: string;
  readonly name: string;
  /** Μικρογραφία, όταν υπάρχει· αλλιώς εικονίδιο. */
  readonly thumbnailUrl: string | null;
  /**
   * 🖼️ ADR-897 §3.8 — από πού έρχονται τα bytes της **μεγάλης** προεπισκόπησης: παράγωγο του server στο μέγεθος του
   * κουτιού (ADR-899), **μόνο** από τον φρουρούμενο proxy (`guardedMediaSubject` — ποτέ το μόνιμο `downloadUrl`).
   */
  readonly subject: ListingMediaSubject;
}

/** Μια **δηλωμένη** κάτοψη της αγγελίας — τα bytes από τον φρουρούμενο δρόμο (`use-photo-source`). */
export interface CaptureSpotFloorplan {
  readonly id: string;
  readonly name: string;
  readonly source: FocalPointPhoto;
  /**
   * 📍 ADR-897 §3.7 — το **τρέχον** παράθυρο της πηγής της εικόνας (κάτοψη DXF/PDF)· `null` για εικόνα. Με αυτό τα σημεία
   * που δηλώθηκαν σε παλιότερη απόδοση επαναπροβάλλονται, και οι νέες θέσεις σφραγίζονται.
   */
  readonly frame: SourceFrame | null;
  /**
   * 📏 ADR-340 §3.13 — **ποιο αρχείο** κρατά την κλίμακα μέτρησης (PDF/εικόνα)· `null` για DXF, που μετρά σε μέτρα από
   * τις μονάδες του σχεδίου. Η ΙΔΙΑ δήλωση με τον θεατή του γραφείου.
   */
  readonly scale?: MeasurementScaleSubject | null;
}
