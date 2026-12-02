/**
 * ADR-957 Μ3 / Μ10 — shared encoder: codec detection + option validation.
 *
 * The real encode loop needs WebCodecs + a canvas (not available in jsdom); covered here are the
 * pure parts: preference order H.264 → VP9, detection PER GEOMETRY, the bitrate-vs-level trap of
 * `new Quality(n)`, and the guards that run before any encoder is created.
 *
 * Mediabunny memoises `canEncodeVideo` per config for the module's lifetime ⇒ fresh module graph
 * per test (`jest.resetModules`).
 */

interface MockGlobal {
  VideoEncoder?: unknown;
}

type EncoderConfigLike = {
  codec: string;
  width: number;
  height: number;
  bitrate?: number;
  hardwareAcceleration?: string;
};

const globalRef = globalThis as unknown as MockGlobal;
const originalEncoder = globalRef.VideoEncoder;

function mockEncoder(isSupported: (cfg: EncoderConfigLike) => boolean): jest.Mock {
  const isConfigSupported = jest.fn(async (cfg: EncoderConfigLike) => ({ supported: isSupported(cfg), config: cfg }));
  globalRef.VideoEncoder = { isConfigSupported };
  return isConfigSupported;
}

async function loadEncoding(): Promise<typeof import('../index')> {
  return import('../index');
}

beforeEach(() => {
  jest.resetModules();
});

afterEach(() => {
  globalRef.VideoEncoder = originalEncoder;
});

describe('detectEncodableVideoCodec', () => {
  const reel = { width: 1080, height: 1920, frameRate: 30 };

  it('rejects when WebCodecs is absent', async () => {
    globalRef.VideoEncoder = undefined;
    const { detectEncodableVideoCodec } = await loadEncoding();
    await expect(detectEncodableVideoCodec(reel)).rejects.toMatchObject({ code: 'webcodecs-unavailable' });
  });

  it("prefers 'avc' when H.264 is encodable", async () => {
    mockEncoder(() => true);
    const { detectEncodableVideoCodec } = await loadEncoding();
    await expect(detectEncodableVideoCodec(reel)).resolves.toBe('avc');
  });

  it("falls back to 'vp9' when H.264 is rejected", async () => {
    mockEncoder((cfg) => cfg.codec.startsWith('vp09'));
    const { detectEncodableVideoCodec } = await loadEncoding();
    await expect(detectEncodableVideoCodec(reel)).resolves.toBe('vp9');
  });

  it('rejects when no preferred codec is encodable', async () => {
    mockEncoder(() => false);
    const { detectEncodableVideoCodec } = await loadEncoding();
    await expect(detectEncodableVideoCodec(reel)).rejects.toMatchObject({ code: 'no-encodable-codec' });
  });

  it('probes the requested geometry with the bitrate in bits/s (not a 0…1 quality level)', async () => {
    const isConfigSupported = mockEncoder(() => true);
    const { detectEncodableVideoCodec } = await loadEncoding();
    await detectEncodableVideoCodec({ ...reel, bitrate: 4_000_000 });
    expect(isConfigSupported).toHaveBeenCalledWith(
      expect.objectContaining({ width: 1080, height: 1920, bitrate: 4_000_000 }),
    );
  });

  it('probes with the SAME hardwareAcceleration the encode uses (ADR-957 §3.1)', async () => {
    const isConfigSupported = mockEncoder(() => true);
    const { detectEncodableVideoCodec } = await loadEncoding();
    const { VIDEO_ENCODING } = await import('@/config/media-constants');
    await detectEncodableVideoCodec(reel);
    expect(isConfigSupported).toHaveBeenCalled();
    for (const [cfg] of isConfigSupported.mock.calls as Array<[EncoderConfigLike]>) {
      expect(cfg.hardwareAcceleration).toBe(VIDEO_ENCODING.hardwareAcceleration);
    }
  });
});

describe('encodeCanvasVideo — guards before any encoder exists', () => {
  const base = {
    canvas: {} as HTMLCanvasElement,
    codec: 'avc' as const,
    fps: 30,
    renderFrame: jest.fn(),
  };

  it('rejects when WebCodecs is absent', async () => {
    globalRef.VideoEncoder = undefined;
    const { encodeCanvasVideo } = await loadEncoding();
    await expect(encodeCanvasVideo({ ...base, frameCount: 10 })).rejects.toMatchObject({ code: 'webcodecs-unavailable' });
  });

  it('rejects a non-positive frame count', async () => {
    mockEncoder(() => true);
    const { encodeCanvasVideo } = await loadEncoding();
    await expect(encodeCanvasVideo({ ...base, frameCount: 0 })).rejects.toThrow(/frameCount/);
  });

  it('rejects a start frame past the end', async () => {
    mockEncoder(() => true);
    const { encodeCanvasVideo } = await loadEncoding();
    await expect(encodeCanvasVideo({ ...base, frameCount: 5, startFrameIndex: 5 })).rejects.toThrow(/startFrameIndex/);
    expect(base.renderFrame).not.toHaveBeenCalled();
  });
});
