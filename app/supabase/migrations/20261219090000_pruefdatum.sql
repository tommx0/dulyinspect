-- Prüfdatum für nachträglich erfasste Prüfungen (z. B. ein handschriftliches Protokoll)
--
-- Bisher galt immer der Tag, an dem die Prüfung in der App beendet wurde. Mit anlagenpruefung.pruefdatum gibt der Hauptprüfer an,
-- an welchem Tag wirklich geprüft wurde. Dieser Tag zählt für Fälligkeit, Stand der Elemente, Kennzahlen und Protokoll. Die echten
-- Zeitpunkte (begonnen_am, beendet_am, abgeschlossen_am, Unterschriften) bleiben unverändert, das Protokoll nennt beide
-- („nacherfasst am …“). Ohne Angabe (null) ändert sich nichts.

alter table anlagenpruefung add column pruefdatum date;
comment on column anlagenpruefung.pruefdatum is
  'Nacherfassung: Tag, an dem wirklich geprüft wurde (null = Tag der Erfassung, beendet_am). Türen einer Türanlage übernehmen ihn von der Hauptprüfung';
insert into log_bezeichnung (tabelle, spalte, text) values ('anlagenpruefung', 'pruefdatum', 'Prüfdatum (nacherfasst)')
on conflict (tabelle, spalte) do nothing;

-- 1. Regeln ------------------------------------------------------------------------------------------------------------

create function anlagenpruefung_pruefdatum() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('session.revision', true), '') = 'ja' or coalesce(current_setting('anlagenpruefung.intern', true), '') = 'ja' then
    return new;
  end if;
  -- Tür einer Türanlage: das Datum kommt von der Hauptprüfung
  if new.teil_von_id is not null then
    new.pruefdatum := case when tg_op = 'UPDATE' then old.pruefdatum end;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.pruefdatum is not distinct from old.pruefdatum then return new; end if;
    if old.abgeschlossen_am is not null then
      raise exception 'Die Prüfung ist abgeschlossen und kann nicht mehr geändert werden';
    end if;
  end if;
  if new.pruefdatum > current_date then raise exception 'Das Prüfdatum darf nicht in der Zukunft liegen'; end if;
  if new.pruefdatum < date '2000-01-01' then raise exception 'Bitte das Prüfdatum prüfen: Es liegt vor dem Jahr 2000'; end if;
  return new;
end $$;
revoke execute on function anlagenpruefung_pruefdatum() from public, anon, authenticated;
create trigger anlagenpruefung_pruefdatum before insert or update on anlagenpruefung
  for each row execute function anlagenpruefung_pruefdatum();

-- 2. Korrektur nach dem Wiederöffnen -------------------------------------------------------------------------------------
-- Der erste Abschluss hat Fälligkeit und Stand der Elemente mit dem alten Tag fortgeschrieben, und das Fortschreiben geht nur
-- vorwärts. Wird das Datum korrigiert (z. B. beim Abschluss vergessen), muss der alte Tag weichen – sonst bliebe die nächste
-- Prüfung zu spät fällig. Ersetzt wird nur, was genau den alten Tag trägt; eine spätere andere Prüfung gilt weiter.
create function pruefung_tag_verschieben(p_id uuid, p_alt date, p_neu date) returns void
language plpgsql security definer set search_path = public as $$
declare
  p anlagenpruefung;
  arten uuid[];
