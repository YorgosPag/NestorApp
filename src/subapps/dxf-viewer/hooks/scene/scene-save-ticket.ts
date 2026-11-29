/**
 * scene-save-ticket — immutable write-identity descriptor for a DXF scene save (ADR-714).
 *
 * ## Γιατί υπάρχει
 *
 * Το auto-save είναι debounced (`STORAGE_TIMING.SCENE_AUTOSAVE_DEBOUNCE` = 2000ms) και
 * async. Πριν το ADR-714 η ταυτότητα του προορισμού διαβαζόταν σε **δύο διαφορετικές
 * χρονικές στιγμές** από **μεταβλητά refs**:
 *
 *   - `fileName`  → τη στιγμή του scheduling (Τ₀)
 *   - `fileId`    → **μέσα** στο `setTimeout`, στο Τ₀ + 2000ms
 *
 * Μια εναλλαγή ορόφου ενδιάμεσα (`useLevelSceneLoader` → `setFileRecordId(...)`)
 * άλλαζε το `fileId` κάτω από το ήδη προγραμματισμένο save. Αποτέλεσμα: **ο όροφος Α
 * προγραμμάτιζε την εγγραφή και ο όροφος Β την εκτελούσε** — η σκηνή του Α γραφόταν
 * στο αρχείο του Β. Επειδή το `canonicalScenePath` παράγεται από το FileRecord, δύο
 * όροφοι κατέληγαν να γράφουν στο **ίδιο φυσικό `.scene.json`**: όποιος έσωζε
 * τελευταίος έσβηνε τον άλλο (περιστατικό 2026-07-26, `lvl_2a7ff5cc` ↔ `lvl_dabeb3bb`).
 *
 * ## Η αρχή
 *
 * Revit (transaction με ρητό document target), Figma (κάθε operation φέρει το `fileKey`
 * της), ArchiCAD Teamwork (reserve-before-write) συγκλίνουν στο ίδιο:
 * **το save φέρει μαζί του τον προορισμό του** αντί να τον διαβάζει από ambient
 * mutable state τη στιγμή της εκτέλεσης.
 *
 * Το `SceneSaveTicket` «παγώνει» στο Τ₀ και είναι η **ΜΟΝΗ** πηγή ταυτότητας μέσα στο
 * async save. Ο executor (`execute-scene-save.ts`) δεν διαβάζει **κανένα** `*Ref.current`.
 *
 * Πλεονέκτημα έναντι του προφανούς «ακύρωσε το pending save στην εναλλαγή ορόφου»:
 * **καμία απώλεια δουλειάς** — το save του Α ολοκληρώνεται σωστά στον Α ακόμη κι αν ο
 * χρήστης βρίσκεται ήδη στον Β.
 *
 * Pure + dependency-free (μόνο types), όπως το αδελφό `systems/levels/cross-floor-link.ts`.
 *
 * @module subapps/dxf-viewer/hooks/scene/scene-save-ticket
 * @see docs/centralized-systems/reference/adrs/ADR-714-level-scene-write-identity.md
 */

import type { DxfSaveContext } from '../../services/dxf-firestore.service';
import { isBimEntityType } from '../../types/entities';
import type { SceneModel } from '../../types/scene';
import { countDrawingEntitiesWhere } from '../../utils/scene-entity-count';

/**
 * Immutable ταυτότητα ενός προγραμματισμένου scene save.
 *
 * `fileId` / `canonicalScenePath` επιτρέπεται να λείπουν στο Τ₀ (π.χ. πρώτο standalone
 * save, ή fresh import όπου το `setSaveContext` κλήθηκε χωρίς path). Ο executor τα
 * επιλύει async — **αλλά αποκλειστικά από τα πεδία του ticket** (`floorId`, `companyId`,
 * `fileName`), ποτέ από live refs. Έτσι η επίλυση παραμένει δεμένη στον όροφο που
 * γέννησε την εγγραφή.
 */
