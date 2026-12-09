/**
 * =============================================================================
 * ENTITY ROUTES - CENTRALIZED ENTITY NAVIGATION DEFINITIONS
 * =============================================================================
 *
 * Single source of truth for entity-related routes.
 * Eliminates hardcoded template literals across the codebase.
 *
 * @module lib/routes/entityRoutes
 */

import { typedHref, withQuery } from '@/lib/workspace/route-worlds';

const SPACES_PARKING_PATH = '/spaces/parking' as const;
/** Η παράμετρος της καρτέλας επαφής — ο αναγνώστης της είναι το `useContactDetailsController`. */
export const CONTACT_TAB_QUERY_PARAM = 'tab' as const;
const SPACES_STORAGE_PATH = '/spaces/storage' as const;

export const ENTITY_ROUTES = {
  crm: {
    leads: '/crm/leads',
    lead: (id: string) => typedHref(`/crm/leads/${id}`),
    tasks: '/crm/tasks',
    task: (id: string) => typedHref(`/crm/tasks/${id}`),
    /** Τα ενιαία εισερχόμενα συνομιλιών (Telegram · WhatsApp · σελίδα πελάτη …) με απάντηση — ADR-939. */
    communications: '/crm/communications',
  },
  contacts: {
    list: '/contacts',
    withFilter: (term: string) => withQuery('/contacts', `filter=${encodeURIComponent(term)}`),
    withId: (id: string) => withQuery('/contacts', `contactId=${id}`),
    /**
     * Η επαφή **ανοιγμένη σε συγκεκριμένη καρτέλα** (`tab` = id ενότητας, π.χ. `activities`) — ADR-964:
     * «οι ΚΑΔ ζουν στην επαφή» οδηγεί στους ΚΑΔ, όχι στα βασικά στοιχεία.
     */
    withTab: (id: string, tab: string) =>
      withQuery('/contacts', `contactId=${id}&${CONTACT_TAB_QUERY_PARAM}=${encodeURIComponent(tab)}`),
  },
  /**
   * 🔴 **ΤΟ `withId` ΕΔΕΙΧΝΕ ΣΤΗ ΣΕΛΙΔΑ ΠΟΥ ΑΓΝΟΟΥΣΕ ΤΗΝ ΠΑΡΑΜΕΤΡΟ** (ADR-777 §8.30).
   *
   * Ήταν `/properties?propertyId=${id}` — και το `/properties` διάβαζε **μόνο**
   * `?view`. Επειδή αυτό είναι το **κεντρικό μητρώο**, το ελάττωμα δεν έμεινε σε
   * ένα σημείο: πολλαπλασιάστηκε σε κάθε καταναλωτή του, όλοι «σωστά» γραμμένοι.
   *
   * Πλέον δείχνει στην **καρτέλα**: `/properties/:id`, μια σελίδα με δική της
   * διεύθυνση — γιατί ένας σύνδεσμος οφείλει να οδηγεί **κάπου**.
   *
   * ⚠️ **Η ΕΠΙΛΟΓΗ ΔΕΝ ΕΙΝΑΙ ΤΡΙΤΗ ΣΥΜΒΑΣΗ.** Απαντά **άλλο ερώτημα**: *«ποια γραμμή
   * της λίστας είναι επιλεγμένη;»* — όχι *«ποιο ακίνητο κοιτάω;»*. Το πρώτο είναι
   * κατάσταση μιας οθόνης και ζει στο ερώτημα (`?selected=`, ADR-840 Σ3)· το δεύτερο
   * είναι ταυτότητα και ζει στη **διαδρομή**.
   */
  properties: {
    list: '/properties',
    withId: (id: string) => typedHref(`/properties/${encodeURIComponent(id)}`),
    /**
     * Η καρτέλα, **ανοιγμένη σε συγκεκριμένη ενότητα** (έγγραφα, φωτογραφίες…).
     * Η τιμή ταξιδεύει στη διεύθυνση ώστε ο σύνδεσμος να μοιράζεται: «δες τα
     * έγγραφα του Δ3» δεν είναι το ίδιο με «δες το Δ3».
     */
    withTab: (id: string, tab: string) =>
      typedHref(`/properties/${encodeURIComponent(id)}?tab=${encodeURIComponent(tab)}`),
    /**
     * Η ενιαία οθόνη στην όψη **λίστα**, με **επιλεγμένο** ακίνητο (ADR-840 Σ3). Κατάσταση οθόνης, όχι ταυτότητα.
     * Ήταν `inSpaces` → `/spaces/properties?propertyId=` — η διαδρομή έγινε ανακατεύθυνση, το όνομα έλεγε ψέματα.
     */
    inList: (id: string) => withQuery('/properties', `view=list&selected=${encodeURIComponent(id)}`),
    /** Η ενιαία οθόνη στην όψη «λίστα», χωρίς επιλογή — εκεί όπου έστελνε ως το Σ3 κάθε «Ακίνητα» των Χώρων. */
    listView: withQuery('/properties', 'view=list'),
    /**
     * **Η ΜΙΑ πόρτα δημιουργίας ακινήτου** — η ενσωματωμένη φόρμα της όψης «λίστα» (`usePropertyCreation`).
     *
     * 🔴 Γιατί υπάρχει γραμμή εδώ: η καρτέλα (`/properties/[id]`) δείχνει κουμπί «Νέο Ακίνητο»,
     * αλλά η ροή δημιουργίας ζει **μόνο** στην οθόνη. Χωρίς αυτή τη γραμμή ο κάθε καταναλωτής θα
     * έγραφε ωμή διεύθυνση — και η μετακίνηση της σελίδας (ADR-840 Σ3: από `/spaces/properties`)
     * θα τους άφηνε **όλους** σπασμένους, «σωστά» γραμμένους. Άλλαξε εδώ, **μία** φορά.
     */
    create: withQuery('/properties', 'view=list&new=1'),
  },
  /**
   * Η καρτέλα ενός κτιρίου. Το `/buildings/:id` υπάρχει μόνο ως ανακατεύθυνση **προς αυτό** (ADR-875 §11) — ο
   * σύνδεσμος πάει κατευθείαν, χωρίς δεύτερο ταξίδι. Χρήση: «Π-5 · σε άλλο κτίριο (Β)» (ADR-898 §20).
   */
  buildings: {
    withId: (id: string) => withQuery('/buildings', `buildingId=${encodeURIComponent(id)}`),
  },
  /**
   * Οι οθόνες θέσεων στάθμευσης και αποθηκών — **η ΜΙΑ δήλωση** της διεύθυνσής τους. Τη ζητούν το πλαϊνό
   * μενού, οι ρίζες `/parking` και `/storage` (ADR-923 §23.2 K3: ο επιλογέας εταιρείας κρατά μόνο τον
   * τομέα ⇒ χωρίς ρίζα, 404) και οι σύνδεσμοι με επιλογή.
   */
  spaces: {
    parkingList: SPACES_PARKING_PATH,
    storageList: SPACES_STORAGE_PATH,
    parking: (id: string) => withQuery(SPACES_PARKING_PATH, `parkingId=${id}`),
    storage: (id: string) => withQuery(SPACES_STORAGE_PATH, `storageId=${id}`),
  },
  obligations: {
    list: '/obligations',
    edit: (id: string) => typedHref(`/obligations/${id}/edit`),
  },
  /**
   * 🔴 **Η ΚΑΡΤΕΛΑ ΠΑΡΑΓΓΕΛΙΑΣ ΖΕΙ ΣΤΟ `/procurement/purchase-orders/:id`** (ADR-849 Β1).
   * Η ειδοποίηση έγκρισης έγραφε με το χέρι `/procurement/<id>` — διεύθυνση **χωρίς
   * σελίδα** (404), αόρατη σε κάθε πύλη γιατί ο φρουρός της κοιτούσε μόνο αρχεία
   * `*-notifier.service.ts`.
   */
  procurement: {
    purchaseOrder: (id: string) =>
      typedHref(`/procurement/purchase-orders/${encodeURIComponent(id)}`),
  },
} as const;
