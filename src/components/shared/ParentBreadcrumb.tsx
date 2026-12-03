/**
 * @fileoverview **Ο δρόμος προς τον γονιό** — breadcrumb ενός επιπέδου πάνω από τον τίτλο μιας σελίδας λεπτομέρειας.
 * @related ADR-871 §10.8 · ADR-016 (οι δύο breadcrumbs της εφαρμογής) · CHECK 3.61 (σύνορο πλοήγησης)
 * @module components/shared/ParentBreadcrumb
 *
 * 🔑 **Σύνδεσμος, ΟΧΙ κουμπί με `router.push`**: ο σύνδεσμος ανοίγει σε νέα καρτέλα (Ctrl/μεσαίο κλικ), δείχνει τη
 * διεύθυνσή του στο hover και διαβάζεται από τον αναγνώστη οθόνης ως «σύνδεσμος» — το κουμπί δεν κάνει κανένα από τα τρία.
 *
 * 🔑 **Μοτίβο WAI-ARIA APG «Breadcrumb»**: `nav` με ετικέτα + διατεταγμένη λίστα. Η τρέχουσα σελίδα **δεν**
 * επαναλαμβάνεται εδώ — την ονομάζει ήδη το `h1` ακριβώς από κάτω (Material · GOV.UK: όχι δύο φορές ο ίδιος τίτλος).
 *
 * ⚠️ Τα κείμενα δίνονται **ήδη μεταφρασμένα**: κάθε σελίδα έχει δικό της namespace.
 */

import React from 'react';
import { ChevronLeft } from 'lucide-react';

import { Link } from '@/lib/workspace/navigation';
import type { WorkspaceHref } from '@/lib/workspace/route-worlds';

interface ParentBreadcrumbProps {
  /** Η σελίδα-γονιός (ο κατάλογος από τον οποίο κρέμεται η λεπτομέρεια). */
  readonly href: WorkspaceHref;
  /** Το όνομα του γονιού — το ίδιο με το σημείο της στήλης που ανάβει. */
  readonly label: string;
  /** Η ετικέτα του ορόσημου `nav` (πολλά `nav` στη σελίδα ⇒ κάθε ένα ονομάζεται). */
  readonly navLabel: string;
}

export function ParentBreadcrumb({ href, label, navLabel }: ParentBreadcrumbProps): React.ReactElement {
  return (
    <nav aria-label={navLabel}>
      <ol className="m-0 flex list-none p-0">
        <li>
          <Link
            href={href}
            className="inline-flex items-center gap-1 text-sm font-medium text-foreground underline underline-offset-4"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {label}
          </Link>
        </li>
      </ol>
    </nav>
  );
}
