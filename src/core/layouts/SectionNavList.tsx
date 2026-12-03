'use client';

/**
 * @fileoverview **Η λίστα ενοτήτων μιας σελίδας list-detail** — κάθετη, με **ζωντανή σύνοψη** και **μετρητή** σε κάθε
 * στοιχείο, ώστε τίποτα κρίσιμο να μη μένει κρυμμένο πίσω από μια ενότητα που δεν άνοιξε.
 * @related ADR-946 · `SectionListDetail` (οικοδεσπότης) · ADR-959 §6 (`DraftFormShell`: τα βήματα της δημιουργίας στο
 *   desktop) · `components/ui/badge`
 * @module core/layouts/SectionNavList
 *
 * 🔑 **Γιατί όχι οι καρτέλες του έργου** (`base-tabs` · `tabs-rail` · `UniversalTabsRenderer`): όλες είναι **οριζόντιες**
 *   και το μόνο «σήμα» τους είναι ένα boolean `warningDot`. Η αντίρρηση του NN/g για τις καρτέλες (*«critical content in a
 *   non-default tab is missed»*) απαντιέται μόνο αν το στοιχείο λίστας **λέει** τι έχει μέσα — γραμμή σύνοψης + αριθμός.
 * 🔑 Στο κινητό τα ίδια στοιχεία είναι **κάρτες** με βέλος (drill-down)· από τη βαθμίδα `pane-split` (διαθέσιμος χώρος, `constants/pane-tiers`) και πάνω, λίστα πλοήγησης δίπλα στην
 *   ενότητα. Ένα component, γεωμετρία μόνο με CSS — σωστό από το πρώτο καρέ.
 */

import { useId } from 'react';
import { ChevronRight } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { StepGlyph, type StepRailStatus } from '@/components/ui/step-rail';
import { cn } from '@/lib/utils';

/** Ένα στοιχείο της λίστας ενοτήτων. Τα κείμενα έρχονται **μεταφρασμένα** από τον καταναλωτή. */
export interface SectionEntry {
  readonly id: string;
  readonly label: string;
  /** Μία γραμμή: τι υπάρχει μέσα **τώρα** (ζωντανή σύνοψη), όχι περιγραφή της ενότητας. */
  readonly summary?: string;
  /** Μετρητής δίπλα στην ετικέτα· `0`/απών ⇒ τίποτα. */
  readonly count?: number;
  /** Ο μετρητής ζητά προσοχή (π.χ. κάτι λήγει) ⇒ χρώμα προειδοποίησης. */
  readonly attention?: boolean;
  /**
   * Σήμα προσοχής **χωρίς** μετρητή (π.χ. «Λείπει κρίσιμο»): ορατή λέξη, όχι μόνο χρώμα (ADR-771 — κανάλι κατάστασης
   * που διαβάζεται χωρίς χρώμα). Αγνοείται όταν υπάρχει μετρητής.
   */
  readonly attentionLabel?: string;
  /**
   * Η ομάδα του στοιχείου (μεταφρασμένη ετικέτα). **Διαδοχικά** στοιχεία με την ίδια ομάδα αποδίδονται κάτω από μία
   * επικεφαλίδα (ADR-946 §3.4)· απούσα ⇒ στοιχείο χωρίς επικεφαλίδα, όπως πριν.
   */
  readonly group?: string;
  /**
   * ADR-959 §6 — **το στοιχείο είναι βήμα οδηγού**: σήμα κατάστασης (✓ · ⚠ · αριθμός, το **ίδιο** `StepGlyph` με τη
   * ράγα) στην αρχή της γραμμής + κείμενο κατάστασης για τον αναγνώστη οθόνης, και `aria-current="step"`. Ίδια λίστα
   * με τη σελίδα της οντότητας ⇒ ο άνθρωπος βλέπει το ίδιο σχήμα πριν και μετά την καταχώρηση.
   */
  readonly step?: SectionStep;
}

/** Η κατάσταση ενός βήματος οδηγού μέσα στη λίστα. Το κείμενο έρχεται μεταφρασμένο. */
export interface SectionStep {
  /** Μηδενική αρίθμηση — ο αριθμός που δείχνει το σήμα είναι `index + 1`. */
  readonly index: number;
  readonly status: StepRailStatus;
  readonly statusLabel: string;
}

/** Ένα κομμάτι της λίστας: διαδοχικά στοιχεία της ίδιας ομάδας. */
interface SectionGroup {
  readonly label: string | undefined;
  readonly entries: readonly SectionEntry[];
}

