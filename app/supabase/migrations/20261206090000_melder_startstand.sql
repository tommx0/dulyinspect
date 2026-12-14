-- Startstand der Melder und Wartung mit Inspektion an einem Termin (docs/KONZEPT-MELDER-STARTSTAND-UND-KOMBITERMIN.md)
--
-- 1. Prüfstand übernehmen: Ein Admin trägt für Elemente, die in der App noch nie in einer Prüfart geprüft wurden, den Tag
--    der letzten Prüfung aus dem Vorprotokoll ein. Das ist kein Prüfergebnis: Es steht in anlage_element.stand_uebernommen
--    (je Prüfart Tag, Quelle, wer, wann) und zählt für den Vorschlag der Teilprüfung wie ein Prüfstand. Eine spätere
--    Prüfung in der App ersetzt die Übernahme.
-- 2. „Schließt ein“ mit Checkliste: pruefart.einschluss_checkliste fragt in der Prüfung auch die Punkte der Checkliste
--    der eingeschlossenen Prüfart ab. Die Prüfung hält deren Version in anlagenpruefung.einschluss_version_id fest,
--    die Antworten tragen die Punkt-ID mit dem Präfix „ein:“.

-- 1. Prüfstand übernehmen ----------------------------------------------------------------------------------------------

alter table anlage_element add column stand_uebernommen jsonb not null default '{}'::jsonb;
comment on column anlage_element.stand_uebernommen is
  'Je Prüfart (ID) ein aus einem Vorprotokoll übernommener Prüfstand: {"tag", "quelle", "von", "am"} (setzt nur die Datenbank)';
insert into log_bezeichnung (tabelle, spalte, text) values ('anlage_element', 'stand_uebernommen', 'Prüfstand übernommen')
on conflict (tabelle, spalte) do nothing;

-- Wie zuletzt_geprueft_am und geprueft_je_pruefart setzt die Spalte nur die Datenbank
create or replace function element_zuletzt_schuetzen() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Ausnahme: Fortschreiben nach einer Prüfung, Übernahme und Wiederherstellen einer Datensicherung
  if coalesce(current_setting('app.element_stand', true), '') <> 'ja' and coalesce(current_setting('session.revision', true), '') <> 'ja' then
    new.zuletzt_geprueft_am := case when tg_op = 'INSERT' then null else old.zuletzt_geprueft_am end;
    new.geprueft_je_pruefart := case when tg_op = 'INSERT' then '{}'::jsonb else old.geprueft_je_pruefart end;
    new.stand_uebernommen := case when tg_op = 'INSERT' then '{}'::jsonb else old.stand_uebernommen end;
  end if;
  return new;
end $$;

-- Prüfstand übernehmen: für die Prüfart und die Prüfart, die sie einschließt. Übersprungen werden stillgelegte Elemente
-- und solche, die in der Prüfart schon einen Stand aus der App haben. Ergebnis: Zahl der geänderten Elemente.
create function elemente_stand_uebernehmen(p_element_ids uuid[], p_pruefart_id uuid, p_tag date, p_quelle text)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  pa pruefart;
  arten text[];
  anlagen uuid[];
  eintrag jsonb;
  n integer;
begin
  if not ist_admin() then raise exception 'Nur Admins können einen Prüfstand übernehmen'; end if;
  select * into pa from pruefart where id = p_pruefart_id;
  if pa.id is null then raise exception 'Prüfart nicht gefunden'; end if;
  if p_tag is null or p_tag > current_date then raise exception 'Das Datum der Prüfung darf nicht in der Zukunft liegen'; end if;
  if p_tag < (current_date - make_interval(months => pa.elemente_zyklus_monate))::date then
    raise exception 'Das Datum liegt mehr als % Monate zurück: Die Elemente wären ohnehin fällig', pa.elemente_zyklus_monate;
  end if;
  if coalesce(trim(p_quelle), '') = '' then raise exception 'Bitte die Quelle angeben (z. B. Prüfprotokoll vom …)'; end if;
  if exists (select 1 from anlage_element e join anlage a on a.id = e.anlage_id
              where e.id = any(p_element_ids) and a.anlagentyp_id <> pa.anlagentyp_id) then
    raise exception 'Die Prüfart gehört nicht zum Anlagentyp dieser Elemente';
  end if;
  arten := array_remove(array[pa.id::text, pa.schliesst_ein_id::text], null);
  eintrag := jsonb_build_object('tag', p_tag, 'quelle', trim(p_quelle), 'von', auth.uid(), 'am', now());

  perform set_config('app.element_stand', 'ja', true);
  with geaendert as (
    update anlage_element e set
           stand_uebernommen = e.stand_uebernommen || x.neu_uebernommen,
           geprueft_je_pruefart = e.geprueft_je_pruefart || x.neu_stand,
           zuletzt_geprueft_am = greatest(e.zuletzt_geprueft_am, p_tag)
      from (select e2.id,
                   jsonb_object_agg(k, eintrag) as neu_uebernommen,
                   jsonb_object_agg(k, p_tag) as neu_stand
              from anlage_element e2, unnest(arten) k
             where e2.id = any(p_element_ids) and e2.aktiv
               -- noch nie in der App geprüft (ein übernommener Stand darf ersetzt werden)
               and (e2.geprueft_je_pruefart -> k is null or e2.stand_uebernommen ? k)
             group by e2.id) x
     where x.id = e.id
    returning e.anlage_id)
  select count(*), array_agg(distinct anlage_id) into n, anlagen from geaendert;
  perform set_config('app.element_stand', '', true);
  perform bestand_faelligkeit_neu(coalesce(anlagen, '{}'));
  return n;
