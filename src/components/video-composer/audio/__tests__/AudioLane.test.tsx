/**
 * @jest-environment jsdom
 *
 * ADR-957 §3.19 (Σ3 βήμα 3) — η λωρίδα μουσικής πάνω στο κέλυφος `TimelineLane`: κουτιά από `musicLaneSpans`, κάθε
 * αλλαγή κουτιού ⇒ `place-music` με το ΙΔΙΟ `TimelineSpanEdit`, επιλογή = του host (ίδια με το πάνελ), λαβές fade στη
 * θέση του fade που ΑΚΟΥΓΕΤΑΙ (`effectiveFadesSec`) ⇒ `music-fades` μέσα στα όρια, σκίαση φωνής μόνο όταν υπάρχει ducking.
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { installPointerEvents } from '@/test-utils/pointer-event';
import type { AudioPlacementInput, TimelineAudio } from '@/lib/media/video-composer';

import { AudioLane } from '../AudioLane';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () =>
    jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation(),
}));

// Βίντεο 10 s · κάθε κομμάτι-πηγή 20 s ⇒ τα clips κάθονται όπου λένε οι χρόνοι τους.
const CTX: AudioPlacementInput = { durationSec: 10, sourceDurationSec: () => 20 };

const AUDIO: TimelineAudio = {
  musicClips: [
    // Σκόπιμα ΟΧΙ σε σειρά χρόνου: η λωρίδα τα ταξινομεί.
    { id: 'music-2', assetId: 'track-b', startSec: 5, durationSec: 4, fadeInSec: 1, fadeOutSec: 9 },
    { id: 'music-1', assetId: 'track-a', startSec: 0, durationSec: 4 },
  ],
};

const WITH_VOICE: TimelineAudio = { ...AUDIO, voice: [{ id: 'v1', assetId: 'voice', startSec: 6, durationSec: 2 }] };

function renderLane(props: Partial<React.ComponentProps<typeof AudioLane>> = {}) {
  const onEdit = jest.fn();
  const onPreview = jest.fn();
  const onCommit = jest.fn();
  const onSelectClip = jest.fn();
  const view = render(
    <AudioLane audio={AUDIO} ctx={CTX} fps={30} decoded={undefined} selectedClipId={null}
      onSelectClip={onSelectClip} onEdit={onEdit} onPreview={onPreview} onCommit={onCommit} {...props} />,
  );
  return { ...view, onEdit, onPreview, onCommit, onSelectClip };
}

function box(index: number): HTMLButtonElement {
  return screen.getAllByRole('button')[index] as HTMLButtonElement;
}

function fadeHandle(boxIndex: number, edge: 'in' | 'out'): HTMLElement {
  return box(boxIndex).querySelector(`[data-fade-edge="${edge}"]`) as HTMLElement;
}

function fadeRamp(boxIndex: number, edge: 'in' | 'out'): HTMLElement {
  return box(boxIndex).querySelector(`[data-fade-ramp="${edge}"]`) as HTMLElement;
}

const percent = (value: string): number => Number.parseFloat(value);

const captured = new Set<number>();

beforeAll(() => {
  installPointerEvents();
  // jsdom: καμία διάταξη. Κάθε στοιχείο 1000 px ⇒ λωρίδα 100 px/s· κουτί 4 s ⇒ 250 px/s για τη λαβή fade.
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0, top: 0, width: 1000, height: 56, right: 1000, bottom: 56, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id),
  });
});

describe('AudioLane', () => {
  it('Η1 — ψηλή λωρίδα «Μουσική», ένα κουτί ανά clip σε σειρά χρόνου, στη θέση του', () => {
    const { container } = renderLane();
    expect(screen.getByRole('group').textContent).toContain('media.audio.music');
    expect(container.querySelector('.h-14')).not.toBeNull();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]?.style.left).toBe('0%');
    expect(items[1]?.style.left).toBe('50%');
    expect(items[1]?.style.width).toBe('40%');
  });

  it('Η2 — αλλαγή κουτιού ⇒ ΕΝΑ `place-music` με το ουδέτερο TimelineSpanEdit ως έχει, και ένα πάτημα = ΜΙΑ χειρονομία', () => {
    const { onEdit, onPreview, onCommit } = renderLane();
    fireEvent.keyDown(box(1), { key: 'ArrowLeft', shiftKey: true });
    expect(onPreview).toHaveBeenCalledTimes(1);
    expect(onPreview).toHaveBeenCalledWith({ kind: 'place-music', id: 'music-2', edit: { startSec: 4, endSec: 8, edge: 'move' } });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('Η2β — σύρσιμο κουτιού = ΜΙΑ χειρονομία: προεπισκόπηση σε κάθε κίνηση, ΕΝΑ onCommit στην απελευθέρωση (§3.27)', () => {
    const { onEdit, onPreview, onCommit } = renderLane();
    fireEvent.pointerDown(box(0), { pointerId: 4, button: 0, clientX: 100 });
    fireEvent.pointerMove(box(0), { pointerId: 4, clientX: 200 }); // +1 s
    fireEvent.pointerMove(box(0), { pointerId: 4, clientX: 250 }); // +1,5 s
    expect(onPreview).toHaveBeenCalledTimes(2);
    expect(onCommit).not.toHaveBeenCalled(); // κατά το σύρσιμο: καμία εγγραφή ιστορίας
    fireEvent.pointerUp(box(0), { pointerId: 4 });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('Η2γ — πάτημα κουτιού χωρίς μετακίνηση: καμία χειρονομία, κανένα onCommit', () => {
    const { onPreview, onCommit } = renderLane();
    fireEvent.pointerDown(box(0), { pointerId: 5, button: 0, clientX: 100 });
    fireEvent.pointerUp(box(0), { pointerId: 5 });
    expect(onPreview).not.toHaveBeenCalled();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('Η3 — η επιλογή είναι του host: κλικ ⇒ onSelectClip(id) · selectedClipId ⇒ πατημένο κουτί', () => {
    const { onSelectClip } = renderLane({ selectedClipId: 'music-2' });
    expect(box(1).getAttribute('aria-pressed')).toBe('true');
    expect(box(0).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(box(0));
    expect(onSelectClip).toHaveBeenCalledWith('music-1');
  });

  it('Η4 — λαβές στη θέση του fade που ΑΚΟΥΓΕΤΑΙ: το fade-out 9 s κόβεται στο μισό του clip', () => {
    renderLane();
    expect(percent(fadeRamp(1, 'in').style.width)).toBeCloseTo(25);
    expect(percent(fadeRamp(1, 'out').style.left)).toBeCloseTo(50);
    expect(percent(fadeRamp(1, 'out').style.width)).toBeCloseTo(50);
  });

  it('Η5 — σύρσιμο λαβής ⇒ ΕΝΑ `music-fades` στην απελευθέρωση, όχι πάνω από το μισό, ΚΑΝΕΝΑ place-music', () => {
    const { onEdit } = renderLane();
    const handle = fadeHandle(1, 'in');
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 100 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 225 }); // +125 px × 4 ms/px = +0,5 s
    expect(onEdit).not.toHaveBeenCalled(); // κατά το σύρσιμο μόνο προεπισκόπηση
    expect(percent(fadeRamp(1, 'in').style.width)).toBeCloseTo(37.5);
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 2000 }); // πολύ πέρα ⇒ ταβάνι = μισό clip (2 s)
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith({ kind: 'music-fades', id: 'music-2', fadeInSec: 2 });
    expect(captured.size).toBe(0);
  });

  it('Η6 — η λαβή fade-out σέρνεται προς τα αριστερά για να μεγαλώσει· Esc-ακύρωση δεν γράφει τίποτα', () => {
    const { onEdit } = renderLane();
    const handle = fadeHandle(0, 'out');
    fireEvent.pointerDown(handle, { pointerId: 2, button: 0, clientX: 500 });
    fireEvent.pointerMove(handle, { pointerId: 2, clientX: 400 });
    fireEvent.pointerCancel(handle, { pointerId: 2 });
    expect(onEdit).not.toHaveBeenCalled();
    fireEvent.pointerDown(handle, { pointerId: 3, button: 0, clientX: 500 });
    fireEvent.pointerMove(handle, { pointerId: 3, clientX: 1500 }); // προς τα δεξιά ⇒ μικραίνει ως το 0
    fireEvent.pointerUp(handle, { pointerId: 3 });
    expect(onEdit).toHaveBeenCalledWith({ kind: 'music-fades', id: 'music-1', fadeOutSec: 0 });
  });

  it('Η7 — χωρίς αποκωδικοποιημένο κομμάτι: μόνο η γραμμή στάθμης, καμία κυματομορφή', () => {
    const { container } = renderLane();
    expect(container.querySelectorAll('polyline')).toHaveLength(2);
    expect(container.querySelector('path')).toBeNull();
  });

  // jsdom δεν έχει διάταξη (κανένα elementFromPoint): εδώ κλειδώνεται η ΔΟΜΗ που το εξασφαλίζει· το elementFromPoint
  // στις άκρες επαληθεύτηκε στον browser (dev:emulator) — βλ. handoff Σ3 βήμα 3.
  it('Η9 — οι άκρες μένουν λαβές ΚΟΠΗΣ: η ράμπα fade δεν πιάνει τον δείκτη, σέρνεται μόνο ένα τετράγωνο στο πάνω μέρος', () => {
    renderLane({ onEdit: jest.fn() });
    for (const edge of ['in', 'out'] as const) {
      const ramp = fadeRamp(1, edge);
      expect(ramp.className).toContain('pointer-events-none');
      expect(ramp.querySelector('[data-lane-edge]')).toBeNull();
      const grip = fadeHandle(1, edge);
      expect(grip.className).toContain('pointer-events-auto');
      expect(grip.className).toContain('top-0');
      expect(grip.className).toContain('size-2.5');
      expect(grip.className).not.toContain('inset-y-0');
    }
    expect(box(1).querySelectorAll('[data-lane-edge]')).toHaveLength(2);
  });

  it('Η8 — σκίαση φωνής μόνο όπου υπάρχει φωνή ΚΑΙ ducking· `off` ⇒ καμία', () => {
    const { container, rerender } = renderLane({ audio: WITH_VOICE });
    expect(box(1).querySelectorAll('.opacity-20')).toHaveLength(1);
    expect(box(0).querySelectorAll('.opacity-20')).toHaveLength(0); // το clip 0–4 s δεν συναντά τη φωνή 6–8 s
    rerender(
      <AudioLane audio={{ ...WITH_VOICE, ducking: 'off' }} ctx={CTX} fps={30} decoded={undefined} selectedClipId={null}
        onSelectClip={jest.fn()} onEdit={jest.fn()} onPreview={jest.fn()} onCommit={jest.fn()} />,
    );
    expect(container.querySelectorAll('.opacity-20')).toHaveLength(0);
  });
});
