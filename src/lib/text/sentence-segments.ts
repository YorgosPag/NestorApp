/**
 * @fileoverview **Χωρισμός κειμένου σε προτάσεις** — ο ΕΝΑΣ τρόπος του προϊόντος (UAX#29, `Intl.Segmenter`).
 * @module lib/text/sentence-segments
 * @related lib/text/line-break-opportunities (το αδελφό: όρια **λέξεων** με τον ίδιο `Intl.Segmenter`)
 *
 * 🔑 **Γιατί `Intl.Segmenter('sentence')`** και όχι regex `[.!?]`: ο browser ήδη ξέρει τα όρια προτάσεων του Unicode
 *    (UAX#29 · Baseline: Chrome 87 / Safari 14.1 / Firefox 125) — συντομογραφίες τύπου «π.χ.» που ακολουθούνται από
 *    πεζό, αριθμούς «3.5», το ελληνικό ερωτηματικό U+037E. Ένα regex θα έκοβε το «π.χ. η εταιρεία» σε τρία κομμάτια.
 * 🔑 **Το ελληνικό «;»**: στα ελληνικά πληκτρολογείται συνήθως το **U+003B** (λατινικό semicolon) ως ερωτηματικό. Η
 *    ρύθμιση `el` του CLDR (segments/el.xml) το μετρά ως **τέλος πρότασης**, ό,τι κι αν ακολουθεί — μετρημένο στο ICU
 *    78.3 / CLDR 48: «σπίτια; και» ⇒ δύο προτάσεις στα `el`, μία στα `en`. Για να μην εξαρτάται το αποτέλεσμα από το
 *    αν η μηχανή του browser φέρνει τη ρύθμιση, **για τα ελληνικά** κάθε U+003B γίνεται U+037E πριν τον χωρισμό και
 *    επιστρέφει μετά — η ΙΔΙΑ σημασία με το CLDR, σε κάθε μηχανή.
 * 🔑 Κάθε πρόταση επιστρέφεται **καθαρισμένη** (trim, χωρίς κενές)· οι αλλαγές γραμμής του χρήστη μετρούν ως όρια.
 *
 * ⛔ **ΚΑΘΑΡΟ MODULE** — μηδέν I/O, μηδέν DOM.
 */

/** Το λατινικό semicolon (U+003B), που οι Έλληνες γράφουν ως ερωτηματικό. */
const LATIN_SEMICOLON = ';';
/** Το επίσημο ελληνικό ερωτηματικό (U+037E) — όριο πρότασης κατά UAX#29. */
const GREEK_QUESTION_MARK = ';';

/**
 * Τα όρια βρίσκονται στο `prepared`, το κείμενο κόβεται από το `original` στις ΙΔΙΕΣ θέσεις (ίσο μήκος: η αντικατάσταση
 * είναι μία μονάδα UTF-16 με μία) — ό,τι έγραψε ο χρήστης επιστρέφει αυτούσιο, και τα δύο ερωτηματικά.
 */
function segmentParagraph(original: string, prepared: string, locale: string): string[] {
  const segmenter = new Intl.Segmenter(locale, { granularity: 'sentence' });
  const out: string[] = [];
  for (const { segment, index } of segmenter.segment(prepared)) {
    const sentence = original.slice(index, index + segment.length).trim();
    if (sentence.length > 0) out.push(sentence);
  }
  return out;
}

/**
 * Οι προτάσεις του `text`, με τη σειρά τους. `locale` = BCP 47 (π.χ. `el`, `en`) — αλλάζει τα όρια σε γλώσσες που
 * το απαιτούν. Κάθε παράγραφος (`\n`) χωρίζεται ξεχωριστά: πρόταση δεν περνά ποτέ από παράγραφο σε παράγραφο.
 */
export function splitSentences(text: string, locale: string): string[] {
  const isGreek = locale.toLowerCase().startsWith('el');
  return text.split(/\r?\n/).flatMap((paragraph) => {
    const prepared = isGreek ? paragraph.replaceAll(LATIN_SEMICOLON, GREEK_QUESTION_MARK) : paragraph;
    return segmentParagraph(paragraph, prepared, locale);
  });
}