/** Διαδοχικά στοιχεία ίδιας ομάδας ⇒ ένα κομμάτι. Η σειρά του μητρώου μένει ακριβώς η σειρά της οθόνης. */
function groupsOf(sections: readonly SectionEntry[]): readonly SectionGroup[] {
  const groups: { label: string | undefined; entries: SectionEntry[] }[] = [];
  for (const entry of sections) {
    const last = groups[groups.length - 1];
    if (last !== undefined && last.label === entry.group) last.entries.push(entry);
    else groups.push({ label: entry.group, entries: [entry] });
  }
  return groups;
}

interface SectionNavListProps {
  readonly sections: readonly SectionEntry[];
  /** Η ενότητα που φαίνεται· `null` ⇒ καμία (κινητό, οθόνη λίστας). */
  readonly currentId: string | null;
  readonly onSelect: (sectionId: string) => void;
  readonly ariaLabel: string;
  readonly className?: string;
}

const ITEM = cn(
  'flex min-h-11 w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors',
  'bg-card hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
  'pane-split:border-transparent pane-split:bg-transparent pane-split:px-3 pane-split:py-2',
);
const CURRENT = 'pane-split:border-border pane-split:bg-accent';

function SectionNavItem({
  entry,
  current,
  onSelect,
}: {
  readonly entry: SectionEntry;
  readonly current: boolean;
  readonly onSelect: (sectionId: string) => void;
}) {
  const showCount = entry.count !== undefined && entry.count > 0;
  return (
    <button
      type="button"
      aria-current={current ? (entry.step === undefined ? 'true' : 'step') : undefined}
      onClick={() => onSelect(entry.id)}
      className={cn(ITEM, current && CURRENT)}
    >
      {entry.step !== undefined && <StepGlyph index={entry.step.index} status={entry.step.status} />}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate font-medium text-foreground">{entry.label}</span>
          {showCount && (
            <Badge variant={entry.attention ? 'warning' : 'secondary'} className="shrink-0 tabular-nums">
              {entry.count}
            </Badge>
          )}
          {!showCount && entry.attentionLabel !== undefined && (
            <Badge variant="warning" className="shrink-0">
              {entry.attentionLabel}
            </Badge>
          )}
        </span>
        {entry.summary !== undefined && <span className="text-sm text-muted-foreground">{entry.summary}</span>}
        {entry.step !== undefined && <span className="sr-only">{entry.step.statusLabel}</span>}
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground pane-split:hidden" />
    </button>
  );
}

function SectionNavEntries({
  entries,
  currentId,
  onSelect,
  labelledBy,
}: {
  readonly entries: readonly SectionEntry[];
  readonly currentId: string | null;
  readonly onSelect: (sectionId: string) => void;
  readonly labelledBy?: string;
}) {
  return (
    <ul aria-labelledby={labelledBy} className="flex flex-col gap-2 pane-split:gap-1">
      {entries.map((entry) => (
        <li key={entry.id}>
          <SectionNavItem entry={entry} current={entry.id === currentId} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}

/** Κομμάτι με επικεφαλίδα: η λίστα του ονομάζεται από αυτήν (`aria-labelledby`), όχι από δεύτερο κείμενο. */
function SectionNavGroup({
  group,
  currentId,
  onSelect,
}: {
  readonly group: SectionGroup;
  readonly currentId: string | null;
  readonly onSelect: (sectionId: string) => void;
}) {
  const headingId = useId();
  if (group.label === undefined) {
    return <SectionNavEntries entries={group.entries} currentId={currentId} onSelect={onSelect} />;
  }
  return (
    <section className="flex flex-col gap-2 pane-split:gap-1">
      <h2 id={headingId} className="m-0 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {group.label}
      </h2>
      <SectionNavEntries entries={group.entries} currentId={currentId} onSelect={onSelect} labelledBy={headingId} />
    </section>
  );
}

export function SectionNavList({ sections, currentId, onSelect, ariaLabel, className }: SectionNavListProps) {
  const groups = groupsOf(sections);
  return (
    // `space-y-*`, όχι `flex gap-*`: ο οικοδεσπότης δίνει `hidden pane-split:block` (drill-down) — το κενό μένει και σε `block`.
    <nav aria-label={ariaLabel} className={cn('space-y-4', className)}>
      {groups.map((group, index) => (
        <SectionNavGroup
          key={group.label ?? `ungrouped-${index}`}
          group={group}
          currentId={currentId}
          onSelect={onSelect}
        />
      ))}
    </nav>
  );
}
