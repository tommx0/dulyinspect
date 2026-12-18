-- Version 2.97.0: Checklisten löschen (nur nie freigegebene) und für ungültig erklären.
--  1. Eine freigegebene Version wird mit Grund „ungueltig“. Das ist endgültig: wieder verwendbar ist die Checkliste
--     erst mit einer neuen, freigegebenen Version. Bisherige Prüfungen und Protokolle bleiben, wie sie sind.
--  2. Mit einer ungültigen Checkliste beginnt keine neue Prüfung – auch keine Wartung, die sie mit abfragt
--     (pruefart.einschluss_checkliste). Laufende Prüfungen dürfen fertig werden. Offline begonnene nimmt der Server an
--     und vermerkt sie im Log.
--  3. Löschen geht nur, solange keine Version freigegeben war; Zuordnungen zu Prüfarten werden dabei gelöst.

-- ---------------------------------------------------------------------------
-- 1. Ungültige Versionen
-- ---------------------------------------------------------------------------
alter table checkliste_version
  add column ungueltig_am timestamptz,
  add column ungueltig_von uuid references benutzer (id),
  add column ungueltig_grund text;
alter table checkliste_version add constraint checkliste_version_ungueltig_check
  check (case when status = 'ungueltig' then ungueltig_am is not null and btrim(coalesce(ungueltig_grund, '')) <> ''
              else ungueltig_am is null and ungueltig_von is null and ungueltig_grund is null end);
comment on column checkliste_version.ungueltig_grund is 'Grund, warum die Version nicht mehr verwendet werden darf (sieht auch der Prüfer)';

insert into log_bezeichnung (tabelle, spalte, text) values
  ('wert', 'ungueltig', 'ungültig'),
  ('checkliste_version', 'ungueltig_am', 'Ungültig seit'),
  ('checkliste_version', 'ungueltig_von', 'Für ungültig erklärt von'),
  ('checkliste_version', 'ungueltig_grund', 'Grund der Ungültigkeit')
  on conflict do nothing;

-- Freigegebene Versionen bleiben unveränderlich; sie können nur archiviert oder für ungültig erklärt werden.
-- Wer und wann setzt die Datenbank selbst.
create or replace function version_schutz() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'entwurf' then
      raise exception 'Freigegebene Checklisten-Versionen können nicht gelöscht werden';
    end if;
    return old;
  end if;
  if old.status = 'entwurf' then
    if new.status = 'ungueltig' then
      raise exception 'Nur freigegebene Versionen können für ungültig erklärt werden';
    end if;
    return new;
  end if;
  if old.status = 'freigegeben' and new.status in ('archiviert', 'ungueltig')
     and new.punkte = old.punkte and new.abschnitte = old.abschnitte
     and new.version = old.version and new.checkliste_id = old.checkliste_id then
    if new.status = 'ungueltig' then
      new.ungueltig_am := now();
      new.ungueltig_von := auth.uid();
      new.freigegeben_am := old.freigegeben_am;
      new.freigegeben_von := old.freigegeben_von;
    end if;
    return new;
  end if;
  raise exception 'Checklisten-Version % ist % und kann nicht geändert werden', old.version, old.status;
end $$;

