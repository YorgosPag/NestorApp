/**
 * @fileoverview **Η σύμβαση συντεταγμένων κάτοψης PDF**: px κόσμου ανά pt σελίδας — ΜΙΑ τιμή για editor και gallery.
 * @module lib/pdf/pdf-world-scale
 *
 * 🔑 Ο editor (`PDF_RENDER_CONFIG.PLAN_RENDER_SCALE`, ADR-929 §6.21.5) αποθηκεύει πολύγωνα σε αυτόν τον χώρο, και το gallery
 *   (`PDF_WORLD_SCALE`, ADR-340) τα δείχνει στον ίδιο. Οι έλξεις του gallery (ADR-941 `readVectorContent`) διαβάζουν τα
 *   διανύσματα της σελίδας σε αυτήν την κλίμακα, ώστε να βγαίνουν **κατευθείαν** σε px κόσμου.
 * ⚠️ Μέχρι τις 2026-11-30 ήταν δύο χωριστές σταθερές που ταίριαζαν μόνο «κατά σύμβαση»· τώρα και οι δύο εισάγουν αυτήν.
 *   Ποτέ ανάλυση απόδοσης: η βάση/λεπτομέρεια του gallery έχουν δική τους ανάλυση (`lib/pdf/pdf-pixel-budget`).
 */

/** Px κόσμου ανά pt PDF. */
export const PDF_PLAN_PX_PER_PT = 2;