end $$;
revoke execute on function elemente_stand_uebernehmen(uuid[], uuid, date, text) from public, anon;
grant execute on function elemente_stand_uebernehmen(uuid[], uuid, date, text) to authenticated;

-- Übernahme zurücknehmen (Prüfart und eingeschlossene): Der Stand fällt auf den aus der App zurück, sonst „noch nie“.
create function elemente_stand_zuruecknehmen(p_element_ids uuid[], p_pruefart_id uuid)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  arten text[];
  anlagen uuid[];
  n integer;
begin
  if not ist_admin() then raise exception 'Nur Admins können einen übernommenen Prüfstand zurücknehmen'; end if;
  select array_remove(array[id::text, schliesst_ein_id::text], null) into arten from pruefart where id = p_pruefart_id;
  if arten is null then raise exception 'Prüfart nicht gefunden'; end if;
  perform set_config('app.element_stand', 'ja', true);
  with geaendert as (
    update anlage_element e set
           stand_uebernommen = e.stand_uebernommen - x.weg,
           geprueft_je_pruefart = e.geprueft_je_pruefart - x.weg,
           -- spätere von: letzte Prüfung in der App (aus den Ergebnissen) und verbleibende Übernahmen anderer Prüfarten
           zuletzt_geprueft_am = greatest(
             (select max(coalesce(p.beendet_am, p.begonnen_am)::date)
                from element_ergebnis r join anlagenpruefung p on p.id = r.anlagenpruefung_id
               where r.element_id = e.id and r.status <> 'nicht_zugaenglich' and p.status = 'geprueft' and p.ergebnis is not null),
             (select max((v ->> 'tag')::date) from jsonb_each(e.stand_uebernommen - x.weg) j (k, v)))
      from (select e2.id, array_agg(k) as weg
              from anlage_element e2, unnest(arten) k
             where e2.id = any(p_element_ids) and e2.stand_uebernommen ? k
             group by e2.id) x
     where x.id = e.id
    returning e.anlage_id)
  select count(*), array_agg(distinct anlage_id) into n, anlagen from geaendert;
  perform set_config('app.element_stand', '', true);
  perform bestand_faelligkeit_neu(coalesce(anlagen, '{}'));
  return n;
end $$;
revoke execute on function elemente_stand_zuruecknehmen(uuid[], uuid) from public, anon;
grant execute on function elemente_stand_zuruecknehmen(uuid[], uuid) to authenticated;

