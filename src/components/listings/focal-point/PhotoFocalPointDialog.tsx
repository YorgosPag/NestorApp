'use client';

/**
 * **Ο διάλογος σημείου εστίασης** — ένα κλικ, ζωντανή προεπισκόπηση, «Αυτόματο» ως ρητή επιλογή (ADR-880).
 *
 * @related ADR-880 · lib/listings/photo-focal-point · components/search-results/listing-photo-position-class
 *
 * 🔑 **ΤΡΙΑ ΚΟΥΜΠΙΑ, ΤΡΕΙΣ ΑΠΑΝΤΗΣΕΙΣ**: «Αυτόματο» ⇒ `null` (η μηχανή μιλά — και θα μιλά καλύτερα όταν
 * βελτιωθεί)· «Εφαρμογή» ⇒ το σημείο του ανθρώπου **μόνο αν το άγγιξε** (αλλιώς πάλι `null`)· «Ακύρωση» ⇒
 * τίποτα. Το σημείο δεν «παγώνει» ποτέ κατά λάθος — πρότυπο Cloudinary: ο άνθρωπος **παρακάμπτει**, δεν αντιγράφει.
 *
 * 🔑 **Η πολιτική είναι του οικοδεσπότη** (`focal-point-policy`): τα παραπάνω ισχύουν για `auto-fallback`. Σε
 *    `declared-only` (εταιρεία: `null` = κέντρο) η «Εφαρμογή» δίνει **ό,τι φαίνεται** και το πρώτο κουμπί είναι
 *    «Κέντρο» — αλλιώς η πρόταση που βλέπει ο άνθρωπος θα χανόταν σιωπηλά.
 * 🔑 **Τα κείμενα είναι της επιφάνειας** (`surface`: κάρτα αγγελίας · σχήμα βίντεο), όχι της πολιτικής (ADR-957 §3.25 Β4).
 *
 * ⚠️ **Το περιεχόμενο γεννιέται σε κάθε άνοιγμα** (Radix αποσυνδέει το `DialogContent` όταν κλείνει): το
 * πρόχειρο σημείο δεν επιβιώνει μιας ακύρωσης.
 */

import React, { useEffect, useState } from 'react';

import { useTranslation } from '@/i18n/hooks/useTranslation';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { PhotoFocalPoint } from '@/lib/listings/photo-focal-point';
import { FocalPointPreviews } from './FocalPointPreviews';
import {
  appliedFocalPoint,
  DEFAULT_FOCAL_POINT_POLICY,
  DEFAULT_FOCAL_POINT_SURFACE,
  type FocalPointPolicy,
  type FocalPointPreviewFrame,
  type FocalPointSurfaceKind,
} from './focal-point-policy';
import { FocalPointSurface, type ImageSize } from './FocalPointSurface';
import { useFocalPointPicker } from './use-focal-point-picker';
import type { FocalPointSuggestionState } from './use-focal-point-suggestion';
import type { PhotoSource } from './use-photo-source';

const NS = 'property-market';
const K = `${NS}:photoFocalPoint`;

interface PhotoFocalPointDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Το URL του πρωτοτύπου — φορτώνει · έτοιμο · απέτυχε (ποτέ ατέρμονο «φορτώνει»). */
  readonly source: PhotoSource;
  readonly name: string;
  /** Η **δήλωση** του ανθρώπου — `null` ⇒ αυτόματο. */
  readonly declared: PhotoFocalPoint | null;
  readonly suggestion: FocalPointSuggestionState;
  /** `null` ⇒ «άφησε το αυτόματο» (`auto-fallback`) ή «κέντρο» (`declared-only`). */
  readonly onApply: (next: PhotoFocalPoint | null) => void;
  /** Απόν ⇒ `auto-fallback`. */
  readonly policy?: FocalPointPolicy;
  /** Τα κείμενα: κάρτα αγγελίας ή σχήμα βίντεο. Απόν ⇒ `listing`. */
  readonly surface?: FocalPointSurfaceKind;
  /** Απόν ⇒ τα πλαίσια της αγγελίας. */
  readonly frames?: readonly FocalPointPreviewFrame[];
}

/** Κλειστός πίνακας: η `t()` δέχεται **μέλος πίνακα**, ώστε ο γεννήτορας του slice (ADR-744) να βλέπει τα κλειδιά. */
const DESCRIPTION_KEYS: Readonly<Record<FocalPointSurfaceKind, string>> = {
  listing: `${K}.description`,
  video: `${K}.descriptionVideo`,
};

