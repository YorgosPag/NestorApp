/**
 * @fileoverview 🔴 **ΠΟΥ ΚΑΘΕΤΑΙ ΚΑΘΕ ΔΗΜΟΣΙΕΥΜΕΝΟ ΥΛΙΚΟ** — η **μία** δρομολόγηση.
 * @related ADR-845 §2.2 (άγκυρα Α-2) · ADR-841 §7 (Α2.2 · Α2.6 · Α17) · ./public-listing-projection.ts
 * @module services/listings/public-listing-gallery-projection
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔑 ΓΙΑΤΙ ΧΩΡΙΣΤΟ ΑΡΧΕΙΟ (N.7.1) — **ίδιο πρότυπο, τρίτη φορά**
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Το `public-listing-projection.ts` έχει ήδη γεννήσει δύο παιδιά για τον ίδιο λόγο:
 * το `public-listing-attributes.ts` *(στις 447 γρ.)* και το `public-listing-projection-types.ts`
 * *(στις **499** — μία κάτω από το όριο, δηλαδή **δομικά ανίκανο να δεχτεί πεδίο**)*. Η
 * Φ4.1 του ADR-845 προσθέτει εδώ **μηχανισμό**, όχι γραμμή: η θεραπεία είναι **ΕΞΑΓΩΓΗ,
 * ποτέ ψαλίδισμα σχολίων** — το «γιατί» κάθε απόφασης είναι ο λόγος που η απόφαση υπάρχει.
 *
 * ⚠️ **Τα ονόματα επανεξάγονται** από το `public-listing-projection.ts` ⇒ **κανένας** από
 * τους υπάρχοντες καταναλωτές δεν αλλάζει γραμμή. Ίδια σύμβαση με το `-types.ts`.
 *
 * ⛔ **ΚΑΘΑΡΟ MODULE** — καμία I/O, κανένα `firebase-admin`, κανένα `sharp`. Η δρομολόγηση
 * είναι **κρίση**, όχι μηχανική· δοκιμάζεται χωρίς κάδο.
 */

