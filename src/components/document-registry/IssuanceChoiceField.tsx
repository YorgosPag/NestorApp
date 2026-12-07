'use client';

/**
 * @fileoverview ADR-915 §27 · §42 — **μία επιλογή από λίγες**, όλες ορατές, μέσα σε `<fieldset>/<legend>` (δόγμα
 *   `BrokeredMandateFields`: Radio, όχι Select, για 2–4 επιλογές). Κοινό για τις φόρμες του γραφείου και τη φόρμα
 *   προσφοράς της σελίδας-συνδέσμου.
 * @module components/document-registry/IssuanceChoiceField
 */

import React, { useId } from 'react';

import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupCard, RadioGroupItem } from '@/components/ui/radio-group';
import { isOneOf } from '@/lib/type-guards';

export interface ChoiceFieldProps<V extends string> {
  readonly legend: string;
  readonly options: readonly V[];
  readonly value: V | null;
  readonly onChange: (value: V) => void;
  readonly labelOf: (value: V) => string;
  readonly disabled?: boolean;
  /**
   * ADR-957 — a picture of each choice (e.g. a thumbnail of what it produces). Given ⇒ the options become CARDS
   * (`RadioGroupCard`, the same Radix radio); the picture is decorative (`alt=""`), the label names the card.
   * Absent ⇒ exactly the DOM this field always rendered.
   */
  readonly visualOf?: (value: V) => React.ReactNode;
}

export function ChoiceField<V extends string>({ legend, options, value, onChange, labelOf, disabled = false, visualOf }: ChoiceFieldProps<V>): React.ReactElement {
  const legendId = useId();
  const select = (next: string) => { if (isOneOf(options, next)) onChange(next); };
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0" aria-labelledby={legendId} disabled={disabled}>
      <legend id={legendId} className="mb-1 text-sm font-medium text-foreground">{legend}</legend>
      {visualOf ? (
        <RadioGroup value={value ?? ''} onValueChange={select} className="grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]">
          {options.map((option) => (
            <RadioGroupCard key={option} value={option}>
              {visualOf(option)}
              <span className="px-1 pb-1">{labelOf(option)}</span>
            </RadioGroupCard>
          ))}
        </RadioGroup>
      ) : (
        <RadioGroup value={value ?? ''} onValueChange={select}>
          {options.map((option) => (
            <Label key={option} className="flex items-center gap-2 text-sm font-normal">
              <RadioGroupItem value={option} />
              <span>{labelOf(option)}</span>
            </Label>
          ))}
        </RadioGroup>
      )}
    </fieldset>
  );
}
