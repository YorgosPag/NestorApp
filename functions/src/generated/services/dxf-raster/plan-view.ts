// ⚠️ GENERATED — DO NOT EDIT. Verbatim projection of src/services/dxf-raster/plan-view.ts (ADR-874 · CHECK 3.93).
// Edit the source, then run: npm run generate:functions-projection
// sha256:f555ecfa05775f5a7157b61d7e0b7113133fc5451dbbb8703355897e8ca1da30

/**
 * =============================================================================
 * Η ΟΨΗ ΚΑΤΟΨΗΣ ΤΟΥ SERVER — είσοδοι + αποτύπωμα (ADR-922 §3.15 B0)
 * =============================================================================
 *
 * Ο server ζωγραφίζει ένα σχέδιο **όπως το δείχνει το επίπεδό του** (Revit: η όψη τυπώνεται με ΤΙΣ ΔΙΚΕΣ ΤΗΣ
 * V/G · View Range · κλίμακα) και **με τις πένες της εταιρείας** (ArchiCAD Pen Set · AutoCAD CTB). Εδώ ζει η ΜΙΑ
 * απάντηση στο «με ποιες εισόδους όψης;» και στο «άλλαξαν από την τελευταία απόδοση;».
 *
 * | είσοδος | πηγή | απουσία |
 * |---|---|---|
 * | ρυθμίσεις όψης | `dxf_viewer_levels.bimRenderSettings` (μέσω `migrate` + `resolve`) | `resolveBimSettings(null)` |
 * | πένες | `dxf_viewer_pen_tables/{companyId}.overrides` (καθαρισμένες) | `PEN_TABLE_MM` |
 *
 * 🔑 **Αποτύπωμα = μόνο ό,τι αλλάζει την κάτοψη** ({@link PLAN_VIEW_SETTING_ROLE}). Κλειστός πίνακας πάνω σε
 * `keyof ResolvedBimSettings`: νέο πεδίο ρύθμισης που κανείς δεν ταξινόμησε **δεν μεταγλωττίζεται** — ποτέ
 * σιωπηλή «ρύθμιση που δεν ξαναβγάζει την εικόνα», ποτέ αλλαγή του 3D (στυλ, φόντο, γυαλί) που ξαναβγάζει
 * χιλιάδες ίδιες εικόνες. Πρότυπο Bazel action key: το κλειδί είναι οι είσοδοι που **διαβάζει** η ενέργεια.
 *
 * 🔑 **Κανονική μορφή πριν το hash**: το αποτύπωμα παίρνεται από τις **επιλυμένες** τιμές (`sortKeysDeep`), όχι από
 * τα ωμά έγγραφα — «πεδίο απόν» και «πεδίο = προεπιλογή» είναι η ΙΔΙΑ όψη, άρα το ΙΔΙΟ αποτύπωμα.
 *
 * ⚠️ Φορητό: προβάλλεται αυτούσιο στα Functions (ADR-874) ⇒ **μόνο** σχετικές εισαγωγές προβεβλημένων modules.
 *
 * @module services/dxf-raster/plan-view
 */

import { fnv1a64Hex } from '../../lib/hash/fnv1a';
import { sortKeysDeep } from '../../lib/sort-keys-deep';
import {
  migrateBimRenderSettings,
  resolveBimSettings,
  type BimRenderSettings,
  type ResolvedBimSettings,
} from '../../subapps/dxf-viewer/config/bim-render-settings-types';
import {
  buildEffectivePenTable,
  penTableOverridesFromUnknown,
  type EffectivePenTable,
} from '../../subapps/dxf-viewer/config/bim-pen-table-types';

/** Τα ωμά έγγραφα όπως τα διάβασε ο server — `null` ⇒ δεν υπάρχει (επίπεδο χωρίς ρυθμίσεις · εταιρεία χωρίς πένες). */
export interface PlanViewSources {
  readonly levelSettings: unknown;
  readonly penOverrides: unknown;
}

/** Η όψη με την οποία ζωγραφίζει ο server — επιλυμένη, πλήρης, με το αποτύπωμά της. */
export interface PlanView {
  readonly settings: ResolvedBimSettings;
  readonly penTable: EffectivePenTable;
  /** 16 πεζά hex — αλλάζει **ακριβώς** όταν αλλάζει κάτι που αλλάζει την κάτοψη. */
  readonly digest: string;
}

