-- Version 2.97.0: Eine freigegebene Checklisten-Version kann für ungültig erklärt werden.
-- Eigene Migration, weil ein neuer Enum-Wert in derselben Transaktion noch nicht verwendbar ist;
-- Spalten, Regeln und Funktionen dazu stehen in 20261218091000_checkliste_ungueltig.sql.

alter type version_status add value if not exists 'ungueltig';
