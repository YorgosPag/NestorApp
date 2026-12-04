'use client';

/**
 * =============================================================================
 * VOICE MIC BUTTON — Reusable inline microphone button (ADR-342)
 * =============================================================================
 *
 * SSoT component for voice-to-text input fields across the application.
 * Wraps useVoiceInput and renders a small icon button with state feedback.
 *
 * States:
 *   idle       → Mic icon, click to start recording
 *   recording  → Pulsing red MicOff icon, click to stop
 *   transcribing/polishing → Spinner, disabled
 *   done       → Mic icon (ready for next recording)
 *   error      → Red mic icon, tooltip shows error message
 *
 * @module components/voice-input/VoiceMicButton
 * @enterprise ADR-342 - Voice Input Field SSoT
 */

import { cn } from '@/lib/utils';
import { Mic, MicOff, Loader2 } from 'lucide-react';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useVoiceInput } from '@/hooks/useVoiceInput';

// =============================================================================
// PROPS
// =============================================================================

interface VoiceMicButtonProps {
  onResult: (text: string) => void;
  disabled?: boolean;
  className?: string;
  skipPolish?: boolean;
}

// =============================================================================
// COMPONENT
// =============================================================================

export function VoiceMicButton({
  onResult,
  disabled = false,
  className,
  skipPolish = false,
}: VoiceMicButtonProps) {
  // ADR-960 Φ3 — οι ετικέτες ανήκουν στο component, όχι στο ημερολόγιο του CRM: ζουν στο `common`, ώστε κάθε οθόνη
  // που βάζει μικρόφωνο (και η `/offers/new` του ιδιώτη) να τις έχει χωρίς να φορτώνει ξένο namespace.
  const { t } = useTranslation(['common']);
  const { status, toggle, error } = useVoiceInput({ onResult, skipPolish });

  const isProcessing = status === 'transcribing' || status === 'polishing';
  const isRecording = status === 'recording';
  const isError = status === 'error';
  const isDisabled = disabled || isProcessing;

  const tooltipLabel = (() => {
    if (isError) {
      if (error === 'PERMISSION_DENIED') return t('common:voiceInput.errorPermission');
      return t('common:voiceInput.errorGeneric');
    }
    if (isRecording) return t('common:voiceInput.stopRecording');
    if (status === 'transcribing') return t('common:voiceInput.transcribing');
    if (status === 'polishing') return t('common:voiceInput.polishing');
    return t('common:voiceInput.startRecording');
  })();

  const icon = (() => {
    if (isProcessing) return <Loader2 className="h-4 w-4 animate-spin" />;
    if (isRecording) return <MicOff className="h-4 w-4" />;
    return <Mic className="h-4 w-4" />;
  })();

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggle}
            disabled={isDisabled}
            aria-label={tooltipLabel}
            className={cn(
              'h-7 w-7 shrink-0',
              isRecording && 'text-destructive animate-pulse',
              isError && 'text-destructive',
              className
            )}
          >
            {icon}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">
          {tooltipLabel}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