export interface SceneSaveTicket {
  /** Το επίπεδο που γέννησε την εγγραφή — ΑΥΤΟ linkάρεται, όχι το «τρέχον». */
  readonly levelId: string;
  /** Ο όροφος του `levelId`. Το κλειδί που κάνει την επίλυση floor-scoped. */
  readonly floorId: string | null;
  readonly companyId: string | null;
  /** Ο συνδεδεμένος χρήστης τη στιγμή Τ₀ — γίνεται `createdBy` στο metadata. */
  readonly userUid: string | null;
  readonly fileId: string | null;
  readonly fileName: string;
  readonly canonicalScenePath: string | null;
  /**
   * Το injected `DxfSaveContext` (Wizard/loader) όπως ήταν στο Τ₀ — παγώνει μαζί με
   * την υπόλοιπη ταυτότητα. Πριν το ADR-714 διαβαζόταν από ref μέσα στο timeout, οπότε
   * μια εναλλαγή ορόφου άλλαζε και τον `floorId` του context κάτω από το save.
   */
  readonly saveContext: DxfSaveContext | null;
  /** Το snapshot που θα γραφτεί (ήδη περασμένο από `stripForeignFloorBim`). */
  readonly scene: SceneModel;
  /**
   * ADR-913 — **εγγραφή γέννησης**: ο προορισμός είναι ο ντετερμινιστικός στόχος ενός
   * επιπέδου χωρίς αρχείο (`level-drawing-birth.ts`), άρα το FileRecord του **νόμιμα δεν
   * υπάρχει ακόμη**. Μόνο τότε ο executor διαβάζει το «δεν υπάρχει έγγραφο» ως «δημιούργησε»
   * αντί για «ορφανό» (ADR-469). Απόν/`false` ⇒ η προϋπάρχουσα συμπεριφορά, αυτούσια.
   */
  readonly birth?: boolean;
  /**
   * ADR-714 §2.8 — **ρητό άδειασμα**: ο χρήστης αφαίρεσε με δική του ενέργεια την τελευταία
   * γεωμετρία σχεδίου που έβλεπε (`explicit-emptying.ts`). Μόνο τότε μια σκηνή χωρίς DXF
   * περνά τους φρουρούς άδειας σκηνής / `isDxfWipe`. Απόν/`false` ⇒ οι φρουροί αυτούσιοι.
   */
  readonly explicitEmptying?: boolean;
  /**
   * ADR-714 §2.9 — **από ποιο έγγραφο ήρθε η σκηνή** αυτού του επιπέδου: το αρχείο που φόρτωσε ο
   * loader ή το έγγραφο της τελευταίας εισαγωγής. `null`/απόν = άγνωστο ⇒ καμία κρίση (όπως πριν).
   * Βλ. {@link isSceneSourceMismatch}.
   */
  readonly sceneSourceFileId?: string | null;
}

/** Πεδία του ticket χωρίς τη σκηνή — βολικό για logging χωρίς το ~950KB blob. */
export type SceneSaveTicketIdentity = Omit<SceneSaveTicket, 'scene'>;

/**
 * Φτιάχνει ένα παγωμένο ticket. `Object.freeze` ώστε ένα λάθος «patch το ticket στο
 * μεταξύ» να σπάει θορυβωδώς αντί να ξαναγεννά σιωπηλά το bug που έκλεισε το ADR-714.
 *
 * Δεν κάνει deep-freeze: η `scene` είναι μεγάλο γράφημα και ο deep-freeze θα κόστιζε
 * ανά save· ούτως ή άλλως ο executor τη μεταχειρίζεται read-only.
 */
export function createSceneSaveTicket(input: SceneSaveTicket): SceneSaveTicket {
  return Object.freeze({ ...input });
}

