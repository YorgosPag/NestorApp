/**
 * @jest-environment node
 *
 * ADR-957 §3.9 Β6.1 — the normalization PIPELINE against a controllable fake mediabunny.
 * The real transcode is verified in a browser (spike §8); here: order, refusals, cleanup, failure names.
 * Ν = happy path · Ρ = refusals before a byte · Σ = stall/abort/failure cleanup.
 */

import { VIDEO_ENCODING } from '@/config/media-constants';

// `jest.mock('mediabunny')` below is hoisted above these imports by babel-jest.
import { normalizeVideo } from '../normalize-video';
import { VideoNormalizationRefusedError } from '../normalize-video-plan';
import { VideoEncodingError } from '../video-encoding-errors';

interface MockSample {
  readonly timestamp: number;
  readonly duration: number;
  closed: boolean;
  close(): void;
}

interface MockState {
  events: string[];
  canDecodeVideo: boolean;
  hdr: boolean;
  encodable: Record<string, boolean>;
  audioTrack: boolean;
  canDecodeAudio: boolean;
  canEncodeAac: boolean;
  audioDiscarded: boolean;
  audioExecute: () => Promise<void>;
  add: (sample: MockSample) => Promise<void>;
  durationError: Error | null;
  samples: MockSample[];
  sinkOptions: unknown;
  sourceConfig: unknown;
  outputCreated: number;
  conversionInits: number;
}

const mockState: MockState = {} as MockState;

function mockSample(timestamp: number): MockSample {
  const sample: MockSample = {
    timestamp,
    duration: 1,
    closed: false,
    close: () => {
      sample.closed = true;
    },
  };
  return sample;
}

jest.mock('mediabunny', () => {
  const audioTrack = {
    canDecode: async () => mockState.canDecodeAudio,
    isAudioTrack: () => true,
  };
  const videoTrack = {
    canDecode: async () => mockState.canDecodeVideo,
    hasHighDynamicRange: async () => mockState.hdr,
    computePacketStats: async () => ({ averagePacketRate: 30 }),
    getCodedWidth: async () => 1920,
    getCodedHeight: async () => 1080,
    getRotation: async () => 90,
    isAudioTrack: () => false,
  };
  class Input {
    async getPrimaryVideoTrack() {
      return videoTrack;
    }
    async getPrimaryAudioTrack() {
      return mockState.audioTrack ? audioTrack : null;
    }
    async computeDuration() {
      if (mockState.durationError !== null) throw mockState.durationError;
      return mockState.samples.length;
    }
    dispose() {
      mockState.events.push('input.dispose');
    }
  }
  class Output {
    readonly target = { buffer: new ArrayBuffer(8) as ArrayBuffer | null };
    constructor() {
      mockState.outputCreated += 1;
    }
    addVideoTrack(_source: unknown, metadata: unknown) {
      mockState.events.push(`output.addVideoTrack:${JSON.stringify(metadata)}`);
    }
    async start() {
      mockState.events.push('output.start');
    }
    async finalize() {
      mockState.events.push('output.finalize');
    }
    async cancel() {
      mockState.events.push('output.cancel');
    }
  }
  class Conversion {
    readonly isValid = true;
    readonly discardedTracks = mockState.audioDiscarded
      ? [{ track: audioTrack, reason: 'undecodable_source_codec' }]
      : [];
    static async init() {
      mockState.conversionInits += 1;
      mockState.events.push('conversion.init');
      return new Conversion();
    }
    execute() {
      mockState.events.push('conversion.execute');
      return mockState.audioExecute();
    }
    async cancel() {
      mockState.events.push('conversion.cancel');
    }
  }
  class VideoSampleSink {
    constructor(_track: unknown, options: unknown) {
      mockState.sinkOptions = options;
    }
    async *samples() {
      for (const sample of mockState.samples) yield sample;
    }
  }
  class VideoSampleSource {
    constructor(config: unknown) {
      mockState.sourceConfig = config;
    }
    add(sample: MockSample) {
      return mockState.add(sample);
    }
  }
  class Quality {
    constructor(readonly spec: unknown) {}
  }
  return {
    ALL_FORMATS: [],
    BlobSource: class {},
    BufferTarget: class {},
    Mp4OutputFormat: class {},
    Input,
    Output,
    Conversion,
    VideoSampleSink,
    VideoSampleSource,
    Quality,
    canEncodeVideo: async (codec: string) => mockState.encodable[codec] ?? false,
    canEncodeAudio: async () => mockState.canEncodeAac,
  };
});

function resetState(): void {
  Object.assign(mockState, {
    events: [],
    canDecodeVideo: true,
    hdr: false,
    encodable: { avc: true, vp9: true },
    audioTrack: true,
    canDecodeAudio: true,
    canEncodeAac: true,
    audioDiscarded: false,
    audioExecute: async () => {},
    add: async () => {},
    durationError: null,
    samples: [mockSample(0), mockSample(1), mockSample(2)],
    sinkOptions: undefined,
    sourceConfig: undefined,
    outputCreated: 0,
    conversionInits: 0,
  } satisfies MockState);
}

const file = new Blob([new Uint8Array(16)], { type: 'video/mp4' });