const suggestedPoint = (suggestion: FocalPointSuggestionState): PhotoFocalPoint | null =>
  suggestion.kind === 'ready' ? suggestion.point : null;

type EditorProps = Omit<PhotoFocalPointDialogProps, 'open' | 'source'> & { readonly src: string };

interface FooterProps {
  /** `undefined` ⇒ ακύρωση· `null` ⇒ αυτόματο· σημείο ⇒ δήλωση. */
  readonly onClose: (next: PhotoFocalPoint | null | undefined) => void;
  /** Τι επιστρέφει η «Εφαρμογή» — αποφασισμένο από τον επεξεργαστή (άγγιγμα ή υπάρχουσα δήλωση). */
  readonly applied: PhotoFocalPoint | null;
  readonly policy: FocalPointPolicy;
}

function FocalPointFooter({ onClose, applied, policy }: FooterProps) {
  const { t } = useTranslation([NS, 'common']);
  return (
    <DialogFooter className="gap-2 sm:justify-between">
      <Button type="button" variant="outline" onClick={() => onClose(null)}>
        {t(policy === 'declared-only' ? `${K}.useCenter` : `${K}.useAuto`)}
      </Button>
      <span className="flex gap-2">
        <Button type="button" variant="ghost" onClick={() => onClose(undefined)}>{t('common:buttons.cancel')}</Button>
        <Button type="button" onClick={() => onClose(applied)}>{t(`${K}.apply`)}</Button>
      </span>
    </DialogFooter>
  );
}

function FocalPointEditor({
  src, name, declared, suggestion, onApply, onOpenChange, frames,
  policy = DEFAULT_FOCAL_POINT_POLICY, surface = DEFAULT_FOCAL_POINT_SURFACE,
}: EditorProps) {
  const { t } = useTranslation([NS]);
  const picker = useFocalPointPicker(declared ?? suggestedPoint(suggestion));
  const [size, setSize] = useState<ImageSize | null>(null);
  const [failed, setFailed] = useState(false);
  const auto = suggestedPoint(suggestion);
  const { touched, suggest } = picker;

  // Η πρόταση που έφτασε **μετά** το άνοιγμα γίνεται αφετηρία — μόνο αν ο άνθρωπος δεν έχει μιλήσει ακόμη.
  useEffect(() => {
    if (declared === null && !touched && auto !== null) suggest(auto);
  }, [auto, declared, touched, suggest]);

  const close = (next: PhotoFocalPoint | null | undefined): void => {
    if (next !== undefined) onApply(next);
    onOpenChange(false);
  };
  const valueText = t(`${K}.valueText`, { x: Math.round(picker.point.x * 100), y: Math.round(picker.point.y * 100) });

  return (
    <>
      <section className="grid gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
        {failed ? (
          <p className="text-sm text-foreground">{t(`${K}.imageLoadFailed`)}</p>
        ) : (
          <FocalPointSurface
            src={src} alt={name} point={picker.point} suggestion={auto} size={size}
            surfaceLabel={t(`${K}.surfaceAria`)} valueText={valueText} handlers={picker.surfaceHandlers}
            onSize={setSize} onError={() => setFailed(true)}
          />
        )}
        <FocalPointPreviews
          src={src} size={size} point={picker.point} suggestion={suggestion} onAxis={picker.setAxis}
          policy={policy} surface={surface} frames={frames}
        />
      </section>
      <FocalPointFooter onClose={close} policy={policy} applied={appliedFocalPoint(policy, picker.point, touched, declared)} />
    </>
  );
}

export function PhotoFocalPointDialog(props: PhotoFocalPointDialogProps): React.ReactElement {
  const { t } = useTranslation([NS]);
  const { open, onOpenChange, source, ...editor } = props;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl">
        <DialogHeader>
          <DialogTitle>{t(`${K}.title`)}</DialogTitle>
          <DialogDescription>
            {t(DESCRIPTION_KEYS[editor.surface ?? DEFAULT_FOCAL_POINT_SURFACE])}
          </DialogDescription>
        </DialogHeader>
        {source.kind === 'ready' ? (
          <FocalPointEditor {...editor} onOpenChange={onOpenChange} src={source.src} />
        ) : (
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {t(source.kind === 'failed' ? `${K}.imageLoadFailed` : `${K}.imageLoading`)}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
