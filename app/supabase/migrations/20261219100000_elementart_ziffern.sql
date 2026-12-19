-- Elementart darf Ziffern enthalten
--
-- Die Arten „Kohlendioxidlöscher“ (Feuerlöscher) und „CO₂-Auslöseeinrichtung“ (RWA) haben den Schlüssel „co2“
-- (src/lib/anlagenarten.ts). Die Prüfregel aus 20261022120000 ließ nur Kleinbuchstaben und Unterstriche zu, deshalb ließen sich
-- solche Elemente nicht speichern. Die neue Regel ist weiter als die alte, vorhandene Zeilen bleiben gültig.

alter table anlage_element
  drop constraint anlage_element_elementart_check,
  add constraint anlage_element_elementart_check check (elementart is null or elementart ~ '^[a-z][a-z0-9_]*$');
