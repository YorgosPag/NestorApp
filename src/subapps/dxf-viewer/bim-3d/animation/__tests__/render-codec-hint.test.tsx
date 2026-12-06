/**
 * ADR-957 §3.9 Φ2 — η υπόδειξη codec ΠΡΙΝ από την απόδοση.
 *
 * Άγκυρες:
 *  1. η απόδοση και η υπόδειξη ρωτούν το ΙΔΙΟ probe (`renderCodecProbe(fps)`) — αλλιώς θα μπορούσαν να διαφωνήσουν·
 *  2. το hook ρωτά μία φορά ανά probe (ίδιο fps ⇒ καμία νέα ερώτηση, άλλο fps ⇒ νέα), αποτυχία ⇒ «δεν κρίθηκε»·
 *  3. η γραμμή: VP9 ⇒ σημείωση με την εξήγηση της στιγμής της · H.264 / άγνωστο ⇒ τίποτα.
 */

import React from 'react';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { detectEncodableVideoCodec, type EncodableVideoCodec } from '@/lib/media/video-encoding';

import { detectSupportedCodec } from '../MP4Exporter';
import { ANIMATION_RENDER_SIZE, renderCodecProbe } from '../render-codec-probe';
import { useAnimationRenderCodec } from '../useAnimationRenderCodec';
import { CodecCompatibilityNote, UpcomingRenderCodecNote } from '../CodecCompatibilityNote';

jest.mock('@/lib/media/video-encoding', () => ({
  ...jest.requireActual('@/lib/media/video-encoding'),
  detectEncodableVideoCodec: jest.fn(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// Το Radix Tooltip θέλει Provider· εδώ μετρά μόνο τι ζωγραφίζεται μέσα στη γραμμή.
jest.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => <span data-testid="tooltip">{children}</span>,
}));

const detect = jest.mocked(detectEncodableVideoCodec);

const LABEL = 'animation.queue.codecNotice.vp9Limited.label';
const RENDERED_DETAIL = 'animation.queue.codecNotice.vp9Limited.detail';
const UPCOMING_DETAIL = 'animation.queue.codecNotice.vp9Limited.upcomingDetail';

beforeEach(() => detect.mockReset());
afterEach(cleanup);

describe('ένα probe για απόδοση και υπόδειξη', () => {
  it('η απόδοση της ουράς ρωτά ακριβώς ό,τι η υπόδειξη για το ίδιο fps', async () => {
    detect.mockResolvedValue('avc');
    await detectSupportedCodec({ ...ANIMATION_RENDER_SIZE, fps: 24 });
    expect(detect).toHaveBeenCalledWith(renderCodecProbe(24));
    expect(renderCodecProbe(24)).toEqual({ width: 1920, height: 1080, frameRate: 24 });
  });
});

describe('useAnimationRenderCodec', () => {
  it('ρωτά με το probe της απόδοσης και μεταφράζει στο λεξιλόγιο 3D', async () => {
    detect.mockResolvedValue('vp9');
    const { result } = renderHook(() => useAnimationRenderCodec(30));
    await act(async () => undefined);
    expect(detect).toHaveBeenCalledWith(renderCodecProbe(30));
    expect(result.current).toBe('vp9');
  });

  it('ίδιο fps σε νέο render ⇒ καμία νέα ερώτηση · άλλο fps ⇒ νέα', async () => {
    detect.mockResolvedValue('avc' as EncodableVideoCodec);
    const { result, rerender } = renderHook(({ fps }: { fps: number }) => useAnimationRenderCodec(fps), {
      initialProps: { fps: 30 },
    });
    await act(async () => undefined);
    rerender({ fps: 30 });
    await act(async () => undefined);
    expect(detect).toHaveBeenCalledTimes(1);
    expect(result.current).toBe('h264');

    rerender({ fps: 60 });
    await act(async () => undefined);
    expect(detect).toHaveBeenCalledTimes(2);
    expect(detect).toHaveBeenLastCalledWith(renderCodecProbe(60));
  });

  it('αποτυχία ανίχνευσης ⇒ undefined («δεν κρίθηκε»), ποτέ ψευδής απάντηση', async () => {
    detect.mockRejectedValue(new Error('webcodecs-unavailable'));
    const { result } = renderHook(() => useAnimationRenderCodec(30));
    await act(async () => undefined);
    expect(result.current).toBeUndefined();
  });
});

describe('UpcomingRenderCodecNote', () => {
  it('VP9 ⇒ σημείωση με την εξήγηση «θα γραφτεί»', async () => {
    detect.mockResolvedValue('vp9');
    const { getByRole, getByTestId } = render(<UpcomingRenderCodecNote fps={30} />);
    await act(async () => undefined);
    expect(getByRole('note')).toHaveTextContent(LABEL);
    expect(getByTestId('tooltip')).toHaveTextContent(UPCOMING_DETAIL);
  });

  it('H.264 ⇒ τίποτα', async () => {
    detect.mockResolvedValue('avc');
    const { container } = render(<UpcomingRenderCodecNote fps={30} />);
    await act(async () => undefined);
    expect(container).toBeEmptyDOMElement();
  });

  it('πριν απαντήσει ο browser ⇒ τίποτα', () => {
    detect.mockReturnValue(new Promise<EncodableVideoCodec>(() => undefined));
    const { container } = render(<UpcomingRenderCodecNote fps={30} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('CodecCompatibilityNote — η γραμμή της ουράς', () => {
  it('VP9 ολοκληρωμένης δουλειάς ⇒ εξήγηση «αποθηκεύτηκε»', () => {
    const { getByTestId } = render(<CodecCompatibilityNote codec="vp9" moment="rendered" />);
    expect(getByTestId('tooltip')).toHaveTextContent(RENDERED_DETAIL);
  });

  it('άγνωστος codec (παλιά δουλειά) ⇒ τίποτα', () => {
    const { container } = render(<CodecCompatibilityNote codec={null} moment="rendered" />);
    expect(container).toBeEmptyDOMElement();
  });
});
