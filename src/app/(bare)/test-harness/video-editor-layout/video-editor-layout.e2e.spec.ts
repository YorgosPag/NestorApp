import { expect, test, type Page } from '@playwright/test';

import {
  ASPECT_CASES,
  ASPECT_QUERY_PARAM,
  INSPECTOR_REGION,
  MEASURED_REGIONS,
  NARROW_VIEWPORT_CASES,
  OPEN_INSPECTOR_SHEET_SELECTOR,
  READY_ATTRIBUTE,
  SURFACE_CASES,
  SURFACE_QUERY_PARAM,
  VIEWPORT_CASES,
  type SurfaceCaseId,
} from './video-editor-layout-cases';

/**
 * # ΠΥΛΗ «ΚΑΜΙΑ ΚΥΛΙΣΗ» ΤΟΥ ΕΠΕΞΕΡΓΑΣΤΗ ΒΙΝΤΕΟ (CHECK 3.119 · ADR-957 §3.20)
 *
 * **«Χωράει ΟΛΟΣ ο χώρος εργασίας στο παράθυρο — και φαίνεται ΚΑΘΕ περιοχή του;»**
 *
 * 🔴 **ΓΙΑΤΙ ΥΠΑΡΧΕΙ**: ο player στοίβαζε καμβά (`max-h-[70vh]`) · scrubber · λωρίδα · controls · εργαλεία μέσα στο
 * κέλυφος της εφαρμογής ⇒ σε οθόνη 1366×768 ο άνθρωπος κυλούσε για να φτάσει από το καρέ στα κουμπιά. Ένας
 * επεξεργαστής (Premiere · DaVinci · CapCut) δεν κυλά ΠΟΤΕ.
 *
 * 🔑 **ΔΥΟ ΕΡΩΤΗΣΕΙΣ, ΠΟΤΕ ΜΙΑ** (μάθημα CHECK 3.94: το `scrollWidth` βγήκε ΨΕΥΔΕΣ — 390 = «όλα καλά» ενώ το
 * `overflow-x: clip` έκρυβε κομμένο περιεχόμενο):
 *   Κ1 — το ΕΓΓΡΑΦΟ δεν κυλά: `scrollingElement.scrollHeight ≤ innerHeight` και `scrollWidth ≤ innerWidth`.
 *   Κ2 — ΚΑΘΕ περιοχή (μπάρα · σκηνή · transport · πάνελ) ΚΑΙ ο καμβάς βρίσκονται ΟΛΟΚΛΗΡΟΙ μέσα στο παράθυρο
 *        (`getBoundingClientRect`), με ύψος > 0. Ένα κρυμμένο `overflow` περνά το Κ1 αλλά ΟΧΙ το Κ2.
 *
 * 🔑 **ΓΙΑΤΙ PLAYWRIGHT ΚΑΙ ΟΧΙ JEST**: το jsdom δεν έχει διάταξη.
 *
 * 🔑 **§3.20 (δ) — ΔΥΟ ΞΕΝΙΣΤΕΣ, ΜΙΑ ΘΕΣΗ ΠΑΝΕΛ**:
 *   — ο ίδιος χώρος εργασίας ΚΑΙ μέσα στην επιφάνεια του Reel (`?surface=reel`, `FullscreenOverlay`)·
 *   — σε στενή οθόνη (κινητό) το πάνελ είναι bottom Sheet: η περίπτωση το ΑΝΟΙΓΕΙ πρώτα (κλειστό δεν υπάρχει
 *     `inspector` να μετρηθεί) και μετρά Κ1+Κ2 με αυτό ανοιχτό·
 *   Κ3 — ΑΚΡΙΒΩΣ ΕΝΑ `[data-editor-region="inspector"]` στο DOM: ποτέ πάνελ κρυμμένο με CSS ΚΑΙ Sheet μαζί.
 *
 * ⛔ **ΤΟΠΙΚΑ: ΤΡΕΞΕ ΤΟ ΜΟΝΟ ΑΦΟΥ Ο DEV SERVER ΞΑΝΑΜΕΤΑΓΛΩΤΤΙΣΕ** (μάθημα 3.77: μπαγιάτικο bundle).
 */

const HARNESS = '/test-harness/video-editor-layout';
/** Sub-pixel rounding of fractional layouts — never a real overflow. */
const TOLERANCE_PX = 1;
const STABLE_SAMPLES = 3;
const MAX_SAMPLES = 20;
const SAMPLE_INTERVAL_MS = 150;

interface Box {
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly right: number;
  readonly height: number;
}

interface LayoutFindings {
  readonly scrollHeight: number;
  readonly scrollWidth: number;
  readonly innerHeight: number;
  readonly innerWidth: number;
  /** `null` = the region is not in the DOM at all (also a failure). */
  readonly boxes: Readonly<Record<string, Box | null>>;
}

/** Runs IN the page. Self-contained: Playwright serialises it. */
function collectLayout(regions: readonly string[]): LayoutFindings {
  const box = (element: Element | null) => {
    if (element === null) return null;
    const r = element.getBoundingClientRect();
    const round = (n: number) => Math.round(n * 10) / 10;
    return { top: round(r.top), left: round(r.left), bottom: round(r.bottom), right: round(r.right), height: round(r.height) };
  };
  const boxes: Record<string, ReturnType<typeof box>> = {};
  for (const region of regions) boxes[region] = box(document.querySelector(`[data-editor-region="${region}"]`));
  boxes.canvas = box(document.querySelector('[data-player-stage="fill"] canvas'));
  const scrolling = document.scrollingElement ?? document.documentElement;
  return {
    scrollHeight: scrolling.scrollHeight,
    scrollWidth: scrolling.scrollWidth,
    innerHeight: window.innerHeight,
    innerWidth: window.innerWidth,
    boxes,
  };
}

