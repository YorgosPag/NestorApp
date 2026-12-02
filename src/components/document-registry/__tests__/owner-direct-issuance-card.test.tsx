/**
 * @fileoverview ADR-945 §8.4 Φ3α — **η απευθείας ανάθεση του ιδιώτη στην κάρτα της μόνιμης υποχρέωσης**, όπως τη βλέπει ο
 *   άνθρωπος: πότε υπάρχει κουμπί ανάθεσης · ότι «Σειρά σας» έρχεται ΠΑΝΤΑ με κουμπί · ότι η απόφαση ταξιδεύει με την
 *   αναθεώρηση που είδε · ότι ο κωδικός §29 εμφανίζεται μία φορά και επιβιώνει την αλλαγή μορφής της κάρτας.
 *
 * 🔴 **Διαβάζει ΑΠΟΔΟΣΗ**: αληθινά `OwnerDirectIssuanceSlot` · `OwnerDirectIssuanceCard` · `IssuedAccessCode` · διάλογοι.
 *    Ψεύτικα μόνο: η φόρμα (έχει δική της ευθύνη — εδώ αρκεί ότι «εκδίδει» κωδικό), η μετάφραση και η τεμπέλικη επιφάνεια
 *    (σύγχρονη, `registry-surfaces-sync.ts`). Όλα τα δεδομένα συνθετικά.
 */

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import { OwnerDirectIssuanceSlot } from '../OwnerDirectIssuanceSlot';
import { OwnerDirectIssuanceProvider, type OwnerDirectIssuanceActions } from '../owner-direct-issuance-context';
import { OWNER_DIRECT_KEYS } from '../owner-direct-labels';
import { OWNER_BALL_KEYS } from '@/components/owner-property/owner-issuance-labels';
import { ownerSelfDecision } from '@/lib/document-validity/issuance-actor';
import { reduceIssuance, type IssuanceAction, type IssuanceAssignmentRecord } from '@/lib/document-validity/issuance-assignment';
import type { OwnerDirectIssuanceView } from '@/lib/document-validity/issuance-owner-direct-request';
import type { UpkeepDecision } from '@/lib/document-validity/property-upkeep';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
  }),
}));
jest.mock('@/components/document-registry/registry-surfaces', () => jest.requireActual('./registry-surfaces-sync'));
jest.mock('@/components/document-registry/OwnerDirectAssignForm', () => ({
  OwnerDirectAssignForm: ({ onIssued }: { onIssued: (issued: { code: string; recipientName: string }) => void }) => (
    <button type="button" onClick={() => onIssued({ code: '123456', recipientName: 'Ηλεκτρολόγος Συνθετικός' })}>issue</button>
  ),
}));

const YDE = 'electrical-installation' as const;
const ACTOR = { kind: 'office', uid: 'uid_agent', nowIso: '2026-10-10T09:00:00.000Z' } as const;
const PROPOSE: IssuanceAction = { kind: 'propose', professional: { kind: 'contact', contactId: 'cont_pro' }, credential: { qualification: 'electrical-installer', registryNumber: null } };
const NOTIFY: IssuanceAction = { kind: 'notify', channel: 'phone', invitationId: null, note: null, verification: null };
const QUOTE: IssuanceAction = {
  kind: 'quote',
  terms: { basis: 'firm', amountMinor: 10_000, vatRatePercent: 24, vatIncluded: false, validUntil: '2026-12-31', scope: ['issuance'], note: null, deliveryBusinessDays: 5, advance: null },
};

function recordOf(actions: readonly IssuanceAction[]): IssuanceAssignmentRecord {
  return actions.reduce<IssuanceAssignmentRecord | null>((record, action) => {
    const reduced = reduceIssuance(YDE, record, null, action, ACTOR);
    if (!reduced.ok) throw new Error(reduced.refusal);
    return reduced.record;
  }, null) as IssuanceAssignmentRecord;
}

const PROFESSIONAL = { name: 'Ηλεκτρολόγος Συνθετικός', email: 'pro@example.test', phone: null };
const SENT: OwnerDirectIssuanceView = { documentKind: YDE, stage: 'sent', ballInCourt: 'professional', record: recordOf([PROPOSE, NOTIFY]), professional: PROFESSIONAL };
const QUOTED: OwnerDirectIssuanceView = { documentKind: YDE, stage: 'quoted', ballInCourt: 'owner', record: recordOf([PROPOSE, NOTIFY, QUOTE]), professional: PROFESSIONAL };

/** §8.4 Φ3α — η απόφαση του ιδιώτη (`owner-self`), με τον ΙΔΙΟ κατασκευαστή που χρησιμοποιεί ο διακομιστής. */
function decidedBySelf(outcome: 'approved' | 'rejected'): IssuanceAssignmentRecord {
  const decided = reduceIssuance(YDE, QUOTED.record, null, ownerSelfDecision(outcome, 1, null), { kind: 'owner', uid: 'uid_owner', nowIso: '2026-10-12T09:00:00.000Z' });
  if (!decided.ok) throw new Error(decided.refusal);
  return decided.record;
}

const act = jest.fn(async (..._args: unknown[]) => ({ ok: true as const, accessCode: null }));

function actionsOf(items: readonly OwnerDirectIssuanceView[], canAct = true): OwnerDirectIssuanceActions {
  return { reading: { kind: 'known', items }, act, busy: new Set(), canAct };
}

