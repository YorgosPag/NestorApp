'use client';

/**
 * ADR-957 §3.27 — typing a text layer IN PLACE on the frame: a real, focused `<textarea>` over the layer's box
 * (Excalidraw `textWysiwyg` · Google Docs). Only a real text field gets IME, spell-check and assistive technology;
 * the canvas never fakes a caret.
 *
 * 🔑 Same typeface as the painter (`resolveLayerFontFamily`), size `fontSize × frame height` in CSS px, same line
 *   height and alignment — what you type sits where it will be painted. Placement and typography are written through
 *   the CSSOM from a ref (N.3: no inline style).
 * 🔑 Every key stops here (`stopPropagation`): no keystroke reaches the player (Space, J/K/L) or the workspace.
 * 🔑 The draft is local; the document changes ONCE, when typing ends (Esc · Ctrl/Cmd+Enter · click outside) — Esc
 *   KEEPS the text (Figma · Canva). Never while an IME composition is open (`isComposing`). Enter = new line.
 *   Esc is asked of the ONE owner, `consumeFrameEditEscape` (`frame-edit-keys`, `escape-layers` contract).
 *
 * @module components/video-composer/frame-edit/InlineTextEditor
 */

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';

import { useFractionalPlacement } from '@/hooks/layout/useFractionalPlacement';
import { radToDeg } from '@/lib/geometry/angle';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  resolveLayerFontFamily,
  textLayerMetrics,
  type TimelineBox,
  type TimelineTextLayer,
  type VideoTimeline,
} from '@/lib/media/video-composer';

import { consumeFrameEditEscape } from './frame-edit-keys';

export interface InlineTextEditorProps {
  readonly layer: TimelineTextLayer;
  /** The layer's box on screen (frame fractions) — unturned for a turned layer. */
  readonly box: TimelineBox;
  /** Its turn on screen, radians clockwise: the field turns with the text it edits (ADR-957 §3.30 · Figma/Canva). */
  readonly rotation: number;
  readonly timeline: Pick<VideoTimeline, 'fontFamily'>;
  /** Height of the preview frame in CSS px (0 ⇒ not measured yet). */
  readonly frameHeightPx: number;
  readonly layerName: string;
  /** Typing ended with this text (unchanged text included — the caller records only a real change). */
  readonly onFinish: (text: string) => void;
}

/** Scale of the layer on screen (enter/exit animation): the font grows with its box. */
function screenScale(layer: TimelineTextLayer, box: TimelineBox): number {
  return layer.box.h > 0 && box.h > 0 ? box.h / layer.box.h : 1;
}

function useTypography(ref: RefObject<HTMLTextAreaElement | null>, props: InlineTextEditorProps): void {
  const { layer, box, timeline, frameHeightPx } = props;
  const family = resolveLayerFontFamily(layer, timeline);
  const { fontPx, linePx } = textLayerMetrics(layer, frameHeightPx * screenScale(layer, box));
  useLayoutEffect(() => {
    const style = ref.current?.style;
    if (!style) return;
    style.setProperty('font-family', family);
    style.setProperty('font-weight', String(layer.fontWeight));
    style.setProperty('font-size', `${fontPx}px`);
    style.setProperty('line-height', `${linePx}px`);
    style.setProperty('color', layer.color);
    style.setProperty('text-align', layer.align);
  }, [ref, family, layer.fontWeight, fontPx, linePx, layer.color, layer.align]);
}

export function InlineTextEditor(props: InlineTextEditorProps) {
  const { layer, box, rotation, layerName, onFinish } = props;
  const { t } = useTranslation('files-media');
  const ref = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(layer.text);
  const finished = useRef(false);
  const rotateDeg = rotation === 0 ? undefined : radToDeg(rotation);
  useFractionalPlacement(ref, { start: box.x, width: box.w, top: box.y, height: box.h, rotateDeg });
  useTypography(ref, props);

  useLayoutEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    onFinish(draft);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();
    const ended = consumeFrameEditEscape(event, () => {
      finish();
      return true;
    });
    if (ended || event.nativeEvent.isComposing) return;
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    finish();
  };

  return (
    <textarea
      ref={ref}
      value={draft}
      aria-label={t('media.frameEdit.text.label', { name: layerName })}
      spellCheck
      className="absolute m-0 resize-none overflow-hidden border-0 bg-transparent p-0 outline outline-2 outline-primary"
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => event.stopPropagation()}
      onBlur={finish}
    />
  );
}
