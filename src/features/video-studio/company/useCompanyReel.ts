'use client';

/**
 * @fileoverview **Η κατάσταση του στούντιο «Reel εταιρείας»**: ταυτότητα χώρου + επαφή + επιλογές του χρήστη →
 *   κριτής ή χρονολόγιο της επιλεγμένης γλώσσας, με τις εικόνες φορτωμένες (ADR-956 Δ17 · Δ19 · Δ58).
 * @module features/video-studio/company/useCompanyReel
 * @related ./company-video-timeline (ο ΕΝΑΣ προσαρμογέας) · hooks/media/useTimelineAssets (η ΜΙΑ φόρτωση)
 *
 * 🔑 **Καμία νέα ανάγνωση**: η επαφή είναι ήδη φορτωμένη στην καρτέλα, η ταυτότητα στο context.
 * 🔑 **Οι εικόνες φορτώνονται ΜΙΑ φορά**: οι πηγές βγαίνουν από τη βασική κατασκευή (εξαρτάται μόνο από επαφή +
 *    ταυτότητα), όχι από την επιλογή τρόπου εμφάνισης ή σχήματος — η αλλαγή τρόπου, σχήματος ή γλώσσας ΔΕΝ
 *    ξαναφορτώνει εικόνες (ADR-957 §3.24).
 * 🔑 **Μέτρηση με την ίδια γραμματοσειρά που ζωγραφίζει ο αποδότης** (`createCanvasTextMeasure`, ADR-957 Δ20α).
 * 🎯 **Αυτόματα σημεία εστίασης** (ADR-957 §3.25 Β4): η **μόνη** νέα ανάγνωση — τα `FileRecord.imageFocalPoint` των
 *    φωτογραφιών της συλλογής (≤ 12, `useDetectedFocalPoints`). Φτάνουν **μετά** το πρώτο χρονολόγιο και το ξαναχτίζουν·
 *    οι **πηγές** των εικόνων βγαίνουν από τη βασική κατασκευή **χωρίς** αυτά, άρα η άφιξή τους **δεν** ξαναφορτώνει εικόνες.
 */

import { useMemo, useState } from 'react';

import { useDetectedFocalPoints } from '@/hooks/files/useDetectedFocalPoints';
import { useTimelineAssets, type UseTimelineAssets } from '@/hooks/media/useTimelineAssets';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { resolveHumanLanguage, type HumanLanguage } from '@/i18n/languages';
import { createCanvasTextMeasure, type TimelineAssetSources, type VideoTimeline } from '@/lib/media/video-composer';
import type { WorkspaceIdentityResponse } from '@/types/company-self-contact';
import type { Contact } from '@/types/contacts';
import { DEFAULT_REEL_ASPECT, type ReelAspect } from '../reel-kit/reel-aspect';
import { REEL_FONT_FAMILY } from '../reel-kit/reel-frame';
import {
  buildCompanyVideoTimelines,
  type CompanyPresentationMode,
  type CompanyVideoBuild,
} from './company-video-timeline';
import { companyGalleryPhotos } from './company-video-readiness';

const DEFAULT_MODE: CompanyPresentationMode = 'over-photos';
const NO_SOURCES: TimelineAssetSources = {};

/** Τα `fileId` της συλλογής — φωτογραφίες χωρίς εγγραφή αρχείου (παλιό `multiplePhotoURLs`) δεν έχουν αυτόματο σημείο. */
function galleryFileIds(contact: Contact): string[] {
  return companyGalleryPhotos(contact).flatMap((photo) => (photo.fileId === null ? [] : [photo.fileId]));
}

/**
 * Η γλώσσα του reel: η επιλογή του χρήστη αν υπάρχει παρουσίαση σε αυτή, αλλιώς η γλώσσα της οθόνης, αλλιώς η
 * πρώτη διαθέσιμη. Ποτέ γλώσσα χωρίς παρουσίαση (Δ19).
 */
export function pickReelLanguage(
  available: readonly HumanLanguage[],
  chosen: HumanLanguage | null,
  screen: HumanLanguage,
): HumanLanguage | null {
  if (chosen !== null && available.includes(chosen)) return chosen;
  if (available.includes(screen)) return screen;
  return available[0] ?? null;
}

export interface CompanyReelState {
  /** Ο κριτής (όχι `built`) ή η κατασκευή με την επιλεγμένη λειτουργία. */
  readonly build: CompanyVideoBuild;
  readonly language: HumanLanguage | null;
  readonly setLanguage: (language: HumanLanguage) => void;
  readonly mode: CompanyPresentationMode;
  readonly setMode: (mode: CompanyPresentationMode) => void;
  /** Το σχήμα του βίντεο (ADR-957 §3.24) — προεπιλογή κάθετο 9:16. */
  readonly aspect: ReelAspect;
  readonly setAspect: (aspect: ReelAspect) => void;
  /** Το χρονολόγιο της επιλεγμένης γλώσσας — `null` όσο η εταιρεία δεν είναι έτοιμη. */
  readonly timeline: VideoTimeline | null;
  readonly assets: UseTimelineAssets;
}

interface UseCompanyReelInput {
  readonly identity: WorkspaceIdentityResponse;
  readonly contact: Contact;
}

export function useCompanyReel({ identity, contact }: UseCompanyReelInput): CompanyReelState {
  const { i18n } = useTranslation();
  const [chosenLanguage, setLanguage] = useState<HumanLanguage | null>(null);
  const [mode, setMode] = useState<CompanyPresentationMode>(DEFAULT_MODE);
  const [aspect, setAspect] = useState<ReelAspect>(DEFAULT_REEL_ASPECT);
  const measure = useMemo(() => createCanvasTextMeasure(REEL_FONT_FAMILY), []);

  const fileIds = useMemo(() => galleryFileIds(contact), [contact]);
  const detectedFocalPoints = useDetectedFocalPoints(fileIds);

  const base = useMemo(() => buildCompanyVideoTimelines({ identity, contact, measure }), [identity, contact, measure]);
  const build = useMemo(
    () => (mode === DEFAULT_MODE && aspect === DEFAULT_REEL_ASPECT && detectedFocalPoints.size === 0
      ? base
      : buildCompanyVideoTimelines({ identity, contact, measure, presentationMode: mode, profile: aspect, detectedFocalPoints })),
    [base, mode, aspect, identity, contact, measure, detectedFocalPoints],
  );
  const assets = useTimelineAssets(base.kind === 'built' ? base.sources : NO_SOURCES);

  const available = build.kind === 'built' ? build.readiness.presentationLanguages : [];
  const language = pickReelLanguage(available, chosenLanguage, resolveHumanLanguage(i18n.language));
  const timeline = build.kind === 'built'
    ? build.versions.find((version) => version.language === language)?.timeline ?? null
    : null;

  return { build, language, setLanguage, mode, setMode, aspect, setAspect, timeline, assets };
}
