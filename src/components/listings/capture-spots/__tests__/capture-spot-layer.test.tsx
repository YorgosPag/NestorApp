/**
 * @fileoverview 📍 **ΤΟ ΕΠΙΠΕΔΟ ΤΩΝ ΣΗΜΕΙΩΝ ΛΗΨΗΣ, ΕΚΤΕΛΕΣΜΕΝΟ** (ADR-897 Φ2).
 * @related ../CaptureSpotLayer.tsx
 *
 * Λ1 — ο κώνος ζωγραφίζεται **μόνο** για τον τρέχοντα, με το **δηλωμένο** πλάτος φακού;
 * Λ2 — κάθε σημείο είναι κουμπί με όνομα, που ενεργοποιείται με κλικ **και** Enter/Space;
 * Λ3 — χωρίς `onActivate` είναι διακοσμητικό (τίποτα εστιάσιμο, τίποτα στο δέντρο προσβασιμότητας);
 * Λ4 — μηδέν inline style (N.3), `viewBox` στις διαστάσεις της εικόνας (όχι 0..100 — ο κώνος δεν παραμορφώνεται).
 * Λ5 — στόχος αφής ≥ 20 px **οθόνης** γύρω από κάθε σημείο (μετρημένο: 8×8 px σε κινητό 390).
 * Λ6 — αχνοί κώνοι των ΑΛΛΩΝ σημείων **μόνο** όταν τους ζητά ο επεξεργαστής (ADR-897 §3.13)· ο θεατής ποτέ.
 * Λ7 — σήμα-αριθμός **πίσω** από την κάμερα, ίδιος αριθμός με τη λίστα, πάτημα = επιλογή (ADR-897 §3.13).
 * Λ8 — λήψη «από ψηλά» ⇒ διακεκομμένο αποτύπωμα, χωρίς κώνο, πατιέται από το περίγραμμα (ADR-897 §3.14).
 * Λ9 — πολλά αποτυπώματα: κάτω από κάθε τελεία, εσωτερικό χωρίς στόχο δείκτη — η θέση μέσα τους μένει πατήσιμη.
 * Λ10 — οι αριθμοί δεν κάθονται ποτέ ο ένας πάνω στον άλλο: σύμπτωση ⇒ βεντάλια + γραμμή οδηγός, δικός στόχος ανά αριθμό.
 */

import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { TooltipProvider } from '@/components/ui/tooltip';
import { conePath } from '@/lib/geometry/view-cone';

import { CaptureSpotLayer, CaptureSpotMarkers, type CaptureSpotMarker } from '../CaptureSpotLayer';
import { captureSpotMetrics } from '../capture-spot-metrics';

const IMAGE = { width: 2000, height: 1000 };
const MARKERS: CaptureSpotMarker[] = [
  { key: '0', label: 'Φωτογραφία 1', spot: { x: 0.25, y: 0.5, headingRad: 0, fovRad: 1.2 } },
  { key: '1', label: 'Φωτογραφία 2', spot: { x: 0.75, y: 0.5, headingRad: Math.PI / 2, fovRad: 0.8 } },
];

describe('Λ1 — κώνος μόνο για τον τρέχοντα, με το δηλωμένο πλάτος', () => {
  it('ένας κώνος, με το `fovRad` του τρέχοντος', () => {
    const { container } = render(
      <CaptureSpotLayer image={IMAGE} markers={MARKERS} currentKey="1" onActivate={jest.fn()} ariaLabel="Κάτοψη" />,
    );
    const expected = conePath(0.8 / 2, captureSpotMetrics(IMAGE).cone);
    const cones = [...container.querySelectorAll('path')].filter((path) => path.getAttribute('d') === expected);
    expect(cones).toHaveLength(1);
    expect(cones[0].getAttribute('transform')).toBe('translate(1500 500) rotate(90)');
  });

  it('χωρίς τρέχοντα ⇒ κανένας κώνος, κανένα `aria-current`', () => {
    const { container } = render(<CaptureSpotLayer image={IMAGE} markers={MARKERS} currentKey={null} onActivate={jest.fn()} />);
    const big = conePath(1.2 / 2, captureSpotMetrics(IMAGE).cone);
    expect([...container.querySelectorAll('path')].some((path) => path.getAttribute('d') === big)).toBe(false);
    expect(container.querySelector('[aria-current]')).toBeNull();
  });
});

