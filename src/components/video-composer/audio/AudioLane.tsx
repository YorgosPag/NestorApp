'use client';

/**
 * @fileoverview **Η λωρίδα μουσικής** του επεξεργαστή (ADR-957 §3.19, Σ3 βήμα 3) — λεπτός προσαρμογέας πάνω στο κέλυφος
 * `TimelineLane` (§3.21): κουτιά = clips μουσικής, φόντο = κυματομορφή + λαβές fade.
 * @module components/video-composer/audio/AudioLane
 *
 * 🔑 Καμία δική της γεωμετρία ή αριθμητική: πού κάθεται κάθε clip = `musicLaneSpans` · τι ακούγεται = `planAudioMix`
 *   (περίβλημα clip × δίαυλος ducking) · ποια fades ακούγονται = `effectiveFadesSec` — οι ΙΔΙΕΣ απαντήσεις με τον μίκτη,
 *   με το ΙΔΙΟ `ctx` που δίνει ο host στον reducer (`applyAudioEdit`).
 * 🔑 Κάθε αλλαγή = ΕΝΑ `TimelineAudioEdit` (`onEdit`): σύρσιμο/πληκτρολόγιο κουτιού ⇒ `place-music` με το ουδέτερο
 *   `TimelineSpanEdit` ως έχει · λαβή fade ⇒ `music-fades`. Τα όρια τα αποφασίζει ο reducer, όχι η λωρίδα.
 * 🔑 Επιλογή = η ΙΔΙΑ με το πάνελ ήχου (`selectedClipId` / `onSelectClip` του host) · ετικέτα κουτιού = η ΙΔΙΑ με τη
 *   λίστα clips του πάνελ (`media.audio.clipOf`).
 * 🔑 Δείγματα: `decoded` της ΜΙΑΣ μίξης (υπάρχουν και σε `loading` ⇒ καμία αναλαμπή σε re-mix)· πυραμίδα ανά buffer,
 *   memo στη lib — πολλά clips του ίδιου κομματιού χτίζουν ΜΙΑ.
 */
import { useCallback, useMemo } from 'react';

import { findMusicAsset } from '@/config/music-assets';
import { usePeakPyramid } from '@/hooks/media/usePeakPyramid';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  AUDIO_FADE_RANGE_SEC,
  duckDepthDb,
  duckIntervals,
  effectiveFadesSec,
  musicLaneSpans,
  planAudioMix,
  type AudioMixPlan,
  type AudioPlacementInput,
  type TimeInterval,
  type TimelineAudio,
  type TimelineAudioAssets,
  type TimelineAudioEdit,
  type TimelineMusicClip,
} from '@/lib/media/video-composer';

import { TimelineLane } from '../lanes/TimelineLane';
import type { LaneItemChange, LaneSpan, TimelineLaneItem } from '../lanes/timeline-lane-geometry';
import { AudioClipWaveform } from './AudioClipWaveform';
import { AudioFadeHandle } from './AudioFadeHandle';

export interface AudioLaneProps {
  /** Η συνταγή ήχου όπως την κρατά ο reducer του host. */
  readonly audio: TimelineAudio;
  /** Το ΙΔΙΟ πλαίσιο που δίνει ο host στο `applyAudioEdit` (μήκος βίντεο · μήκος κάθε κομματιού). */
  readonly ctx: AudioPlacementInput;
  /** Καρέ/δευτ. του βίντεο — βήμα πληκτρολογίου και πλέγμα κάθε αλλαγής. */
  readonly fps: number;
  /** Τα αποκωδικοποιημένα κομμάτια της μίξης (`useTimelineAudioMix().decoded`)· απόντα ⇒ μόνο η γραμμή στάθμης. */
  readonly decoded: TimelineAudioAssets | undefined;
  readonly selectedClipId: string | null;
  readonly onSelectClip: (clipId: string) => void;
  /** Μία ολοκληρωμένη αλλαγή (λαβή fade στην απελευθέρωση) ⇒ ΕΝΑ βήμα αναίρεσης. */
  readonly onEdit: (edit: TimelineAudioEdit) => void;
  /** Σύρσιμο κουτιού: κάθε κίνηση προεπισκόπηση· `onCommit` στο τέλος της χειρονομίας = ΕΝΑ βήμα (ADR-957 §3.27). */
  readonly onPreview: (edit: TimelineAudioEdit) => void;
  readonly onCommit: () => void;
}

/** Ένα κουτί της λωρίδας: το clip του μαζί με το διάστημά του. */
interface MusicLaneItem extends TimelineLaneItem {
  readonly clip: TimelineMusicClip;
}

const NO_INTERVALS: readonly TimeInterval[] = [];