create function checkliste_version_ungueltig(p_version_id uuid, p_grund text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v checkliste_version;
  verwendet text;
begin
  if not ist_admin() then raise exception 'Nur Admins dürfen Checklisten für ungültig erklären'; end if;
  if btrim(coalesce(p_grund, '')) = '' then raise exception 'Bitte einen Grund angeben'; end if;
  select * into v from checkliste_version where id = p_version_id for update;
  if v.id is null or v.status <> 'freigegeben' then
    raise exception 'Nur freigegebene Versionen können für ungültig erklärt werden';
  end if;
  update checkliste_version set status = 'ungueltig', ungueltig_am = now(), ungueltig_grund = btrim(p_grund) where id = v.id;
  -- Eigene Zeile mit dem ganzen Grund und den betroffenen Prüfarten (die allgemeine Zeile kürzt lange Texte)
  select string_agg(log_zitat(ty.name || ' – ' || pa.name), ', ' order by ty.name, pa.name) into verwendet
    from pruefart pa join anlagentyp ty on ty.id = pa.anlagentyp_id where pa.checkliste_id = v.checkliste_id;
  perform log_schreiben(log_benutzer(), 'Checkliste für ungültig erklärt',
    concat_ws(' | ', log_verweis('checkliste_version', v.id::text), 'Grund: ' || btrim(p_grund), 'verwendet von: ' || coalesce(verwendet, 'keiner Prüfart')));
end $$;
revoke execute on function checkliste_version_ungueltig(uuid, text) from public, anon;
grant execute on function checkliste_version_ungueltig(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Keine neue Prüfung mit ungültiger Checkliste
-- ---------------------------------------------------------------------------
-- Grund, wenn die zuletzt freigegebene Version einer Checkliste ungültig ist (sonst null)
create function checkliste_ungueltig_grund(p_checkliste_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select ungueltig_grund from checkliste_version
   where checkliste_id = p_checkliste_id and status <> 'entwurf'
   order by version desc limit 1;
$$;
revoke execute on function checkliste_ungueltig_grund(uuid) from public, anon, authenticated;

-- Wirft einen Fehler mit dem Grund, wenn die Checkliste der Prüfung oder die mit abgefragte Checkliste ungültig ist
create function checkliste_gueltig_pruefen(p_version_id uuid, p_pruefart_id uuid) returns void
language plpgsql stable security definer set search_path = public as $$
declare
  r record;
begin
  for r in
    select c.name, coalesce(v.ungueltig_grund, checkliste_ungueltig_grund(c.id)) as grund
      from checkliste_version v join checkliste c on c.id = v.checkliste_id where v.id = p_version_id
    union all
    select c.name, checkliste_ungueltig_grund(c.id)
      from pruefart pa join pruefart z on z.id = pa.schliesst_ein_id join checkliste c on c.id = z.checkliste_id
     where pa.id = p_pruefart_id and pa.einschluss_checkliste
  loop
    if r.grund is not null then raise exception 'Die Checkliste „%“ ist ungültig: %', r.name, r.grund; end if;
  end loop;
end $$;
revoke execute on function checkliste_gueltig_pruefen(uuid, uuid) from public, anon, authenticated;

create or replace function pruefung_beginnen(p_id uuid, p_anlage_id uuid, p_checkliste_version_id uuid, p_erfassung erfassung,
                                             p_pruefart_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  vorhanden anlagenpruefung;
  name text;
begin
  if not ist_aktiv() then raise exception 'Nicht angemeldet oder deaktiviert'; end if;
  if exists (select 1 from anlagenpruefung where id = p_id) then
    return jsonb_build_object('ok', true, 'id', p_id);  -- erneuter Aufruf
  end if;
  if exists (select 1 from anlage where id = p_anlage_id and teil_von_id is not null) then
    raise exception 'Diese Tür gehört zu einer Türanlage – bitte die Türanlage prüfen';
  end if;
  for versuch in 1..2 loop
    select * into vorhanden from anlagenpruefung
     where session_id is null and anlage_id = p_anlage_id and status = 'in_pruefung'
     for update;
    if vorhanden.id is not null then
      if vorhanden.pruefer_id = auth.uid() then
        return jsonb_build_object('ok', true, 'id', vorhanden.id, 'fortsetzen', true);
      end if;
      select b.name into name from benutzer b where b.id = vorhanden.pruefer_id;
      return jsonb_build_object('ok', false, 'id', vorhanden.id, 'pruefer', name, 'status', vorhanden.status);
    end if;
    perform checkliste_gueltig_pruefen(p_checkliste_version_id, p_pruefart_id);
    begin
      insert into anlagenpruefung (id, anlage_id, pruefer_id, checkliste_version_id, erfassung, pruefart_id)
        values (p_id, p_anlage_id, auth.uid(), p_checkliste_version_id, p_erfassung, p_pruefart_id);
      return jsonb_build_object('ok', true, 'id', p_id);
    exception when unique_violation then
      continue;  -- gleichzeitig von einem Kollegen begonnen → erneut nachsehen
    end;
  end loop;
  raise exception 'Die Prüfung konnte nicht begonnen werden';
end $$;

create or replace function teilpruefung_beginnen(p_id uuid, p_haupt_id uuid, p_anlage_id uuid, p_checkliste_version_id uuid, p_erfassung erfassung,
                                                 p_pruefart_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  haupt anlagenpruefung;
  vorhanden anlagenpruefung;
  name text;
begin
  if not ist_aktiv() then raise exception 'Nicht angemeldet oder deaktiviert'; end if;
  if exists (select 1 from anlagenpruefung where id = p_id) then
    return jsonb_build_object('ok', true, 'id', p_id);  -- erneuter Aufruf
  end if;
  select * into haupt from anlagenpruefung where id = p_haupt_id for update;
  if haupt.id is null or haupt.teil_von_id is not null or haupt.session_id is not null then
    raise exception 'Die Prüfung der Türanlage wurde nicht gefunden';
  end if;
  if haupt.abgeschlossen_am is not null then raise exception 'Die Prüfung der Türanlage ist abgeschlossen'; end if;
  if haupt.status = 'duplikat' then raise exception 'Die Prüfung der Türanlage ist eine Doppelprüfung – bitte zuerst klären'; end if;
  if not (haupt.pruefer_id = auth.uid() or ist_zugelassener_mitpruefer(haupt.id)) then
    select b.name into name from benutzer b where b.id = haupt.pruefer_id;
    return jsonb_build_object('ok', false, 'id', haupt.id, 'pruefer', name, 'status', haupt.status);
  end if;
  select * into vorhanden from anlagenpruefung where teil_von_id = haupt.id and anlage_id = p_anlage_id and status <> 'duplikat';
  if vorhanden.id is not null then
    return jsonb_build_object('ok', true, 'id', vorhanden.id, 'fortsetzen', true);
  end if;
  perform checkliste_gueltig_pruefen(p_checkliste_version_id, p_pruefart_id);
  insert into anlagenpruefung (id, teil_von_id, anlage_id, pruefer_id, checkliste_version_id, erfassung, pruefart_id)
    values (p_id, haupt.id, p_anlage_id, haupt.pruefer_id, p_checkliste_version_id, p_erfassung, p_pruefart_id);
  return jsonb_build_object('ok', true, 'id', p_id);
end $$;

-- Offline begonnene Prüfungen mit einer inzwischen ungültigen Checkliste werden angenommen und im Log vermerkt
create function anlagenpruefung_ungueltige_checkliste() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v checkliste_version;
begin
  -- Wiederherstellung aus der Datensicherung: nichts vermerken
  if coalesce(current_setting('session.revision', true), '') = 'ja' then return null; end if;
  for v in select * from checkliste_version where id in (new.checkliste_version_id, new.einschluss_version_id) and status = 'ungueltig' loop
    perform log_schreiben(log_benutzer(), 'Prüfung mit ungültiger Checkliste',
      concat_ws(' | ', log_verweis('anlagenpruefung', new.id::text), log_verweis('checkliste_version', v.id::text),
        'begonnen ' || to_char(new.begonnen_am at time zone 'UTC', 'DD.MM.YYYY HH24:MI "UTC"'),
        'ungültig seit ' || to_char(v.ungueltig_am at time zone 'UTC', 'DD.MM.YYYY HH24:MI "UTC"'), 'Grund: ' || v.ungueltig_grund));
  end loop;
  return null;
end $$;
revoke execute on function anlagenpruefung_ungueltige_checkliste() from public, anon, authenticated;
create trigger anlagenpruefung_ungueltige_checkliste after insert on anlagenpruefung
  for each row execute function anlagenpruefung_ungueltige_checkliste();

-- ---------------------------------------------------------------------------
-- 3. Nie freigegebene Checkliste löschen
-- ---------------------------------------------------------------------------
create function checkliste_loeschen(p_checkliste_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not ist_admin() then raise exception 'Nur Admins dürfen Checklisten löschen'; end if;
  perform 1 from checkliste where id = p_checkliste_id for update;
  if not found then raise exception 'Die Checkliste gibt es nicht mehr'; end if;
  if exists (select 1 from checkliste_version where checkliste_id = p_checkliste_id and status <> 'entwurf') then
    raise exception 'Eine schon einmal freigegebene Checkliste kann nicht gelöscht, nur für ungültig erklärt werden';
  end if;
  update pruefart set checkliste_id = null where checkliste_id = p_checkliste_id;
  delete from checkliste_version where checkliste_id = p_checkliste_id;
  delete from checkliste where id = p_checkliste_id;
end $$;
revoke execute on function checkliste_loeschen(uuid) from public, anon;
grant execute on function checkliste_loeschen(uuid) to authenticated;
