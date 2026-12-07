"use client"

import * as React from "react"
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group"
import { Circle } from "lucide-react"

import { cn } from "@/lib/utils"
import { useIconSizes } from "@/hooks/useIconSizes"
import { useBorderTokens } from "@/hooks/useBorderTokens"
// ☑️ ADR-770 §17: ρόλος χειριστηρίου επιλογής — ΠΟΤΕ `primary` (επιφάνεια, ≡ --card στο σκοτεινό)
import { COLOR_BRIDGE } from "@/design-system/color-bridge"
import '@/lib/design-system';

const control = COLOR_BRIDGE.selectionControl;

const RadioGroup = React.forwardRef<
  React.ComponentRef<typeof RadioGroupPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Root>
>(({ className, ...props }, ref) => {
  return (
    <RadioGroupPrimitive.Root
      className={cn("grid gap-2", className)}
      {...props}
      ref={ref}
    />
  )
})
RadioGroup.displayName = RadioGroupPrimitive.Root.displayName

const RadioGroupItem = React.forwardRef<
  React.ComponentRef<typeof RadioGroupPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item>
>(({ className, ...props }, ref) => {
  const iconSizes = useIconSizes();
  // ⚠️ `radiusClass`, ΟΧΙ `radius`: το `radius` είναι η **τιμή** του token (`'9999px'`) — μέσα στο `className` δεν
  // σημαίνει τίποτα, και το radio αποδιδόταν **τετράγωνο σαν checkbox** (ADR-777 §8.96.5).
  const { radiusClass } = useBorderTokens();

  return (
    <RadioGroupPrimitive.Item
      ref={ref}
      className={cn(
        `aspect-square ${iconSizes.sm} ${radiusClass.full} border ${control.outline} ${control.checkedOutline} ${control.indicator} ring-offset-background focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50`,
        className
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="flex items-center justify-center">
        <Circle className="h-2.5 w-2.5 fill-current text-current" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  )
})
RadioGroupItem.displayName = RadioGroupPrimitive.Item.displayName

/**
 * ADR-957 — the SAME Radix radio (`role="radio"`, `aria-checked`, roving tabindex, arrows) dressed as a CARD whose
 * content (a picture + the name) is the choice. Not a second radio: only the look differs from `RadioGroupItem`.
 * The accessible name comes from the content; a decorative picture inside carries `alt=""`.
 * Checked = a thicker accent border (ADR-770 §17 — the selection-control role, never `primary`) AND a dot in the
 * corner, so «which one?» is answered by shape too, not by colour alone.
 */
const RadioGroupCard = React.forwardRef<
  React.ComponentRef<typeof RadioGroupPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item>
>(({ className, children, ...props }, ref) => {
  const iconSizes = useIconSizes();
  const { radiusClass } = useBorderTokens();

  return (
    <RadioGroupPrimitive.Item
      ref={ref}
      className={cn(
        `relative flex flex-col items-stretch gap-1 overflow-hidden ${radiusClass.lg} border-2 ${control.outline} ${control.checkedOutline} bg-card p-1 text-left text-sm text-foreground ring-offset-background focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50`,
        className
      )}
      {...props}
    >
      {children}
      <RadioGroupPrimitive.Indicator
        className={`absolute right-2 top-2 flex items-center justify-center ${iconSizes.sm} ${radiusClass.full} ${control.fill} ${control.fillInk}`}
      >
        <Circle className="h-2 w-2 fill-current text-current" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  )
})
RadioGroupCard.displayName = "RadioGroupCard"

export { RadioGroup, RadioGroupItem, RadioGroupCard }
