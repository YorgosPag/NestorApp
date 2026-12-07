/**
 * Τ5 — το πρότυπο στο στούντιο «Reel εταιρείας» (`useCompanyReel` · `useReelTemplateFonts`, Φ1-Β).
 *
 * 🔑 Αλλαγή προτύπου ⇒ **καμία** νέα φόρτωση εικόνων (ίδιες `sources`, Μ6) · νέο χρονολόγιο.
 * 🔑 **Πρώτα οι γραμματοσειρές, μετά η μέτρηση**: όσο το `loadVideoFont` δεν έχει απαντήσει, το χρονολόγιο είναι του
 *    προηγούμενου (μετρήσιμου) προτύπου· μετά, του νέου — με τους χαρακτήρες της εταιρείας στο αίτημα.
 *
 * Η μηχανή αυτούσια· μόνο η φόρτωση (εικόνες · γραμματοσειρές) και η μέτρηση (canvas) αντικαθίστανται.
 */

import { act, renderHook } from '@testing-library/react';

import type {
  TimelineAssetSources,
  TimelineFontReport,
  TimelineTextLayer,
  VideoTimeline,
} from '@/lib/media/video-composer';
import type { VideoFontId } from '@/config/video-fonts';
import type { CompanyBrandLogo } from '@/types/company-brand';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';

import { COMPANY_VIDEO_MIN_PHOTOS } from '../company-video-readiness';
import { useCompanyReel } from '../useCompanyReel';

jest.mock('@/i18n/hooks/useTranslation', () => {
  const stable = jest.requireActual<typeof import('@/test-utils/i18n-mock')>('@/test-utils/i18n-mock').keyEchoTranslation();
  return { useTranslation: () => stable };
});

const NO_POINTS = new Map();
jest.mock('@/hooks/files/useDetectedFocalPoints', () => ({ useDetectedFocalPoints: () => NO_POINTS }));

interface FontCall {
  readonly fontId: VideoFontId;
  readonly weights: readonly number[];
  readonly text: string;
  readonly resolve: () => void;
}

const assetLoads: TimelineAssetSources[] = [];
const fontCalls: FontCall[] = [];

jest.mock('@/lib/media/video-composer', () => {
  const actual = jest.requireActual<typeof import('@/lib/media/video-composer')>('@/lib/media/video-composer');
  return {
    ...actual,
    createCanvasTextMeasure: () => (text: string, fontPx: number) => text.length * fontPx * 0.55,
    loadTimelineAssets: (sources: TimelineAssetSources) => {
      assetLoads.push(sources);
      return new Promise(() => undefined);
    },
    releaseTimelineAssets: () => undefined,
    loadVideoFont: (fontId: VideoFontId, weights: readonly number[], text: string) =>
      new Promise<TimelineFontReport>((resolve) => {
        fontCalls.push({ fontId, weights, text, resolve: () => resolve({ unavailable: [] }) });
      }),
  };
});

const LOGO = { fileId: 'file_logo', sizeBytes: 1, updatedAt: '2026-12-03T00:00:00.000Z' } as unknown as CompanyBrandLogo;
const IDENTITY: WorkspaceIdentityResponse = {
  companyId: 'comp_1', displayName: 'ΑΛΦΑ',
  selfContact: { contactId: 'cont_self', linkedAt: '2026-12-01T00:00:00.000Z', linkedBy: 'usr_1' },
  brandLogo: LOGO, canEdit: true,
};
const CONTACT = {
  id: 'cont_self', type: 'company', status: 'active', companyName: 'ΩΜΕΓΑ',
  companyPresentation: { el: 'Χτίζουμε κατοικίες από το 1990.' },
  companyPhotos: Array.from({ length: COMPANY_VIDEO_MIN_PHOTOS + 1 }, (_, i) => ({
    url: `https://cdn.example/company_${i}.jpg`, fileId: `file_${i}`, subject: null, caption: {},
  })),
} as unknown as Contact;

const nameFontOf = (timeline: VideoTimeline | null): TimelineTextLayer['fontId'] | 'missing' => {
  const name = timeline?.chapters[0].scenes[0].layers.find((layer) => layer.id === 'name');
  return name?.kind === 'text' ? name.fontId : 'missing';
};

beforeEach(() => {
  assetLoads.length = 0;
  fontCalls.length = 0;
});

describe('Τ5 — πρότυπο στο useCompanyReel', () => {
  it('προεπιλογή classic: καμία φόρτωση γραμματοσειράς, όνομα χωρίς fontId', () => {
    const { result } = renderHook(() => useCompanyReel({ identity: IDENTITY, contact: CONTACT }));
    expect(result.current.template).toBe('classic');
    expect(result.current.templateLoading).toBe(false);
    expect(nameFontOf(result.current.timeline)).toBeUndefined();
    expect(fontCalls).toEqual([]);
  });

  it('minimal: πρώτα οι γραμματοσειρές (με τους χαρακτήρες της εταιρείας), ΜΕΤΑ το χρονολόγιο · ίδιες πηγές εικόνων', async () => {
    const { result } = renderHook(() => useCompanyReel({ identity: IDENTITY, contact: CONTACT }));
    const sourcesBefore = result.current.build.kind === 'built' ? result.current.build.sources : null;
    const loadsBefore = assetLoads.length;

    act(() => result.current.setTemplate('minimal'));
    expect(result.current.template).toBe('minimal');
    expect(result.current.templateLoading).toBe(true);
    expect(nameFontOf(result.current.timeline)).toBeUndefined();
    expect(fontCalls.map(({ fontId, weights }) => [fontId, [...weights].sort()]).sort()).toEqual([
      ['noto-serif', [600]], ['roboto', [400, 500]],
    ]);
    for (const call of fontCalls) expect(call.text).toContain('ΩΜΕΓΑ');

    await act(async () => { fontCalls.forEach((call) => call.resolve()); });
    expect(result.current.templateLoading).toBe(false);
    expect(nameFontOf(result.current.timeline)).toBe('noto-serif');

    expect(assetLoads.length).toBe(loadsBefore);
    if (result.current.build.kind !== 'built') throw new Error('αναμενόταν built');
    expect(result.current.build.sources).toEqual(sourcesBefore);
  });

  it('επιστροφή σε classic: αμέσως (καμία αναμονή), χωρίς fontId', async () => {
    const { result } = renderHook(() => useCompanyReel({ identity: IDENTITY, contact: CONTACT }));
    act(() => result.current.setTemplate('modern'));
    await act(async () => { fontCalls.forEach((call) => call.resolve()); });
    expect(nameFontOf(result.current.timeline)).toBe('roboto');

    act(() => result.current.setTemplate('classic'));
    expect(result.current.templateLoading).toBe(false);
    expect(nameFontOf(result.current.timeline)).toBeUndefined();
  });
});
