/**
 * @fileoverview 🎯 **Ο ΔΙΑΛΟΓΟΣ ΣΗΜΕΙΟΥ ΕΣΤΙΑΣΗΣ — τι επιστρέφει κάθε κουμπί** (ADR-880).
 *
 * Το κρίσιμο συμβόλαιο δεν είναι οπτικό: είναι *«πότε γίνεται το σημείο ΔΗΛΩΣΗ του ανθρώπου;»*. Μια
 * «Εφαρμογή» χωρίς άγγιγμα που θα πάγωνε το αυτόματο ως ανθρώπινο θα έκοβε κάθε μελλοντική βελτίωση του
 * κινητήρα από αυτή τη φωτογραφία — σιωπηλά.
 */

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PhotoFocalPointControl } from '../PhotoFocalPointControl';

jest.mock('@/i18n/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, isNamespaceReady: true }),
}));

const mockSuggestion = jest.fn();
jest.mock('@/services/filesystem/focal-point-suggestion.client', () => ({
  fetchFocalPointSuggestion: (...args: unknown[]) => mockSuggestion(...args),
}));

const mockDownload = jest.fn();
jest.mock('@/services/filesystem/file-mutation-gateway', () => ({
  downloadFileByIdWithPolicy: (...args: unknown[]) => mockDownload(...args),
}));

const mockStorageUrl = jest.fn();
jest.mock('@/hooks/owner-property/useOwnerPropertyMedia', () => ({
  ownerPropertyMediaUrl: (...args: unknown[]) => mockStorageUrl(...args),
}));

// Το jsdom δεν έχει `URL.createObjectURL` — ορίζεται εδώ, και μετράμε την ανάκληση.
const createObjectURL = jest.fn(() => 'blob:photo');
const revokeObjectURL = jest.fn();
Object.assign(URL, { createObjectURL, revokeObjectURL });

const K = 'property-market:photoFocalPoint';

function renderControl(over: Partial<React.ComponentProps<typeof PhotoFocalPointControl>> = {}) {
  const onApply = jest.fn();
  render(
    <PhotoFocalPointControl
      name="Σαλόνι"
      photo={{ kind: 'storage', storagePath: 'companies/c/owner-properties/p/salon.jpg' }}
      declared={null}
      onApply={onApply}
      {...over}
    />,
  );
  return onApply;
}

async function openDialog(): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('button', { name: `${K}.triggerAria` }));
  return screen.findByRole('button', { name: `${K}.surfaceAria` });
}

beforeEach(() => {
  mockSuggestion.mockReset();
  mockDownload.mockReset().mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }));
  mockStorageUrl.mockReset().mockResolvedValue('https://example.test/salon.jpg');
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
});