begin
  select * into p from anlagenpruefung where id = p_id;
  if p.id is null or p_alt is null or p_neu is null or p_alt = p_neu then return; end if;
  select array_agg(a.id) into arten
    from pruefart pa join pruefart a on a.id in (pa.id, pa.schliesst_ein_id) where pa.id = p.pruefart_id;

  perform set_config('app.element_stand', 'ja', true);
  with andere as (
    -- übrige abgeschlossene Prüfungen derselben Elemente, je Prüfart (auch eingeschlossene)
    select r.element_id, a.id as pruefart_id, max(coalesce(q.pruefdatum, coalesce(q.beendet_am, q.begonnen_am)::date)) as tag
      from element_ergebnis r
      join anlagenpruefung q on q.id = r.anlagenpruefung_id
      join pruefart pa on pa.id = q.pruefart_id
      join pruefart a on a.id in (pa.id, pa.schliesst_ein_id)
     where q.anlage_id = p.anlage_id and q.id <> p.id and q.status = 'geprueft' and q.ergebnis is not null and r.status <> 'nicht_zugaenglich'
     group by 1, 2)
  update anlage_element e set
         geprueft_je_pruefart = e.geprueft_je_pruefart || coalesce((
           select jsonb_object_agg(k::text, greatest(p_neu, (select x.tag from andere x where x.element_id = e.id and x.pruefart_id = k)))
             from unnest(arten) k where (e.geprueft_je_pruefart ->> k::text)::date = p_alt), '{}'::jsonb),
         zuletzt_geprueft_am = case when e.zuletzt_geprueft_am = p_alt
           then greatest(p_neu, (select max(x.tag) from andere x where x.element_id = e.id),
                         (select max((v ->> 'tag')::date) from jsonb_each(e.stand_uebernommen) j (k, v)))
           else e.zuletzt_geprueft_am end
    from element_ergebnis r
   where r.anlagenpruefung_id = p.id and r.element_id = e.id and r.status <> 'nicht_zugaenglich';
  perform set_config('app.element_stand', '', true);

  update anlage_faelligkeit f set
         letzte_pruefung_am = greatest(p_neu, x.tag),
         letztes_ergebnis = case when x.tag > p_neu then x.ergebnis else f.letztes_ergebnis end
    from unnest(arten) k
    left join lateral (
      select coalesce(q.pruefdatum, coalesce(q.beendet_am, q.begonnen_am)::date) as tag, q.ergebnis
        from anlagenpruefung q join pruefart pa on pa.id = q.pruefart_id
       where q.anlage_id = p.anlage_id and q.id <> p.id and q.status = 'geprueft' and q.ergebnis is not null
         and (q.teil_von_id is null or q.abgeschlossen_am is not null) and k in (pa.id, pa.schliesst_ein_id)
       order by 1 desc, q.beendet_am desc limit 1) x on true
   where f.anlage_id = p.anlage_id and f.pruefart_id = k and f.letzte_pruefung_am = p_alt;
  perform bestand_faelligkeit_neu(array[p.anlage_id]);
end $$;
revoke execute on function pruefung_tag_verschieben(uuid, date, date) from public, anon, authenticated;

create function anlagenpruefung_pruefdatum_geaendert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t record;
begin
  if coalesce(current_setting('session.revision', true), '') = 'ja' then return null; end if;
  if new.revision > 0 then
    perform pruefung_tag_verschieben(new.id, coalesce(old.pruefdatum, old.beendet_am::date), coalesce(new.pruefdatum, new.beendet_am::date));
    for t in select id, coalesce(pruefdatum, beendet_am::date) as alt, coalesce(new.pruefdatum, beendet_am::date) as neu
               from anlagenpruefung where teil_von_id = new.id and status = 'geprueft' and ergebnis is not null loop
      perform pruefung_tag_verschieben(t.id, t.alt, t.neu);
    end loop;
  end if;
  perform set_config('anlagenpruefung.intern', 'ja', true);
  update anlagenpruefung set pruefdatum = new.pruefdatum where teil_von_id = new.id and pruefdatum is distinct from new.pruefdatum;
  perform set_config('anlagenpruefung.intern', '', true);
  return null;
end $$;
revoke execute on function anlagenpruefung_pruefdatum_geaendert() from public, anon, authenticated;
-- „aa“: vor anlagenpruefung_nach_aendern, das beim Abschluss den neuen Tag und das Ergebnis fortschreibt
create trigger anlagenpruefung_aa_pruefdatum after update on anlagenpruefung
  for each row when (new.teil_von_id is null and new.pruefdatum is distinct from old.pruefdatum)
  execute function anlagenpruefung_pruefdatum_geaendert();

-- 3. Der Prüftag in den vorhandenen Funktionen ---------------------------------------------------------------------------

