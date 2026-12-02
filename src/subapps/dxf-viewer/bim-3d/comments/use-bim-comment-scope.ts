'use client';

/**
 * ADR-957 §3.4 — το ΕΝΑ πλαίσιο των σχολίων BIM: ποιος γράφει, σε ποια εταιρεία, σε ποιο έργο.
 * Το έργο = το έργο του **ανοιχτού εγγράφου** (`useActiveProjectScope`), όχι η επιλογή του διαλόγου.
 * Κοινό για τη λίστα (`CommentListPanel`) και την καρτέλα ιδιοτήτων (`BimCommentsTab`) — CHECK 3.28.
 */

import { useAuth } from '@/auth/hooks/useAuth';
import { useActiveProjectScope } from '../../systems/levels/hooks/useActiveProjectScope';

export function useBimCommentScope() {
  const { user } = useAuth();
  const projectId = useActiveProjectScope().projectId ?? '';
  const companyId = user?.companyId ?? '';
  return { user, projectId, companyId } as const;
}