-- Fortschreiben nach dem Abschluss (wie 20261110090000): Eine Prüfung in der App ersetzt die Übernahme
create or replace function pruefung_faelligkeit_fortschreiben(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  p anlagenpruefung;
  tag date;
  arten text[];
begin
  select * into p from anlagenpruefung where id = p_id;
  if p.id is null then return; end if;
  tag := coalesce(p.beendet_am, p.begonnen_am)::date;
  -- auch für die Prüfarten, die diese Prüfart einschließt (pruefart.schliesst_ein_id)
  select array_agg(a.id::text) into arten
    from pruefart pa join pruefart a on a.id in (pa.id, pa.schliesst_ein_id) where pa.id = p.pruefart_id;
  perform set_config('app.element_stand', 'ja', true);
  update anlage_element e set
         zuletzt_geprueft_am = greatest(coalesce(e.zuletzt_geprueft_am, tag), tag),
         geprueft_je_pruefart = (e.geprueft_je_pruefart - arten) || coalesce((
           select jsonb_object_agg(k, case when e.stand_uebernommen ? k then tag
                                           else greatest(coalesce((e.geprueft_je_pruefart ->> k)::date, tag), tag) end)
             from unnest(arten) k), '{}'::jsonb),
         stand_uebernommen = e.stand_uebernommen - arten
    from element_ergebnis r
   where r.anlagenpruefung_id = p.id and r.element_id = e.id and r.status <> 'nicht_zugaenglich';
  perform set_config('app.element_stand', '', true);
  insert into anlage_faelligkeit (anlage_id, pruefart_id, letzte_pruefung_am, letztes_ergebnis)
    select p.anlage_id, k::uuid, tag, p.ergebnis from unnest(arten) k
    on conflict (anlage_id, pruefart_id) do update
      set letzte_pruefung_am = excluded.letzte_pruefung_am, letztes_ergebnis = excluded.letztes_ergebnis
      where anlage_faelligkeit.letzte_pruefung_am is null or anlage_faelligkeit.letzte_pruefung_am <= excluded.letzte_pruefung_am;
  -- Ein Nachtermin mit älterem Datum ändert die letzte Prüfung nicht, wohl aber die Fälligkeit der Elemente
  perform bestand_faelligkeit_neu(array[p.anlage_id]);
end $$;
revoke execute on function pruefung_faelligkeit_fortschreiben(uuid) from public, anon, authenticated;

-- 2. „Schließt ein“ mit Checkliste -------------------------------------------------------------------------------------

alter table pruefart add column einschluss_checkliste boolean not null default false;
comment on column pruefart.einschluss_checkliste is
  'Die Prüfung fragt auch die Checkliste der eingeschlossenen Prüfart ab (z. B. Wartung mit den Punkten der Inspektion)';
insert into log_bezeichnung (tabelle, spalte, text) values ('pruefart', 'einschluss_checkliste', 'Checkliste der eingeschlossenen Prüfart mit abfragen')
on conflict (tabelle, spalte) do nothing;

alter table anlagenpruefung add column einschluss_version_id uuid references checkliste_version (id);
comment on column anlagenpruefung.einschluss_version_id is
  'Version der Checkliste der eingeschlossenen Prüfart, deren Punkte diese Prüfung mit abfragt (Antworten mit Präfix „ein:“)';
insert into log_bezeichnung (tabelle, spalte, text) values ('anlagenpruefung', 'einschluss_version_id', 'Eingeschlossene Checkliste')
on conflict (tabelle, spalte) do nothing;

-- Beim Beginn: freigegebene Version der eingeschlossenen Checkliste festhalten, wenn das Gerät sie nicht mitbringt.
-- Danach bleibt sie (die Geräte laden die ganze Zeile hoch, auch mit einem älteren Stand).
create function anlagenpruefung_einschluss_setzen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('session.revision', true), '') = 'ja' then return new; end if;
  if tg_op = 'UPDATE' then
    new.einschluss_version_id := old.einschluss_version_id;
    return new;
  end if;
  if new.einschluss_version_id is null then
    select v.id into new.einschluss_version_id
      from pruefart pa
      join pruefart z on z.id = pa.schliesst_ein_id
      join checkliste_version v on v.checkliste_id = z.checkliste_id and v.status = 'freigegeben'
     where pa.id = new.pruefart_id and pa.einschluss_checkliste
     order by v.version desc limit 1;
  end if;
  return new;
end $$;
create trigger anlagenpruefung_einschluss_setzen before insert or update on anlagenpruefung
  for each row execute function anlagenpruefung_einschluss_setzen();

-- Text eines Prüfpunkts für das Änderungsprotokoll, auch aus der eingeschlossenen Checkliste
create or replace function log_punkt(p_anlagenpruefung_id text, p_punkt_id text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select p ->> 'text' from anlagenpruefung ap join checkliste_version v on v.id = ap.checkliste_version_id,
            jsonb_array_elements(v.punkte) p
      where ap.id::text = p_anlagenpruefung_id and p ->> 'id' = p_punkt_id limit 1),
    (select p ->> 'text' from anlagenpruefung ap join checkliste_version v on v.id = ap.einschluss_version_id,
            jsonb_array_elements(v.punkte) p
      where ap.id::text = p_anlagenpruefung_id and p_punkt_id like 'ein:%' and p ->> 'id' = substr(p_punkt_id, 5) limit 1),
    p_punkt_id);
$$;

-- Vorlage Brandmeldeanlage: Die Wartung fragt die Punkte der Inspektion mit ab
update pruefart p set einschluss_checkliste = true
  from anlagentyp t
 where t.id = p.anlagentyp_id and t.anlagenart = 'bma' and p.name = 'Wartung' and p.schliesst_ein_id is not null
   and not p.einschluss_checkliste;

notify pgrst, 'reload schema';
