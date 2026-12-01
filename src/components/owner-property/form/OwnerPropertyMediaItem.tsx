'use client';

/**
 * @fileoverview **ΜΙΑ ΓΡΑΜΜΗ ΑΡΧΕΙΟΥ — και η επιλογή που την κάνει δημόσια** (ADR-841 §7 Α2.7).
 * @related ADR-841 §7 (Α2.1 · Α2.7) · lib/owner-property/owner-media-publication
 * @module components/owner-property/form/OwnerPropertyMediaItem
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴 ΓΙΑΤΙ ΞΕΧΩΡΙΣΤΟ ΑΡΧΕΙΟ ΚΑΙ ΟΧΙ ΤΡΕΙΣ ΓΡΑΜΜΕΣ ΜΕΣΑ ΣΤΟ ΠΕΔΙΟ
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Η γραμμή απέκτησε **τρεις** αποφάσεις — *δημοσιεύεται;* · *είναι η πρώτη;* ·
 * *μπορεί ακόμη να επιλεγεί;* — δηλαδή έπαψε να είναι «όνομα και ένα κουμπί». Μέσα στο
 * `OwnerPropertyMediaField` θα ήταν λογική **επιλογής** μπλεγμένη με λογική
 * **ανεβάσματος**, και το αρχείο θα περνούσε το όριο των 40 γραμμών ανά συνάρτηση
 * *(N.7.1)* με το πιο επικίνδυνο μπέρδεμα: *«τι ανέβηκε»* ⇄ *«τι φεύγει στον κόσμο»*.
 *
 * ⚠️ **Οι κρίσεις ΔΕΝ γράφονται εδώ.** Το *«είναι η πρώτη;»* και το *«πόσες φεύγουν;»*
 * τα απαντά ο **ίδιος** SSoT που ρωτά και ο γραφέας του ραφιού
 * ({@link module:lib/owner-property/owner-media-publication}) — αλλιώς η οθόνη θα
 * μπορούσε να λέει *«δημοσιεύονται 30»* ενώ ο κόσμος βλέπει **24**, και ο άνθρωπος δεν
 * θα είχε **κανέναν** τρόπο να καταλάβει ποιες έξι λείπουν.
 */

