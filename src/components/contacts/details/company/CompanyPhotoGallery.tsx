'use client';

/**
 * @fileoverview **Η συλλογή φωτογραφιών της εταιρείας** — γραφεία · εργοτάξια · ομάδα · μηχανήματα · έργα (ADR-956 (α)).
 * @module components/contacts/details/company/CompanyPhotoGallery
 *
 * 🔑 Η τιμή ζει στο `formData.companyPhotos`· την αποθηκεύει **ο ένας γραφέας** του σχήματος (`writeCompanyGallery`).
 * 🔑 **Η πρώτη = εξώφυλλο** (Google Business Profile `COVER`)· αλλαγή σειράς με **«Να μπει πρώτη»** — το ίδιο ιδίωμα με
 *    τις αγγελίες (ADR-841 Α14.7.4), κανένα δεύτερο.
 * 🔑 Ανέβασμα από την **κανονική ροή** (`EnterprisePhotoUpload` → `FileRecord`, ADR-031/292)· το `fileId` που επιστρέφει
 *    γίνεται η ταυτότητα της φωτογραφίας. Ίδιο αρχείο δύο φορές ⇒ ίδιο `fileId`/URL ⇒ μία εγγραφή (ιδεμποτία).
 * 🔑 **Χωρίς παλιά τιμή**: η ολοκλήρωση ανεβάσματος είναι ασύγχρονη ⇒ διαβάζει την τρέχουσα φόρμα από ref, όχι από το
 *    κλείσιμο της απόδοσης (αλλιώς μια αλλαγή που έγινε όσο ανέβαινε η εικόνα θα χανόταν).
 * ⛔ Ποτέ λογότυπο ή εκπρόσωπος — εκείνα ζουν στις δικές τους θέσεις, πάνω από τη συλλογή.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { CompanyPhotoDetailsDialog } from '@/components/contacts/details/company/CompanyPhotoDetailsDialog';
import { EnterprisePhotoUpload } from '@/components/ui/EnterprisePhotoUpload';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { COMPANY_VIDEO_MIN_PHOTOS } from '@/features/video-studio/company/company-video-readiness';
import { useAuth } from '@/auth/hooks/useAuth';
import { useCompanyId } from '@/hooks/useCompanyId';
import { useStartEditWithFile } from '@/hooks/upload';
import { useTranslation } from '@/i18n/hooks/useTranslation';
import { resolveHumanLanguage } from '@/i18n/languages';
import { resolveLocalizedText } from '@/i18n/localized-text';
import { COMMON_NAMESPACES } from '@/i18n/namespace-bundles';
import {
  COMPANY_PHOTOS_MAX,
  bareCompanyPhoto,
  moveCompanyPhotoFirst,
  readCompanyPhotos,
  withCompanyPhoto,
  withCompanyPhotoDetails,
  withoutCompanyPhoto,
  type CompanyPhoto,
} from '@/lib/contacts/company-photos';
import type { FileUploadResult } from '@/hooks/useFileUploadState';
import { FILE_TYPE_CONFIG } from '@/config/file-upload-config';
import type { ContactFormData } from '@/types/ContactFormTypes';

export interface CompanyPhotoGalleryProps {
  readonly formData: ContactFormData;
  readonly setFormData?: (data: ContactFormData) => void;
  readonly disabled: boolean;
  /** ADR-956 Φ2 — ανοίγει την επεξεργασία από την προβολή· παρόν ⇒ άδεια θέση «πρόσθεσε φωτογραφία» και στην προβολή. */
  readonly onStartEdit?: () => void;
}

interface GalleryItemProps {
  readonly photo: CompanyPhoto;
  readonly isCover: boolean;
  readonly alt: string;
  readonly editable: boolean;
  readonly onMakeFirst: () => void;
  readonly onDetails: () => void;
  readonly onRemove: () => void;
}

