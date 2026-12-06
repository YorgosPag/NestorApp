'use client';

/**
 * ADR-957 §3.28 (Φ2β) — X · Y · W · H of a layer in OUTPUT pixels: the way to move and resize without dragging
 * (WCAG 2.5.7). Each field commits through `onCommit` (Enter / blur / arrow) ⇒ ONE undo step — never through the
 * live `onValueChange`, which fires on every keystroke. The label is a plain `<Label>`, never the
 * NumericField scrub handle: a scrub commits on every step and would record dozens of history steps.
 *
 * 🔑 A text box has AUTO height (§3.26): its H is shown, never typed — the lines decide it.
 * 🔑 ADR-957 §3.30 Π6: the 5th field is the turn in degrees (the keyboard alternative of the turn handle). No
 *   min/max: what is typed wraps to (−180, 180] (270 ⇒ −90, Figma), one undo step per commit.
 *
 * @module components/video-composer/frame-edit/LayerBoxFields
 */

import { useId } from 'react';

import { Label } from '@/components/ui/label';
import { NumericField } from '@/components/ui/numeric-field';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { normalizeAngleDegSigned } from '@/lib/geometry/angle';
import {
  boxFromOutputPixels,
  boxToOutputPixels,
  type BoxInPixels,
  type TimelineBox,
  type VideoFrameGeometry,
} from '@/lib/media/video-composer';

export interface LayerBoxFieldsProps {
  /** The layer's OWN box (frame fractions). */
  readonly box: TimelineBox;
  readonly frame: Pick<VideoFrameGeometry, 'width' | 'height'>;
  readonly autoHeight: boolean;
  readonly onCommit: (box: TimelineBox) => void;
  /** Stored turn, degrees clockwise (absent = 0). */
  readonly rotation: number;
  readonly onRotationCommit: (degrees: number) => void;
}

const FIELDS: readonly (keyof BoxInPixels)[] = ['x', 'y', 'w', 'h'];
/** The draft while typing lives in the field itself; only `onCommit` (Enter · blur · arrow) writes a history step. */
const IGNORE_WHILE_TYPING = (): void => undefined;

export function LayerBoxFields({ box, frame, autoHeight, onCommit, rotation, onRotationCommit }: LayerBoxFieldsProps) {
  const { t } = useTranslation('files-media');
  const baseId = useId();
  const px = boxToOutputPixels(box, frame);
  const commit = (field: keyof BoxInPixels, value: number) => {
    if (value !== px[field]) onCommit(boxFromOutputPixels({ ...px, [field]: value }, frame));
  };
  return (
    <fieldset className="m-0 grid grid-cols-2 gap-2 border-0 p-0">
      <legend className="mb-2 text-sm font-medium">{t('media.frameEdit.panel.box.legend')}</legend>
      {FIELDS.map((field) => (
        <p key={field} className="m-0 flex items-center gap-2">
          <Label htmlFor={`${baseId}-${field}`} className="w-14 shrink-0">{t(`media.frameEdit.panel.box.${field}`)}</Label>
          <NumericField
            id={`${baseId}-${field}`}
            value={px[field]}
            step={1}
            disabled={field === 'h' && autoHeight}
            onValueChange={IGNORE_WHILE_TYPING}
            onCommit={(value) => commit(field, Math.round(value))}
          />
        </p>
      ))}
      <p className="m-0 flex items-center gap-2">
        <Label htmlFor={`${baseId}-rotation`} className="w-14 shrink-0">{t('media.frameEdit.panel.box.rotation')}</Label>
        <NumericField
          id={`${baseId}-rotation`}
          value={rotation}
          step={1}
          onValueChange={IGNORE_WHILE_TYPING}
          onCommit={(value) => {
            const turned = normalizeAngleDegSigned(value);
            if (Number.isFinite(turned) && turned !== rotation) onRotationCommit(turned);
          }}
        />
      </p>
    </fieldset>
  );
}
