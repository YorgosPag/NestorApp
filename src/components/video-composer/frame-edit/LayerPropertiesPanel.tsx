'use client';

/**
 * ADR-957 §3.28 (Φ2β) — the «Layer» tab of the properties panel: the selected layer's box and, for text, its
 * typography; «Reset layer» returns it to the source as ONE undo step.
 *
 * 🔑 The layer is found by KEY in the edited timeline (`layerByKey`), never by time: the panel shows it while the
 *   playhead is outside its window and while the video plays, and writes its OWN (base) box.
 * 🔑 Nothing selected ⇒ one line saying how to select (click or Tab on the frame) — never an empty frame of fields.
 * 🔑 The tab never opens by itself on a selection (§3.20 δ: the person stays on the tab they chose).
 *
 * @module components/video-composer/frame-edit/LayerPropertiesPanel
 */

import { Button } from '@/components/ui/button';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { layerByKey, timelineGeometry, type LayerEdit, type VideoTimeline } from '@/lib/media/video-composer';

import type { LayerEditsController } from '../editor/use-layer-edits';
import { LayerBoxFields } from './LayerBoxFields';
import { TextStyleFields } from './TextStyleFields';

export interface LayerPropertiesPanelProps {
  /** The edited timeline — the values the player paints. */
  readonly timeline: VideoTimeline;
  readonly edits: LayerEditsController;
}

export function LayerPropertiesPanel({ timeline, edits }: LayerPropertiesPanelProps) {
  const { t } = useTranslation('files-media');
  const key = edits.state.selectedKey;
  const layer = key === null ? null : layerByKey(timeline, key);
  if (key === null || layer === null) {
    return <p className="m-0 text-sm text-muted-foreground">{t('media.frameEdit.panel.empty')}</p>;
  }
  const frame = timelineGeometry(timeline);
  const commit = (patch: LayerEdit) => edits.edit(key, patch);
  return (
    <section aria-label={t('media.frameEdit.panel.label')} className="flex flex-col gap-4">
      <LayerBoxFields box={layer.box} frame={frame} autoHeight={layer.kind === 'text'} onCommit={(box) => commit({ box })}
        rotation={layer.rotation ?? 0} onRotationCommit={(rotation) => commit({ rotation })} />
      {layer.kind === 'text' ? <TextStyleFields layer={layer} frame={frame} onCommit={commit} /> : null}
      <Button variant="outline" size="sm" className="self-start" disabled={!(key in edits.state.doc.edits)}
        onClick={() => edits.reset(key)}>
        {t('media.frameEdit.panel.reset')}
      </Button>
    </section>
  );
}
