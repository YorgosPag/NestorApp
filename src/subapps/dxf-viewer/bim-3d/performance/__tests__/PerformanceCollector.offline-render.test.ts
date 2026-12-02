/**
 * PerformanceCollector — offline render suspension (ADR-957 §3.6 · ADR-366 §C.7)
 *
 * While the MP4 encoder drives the canvas, the fps is the encoder's pace: the
 * collector must feed NONE of its consumers (low-FPS prompt, HUD + regression,
 * telemetry), and must reset the windows so no reading taken during the render
 * counts after it.
 */

jest.mock('../../../rendering/core/UnifiedFrameScheduler', () => {
  const listeners: Array<(m: { averageFps: number }) => void> = [];
  return {
    UnifiedFrameScheduler: {
      onFrame: (cb: (m: { averageFps: number }) => void) => {
        listeners.push(cb);
        return () => {
          const i = listeners.indexOf(cb);
          if (i >= 0) listeners.splice(i, 1);
        };
      },
      __emit: (averageFps: number) => listeners.forEach((l) => l({ averageFps })),
    },
  };
});

import * as THREE from 'three';
import { PerformanceCollector } from '../PerformanceCollector';
import { usePerformanceHUDStore } from '../PerformanceHUDStore';
import { autoSubmitFpsThreshold } from '../auto-submit-fps-threshold';
import { setOfflineRenderProbe } from '../offline-render-probe';
import { telemetryBatcher } from '../../telemetry/telemetry-batcher';
import { UnifiedFrameScheduler } from '../../../rendering/core/UnifiedFrameScheduler';

const scheduler = UnifiedFrameScheduler as unknown as { __emit: (fps: number) => void };

function fakeRenderer(): THREE.WebGLRenderer {
  const info = { memory: { geometries: 0, textures: 0 }, render: { calls: 0 } };
  return { info } as unknown as THREE.WebGLRenderer;
}

describe('PerformanceCollector — offline render suspension', () => {
  let collector: PerformanceCollector;
  let rendering: boolean;

  beforeEach(() => {
    jest.useFakeTimers();
    rendering = false;
    setOfflineRenderProbe(() => rendering);
    autoSubmitFpsThreshold.reset();
    usePerformanceHUDStore.setState({ enabled: true, metrics: null, renderMode: '3d-raster' });
    collector = new PerformanceCollector(fakeRenderer(), new THREE.Scene());
    collector.start();
  });

  afterEach(() => {
    collector.dispose();
    setOfflineRenderProbe(null);
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('measures normally when no render is running', () => {
    scheduler.__emit(42);
    jest.advanceTimersByTime(250);
    expect(usePerformanceHUDStore.getState().metrics?.fps).toBe(42);
  });

  it('feeds no consumer while a render is running', () => {
    const observe = jest.spyOn(autoSubmitFpsThreshold, 'observe');
    const telemetry = jest.spyOn(telemetryBatcher, 'observe');
    rendering = true;
    scheduler.__emit(3);
    jest.advanceTimersByTime(10_000);

    expect(observe).not.toHaveBeenCalled();
    expect(telemetry).not.toHaveBeenCalled();
    expect(usePerformanceHUDStore.getState().metrics).toBeNull();
  });

  it('resets the low-FPS window so a render reading never counts afterwards', () => {
    const reset = jest.spyOn(autoSubmitFpsThreshold, 'reset');
    rendering = true;
    jest.advanceTimersByTime(250);
    expect(reset).toHaveBeenCalled();
  });

  it('resumes measuring as soon as the render ends', () => {
    rendering = true;
    scheduler.__emit(3);
    jest.advanceTimersByTime(1_000);
    rendering = false;
    scheduler.__emit(55);
    jest.advanceTimersByTime(250);
    expect(usePerformanceHUDStore.getState().metrics?.fps).toBe(55);
  });
});
