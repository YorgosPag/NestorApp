'use client';

/**
 * @fileoverview **«Τι δείχνει αυτή η φωτογραφία;»** — είδος + πολύγλωσση λεζάντα μιας φωτογραφίας εταιρείας (ADR-956 (α)).
 * @module components/contacts/details/company/CompanyPhotoDetailsDialog
 *
 * 🔑 Πρόχειρο **μέσα** στον διάλογο, εφαρμογή μόνο με «Εφαρμογή» — το «Άκυρο» δεν αφήνει ίχνος στη φόρμα.
 * 🔑 Είδος από το κλειστό λεξιλόγιο {@link COMPANY_PHOTO_SUBJECTS}· «Χωρίς είδος» = `null` (το Radix δεσμεύει το `''`,
 *    CHECK 3.48 ⇒ σταθερή τιμή-φρουρός {@link NO_SUBJECT}).
 * 🔑 Η λεζάντα είναι **και** κείμενο προσβασιμότητας (alt) της εικόνας — όπως στο Houzz.
 * 🔑 **Σημείο εστίασης** (ADR-957 §3.25 Β3 · ADR-880): το ΕΝΑ χειριστήριο των αγγελιών, με πολιτική `declared-only`
 *    (εδώ `null` = κέντρο, όχι «αυτόματο») και τα σχήματα του Reel ως προεπισκόπηση. Μόνο με `fileId`: η παλιά
 *    διεύθυνση χωρίς `FileRecord` δεν έχει φρουρούμενο δρόμο bytes ούτε πρόταση — κανένα ψεύτικο κουμπί.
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
  type CompanyPhotoDetails,
  type CompanyPhotoSubject,
} from '@/lib/contacts/company-photos';
import type { PhotoFocalPoint } from '@/lib/listings/photo-focal-point';

import { LazyCompanyPhotoFocalPointField } from './company-photo-surfaces';

/** Η τιμή του επιλογέα για «χωρίς είδος» — ποτέ `''` (Radix Select). */
const NO_SUBJECT = 'none';

type Details = CompanyPhotoDetails;

export interface CompanyPhotoDetailsDialogProps {
  /** Η φωτογραφία που επεξεργάζεται· `null` ⇒ κλειστός διάλογος. */
  readonly photo: CompanyPhoto | null;
  /** Το όνομα της φωτογραφίας για τον άνθρωπο (λεζάντα ή είδος) — ίδιο με το `alt` της γκαλερί. */
  readonly name: string;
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

interface PhotoWithFocalPointProps {
  readonly photo: CompanyPhoto;
  readonly name: string;
  readonly value: PhotoFocalPoint | null;
  readonly onChange: (focalPoint: PhotoFocalPoint | null) => void;
}

/**
 * Η φωτογραφία + πού την κόβει το Reel — `null` = κέντρο (`declared-only`), προεπισκόπηση στα σχήματα του Reel.
 * Χειριστήριο μόνο με `fileId` (βλ. κεφαλίδα). Η εικόνα αποδίδεται αμέσως· το χειριστήριο φτάνει **τεμπέλικα**
 * (`company-photo-surfaces.tsx`, ADR-744 §27) — φέρνει `property-market` · `video-studio`, που καμία σελίδα επαφών
 * δεν χρειάζεται στην πρώτη βαφή.
 */
function PhotoWithFocalPoint({ photo, name, value, onChange }: PhotoWithFocalPointProps) {
  return (
    <>
      <img src={photo.url} alt="" className="max-h-48 w-full rounded-md object-contain" />
      {photo.fileId !== null && (
        <LazyCompanyPhotoFocalPointField fileId={photo.fileId} name={name} value={value} onChange={onChange} />
      )}
    </>
  );
}

export function CompanyPhotoDetailsDialog({ photo, name, onClose, onApply }: CompanyPhotoDetailsDialogProps) {
  const { t } = useTranslation(COMMON_NAMESPACES);
  const { t: tForms } = useTranslation('forms');
  const [draft, setDraft] = useState<Details>({ subject: null, caption: {}, focalPoint: null });

  // Νέα φωτογραφία ⇒ νέο πρόχειρο από τις αποθηκευμένες δηλώσεις της.
  useEffect(() => {
    if (photo !== null) setDraft({ subject: photo.subject, caption: photo.caption, focalPoint: photo.focalPoint });
  }, [photo]);

  const patch = (next: Partial<Details>) => setDraft((current) => ({ ...current, ...next }));
  const apply = () => { if (photo !== null) onApply(photo.url, draft); onClose(); };

  return (
    <Dialog open={photo !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('photoManager.companyGallery.detailsTitle')}</DialogTitle>
          <DialogDescription>{t('photoManager.companyGallery.detailsDescription')}</DialogDescription>
        </DialogHeader>
        {photo !== null && (
          <PhotoWithFocalPoint photo={photo} name={name} value={draft.focalPoint} onChange={(focalPoint) => patch({ focalPoint })} />
        )}
        <SubjectPicker value={draft.subject} onChange={(subject) => patch({ subject })} />
        <LocalizedTextInputs
          label={t('photoManager.companyGallery.captionLabel')}
          value={draft.caption}
          onChange={(caption) => patch({ caption })}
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
