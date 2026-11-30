/**
 * @fileoverview **Η ΔΗΛΩΜΕΝΗ ΑΠΟΥΣΙΑ ΕΙΚΟΝΑΣ** — το πλαίσιο που **λέει** «δεν υπάρχει εικόνα», με τη θεραπεία του.
 * @related ADR-777 §8.70 · §25.5.2 · MapOrAbsenceCover (ο πρώτος καταναλωτής) · ADR-866 §2.13 (κάρτα φακέλου)
 * @module components/listing-map-snapshot/AbsenceCover
 *
 * 🔑 **Εξήχθη όταν απέκτησε καταναλωτή ΧΩΡΙΣ χάρτη** (N.0.2): η κάρτα «Οι φάκελοί μου» δείχνει την ίδια απουσία, αλλά
 * ο φάκελος δεν έχει θέση — αν τη ζητούσε από το `MapOrAbsenceCover` με `mark: null`, η σελίδα των φακέλων θα
 * φόρτωνε τον κώδικα του χάρτη για να μην τον δείξει ποτέ. Ένα σχήμα απουσίας, δύο δρόμοι προς αυτό.
 *
 * ⛔ **Η ΑΠΟΥΣΙΑ ΔΕΝ ΓΕΜΙΖΕΙ**: κείμενο και θεραπεία — κανένα εικονίδιο σπιτιού, καμία «ενδεικτική» εικόνα.
 */

import React from 'react';

interface AbsenceCoverProps {
  /** Το κουτί (αναλογία, πλάτος, στρογγύλεμα) — ίδιο με το πλαίσιο της εικόνας που λείπει. */
  readonly frameClassName: string;
  /** Η λεζάντα της απουσίας («Χωρίς φωτογραφία»). */
  readonly label: string;
  /** Προαιρετική θεραπεία κάτω από τη λεζάντα (π.χ. «Πρόσθεσε φωτογραφίες»). */
  readonly action?: React.ReactNode;
}

export function AbsenceCover({ frameClassName, label, action }: AbsenceCoverProps): React.ReactElement {
  return (
    <figure
      className={`${frameClassName} m-0 flex flex-col items-center justify-center gap-2 border border-dashed border-border p-3 text-center`}
    >
      <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
      {action}
    </figure>
  );
}
