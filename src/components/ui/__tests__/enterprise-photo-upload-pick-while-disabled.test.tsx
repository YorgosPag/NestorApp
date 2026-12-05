/**
 * ADR-956 Φ1 · ADR-054 — «διάλεξε αρχείο ενώ η θέση είναι κλειστή» (`onPickWhileDisabled`).
 *
 * Η κλειστή (`disabled`) **άδεια** θέση με τη νέα ιδιότητα δέχεται κλικ/ρίψη, ελέγχει το αρχείο με τον ΙΔΙΟ έλεγχο και
 * το δίνει στον καλούντα — **χωρίς** `onFileChange` και **χωρίς** ανέβασμα. Χωρίς την ιδιότητα: ακριβώς όπως πριν.
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

import { EnterprisePhotoUpload } from '../EnterprisePhotoUpload';

const validateAndPreview = jest.fn((file: File) => ({ isValid: file.name !== 'bad.txt' }));
const handleFileSelection = jest.fn();

jest.mock('@/hooks/useEnterpriseFileUpload', () => ({
  useEnterpriseFileUpload: () => ({
    validateAndPreview,
    clearState: jest.fn(),
    cancelUpload: jest.fn(),
    previewUrl: null,
    currentFile: null,
    error: null,
    validationError: null,
    isUploading: false,
    success: false,
    progress: 0,
    uploadPhase: 'upload',
  }),
}));

jest.mock('../utils/usePhotoUploadLogic', () => ({
  usePhotoUploadLogic: () => ({ handleFileSelection, handleDragOver: jest.fn(), handleRemove: jest.fn() }),
}));

jest.mock('../utils/PhotoPreview', () => ({
  PhotoPreview: ({ onPreviewClick }: { onPreviewClick?: () => void }) => (
    <button type="button" data-testid="preview" onClick={onPreviewClick}>preview</button>
  ),
}));

jest.mock('@/i18n/hooks/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/hooks/useIconSizes', () => ({ useIconSizes: () => ({ sm: 'sm', xl: 'xl', xl8: 'xl8' }) }));
jest.mock('@/hooks/useBorderTokens', () => ({ useBorderTokens: () => ({ quick: { success: 's', card: 'c', error: 'e' } }) }));
jest.mock('@/components/ui/spinner', () => ({ Spinner: () => null }));
jest.mock('../utils/dynamic-styles', () => ({ getDynamicBackgroundClass: () => 'dyn-bg' }));
jest.mock('@/subapps/dxf-viewer/ui/DxfViewerComponents.styles', () => ({ getProgressBarWidthStyles: () => ({}) }));
jest.mock('@/lib/design-system', () => ({}));
jest.mock('@/lib/telemetry', () => ({
  createModuleLogger: () => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));

/** Το `input[type=file]` που φτιάχνει ο επιλογέας — το πιάνουμε στο `click()` και του «δίνουμε» αρχείο. */
let pickerInput: HTMLInputElement | null = null;
function choose(file: File) {
  const input = pickerInput;
  if (!input) throw new Error('picker was not opened');
  Object.defineProperty(input, 'files', { value: [file] });
  input.dispatchEvent(new Event('change'));
}

const image = () => new File(['x'], 'logo.png', { type: 'image/png' });
const invalid = () => new File(['x'], 'bad.txt', { type: 'text/plain' });

beforeEach(() => {
  jest.clearAllMocks();
  pickerInput = null;
  jest.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function capture(this: HTMLInputElement) {
    pickerInput = this;
  });
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

describe.each([
  ['compact', true, 'upload.clickOrDrag'],
  ['full', false, 'upload.clickOrDragLogo'],
])('EnterprisePhotoUpload %s — onPickWhileDisabled (ADR-956 Φ1)', (_name, compact, emptyText) => {
  const renderSlot = (props: Partial<React.ComponentProps<typeof EnterprisePhotoUpload>>) =>
    render(<EnterprisePhotoUpload purpose="logo" onFileChange={onFileChange} compact={compact} disabled {...props} />);
  const onFileChange = jest.fn();

  it('άδεια κλειστή θέση + ιδιότητα: κλικ ⇒ επιλογέας ⇒ ιδιότητα(αρχείο), κανένα onFileChange/ανέβασμα', () => {
    const onPick = jest.fn();
    renderSlot({ onPickWhileDisabled: onPick });
    fireEvent.click(screen.getByText(emptyText));
    const file = image();
    choose(file);
    expect(onPick).toHaveBeenCalledWith(file);
    expect(onFileChange).not.toHaveBeenCalled();
    expect(handleFileSelection).not.toHaveBeenCalled();
  });

  it('ρίψη αρχείου στην άδεια κλειστή θέση ⇒ ιδιότητα(αρχείο)', () => {
    const onPick = jest.fn();
    renderSlot({ onPickWhileDisabled: onPick });
    const file = image();
    fireEvent.drop(screen.getByText(emptyText), { dataTransfer: { files: [file] } });
    expect(onPick).toHaveBeenCalledWith(file);
    expect(onFileChange).not.toHaveBeenCalled();
  });

  it('η θέση δεν δείχνεται «απαγορευμένη» όταν δέχεται επιλογή', () => {
    const { container } = renderSlot({ onPickWhileDisabled: jest.fn() });
    expect(container.querySelector('.cursor-not-allowed')).toBeNull();
  });

  it('άκυρο αρχείο ⇒ καμία κλήση', () => {
    const onPick = jest.fn();
    renderSlot({ onPickWhileDisabled: onPick });
    fireEvent.click(screen.getByText(emptyText));
    choose(invalid());
    expect(onPick).not.toHaveBeenCalled();
  });

  it('χωρίς την ιδιότητα: όπως σήμερα — κανένας επιλογέας, «απαγορευμένη» όψη', () => {
    const { container } = renderSlot({});
    fireEvent.click(screen.getByText(emptyText));
    expect(pickerInput).toBeNull();
    expect(container.querySelector('.cursor-not-allowed')).not.toBeNull();
  });

  it('με προεπισκόπηση: το κλικ ανοίγει την προβολή, όχι επιλογέα', () => {
    const onPick = jest.fn();
    const onPreviewClick = jest.fn();
    renderSlot({ onPickWhileDisabled: onPick, photoPreview: 'https://x/logo.png', onPreviewClick });
    fireEvent.click(screen.getByTestId('preview'));
    expect(onPreviewClick).toHaveBeenCalledTimes(1);
    expect(pickerInput).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });
});
