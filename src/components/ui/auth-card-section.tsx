'use client';

/**
 * @fileoverview **Η ΚΑΡΤΑ ΜΙΑΣ ΟΘΟΝΗΣ ΧΩΡΙΣ ΣΥΝΔΕΣΗ** — ό,τι ανοίγει ένας άνθρωπος από email (ADR-841 §7 Α21.21 Φάση Β).
 * @related app/(auth)/layout.tsx · hooks/useLayoutClasses.ts (`cardAuthWidth`) · ADR-797 / CHECK 3.63
 * @module components/ui/auth-card-section
 *
 * 🔴 **ΕΞΗΧΘΗ ΟΤΑΝ ΕΡΧΟΤΑΝ Η ΠΕΜΠΤΗ ΑΝΤΙΓΡΑΦΗ** (N.0.2): η ίδια `<section>` — πλάτος κάρτας auth, περίγραμμα, στρογγυλεμένη
 * γωνία, εσωτερικό κενό — ζούσε γραμμένη με το χέρι σε τέσσερις οθόνες (`GuestContactContent` · `EmailPreferencesPanel` ·
 * `NotificationPermalinkUnavailable` · `ShowcaseEmailConfirmationContent`). Η επόμενη αλλαγή της κάρτας θα έφτανε στις μισές.
 *
 * 🔑 **Το πλάτος το κατέχει η κάρτα — με ΟΝΟΜΑ** (ADR-797): το `(auth)/layout.tsx` κεντράρει και δεν δηλώνει `measure`.
 * ⚠️ Το `gap` είναι **κλειστό σύνολο** και όχι ελεύθερο `className`: οι τέσσερις οθόνες είχαν 3 · 4 · 5 — μηδέν οπτική αλλαγή
 * στη μετακόμιση, και καμία πόρτα για πέμπτη χειρόγραφη τιμή. Το `2` μπήκε στο σύνολο (ADR-945 §8.4 Φ3α): οι μικρές κάρτες
 * κατάστασης του `document-request` (φόρτωση · αποτυχία · αποτέλεσμα) το ζητούσαν ήδη, και χωρίς κλειδί έπαιρναν **κανένα** κενό.
 */

import React from 'react';

import { useLayoutClasses } from '@/hooks/useLayoutClasses';

const GAP_CLASSES = { 2: 'gap-2', 3: 'gap-3', 4: 'gap-4', 5: 'gap-5' } as const;

export type AuthCardGap = keyof typeof GAP_CLASSES;

/**
 * Το πλάτος — **κλειστό σύνολο ονομάτων** του `useLayoutClasses`, όπως το `gap`. `auth` = κάθε μικρή κάρτα (σύνδεση ·
 * πρόσκληση · κωδικός · αποτέλεσμα)· `wide` = φόρμα **δύο στηλών** (`AuthCardColumns`, ADR-945 §8.4 Φ3α). Ποτέ ελεύθερο
 * `max-w-*`: η επόμενη σελίδα που θα ήθελε «λίγο φαρδύτερη» ζητά όνομα, και το όνομα το βλέπει η αναθεώρηση.
 */
export type AuthCardWidth = 'auth' | 'wide';

type AuthCardSectionProps = Omit<React.ComponentPropsWithoutRef<'section'>, 'className'> & {
  readonly gap?: AuthCardGap;
  readonly width?: AuthCardWidth;
};

export function AuthCardSection({ gap = 4, width = 'auth', children, ...rest }: AuthCardSectionProps): React.ReactElement {
  const layout = useLayoutClasses();
  const widthClass = width === 'wide' ? layout.cardWideWidth : layout.cardAuthWidth;
  return (
    <section {...rest} className={`${widthClass} flex flex-col ${GAP_CLASSES[gap]} rounded-lg border border-border bg-card p-6`}>
      {children}
    </section>
  );
}