-- Fortschreiben nach dem Abschluss (wie 20261206090000)
create or replace function pruefung_faelligkeit_fortschreiben(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  p anlagenpruefung;
  tag date;
  arten text[];
begin
  select * into p from anlagenpruefung where id = p_id;
  if p.id is null then return; end if;
  tag := coalesce(p.pruefdatum, coalesce(p.beendet_am, p.begonnen_am)::date);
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

-- Übernommenen Prüfstand zurücknehmen (wie 20261206090000)
create or replace function elemente_stand_zuruecknehmen(p_element_ids uuid[], p_pruefart_id uuid)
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
             (select max(coalesce(p.pruefdatum, coalesce(p.beendet_am, p.begonnen_am)::date))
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

-- Stand je Prüfart aus dem Verlauf (wie 20261110090000)
create or replace function element_stand_nachtragen(p_anlage_id uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.element_stand', 'ja', true);
  update anlage_element e set geprueft_je_pruefart = x.stand
    from (select element_id, jsonb_object_agg(pruefart_id, tag) as stand
            from (select r.element_id, a.id::text as pruefart_id, max(coalesce(p.pruefdatum, coalesce(p.beendet_am, p.begonnen_am)::date)) as tag
                    from element_ergebnis r
                    join anlagenpruefung p on p.id = r.anlagenpruefung_id
                    join pruefart pa on pa.id = p.pruefart_id
                    join pruefart a on a.id in (pa.id, pa.schliesst_ein_id)
                   where r.status <> 'nicht_zugaenglich' and p.status = 'geprueft' and p.ergebnis is not null
                     and (p_anlage_id is null or p.anlage_id = p_anlage_id)
                   group by 1, 2) y
           group by 1) x
   where x.element_id = e.id and e.geprueft_je_pruefart = '{}'::jsonb;
  perform set_config('app.element_stand', '', true);
end $$;

-- „Schließt ein“ nachträglich gesetzt (wie 20261117090000)
create or replace function pruefart_einschluss_nachtragen(p_pruefart_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  ziel uuid;
  anlagen uuid[];
begin
  select schliesst_ein_id into ziel from pruefart where id = p_pruefart_id;
  if ziel is null then return; end if;
  -- erst die Elemente (der Bestand rechnet seine Fälligkeit daraus), dann die Fälligkeit der Anlagen
  perform set_config('app.element_stand', 'ja', true);
  update anlage_element e set geprueft_je_pruefart = e.geprueft_je_pruefart || jsonb_build_object(ziel::text, x.tag)
    from (select r.element_id, max(coalesce(p.pruefdatum, coalesce(p.beendet_am, p.begonnen_am)::date)) as tag
            from element_ergebnis r join anlagenpruefung p on p.id = r.anlagenpruefung_id
           where p.pruefart_id = p_pruefart_id and p.status = 'geprueft' and p.ergebnis is not null
             and r.status <> 'nicht_zugaenglich'
           group by 1) x
   where x.element_id = e.id and coalesce((e.geprueft_je_pruefart ->> ziel::text)::date < x.tag, true);
  perform set_config('app.element_stand', '', true);
  insert into anlage_faelligkeit (anlage_id, pruefart_id, letzte_pruefung_am, letztes_ergebnis)
    select distinct on (p.anlage_id) p.anlage_id, ziel, coalesce(p.pruefdatum, coalesce(p.beendet_am, p.begonnen_am)::date), p.ergebnis
      from anlagenpruefung p
     where p.pruefart_id = p_pruefart_id and p.status = 'geprueft' and p.ergebnis is not null
     order by p.anlage_id, coalesce(p.pruefdatum, coalesce(p.beendet_am, p.begonnen_am)::date) desc, p.beendet_am desc
    on conflict (anlage_id, pruefart_id) do update
      set letzte_pruefung_am = excluded.letzte_pruefung_am, letztes_ergebnis = excluded.letztes_ergebnis
      where anlage_faelligkeit.letzte_pruefung_am is null or anlage_faelligkeit.letzte_pruefung_am < excluded.letzte_pruefung_am;
  select array_agg(distinct p.anlage_id) into anlagen
    from anlagenpruefung p where p.pruefart_id = p_pruefart_id and p.status = 'geprueft' and p.ergebnis is not null;
  perform bestand_faelligkeit_neu(coalesce(anlagen, '{}'));
end $$;

-- Kennzahlen der Startseite (wie 20261108090000)
CREATE OR REPLACE FUNCTION public.startseite_kennzahlen(p_heute date DEFAULT CURRENT_DATE)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with anlagen as (
    select a.id, t.anlagenart, a.naechste_pruefung_am
    from anlage a
    join anlagentyp t on t.id = a.anlagentyp_id
    join objekt o on o.id = a.objekt_id
    join endkunde k on k.id = o.endkunde_id
    where a.status = 'aktiv' and o.aktiv and k.aktiv and t.anlagenart <> 'tueranlage'
  ),
  pruefungen as (
    select p.ergebnis, coalesce(p.pruefdatum, coalesce(p.beendet_am, p.begonnen_am)::date) as am, t.anlagenart
    from anlagenpruefung p
    join anlage a on a.id = p.anlage_id
    join anlagentyp t on t.id = a.anlagentyp_id
    where p.status = 'geprueft' and t.anlagenart <> 'tueranlage' and (p.teil_von_id is null or p.abgeschlossen_am is not null)
  ),
  jahr as (select * from pruefungen where am >= date_trunc('year', p_heute)::date and am <= p_heute),
  monate as (
    select to_char(m, 'YYYY-MM') as monat, m::date as von, (m + interval '1 month')::date as bis
    from generate_series(date_trunc('month', p_heute) - interval '11 months', date_trunc('month', p_heute), interval '1 month') m
  )
  select jsonb_build_object(
    'anlagen', (select count(*) from anlagen),
    'anlagen_je_art', (select coalesce(jsonb_object_agg(anlagenart, n), '{}') from (select anlagenart, count(*) as n from anlagen group by 1) x),
    'elemente', (select count(*) from anlage_element e join anlagen a on a.id = e.anlage_id where e.aktiv),
    'ueberfaellig', (select count(*) from anlagen where naechste_pruefung_am < p_heute),
    'faellig_30', (select count(*) from anlagen where naechste_pruefung_am between p_heute and p_heute + 30),
    'geprueft_gesamt', (select count(*) from pruefungen),
    'geprueft_jahr', (select count(*) from jahr),
    'geprueft_vorjahr', (select count(*) from pruefungen
                         where am >= (date_trunc('year', p_heute) - interval '1 year')::date and am <= (p_heute - interval '1 year')::date),
    'jahr_je_art', (select coalesce(jsonb_object_agg(anlagenart, jsonb_build_object(
                      'gruen', g, 'gelb', y, 'rot', r)), '{}')
                    from (select anlagenart, count(*) filter (where ergebnis = 'gruen') as g, count(*) filter (where ergebnis = 'gelb') as y,
                                 count(*) filter (where ergebnis = 'rot') as r
                          from jahr group by 1) x),
    'monate', (select jsonb_agg(jsonb_build_object('monat', m.monat,
                 'gruen', (select count(*) from pruefungen p where p.am >= m.von and p.am < m.bis and p.ergebnis = 'gruen'),
                 'gelb', (select count(*) from pruefungen p where p.am >= m.von and p.am < m.bis and p.ergebnis = 'gelb'),
                 'rot', (select count(*) from pruefungen p where p.am >= m.von and p.am < m.bis and p.ergebnis = 'rot')) order by m.monat)
               from monate m),
    'maengel', (select jsonb_build_object(
                  '1', count(*) filter (where m.stufe = 1), '2', count(*) filter (where m.stufe = 2), '3', count(*) filter (where m.stufe = 3))
                from mangel m join anlagen a on a.id = m.anlage_id where m.status = 'offen')
  );
$function$;

-- Abschluss der Türanlage: ihre Türen übernehmen das Prüfdatum (wie 20261106090000)
create or replace function anlagenpruefung_teile_abschliessen() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t uuid;
begin
  if new.teil_von_id is not null or new.session_id is not null or new.abgeschlossen_am is null
     or (tg_op = 'UPDATE' and old.abgeschlossen_am is not null) then
    return null;
  end if;
  perform set_config('anlagenpruefung.intern', 'ja', true);
  update anlagenpruefung set abgeschlossen_am = new.abgeschlossen_am, pruefdatum = new.pruefdatum where teil_von_id = new.id and abgeschlossen_am is null;
  perform set_config('anlagenpruefung.intern', '', true);
  for t in select id from anlagenpruefung where teil_von_id = new.id and status = 'geprueft' and ergebnis is not null loop
    perform pruefung_faelligkeit_fortschreiben(t);
  end loop;
  return null;
end $$;

-- Abschluss (wie 20261108090000): Pflicht sind die am Prüfdatum fälligen Türen
create or replace function anlagenpruefung_abschluss() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  offen text;
  art text;
  auto ampel;
begin
  if new.session_id is not null or coalesce(current_setting('anlagenpruefung.intern', true), '') = 'ja'
     or coalesce(current_setting('session.revision', true), '') = 'ja' then
    return new;
  end if;

  -- --- Teilprüfung: Türergebnis, „Tür fertig“ oder „nicht geprüft“ – keine Unterschrift, keine Nummer, keine Sperre
  if new.teil_von_id is not null then
    new.abgeschlossen_am := null;
    new.protokoll_nr := null;
    if tg_op = 'UPDATE' then
      if old.abgeschlossen_am is not null or pruefung_gesperrt(old.id) then
        if (new.status, new.ergebnis, new.ergebnis_auto, new.ergebnis_begruendung, new.beendet_am, new.altmaengel,
            new.checkliste_version_id, new.nicht_geprueft_grund)
           is not distinct from
           (old.status, old.ergebnis, old.ergebnis_auto, old.ergebnis_begruendung, old.beendet_am, old.altmaengel,
            old.checkliste_version_id, old.nicht_geprueft_grund) then
          return old;  -- erneuter Sync desselben Stands
        end if;
        raise exception 'Die Prüfung ist abgeschlossen und kann nicht mehr geändert werden';
      end if;
      if new.revision is distinct from old.revision then
        raise exception 'Die Prüfung wurde inzwischen wieder geöffnet. Bitte den aktuellen Stand laden.';
      end if;
      -- Der Zeitpunkt „Tür fertig“ bleibt der erste, solange die Tür fertig ist
      if old.beendet_am is not null and new.beendet_am is not null then new.beendet_am := old.beendet_am; end if;
      if (new.status, new.ergebnis, new.ergebnis_auto, new.ergebnis_begruendung, new.altmaengel, new.nicht_geprueft_grund)
         is distinct from (old.status, old.ergebnis, old.ergebnis_auto, old.ergebnis_begruendung, old.altmaengel, old.nicht_geprueft_grund) then
        perform teil_geaendert(new.teil_von_id, auth.uid());
      end if;
    end if;
    if new.status = 'geprueft' then
      if new.beendet_am is null then raise exception 'Bitte die Tür fertig melden (Ende fehlt)'; end if;
      if new.ergebnis is null then raise exception 'Bitte ein Ergebnis für die Tür wählen'; end if;
    elsif new.status = 'nicht_geprueft' then
      new.ergebnis := null;
      new.ergebnis_auto := null;
      new.ergebnis_begruendung := null;
    end if;
    if new.status <> 'nicht_geprueft' then new.nicht_geprueft_grund := null; end if;
    return new;
  end if;

  -- --- Prüfung einer Anlage bzw. Hauptprüfung einer Türanlage
  if tg_op = 'INSERT' then
    new.abgeschlossen_am := null;
    new.revision := 0;
    new.protokoll_nr := null;
    new.unterschrift_am := case when new.unterschrift is null then null else now() end;
    new.kunde_unterschrift_am := case when new.kunde_unterschrift is null then null else now() end;
  else
    if old.abgeschlossen_am is not null then
      -- Erneuter Sync desselben Abschlusses ist harmlos, jede andere Änderung braucht pruefung_wieder_oeffnen.
      -- Sind die Unterschriftsdateien schon entfernt (Pfad leer, Zeitpunkt gesetzt), zählt der mitgeschickte Pfad nicht.
      if (new.status, new.ergebnis, new.ergebnis_auto, new.ergebnis_begruendung, new.beendet_am,
          new.kunde_name, new.altmaengel, new.checkliste_version_id)
         is not distinct from
         (old.status, old.ergebnis, old.ergebnis_auto, old.ergebnis_begruendung, old.beendet_am,
          old.kunde_name, old.altmaengel, old.checkliste_version_id)
         and (new.unterschrift is not distinct from old.unterschrift or (old.unterschrift is null and old.unterschrift_am is not null))
         and (new.kunde_unterschrift is not distinct from old.kunde_unterschrift or (old.kunde_unterschrift is null and old.kunde_unterschrift_am is not null)) then
        return old;
      end if;
      raise exception 'Die Prüfung ist abgeschlossen und kann nicht mehr geändert werden';
    end if;
    if new.revision is distinct from old.revision then
      raise exception 'Die Prüfung wurde inzwischen wieder geöffnet. Bitte den aktuellen Stand laden.';
    end if;
    new.abgeschlossen_am := null;
    new.protokoll_nr := old.protokoll_nr;
    -- Das Prüfdatum bleibt beim ersten Abschluss, auch nach einer Korrektur (Fälligkeit)
    if old.beendet_am is not null then new.beendet_am := old.beendet_am; end if;
    new.unterschrift_am := case when new.unterschrift is not distinct from old.unterschrift then old.unterschrift_am
                                when new.unterschrift is null then null else now() end;
    new.kunde_unterschrift_am := case when new.kunde_unterschrift is not distinct from old.kunde_unterschrift then old.kunde_unterschrift_am
                                      when new.kunde_unterschrift is null then null else now() end;
    -- Anderes Ergebnis oder andere Bewertung früherer Mängel: Unterschriften von Hauptprüfer und Kunde erlöschen,
    -- sofern nicht neu unterschrieben (die Bewertung trifft der Hauptprüfer)
    if (new.ergebnis, new.ergebnis_auto, new.ergebnis_begruendung, new.altmaengel)
       is distinct from (old.ergebnis, old.ergebnis_auto, old.ergebnis_begruendung, old.altmaengel) then
      if new.unterschrift is not distinct from old.unterschrift then new.unterschrift_am := null; end if;
      if new.kunde_unterschrift is not distinct from old.kunde_unterschrift then new.kunde_unterschrift_am := null; end if;
    end if;
  end if;

  -- Abschluss: das Gerät meldet die Prüfung beendet (Duplikate bleiben dabei Duplikate)
  if new.beendet_am is not null and new.status <> 'in_pruefung' then
    if new.status = 'nicht_geprueft' then
      raise exception 'Nicht geprüfte Anlagen bleiben einfach fällig – dafür gibt es keinen Eintrag mehr';
    end if;
    select ty.anlagenart into art from anlage a join anlagentyp ty on ty.id = a.anlagentyp_id where a.id = new.anlage_id;
    if art = 'tueranlage' then
      -- Alle fälligen aktiven Türen sind fertig oder mit Grund nicht geprüft; das Gesamtergebnis ist das schlechteste Türergebnis
      select string_agg(coalesce(a.etikett_id, a.kunden_bezeichnung, 'ohne Bezeichnung'), ', ' order by a.etikett_id, a.kunden_bezeichnung) into offen
        from anlage a
       where a.teil_von_id = new.anlage_id and a.status = 'aktiv' and tuer_pflicht(a.naechste_pruefung_am, coalesce(new.pruefdatum::timestamp at time zone 'UTC', new.begonnen_am))
         and not exists (select 1 from anlagenpruefung t
                          where t.teil_von_id = new.id and t.anlage_id = a.id and t.status in ('geprueft', 'nicht_geprueft'));
      if offen is not null then raise exception 'Noch nicht fertig: %', offen; end if;
      select max(t.ergebnis) into auto from anlagenpruefung t where t.teil_von_id = new.id and t.status = 'geprueft';
      if auto is null then raise exception 'Keine Tür geprüft – mindestens eine Tür der Türanlage muss geprüft sein'; end if;
      new.ergebnis_auto := auto;
      if new.ergebnis is null then new.ergebnis := auto; end if;
      if new.ergebnis < auto then raise exception 'Das Ergebnis der Türanlage kann nicht besser sein als das ihrer Türen'; end if;
      if new.ergebnis > auto and nullif(trim(new.ergebnis_begruendung), '') is null then
        raise exception 'Bitte begründen, warum das Ergebnis schlechter ist als das der Türen';
      end if;
    end if;
    if new.ergebnis is null then raise exception 'Bitte ein Ergebnis wählen'; end if;
    if new.unterschrift_am is null then
      raise exception 'Bitte unterschreiben – ohne Unterschrift des Prüfers kann die Anlage nicht abgeschlossen werden';
    end if;
    select string_agg(b.name, ', ' order by b.name) into offen
      from anlagenpruefung_mitpruefer m join benutzer b on b.id = m.benutzer_id
     where m.anlagenpruefung_id = new.id and m.status = 'zugelassen' and m.fertig_am is null;
    if offen is not null then raise exception 'Noch nicht fertig gemeldet: %', offen; end if;
    if new.kunde_unterschrift_am is not null and nullif(trim(new.kunde_name), '') is null then
      raise exception 'Bitte den Namen des Kunden angeben';
    end if;
    new.abgeschlossen_am := now();
    if new.status = 'geprueft' and new.protokoll_nr is null then
      new.protokoll_nr := naechste_protokoll_nr();
    end if;
  elsif new.status = 'geprueft' then
    raise exception 'Bitte die Prüfung abschließen (Ende fehlt)';
  end if;
  return new;
end $$;

-- Änderungen einer Revision: auch ein korrigiertes Prüfdatum (wie 20261106090000)
create or replace function revision_ergebnis() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rev int;
  st pruefung_status;
begin
  if coalesce(current_setting('session.revision', true), '') = 'ja' or new.session_id is not null then return null; end if;
  if new.teil_von_id is null then
    if new.revision > 0
       and (new.ergebnis, new.ergebnis_begruendung, new.altmaengel, new.pruefdatum)
           is distinct from (old.ergebnis, old.ergebnis_begruendung, old.altmaengel, old.pruefdatum) then
      insert into anlagenpruefung_aenderung (anlagenpruefung_id, revision, tabelle, datensatz_id, aktion, alt, neu)
      values (new.id, new.revision, 'anlagenpruefung', new.id, 'UPDATE',
              jsonb_build_object('ergebnis', old.ergebnis, 'ergebnis_begruendung', old.ergebnis_begruendung, 'altmaengel', old.altmaengel,
                                 'pruefdatum', coalesce(old.pruefdatum, old.beendet_am::date)),
              jsonb_build_object('ergebnis', new.ergebnis, 'ergebnis_begruendung', new.ergebnis_begruendung, 'altmaengel', new.altmaengel,
                                 'pruefdatum', coalesce(new.pruefdatum, new.beendet_am::date)));
    end if;
    return null;
  end if;
  select revision, status into rev, st from anlagenpruefung where id = new.teil_von_id;
  if rev > 0 and st = 'in_pruefung'
     and (new.status, new.ergebnis, new.ergebnis_begruendung, new.altmaengel, new.nicht_geprueft_grund)
         is distinct from (old.status, old.ergebnis, old.ergebnis_begruendung, old.altmaengel, old.nicht_geprueft_grund) then
    insert into anlagenpruefung_aenderung (anlagenpruefung_id, revision, tabelle, datensatz_id, aktion, alt, neu)
    values (new.teil_von_id, rev, 'anlagenpruefung', new.id, 'UPDATE',
            jsonb_build_object('anlage_id', old.anlage_id, 'status', old.status, 'nicht_geprueft_grund', old.nicht_geprueft_grund,
                               'ergebnis', old.ergebnis, 'ergebnis_begruendung', old.ergebnis_begruendung, 'altmaengel', old.altmaengel),
            jsonb_build_object('anlage_id', new.anlage_id, 'status', new.status, 'nicht_geprueft_grund', new.nicht_geprueft_grund,
                               'ergebnis', new.ergebnis, 'ergebnis_begruendung', new.ergebnis_begruendung, 'altmaengel', new.altmaengel));
  end if;
  return null;
end $$;

notify pgrst, 'reload schema';
