'use client';

/**
 * @fileoverview **ΕΠΙΛΟΓΗ ΜΕ ΕΤΙΚΕΤΑ** — Radix Select (ADR-001) με `<Label>`, τυπωμένο στις δοσμένες τιμές.
 * @related ADR-884 §4.10 (εξήχθη από τη φόρμα ανεβάσματος του spatial-tour αντί για δεύτερο αντίγραφο)
 * @module components/shared/forms/LabeledSelect
 *
 * 🔑 **Το ΕΝΑ «ετικέτα + Radix Select πάνω σε λίστα επιλογών»** της εφαρμογής, για ελεγχόμενη κατάσταση: μετακόμισε από
 *    το `spatial-tour` στο `shared/forms` (2026-12-07, ADR-884) γιατί είναι γενικό.
 *    - Για επιλογή ως radio/checkbox σε φόρμα RHF: `FormOptionsField` (`form-field-primitives.tsx`) — **δεν** είναι Select.
 *    - Για «μία επιλογή από λίγες, όλες ορατές»: το Radio `ChoiceField` (`document-registry/IssuanceChoiceField`).
 *
 * 🔑 **Γενικό στο `T`**: η τιμή που επιστρέφει είναι **μία από τις δοσμένες** — ποτέ ανεπαλήθευτο string (κανένα `as`).
 * ⚠️ Καμία επιλογή `value=""` (το Radix το δεσμεύει — CHECK 3.48).
 * 🔑 **`value: null` + `placeholder`** (ADR-884 Φ2στ): «δεν διαλέχτηκε ακόμη» — ο τύπος χώρου δεν προεπιλέγεται σιωπηλά.
 *   Το `''` πηγαίνει μόνο στο **`Select`** (επαναφορά στο placeholder, όπως το τεκμηριώνει το Radix), ποτέ σε `SelectItem`.
 * 🔑 **`size`** (ADR-588 Φ3) = το token του `SelectTrigger` (`componentSizes.dropdown.trigger`), **όχι** νέες κλάσεις·
 *   στο `sm` (πυκνές καρτέλες χώρων) η ετικέτα γίνεται `text-xs` muted και η απόσταση ετικέτας/πεδίου `space-y-1.5`,
 *   ίδιες με το `LabeledInputField`.
 * 🔑 **`id`** προαιρετικό: χωρίς αυτό, `useId()` — η ετικέτα συνδέεται με το trigger **πάντα**, χωρίς βάρος στον καλούντα.
 */

import { useId } from 'react';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, type SelectTriggerProps } from '@/components/ui/select';
import { useSemanticColors } from '@/ui-adapters/react/useSemanticColors';
import { cn } from '@/lib/utils';
import type { SelectOption } from '@/lib/forms/select-options';

export function LabeledSelect<T extends string>(props: {
  readonly id?: string; readonly label: string; readonly value: T | null;
  readonly options: readonly SelectOption<T>[]; readonly onChange: (value: T) => void;
  readonly disabled?: boolean; readonly placeholder?: string; readonly size?: SelectTriggerProps['size'];
}) {
  const autoId = useId();
  const id = props.id ?? autoId;
  const colors = useSemanticColors();
  const choose = (raw: string) => {
    const option = props.options.find((candidate) => candidate.value === raw);
    if (option) props.onChange(option.value);
  };
  return (
    <section className={props.size === 'sm' ? 'space-y-1.5' : 'space-y-1'}>
      <Label htmlFor={id} className={cn(props.size === 'sm' && ['text-xs', colors.text.muted])}>{props.label}</Label>
      <Select value={props.value ?? ''} onValueChange={choose} disabled={props.disabled}>
        <SelectTrigger id={id} size={props.size}><SelectValue placeholder={props.placeholder} /></SelectTrigger>
        <SelectContent>
          {props.options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </section>
  );
}
