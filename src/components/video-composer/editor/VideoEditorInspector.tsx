'use client';

/**
 * ADR-957 §3.20 — the PROPERTIES panel of the video editor: one `StateTabs` (fillHeight), every tab scrolls INSIDE
 * itself, so the workspace never scrolls (CHECK 3.119).
 *
 * 🔑 **Data-driven tabs**: the panel knows no panel by name. The workspace hands it a list (`VideoEditorTab[]`); §3.18
 *   (subtitles · preflight) and §3.19 (audio) add an entry there — no edit here, no empty placeholder tabs on screen.
 * 🔑 Controlled value: the top bar's «Export MP4» opens the export tab (`value` / `onValueChange`).
 *
 * @module components/video-composer/editor/VideoEditorInspector
 */

import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { TabsContent } from '@/components/ui/navigation/base-tabs';
import { StateTabs } from '@/components/ui/navigation/state-tabs';
import { useTranslation } from '@/i18n/hooks/useTranslation';

export interface VideoEditorTab {
  readonly id: string;
  /** Already translated. */
  readonly label: string;
  readonly icon: LucideIcon;
  readonly content: ReactNode;
}

export interface VideoEditorInspectorProps {
  readonly tabs: readonly VideoEditorTab[];
  readonly value: string;
  readonly onValueChange: (id: string) => void;
}

export function VideoEditorInspector({ tabs, value, onValueChange }: VideoEditorInspectorProps) {
  const { t } = useTranslation('files-media');
  return (
    <StateTabs
      tabs={tabs.map(({ id, label, icon }) => ({ id, label, icon }))}
      value={value}
      onTabChange={onValueChange}
      ariaLabel={t('media.editor.inspector.label')}
      alwaysShowLabels
      fillHeight
      className="min-h-0 p-3"
    >
      {tabs.map((tab) => (
        <TabsContent key={tab.id} value={tab.id} className="mt-3 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          {tab.content}
        </TabsContent>
      ))}
    </StateTabs>
  );
}