/**
 * ADR-913 — το injected save context **μόνο αν ανήκει στο αρχείο του ticket**, αλλιώς `null`.
 *
 * ## Γιατί
 *
 * Το `DxfSaveContext` είναι ambient: το γράφει ο loader όταν φορτώνει ένα επίπεδο και ο
 * wizard στην εισαγωγή. Στη **γρήγορη διαδρομή** του loader (επίπεδο ήδη στη μνήμη) ο στόχος
 * ξαναδείχνεται (`fileId`, όνομα) αλλά το context **όχι** — μένει του προηγούμενου επιπέδου.
 * Το ticket έπαιρνε τότε `fileId` του Α με `canonicalScenePath` του Β: η σκηνή του Α στο
 * blob του Β. Ίδια οικογένεια με το ADR-399/714, από την πόρτα που είχε μείνει ανοιχτή.
 *
 * ## Ο κανόνας (ντετερμινιστικός, χωρίς δίκτυο)
 *
 * Το context ανήκει στο `fileId` όταν το δηλώνει ρητά (`fileRecordId`) **ή** όταν το path
 * του περιέχει το `fileId` ως όνομα αρχείου — το canonical path το εμπεριέχει πάντα
 * (ADR-709: `…/files/{fileId}.{ext}`). Ξένο context ⇒ απορρίπτεται ολόκληρο: ο executor
 * επιλύει το path από το ίδιο το FileRecord, και ξένα `filesCategory`/`purpose` δεν
 * γράφονται ποτέ πάνω στο αρχείο άλλου επιπέδου.
 *
 * Χωρίς γνωστό `fileId` (πρώτο save παλιού τύπου) δεν υπάρχει με τι να συγκριθεί ⇒ το
 * context γίνεται δεκτό όπως πριν.
 */
export function ownedSaveContext(
  context: DxfSaveContext | null,
  fileId: string | null,
): DxfSaveContext | null {
  if (!context || !fileId) return context;
  if (context.fileRecordId === fileId) return context;
  const fileName = context.canonicalScenePath?.split('/').pop() ?? '';
  return fileName.startsWith(`${fileId}.`) ? context : null;
}

/**
 * 🛡️ ADR-714 §2.9 — CAS «πηγή σκηνής»: true όταν η εγγραφή θα έγραφε τη σκηνή σε **άλλο έγγραφο**
 * από εκείνο από το οποίο προήλθε.
 *
 * ## Γιατί
 *
 * Ο φρουρός cross-floor ρωτά «ανήκει ο προορισμός στον όροφό μου;» — και στο περιστατικό
 * 2026-11-29 ανήκε: η εισαγωγή άλλου DXF γράφτηκε στο αρχείο του **ίδιου** ορόφου, πάνω στο
 * σχέδιο που ήδη είχε (57 → 7 οντότητες). Ο σωστός έλεγχος είναι «λάθος **έγγραφο**», όχι
 * «λάθος όροφος»: Figma — κάθε operation φέρει το `fileKey` του εγγράφου που άνοιξες· ADR-769 —
 * CAS πάνω στην τιμή που διάβασες. Εδώ: γράφεις **μόνο** στο έγγραφο από το οποίο ήρθε η σκηνή.
 *
 * Fail-safe κατεύθυνση: με άγνωστη πηγή ή άγνωστο προορισμό επιστρέφει `false` — δεν μπλοκάρει
 * ποτέ γνήσιο πρώτο save· μπλοκάρει μόνο όταν **και οι δύο** είναι γνωστές και διαφέρουν.
 */
export function isSceneSourceMismatch(
  ticket: Pick<SceneSaveTicket, 'fileId' | 'sceneSourceFileId'>,
): boolean {
  return !!ticket.fileId && !!ticket.sceneSourceFileId && ticket.fileId !== ticket.sceneSourceFileId;
}

/** Η ταυτότητα του ticket χωρίς τη σκηνή (για logger/telemetry). */
export function ticketIdentity(ticket: SceneSaveTicket): SceneSaveTicketIdentity {
  const { scene: _scene, ...identity } = ticket;
  return identity;
}

/**
 * Πλήθος **DXF-native** (μη-BIM) οντοτήτων μιας σκηνής.
 *
 * Ο διαχωριστής είναι το υπάρχον SSoT `isBimEntityType` (`types/entities.ts`) — καμία
 * δεύτερη hardcoded λίστα τύπων, όπως ακριβώς κάνει και το
 * `export/core/export-entity-scope.ts` (ADR-505 §A).
 *
 * Σημείωση: το `stair` σκόπιμα ΔΕΝ ανήκει στο `isBimEntityType` (γνωστό gap, ADR-587 §6),
 * άρα μετριέται εδώ ως DXF. Αυτό είναι **συντηρητικό** για τον σκοπό του `isDxfWipe`:
 * μεγαλώνει το baseline, δηλαδή κάνει τον φρουρό πιο πρόθυμο να μπλοκάρει, ποτέ λιγότερο.
 */
