/**
 * @jest-environment jsdom
 *
 * ADR-957 §3.20 — παλινδρόμηση του ΞΕΝΙΣΤΗ: ό,τι το `VideoEditorWorkspace` συνδέει ανάμεσα στα κομμάτια του.
 * Γράφτηκε ΠΡΙΝ από τη διάσπαση της `VideoEditorWorkspace()` (48 > 40 γραμμές) και πρέπει να μένει πράσινο και μετά:
 * η διάσπαση αλλάζει τη δομή του κώδικα, όχι τη συμπεριφορά του.
 *
 *  Η1 — περιοχές και ρόλοι: `<main>` με stage · transport · lanes, με αυτή τη σειρά, και `<aside>` inspector.
 *  Η2 — «Εξαγωγή» από τη γραμμή κορυφής ⇒ καρτέλα εξαγωγής + ο inspector γίνεται ορατός (`reveal`).
 *  Η3 — Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y ⇒ το ΕΝΑ ιστορικό του επεξεργαστή (`undo` / `redo`).
 *  Η4 — εστίαση στη σκηνή (F) ⇒ ούτε γραμμή κορυφής ούτε inspector· ξανά F ⇒ επιστρέφουν.
 *  Η5 — οι λωρίδες είναι ΕΞΩ από την περιοχή πληκτρολογίου του player: τα J/K/L τους δεν φτάνουν στη μηχανή.
 *  Η6 — ήχος που ακόμη μιξάρεται ⇒ η εξαγωγή μπλοκάρεται με λόγο· έτοιμος ⇒ χωρίς λόγο.
 *  Η7 — το draft μιας χειρονομίας στρώματος φτάνει ΜΟΝΟ στη μηχανή του player (painted)· το overlay (hit test ·
 *       κουμπώματα) κρατά το displayTimeline (ADR-957 §3.30).
 *
 * Τα mocks μπαίνουν στα ΟΡΙΑ των modules (hooks μέσων · μηχανή player · παιδιά UI). Ό,τι συνδέει ο ίδιος ο ξενιστής
 * (`useVideoEditorShortcuts` + `video-editor-shortcuts`) μένει αληθινό.
 */

import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { galleryReel, PHOTO_A } from '@/lib/media/video-composer/__tests__/recipe-fixtures';
import { layerEditKey, type TimelineAssets, type VideoTimeline } from '@/lib/media/video-composer';

import type { VideoEditorInspectorProps } from '../VideoEditorInspector';
import type { VideoEditorSplitProps } from '../VideoEditorSplit';
import type { VideoEditorTopBarProps } from '../VideoEditorTopBar';
import { VideoEditorWorkspace } from '../VideoEditorWorkspace';

// ── Όρια: i18n ────────────────────────────────────────────────────────────────────────────────────────────────────────

jest.mock('@/i18n/hooks/useTranslation', () => {
  const stable = jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation();
  return { useTranslation: () => stable };
});

// ── Όρια: hooks μέσων (canvas · Web Audio · WebCodecs — τίποτα από αυτά στο jsdom) ───────────────────────────────────

let mockMixStatus: 'loading' | 'ready' = 'ready';

jest.mock('@/hooks/media/useCaptionTrack', () => ({
  useCaptionTrack: (timeline: unknown) => ({ displayTimeline: timeline }),
}));
jest.mock('@/hooks/media/useEncodableVideoCodec', () => ({ useEncodableVideoCodec: () => null }));
jest.mock('@/hooks/media/useMixPlayback', () => ({ useMixPlayback: () => undefined }));
jest.mock('@/hooks/media/useSafeZones', () => ({
  useSafeZones: () => ({ enabled: false, platform: null, platforms: [] }),
}));
jest.mock('@/hooks/media/useTextContrastProbe', () => ({ useTextContrastProbe: () => null }));
jest.mock('@/hooks/media/useVideoPreflight', () => ({ useVideoPreflight: () => ({ issues: [] }) }));
jest.mock('@/hooks/media/usePosterFrame', () => ({ usePosterFrame: () => ({ pickedFrame: null }) }));
jest.mock('@/hooks/media/useTimelineAudioMix', () => ({
  audioReportOf: () => null,
  useTimelineAudioMix: () =>
    mockMixStatus === 'ready' ? { status: 'ready', mix: { buffer: null }, audioAssets: undefined, decoded: undefined } : { status: 'loading' },
}));
jest.mock('@/hooks/media/useTimelineExport', () => ({ useTimelineExport: () => ({ exporting: false }) }));
jest.mock('@/hooks/media/useTimelineFonts', () => ({ useTimelineFonts: () => ({ report: null, version: 0 }) }));
// The auto height of an edited text layer measures on a canvas (Η7) — jsdom has none: a fixed width per character.
jest.mock('@/lib/media/video-composer/canvas-text-measure', () => ({
  createCanvasTextMeasure: () => (text: string, fontPx: number) => text.length * fontPx * 0.5,
}));

