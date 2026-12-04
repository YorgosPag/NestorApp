import { notFound } from 'next/navigation';

import { isTestHarnessRouteEnabled } from '@/config/test-harness-access';

import VideoEditorLayoutHarness from './VideoEditorLayoutHarness';
import { ASPECT_QUERY_PARAM, SURFACE_QUERY_PARAM } from './video-editor-layout-cases';

/**
 * ADR-957 §3.20 · CHECK 3.119 — harness του χώρου εργασίας του επεξεργαστή βίντεο («καμία κύλιση»).
 *
 * Ακολουθεί **ακριβώς** το μοτίβο των `/test-harness/address-field-width` (3.82) και
 * `/test-harness/contact-evidence-states` (3.117): φρουρός έκθεσης = το SSoT `isTestHarnessRouteEnabled()`,
 * **404 σε παραγωγή**. Η αναλογία έρχεται από το `?aspect=9x16|16x9` (απουσία ⇒ 9:16)· ο ξενιστής από το
 * `?surface=page|reel` (απουσία ⇒ page) — §3.20 (δ).
 */
export default async function VideoEditorLayoutHarnessPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isTestHarnessRouteEnabled()) notFound();
  const params = await searchParams;
  const aspect = params[ASPECT_QUERY_PARAM];
  const surface = params[SURFACE_QUERY_PARAM];
  return (
    <VideoEditorLayoutHarness
      aspect={typeof aspect === 'string' ? aspect : undefined}
      surface={typeof surface === 'string' ? surface : undefined}
    />
  );
}
