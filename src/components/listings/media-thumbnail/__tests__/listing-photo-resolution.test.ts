/**
 * ADR-866 §2.12 — ο κριτής ανάλυσης φωτογραφίας αγγελίας, το subject των bytes και η άγκυρα του κουτιού.
 */

import {
  LISTING_PHOTO_MIN_LONG_EDGE_PX,
  LISTING_PHOTO_MIN_SHORT_EDGE_PX,
  listingPhotoResolutionOf,
} from '../listing-photo-resolution';
import { dossierMediaView, guardedMediaSubject, legacyMediaSubject } from '../listing-media-subject';
import { fileDisplayUrlOf } from '@/lib/files/file-display-url';
import { LISTING_MEDIA_THUMB_BOX, LISTING_MEDIA_THUMB_CLASS } from '../listing-media-thumb-box';

describe('listingPhotoResolutionOf', () => {
  it('το μικρό όριο παράγεται από τον λόγο της κάρτας (3:2): 1024 ⇒ 683 — το κοινό ελάχιστο Airbnb/Vrbo/Google', () => {
    expect(LISTING_PHOTO_MIN_LONG_EDGE_PX).toBe(1024);
    expect(LISTING_PHOTO_MIN_SHORT_EDGE_PX).toBe(683);
  });

  it('χωρίς μέτρηση ⇒ unknown, ποτέ «χαμηλή»', () => {
    expect(listingPhotoResolutionOf(null)).toEqual({ kind: 'unknown' });
  });

  it('ακριβώς στο ελάχιστο ⇒ ok, σε οριζόντια ΚΑΙ κάθετη', () => {
    expect(listingPhotoResolutionOf({ width: 1024, height: 683 })).toEqual({ kind: 'ok' });
    expect(listingPhotoResolutionOf({ width: 683, height: 1024 })).toEqual({ kind: 'ok' });
  });

  it('ένα pixel κάτω σε οποιαδήποτε πλευρά ⇒ low, με τις διαστάσεις', () => {
    expect(listingPhotoResolutionOf({ width: 1023, height: 800 })).toEqual({ kind: 'low', width: 1023, height: 800 });
    expect(listingPhotoResolutionOf({ width: 2000, height: 682 })).toEqual({ kind: 'low', width: 2000, height: 682 });
  });
});

describe('subject των bytes', () => {
  it('εγγραφή φακέλου: η μόνιμη άδεια πέφτει ⇒ ο αναγνώστης δίνει τη διαδρομή του φρουρούμενου proxy', () => {
    const subject = guardedMediaSubject({
      downloadUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg?alt=media&token=t',
      storagePath: 'owner_properties/u1/a.jpg',
      contentType: 'image/jpeg',
    });
    const resolved = fileDisplayUrlOf(subject);
    expect(resolved.kind).toBe('url');
    if (resolved.kind === 'url') {
      expect(resolved.origin).toBe('derived');
      expect(resolved.url.startsWith('/')).toBe(true);
      expect(resolved.preview).not.toBeNull();
    }
  });

  it('εγγραφή φακέλου: ΚΑΙ η μικρογραφία περνά από τον φρουρούμενο proxy — ποτέ το μόνιμο token URL (ADR-866 §2.13)', () => {
    const subject = guardedMediaSubject({
      storagePath: 'people/u1/files/file_1.pdf',
      contentType: 'application/pdf',
      thumbnailUrl:
        'https://firebasestorage.googleapis.com/v0/b/x/o/people%2Fu1%2Ffiles%2Ffile_1_thumb.webp?alt=media&token=t',
    });
    expect(subject.thumbnailUrl).toBe('/api/storage/file/people/u1/files/file_1_thumb.webp');
  });

  it('εγγραφή φακέλου: μικρογραφία που δεν ονομάζει αντικείμενο ⇒ καμία (όχι αυτούσιο ξένο URL)', () => {
    expect(guardedMediaSubject({ storagePath: 'people/u1/a.jpg', thumbnailUrl: 'https://example.com/t.webp' }).thumbnailUrl).toBeNull();
    expect(guardedMediaSubject({ storagePath: 'people/u1/a.jpg' }).thumbnailUrl).toBeNull();
  });

  it('παλιό media[]: τύπος από το μητρώο ⇒ υπάρχει παράγωγο (όχι το πρωτότυπο ανά γραμμή)', () => {
    const subject = legacyMediaSubject({ storagePath: 'owner_properties/u1/draft/IMG_1.JPG' });
    expect(subject.contentType).toBe('image/jpeg');
    const resolved = fileDisplayUrlOf(subject);
    expect(resolved.kind === 'url' && resolved.preview !== null).toBe(true);
  });

  it('παλιό media[]: PDF ⇒ όχι εικόνα, όχι παράγωγο', () => {
    const subject = legacyMediaSubject({ storagePath: 'owner_properties/u1/draft/plan.pdf' });
    expect(subject.contentType).toBe('application/pdf');
    const resolved = fileDisplayUrlOf(subject);
    expect(resolved.kind === 'url' && resolved.preview).toBeNull();
  });
});

describe('κουτί μικρογραφίας', () => {
  it('η κλάση Tailwind λέει τα ίδια px με το κουτί του `sizes` (1 μονάδα = 4 px), σε 3:2', () => {
    const units = /^w-(\d+) h-(\d+)$/.exec(LISTING_MEDIA_THUMB_CLASS);
    expect(units).not.toBeNull();
    expect(Number(units?.[1]) * 4).toBe(LISTING_MEDIA_THUMB_BOX.width);
    expect(Number(units?.[2]) * 4).toBe(LISTING_MEDIA_THUMB_BOX.height);
    expect(LISTING_MEDIA_THUMB_BOX.width / LISTING_MEDIA_THUMB_BOX.height).toBe(3 / 2);
  });
});

describe('dossierMediaView', () => {
  const dxf = { ext: 'dxf', storagePath: 'people/u1/files/f.dxf', contentType: 'image/vnd.dxf', downloadUrl: 'https://x/f.dxf' };

  it('DXF με έτοιμη εικόνα δημοσίευσης ⇒ δείχνει το PNG της, με τις μετρημένες διαστάσεις και παράγωγο', () => {
    const view = dossierMediaView({
      ...dxf,
      publishRaster: { status: 'ready', width: 3000, height: 1750, renderedAt: '2026-11-29T00:00:00.000Z', method: 2 },
    });
    expect(view.source).toBe('publish-raster');
    expect(view.subject.storagePath?.endsWith('.dxf.publish.png')).toBe(true);
    expect(view.subject.contentType).toBe('image/png');
    expect(view.subject.downloadUrl).toBeNull();
    const resolved = fileDisplayUrlOf(view.subject);
    expect(resolved.kind === 'url' && resolved.preview !== null).toBe(true);
  });

  it('DXF χωρίς έτοιμη εικόνα ⇒ η εγγραφή, χωρίς τη μόνιμη άδεια', () => {
    const view = dossierMediaView({ ...dxf, publishRaster: { status: 'failed', failure: 'render-failed', failedAt: 'x' } });
    expect(view.source).toBe('record');
    expect(view.subject.storagePath).toBe(dxf.storagePath);
    expect(view.subject.downloadUrl).toBeNull();
  });
});