// ── Όρια: η μηχανή του player και η επιφάνεια ζωγραφικής ───────────────────────────────────────────────────────────

const mockEngineKeyDown = jest.fn();
/** What the host hands the player engine (the PAINTED timeline) and the frame overlay — Η7. */
const mockEngineTimeline = jest.fn();
const mockOverlayTimeline = jest.fn();

jest.mock('../../use-timeline-player-engine', () => ({
  useTimelinePlayerEngine: (input: { readonly timeline: unknown }) => {
    mockEngineTimeline(input.timeline);
    return {
      canvasRef: { current: null },
      timing: { fps: 30 },
      playback: { frame: 0, rate: null, seekFrame: () => undefined, pause: () => undefined },
      resolution: null,
      onKeyDown: (event: unknown) => mockEngineKeyDown(event),
    };
  },
}));
jest.mock('../../PlayerStage', () => ({
  PlayerStage: ({ overlay }: { readonly overlay: React.ReactNode }) => <figure data-testid="stage-canvas">{overlay}</figure>,
}));
jest.mock('../../PlayerTransport', () => ({ PlayerTransport: () => <button type="button">transport</button> }));
jest.mock('../../frame-edit/LayerEditOverlay', () => ({
  LayerEditOverlay: ({ timeline: shown }: { readonly timeline: unknown }) => {
    mockOverlayTimeline(shown);
    return null;
  },
}));
jest.mock('../../SafeZoneOverlay', () => ({ SafeZoneOverlay: () => null }));
jest.mock('../../lanes/TimelineLanes', () => ({
  TimelineLanes: ({ children }: { readonly children: React.ReactNode }) => <div data-testid="lanes">{children}</div>,
}));
jest.mock('../../transitions/SceneLane', () => ({ SceneLane: () => <button type="button">scene-lane</button> }));
jest.mock('../../audio/AudioLane', () => ({ AudioLane: () => <button type="button">audio-lane</button> }));

// ── Όρια: η κατάσταση επεξεργασίας (έχει δικά της tests) ──────────────────────────────────────────────────────────────

const mockHistory = { undo: jest.fn(), redo: jest.fn() };
/** The layer-edit draft of a gesture in progress (Η7); `null` = no gesture. */
let mockDraft: { readonly key: string; readonly patch: { readonly rotation: number } } | null = null;

jest.mock('../use-editor-history', () => ({ useEditorHistory: () => mockHistory }));
jest.mock('../use-audio-edits', () => {
  const { EMPTY_TIMELINE_AUDIO } = jest.requireActual<typeof import('@/lib/media/video-composer')>('@/lib/media/video-composer');
  return {
    useAudioEdits: () => ({
      audio: EMPTY_TIMELINE_AUDIO, settled: EMPTY_TIMELINE_AUDIO, selectedClipId: null, ctx: { durationSec: 10 },
      onSelectClip: () => undefined, onEdit: () => undefined, onPreview: () => undefined, onCommit: () => undefined,
    }),
  };
});
jest.mock('../use-editor-recipe', () => {
  const { EMPTY_TIMELINE_AUDIO, EMPTY_LAYER_EDITS } =
    jest.requireActual<typeof import('@/lib/media/video-composer')>('@/lib/media/video-composer');
  const { galleryReel: reel, PHOTO_A: photo } =
    jest.requireActual<typeof import('@/lib/media/video-composer/__tests__/recipe-fixtures')>('@/lib/media/video-composer/__tests__/recipe-fixtures');
  const picture = reel([photo]).source;
  return {
    useEditorRecipe: () => undefined,
    useRecipeEdits: () => ({
      seed: { audio: EMPTY_TIMELINE_AUDIO, posterFrame: null },
      layerEdits: { state: { typingKey: null, doc: EMPTY_LAYER_EDITS }, draft: mockDraft },
      transitions: { timeline: picture, setTransition: () => undefined, applyToAll: () => undefined },
      stale: { stale: [], discard: () => undefined },
      handle: {},
    }),
  };
});

