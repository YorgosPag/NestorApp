/**
 * ADR-957 §3.9 Β6.1 — browser-side normalization: any decodable video (HEVC · VP9 · AV1 …) → H.264 + AAC MP4.
 *
 * Shape measured in the spikes (HANDOFFS/2026-12-06_ADR-957-3-9-B6_spike-results.md):
 *  - VIDEO by hand, Sink → Source (§6): the decoder asks `NORMALIZATION_DECODE_ACCELERATION` (Chrome decodes HEVC
 *    only in hardware), the encoder asks `VIDEO_ENCODING.hardwareAcceleration` (the hardware H.264 encoder hangs
 *    without an error, §2 / §3.1). `Conversion` applies ONE setting to both — it cannot do this;
 *  - AUDIO through a composable `Conversion` on the SAME `Output` (§8): A/V sync measured at 0 / −1 / 0 ms. The
 *    conversion is initialised BEFORE `output.start()` (tracks must exist before the start);
 *  - every `next()` of the sink and every `add()` of the source runs under `guardEncoderStep` — a stalled decoder or
 *    encoder becomes `encoder-stalled` instead of a promise that never settles, and an abort fires mid-step;
 *  - each `VideoSample` is closed in `finally` (GPU memory) · its own timestamp/duration travel (VFR, no fps rebuild) ·
 *    rotation stays metadata (`addVideoTrack(…, { rotation })`).
 *
 * Refusals (`VideoNormalizationRefusedError`) are decided BEFORE a byte is written, by feature detection
 * (`normalize-video-plan.ts`). No partial file is ever returned: on any failure the output and the conversion are
 * cancelled (`cancelQuietly`) and the input disposed.
 *
 * ⚠️ ADR-957 §4.1 term 3: `mediabunny` is imported ONLY inside `src/lib/media/video-encoding/`.
 */

import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  VideoSampleSink,
  VideoSampleSource,
  type InputAudioTrack,
  type InputVideoTrack,
} from 'mediabunny';
import { AUDIO_ENCODING, VIDEO_ENCODING } from '@/config/media-constants';
import { canEncodeAudioTrack } from './audio-track';
import { cancelQuietly, toEncodingFailure } from './encoding-failure';
import { guardEncoderStep } from './encoder-step-guard';
import {
  NORMALIZATION_DECODE_ACCELERATION,
  NORMALIZED_VIDEO_CODEC,
  VideoNormalizationRefusedError,
  normalizationAudioPlan,
  normalizationProgress,
  normalizationRefusal,
  type NormalizationAudioPlan,
} from './normalize-video-plan';
import { assertWebCodecsAvailable, bitrateQuality, detectEncodableVideoCodec } from './video-codec-detection';
import { VideoEncodingError } from './video-encoding-errors';
import type { EncodableVideoCodec } from './video-encoding-types';

const MP4_MIME = 'video/mp4';
/** Packets sampled to estimate the frame rate the encoder probe is asked about. */
const FRAME_RATE_SAMPLE_PACKETS = 100;

export interface NormalizeVideoOptions {
  readonly file: Blob;
  /** Bits per second of the H.264 output; defaults to `VIDEO_ENCODING.defaultBitrate`. */
  readonly bitrate?: number;
  readonly signal?: AbortSignal;
  /** Fraction 0…1, from the video sample clock. */
  readonly onProgress?: (fraction: number) => void;
  readonly stallTimeoutMs?: number;
}

export interface NormalizedVideo {
  readonly blob: Blob;
  /** `drop` ⇒ the source had audio that could not be kept — the caller MUST say so (ADR-957 §3.19 precedent). */
  readonly audio: NormalizationAudioPlan;
}

type StepGuard = <T>(step: Promise<T>) => Promise<T>;
type Mp4BufferOutput = Output<Mp4OutputFormat, BufferTarget>;

interface SourceTracks {
  readonly video: InputVideoTrack;
  readonly audio: InputAudioTrack | null;
  readonly durationSec: number;
}

async function encodableCodecFor(video: InputVideoTrack, bitrate: number | undefined): Promise<EncodableVideoCodec | null> {
  const stats = await video.computePacketStats(FRAME_RATE_SAMPLE_PACKETS);
  try {
    return await detectEncodableVideoCodec({
      width: await video.getCodedWidth(),
      height: await video.getCodedHeight(),
      frameRate: stats.averagePacketRate,
      bitrate,
    });
  } catch (err) {
    if (err instanceof VideoEncodingError && err.code === 'no-encodable-codec') return null;
    throw err;
  }
}

/** Feature detection on THIS source — throws the named refusal, returns what happens to the audio. */
async function requireNormalizable(tracks: SourceTracks, bitrate: number | undefined): Promise<NormalizationAudioPlan> {
  const canDecodeVideo = await tracks.video.canDecode();
  const refusal = normalizationRefusal({
    canDecodeVideo,
    highDynamicRange: canDecodeVideo && (await tracks.video.hasHighDynamicRange()),
    encodableVideoCodec: canDecodeVideo ? await encodableCodecFor(tracks.video, bitrate) : null,
  });
  if (refusal !== null) throw new VideoNormalizationRefusedError(refusal);
  const { audio } = tracks;
  return normalizationAudioPlan({
    present: audio !== null,
    canDecode: audio !== null && (await audio.canDecode()),
    canEncodeAac: audio !== null && (await canEncodeAudioTrack(AUDIO_ENCODING)),
  });
}

