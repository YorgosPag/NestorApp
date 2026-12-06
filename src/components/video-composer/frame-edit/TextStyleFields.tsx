'use client';

/**
 * ADR-957 §3.28 (Φ2β) — the typography of a text layer: typeface · weight · size · line height · colour · alignment.
 * Every control commits ONE patch ⇒ ONE undo step (select / segment = on choice · number = NumericField `onCommit`,
 * Enter / blur / arrow · colour = on
 * the picker's `change`).
 *
 * 🔑 The weight menu offers only the weights the typeface really has (`videoFontWeights`); a typeface change carries
 *   the nearest real weight in the SAME patch (`fontChangePatch`).
 * 🔑 Size in OUTPUT pixels of the frame height (what the person sees in the export), stored as a fraction.
 *
 * @module components/video-composer/frame-edit/TextStyleFields
 */

import { AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, type LucideIcon } from 'lucide-react';
import { useId } from 'react';

import { isVideoFontId, VIDEO_FONTS } from '@/config/video-fonts';
import { Label } from '@/components/ui/label';
import { NumericField } from '@/components/ui/numeric-field';
import { SegmentedControl, SegmentedControlItem } from '@/components/ui/segmented-control';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import {
  fontChangePatch,
  fontSizeFromOutputPixels,
  fontSizeToOutputPixels,
  LAYER_EDIT_LIMITS,
  videoFontWeights,
  type LayerEdit,
  type TimelineTextAlign,
  type TimelineTextLayer,
  type TimelineVerticalAlign,
  type VideoFrameGeometry,
} from '@/lib/media/video-composer';

import { LayerColourField } from './LayerColourField';

export interface TextStyleFieldsProps {
  readonly layer: TimelineTextLayer;
  readonly frame: Pick<VideoFrameGeometry, 'width' | 'height'>;
  readonly onCommit: (patch: LayerEdit) => void;
}

const ALIGNS: readonly (readonly [TimelineTextAlign, LucideIcon])[] = [['start', AlignLeft], ['center', AlignCenter], ['end', AlignRight]];
const VERTICAL_ALIGNS: readonly (readonly [TimelineVerticalAlign, LucideIcon])[] = [
  ['top', AlignVerticalJustifyStart], ['middle', AlignVerticalJustifyCenter], ['bottom', AlignVerticalJustifyEnd],
];
const FONT_IDS = Object.keys(VIDEO_FONTS).filter(isVideoFontId);
/** Numbers write through `onCommit` (Enter · blur · arrow); the live `onValueChange` fires per keystroke. */
const IGNORE_WHILE_TYPING = (): void => undefined;

function TypefaceFields({ layer, onCommit, baseId }: TextStyleFieldsProps & { readonly baseId: string }) {
  const { t } = useTranslation('files-media');
  return (
    <>
      <Label htmlFor={`${baseId}-font`}>{t('media.frameEdit.panel.text.font')}</Label>
      <Select value={layer.fontId} onValueChange={(id) => isVideoFontId(id) && onCommit(fontChangePatch(layer, id))}>
        <SelectTrigger id={`${baseId}-font`}><SelectValue placeholder={t('media.frameEdit.panel.text.videoFont')} /></SelectTrigger>
        <SelectContent>
          {FONT_IDS.map((id) => <SelectItem key={id} value={id}>{VIDEO_FONTS[id].displayName}</SelectItem>)}
        </SelectContent>
      </Select>
      <Label htmlFor={`${baseId}-weight`}>{t('media.frameEdit.panel.text.weight')}</Label>
      <Select value={String(layer.fontWeight)} onValueChange={(value) => {
        const weight = videoFontWeights(layer.fontId).find((w) => String(w) === value);
        if (weight !== undefined) onCommit({ fontWeight: weight });
      }}>
        <SelectTrigger id={`${baseId}-weight`}><SelectValue /></SelectTrigger>
        <SelectContent>
          {videoFontWeights(layer.fontId).map((w) => <SelectItem key={w} value={String(w)}>{t(`media.frameEdit.panel.text.weights.${w}`)}</SelectItem>)}
        </SelectContent>
      </Select>
    </>
  );
}

function SizeFields({ layer, frame, onCommit, baseId }: TextStyleFieldsProps & { readonly baseId: string }) {
  const { t } = useTranslation('files-media');
  const { fontSize, lineHeight } = LAYER_EDIT_LIMITS;
  return (
    <>
      <Label htmlFor={`${baseId}-size`}>{t('media.frameEdit.panel.text.size')}</Label>
      <NumericField id={`${baseId}-size`} value={fontSizeToOutputPixels(layer.fontSize, frame)} step={1}
        min={fontSizeToOutputPixels(fontSize.min, frame)} max={fontSizeToOutputPixels(fontSize.max, frame)}
        onValueChange={IGNORE_WHILE_TYPING}
        onCommit={(px) => onCommit({ fontSize: fontSizeFromOutputPixels(Math.round(px), frame) })} />
      <Label htmlFor={`${baseId}-line`}>{t('media.frameEdit.panel.text.lineHeight')}</Label>
      <NumericField id={`${baseId}-line`} value={layer.lineHeight ?? 1.25} step={0.05} min={lineHeight.min} max={lineHeight.max}
        onValueChange={IGNORE_WHILE_TYPING} onCommit={(value) => onCommit({ lineHeight: value })} />
    </>
  );
}

function AlignFields({ layer, onCommit }: Pick<TextStyleFieldsProps, 'layer' | 'onCommit'>) {
  const { t } = useTranslation('files-media');
  return (
    <>
      <SegmentedControl<TimelineTextAlign> value={layer.align} aria-label={t('media.frameEdit.panel.text.align')}
        onValueChange={(align) => onCommit({ align })}>
        {ALIGNS.map(([value, Icon]) => (
          <SegmentedControlItem key={value} value={value} aria-label={t(`media.frameEdit.panel.text.aligns.${value}`)}><Icon aria-hidden /></SegmentedControlItem>
        ))}
      </SegmentedControl>
      <SegmentedControl<TimelineVerticalAlign> value={layer.verticalAlign} aria-label={t('media.frameEdit.panel.text.verticalAlign')}
        onValueChange={(verticalAlign) => onCommit({ verticalAlign })}>
        {VERTICAL_ALIGNS.map(([value, Icon]) => (
          <SegmentedControlItem key={value} value={value} aria-label={t(`media.frameEdit.panel.text.verticalAligns.${value}`)}><Icon aria-hidden /></SegmentedControlItem>
        ))}
      </SegmentedControl>
    </>
  );
}

export function TextStyleFields(props: TextStyleFieldsProps) {
  const { t } = useTranslation('files-media');
  const baseId = useId();
  const { layer, onCommit } = props;
  return (
    <fieldset className="m-0 grid grid-cols-[auto_1fr] items-center gap-2 border-0 p-0">
      <legend className="mb-2 text-sm font-medium">{t('media.frameEdit.panel.text.legend')}</legend>
      <TypefaceFields {...props} baseId={baseId} />
      <SizeFields {...props} baseId={baseId} />
      <Label htmlFor={`${baseId}-colour`}>{t('media.frameEdit.panel.text.colour')}</Label>
      <LayerColourField id={`${baseId}-colour`} colour={layer.color} onCommit={(color) => onCommit({ color })} />
      <section aria-label={t('media.frameEdit.panel.text.alignment')} className="col-span-2 flex flex-wrap gap-2">
        <AlignFields layer={layer} onCommit={onCommit} />
      </section>
    </fieldset>
  );
}