// ── Όρια: τα παιδιά UI (έχουν δικά τους tests) — εδώ μετρά ΤΙ τους δίνει ο ξενιστής ───────────────────────────────────

const mockReveal = jest.fn();
const mockToggle = jest.fn();

jest.mock('../VideoEditorSplit', () => ({
  useInspectorHost: () => ({ toggle: mockToggle, reveal: mockReveal }),
  VideoEditorSplit: ({ hideInspector, stage, inspector }: VideoEditorSplitProps) => (
    <>
      {stage}
      {hideInspector ? null : inspector}
    </>
  ),
}));
jest.mock('../VideoEditorTopBar', () => ({
  VideoEditorTopBar: ({ onExportRequested, exportBlockedReason }: VideoEditorTopBarProps) => (
    <header>
      <button type="button" onClick={onExportRequested}>export</button>
      {exportBlockedReason === undefined ? null : <p data-testid="blocked">{exportBlockedReason}</p>}
    </header>
  ),
}));
jest.mock('../VideoEditorInspector', () => ({
  VideoEditorInspector: ({ value }: VideoEditorInspectorProps) => <output data-testid="inspector-tab">{value}</output>,
}));
jest.mock('../useVideoEditorTabs', () => {
  const { useState: useTabState } = jest.requireActual<typeof import('react')>('react');
  return {
    EXPORT_TAB_ID: 'export',
    useVideoEditorTabs: () => {
      const [value, setValue] = useTabState('safe-zones');
      return { tabs: [], value, setValue };
    },
  };
});

// ── Ο ξενιστής ────────────────────────────────────────────────────────────────────────────────────────────────────────

const timeline = galleryReel([PHOTO_A]).source;
const assets: TimelineAssets = new Map();

function Host(): React.ReactElement {
  const [exit] = useState({ kind: 'close' as const, onClose: () => undefined });
  return (
    <VideoEditorWorkspace timeline={timeline} assets={assets} fileName="reel.mp4" coverFileName="reel.webp"
      title="Reel" exit={exit} />
  );
}

function workspaceRoot(): HTMLElement {
  const root = document.querySelector<HTMLElement>('[data-video-editor]');
  if (!root) throw new Error('no workspace root');
  return root;
}