function GalleryItem({ photo, isCover, alt, editable, onMakeFirst, onDetails, onRemove }: GalleryItemProps) {
  const { t } = useTranslation(COMMON_NAMESPACES);
  return (
    <li className="flex flex-col gap-2 rounded-md border p-2">
      <figure className="relative">
        <img src={photo.url} alt={alt} className="aspect-[4/3] w-full rounded object-cover" loading="lazy" />
        {isCover && <Badge className="absolute left-2 top-2">{t('photoManager.companyGallery.cover')}</Badge>}
        {photo.subject !== null && (
          <figcaption className="pt-1 text-xs text-muted-foreground">
            {t(`photoManager.companyGallery.subjects.${photo.subject}`)}
          </figcaption>
        )}
      </figure>
      {editable && (
        <menu className="flex flex-wrap gap-1">
          {!isCover && <li><Button size="sm" variant="outline" onClick={onMakeFirst}>{t('photoManager.companyGallery.makeFirst')}</Button></li>}
          <li><Button size="sm" variant="outline" onClick={onDetails}>{t('photoManager.companyGallery.details')}</Button></li>
          <li><Button size="sm" variant="ghost" onClick={onRemove}>{t('photoManager.companyGallery.remove')}</Button></li>
        </menu>
      )}
    </li>
  );
}

/** Οι πράξεις της συλλογής — όλες διαβάζουν την **τρέχουσα** φόρμα (ref), καμία το κλείσιμο της απόδοσης. */
function useGalleryActions(formData: ContactFormData, setFormData?: (data: ContactFormData) => void) {
  const latest = useRef(formData);
  latest.current = formData;
  const update = useCallback((change: (photos: CompanyPhoto[]) => CompanyPhoto[]) => {
    const current = latest.current;
    setFormData?.({ ...current, companyPhotos: change(readCompanyPhotos(current.companyPhotos)) });
  }, [setFormData]);
  const onUploaded = useCallback((result: FileUploadResult) => {
    if (result.url) update((photos) => withCompanyPhoto(photos, bareCompanyPhoto(result.url, result.fileId ?? null)));
  }, [update]);
  return { update, onUploaded };
}

interface UploadTileProps {
  readonly formData: ContactFormData;
  readonly index: number;
  readonly onUploaded: (result: FileUploadResult) => void;
  /** ADR-956 Φ2 — προβολή: κλειστή θέση που δέχεται αρχείο και ανοίγει την επεξεργασία. */
  readonly onPickWhileViewing?: (file: File) => void;
  /** ADR-956 Φ2 — επεξεργασία: το αρχείο που διαλέχτηκε στην προβολή, ΜΙΑ φορά (`useStartEditWithFile.take`). */
  readonly takeInitialFile?: () => File | null;
}

/** Η θέση ανεβάσματος — η **κανονική** ροή (`FileRecord`), με τα πεδία ενοικίου του χρήστη (ADR-292). */
function UploadTile({ formData, index, onUploaded, onPickWhileViewing, takeInitialFile }: UploadTileProps) {
  const companyId = useCompanyId()?.companyId;
  const { user } = useAuth();
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  // Το αρχείο της προβολής γίνεται το `photoFile` ⇒ το ΥΠΑΡΧΟΝ αυτόματο ανέβασμα (κανένας δεύτερος δρόμος).
  useEffect(() => {
    const initial = takeInitialFile?.() ?? null;
    if (initial) setPendingFile(initial);
  }, [takeInitialFile]);
  return (
    <li className="rounded-md border border-dashed p-2">
      <EnterprisePhotoUpload
        disabled={onPickWhileViewing !== undefined}
        onPickWhileDisabled={onPickWhileViewing}
        purpose="photo"
        maxSize={FILE_TYPE_CONFIG.image.maxSize}
        photoFile={pendingFile}
        onFileChange={setPendingFile}
        onUploadComplete={(result) => { onUploaded(result); setPendingFile(null); }}
        contactData={formData}
        photoIndex={index}
        compact
        showProgress
        companyId={companyId}
        contactId={formData.id}
        createdBy={user?.uid}
      />
    </li>
  );
}

