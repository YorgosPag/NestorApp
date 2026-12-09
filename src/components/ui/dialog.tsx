"use client"

import { COMMON_NAMESPACES } from '@/i18n/namespace-bundles';
import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from "@/lib/utils"
import { HOVER_COLOR_EFFECTS } from '@/components/ui/effects'
import { useIconSizes } from '@/hooks/useIconSizes'
import { useBorderTokens } from '@/hooks/useBorderTokens'
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors'
import { useTranslation } from '@/i18n/hooks/useTranslation'
// ADR-711 — modal keyboard ownership + focus restore. ΕΝΑ σημείο για 170 αρχεία.
import { ModalKeyboardScope } from '@/lib/a11y/use-modal-keyboard-scope'
import { OutsideDetailsSheet } from '@/core/layouts/details-sheet-actions'
import { useDialogFocusRestore } from '@/lib/a11y/use-dialog-focus-restore'
// ADR-364 §10.15 — δήλωση Κ3 ιδιοκτησίας Esc. ΕΝΑ module για όλα τα Radix wrappers.
import { withRadixEscapeOwner } from '@/components/ui/radix-escape-ownership'
import '@/lib/design-system';

// =============================================================================
// CVA Size Variants for DialogContent (ADR-241 composition refactor)
// =============================================================================
const dialogContentVariants = cva('', {
  variants: {
    size: {
      sm: 'max-w-sm',
      default: 'max-w-lg',
      lg: 'max-w-2xl',
      xl: 'max-w-4xl',
      '2xl': 'max-w-7xl',
      fullscreen: 'max-w-[95vw] w-[95vw] h-[90vh]',
    },
  },
  defaultVariants: { size: 'default' },
})

export type DialogContentSize = NonNullable<VariantProps<typeof dialogContentVariants>['size']>

const Dialog = DialogPrimitive.Root

const DialogTrigger = DialogPrimitive.Trigger

const DialogPortal = DialogPrimitive.Portal

const DialogClose = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Close>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Close>
>(({ className, ...props }, ref) => {
  const iconSizes = useIconSizes();
  const { radius } = useBorderTokens();
  const { t } = useTranslation(COMMON_NAMESPACES);

  return (
    <DialogPrimitive.Close
      ref={ref}
      className={cn(
        `absolute right-4 top-4 ${radius.sm} opacity-70 ring-offset-background transition-opacity ${HOVER_COLOR_EFFECTS.FADE_IN} focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground`,
        className
      )}
      {...props}
    >
      <X className={iconSizes.sm} />
      <span className="sr-only">{t('buttons.close')}</span>
    </DialogPrimitive.Close>
  );
})
DialogClose.displayName = DialogPrimitive.Close.displayName

const DialogOverlay = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-[var(--z-index-transient-stack)] bg-black/80 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

interface DialogContentProps extends
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
  VariantProps<typeof dialogContentVariants> {
  /** Hide the default close button (useful when providing custom close UI) */
  hideCloseButton?: boolean;
  /**
   * `false` ⇒ το κλικ/εστίαση **έξω** από τον διάλογο ΔΕΝ τον κλείνει (ADR-912 §12.12). Για διαλόγους φόρμας: ένα αδέξιο
   * κλικ στο σκοτεινό φόντο δεν πρέπει να σβήνει ό,τι γράφτηκε. Το Esc · ✕ · «Ακύρωση» περνούν όλα από το `onOpenChange`
   * του `Dialog`, όπου ο καλών ρωτά πριν χαθούν αλλαγές (`guardDiscard`). Προεπιλογή `true` (συμπεριφορά Radix).
   */
  dismissOnOutsideInteraction?: boolean;
}

/**
 * ⚠️ A panel that must stay open WHILE the user works on what is behind it (a report whose rows
 * drive the canvas, an inspector beside a drawing) is **not a dialog** — do not try to make this
 * one behave like one. Even with `modal={false}` a Radix dialog dismisses on the first outside
 * click, i.e. the moment you touch the very thing it is talking about. Use `FloatingPanel`
 * (`@/components/ui/floating`): draggable, no backdrop, no outside-click dismissal.
 * Precedents: `ClashReportPanel` (ADR-435), the topography QA panel (ADR-650 M5α.2).
 */
const DialogContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(({ className, children, hideCloseButton = false, dismissOnOutsideInteraction = true, size, onOpenAutoFocus, onCloseAutoFocus, onEscapeKeyDown, onInteractOutside, ...props }, ref) => {
  const { quick } = useBorderTokens();
  const colors = useSemanticColors();
  // ADR-711 Ε2 — ο Radix επαναφέρει το focus ΜΟΝΟ στον <DialogTrigger>· 161/170 αρχεία
  // δεν έχουν trigger, οπότε το focus κατέληγε στο <body>.
  const autoFocusHandlers = useDialogFocusRestore({ onOpenAutoFocus, onCloseAutoFocus });

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        // 🔑 `max-h` + `overflow-y-auto` ΣΤΗ ΒΑΣΗ (ADR-912 §9): ο διάλογος είναι `fixed` και κεντραρισμένος, άρα ό,τι
        //    ξεπερνά το ύψος της οθόνης κόβεται πάνω ΚΑΙ κάτω και δεν κυλά ποτέ — στα 390px η φόρμα φάσης έχανε τίτλο
        //    και κουμπιά. Ήταν opt-in (`DIALOG_HEIGHT`/`DIALOG_SCROLL`) και το δήλωναν 22 από τις 160 χρήσεις.
        //    `dvh`, όχι `vh`: στο κινητό το `vh` μετρά και το ύψος πίσω από τη γραμμή διεύθυνσης. Όποιος θέλει άλλο
        //    ύψος ή δική του εσωτερική κύλιση το δηλώνει στο `className` — το `cn` κρατά το δικό του.
        className={cn(
          `fixed left-[50%] top-[50%] z-[var(--z-index-transient-stack)] grid max-h-[calc(100dvh-2rem)] w-full translate-x-[-50%] translate-y-[-50%] gap-4 overflow-y-auto ${quick.card} ${colors.bg.primary} p-6 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]`,
          dialogContentVariants({ size }),
          // ADR-915 §29.1 — το «×» είναι `absolute right-4 top-4`: χωρίς χώρο, κάθε μακρύς τίτλος περνούσε ΚΑΤΩ του
          //    (μετρημένο σε browser, «Ανάθεση έκδοσης: Πιστοποιητικό…»). Ο χώρος δεσμεύεται μόνο όταν το «×» υπάρχει.
          !hideCloseButton && '[&_[data-dialog-header]]:pr-8',
          className
        )}
        {...props}
        {...autoFocusHandlers}
        onInteractOutside={(event) => {
          onInteractOutside?.(event);
          if (!dismissOnOutsideInteraction) event.preventDefault();
        }}
        // ADR-364 §10.15 — δήλωση Κ3: ο Radix κατέχει νόμιμα το Esc εδώ. Χωρίς αυτήν, ΚΑΘΕ
        // διάλογος της εφαρμογής τυπώνει SHADOW-OWNER σε dev (μετρημένο, όχι συναγόμενο).
        onEscapeKeyDown={withRadixEscapeOwner('ui/dialog-content', onEscapeKeyDown)}
      >
        {/* ADR-711 Ε1/Ε4 — μέσα στο Content, ώστε mount === «ανοιχτό». Πιο ψηλά θα
            κρατούσε το scope μόνιμα πατημένο (η συνάρτηση του DialogContent τρέχει
            και με open={false}). */}
        <ModalKeyboardScope />
        {/* ADR-912 §12.7 — διάλογος που ανοίγει από το φύλλο κινητού δεν στέλνει τις ενέργειές του στην μπάρα από κάτω. */}
        <OutsideDetailsSheet>{children}</OutsideDetailsSheet>
        {!hideCloseButton && <DialogClose />}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
})
DialogContent.displayName = DialogPrimitive.Content.displayName

const DialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-dialog-header=""
    className={cn(
      "flex flex-col space-y-1.5 text-center sm:text-left",
      className
    )}
    {...props}
  />
)
DialogHeader.displayName = "DialogHeader"

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2",
      className
    )}
    {...props}
  />
)
DialogFooter.displayName = "DialogFooter"

const DialogTitle = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn(
      "text-lg font-semibold leading-none tracking-tight",
      className
    )}
    {...props}
  />
))
DialogTitle.displayName = DialogPrimitive.Title.displayName

const DialogDescription = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
))
DialogDescription.displayName = DialogPrimitive.Description.displayName

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
}
export type { DialogContentProps }