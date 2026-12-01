/**
 * @fileoverview ADR-915 §47 · ADR-900 §3.8.1 — **το ΕΝΑ κουτί «Τι είναι και πώς το παίρνετε»**: επικεφαλίδα, ορισμός,
 *   προαιρετικά στοιχεία (εκδίδει · ισχύς · κόστος), αριθμημένα βήματα, ενέργειες.
 * @related OwnershipVerificationPanel.tsx (ΠΚΑ) · RegistryDocumentGuide.tsx (μόνιμες υποχρεώσεις — ΥΔΕ)
 * @module components/document-registry/DocumentGuideFrame
 *
 * 🔑 **Καθαρή παρουσίαση, καμία μετάφραση εδώ**: παίρνει έτοιμες λέξεις. Γι' αυτό μπορεί να το εισάγει **στατικά** το
 *    πάνελ ΠΚΑ χωρίς να σέρνει το namespace `document-registry` στο πρώτο καρέ της σελίδας (CHECK 3.34).
 * Semantic: `<section>` με επικεφαλίδα · στοιχεία σε `<dl>` · βήματα σε `<ol>` (η σειρά έχει νόημα).
 */

import React from 'react';

export interface DocumentGuideFact {
  readonly term: string;
  readonly value: React.ReactNode;
}

export interface DocumentGuideFrameProps {
  readonly heading: string;
  readonly whatIs: string;
  readonly stepsHeading: string;
  readonly steps: readonly { readonly key: string; readonly text: string }[];
  readonly facts?: readonly DocumentGuideFact[];
  /** Μετά τα βήματα: κουμπιά/σύνδεσμοι — ό,τι κάνει ο άνθρωπος. */
  readonly children?: React.ReactNode;
  /** `false` ⇒ χωρίς δικό του πλαίσιο (όταν ζει ήδη μέσα σε κάρτα). */
  readonly framed?: boolean;
}

function GuideFacts({ facts }: { readonly facts: readonly DocumentGuideFact[] }): React.ReactElement {
  return (
    <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
      {facts.map(({ term, value }) => (
        <React.Fragment key={term}>
          <dt className="text-muted-foreground">{term}</dt>
          <dd className="m-0 text-foreground">{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

export function DocumentGuideFrame(props: DocumentGuideFrameProps): React.ReactElement {
  const { heading, whatIs, stepsHeading, steps, facts = [], children, framed = true } = props;
  const headingId = React.useId();
  const frame = framed ? 'rounded-md border border-border p-3' : '';
  return (
    <section aria-labelledby={headingId} className={`flex flex-col gap-2 ${frame}`}>
      <h4 id={headingId} className="m-0 text-sm font-medium text-foreground">{heading}</h4>
      <p className="m-0 text-sm text-muted-foreground">{whatIs}</p>
      {facts.length > 0 && <GuideFacts facts={facts} />}
      <p className="m-0 text-sm text-muted-foreground">{stepsHeading}</p>
      {/* `flex` = το κενό το λέει ο γονέας (`gap-1`), όχι ο κανόνας πρόζας του κελύφους (shell-surface.css §4β). */}
      <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-sm text-muted-foreground">
        {steps.map(({ key, text }) => <li key={key}>{text}</li>)}
      </ol>
      {children}
    </section>
  );
}
