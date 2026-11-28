/**
 * =============================================================================
 * 🏢 ENTERPRISE: Property Completion Breakdown (Collapsible Missing List)
 * =============================================================================
 *
 * Pure-render list component. Takes an already-computed
 * `CompletionAssessment` and displays the missing fields sorted by weight,
 * with click-to-jump buttons που scroll-άρουν στην card που αντιστοιχεί στο
 * field.
 *
 * **Click-to-jump mapping**: Static FIELD_KEY → card anchor ID. Cards add
 * `id="field-{anchor}"` in `PropertyFieldsDetailCards` + Row2. Media fields
 * (photos, floorplan) live σε άλλα tabs — V1 scroll silent no-op.
 *
 * @module features/property-details/components/PropertyCompletionBreakdown
 * @enterprise ADR-287 Batch 28 — Completion Meter
 */

'use client';

import React, { useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';
import { useSpacingTokens } from '@/hooks/useSpacingTokens';
import { useTypography } from '@/hooks/useTypography';
import { useBorderTokens } from '@/hooks/useBorderTokens';
import { useIconSizes } from '@/hooks/useIconSizes';
import { cn } from '@/lib/utils';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { gridPatterns } from '@/styles/design-tokens';
import type {
  CompletionAssessment,
  FieldKey,
} from '@/constants/property-completion';
import { completionFieldLabelKey } from '@/constants/field-completion-weights';

import { revealInScroll } from '@/lib/a11y/reveal-in-scroll';
// =============================================================================
// HIGHLIGHT — temporary ring-pulse on jump target (Google Material Design cue)
// =============================================================================

/** Ring width/offset and transition — static utilities (not color). */
const HIGHLIGHT_STATIC_CLASSES: readonly string[] = [
  'ring-4',
  'ring-offset-2',
  'ring-offset-background',
  'transition-shadow',
  'duration-300',
];
const HIGHLIGHT_DURATION_MS = 2400;

// =============================================================================
// FIELD → CARD ANCHOR MAPPING
// =============================================================================

/**
 * Maps each scorable field-key to a jump target. Two shapes supported:
 *   - `card:{anchorId}` → scroll to the element with matching `id=` in the
 *     current info tab (PropertyFieldsDetailCards + Row2 cards).
 *   - `tab:{tabValue}`  → activate the Radix Tabs trigger with that value
 *     (photos, videos, floor-plan, etc). Used για media fields που ζουν
 *     σε άλλο tab.
 *   - `null`            → no jump target (silent no-op; button disabled).
 */
const FIELD_TO_JUMP_TARGET: Record<FieldKey, string | null> = {
  type: null, // Lives in identity card — no anchor yet (V2 candidate)
  areaGross: null,
  areaNet: null,
  bedrooms: 'card:field-layout',
  bathrooms: 'card:field-layout',
  orientations: 'card:field-orientation',
  condition: 'card:field-condition-energy',
  energyClass: 'card:field-condition-energy',
  heatingType: 'card:field-systems',
  coolingType: 'card:field-systems',
  windowFrames: 'card:field-finishes',
  glazing: 'card:field-finishes',
  flooring: 'card:field-finishes',
  interiorFeatures: 'card:field-features',
  securityFeatures: 'card:field-features',
  floorplan: 'tab:floor-plan', // Dedicated floorplan tab
  photos: 'tab:photos', // Dedicated photos tab
  // ADR-842 §7.7.8 — η εταιρική καρτέλα τα δηλώνει `unanswerableFields` (βλ. `usePropertyCompletion`): εδώ δεν
  // εμφανίζονται ποτέ ως κενό, άρα δεν έχουν προορισμό.
  location: null,
  tour: null,
};

/**
 * Activate a Radix Tabs trigger by its `value`. Radix renders each trigger
 * with a generated id ending in `-trigger-{value}` — we locate it via
 * attribute-ends-with selector and dispatch a click. Falls back to no-op
 * if no matching trigger is found (e.g. tab disabled via config).
 */
function activateTab(tabValue: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const escaped = tabValue.replace(/"/g, '\\"');
  const trigger = document.querySelector<HTMLElement>(
    `[role="tab"][id$="-trigger-${escaped}"]`,
  );
  if (!trigger) return null;
  trigger.click();
  return trigger;
}

// =============================================================================
// PROPS
// =============================================================================

interface PropertyCompletionBreakdownProps {
  readonly assessment: CompletionAssessment;
}

// =============================================================================
// COMPONENT
// =============================================================================

export function PropertyCompletionBreakdown({
  assessment,
}: PropertyCompletionBreakdownProps) {
  const { t } = useTranslation(['properties']);
  const colors = useSemanticColors();
  const spacing = useSpacingTokens();
  const typography = useTypography();
  const { radiusClass } = useBorderTokens();
  const iconSizes = useIconSizes();

  // Semantic ring color via SSoT — no hardcoded tailwind color class.
  const highlightClasses = React.useMemo(
    () => [...HIGHLIGHT_STATIC_CLASSES, colors.ring.warning],
    [colors.ring.warning],
  );

  // Track active highlight so consecutive clicks clear the previous target
  // before applying the new one (no orphan rings if user clicks quickly).
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightElementRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimeoutRef.current) {
        clearTimeout(highlightTimeoutRef.current);
      }
      if (highlightElementRef.current) {
        highlightElementRef.current.classList.remove(...highlightClasses);
      }
    };
  }, []);

  const missingEntries = assessment.breakdown
    .filter((b) => b.status === 'missing' || b.status === 'partial')
    .slice()
    .sort((a, b) => b.weight - a.weight);

  if (missingEntries.length === 0) {
    return (
      <p className={cn(typography.label.simple, 'italic', colors.text.muted)}>
        {t('completion.breakdown.allComplete')}
      </p>
    );
  }

  const clearPreviousHighlight = () => {
    if (highlightTimeoutRef.current) {
      clearTimeout(highlightTimeoutRef.current);
      highlightTimeoutRef.current = null;
    }
    if (highlightElementRef.current) {
      highlightElementRef.current.classList.remove(...highlightClasses);
      highlightElementRef.current = null;
    }
  };

  const handleJump = (fieldKey: FieldKey) => {
    const target = FIELD_TO_JUMP_TARGET[fieldKey];
    if (!target || typeof document === 'undefined') return;

    clearPreviousHighlight();

    // Tab jump — activate the Radix Tabs trigger, then highlight it briefly.
    if (target.startsWith('tab:')) {
      const tabValue = target.slice('tab:'.length);
      const trigger = activateTab(tabValue);
      if (!trigger) return;
      trigger.classList.add(...highlightClasses);
      highlightElementRef.current = trigger;
      highlightTimeoutRef.current = setTimeout(() => {
        trigger.classList.remove(...highlightClasses);
        highlightElementRef.current = null;
        highlightTimeoutRef.current = null;
      }, HIGHLIGHT_DURATION_MS);
      return;
    }

    // Card jump — scroll to the card anchor in the info tab + pulse ring.
    if (target.startsWith('card:')) {
      const anchorId = target.slice('card:'.length);
      const element = document.getElementById(anchorId);
      if (!(element instanceof HTMLElement)) return;

      revealInScroll(element, { urgency: 'requested', block: 'center' });
      element.classList.add(...highlightClasses);
      element.focus({ preventScroll: true });

      highlightElementRef.current = element;
      highlightTimeoutRef.current = setTimeout(() => {
        element.classList.remove(...highlightClasses);
        highlightElementRef.current = null;
        highlightTimeoutRef.current = null;
      }, HIGHLIGHT_DURATION_MS);
    }
  };

  return (
    <div className={cn('w-full', spacing.spaceBetween.sm)}>
      <p className={cn(typography.card.titleCompact, colors.text.secondary)}>
        {t('completion.breakdown.heading')}
      </p>
      <ul
        className={cn(
          'grid w-full',
          gridPatterns.cards.tile,
          spacing.gap.sm,
        )}
      >
        {missingEntries.map(({ fieldKey, weight, critical, status }) => {
          const target = FIELD_TO_JUMP_TARGET[fieldKey];
          const weightLabelKey = resolveWeightLabelKey(weight);
          return (
            <li key={fieldKey} className="w-full">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!target}
                onClick={() => handleJump(fieldKey)}
                className={cn(
                  // `h-auto py-0`: collapse button height to intrinsic text
                  // line-height so vertical gap between heading baseline and
                  // first-row text is exactly `spaceBetween.sm` (8px). Any
                  // non-zero internal padding compounds with the 8px margin
                  // and looks larger than 8px to the user.
                  'w-full justify-between h-auto min-h-0',
                  typography.body.sm,
                  spacing.padding.x.sm,
                  spacing.padding.y.none,
                )}
              >
                <span className={cn('flex items-center min-w-0', spacing.gap.sm)}>
                  <span
                    className={cn(
                      'inline-block h-2 w-2 shrink-0',
                      radiusClass.full,
                      status === 'partial'
                        ? colors.bg.warning
                        : critical
                          ? colors.bg.error
                          : colors.bg.muted,
                    )}
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {t(completionFieldLabelKey(fieldKey, assessment.propertyType))}
                  </span>
                </span>
                <span
                  className={cn(
                    'flex items-center shrink-0',
                    spacing.gap.sm,
                    colors.text.muted,
                  )}
                >
                  <span className={cn(typography.label.simple, 'uppercase tracking-wide')}>
                    {t(`completion.breakdown.${weightLabelKey}`)}
                  </span>
                  {target && <ChevronRight className={iconSizes.xs} />}
                </span>
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function resolveWeightLabelKey(weight: number): 'weightCritical' | 'weightNormal' | 'weightOptional' {
  if (weight >= 2) return 'weightCritical';
  if (weight >= 1) return 'weightNormal';
  return 'weightOptional';
}