export function countDxfEntities(scene: SceneModel | null | undefined): number {
  const entities = scene?.entities;
  if (!Array.isArray(entities)) return 0;
  let count = 0;
  for (const entity of entities) {
    if (!isBimEntityType(entity.type)) count += 1;
  }
  return count;
}

/**
 * Πλήθος DXF οντοτήτων **σχεδίου**: DXF-native (μη-BIM) **χωρίς** τα παράγωγα τοπογραφίας
 * (ισοϋψείς, ετικέτες υψομέτρων, footprint επιφάνειας — `isDerivedTopoProduct`, ADR-650 §M10g).
 *
 * Τα παράγωγα **δεν γράφονται** στο blob (η αποθήκευση τα αφαιρεί) και ξαναχτίζονται σε κάθε
 * φόρτωση. Άρα κάθε μέτρηση που **συγκρίνεται** με ό,τι γράφεται — το baseline του `isDxfWipe`
 * στη φόρτωση, το «έχει ήδη σχέδιο;» του loader, το ρητό άδειασμα, η ερώτηση αντικατάστασης —
 * μετρά αυτή την ΙΔΙΑ προβολή. Αλλιώς ένα blob με ψημένες ισοϋψείς θα έδινε baseline > 0 και
 * εγγραφή 0, δηλαδή ψευδές μπλοκάρισμα (ADR-714 §2.8).
 *
 * Το `countDxfEntities` μένει σκόπιμα ως έχει: ο `isDxfWipe` το καλεί πάνω στη σκηνή **προς
 * εγγραφή**, που έχει ήδη περάσει από την αφαίρεση.
 */
export function countDrawingDxfEntities(scene: SceneModel | null | undefined): number {
  return countDrawingEntitiesWhere(scene, (entity) => !isBimEntityType(entity.type));
}

/**
 * Φρουρός καταστροφικής απώλειας: true όταν η υπό εγγραφή σκηνή **μηδενίζει** τη
 * DXF γεωμετρία ενός αρχείου που αποδεδειγμένα την είχε.
 *
 * ### Γιατί «μηδέν» και όχι ποσοστό
 *
 * Ο προηγούμενος φρουρός ρωτούσε `scene.entities.length === 0` και **αστόχησε**: η
 * καταστροφική εγγραφή είχε 12 κολόνες (BIM) και **μηδέν** DXF, οπότε `12 > 0` →
 * πέρασε και έγραψε 12 πάνω από 1181. Το αποτύπωμα της ζημιάς είναι ακριβώς
 * «DXF → 0 ενώ το BIM επιβιώνει», γιατί το BIM ξαναγεμίζει από τα per-entity
 * Firestore docs ενώ η DXF γεωμετρία ζει **μόνο** στο blob.
 *
 * Ένα ποσοστιαίο κατώφλι θα εισήγαγε false positives σε νόμιμες μαζικές διαγραφές. Το
 * «έπεσε στο απόλυτο μηδέν ενώ πριν υπήρχε» είναι ντετερμινιστικό και πρακτικά
 * αδύνατο ως πρόθεση χρήστη (ποιος σβήνει ΟΛΕΣ τις γραμμές και κρατά μόνο BIM;).
 *
 * Fail-safe κατεύθυνση: με άγνωστο baseline (`0`) επιστρέφει `false` — δεν μπλοκάρουμε
 * ποτέ ένα γνήσιο πρώτο save.
 *
 * @param nextScene        Η σκηνή που πρόκειται να γραφτεί.
 * @param baselineDxfCount Οι DXF οντότητες που ξέρουμε ότι έχει ήδη ο προορισμός.
 */
export function isDxfWipe(
  nextScene: SceneModel | null | undefined,
  baselineDxfCount: number,
): boolean {
  if (baselineDxfCount <= 0) return false;
  return countDxfEntities(nextScene) === 0;
}