import React from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import type { OwnerPropertyMedia } from '@/types/owner-property';
import { PhotoFocalPointControl } from '@/components/listings/focal-point/PhotoFocalPointControl';
import { readPhotoFocalPoint, type PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import { ListingMediaThumbnail } from '@/components/listings/media-thumbnail/ListingMediaThumbnail';
import { legacyMediaSubject } from '@/components/listings/media-thumbnail/listing-media-subject';
import { OwnerPropertyFileRow } from './OwnerPropertyFileRow';

const NS = 'property-market';
const K = `${NS}:offer.media`;

interface OwnerPropertyMediaItemProps {
  readonly item: OwnerPropertyMedia;
  /** Είναι **η πρώτη που θα δει ο κόσμος**; Κρίση του SSoT, ποτέ «είναι η γραμμή 0;». */
  readonly isLead: boolean;
  /**
   * Μπορεί **ακόμη** να επιλεγεί; `false` όταν το όριο γέμισε **και** αυτή είναι έξω.
   *
   * ⚠️ **Ποτέ δεν κλειδώνει το ΞΕ-διάλεγμα**: η αφαίρεση από τη δημοσίευση είναι
   * επιστροφή στην **ιδιωτικότητα**, και ένα όριο που εμποδίζει κάποιον να κρύψει το
   * αρχείο του θα ήταν το ακριβώς αντίθετο από αυτό που υπόσχεται η οθόνη.
   */
  readonly canPublish: boolean;
  readonly onTogglePublished: (storagePath: string, published: boolean) => void;
  /**
   * **«Είναι κάτοψη;»** — η δεύτερη δήλωση του ανθρώπου (ADR-841 §7 Α17).
   *
   * ⚠️ **Ορθογώνιο προς το {@link onTogglePublished}**: ο κάτοχος μπορεί να χαρακτηρίσει
   * κάτοψη που **δεν** δημοσιεύει. Η κατηγορία είναι ιδιότητα του **αρχείου**, όχι της
   * απόφασης δημοσίευσης.
   */
  readonly onToggleFloorplan: (storagePath: string, isFloorplan: boolean) => void;
  readonly onMakeFirst: (storagePath: string) => void;
  readonly onRemove: (storagePath: string) => void;
  /** 🎯 ADR-880 — `null` ⇒ πίσω στο αυτόματο. */
  readonly onFocalPoint: (storagePath: string, point: PhotoFocalPoint | null) => void;
}

export function OwnerPropertyMediaItem({
  item,
  isLead,
  canPublish,
  onTogglePublished,
  onToggleFloorplan,
  onMakeFirst,
  onRemove,
  onFocalPoint,
}: OwnerPropertyMediaItemProps): React.ReactElement {
  const { t } = useTranslation([NS]);
  const published = item.published === true;
  const isFloorplan = item.kind === 'floorplan';
  const checkboxId = React.useId();
  const floorplanId = React.useId();
  // 🖼️ ADR-866 §2.12 — χωρίς `FileRecord`: τύπος από το μητρώο, bytes από τον φρουρούμενο proxy του κατόχου.
  const subject = React.useMemo(() => legacyMediaSubject(item), [item]);

  // 📐 ADR-866 §2.13.3 — η διάταξη (δύο γραμμές, ο τίτλος πρώτος) ζει στο κοινό κέλυφος, όχι εδώ.
  return (
    <OwnerPropertyFileRow
      title={item.fileName}
      thumbnail={
        <ListingMediaThumbnail
          subject={subject}
          displayName={item.fileName}
          kind={isFloorplan ? 'drawing' : 'photo'}
          focalPoint={readPhotoFocalPoint(item.focalPoint)}
          record={null}
        />
      }
    >
      <span className="flex items-center gap-1.5">
        <input
          id={checkboxId}
          type="checkbox"
          checked={published}
          disabled={!published && !canPublish}
          onChange={(event) => onTogglePublished(item.storagePath, event.target.checked)}
          className="h-4 w-4 rounded border-border"
        />
        <label htmlFor={checkboxId} className="text-xs text-muted-foreground">
          {t(`${K}.publish`)}
        </label>
      </span>

      {/*
        🔴 **«ΤΙ ΕΙΝΑΙ ΑΥΤΟ;» — Η ΕΡΩΤΗΣΗ ΠΟΥ ΚΑΝΕΙΣ ΔΕΝ ΕΚΑΝΕ ΣΤΟΝ ΙΔΙΩΤΗ** (Α17).
        Ο επαγγελματίας την απαντά τη στιγμή του ανεβάσματος *(διαλέγει σημείο εισόδου, και
        το `FileRecord.category` γράφεται μόνο του)*· ο ιδιώτης ανεβάζει σε **έναν** κάδο
        με `fileType: 'any'`, δηλαδή *«φωτογραφίες, κατόψεις, ό,τι έχει»*. Χωρίς αυτό το
        πλαίσιο, η κάτοψή του ανακοινωνόταν ως *«Φωτογραφία N από M»*.

        ⚠️ **Πλαίσιο ελέγχου και ΟΧΙ λίστα επιλογής**, παρότι το λεξιλόγιο έχει δύο τιμές:
        η ερώτηση είναι **δυαδική** και ο γείτονάς της *(«δημοσίευση»)* την ίδια στιγμή
        είναι κι αυτός πλαίσιο. Μια λίστα εδώ θα εισήγαγε Radix Select σε γραμμή που δεν
        έχει καμία άλλη — και θα ζητούσε από τον άνθρωπο **δύο** κλικ για ένα ναι/όχι.

        ⚠️ **Χωρίς `disabled`**: η κατηγορία δεν αγγίζει το όριο δημοσίευσης.
      */}
      <span className="flex items-center gap-1.5">
        <input
          id={floorplanId}
          type="checkbox"
          checked={isFloorplan}
          onChange={(event) => onToggleFloorplan(item.storagePath, event.target.checked)}
          className="h-4 w-4 rounded border-border"
        />
        <label htmlFor={floorplanId} className="text-xs text-muted-foreground">
          {t(`${K}.isFloorplan`)}
        </label>
      </span>

      {/*
        🔑 **Η «πρώτη» είναι ΠΡΑΞΗ, όχι παραγόμενη από χρόνο** (ADR-841 §7 Α2.1). Και οι
        τρεις μεγάλες πλατφόρμες αφήνουν τον άνθρωπο να τακτοποιήσει· καμία δεν βγάζει
        τη σειρά από τον χρόνο ανεβάσματος — η **Α6.2** απέρριψε ήδη ρητά αυτό το ιδίωμα.

        ⚠️ Το κουμπί εμφανίζεται **μόνο** για δημοσιευμένο αρχείο που **δεν** είναι ήδη
        πρώτο: «κάνε πρώτο κάτι που δεν φεύγει» δεν σημαίνει τίποτα για τον χρήστη.
      */}
      {/*
        🎯 ADR-880 — **μόνο φωτογραφία** (η κάτοψη αποδίδεται ολόκληρη). Το παλιό `media[]` δεν έχει `FileRecord`,
        άρα δεν υπάρχει πρόταση πριν τη δημοσίευση — το αυτόματο γεννιέται στο ράφι, και ο διάλογος το λέει.
      */}
      {!isFloorplan && (
        <PhotoFocalPointControl
          name={item.fileName}
          photo={{ kind: 'storage', storagePath: item.storagePath }}
          declared={readPhotoFocalPoint(item.focalPoint)}
          onApply={(next) => onFocalPoint(item.storagePath, next)}
        />
      )}

      {published && !isLead && (
        <button
          type="button"
          onClick={() => onMakeFirst(item.storagePath)}
          className="rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground"
        >
          {t(`${K}.makeFirst`)}
        </button>
      )}

      {isLead && (
        <span className="rounded bg-secondary px-1.5 py-0.5 text-xs text-secondary-foreground">
          {t(`${K}.firstBadge`)}
        </span>
      )}

      <button
        type="button"
        onClick={() => onRemove(item.storagePath)}
        className="rounded-md border border-border px-2 py-1 text-xs font-medium text-foreground"
      >
        {t(`${K}.remove`)}
      </button>
    </OwnerPropertyFileRow>
  );
}
