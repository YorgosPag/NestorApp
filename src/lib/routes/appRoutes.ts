/**
 * =============================================================================
 * APP ROUTES - CENTRALIZED APPLICATION ROUTE DEFINITIONS
 * =============================================================================
 *
 * Single source of truth for application-level routes
 *
 * @module lib/routes/appRoutes
 */

export const APP_ROUTES = {
  contacts: '/contacts',
  /**
   * Τα εισερχόμενα email του γραφείου (AI Inbox) — **εκτός** χώρου (`admin`, ADR-787
   * §5.3 γ). Προορισμός της ειδοποίησης νέου email (`email-inbound-service`).
   */
  aiInbox: '/admin/ai-inbox',
  /**
   * **Το προφίλ της εταιρείας** — το **μοναδικό** σημείο όπου γράφονται αριθμός ΓΕΜΗ και επωνυμία (ADR-439).
   * Εκεί στέλνουν η δήλωση μεσιτείας και τα «Στοιχεία ΓΕΜΗ» της βιτρίνας (ADR-841 §7 Α23.9 Φέτα Β) — ήταν
   * γραμμένο με το χέρι σε δύο σημεία (N.0.2). Χωρίς πρόθεμα χώρου: το βάζει ο `Link` του συνόρου (CHECK 3.61).
   */
  accountingSetup: '/accounting/setup',
  /**
   * **Διαχείριση ρόλων και μελών του γραφείου** (ADR-244 · ADR-892). Εκεί στέλνει και η άρνηση «είστε ο
   * τελευταίος διαχειριστής» της αποχώρησης (ADR-892 §13) — ορίστε πρώτα άλλον, μετά φεύγετε.
   */
  roleManagement: '/admin/role-management',
  /**
   * **Η κύρια οθόνη της κατασκευής** — το χαρτοφυλάκιο έργων. Τη ζητούν το πλαϊνό μενού και η ρίζα
   * `/construction`, όπου προσγειώνει ο επιλογέας εταιρείας (ADR-923 §23.2 K3).
   */
  constructionPortfolio: '/construction/portfolio',
} as const;

/**
 * Η άγκυρα της ενότητας «Τραπεζικοί λογαριασμοί» στη Ρύθμιση Λογιστικού (ADR-963 §4.8) — την ορίζει η ενότητα
 * (`id`) και τη ζητά ο σύνδεσμος «Ρύθμιση τιμολόγησης» της επαφής του χώρου. ΜΙΑ τιμή, δύο αναγνώστες.
 */
export const BANK_ACCOUNTS_SECTION_ANCHOR = 'bank-accounts';

/** Ο βαθύς σύνδεσμος προς τη ρύθμιση τιμολόγησης των τραπεζικών λογαριασμών. */
export const ACCOUNTING_BANK_ACCOUNTS_HREF = `${APP_ROUTES.accountingSetup}#${BANK_ACCOUNTS_SECTION_ANCHOR}` as const;

export type AppRouteKey = keyof typeof APP_ROUTES;
export type AppRoute = (typeof APP_ROUTES)[AppRouteKey];
