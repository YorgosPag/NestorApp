/**
 * @fileoverview **2D context ΓΙΑ ΤΟ jsdom, ρητά και ανά σουίτα** — το jsdom τρέχει χωρίς native canvas
 * (`pnpm.overrides['jsdom>canvas'] = '-'`), άρα `getContext('2d') === null` (ADR-799 §1). Ο κώδικας που φτιάχνει
 * **μόνος του** καμβάδες (π.χ. οι offscreen του bitmap cache) χρειάζεται context για να προχωρήσει· εδώ το δίνει η σουίτα,
 * με **ΜΟΝΟ** τις μεθόδους που δηλώνει.
 * @module test-utils/canvas-2d
 *
 * 🔑 **Ένα αντίγραφο, όχι εννιά** (N.0.2): το ίδιο τετράστιχο (`let spy` · `beforeAll` → `spyOn(prototype,'getContext')` ·
 *   cast · `afterAll(mockRestore)`) ζούσε χειρόγραφο σε εννιά σουίτες του dxf. Ο βοηθός δηλώνει **μόνος του** και το
 *   `afterAll`, άρα η επαναφορά δεν ξεχνιέται (πρότυπο: το `cleanup` του Testing Library).
 *
 * 🧭 **Ποιο εργαλείο, πότε**:
 *   - **ΕΝΑ** στιγμιότυπο που δίνει το ίδιο το test, με καταγραφή κλήσεων ⇒ `createRecordingCanvas`
 *     (`src/subapps/dxf-viewer/testing/paint-recorder.ts`, ADR-775).
 *   - **ΟΛΟΙ** οι καμβάδες της σουίτας, και όσοι φτιάχνει ο κώδικας υπό δοκιμή ⇒ εδώ (stub στο prototype).
 */

/** Ονόματα **μεθόδων** του 2D context (όχι πεδίων όπως το `lineWidth` ή το `canvas`). */
type Canvas2dMethod = {
  [K in keyof CanvasRenderingContext2D]: CanvasRenderingContext2D[K] extends (...args: never[]) => unknown ? K : never;
}[keyof CanvasRenderingContext2D];

/** Ένα `jest.fn` μεθόδου του stub — με ρητές παραμέτρους/επιστροφή `unknown`, ώστε να μη διαρρέει `any`. */
type ContextMethodMock = jest.Mock<unknown, unknown[]>;

/** Ένα `jest.fn` ανά δηλωμένο όνομα, και τίποτα άλλο. */
function methodMocks<M extends Canvas2dMethod>(methods: readonly M[]): Record<M, ContextMethodMock> {
  // Δηλωμένο cast: το `Object.fromEntries` δεν κρατά τον τύπο των κλειδιών· τα κλειδιά είναι ΑΚΡΙΒΩΣ τα `methods`.
  return Object.fromEntries(methods.map((name) => [name, jest.fn<unknown, unknown[]>()])) as Record<M, ContextMethodMock>;
}

/**
 * Καλείται στο top level του αρχείου ή μέσα σε `describe`: για όσο ζει αυτή η εμβέλεια, το `getContext` **κάθε** καμβά
 * δίνει το **ΙΔΙΟ** ελάχιστο context, με ένα `jest.fn` για καθεμία από τις δηλωμένες μεθόδους και τίποτα άλλο (μόνο για
 * το `'2d'`· κάθε άλλο είδος context ⇒ `null`, όπως στο jsdom). Δηλώνει μόνο
 * του `beforeAll` + `afterAll(restore)`. Επιστρέφει getter του context, για όποιο test θέλει ισχυρισμό πάνω στις κλήσεις.
 */
export function stub2dContextForSuite<M extends Canvas2dMethod>(
  methods: readonly M[],
): () => Readonly<Record<M, ContextMethodMock>> {
  let context: Record<M, ContextMethodMock> | null = null;
  let spy: jest.SpyInstance | null = null;

  beforeAll(() => {
    const stub = methodMocks(methods);
    // Το cast της επιστροφής: το `getContext` είναι ένωση υπερφορτώσεων (περιλαμβάνει και `GPUCanvasContext` από το
    // @webgpu/types)· το stub δηλώνει επίτηδες μόνο ένα υποσύνολο του 2D context.
    const as2d = stub as unknown as ReturnType<HTMLCanvasElement['getContext']>;
    context = stub;
    // ΜΟΝΟ το '2d' παίρνει το stub· κάθε άλλο είδος (webgl, bitmaprenderer…) μένει «δεν υπάρχει», όπως στο jsdom.
    spy = jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation((contextId: unknown) => (contextId === '2d' ? as2d : null));
  });

  afterAll(() => {
    spy?.mockRestore();
    spy = null;
    context = null;
  });

  return () => {
    if (context === null) {
      throw new Error('stub2dContextForSuite: the context exists only while the declaring suite runs');
    }
    return context;
  };
}
