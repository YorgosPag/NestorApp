'use client';

/**
 * @fileoverview **«Τι δείχνει αυτή η φωτογραφία;»** — είδος + πολύγλωσση λεζάντα μιας φωτογραφίας εταιρείας (ADR-956 (α)).
 * @module components/contacts/details/company/CompanyPhotoDetailsDialog
 *
 * 🔑 Πρόχειρο **μέσα** στον διάλογο, εφαρμογή μόνο με «Εφαρμογή» — το «Άκυρο» δεν αφήνει ίχνος στη φόρμα.
 * 🔑 Είδος από το κλειστό λεξιλόγιο {@link COMPANY_PHOTO_SUBJECTS}· «Χωρίς είδος» = `null` (το Radix δεσμεύει το `''`,
 *    CHECK 3.48 ⇒ σταθερή τιμή-φρουρός {@link NO_SUBJECT}).
 * 🔑 Η λεζάντα είναι **και** κείμενο προσβασιμότητας (alt) της εικόνας — όπως στο Houzz.
 */

import { useEffect, useId, useState } from 'react';

import { LocalizedTextInputs } from '@/components/shared/forms/LocalizedTextInputs';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { COMMON_NAMESPACES } from '@/i18n/namespace-bundles';
import {
  COMPANY_PHOTO_CAPTION_MAX,
  COMPANY_PHOTO_SUBJECTS,
  type CompanyPhoto,
  type CompanyPhotoSubject,
} from '@/lib/contacts/company-photos';

/** Η τιμή του επιλογέα για «χωρίς είδος» — ποτέ `''` (Radix Select). */
const NO_SUBJECT = 'none';

type Details = Pick<CompanyPhoto, 'subject' | 'caption'>;

export interface CompanyPhotoDetailsDialogProps {
  /** Η φωτογραφία που επεξεργάζεται· `null` ⇒ κλειστός διάλογος. */
  readonly photo: CompanyPhoto | null;
  readonly onClose: () => void;
  readonly onApply: (url: string, details: Details) => void;
}

function toSubject(value: string): CompanyPhotoSubject | null {
  return (COMPANY_PHOTO_SUBJECTS as readonly string[]).includes(value) ? (value as CompanyPhotoSubject) : null;
}

interface SubjectPickerProps {
  readonly value: CompanyPhotoSubject | null;
  readonly onChange: (subject: CompanyPhotoSubject | null) => void;
}

/** Το είδος της φωτογραφίας — κλειστό λεξιλόγιο, «Χωρίς είδος» = `null`. */
function SubjectPicker({ value, onChange }: SubjectPickerProps) {
  const { t } = useTranslation(COMMON_NAMESPACES);
  const id = useId();
  return (
    <section className="flex flex-col gap-2">
      <Label htmlFor={id}>{t('photoManager.companyGallery.subjectLabel')}</Label>
      <Select value={value ?? NO_SUBJECT} onValueChange={(next) => onChange(toSubject(next))}>
        <SelectTrigger id={id}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_SUBJECT}>{t('photoManager.companyGallery.subjectNone')}</SelectItem>
          {COMPANY_PHOTO_SUBJECTS.map((subject) => (
            <SelectItem key={subject} value={subject}>{t(`photoManager.companyGallery.subjects.${subject}`)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </section>
  );
}

export function CompanyPhotoDetailsDialog({ photo, onClose, onApply }: CompanyPhotoDetailsDialogProps) {
  const { t } = useTranslation(COMMON_NAMESPACES);
  const { t: tForms } = useTranslation('forms');
  const [draft, setDraft] = useState<Details>({ subject: null, caption: {} });

  // Νέα φωτογραφία ⇒ νέο πρόχειρο από τις αποθηκευμένες δηλώσεις της.
  useEffect(() => {
    if (photo !== null) setDraft({ subject: photo.subject, caption: photo.caption });
  }, [photo]);

  const apply = () => {
    if (photo !== null) onApply(photo.url, draft);
    onClose();
  };

  return (
    <Dialog open={photo !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('photoManager.companyGallery.detailsTitle')}</DialogTitle>
          <DialogDescription>{t('photoManager.companyGallery.detailsDescription')}</DialogDescription>
        </DialogHeader>
        {photo !== null && (
          <img src={photo.url} alt="" className="max-h-48 w-full rounded-md object-contain" />
        )}
        <SubjectPicker
          value={draft.subject}
          onChange={(subject) => setDraft((current) => ({ ...current, subject }))}
        />
        <LocalizedTextInputs
          label={t('photoManager.companyGallery.captionLabel')}
          value={draft.caption}
          onChange={(caption) => setDraft((current) => ({ ...current, caption }))}
          languageLabel={(language) => tForms(`languageShort.${language}`)}
          maxLength={COMPANY_PHOTO_CAPTION_MAX}
          counterLabel={(length, max) => t('photoManager.companyGallery.captionCounter', { length, max })}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('actions.cancel')}</Button>
          <Button onClick={apply}>{t('photoManager.companyGallery.apply')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
