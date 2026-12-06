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

/**
 * Καλείται στο top level του αρχείου ή μέσα σε `describe`: για όσο ζει αυτή η εμβέλεια, το `getContext` **κάθε** καμβά
 * δίνει το **ΙΔΙΟ** ελάχιστο context, με ένα `jest.fn` για καθεμία από τις δηλωμένες μεθόδους και τίποτα άλλο. Δηλώνει μόνο
 * του `beforeAll` + `afterAll(restore)`. Επιστρέφει getter του context, για όποιο test θέλει ισχυρισμό πάνω στις κλήσεις.
 */
export function stub2dContextForSuite<M extends Canvas2dMethod>(
  methods: readonly M[],
): () => Readonly<Record<M, jest.Mock>> {
  let context: Record<M, jest.Mock> | null = null;
  let spy: jest.SpyInstance | null = null;

  beforeAll(() => {
    const stub = {} as Record<M, jest.Mock>;
    for (const name of methods) stub[name] = jest.fn();
    context = stub;
    // Το ΕΝΑ cast: η επιστροφή του `getContext` είναι ένωση υπερφορτώσεων (περιλαμβάνει και `GPUCanvasContext` από το
    // @webgpu/types)· το stub δηλώνει επίτηδες μόνο ένα υποσύνολο του 2D context.
    spy = jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(stub as unknown as ReturnType<HTMLCanvasElement['getContext']>);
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