import { LISTING_MATERIAL_KEYS } from '@/lib/listings/listing-authorship';
import { LISTING_PLOT_PLAN_KEYS } from '@/lib/listings/listing-plot-plan-keys';
import type { ListingDrawingKind } from '@/lib/listings/listing-drawing-kind';
import type { ListingMaterial } from '@/lib/listings/listing-material';
import { resolvePhotoFocalPoint, type PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import { toListingCaptureSpot, type PhotoCaptureSpot } from '@/lib/listings/photo-capture-spot';
import type { PhotoCaption } from '@/lib/listings/photo-caption';
import type {
  ListingFloorplan,
  ListingFloorplanImage,
  ListingImage,
  ListingImageSource,
  PublicListing,
} from '@/types/public-listing';

// ---------------------------------------------------------------------------
// Η ΣΥΝΔΕΣΗ ΤΩΝ ΠΑΡΑΓΩΓΩΝ — το manifest (ADR-841 §7 Α2.2)
// ---------------------------------------------------------------------------

/**
 * **Μια δημοσιευμένη εικόνα, όπως τη μαθαίνει ο γραφέας από το ράφι.**
 *
 * ⚠️ **Δομικός τύπος και ΟΧΙ ο τύπος της υπηρεσίας**: το `public-shelf.service` σέρνει
 * `firebase-admin` και `sharp`, και αυτό το αρχείο δηλώνει ρητά ότι είναι **καθαρό**.
 * Η μία γραμμή μετάφρασης στον γραφέα είναι φθηνότερη από μια εξάρτηση που θα έκανε την
 * προβολή αδύνατη να δοκιμαστεί χωρίς κάδο.
 *
 * 🔴 **ΕΙΝΑΙ RASTER, ΚΑΙ ΤΟ ΛΕΕΙ ΤΟ ΙΔΙΟ ΤΟΥ ΤΟ ΣΧΗΜΑ** *(ADR-845 Φ4.1)*: `width`/`height`
 * και **`sources` ανά πλάτος** *(`srcset`)*. Παράγεται **αποκλειστικά** από το raster ράφι
 * *(`isRasterShelfKind`, άγκυρα Α-1δ)*. Ένα τρισδιάστατο μοντέλο **δεν μπορεί να είναι**
 * τέτοιο αντικείμενο — γι' αυτό ο `case 'model'` παρακάτω **αρνείται με όνομα** αντί να
 * κατασκευάσει `ListingModel` από πεδία που δεν υπάρχουν.
 */
export interface ProjectedShelfImage {
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly sources: readonly ListingImageSource[];
  /** **Τι είναι αυτό** — δες `PublicShelfImage.material` (ADR-841 §7 Α17.4). */
  readonly material: ListingMaterial;
  /** 🎯 Ό,τι **δήλωσε** ο άνθρωπος — δες `PublicShelfImage.declaredFocalPoint` (ADR-880). */
  readonly declaredFocalPoint: PhotoFocalPoint | null;
  /** 🎯 Ό,τι **βρήκε** το ράφι στα bytes — δες `PublicShelfImage.focalPoint` (ADR-880). */
  readonly detectedFocalPoint: PhotoFocalPoint | null;
  /** 📍 Η ταυτότητα της πηγής — δες `PublicShelfImage.sourceFileId` (ADR-897). **Δεν** γράφεται στο έγγραφο. */
  readonly sourceFileId: string | null;
  /** 📍 Ό,τι **δήλωσε** ο άνθρωπος για τη θέση της κάμερας — δες `PublicShelfImage.declaredCaptureSpot`. */
  readonly declaredCaptureSpot: PhotoCaptureSpot | null;
  /** 🏷️ Η λεζάντα που **δήλωσε** ο άνθρωπος — δες `PublicShelfImage.declaredCaption`. */
  readonly declaredCaption: PhotoCaption | null;
  /** 🧭 Ο βορράς που **δήλωσε** ο άνθρωπος — δες `PublicShelfImage.declaredNorthRad` (ADR-897 Φ5.2). */
  readonly declaredNorthRad: number | null;
}

/**
 * Το ωφέλιμο φορτίο μιας εικόνας, με το κλειδί αποκάλυψης **ήδη διαλεγμένο**.
 *
 * 🔑 Module-level και όχι κλείσιμο μέσα στον δρομολογητή: παίρνει το `altKey` ως όρισμα,
 * ώστε η **επιλογή** του κλειδιού να μένει ορατή στο σημείο της δρομολόγησης — εκεί όπου
 * ζει η απόφαση *«τι είδους υλικό είναι αυτό;»*, και όχι κρυμμένη σε βοηθητική συνάρτηση.
 */
function toListingImage(image: ProjectedShelfImage, altKey: string): ListingImage {
  return {
    url: image.url,
    width: image.width,
    height: image.height,
    altKey,
    sources: image.sources,
  };
}

/**
 * 🧭 **Η κάτοψη, με τον βορρά της όταν δηλώθηκε** (ADR-897 Φ5.2) — μόνο στον κλάδο της **κάτοψης**: μια φωτογραφία δεν
 * έχει βορρά, έχει κατεύθυνση (`captureSpot`). Χωρίς δήλωση το πεδίο **δεν** γράφεται (byte-προς-byte ίδια κάτοψη).
 */
function toListingFloorplanImage(
  image: ProjectedShelfImage,
  alts: { readonly floorplan: string; readonly plotPlan: string },
  drawing: ListingDrawingKind | null,
): ListingFloorplanImage {
  // ADR-920 §14.13 Φ3: το `alt` λέει ΤΙ σχέδιο είναι — «Κάτοψη» κάτω από τοπογραφικό θα ήταν το Ο-18 ξανά.
  const plain = { ...toListingImage(image, drawing === 'plot-plan' ? alts.plotPlan : alts.floorplan), drawing };
  return image.declaredNorthRad === null ? plain : { ...plain, northRad: image.declaredNorthRad };
}

/**
 * 🎯 **Η φωτογραφία, με το σημείο εστίασης ΑΠΟΦΑΣΙΣΜΕΝΟ** (ADR-880) — ο άνθρωπος υπερισχύει.
 *
 * ⚠️ Μόνο στον κλάδο της **φωτογραφίας**: η κάτοψη αποδίδεται **ολόκληρη** και δεν κόβεται ποτέ, άρα
 * ένα σημείο εκεί θα ήταν απάντηση σε ερώτηση που κανείς δεν κάνει.
 */
function toListingPhoto(image: ProjectedShelfImage, altKey: string): ListingImage {
  const focalPoint = resolvePhotoFocalPoint(image.declaredFocalPoint, image.detectedFocalPoint);
  const photo = { ...toListingImage(image, altKey), focalPoint };
  // 🏷️ Η λεζάντα γράφεται **μόνο όταν δηλώθηκε**: χωρίς δήλωση η φωτογραφία μένει byte-προς-byte ίδια με πριν.
  return image.declaredCaption === null ? photo : { ...photo, caption: image.declaredCaption };
}

/**
 * **Ο ΦΡΟΥΡΟΣ ΤΟΥ ΛΕΞΙΛΟΓΙΟΥ** — τοπικός και **με όνομα**, όπως όλοι οι αδελφοί του.
 *
 * 🔑 **Το ιδίωμα του σπιτιού είναι ΤΟΠΙΚΟ + ΟΝΟΜΑΣΜΕΝΟ, και μετρήθηκε** *(ADR-845 Φ4.1,
 * `grep` σε όλο το `src/`)*: υπάρχουν **τρεις** τέτοιοι — `assertNeverShape` /
 * `assertNeverAccuracy` *(`lib/listings/listing-map-shape`)* και `assertNeverProvenance`
 * *(`lib/property/attribute-provenance`)* — και **κανένας κεντρικός**. ⛔ **Μην γεννήσεις
 * κεντρικό `assertNever`**: η αξία δεν είναι το `throw`, είναι το **μήνυμα** — αυτό λέει
 * *ποια* ερώτηση έμεινε αναπάντητη, και ένα γενικό βοήθημα θα την αφαιρούσε.
 *
 * ⚠️ Μήνυμα **προγραμματιστή**, όχι οθόνης *(σύμβαση `src/lib`/`src/services` + N.11)*.
 */
function assertNeverMaterial(material: never): never {
  throw new Error(
    `withPublishedGallery: άγνωστο είδος υλικού — ${JSON.stringify(material)}. ` +
      'Νέα τιμή στο LISTING_MATERIAL_KINDS χωρίς απάντηση στο «σε ποιο κουτί της ' +
      'δημόσιας αγγελίας κάθεται;» (ADR-845 §2.2, άγκυρα Α-2).',
  );
}

/**
 * **Η αγγελία με τη συλλογή της δεμένη** — η στιγμή που το έγγραφο γίνεται *manifest*.
 *
 * 🔑 **ΕΝΑΣ γραφέας του πεδίου, εδώ.** Ο πειρασμός ήταν ένα `{ ...listing, gallery }`
 * μέσα στον `writeListingProjection`, δίπλα στο `schemaVersion`. Αλλά το `schemaVersion`
 * είναι μεταδεδομένο **αποθήκευσης** *(κανείς επισκέπτης δεν το διαβάζει)*, ενώ η
 * συλλογή είναι **περιεχόμενο αγγελίας** — και το περιεχόμενο συντίθεται σε αυτό το
 * αρχείο, αλλιώς το κλειστό σχήμα θα είχε **δύο** τόπους σύνθεσης.
 *
 * ────────────────────────────────────────────────────────────────────────────
 * 🔴🔴 ΕΝΑ ΠΕΡΑΣΜΑ ΜΕ `switch`, ΚΑΙ ΟΧΙ ΔΥΟ ΜΕ ΑΡΝΗΣΗ — **ADR-845 Φ4.1**
 * ────────────────────────────────────────────────────────────────────────────
 *
 * Ως τη Φ4.1 εδώ υπήρχαν **δύο περάσματα με δυαδικό κατηγόρημα**:
 * `filter(i => !isFloorplanMaterial(…))` για τη συλλογή, `flatMap(… ? [ ] : [])` για τις
 * κατόψεις. Και το `listing-material.ts` **υποσχόταν γραπτώς** ότι *«ο εξαντλητικός
 * κλάδος του `withPublishedGallery` θα σπάσει τη μεταγλώττιση»* — υπόσχεση που πέρασε
 * **αυτούσια** μέσα στο ADR-845 §2.2 ως τεκμηριωμένο γεγονός.
 *
 * ⛔ **ΗΤΑΝ ΨΕΥΔΗΣ, ΚΑΙ ΔΟΜΙΚΑ**: μια **άρνηση είναι πάντα ολική**. Τρίτο είδος υλικού θα
 * έδινε `isFloorplanMaterial → false ⇒ !false ⇒ μπαίνει στη ΣΥΛΛΟΓΗ, ως φωτογραφία,
 * σιωπηλά` — δηλαδή **ακριβώς το Ο-20**, με μεταγλώττιση ✅, tests ✅, δημοσίευση ✅.
 *
 * 🔑 **Ένα πέρασμα ⇒ κάθε εικόνα δρομολογείται ΑΚΡΙΒΩΣ ΜΙΑ ΦΟΡΑ.** Δύο ανεξάρτητα
 * κατηγορήματα μπορούν να αφήσουν **κενό** *(κανένα δεν πιάνει)* **ή** να **διπλογράψουν**
 * *(και τα δύο πιάνουν)*· ένας `switch` δεν μπορεί ούτε το ένα ούτε το άλλο. Ίδιο
 * επιχείρημα με το `dxf-entity-layer-skip.ts` — **μία ερώτηση, ένας κριτής**.
 *
 * 🔑 **Και το `altKey` μπαίνει ΕΔΩ, μία φορά**: είναι απόφαση **αποκάλυψης** *(τι λέμε
 * σε όποιον δεν βλέπει την εικόνα)*, όχι λεπτομέρεια απόδοσης. Δες
 * {@link LISTING_MATERIAL_KEYS} για το γιατί δεν είναι κενό και δεν περιγράφει.
 *
 * 🔴 **ΚΑΙ ΤΟ ΚΛΕΙΔΙ ΔΙΑΛΕΓΕΤΑΙ ΑΠΟ ΤΗΝ `authorship` ΤΗΣ ΙΔΙΑΣ ΑΓΓΕΛΙΑΣ** (Α15). Μέχρι
 * την **Α14** ήταν **σταθερά** — και ήταν σωστό, γιατί υπήρχε **ΕΝΑΣ** παραγωγός
 * συλλογής. Τη μέρα που το γραφείο απέκτησε συλλογή, η ίδια σταθερά έλεγε *«υλικό του
 * κατόχου»* σε **6 στις 7** αγγελίες. ⚠️ **Καμία νέα παράμετρος**: η `authorship` ήταν
 * **ήδη εδώ**, μέσα στο `listing` που αυτή η συνάρτηση δέχεται ολόκληρο.
 *
 * 🔑 **Ο ΛΟΓΟΣ ΠΟΥ Η ΕΠΙΛΟΓΗ ΓΙΝΕΤΑΙ ΤΗ ΣΤΙΓΜΗ ΤΗΣ ΠΡΟΒΟΛΗΣ**: το `galleryAlt` **παγώνει**
 * μέσα στο δημοσιευμένο έγγραφο, ενώ η ορατή σημείωση από κάτω υπολογίζεται στην
 * **απόδοση** από την `authorship` του **ίδιου** εγγράφου. Δύο χρόνοι, **μία** πηγή ⇒ οι
 * δύο προτάσεις **δεν μπορούν** να διαφωνήσουν χωρίς το έγγραφο να είναι ασυνεπές με τον
 * εαυτό του — πράγμα που η άγκυρα ρωτά ρητά.
 *
 * ⚠️ **Η σειρά ταξιδεύει αυτούσια** από τη συμφιλίωση, που την πήρε αυτούσια από την
 * επιλογή του κατόχου *(Α2.1)*. Καμία ταξινόμηση σε κανένα από τα τρία σημεία — και ο
 * βρόχος τη διατηρεί για τον ίδιο λόγο που τη διατηρούσαν τα δύο `filter`.
 */
export function withPublishedGallery(
  listing: PublicListing,
  images: readonly ProjectedShelfImage[],
): PublicListing {
  const keys = LISTING_MATERIAL_KEYS[listing.authorship];
  // ADR-920 §14.13 Φ3 — το `alt` του τοπογραφικού από τον ΔΙΚΟ του πίνακα (`listing-plot-plan-keys`, CHECK 3.34).
  const floorplanAlts = { floorplan: keys.floorplanAlt, plotPlan: LISTING_PLOT_PLAN_KEYS[listing.authorship].alt };
  const gallery: ListingImage[] = [];
  const floorplans: ListingFloorplan[] = [];
  /** 📍 ADR-897 — οι φωτογραφίες **μαζί** με τη δήλωσή τους, ώστε τα σημεία να δεθούν μετά το πέρασμα. */
  const photoSources: ProjectedShelfImage[] = [];
  const floorplanIndexOf = new Map<string, number>();

  for (const image of images) {
    const material = image.material;

    switch (material.kind) {
      case 'photo':
        gallery.push(toListingPhoto(image, keys.galleryAlt));
        photoSources.push(image);
        break;

      case 'floorplan':
        if (image.sourceFileId !== null) floorplanIndexOf.set(image.sourceFileId, floorplans.length);
        // ⚠️ Το `at` έρχεται από **το υλικό**, ποτέ από ρολόι εδώ: *«πότε το έμαθε η
        //    πηγή»*, όχι *«πότε το πρόβαλα»* (ADR-841 §7 Α17.3).
        // 🔑 Η προέλευση έρχεται κι αυτή από **το υλικό** (ADR-909 Α1) — ως το 2026-10-08 ήταν
        //    καρφωμένη `'declared'`, και το κλειδί «Μετρημένη» δεν το παρήγαγε κανείς.
        floorplans.push({
          provenance: material.provenance,
          value: toListingFloorplanImage(image, floorplanAlts, material.drawing),
          at: material.at,
        });
        break;

      case 'model':
        // 🔴 **ΑΡΝΗΣΗ ΜΕ ΟΝΟΜΑ, ΚΑΙ ΕΙΝΑΙ ΑΠΑΝΤΗΣΗ — ΟΧΙ ΠΑΡΑΛΕΙΨΗ** *(ADR-845 Φ4.1)*.
        //    Η είσοδος αυτής της συνάρτησης είναι `ProjectedShelfImage`: **raster με
        //    `srcset`**, παραγόμενο **αποκλειστικά** από το raster ράφι (άγκυρα Α-1δ).
        //    Ένα μοντέλο **δεν μπορεί να είναι** τέτοιο αντικείμενο — και για να μπει
        //    στο `models[]` θα έπρεπε να **επινοηθούν** πεδία που δεν υπάρχουν *(το
        //    `sources` ανά πλάτος θα ήταν ψέμα: τα LOD ζουν ΜΕΣΑ στο GLB)*.
        // 🔑 **Το `models[]` το γράφει ΑΛΛΟΣ γραφέας, στη Φ4.2**, από άλλη είσοδο.
        // ⚠️ **Ίδιο ακριβώς ιδίωμα με το `shelfRecipe()` της Φ4.0**: απροσπέλαστο στην
        //    παραγωγή *(κανείς δεν εκπέμπει σήμερα τέτοιο υλικό σε αυτή τη διαδρομή)*,
        //    υπάρχει ως **δεύτερος φρουρός** και ως η **νόμιμη** τιμή που μπορεί να
        //    ρωτήσει η άγκυρα **χωρίς cast**.
        throw new Error(
          'withPublishedGallery: το τρισδιάστατο μοντέλο δεν περνά από τη διαδρομή των ' +
            'εικόνων — το `models[]` το γράφει ο ψήστης της Φ4.2 (ADR-845 §2.3, άγκυρα Α-2).',
        );

      case 'video':
        // ADR-907 §10 — ίδια **άρνηση με όνομα** με το μοντέλο, για τον ίδιο λόγο: η είσοδος εδώ είναι raster με
        //    `srcset`. Το `videos[]` το γράφει ο **δικός του** γραφέας (`withPublishedVideos`), από το ράφι βίντεο.
        throw new Error(
          'withPublishedGallery: το βίντεο δεν περνά από τη διαδρομή των εικόνων — το `videos[]` το γράφει ο ' +
            '`withPublishedVideos` (ADR-907 §10).',
        );

      case 'floorPlate':
        // ADR-907 §11.5 — **άρνηση με όνομα**, και εδώ ο λόγος είναι βαρύτερος από το σχήμα: η εικόνα δείχνει τις μονάδες
        //    **άλλων**. Στη συλλογή θα γινόταν «φωτογραφία του ακινήτου», χωρίς περιγράμματα και χωρίς την επιμέλεια
        //    του ορόφου. Το `floorPlates[]` το γράφει ο **δικός του** γραφέας, αφού το `splitFloorPlateImages` τη βγάλει.
        throw new Error(
          'withPublishedGallery: η κάτοψη ορόφου δεν περνά από τη διαδρομή της συλλογής — το `floorPlates[]` το ' +
            'γράφει ο `withPublishedFloorPlates` (ADR-907 §11.5).',
        );

      case 'terrain':
        // ADR-920 Β3β — **άρνηση με όνομα**: η πηγή του τοπογράφου δεν είναι εικόνα, και δεν δημοσιεύεται ποτέ αυτούσια.
        //    Το `terrain` το γράφει ο **δικός του** γραφέας (`withPublishedTerrain`), από το ψημένο στιγμιότυπο.
        throw new Error(
          'withPublishedGallery: το έδαφος δεν περνά από τη διαδρομή των εικόνων — το `terrain` το γράφει ο ' +
            '`withPublishedTerrain` (ADR-920 §12).',
        );

      default:
        return assertNeverMaterial(material);
    }
  }

  return { ...listing, gallery: withCaptureSpots(gallery, photoSources, floorplanIndexOf), floorplans };
}

/**
 * 📍 **Τα σημεία λήψης δεμένα στις κατόψεις του ΙΔΙΟΥ εγγράφου** (ADR-897).
 *
 * 🔑 **ΜΕΤΑ το πέρασμα, όχι μέσα του**: η σειρά των εικόνων είναι η σειρά του ανθρώπου, και μια
 * φωτογραφία μπορεί να έρχεται **πριν** την κάτοψή της — μέσα στον βρόχο ο δείκτης θα ήταν ακόμη άγνωστος.
 *
 * ⛔ Κάτοψη που δεν βγήκε *(αποσύρθηκε, απορρίφθηκε από το ράφι)* ⇒ **κανένα** σημείο, ποτέ κρεμασμένος
 * δείκτης. Και **καμία** ταυτότητα αρχείου δεν περνά στο έγγραφο — μόνο ο δείκτης.
 *
 * ⚠️ Το πεδίο γράφεται **μόνο όταν υπάρχει** σημείο: χωρίς δήλωση η φωτογραφία μένει byte-προς-byte
 * ίδια με πριν, ώστε η επαναπροβολή να μη «βρίσκει αλλαγή» σε κάθε αγγελία.
 */
function withCaptureSpots(
  gallery: readonly ListingImage[],
  photoSources: readonly ProjectedShelfImage[],
  floorplanIndexOf: ReadonlyMap<string, number>,
): ListingImage[] {
  return gallery.map((photo, index) => {
    const captureSpot = toListingCaptureSpot(photoSources[index].declaredCaptureSpot, floorplanIndexOf);
    return captureSpot === null ? photo : { ...photo, captureSpot };
  });
}
