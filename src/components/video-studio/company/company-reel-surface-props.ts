/**
 * @fileoverview Τα **props** του τεμπέλικου στούντιο «Reel εταιρείας» (ADR-961 · ADR-744 §27) — μόνο τύποι.
 * @module components/video-studio/company/company-reel-surface-props
 * @related ../video-studio-surfaces (το μητρώο) · ./CompanyReelDialog (το σώμα)
 *
 * ⚠️ **Γιατί χωριστό αρχείο**: ο γράφος της πύλης 3.34 μετρά και το `import type` ως ακμή· αν το μητρώο εισήγαγε τον τύπο
 *   από το σώμα, θα έσερνε όλο το στούντιο (μηχανή · player · `video-studio`) πίσω στο slice κάθε σελίδας επαφών.
 */

import type { Contact } from '@/types/contacts';

export interface CompanyReelDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Η επαφή της καρτέλας — η εταιρεία του χώρου. */
  readonly contact: Contact;
}
