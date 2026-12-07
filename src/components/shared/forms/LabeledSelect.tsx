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
 */

import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export interface SelectOption<T extends string> { readonly value: T; readonly label: string }

export function LabeledSelect<T extends string>(props: {
  readonly id: string; readonly label: string; readonly value: T | null;
  readonly options: readonly SelectOption<T>[]; readonly onChange: (value: T) => void;
  readonly disabled?: boolean; readonly placeholder?: string;
}) {
  const choose = (raw: string) => {
    const option = props.options.find((candidate) => candidate.value === raw);
    if (option) props.onChange(option.value);
  };
  return (
    <section className="space-y-1">
      <Label htmlFor={props.id}>{props.label}</Label>
      <Select value={props.value ?? ''} onValueChange={choose} disabled={props.disabled}>
        <SelectTrigger id={props.id}><SelectValue placeholder={props.placeholder} /></SelectTrigger>
        <SelectContent>
          {props.options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </section>
  );
}
