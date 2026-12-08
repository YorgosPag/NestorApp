/**
 * «Έργα (0)»: η στήλη έργων της πλοήγησης συνέκρινε το `linkedCompanyId` (επαφή εντολέα,
 * ADR-232 · ADR-787 Α4) με εταιρεία-χώρο ⇒ καμία αντιστοιχία ⇒ άδεια στήλη.
 * Η ΜΙΑ απάντηση: `projectBelongsToCompany` (κατά `companyId`).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { projectBelongsToCompany } from '../project-company-membership';

describe('projectBelongsToCompany', () => {
  const project = { companyId: 'comp_x', linkedCompanyId: 'cont_y' };

  it('έργο με companyId=comp_x και linkedCompanyId=cont_y εμφανίζεται κάτω από τη comp_x', () => {
    expect(projectBelongsToCompany(project, { id: 'comp_x' })).toBe(true);
  });

  it('ΔΕΝ εμφανίζεται κάτω από την επαφή εντολέα ούτε κάτω από άλλη εταιρεία', () => {
    expect(projectBelongsToCompany(project, { id: 'cont_y' })).toBe(false);
    expect(projectBelongsToCompany(project, { id: 'comp_z' })).toBe(false);
  });

  it('χωρίς εταιρεία ή χωρίς companyId ⇒ false (όχι undefined === undefined)', () => {
    expect(projectBelongsToCompany(project, null)).toBe(false);
    expect(projectBelongsToCompany(project, undefined)).toBe(false);
    expect(projectBelongsToCompany({ companyId: undefined }, { id: '' })).toBe(false);
  });
});

describe('οι καταναλωτές της πλοήγησης ρωτούν το ΕΝΑ κατηγόρημα', () => {
  const NAV_ROOT = path.resolve(__dirname, '../../..');
  const CONSUMERS = [
    'components/DesktopMultiColumn.tsx',
    'components/MobileNavigation.tsx',
    'components/desktop-nav-handlers.ts',
    'core/ContextualNavigationHandler.tsx',
  ];

  // Η ΚΛΗΣΗ μόνη της δεν αρκεί: κλήση χωρίς εισαγωγή = ReferenceError στην εκτέλεση (review c0o).
  const IMPORT = /import\s*\{[^}]*\bprojectBelongsToCompany\b[^}]*\}\s*from\s*'[^']*\/project-company-membership'/;

  it.each(CONSUMERS)('%s: ΕΙΣΑΓΕΙ και καλεί projectBelongsToCompany, και δεν συγκρίνει linkedCompanyId με εταιρεία', (rel) => {
    const src = fs.readFileSync(path.join(NAV_ROOT, rel), 'utf8');
    expect(src).toMatch(IMPORT);
    expect(src).toMatch(/projectBelongsToCompany\(/);
    expect(src).not.toMatch(/linkedCompanyId\s*===|===\s*\w+(\?)?\.linkedCompanyId/);
    expect(src).not.toMatch(/\.companyId\s*===\s*\w+(\?)?\.id\b/);
  });
});
