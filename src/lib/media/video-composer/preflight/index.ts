/**
 * ADR-957 §3.18 — the one preflight (ADR-956 Δ17/Δ36).
 * Consumers import from `@/lib/media/video-composer`, never from this folder directly.
 */

export {
  captionPreflightIssues,
  videoPreflight,
  type VideoPreflightInput,
  type VideoPreflightIssue,
  type VideoPreflightIssueKind,
} from './video-preflight';
