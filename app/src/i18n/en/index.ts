// Englisches Wörterbuch: deutscher Text der Oberfläche → englischer Text (src/lib/sprache.ts).
// Je Bereich eine Datei, damit Übersetzungen nicht kollidieren. Fachbegriffe: docs/GLOSSAR-ENGLISCH.md.
// Fehlt ein Eintrag, zeigt die App den deutschen Text; src/i18n/vollstaendig.test.ts meldet fehlende Einträge.
import { ALLGEMEIN } from './allgemein'
import { SEITENA } from './seitenA'
import { SEITENB } from './seitenB'
import { KOMPONENTENA } from './komponentenA'
import { KOMPONENTENB } from './komponentenB'
import { PRUEFEN } from './pruefen'
import { LIB } from './lib'
import { DATEN } from './daten'
import { PROTOKOLL } from './protokoll'
import { SERVER } from './server'
import { EINHEITLICH } from './einheitlich'
import { BAUM } from './baum'
import { CHECKLISTEN } from './checklisten'
import { DATEIEN } from './dateien'

export const EN: Record<string, string> = {
  ...DATEIEN,
  ...ALLGEMEIN,
  ...SEITENA,
  ...SEITENB,
  ...KOMPONENTENA,
  ...KOMPONENTENB,
  ...PRUEFEN,
  ...LIB,
  ...DATEN,
  ...PROTOKOLL,
  ...SERVER,
  ...BAUM,
  ...CHECKLISTEN,
  ...EINHEITLICH,
}