describe('Λ2 — κουμπιά με όνομα, κλικ και πληκτρολόγιο', () => {
  it('κλικ, Enter και Space ενεργοποιούν το σωστό σημείο', async () => {
    const onActivate = jest.fn();
    render(<CaptureSpotLayer image={IMAGE} markers={MARKERS} currentKey="0" onActivate={onActivate} ariaLabel="Κάτοψη" />);
    const second = screen.getByRole('button', { name: 'Φωτογραφία 2' });
    await userEvent.click(second);
    second.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onActivate.mock.calls).toEqual([['1'], ['1'], ['1']]);
    expect(screen.getByRole('button', { name: 'Φωτογραφία 1' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('group', { name: 'Κάτοψη' })).toBeInTheDocument();
  });
});

describe('Λ3 — χωρίς `onActivate`, διακοσμητικό', () => {
  it('κανένα κουμπί, τίποτα εστιάσιμο', () => {
    const { container } = render(<CaptureSpotLayer image={IMAGE} markers={MARKERS} currentKey="0" />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(container.querySelector('[tabindex]')).toBeNull();
  });
});

describe('Λ4 — μηδέν inline style, viewBox της εικόνας', () => {
  it('καμία ιδιότητα `style`, viewBox = πλάτος × ύψος', () => {
    const { container } = render(<CaptureSpotLayer image={IMAGE} markers={MARKERS} currentKey="0" onActivate={jest.fn()} />);
    expect(container.querySelector('svg')).toHaveAttribute('viewBox', '0 0 2000 1000');
    expect(container.querySelector('[style]')).toBeNull();
  });
});

describe('Λ5 — στόχος αφής σε pixel οθόνης (WCAG 2.5.8, ADR-897 §6)', () => {
  it('κάθε διαδραστικό σημείο έχει αόρατο δακτύλιο σταθερού πάχους οθόνης, που ενεργοποιεί το ΙΔΙΟ σημείο', async () => {
    const onActivate = jest.fn();
    const { container } = render(<CaptureSpotLayer image={IMAGE} markers={MARKERS} currentKey="0" onActivate={onActivate} />);
    const rings = [...container.querySelectorAll('[data-tap-ring]')];
    expect(rings).toHaveLength(MARKERS.length);
    for (const ring of rings) {
      expect(ring).toHaveAttribute('vector-effect', 'non-scaling-stroke');
      expect(Number(ring.getAttribute('stroke-width'))).toBeGreaterThanOrEqual(20);
      expect(ring).toHaveAttribute('aria-hidden');
    }
    // ⚠️ Ο τρέχων ζωγραφίζεται τελευταίος (από πάνω) ⇒ η σειρά στο DOM δεν είναι η σειρά των σημείων· διαλέγουμε με τη θέση.
    const second = rings.find((ring) => ring.getAttribute('cx') === String(MARKERS[1].spot.x * IMAGE.width));
    await userEvent.click(second as Element);
    expect(onActivate).toHaveBeenCalledWith('1');
  });

  it('η «μύτη» κατεύθυνσης (ζωγραφίζεται ΠΑΝΩ από τον δακτύλιο) δεν τρώει την αφή', () => {
    const { container } = render(<CaptureSpotLayer image={IMAGE} markers={MARKERS} currentKey="0" onActivate={jest.fn()} />);
    const paths = [...container.querySelectorAll('path')];
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) expect(path.getAttribute('class')).toContain('pointer-events-none');
  });

  it('διακοσμητικό επίπεδο ⇒ κανένας δακτύλιος', () => {
    const { container } = render(<CaptureSpotLayer image={IMAGE} markers={MARKERS} currentKey="0" />);
    expect(container.querySelector('[data-tap-ring]')).toBeNull();
  });
});

describe('Λ6 — αχνοί κώνοι των άλλων σημείων: μόνο στον επεξεργαστή (ADR-897 §3.13)', () => {
  const metrics = captureSpotMetrics(IMAGE);
  const otherCones = (container: HTMLElement) => [...container.querySelectorAll('path[data-other-cone]')];

  it('🔴 `otherCones` ⇒ ένας αχνός κώνος για ΚΑΘΕ μη τρέχον σημείο, με το ΔΙΚΟ του πλάτος φακού', () => {
    const { container } = render(
      <svg>
        <CaptureSpotMarkers image={IMAGE} markers={MARKERS} currentKey="1" onActivate={jest.fn()} metrics={metrics} otherCones />
      </svg>,
    );
    const cones = otherCones(container);
    expect(cones).toHaveLength(1);
    expect(cones[0].getAttribute('d')).toBe(conePath(1.2 / 2, metrics.cone));
    expect(cones[0].getAttribute('transform')).toBe('translate(500 500) rotate(0)');
    expect(cones[0]).toHaveAttribute('aria-hidden');
  });

  it('χωρίς τρέχοντα ⇒ αχνός κώνος σε ΟΛΑ τα σημεία', () => {
    const { container } = render(
      <svg>
        <CaptureSpotMarkers image={IMAGE} markers={MARKERS} currentKey={null} metrics={metrics} otherCones />
      </svg>,
    );
    expect(otherCones(container)).toHaveLength(2);
  });

  it('🔴 ο θεατής της αγγελίας (`CaptureSpotLayer`) δεν τους ζωγραφίζει ΠΟΤΕ — ιδίωμα Zillow', () => {
    const { container } = render(
      <CaptureSpotLayer image={IMAGE} markers={MARKERS} currentKey="1" onActivate={jest.fn()} ariaLabel="Κάτοψη" />,
    );
    expect(otherCones(container)).toHaveLength(0);
  });
});

describe('Λ7 — σήμα-αριθμός: ποιας φωτογραφίας είναι ο κώνος (ADR-897 §3.13)', () => {
  const metrics = captureSpotMetrics(IMAGE);
  const NUMBERED: CaptureSpotMarker[] = MARKERS.map((marker, index) => ({
    ...marker, badge: { number: index + 1, name: marker.label, thumbnailUrl: null },
  }));
  const renderNumbered = (onActivate = jest.fn()) => render(
    <TooltipProvider>
      <svg>
        <CaptureSpotMarkers image={IMAGE} markers={NUMBERED} currentKey="1" onActivate={onActivate} metrics={metrics} />
      </svg>
    </TooltipProvider>,
  );

  it('🔴 κάθε σημείο δείχνει τον ΔΙΚΟ του αριθμό, πίσω από την κάμερα (αντίθετα από την κατεύθυνση)', () => {
    const { container } = renderNumbered();
    const badges = [...container.querySelectorAll('g[data-spot-badge]')];
    expect(badges.map((badge) => badge.textContent)).toEqual(['1', '2']);
    // Φωτογραφία 1: κοιτά πάνω (0) στο (500, 500) ⇒ το σήμα ΚΑΤΩ από την τελεία.
    const first = badges[0].querySelector('circle');
    expect(Number(first?.getAttribute('cx'))).toBeCloseTo(500);
    expect(Number(first?.getAttribute('cy'))).toBeGreaterThan(500);
    // Φωτογραφία 2: κοιτά δεξιά (π/2) στο (1500, 500) ⇒ το σήμα ΑΡΙΣΤΕΡΑ.
    const second = badges[1].querySelector('circle');
    expect(Number(second?.getAttribute('cx'))).toBeLessThan(1500);
    expect(Number(second?.getAttribute('cy'))).toBeCloseTo(500);
    badges.forEach((badge) => expect(badge).toHaveAttribute('aria-hidden'));
  });

  it('🔴 πάτημα στο σήμα = επιλογή του σημείου του', async () => {
    const onActivate = jest.fn();
    const { container } = renderNumbered(onActivate);
    const badge = container.querySelectorAll('g[data-spot-badge]')[0];
    await userEvent.click(badge.querySelector('circle') as Element);
    expect(onActivate).toHaveBeenCalledWith('0');
  });

  it('ο θεατής της αγγελίας (χωρίς `badge`) δεν δείχνει αριθμούς', () => {
    const { container } = render(<CaptureSpotLayer image={IMAGE} markers={MARKERS} currentKey="1" />);
    expect(container.querySelector('g[data-spot-badge]')).toBeNull();
  });
});

describe('Λ8 — 🛰️ ADR-897 §3.14: αποτύπωμα αντί για κώνο', () => {
  const OVERHEAD: CaptureSpotMarker = {
    key: '2', label: 'Ορθοφωτογραφία',
    spot: { kind: 'overhead', x: 0.5, y: 0.5, headingRad: Math.PI / 2, extent: 0.2, aspect: 0.5 },
  };

  it('διακεκομμένο ορθογώνιο στο μέγεθος της δήλωσης, στραμμένο όπως η πάνω πλευρά — και ΚΑΝΕΝΑΣ κώνος', () => {
    const { container } = render(
      <CaptureSpotLayer image={IMAGE} markers={[OVERHEAD]} currentKey="2" onActivate={jest.fn()} ariaLabel="Κάτοψη" />,
    );
    const footprint = container.querySelector('[data-footprint]');
    expect(footprint?.getAttribute('transform')).toBe('translate(1000 500) rotate(90)');
    const rect = footprint?.querySelector('rect');
    expect(rect?.getAttribute('width')).toBe('400');
    expect(rect?.getAttribute('height')).toBe('200');
    expect(rect?.getAttribute('stroke-dasharray')).toBeTruthy();
    const anyCone = [...container.querySelectorAll('path')].some((path) => path.getAttribute('d')?.startsWith('M 0 0 L'));
    expect(anyCone).toBe(false);
  });

  it('ο επεξεργαστής δεν ζωγραφίζει αχνό κώνο για αποτύπωμα — μόνο για τις λήψεις από το έδαφος', () => {
    const { container } = render(
      <svg>
        <CaptureSpotMarkers image={IMAGE} markers={[...MARKERS, OVERHEAD]} currentKey={null} metrics={captureSpotMetrics(IMAGE)}
          otherCones />
      </svg>,
    );
    expect(container.querySelectorAll('[data-other-cone]')).toHaveLength(2);
  });

  it('το ΠΕΡΙΓΡΑΜΜΑ του αποτυπώματος πατιέται — επιλέγει τη φωτογραφία', async () => {
    const onActivate = jest.fn();
    const { container } = render(
      <CaptureSpotLayer image={IMAGE} markers={[OVERHEAD]} currentKey={null} onActivate={onActivate} ariaLabel="Κάτοψη" />,
    );
    const rect = container.querySelector('[data-footprint-edge]');
    if (rect === null) throw new Error('no footprint edge');
    await userEvent.click(rect);
    expect(onActivate).toHaveBeenCalledWith('2');
  });
});

describe('Λ9 — 🛰️ πολλά αποτυπώματα δεν σκεπάζουν ΠΟΤΕ σημεία ούτε το ένα το άλλο (Giorgio 01/12)', () => {
  const footprint = (key: string, x: number): CaptureSpotMarker => ({
    key, label: `Ορθοφωτογραφία ${key}`, spot: { kind: 'overhead', x, y: 0.5, headingRad: 0, extent: 0.6, aspect: 1 },
  });
  const inside: CaptureSpotMarker = { key: 'g', label: 'Μέσα', spot: { x: 0.5, y: 0.5, headingRad: 0, fovRad: 1 } };

  it('όλα τα αποτυπώματα ζωγραφίζονται ΠΡΙΝ από κάθε τελεία, και το εσωτερικό τους δεν πιάνει τον δείκτη', () => {
    const { container } = render(
      <CaptureSpotLayer image={IMAGE} markers={[footprint('a', 0.4), footprint('b', 0.6), inside]} currentKey="b"
        onActivate={jest.fn()} ariaLabel="Κάτοψη" />,
    );
    const all = [...container.querySelectorAll('[data-footprint], [role="button"]')];
    const lastFootprint = all.map((el) => el.hasAttribute('data-footprint')).lastIndexOf(true);
    const firstDot = all.findIndex((el) => el.getAttribute('role') === 'button');
    expect(lastFootprint).toBeLessThan(firstDot);
    container.querySelectorAll('[data-footprint] rect:not([data-footprint-edge])').forEach((rect) => {
      expect(rect.getAttribute('class')).toContain('pointer-events-none');
    });
    container.querySelectorAll('[data-footprint-edge]').forEach((edge) => {
      expect(edge.getAttribute('pointer-events')).toBe('stroke');
    });
  });

  it('η θέση ΜΕΣΑ σε δύο αποτυπώματα παραμένει πατήσιμη', async () => {
    const onActivate = jest.fn();
    render(
      <CaptureSpotLayer image={IMAGE} markers={[footprint('a', 0.4), footprint('b', 0.6), inside]} currentKey={null}
        onActivate={onActivate} ariaLabel="Κάτοψη" />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Μέσα' }));
    expect(onActivate).toHaveBeenCalledWith('g');
  });
});

describe('Λ10 — 🏷️ οι αριθμοί δεν κάθονται ΠΟΤΕ ο ένας πάνω στον άλλο (ADR-897 §3.15, Giorgio 01/12)', () => {
  const metrics = captureSpotMetrics(IMAGE);
  // Το στιγμιότυπο: δύο «Από ψηλά» με σχεδόν ίδιο κέντρο — το 7 καθόταν ακριβώς πάνω στο 5.
  const twin = (key: string, number: number, dx: number): CaptureSpotMarker => ({
    key, label: `Φωτογραφία ${number}`,
    spot: { kind: 'overhead', x: 0.5 + dx, y: 0.5, headingRad: 0, extent: 0.3, aspect: 1 },
    badge: { number, name: `Φωτογραφία ${number}`, thumbnailUrl: null },
  });
  const renderPair = (markers: CaptureSpotMarker[], currentKey: string | null, onActivate = jest.fn()) => render(
    <TooltipProvider>
      <svg>
        <CaptureSpotMarkers image={IMAGE} markers={markers} currentKey={currentKey} onActivate={onActivate} metrics={metrics} />
      </svg>
    </TooltipProvider>,
  );
  const TWINS = [twin('5', 5, 0), twin('7', 7, 0.001)];
  const centres = (container: HTMLElement) => [...container.querySelectorAll('g[data-spot-badge] > circle')]
    .map((circle) => ({ x: Number(circle.getAttribute('cx')), y: Number(circle.getAttribute('cy')) }));

  it('🔴 δύο σήματα σε σύμπτωση: ξεχωριστά κέντρα, χωρίς επικάλυψη, και γραμμή οδηγός στο μετακινημένο', () => {
    const { container } = renderPair(TWINS, null);
    const [a, b] = centres(container);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(metrics.badge * 2);
    expect(container.querySelectorAll('[data-badge-leader]')).toHaveLength(1);
    expect(container.querySelectorAll('g[data-spot-badge][data-displaced]')).toHaveLength(1);
  });

  it('🔴 κάθε αριθμός έχει δικό του στόχο: πάτημα στο 5 επιλέγει το 5, πάτημα στο 7 το 7', async () => {
    const onActivate = jest.fn();
    const { container } = renderPair(TWINS, null, onActivate);
    for (const badge of container.querySelectorAll('g[data-spot-badge]')) {
      await userEvent.click(badge.querySelector(':scope > circle') as Element);
    }
    expect(onActivate.mock.calls.map(([key]) => key).sort()).toEqual(['5', '7']);
  });

  it('το τρέχον έχει προτεραιότητα: μένει στη θέση του, μετακινείται το άλλο', () => {
    const { container } = renderPair(TWINS, '7');
    expect(container.querySelector('g[data-spot-badge][data-displaced]')?.textContent).toBe('5');
  });

  it('απομακρυσμένα σημεία: κανένα σήμα δεν μετακινείται, καμία γραμμή οδηγός', () => {
    const { container } = renderPair([twin('5', 5, -0.3), twin('7', 7, 0.3)], null);
    expect(container.querySelector('[data-badge-leader]')).toBeNull();
  });
});