function region(name: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-editor-region="${name}"]`);
  if (!found) throw new Error(`no region ${name}`);
  return found;
}

beforeEach(() => {
  mockMixStatus = 'ready';
  mockDraft = null;
  jest.clearAllMocks();
});

describe('VideoEditorWorkspace — ο ξενιστής', () => {
  it('Η1 — <main> με stage · transport · lanes με αυτή τη σειρά, και <aside> inspector', () => {
    render(<Host />);
    const main = screen.getByRole('main');
    const order = Array.from(main.querySelectorAll('[data-editor-region]')).map((el) => el.getAttribute('data-editor-region'));
    expect(order).toEqual(['stage', 'transport', 'lanes']);
    const inspector = region('inspector');
    expect(inspector.tagName).toBe('ASIDE');
    expect(inspector.getAttribute('aria-label')).toBe('media.editor.inspector.label');
    expect(main.contains(inspector)).toBe(false);
    expect(region('stage').contains(screen.getByTestId('stage-canvas'))).toBe(true);
  });

  it('Η2 — «Εξαγωγή» ⇒ καρτέλα εξαγωγής + ορατός inspector', () => {
    render(<Host />);
    expect(screen.getByTestId('inspector-tab').textContent).toBe('safe-zones');
    fireEvent.click(screen.getByRole('button', { name: 'export' }));
    expect(screen.getByTestId('inspector-tab').textContent).toBe('export');
    expect(mockReveal).toHaveBeenCalledTimes(1);
  });

  it('Η3 — Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y ⇒ το ΕΝΑ ιστορικό', () => {
    render(<Host />);
    fireEvent.keyDown(workspaceRoot(), { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(mockHistory.undo).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(workspaceRoot(), { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(workspaceRoot(), { key: 'y', code: 'KeyY', ctrlKey: true });
    expect(mockHistory.redo).toHaveBeenCalledTimes(2);
    expect(mockHistory.undo).toHaveBeenCalledTimes(1);
  });

  it('Η4 — F ⇒ χωρίς γραμμή κορυφής και inspector· ξανά F ⇒ επιστρέφουν', () => {
    render(<Host />);
    fireEvent.keyDown(workspaceRoot(), { key: 'f', code: 'KeyF' });
    expect(screen.queryByRole('button', { name: 'export' })).toBeNull();
    expect(document.querySelector('[data-editor-region="inspector"]')).toBeNull();
    fireEvent.keyDown(workspaceRoot(), { key: 'f', code: 'KeyF' });
    expect(screen.getByRole('button', { name: 'export' })).not.toBeNull();
    expect(region('inspector')).not.toBeNull();
  });

  it('Η5 — οι λωρίδες είναι ΕΞΩ από την περιοχή πληκτρολογίου του player', () => {
    render(<Host />);
    const keyboardRegion = region('stage').closest('section');
    if (!keyboardRegion) throw new Error('no player keyboard region');
    expect(keyboardRegion.contains(region('lanes'))).toBe(false);
    fireEvent.keyDown(screen.getByRole('button', { name: 'scene-lane' }), { key: 'k', code: 'KeyK' });
    expect(mockEngineKeyDown).not.toHaveBeenCalled();
    fireEvent.keyDown(keyboardRegion, { key: 'k', code: 'KeyK' });
    expect(mockEngineKeyDown).toHaveBeenCalledTimes(1);
  });

  it('Η6 — ήχος που μιξάρεται ⇒ εξαγωγή μπλοκαρισμένη με λόγο· έτοιμος ⇒ χωρίς λόγο', () => {
    mockMixStatus = 'loading';
    const { unmount } = render(<Host />);
    expect(screen.getByTestId('blocked').textContent).toBe('media.editor.audioPreparing');
    unmount();
    mockMixStatus = 'ready';
    render(<Host />);
    expect(screen.queryByTestId('blocked')).toBeNull();
  });

  it('Η7 — το draft φτάνει ΜΟΝΟ στη μηχανή (painted)· το overlay κρατά το displayTimeline', () => {
    const picture = galleryReel([PHOTO_A]).source;
    const scene = picture.chapters.flatMap((chapter) => chapter.scenes).find((candidate) => candidate.layers.length > 0);
    if (!scene) throw new Error('fixture without a layer');
    const layer = scene.layers[0];
    const key = layerEditKey(scene.id, layer.id);
    const turnOf = (shown: VideoTimeline) =>
      shown.chapters
        .flatMap((chapter) => chapter.scenes)
        .find((candidate) => candidate.id === scene.id)
        ?.layers.find((candidate) => candidate.id === layer.id)?.rotation;

    render(<Host />);
    const settled = mockEngineTimeline.mock.calls.at(-1)?.[0] as VideoTimeline;
    expect(turnOf(settled)).toBeUndefined();

    mockDraft = { key, patch: { rotation: 30 } };
    render(<Host />);
    const painted = mockEngineTimeline.mock.calls.at(-1)?.[0] as VideoTimeline;
    const overlay = mockOverlayTimeline.mock.calls.at(-1)?.[0] as VideoTimeline;
    expect(turnOf(painted)).toBe(30);
    expect(overlay).not.toBe(painted);
    expect(turnOf(overlay)).toBeUndefined();
  });
});