describe('PhotoFocalPointControl', () => {
  it('πληκτρολόγιο: Shift+→ μετακινεί 10%, και η «Εφαρμογή» επιστρέφει το σημείο του ανθρώπου', async () => {
    const onApply = renderControl();
    const surface = await openDialog();

    fireEvent.keyDown(surface, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(surface, { key: 'ArrowUp' });
    await userEvent.click(screen.getByRole('button', { name: `${K}.apply` }));

    expect(onApply).toHaveBeenCalledWith({ x: 0.6, y: 0.49 });
  });

  it('🔴 «Εφαρμογή» ΧΩΡΙΣ άγγιγμα ⇒ `null` (το αυτόματο ΔΕΝ παγώνει ως ανθρώπινο)', async () => {
    const onApply = renderControl();
    await openDialog();
    await userEvent.click(screen.getByRole('button', { name: `${K}.apply` }));
    expect(onApply).toHaveBeenCalledWith(null);
  });

  it('με υπάρχουσα δήλωση, «Εφαρμογή» χωρίς άγγιγμα την ΚΡΑΤΑ', async () => {
    const onApply = renderControl({ declared: { x: 0.2, y: 0.3 } });
    await openDialog();
    await userEvent.click(screen.getByRole('button', { name: `${K}.apply` }));
    expect(onApply).toHaveBeenCalledWith({ x: 0.2, y: 0.3 });
  });

  it('«Αυτόματο» ⇒ `null` ακόμη και με δήλωση· «Ακύρωση» ⇒ τίποτα', async () => {
    const onApply = renderControl({ declared: { x: 0.2, y: 0.3 } });
    await openDialog();
    await userEvent.click(screen.getByRole('button', { name: `${K}.useAuto` }));
    expect(onApply).toHaveBeenCalledWith(null);

    onApply.mockClear();
    await openDialog();
    await userEvent.click(screen.getByRole('button', { name: 'common:buttons.cancel' }));
    expect(onApply).not.toHaveBeenCalled();
  });

  it('η πρόταση του διακομιστή ζητείται ΜΟΝΟ όταν ανοίξει ο διάλογος, με το σωστό διαμέρισμα', async () => {
    mockSuggestion.mockResolvedValue({ kind: 'ready', point: { x: 0.7, y: 0.2 } });
    renderControl({ photo: { kind: 'file', fileId: 'file_a', custody: 'personal' } });
    expect(mockSuggestion).not.toHaveBeenCalled();

    await openDialog();
    await waitFor(() => expect(mockSuggestion).toHaveBeenCalledWith('file_a', 'personal'));
    expect(await screen.findByText(`${K}.suggestionReady`)).toBeTruthy();
  });

  it('η πρόταση απομνημονεύεται ανά αρχείο: δεύτερο άνοιγμα ⇒ καμία δεύτερη κλήση', async () => {
    mockSuggestion.mockResolvedValue({ kind: 'ready', point: { x: 0.4, y: 0.6 } });
    renderControl({ photo: { kind: 'file', fileId: 'file_memo', custody: 'company' } });

    await openDialog();
    expect(await screen.findByText(`${K}.suggestionReady`)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'common:buttons.cancel' }));
    await openDialog();

    expect(mockSuggestion).toHaveBeenCalledTimes(1);
  });

  it('📷 `FileRecord`: bytes από τον ΦΡΟΥΡΟΥΜΕΝΟ δρόμο, ΜΟΝΟ στο άνοιγμα, ΜΙΑ φορά — ποτέ από `downloadUrl`', async () => {
    renderControl({ photo: { kind: 'file', fileId: 'file_bytes', custody: 'company' } });
    expect(mockDownload).not.toHaveBeenCalled();

    await openDialog();
    expect(mockDownload).toHaveBeenCalledWith('file_bytes', 'company');
    await userEvent.click(screen.getByRole('button', { name: 'common:buttons.cancel' }));
    await openDialog();

    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect(mockStorageUrl).not.toHaveBeenCalled();
  });

  it('το `objectURL` ανακαλείται όταν φύγει το χειριστήριο', async () => {
    const { unmount } = render(
      <PhotoFocalPointControl
        name="Σαλόνι" declared={null} onApply={jest.fn()}
        photo={{ kind: 'file', fileId: 'file_revoke', custody: 'company' }}
      />,
    );
    await openDialog();
    unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:photo');
  });

  it('παλιό `media[]`: URL από το μονοπάτι Storage, καμία πρόταση διακομιστή', async () => {
    renderControl();
    await openDialog();
    expect(mockStorageUrl).toHaveBeenCalledWith('companies/c/owner-properties/p/salon.jpg');
    expect(mockSuggestion).not.toHaveBeenCalled();
  });

  it('🔴 αποτυχημένη λήψη ⇒ μήνυμα αποτυχίας, ΟΧΙ ατέρμονο «φορτώνει» — και το επόμενο άνοιγμα ξαναδοκιμάζει', async () => {
    mockDownload.mockRejectedValueOnce(new Error('404'));
    renderControl({ photo: { kind: 'file', fileId: 'file_fail', custody: 'company' } });

    await userEvent.click(screen.getByRole('button', { name: `${K}.triggerAria` }));
    expect(await screen.findByText(`${K}.imageLoadFailed`)).toBeTruthy();
    expect(screen.queryByText(`${K}.imageLoading`)).toBeNull();

    await userEvent.keyboard('{Escape}');
    await openDialog();
    expect(mockDownload).toHaveBeenCalledTimes(2);
  });

  it('η κατάσταση του κουμπιού λέει αν η εστίαση είναι αυτόματη ή δική σας', () => {
    renderControl({ declared: { x: 0.2, y: 0.3 } });
    expect(screen.getByText(`${K}.stateManual`)).toBeTruthy();
  });
});

/** Η εικόνα της επιφάνειας «φορτώνει» — το jsdom δεν αποκωδικοποιεί, άρα ορίζουμε τις φυσικές διαστάσεις. */
function loadSurfaceImage(width: number, height: number): void {
  const img = screen.getByRole('img', { name: 'Σαλόνι' });
  Object.defineProperty(img, 'naturalWidth', { value: width });
  Object.defineProperty(img, 'naturalHeight', { value: height });
  fireEvent.load(img);
}

const REEL_FRAMES = [
  { id: 'reel', aspect: { w: 1080, h: 1920 }, aspectClass: 'aspect-[9/16]', widthClass: 'w-28', label: 'Κάθετο', adaptiveMinKept: 0.7 },
  { id: 'long', aspect: { w: 1920, h: 1080 }, aspectClass: 'aspect-video', widthClass: 'w-full', label: 'Οριζόντιο', adaptiveMinKept: 0.7 },
] as const;

