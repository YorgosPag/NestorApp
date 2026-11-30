/**
 * ADR-922 §5.1 — Η ρίζα των όψεων CAD στο Next: το `public/` δίπλα στον server.
 *
 * Production (Netcup/Coolify): το Dockerfile αντιγράφει το `public/` στο `/app/public` και το `server.js`
 * τρέχει με `WORKDIR /app` ⇒ `<cwd>/public`. Dev: η ρίζα του repo. Το ίδιο πρότυπο με το
 * `src/lib/data/server-json-file.ts`. ΔΕΝ προβάλλεται στα Cloud Functions (εκεί η ρίζα είναι το
 * `functions/public`, βλ. `functions/src/shared/cad-font-root.ts`).
 *
 * @module services/dxf-raster/cad-fonts/next-cad-font-files
 */

import * as path from 'node:path';

import { fontFilesUnder, type CadFontBytesOf } from './cad-font-files';

export const nextCadFontBytesOf: CadFontBytesOf = fontFilesUnder(path.join(process.cwd(), 'public'));
