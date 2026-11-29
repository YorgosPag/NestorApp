/**
 * ADR-920 §14.13 Φ3 — **πού γράφει ένα ανέβασμα της φόρμας** (`tabUploadScope`): το κουμπί ΕΙΝΑΙ η δήλωση «τι σχέδιο».
 *
 *   Α1  «Προσθήκη τοπογραφικού» (γη ΚΑΙ βίλα) ⇒ ο σκοπός της εισόδου «Τοπογραφικό Διάγραμμα» — ώστε ο κριτής να το ξέρει
 *   Α2  «Προσθήκη κάτοψης» / χωρίς δήλωση ⇒ οι προεπιλογές της καρτέλας, όπως πριν
 *   Α3  τοπογραφικό από καρτέλα που ΔΕΝ το προσφέρει ⇒ σφάλμα προγραμματισμού, ποτέ σιωπηλή εκτροπή
 */

import { topographicEntryPoint } from '@/lib/listings/topographic-drawing-file-record';
import { dossierDrawingKindOf } from '@/lib/property-dossier/dossier-drawing-kind';
import type { DossierMediaOwner } from '@/services/property-dossier/dossier-media-publication';

import { tabUploadScope } from '../useOwnerPropertyDossierFiles';

const owner = (type: DossierMediaOwner['type']): DossierMediaOwner => ({ id: 'pdos_a', label: 'Σπίτι', userId: 'user-1', type });

describe('tabUploadScope', () => {
  const topo = topographicEntryPoint();

  it.each(['land', 'villa', 'detached_house'] as const)('Α1 %s + «Προσθήκη τοπογραφικού» ⇒ η είσοδος του τοπογραφικού', (type) => {
    expect(tabUploadScope(owner(type), 'floorplan', 'plot-plan'))
      .toMatchObject({ domain: topo.domain, category: topo.category, purpose: topo.purpose });
  });

  it('Α1β ο κριτής αναγνωρίζει ό,τι γράφει το κουμπί — σε βίλα, όπου μόνο ο σκοπός μπορεί να το πει', () => {
    const scope = tabUploadScope(owner('villa'), 'floorplan', 'plot-plan');
    expect(dossierDrawingKindOf('villa', { purpose: scope.purpose })).toBe('plot-plan');
    const plan = tabUploadScope(owner('villa'), 'floorplan', 'floor-plan');
    expect(dossierDrawingKindOf('villa', { purpose: plan.purpose })).toBe('floor-plan');
  });

  it('Α2 «Προσθήκη κάτοψης» = καμία δήλωση = οι προεπιλογές της καρτέλας', () => {
    expect(tabUploadScope(owner('villa'), 'floorplan', 'floor-plan')).toEqual(tabUploadScope(owner('villa'), 'floorplan'));
    expect(tabUploadScope(owner('villa'), 'floorplan').purpose).not.toBe(topo.purpose);
  });

  it('Α3 η καρτέλα φωτογραφιών ΔΕΝ προσφέρει τοπογραφικό ⇒ σφάλμα', () => {
    expect(() => tabUploadScope(owner('villa'), 'photos', 'plot-plan')).toThrow(/does not offer/);
  });
});