/** `plan` ⇒ αλλάζει τα pixels της κάτοψης· `viewport` ⇒ μόνο το 3D / την οθόνη του viewer. */
export type PlanViewSettingRole = 'plan' | 'viewport';

/**
 * 🔒 **Ο κλειστός πίνακας.** Κάθε πεδίο των επιλυμένων ρυθμίσεων δηλώνεται εδώ — αλλιώς δεν μεταγλωττίζεται.
 * Σε αμφιβολία ⇒ `plan`: μια περιττή απόδοση κοστίζει δευτερόλεπτα, μια μπαγιάτικη εικόνα κοστίζει εμπιστοσύνη.
 */
export const PLAN_VIEW_SETTING_ROLE: Readonly<Record<keyof ResolvedBimSettings, PlanViewSettingRole>> = {
  drawingScale: 'plan',
  // Το «ο χρήστης κλείδωσε την κλίμακα» αφορά τον αυτόματο fit του viewer — την κλίμακα την κρατά ήδη το `drawingScale`.
  drawingScaleUserSet: 'viewport',
  viewRange: 'plan',
  objectStyles: 'plan',
  disciplineVisibility: 'plan',
  colorBySystem: 'plan',
  visualStyle: 'viewport',
  faceMode: 'viewport',
  edgeMode: 'viewport',
  backgroundMode: 'viewport',
  glassQuality: 'viewport',
  meshWireMode: 'viewport',
  meshWireWidthPx: 'viewport',
  realisticMaterials: 'viewport',
  showHeatLoad: 'plan',
  showStructuralCore: 'plan',
  showFinishSkin: 'plan',
  showReinforcement: 'plan',
  cutPlaneActive: 'plan',
  xAxisCut: 'plan',
  yAxisCut: 'plan',
  planLinesOnly: 'plan',
  dxfImport: 'plan',
};

const PLAN_KEYS = (Object.keys(PLAN_VIEW_SETTING_ROLE) as Array<keyof ResolvedBimSettings>)
  .filter((key) => PLAN_VIEW_SETTING_ROLE[key] === 'plan');

/**
 * Το σχήμα του υλικού του αποτυπώματος. Ανέβασέ το όταν αλλάζει **η ερμηνεία** των εισόδων (όχι οι τιμές τους) —
 * π.χ. νέος κανόνας επίλυσης — ώστε κάθε σφραγίδα του παλιού σχήματος να κριθεί μπαγιάτικη.
 */
export const PLAN_VIEW_DIGEST_SCHEMA = 1;

function settingsOf(raw: unknown): ResolvedBimSettings {
  const stored = typeof raw === 'object' && raw !== null ? (raw as BimRenderSettings) : null;
  return resolveBimSettings(migrateBimRenderSettings(stored).settings);
}

/** Ό,τι μπαίνει στο hash: μόνο τα πεδία `plan` + ο πίνακας πενών, σε κανονική μορφή. */
function digestMaterialOf(settings: ResolvedBimSettings, penTable: EffectivePenTable): string {
  const plan: Partial<Record<keyof ResolvedBimSettings, unknown>> = {};
  for (const key of PLAN_KEYS) plan[key] = settings[key];
  return JSON.stringify(sortKeysDeep({ schema: PLAN_VIEW_DIGEST_SCHEMA, plan, penTable }));
}

/** **Ωμά έγγραφα → όψη.** Καθαρή, ντετερμινιστική, δεν πετά: κάθε κακοσχηματισμένη είσοδος πέφτει στην προεπιλογή. */
export function planViewOf(sources: PlanViewSources): PlanView {
  const settings = settingsOf(sources.levelSettings);
  const penTable = buildEffectivePenTable(penTableOverridesFromUnknown(sources.penOverrides));
  return { settings, penTable, digest: fnv1a64Hex(digestMaterialOf(settings, penTable)) };
}

/** Το αποτύπωμα της ουδέτερης όψης (χωρίς επίπεδο, χωρίς πένες εταιρείας). */
export const DEFAULT_PLAN_VIEW_DIGEST = planViewOf({ levelSettings: null, penOverrides: null }).digest;