/** Τα κουτιά, σε σειρά χρόνου· ετικέτα = ίδια με τη λίστα clips του πάνελ (αριθμός κατά τη σειρά της συνταγής). */
function useLaneItems(audio: TimelineAudio, ctx: AudioPlacementInput): readonly MusicLaneItem[] {
  const { t } = useTranslation('files-media');
  return useMemo(() => {
    const clips = audio.musicClips ?? [];
    return musicLaneSpans(clips, ctx).flatMap((span) => {
      const index = clips.findIndex((clip) => clip.id === span.id);
      const clip = clips[index];
      if (!clip) return [];
      const title = findMusicAsset(clip.assetId)?.title ?? clip.assetId;
      return [{ ...span, clip, label: t('media.audio.clipOf', { index: index + 1, title }) }];
    });
  }, [audio, ctx, t]);
}

/** Το σχέδιο της μίξης + τα παράθυρα φωνής που σκιάζονται (κανένα όταν το ducking είναι κλειστό). */
function useMixPlan(audio: TimelineAudio, ctx: AudioPlacementInput): { plan: AudioMixPlan; ducking: readonly TimeInterval[] } {
  return useMemo(() => {
    const plan = planAudioMix({ audio, durationSec: ctx.durationSec, sourceDurationSec: ctx.sourceDurationSec });
    const voice = plan.sources.filter((source) => source.bus === 'voice');
    const ducking = duckDepthDb(audio.ducking) === null || voice.length === 0 ? NO_INTERVALS : duckIntervals(voice);
    return { plan, ducking };
  }, [audio, ctx]);
}

interface MusicClipBackdropProps {
  readonly item: MusicLaneItem;
  readonly columns: number;
  readonly plan: AudioMixPlan;
  readonly ducking: readonly TimeInterval[];
  readonly buffer: AudioBuffer | undefined;
  readonly sourceDurationSec: number;
  readonly onEdit: (edit: TimelineAudioEdit) => void;
}

/** Κυματομορφή + δύο λαβές fade ενός clip. Component (όχι render συνάρτηση): καλεί τον hook της πυραμίδας. */
function MusicClipBackdrop({ item, columns, plan, ducking, buffer, sourceDurationSec, onEdit }: MusicClipBackdropProps) {
  const pyramid = usePeakPyramid(buffer);
  const source = plan.sources.find((candidate) => candidate.clipId === item.id);
  if (!source) return null;
  const durationSec = item.endSec - item.startSec;
  const fades = effectiveFadesSec(item.clip, durationSec);
  const maxSec = Math.min(AUDIO_FADE_RANGE_SEC.max, durationSec / 2);
  return (
    <>
      <AudioClipWaveform pyramid={pyramid} source={source} bus={plan.musicEnvelope} ducking={ducking}
        sourceDurationSec={sourceDurationSec} columns={columns} />
      <AudioFadeHandle edge="in" fadeSec={fades.fadeInSec} maxSec={maxSec} clipDurationSec={durationSec}
        onCommit={(fadeInSec) => onEdit({ kind: 'music-fades', id: item.id, fadeInSec })} />
      <AudioFadeHandle edge="out" fadeSec={fades.fadeOutSec} maxSec={maxSec} clipDurationSec={durationSec}
        onCommit={(fadeOutSec) => onEdit({ kind: 'music-fades', id: item.id, fadeOutSec })} />
    </>
  );
}

export function AudioLane(props: AudioLaneProps) {
  const { audio, ctx, fps, decoded, selectedClipId, onSelectClip, onEdit, onPreview, onCommit } = props;
  const { t } = useTranslation('files-media');
  const items = useLaneItems(audio, ctx);
  const { plan, ducking } = useMixPlan(audio, ctx);
  const onItemChange = useCallback(
    (item: MusicLaneItem, change: LaneItemChange) => onPreview({ kind: 'place-music', id: item.id, edit: change }),
    [onPreview],
  );
  const onSelect = useCallback((item: MusicLaneItem) => onSelectClip(item.id), [onSelectClip]);
  const renderBackdrop = (item: MusicLaneItem, span: LaneSpan, laneWidthPx: number) => (
    <MusicClipBackdrop item={item} columns={Math.round(span.width * laneWidthPx)} plan={plan} ducking={ducking}
      buffer={decoded?.get(item.clip.assetId)} sourceDurationSec={ctx.sourceDurationSec(item.clip.assetId)} onEdit={onEdit} />
  );
  return (
    <TimelineLane<MusicLaneItem>
      id="music-lane"
      label={t('media.audio.music')}
      durationSec={ctx.durationSec}
      fps={fps}
      items={items}
      size="tall"
      selectedId={selectedClipId}
      onSelect={onSelect}
      onItemChange={onItemChange}
      onItemChangeEnd={onCommit}
      renderBackdrop={renderBackdrop}
    />
  );
}