function GalleryHeader({ titleId, count }: { readonly titleId: string; readonly count: number }) {
  const { t } = useTranslation(COMMON_NAMESPACES);
  return (
    <header className="flex flex-wrap items-baseline justify-between gap-2">
      <h3 id={titleId} className="text-sm font-medium">{t('photoManager.companyGallery.title')}</h3>
      <p className="text-xs text-muted-foreground">
        {t('photoManager.companyGallery.counter', { current: count, max: COMPANY_PHOTOS_MAX })}
        {' · '}
        {t('photoManager.companyGallery.videoHint', { min: COMPANY_VIDEO_MIN_PHOTOS })}
      </p>
    </header>
  );
}

export function CompanyPhotoGallery({ formData, setFormData, disabled, onStartEdit }: CompanyPhotoGalleryProps) {
  const { t, i18n } = useTranslation(COMMON_NAMESPACES);
  const language = resolveHumanLanguage(i18n.language);
  const titleId = useId();
  const [editing, setEditing] = useState<CompanyPhoto | null>(null);
  const { update, onUploaded } = useGalleryActions(formData, setFormData);
  const startEditWithFile = useStartEditWithFile(onStartEdit);
  const photos = readCompanyPhotos(formData.companyPhotos);
  const editable = !disabled && setFormData !== undefined;
  const pickWhileViewing = editable ? undefined : startEditWithFile.pick;
  const altOf = (photo: CompanyPhoto) => resolveLocalizedText(photo.caption, language)
    || (photo.subject !== null ? t(`photoManager.companyGallery.subjects.${photo.subject}`) : t('photoManager.companyGallery.untitled'));

  return (
    <section className="mt-4 flex flex-col gap-3" aria-labelledby={titleId}>
      <GalleryHeader titleId={titleId} count={photos.length} />
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {photos.map((photo, index) => (
          <GalleryItem
            key={photo.url}
            photo={photo}
            isCover={index === 0}
            alt={altOf(photo)}
            editable={editable}
            onMakeFirst={() => update((current) => moveCompanyPhotoFirst(current, photo.url))}
            onDetails={() => setEditing(photo)}
            onRemove={() => update((current) => withoutCompanyPhoto(current, photo.url))}
          />
        ))}
        {editable && photos.length < COMPANY_PHOTOS_MAX && (
          // Νέο instance ανά θέση (πρότυπο `MultiplePhotosFull` · ADR-054): η κατάσταση ανεβάσματος δεν
          // κληρονομείται από την προηγούμενη φωτογραφία — ζώνη ασφαλείας πάνω από το guard ανά `File`.
          <UploadTile
            key={`company-photo-upload-${photos.length}`}
            formData={formData}
            index={photos.length}
            onUploaded={onUploaded}
            takeInitialFile={startEditWithFile.take}
          />
        )}
        {pickWhileViewing && photos.length < COMPANY_PHOTOS_MAX && (
          // ADR-956 Φ2 — από την προβολή (πρότυπο Zillow): άλλο κλειδί από τη θέση της επεξεργασίας ⇒ εκείνη στήνεται
          // φρέσκια και παίρνει το κρατημένο αρχείο στο mount της.
          <UploadTile
            key={`company-photo-pick-${photos.length}`}
            formData={formData}
            index={photos.length}
            onUploaded={onUploaded}
            onPickWhileViewing={pickWhileViewing}
          />
        )}
      </ul>
      <CompanyPhotoDetailsDialog
        photo={editing}
        name={editing === null ? '' : altOf(editing)}
        onClose={() => setEditing(null)}
        onApply={(url, details) => update((current) => withCompanyPhotoDetails(current, url, details))}
      />
    </section>
  );
}
