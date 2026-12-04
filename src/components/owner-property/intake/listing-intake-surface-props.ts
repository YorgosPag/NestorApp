/**
 * @fileoverview Τα **props** της τεμπέλικης πρότασης «Τι βρήκαμε» (ADR-960 Φ3 · ADR-744 §27) — μόνο τύποι.
 * @module components/owner-property/intake/listing-intake-surface-props
 * @related ./listing-intake-surfaces (το μητρώο) · ./ListingIntakeReview (το σώμα)
 *
 * ⚠️ **Γιατί χωριστό αρχείο**: ο γράφος της πύλης 3.34 μετρά και το `import type` ως ακμή· αν το μητρώο εισήγαγε τον τύπο
 *   από το σώμα, θα έσερνε όλη την πρόταση (γραμμές · κείμενα) πίσω στο slice της πρώτης φόρτωσης της φόρμας.
 */

import type { LocateFormIssue } from '@/components/shared/forms/FormIssues';
import type { ListingIntakeProposal } from '@/lib/owner-property/listing-intake-proposal';

import type { ListingIntake } from './useListingIntake';

export interface ListingIntakeReviewProps {
  readonly intake: ListingIntake;
  readonly proposal: ListingIntakeProposal;
  readonly propertyType: string;
  readonly locate: LocateFormIssue | undefined;
}