function Harness({ actions, decision }: { readonly actions: OwnerDirectIssuanceActions; readonly decision: UpkeepDecision | null }): React.ReactElement {
  return (
    <OwnerDirectIssuanceProvider value={actions}>
      <OwnerDirectIssuanceSlot propertyId="ownp_1" documentKind={YDE} decision={decision} />
    </OwnerDirectIssuanceProvider>
  );
}

beforeEach(() => act.mockClear());

describe('ADR-945 §8.4 Φ3α — πότε υπάρχει κουμπί ανάθεσης', () => {
  it('καμία ανάθεση + υποχρέωση ΕΠΙΒΕΒΑΙΩΜΕΝΗ ⇒ «Ανάθεση στον δικό μου επαγγελματία»', () => {
    render(<Harness actions={actionsOf([])} decision="required" />);
    expect(screen.getByRole('button', { name: OWNER_DIRECT_KEYS.assign })).toBeInTheDocument();
  });

  it.each<[string, UpkeepDecision | null]>([['ανεπιβεβαίωτη', null], ['απαλλαγή', 'exempt']])(
    'καμία ανάθεση + υποχρέωση %s ⇒ η κάρτα σιωπά (τίποτα δεν φορτώνεται)',
    (_label, decision) => {
      const { container } = render(<Harness actions={actionsOf([])} decision={decision} />);
      expect(container).toBeEmptyDOMElement();
    },
  );

  it('χωρίς δικαίωμα ⇒ η κατάσταση ΧΩΡΙΣ κανένα κουμπί', () => {
    render(<Harness actions={actionsOf([QUOTED], false)} decision="required" />);
    expect(screen.getByText(OWNER_BALL_KEYS.owner)).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toEqual([]);
  });
});

describe('ADR-945 §8.4 Φ3α — «Σειρά σας» μόνο με κουμπί', () => {
  it('`quoted` ⇒ «Σειρά σας» + «Αποδοχή» / «Απόρριψη»', () => {
    render(<Harness actions={actionsOf([QUOTED])} decision="required" />);
    expect(screen.getByText(OWNER_BALL_KEYS.owner)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: OWNER_DIRECT_KEYS.approveQuote })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: OWNER_DIRECT_KEYS.rejectQuote })).toBeInTheDocument();
  });

  it('`sent` ⇒ «Σειρά του επαγγελματία», καμία απόφαση (ο μειωτής θα την αρνιόταν)', () => {
    render(<Harness actions={actionsOf([SENT])} decision="required" />);
    expect(screen.getByText(OWNER_BALL_KEYS.professional)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: OWNER_DIRECT_KEYS.approveQuote })).toBeNull();
  });

  it('η αποδοχή θέλει ΔΕΥΤΕΡΟ πάτημα και ταξιδεύει με την αναθεώρηση που είδε ο άνθρωπος', async () => {
    const user = userEvent.setup();
    render(<Harness actions={actionsOf([QUOTED])} decision="required" />);
    await user.click(screen.getByRole('button', { name: OWNER_DIRECT_KEYS.approveQuote }));
    expect(act).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: OWNER_DIRECT_KEYS.approveQuote }));
    expect(act).toHaveBeenCalledWith({ action: 'decide', propertyId: 'ownp_1', documentKind: YDE, outcome: 'approved', quoteRevision: 1, note: null });
  });
});

describe('ADR-945 §8.4 Φ3α — η απόφαση του ιδιώτη στο ιστορικό του (έλεγχος browser 2026-12-02)', () => {
  it.each([
    ['approved', 'accepted', 'selfApproved'],
    ['rejected', 'ownerRejected', 'selfRejected'],
  ] as const)('απόφαση «%s» ⇒ γραμμή «%s» στη φωνή του, με ημερομηνία', (outcome, stage, key) => {
    const view: OwnerDirectIssuanceView = { ...QUOTED, stage, ballInCourt: 'professional', record: decidedBySelf(outcome) };
    render(<Harness actions={actionsOf([view])} decision="required" />);
    expect(screen.getByText(new RegExp(`document-registry:issuance\.history\.${key} .*2026`))).toBeInTheDocument();
  });
});

describe('ADR-945 §29 — ο κωδικός μία φορά, και επιβιώνει την αλλαγή μορφής της κάρτας', () => {
  it('ανάθεση ⇒ ο κωδικός μένει ορατός όταν η κάρτα γίνεται «κατάσταση», ως το «Έγινε» — και δεν ξαναεμφανίζεται', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness actions={actionsOf([])} decision="required" />);
    await user.click(screen.getByRole('button', { name: OWNER_DIRECT_KEYS.assign }));
    await user.click(screen.getByRole('button', { name: 'issue' }));
    // Η ανανέωση στο παρασκήνιο φέρνει την ανάθεση ⇒ η κάρτα αλλάζει μορφή (κουμπί → κατάσταση).
    rerender(<Harness actions={actionsOf([SENT])} decision="required" />);
    expect(screen.getByText(OWNER_BALL_KEYS.professional)).toBeInTheDocument();
    const code = screen.getByRole('status', { name: '' });
    expect(code.textContent?.replace(/\s/g, '')).toBe('123456');
    await user.click(screen.getByRole('button', { name: /codeDone/ }));
    expect(screen.queryByText(/123\s?456/)).toBeNull();
  });
});