describe('PhotoFocalPointControl — πολιτική του οικοδεσπότη (ADR-957 §3.25 Β3)', () => {
  it('🔒 `auto-fallback` ρητά ≡ προεπιλογή: «Εφαρμογή» χωρίς άγγιγμα ⇒ `null`, κουμπί «Αυτόματο», ένδειξη «Αυτόματη»', async () => {
    mockSuggestion.mockResolvedValue({ kind: 'ready', point: { x: 0.7, y: 0.2 } });
    const onApply = renderControl({ policy: 'auto-fallback', photo: { kind: 'file', fileId: 'file_af', custody: 'company' } });
    expect(screen.getByText(`${K}.stateAuto`)).toBeTruthy();
    await openDialog();
    expect(await screen.findByText(`${K}.suggestionReady`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: `${K}.useCenter` })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: `${K}.apply` }));
    expect(onApply).toHaveBeenCalledWith(null);
  });

  it('🔴 `declared-only`: «Εφαρμογή» χωρίς άγγιγμα ⇒ η ΠΡΟΤΑΣΗ που φαίνεται, ΠΟΤΕ `null` (εδώ `null` = κέντρο)', async () => {
    mockSuggestion.mockResolvedValue({ kind: 'ready', point: { x: 0.7, y: 0.2 } });
    const onApply = renderControl({ policy: 'declared-only', photo: { kind: 'file', fileId: 'file_do', custody: 'company' } });
    await openDialog();
    expect(await screen.findByText(`${K}.suggestionReady`)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: `${K}.apply` }));
    expect(onApply).toHaveBeenCalledWith({ x: 0.7, y: 0.2 });
  });

  it('🔴 `auto-fallback` + `video` (εταιρεία, Β4): κείμενο ΒΙΝΤΕΟ, «Αυτόματο» ⇒ `null`, ΠΟΤΕ «υπολογίζεται κατά τη δημοσίευση»', async () => {
    const onApply = renderControl({ policy: 'auto-fallback', surface: 'video', declared: null });
    expect(screen.getByText(`${K}.stateAuto`)).toBeTruthy();
    await openDialog();
    expect(screen.getByText(`${K}.descriptionVideo`)).toBeTruthy();
    expect(screen.queryByText(`${K}.description`)).toBeNull();
    expect(screen.getByText(`${K}.suggestionUnavailableCenter`)).toBeTruthy();
    expect(screen.queryByText(`${K}.suggestionUnavailable`)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: `${K}.useAuto` }));
    expect(onApply).toHaveBeenCalledWith(null);
  });

  it('🔒 χωρίς `surface` ⇒ τα κείμενα της αγγελίας, όπως πριν', async () => {
    renderControl({ declared: null });
    await openDialog();
    expect(screen.getByText(`${K}.description`)).toBeTruthy();
    expect(screen.getByText(`${K}.suggestionUnavailable`)).toBeTruthy();
  });

  it('`declared-only`: ένδειξη «Κέντρο», κουμπί «Κέντρο» ⇒ `null`, κανένα «Αυτόματο», ουδέτερο κείμενο χωρίς πρόταση', async () => {
    const onApply = renderControl({ policy: 'declared-only', surface: 'video', declared: null });
    expect(screen.getByText(`${K}.stateCenter`)).toBeTruthy();
    await openDialog();
    expect(screen.getByText(`${K}.descriptionVideo`)).toBeTruthy();
    expect(screen.getByText(`${K}.suggestionUnavailableCenter`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: `${K}.useAuto` })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: `${K}.useCenter` }));
    expect(onApply).toHaveBeenCalledWith(null);
  });

  it('`frames`: τα πλαίσια του οικοδεσπότη αντί για την κάρτα — με την απόφαση `adaptive` του ζωγράφου', async () => {
    renderControl({ policy: 'declared-only', frames: REEL_FRAMES });
    await openDialog();
    loadSurfaceImage(900, 1200); // 3:4 — κρατά 75% σε 9:16 (cover), 42% σε 16:9 (ολόκληρη)

    const thumb = (label: string) => screen.getByText(label).closest('figure')?.querySelector('img');
    expect(thumb('Κάθετο')?.className).toContain('object-cover');
    expect(thumb('Οριζόντιο')?.className).toContain('object-contain');
    expect(screen.queryByText(`${K}.frameCard`)).toBeNull();
  });

  it('🔒 χωρίς `frames` ⇒ η κάρτα αγγελίας, όπως πριν', async () => {
    renderControl();
    await openDialog();
    loadSurfaceImage(900, 1200);
    expect(screen.getByText(`${K}.frameCard`)).toBeTruthy();
  });
});
