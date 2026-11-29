/**
 * @fileoverview **«Τα bytes δεν δίνουν σχέδιο»** — η ΜΙΑ εξαίρεση που ο γραφέας της εικόνας δημοσίευσης **καταγράφει**
 * (ADR-922 · §3.13). Κάθε άλλη εξαίρεση (δίκτυο, αποθήκευση, λείπει native binding) πετά και **δεν** καταγράφεται.
 * @module services/floorplans/publish-raster-error
 *
 * 🔑 Ζει χωριστά ώστε **όλοι** οι κλάδοι απόδοσης (DXF · PDF) να ρίχνουν τον ίδιο τύπο και ο γραφέας να ρωτά **ένα**
 * `instanceof` — δεύτερη κλάση ανά είδος θα ήταν δεύτερη πόρτα για να ξεφύγει ένα `failed` ως βλάβη υποδομής.
 */

import type { PublishRasterFailure } from './publish-raster';

export class PublishRasterContentError extends Error {
  constructor(readonly failure: PublishRasterFailure, message: string) {
    super(message);
    this.name = 'PublishRasterContentError';
  }
}
