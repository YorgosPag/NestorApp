/**
 * @fileoverview 🧭 **Η λίστα ελλείψεων οδηγεί** — κάθε έλλειψη με θέση γίνεται κουμπί προς αυτήν (ADR-959 §4.3,
 * GOV.UK «Error summary»)· χωρίς `locate`, όλα μένουν κείμενο όπως πριν (οι άλλες τρεις φόρμες αμετάβλητες).
 * @related components/shared/forms/FormIssues.tsx
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { FormIssues } from '../FormIssues';

const text = (slot: string): string => `txt:${slot}`;
const VALIDATION = {
  kind: 'incomplete',
  blockers: ['identity-anonymous'],
  violations: ['title-missing'],
  malformed: ['areaSqm'],
} as const;

describe('ADR-959 §4.3 — FormIssues', () => {
  it('Λ1 — χωρίς `locate`: όλα κείμενο, κανένα κουμπί (συμπεριφορά των άλλων φορμών)', () => {
    render(<FormIssues validation={VALIDATION} text={text} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByText('txt:title-missing')).toBeTruthy();
    expect(screen.getByText('areaSqm')).toBeTruthy();
  });

  it('🔴 Λ2 — με `locate`: όσες έχουν θέση γίνονται κουμπιά που πηγαίνουν ΕΚΕΙ· οι υπόλοιπες μένουν κείμενο', () => {
    const went: string[] = [];
    const locate = (issue: string) => (issue === 'identity-anonymous' ? null : () => went.push(issue));
    render(<FormIssues validation={VALIDATION} text={text} locate={locate} />);

    expect(screen.getAllByRole('button')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'txt:title-missing' }));
    fireEvent.click(screen.getByRole('button', { name: 'areaSqm' }));
    expect(went).toEqual(['title-missing', 'areaSqm']);
    expect(screen.queryByRole('button', { name: 'txt:identity-anonymous' })).toBeNull();
  });

  it('Λ3 — έτοιμη φόρμα ⇒ τίποτα', () => {
    const { container } = render(<FormIssues validation={{ kind: 'ready', draft: {} }} text={text} />);
    expect(container.innerHTML).toBe('');
  });
});