async function readSourceTracks(input: Input): Promise<SourceTracks> {
  const video = await input.getPrimaryVideoTrack();
  if (video === null) throw new VideoNormalizationRefusedError('undecodable-source');
  return { video, audio: await input.getPrimaryAudioTrack(), durationSec: await input.computeDuration() };
}

/**
 * The audio half: a composable conversion that only adds the AAC track to `output`. `null` when there is nothing to
 * keep — or when mediabunny discarded the track after all (then the plan becomes `drop`, never a silent loss).
 */
async function attachAudio(input: Input, output: Mp4BufferOutput, plan: NormalizationAudioPlan): Promise<Conversion | null> {
  if (plan !== 'keep') return null;
  const conversion = await Conversion.init({
    input,
    output,
    tracks: 'primary',
    composable: true,
    video: { discard: true },
    audio: {
      codec: AUDIO_ENCODING.codec,
      sampleRate: AUDIO_ENCODING.sampleRate,
      numberOfChannels: AUDIO_ENCODING.numberOfChannels,
      quality: new Quality({ bitrate: AUDIO_ENCODING.bitrate }),
    },
  });
  const audioKept = conversion.isValid && !conversion.discardedTracks.some(({ track }) => track.isAudioTrack());
  return audioKept ? conversion : null;
}

/** The video half: decode → encode, one sample at a time, every step guarded, every sample closed. */
async function transcodeVideo(
  tracks: SourceTracks,
  source: VideoSampleSource,
  guard: StepGuard,
  onProgress: NormalizeVideoOptions['onProgress'],
): Promise<void> {
  const sink = new VideoSampleSink(tracks.video, { hardwareAcceleration: NORMALIZATION_DECODE_ACCELERATION });
  const samples = sink.samples();
  try {
    for (;;) {
      const next = await guard(samples.next());
      if (next.done === true) return;
      const sample = next.value;
      try {
        await guard(source.add(sample));
      } finally {
        sample.close();
      }
      onProgress?.(normalizationProgress(sample.timestamp + sample.duration, tracks.durationSec));
    }
  } finally {
    // Stops the decoder's read-ahead; never awaited unguarded — a stalled decoder must not hang the cleanup.
    void samples.return(undefined).catch(() => {});
  }
}

function createVideoSource(bitrate: number | undefined): VideoSampleSource {
  return new VideoSampleSource({
    codec: NORMALIZED_VIDEO_CODEC,
    quality: bitrateQuality(bitrate),
    hardwareAcceleration: VIDEO_ENCODING.hardwareAcceleration,
  });
}

async function runPipeline(input: Input, tracks: SourceTracks, plan: NormalizationAudioPlan, opts: NormalizeVideoOptions): Promise<NormalizedVideo> {
  const output: Mp4BufferOutput = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const stallMs = opts.stallTimeoutMs ?? VIDEO_ENCODING.stallTimeoutMs;
  const guard: StepGuard = (step) => guardEncoderStep(step, { signal: opts.signal, stallMs });
  let conversion: Conversion | null = null;
  try {
    conversion = await attachAudio(input, output, plan);
    const source = createVideoSource(opts.bitrate);
    output.addVideoTrack(source, { rotation: await tracks.video.getRotation() });
    await guard(output.start());
    const audioDone = conversion?.execute() ?? Promise.resolve();
    // An audio failure surfaces AT ONCE — otherwise the interleaving muxer would starve the video and the real
    // cause would be reported as a misleading `encoder-stalled`.
    await Promise.race([transcodeVideo(tracks, source, guard, opts.onProgress), rejectionOf(audioDone)]);
    // Audio runs interleaved with the video; once the video is done it gets one stall window to finish.
    await guard(audioDone);
    await guard(output.finalize());
  } catch (err) {
    if (conversion !== null) await cancelQuietly(conversion);
    await cancelQuietly(output);
    throw toEncodingFailure(err);
  }
  return { blob: finishedBlob(output), audio: plan === 'keep' && conversion === null ? 'drop' : plan };
}

/** Settles only if `task` REJECTS (never on success) — the fail-fast half of a race. Its own rejection is observed. */
function rejectionOf(task: Promise<unknown>): Promise<never> {
  const failed = task.then(() => new Promise<never>(() => {}));
  failed.catch(() => {}); // the caller awaits `task` itself afterwards; no unhandled rejection either way
  return failed;
}

function finishedBlob(output: Mp4BufferOutput): Blob {
  const buffer = output.target.buffer;
  if (buffer === null) {
    throw new VideoEncodingError('encoder-failed', { cause: new Error('output finalized without a buffer') });
  }
  return new Blob([buffer], { type: MP4_MIME });
}

/**
 * Normalizes `file` into an H.264 + AAC MP4 (`moov` in front). Throws `VideoNormalizationRefusedError` when this
 * browser cannot do it (decided before any encoding), `VideoEncodingError` on a runtime failure, `AbortError` on
 * cancel. Never returns a partial file.
 */
export async function normalizeVideo(opts: NormalizeVideoOptions): Promise<NormalizedVideo> {
  assertWebCodecsAvailable();
  const input = new Input({ source: new BlobSource(opts.file), formats: ALL_FORMATS });
  try {
    const tracks = await readSourceTracks(input);
    const plan = await requireNormalizable(tracks, opts.bitrate);
    return await runPipeline(input, tracks, plan, opts);
  } catch (err) {
    // A named refusal passes as is; a raw demuxer/probe error never reaches the UI unnamed.
    throw err instanceof VideoNormalizationRefusedError ? err : toEncodingFailure(err);
  } finally {
    input.dispose();
  }
}