beforeAll(() => {
  Object.assign(globalThis, { VideoEncoder: class {}, AudioEncoder: class {} });
});

beforeEach(resetState);

async function refusalOf(): Promise<string> {
  try {
    await normalizeVideo({ file });
  } catch (err) {
    if (err instanceof VideoNormalizationRefusedError) return err.code;
    throw err;
  }
  throw new Error('expected a refusal');
}

describe('normalizeVideo — Ν: the measured shape (spike §6/§8)', () => {
  it('Ν1 H.264 MP4 out, audio kept, every sample closed, progress reaches 1', async () => {
    const progress: number[] = [];
    const result = await normalizeVideo({ file, onProgress: (fraction) => progress.push(fraction) });

    expect(result.blob.type).toBe('video/mp4');
    expect(result.audio).toBe('keep');
    expect(mockState.samples.every((sample) => sample.closed)).toBe(true);
    expect(progress[progress.length - 1]).toBe(1);
  });

  it('Ν2 order: audio conversion BEFORE output.start · rotation stays metadata · input disposed last', async () => {
    await normalizeVideo({ file });
    const at = (event: string) => mockState.events.findIndex((e) => e.startsWith(event));

    expect(at('conversion.init')).toBeLessThan(at('output.start'));
    expect(mockState.events).toContain('output.addVideoTrack:{"rotation":90}');
    expect(mockState.events[mockState.events.length - 1]).toBe('input.dispose');
  });

  it('Ν3 decode asks no-preference, encode asks the SSoT acceleration — split, as Conversion cannot', async () => {
    await normalizeVideo({ file });

    expect(mockState.sinkOptions).toEqual({ hardwareAcceleration: 'no-preference' });
    expect(mockState.sourceConfig).toMatchObject({
      codec: 'avc',
      hardwareAcceleration: VIDEO_ENCODING.hardwareAcceleration,
    });
  });

  it('Ν4 silent source ⇒ audio none, no conversion at all', async () => {
    mockState.audioTrack = false;

    expect((await normalizeVideo({ file })).audio).toBe('none');
    expect(mockState.conversionInits).toBe(0);
  });

  it.each([
    ['no AAC encoder', { canEncodeAac: false }],
    ['undecodable audio', { canDecodeAudio: false }],
    ['mediabunny discarded the audio', { audioDiscarded: true }],
  ] as const)('Ν5 %s ⇒ audio drop (named, never a silent loss)', async (_label, change) => {
    Object.assign(mockState, change);

    expect((await normalizeVideo({ file })).audio).toBe('drop');
  });
});

describe('normalizeVideo — Ρ: named refusal before a single byte', () => {
  it.each([
    ['undecodable-source', { canDecodeVideo: false }],
    ['hdr-source-unsupported', { hdr: true }],
    ['no-encodable-codec', { encodable: { avc: false, vp9: true } }],
  ] as const)('Ρ1 %s — no Output is ever created', async (code, change) => {
    Object.assign(mockState, change);

    expect(await refusalOf()).toBe(code);
    expect(mockState.outputCreated).toBe(0);
    expect(mockState.events).toContain('input.dispose');
  });

  it('Ρ2 a raw demuxer error never reaches the caller unnamed ⇒ encoder-failed', async () => {
    mockState.durationError = new Error('Unsupported container');

    await expect(normalizeVideo({ file })).rejects.toMatchObject({ code: 'encoder-failed' });
  });
});

describe('normalizeVideo — Σ: stall · abort · failure release everything', () => {
  it('Σ1 a stalled encoder add() ⇒ encoder-stalled, output + conversion cancelled, sample closed', async () => {
    mockState.add = () => new Promise<void>(() => {});

    await expect(normalizeVideo({ file, stallTimeoutMs: 20 })).rejects.toBeInstanceOf(VideoEncodingError);
    expect(mockState.events).toEqual(expect.arrayContaining(['output.cancel', 'conversion.cancel', 'input.dispose']));
    expect(mockState.samples[0].closed).toBe(true);
  });

  it('Σ2 abort mid-step ⇒ AbortError at once, everything released', async () => {
    const controller = new AbortController();
    mockState.add = () => {
      controller.abort();
      return new Promise<void>(() => {});
    };

    await expect(normalizeVideo({ file, signal: controller.signal, stallTimeoutMs: 60_000 })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(mockState.events).toEqual(expect.arrayContaining(['output.cancel', 'conversion.cancel']));
  });

  it('Σ3 audio fails early ⇒ its OWN failure surfaces at once, never a misleading encoder-stalled', async () => {
    mockState.audioExecute = () => Promise.reject(new Error('AudioEncoder: closed codec'));
    mockState.add = () => new Promise<void>(() => {});

    await expect(normalizeVideo({ file, stallTimeoutMs: 60_000 })).rejects.toMatchObject({ code: 'encoder-failed' });
  });

  it('Σ4 audio hangs after the video is done ⇒ encoder-stalled within one stall window', async () => {
    mockState.audioExecute = () => new Promise<void>(() => {});

    await expect(normalizeVideo({ file, stallTimeoutMs: 20 })).rejects.toMatchObject({ code: 'encoder-stalled' });
    expect(mockState.events).not.toContain('output.finalize');
  });
});