async function sampleUntilStable(page: Page): Promise<LayoutFindings> {
  let previous = '';
  let agreeing = 0;
  for (let sample = 0; sample < MAX_SAMPLES; sample += 1) {
    const findings = await page.evaluate(collectLayout, [...MEASURED_REGIONS]);
    const key = JSON.stringify(findings);
    agreeing = key === previous ? agreeing + 1 : 1;
    if (agreeing >= STABLE_SAMPLES) return findings;
    previous = key;
    await page.waitForTimeout(SAMPLE_INTERVAL_MS);
  }
  throw new Error(`η διάταξη δεν ηρέμησε σε ${MAX_SAMPLES} δείγματα — τελευταίο: ${previous}`);
}

interface LayoutCase {
  readonly surface: SurfaceCaseId;
  readonly aspect: string;
  readonly viewport: { readonly width: number; readonly height: number };
}

async function openHarness(page: Page, { surface, aspect, viewport }: LayoutCase): Promise<void> {
  await page.setViewportSize(viewport);
  await page.goto(`${HARNESS}?${ASPECT_QUERY_PARAM}=${aspect}&${SURFACE_QUERY_PARAM}=${surface}`);
  await expect(page.locator(`[${READY_ATTRIBUTE}]`)).toBeAttached({ timeout: 180_000 });
  await expect(page.locator('[data-player-stage="fill"] canvas')).toBeVisible();
}

/** Κ1 + Κ2 on one measurement. */
function expectFits(found: LayoutFindings): void {
  expect.soft(found.scrollHeight, 'Κ1 — το έγγραφο κυλά κάθετα').toBeLessThanOrEqual(found.innerHeight);
  expect.soft(found.scrollWidth, 'Κ1 — το έγγραφο κυλά οριζόντια').toBeLessThanOrEqual(found.innerWidth);
  for (const [region, box] of Object.entries(found.boxes)) {
    expect.soft(box, `Κ2 — η περιοχή «${region}» λείπει από το DOM`).not.toBeNull();
    if (box === null) continue;
    expect.soft(box.height, `Κ2 — «${region}» έχει μηδενικό ύψος`).toBeGreaterThan(0);
    expect.soft(box.top, `Κ2 — «${region}» βγαίνει πάνω από το παράθυρο`).toBeGreaterThanOrEqual(-TOLERANCE_PX);
    expect.soft(box.left, `Κ2 — «${region}» βγαίνει αριστερά`).toBeGreaterThanOrEqual(-TOLERANCE_PX);
    expect.soft(box.bottom, `Κ2 — «${region}» βγαίνει κάτω από το παράθυρο`).toBeLessThanOrEqual(found.innerHeight + TOLERANCE_PX);
    expect.soft(box.right, `Κ2 — «${region}» βγαίνει δεξιά`).toBeLessThanOrEqual(found.innerWidth + TOLERANCE_PX);
  }
}

/** Κ3 — the properties panel is mounted in exactly one place. */
async function expectOneInspector(page: Page): Promise<void> {
  await expect.soft(page.locator(`[data-editor-region="${INSPECTOR_REGION}"]`), 'Κ3 — το πάνελ ιδιοτήτων δεν είναι ΕΝΑ')
    .toHaveCount(1);
}

const REEL_ASPECT = '9x16';

/** Wide windows: the page host in both frame shapes · the Reel host (9:16 only — a Reel is vertical). */
const WIDE_CASES: readonly LayoutCase[] = [
  ...ASPECT_CASES.flatMap((aspect) =>
    VIEWPORT_CASES.map((viewport) => ({ surface: 'page' as const, aspect: aspect.id, viewport }))),
  ...VIEWPORT_CASES.map((viewport) => ({ surface: 'reel' as const, aspect: REEL_ASPECT, viewport })),
];

/** Narrow windows: both hosts, 9:16 — the properties panel is a bottom Sheet. */
const NARROW_CASES: readonly LayoutCase[] = SURFACE_CASES.flatMap((surface) =>
  NARROW_VIEWPORT_CASES.map((viewport) => ({ surface, aspect: REEL_ASPECT, viewport })));

const caseName = ({ surface, aspect, viewport }: LayoutCase) => `${surface} · ${aspect} σε ${viewport.width}×${viewport.height}`;

for (const layoutCase of WIDE_CASES) {
  test(`ADR-957 §3.20 — ${caseName(layoutCase)}: καμία κύλιση, κάθε περιοχή ορατή`, async ({ page }) => {
    await openHarness(page, layoutCase);
    const found = await test.step('ηρεμία διάταξης + μέτρηση', () => sampleUntilStable(page));
    expectFits(found);
    await expectOneInspector(page);
  });
}

for (const layoutCase of NARROW_CASES) {
  test(`ADR-957 §3.20 (δ) — ${caseName(layoutCase)}: το Sheet ανοίγει, καμία κύλιση, ΕΝΑ πάνελ`, async ({ page }) => {
    await openHarness(page, layoutCase);
    await page.locator(OPEN_INSPECTOR_SHEET_SELECTOR).click();
    await expect(page.locator(`[data-editor-region="${INSPECTOR_REGION}"]`)).toBeVisible();
    const found = await test.step('ηρεμία διάταξης + μέτρηση (Sheet ανοιχτό)', () => sampleUntilStable(page));
    expectFits(found);
    await expectOneInspector(page);
  });
}
