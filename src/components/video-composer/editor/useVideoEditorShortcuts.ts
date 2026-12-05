'use client';

/**
 * ADR-957 §3.20 — wires the workspace keyboard map (`video-editor-shortcuts`) to the workspace state.
 *
 * 🔑 **Esc** goes through the ONE escape stack (`lib/a11y/escape-layers`): the stage-focus layer is pushed only while
 *   stage focus is on, so an open Select / Popover (Radix, `defaultPrevented`) closes first and the next Esc leaves
 *   stage focus — never both at once.
 * 🔑 The handler sits on the workspace root (bubble phase): the player's own keys (`timeline-player-shortcuts`) run
 *   first in its region and `preventDefault` what they take, so F/\ never fight Space/J/K/L.
 *
 * @module components/video-composer/editor/useVideoEditorShortcuts
 */

import { useCallback, useEffect, useState, type KeyboardEvent, type RefObject } from 'react';

import { pushEscapeLayer } from '@/lib/a11y/escape-layers';

import {
  isFromOtherSurface, isTextFieldTarget, videoEditorCommand, type VideoEditorCommand,
} from './video-editor-shortcuts';

const STAGE_FOCUS_LAYER_ID = 'video-editor-stage-focus';

export interface VideoEditorShortcutTargets {
  readonly playerRegion: RefObject<HTMLElement | null>;
  readonly inspectorRegion: RefObject<HTMLElement | null>;
  readonly toggleInspector: () => void;
  /** The ONE editor history (§3.27). */
  readonly undo: () => void;
  readonly redo: () => void;
}

export interface VideoEditorShortcuts {
  readonly stageFocus: boolean;
  readonly toggleStageFocus: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

export function useVideoEditorShortcuts(targets: VideoEditorShortcutTargets): VideoEditorShortcuts {
  const [stageFocus, setStageFocus] = useState(false);
  const toggleStageFocus = useCallback(() => setStageFocus((on) => !on), []);
  useStageFocusEscape(stageFocus, setStageFocus);
  const { playerRegion, inspectorRegion, toggleInspector, undo, redo } = targets;

  const run = useCallback(
    (command: VideoEditorCommand) => {
      switch (command.kind) {
        case 'toggle-stage-focus':
          return toggleStageFocus();
        case 'toggle-inspector':
          return toggleInspector();
        case 'focus-region':
          return (command.region === 'player' ? playerRegion : inspectorRegion).current?.focus();
        case 'undo':
          return undo();
        case 'redo':
          return redo();
      }
    },
    [toggleStageFocus, toggleInspector, playerRegion, inspectorRegion, undo, redo],
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.defaultPrevented) return;
      const command = videoEditorCommand({
        key: event.key,
        code: event.code,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        fromTextField: isTextFieldTarget(event.target),
        fromOtherSurface: isFromOtherSurface(event.currentTarget, event.target),
      });
      if (command === null) return;
      event.preventDefault();
      run(command);
    },
    [run],
  );

  return { stageFocus, toggleStageFocus, onKeyDown };
}

function useStageFocusEscape(stageFocus: boolean, setStageFocus: (on: boolean) => void): void {
  useEffect(() => {
    if (!stageFocus) return undefined;
    return pushEscapeLayer({ id: STAGE_FOCUS_LAYER_ID, onEscape: () => setStageFocus(false) });
  }, [stageFocus, setStageFocus]);
}
