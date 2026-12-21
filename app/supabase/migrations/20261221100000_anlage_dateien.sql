-- Version 2.102.0: Dateien je Anlage (Dokumentation, Parameterdateien der Programmiersoftware …) mit Unterordnern.
-- Speicherort im privaten Bucket „anlagendateien“: <kunde>/<objekt>/<anlage>/<fassung>.<endung> mit den Kennungen (UUID)
-- statt der Namen. Unterordner stehen nur in der Datenbank, deshalb kostet Umbenennen und Verschieben keine Dateiübertragung.
-- Namen der Ordner und Dateien sowie der Inhalt sind wie bei Fotos und Protokollen verschlüsselt.
-- Alle aktiven Benutzer lesen, ändern dürfen nur Admin und Planer (ist_admin).
-- Eine Datei hat eine oder mehrere Fassungen. Gelöschtes liegt 30 Tage im Papierkorb (geloescht_am) und wird danach
-- endgültig entfernt, sobald ein Admin oder Planer eine Dateiablage öffnet (anlage_dateien_endgueltig).

create table anlage_ordner (
  id uuid primary key default gen_random_uuid(),
  anlage_id uuid not null references anlage (id) on delete cascade,
  eltern_id uuid references anlage_ordner (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 2000),
  erstellt_am timestamptz not null default now(),
  erstellt_von uuid references benutzer (id) default auth.uid(),
  geaendert_am timestamptz not null default now(),
  geloescht_am timestamptz,
  geloescht_von uuid references benutzer (id)
);
create index anlage_ordner_anlage on anlage_ordner (anlage_id);
create index anlage_ordner_eltern on anlage_ordner (eltern_id);
comment on table anlage_ordner is 'Unterordner der Dateiablage einer Anlage (eltern_id leer = oberste Ebene)';

create table anlage_datei (
  id uuid primary key default gen_random_uuid(),
  anlage_id uuid not null references anlage (id) on delete cascade,
  ordner_id uuid references anlage_ordner (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 2000),
  erstellt_am timestamptz not null default now(),
  erstellt_von uuid references benutzer (id) default auth.uid(),
  geaendert_am timestamptz not null default now(),
  geloescht_am timestamptz,
  geloescht_von uuid references benutzer (id)
);
create index anlage_datei_anlage on anlage_datei (anlage_id);
create index anlage_datei_ordner on anlage_datei (ordner_id);
comment on table anlage_datei is 'Datei einer Anlage; der Inhalt steht in den Fassungen (anlage_datei_version)';

create table anlage_datei_version (
  id uuid primary key default gen_random_uuid(),
  datei_id uuid not null references anlage_datei (id) on delete cascade,
  nummer integer not null check (nummer > 0),
  pfad text not null unique,
  groesse bigint not null check (groesse >= 0),
  erstellt_am timestamptz not null default now(),
  erstellt_von uuid references benutzer (id) default auth.uid(),
  unique (datei_id, nummer)
);
comment on table anlage_datei_version is 'Fassung einer Datei; die höchste Nummer ist die aktuelle. pfad = Speicherort im Bucket anlagendateien';

-- ---------------------------------------------------------------------------
-- Regeln
-- ---------------------------------------------------------------------------
-- Ausführbare Dateien und Skripte. Gleiche Liste wie GESPERRTE_ENDUNGEN in src/lib/anlageDateien.ts (Test vergleicht beide).
-- Der Dateiname ist verschlüsselt; die Endung steht deshalb zusätzlich lesbar im Speicherort und wird dort geprüft.
create function datei_endung_gesperrt(p_endung text) returns boolean
language sql immutable set search_path = public as $$
  select lower(coalesce(p_endung, '')) = any (array[
    'exe', 'com', 'scr', 'pif', 'cpl', 'msi', 'msp', 'msix', 'appx', 'dll', 'ocx', 'sys', 'drv', 'bat', 'cmd', 'ps1', 'psm1',
    'vb', 'vbs', 'vbe', 'js', 'jse', 'mjs', 'ws', 'wsf', 'wsh', 'hta', 'jar', 'reg', 'lnk', 'url', 'inf', 'gadget', 'application',
    'sh', 'bash', 'zsh', 'command', 'csh', 'ksh', 'run', 'elf', 'so', 'dylib', 'dmg', 'pkg', 'deb', 'rpm', 'apk',
    'aab', 'ipa', 'appimage', 'py', 'pyc', 'pyw', 'pl', 'rb', 'php']);
$$;

create function anlage_datei_pfad_erlaubt(p_pfad text) returns boolean
language sql immutable set search_path = public as $$
  select verschluesselung_pfad_basis(p_pfad) ~ '^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/){3}[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(\.[a-z0-9]{1,12})?$'
     and not datei_endung_gesperrt(substring(verschluesselung_pfad_basis(p_pfad) from '\.([a-z0-9]+)$'));
$$;

create function anlage_ablage_pruefen() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  ziel uuid := case tg_table_name when 'anlage_ordner' then (to_jsonb(new) ->> 'eltern_id')::uuid else (to_jsonb(new) ->> 'ordner_id')::uuid end;
  vorher uuid := case when tg_op = 'INSERT' then null when tg_table_name = 'anlage_ordner' then (to_jsonb(old) ->> 'eltern_id')::uuid
                      else (to_jsonb(old) ->> 'ordner_id')::uuid end;
begin
  if tg_op = 'UPDATE' then
    if new.anlage_id <> old.anlage_id or new.id <> old.id then raise exception 'Dateien und Ordner bleiben bei ihrer Anlage'; end if;
    new.erstellt_am := old.erstellt_am;
    new.erstellt_von := old.erstellt_von;
    -- Zeitpunkt des Löschens setzt der Server, sonst entschiede die Uhr des Geräts über die 30 Tage
    if new.geloescht_am is null then
      new.geloescht_von := null;
    elsif old.geloescht_am is null then
      new.geloescht_am := now();
      new.geloescht_von := auth.uid();
    else
      new.geloescht_am := old.geloescht_am;
      new.geloescht_von := old.geloescht_von;
    end if;
  end if;
  if ziel is not null and (tg_op = 'INSERT' or ziel is distinct from vorher) then
    -- Eine Änderung der Ordnerstruktur je Anlage zur Zeit: zwei gleichzeitige könnten sonst einen Kreis bilden
    perform 1 from anlage where id = new.anlage_id for no key update;
    if not exists (select 1 from anlage_ordner where id = ziel and anlage_id = new.anlage_id) then
      raise exception 'Der Ordner gehört nicht zu dieser Anlage' using errcode = 'check_violation';
    end if;
    if tg_table_name = 'anlage_ordner' and exists (
         with recursive auf as (
           select id, eltern_id from anlage_ordner where id = ziel
           union select o.id, o.eltern_id from anlage_ordner o join auf on o.id = auf.eltern_id)
         select 1 from auf where id = new.id) then
      raise exception 'Ein Ordner lässt sich nicht in sich selbst verschieben' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger anlage_ordner_pruefen before insert or update on anlage_ordner for each row execute function anlage_ablage_pruefen();
create trigger anlage_datei_pruefen before insert or update on anlage_datei for each row execute function anlage_ablage_pruefen();

create function anlage_datei_version_pruefen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not anlage_datei_pfad_erlaubt(new.pfad) then
    raise exception 'Dieser Dateityp ist nicht erlaubt' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from anlage_datei d where d.id = new.datei_id and split_part(new.pfad, '/', 3) = d.anlage_id::text) then
    raise exception 'Der Speicherort gehört nicht zu dieser Anlage' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger anlage_datei_version_pruefen before insert or update on anlage_datei_version for each row execute function anlage_datei_version_pruefen();

create trigger anlage_ordner_geaendert_am before update on anlage_ordner for each row execute function setze_geaendert_am();
create trigger anlage_datei_geaendert_am before update on anlage_datei for each row execute function setze_geaendert_am();

-- ---------------------------------------------------------------------------
-- Rechte
-- ---------------------------------------------------------------------------
alter table anlage_ordner enable row level security;
alter table anlage_datei enable row level security;
alter table anlage_datei_version enable row level security;
-- Den Papierkorb sehen nur, die ihn auch leeren dürfen. Endgültig löschen nur über anlage_dateien_endgueltig (keine Policy).
create policy anlage_ordner_lesen on anlage_ordner for select to authenticated using (ist_aktiv() and (geloescht_am is null or ist_admin()));
create policy anlage_ordner_anlegen on anlage_ordner for insert to authenticated with check (ist_admin());
create policy anlage_ordner_aendern on anlage_ordner for update to authenticated using (ist_admin()) with check (ist_admin());
create policy anlage_datei_lesen on anlage_datei for select to authenticated using (ist_aktiv() and (geloescht_am is null or ist_admin()));
create policy anlage_datei_anlegen on anlage_datei for insert to authenticated with check (ist_admin());
create policy anlage_datei_aendern on anlage_datei for update to authenticated using (ist_admin()) with check (ist_admin());
-- Fassungen ändert niemand; den Pfad beim Umschlüsseln schreibt umschluesseln() (security definer)
create policy anlage_datei_version_lesen on anlage_datei_version for select to authenticated
  using (exists (select 1 from anlage_datei d where d.id = datei_id));
create policy anlage_datei_version_anlegen on anlage_datei_version for insert to authenticated with check (ist_admin());
create policy zwei_faktor on anlage_ordner as restrictive for all to authenticated
  using ((select zwei_faktor_erfuellt())) with check ((select zwei_faktor_erfuellt()));
create policy zwei_faktor on anlage_datei as restrictive for all to authenticated
  using ((select zwei_faktor_erfuellt())) with check ((select zwei_faktor_erfuellt()));
create policy zwei_faktor on anlage_datei_version as restrictive for all to authenticated
  using ((select zwei_faktor_erfuellt())) with check ((select zwei_faktor_erfuellt()));

-- 50 MB je Datei (Grenze des Speichers), Typ beliebig: Parameterdateien haben die Formate ihrer Hersteller
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anlagendateien', 'anlagendateien', false, 52428800, null)
on conflict (id) do nothing;

-- Datei ohne Fassung in der Datenbank: Rest eines abgebrochenen Hochladens oder schon endgültig gelöscht
create function anlage_datei_objekt_frei(p_pfad text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from anlage_datei_version where pfad = p_pfad);
$$;
create policy anlagendateien_lesen on storage.objects for select to authenticated using (bucket_id = 'anlagendateien' and ist_aktiv());
create policy anlagendateien_hochladen on storage.objects for insert to authenticated
  with check (bucket_id = 'anlagendateien' and ist_admin() and anlage_datei_pfad_erlaubt(name));
create policy anlagendateien_loeschen on storage.objects for delete to authenticated
  using (bucket_id = 'anlagendateien' and ist_admin() and anlage_datei_objekt_frei(name));

-- ---------------------------------------------------------------------------
-- Funktionen der App
-- ---------------------------------------------------------------------------
-- Hochgeladene Datei eintragen: neue Datei oder, wenn es p_datei_id schon gibt, eine weitere Fassung. In einer Transaktion,
-- damit keine Datei ohne Fassung entsteht. Rechte und Verschlüsselung prüfen Policies und Trigger der Tabellen.
create function anlage_datei_ablegen(p_datei_id uuid, p_anlage_id uuid, p_ordner_id uuid, p_name text, p_pfad text, p_groesse bigint) returns integer
language plpgsql security invoker set search_path = public as $$
declare
  n integer;
begin
  if not ist_admin() then raise exception 'Nur Admins und Planer dürfen Dateien ändern' using errcode = 'insufficient_privilege'; end if;
  perform 1 from anlage_datei where id = p_datei_id and anlage_id = p_anlage_id for update;
  if not found then
    insert into anlage_datei (id, anlage_id, ordner_id, name) values (p_datei_id, p_anlage_id, p_ordner_id, p_name);
  end if;
  select coalesce(max(nummer), 0) + 1 into n from anlage_datei_version where datei_id = p_datei_id;
  insert into anlage_datei_version (datei_id, nummer, pfad, groesse) values (p_datei_id, n, p_pfad, p_groesse);
  if n > 1 then update anlage_datei set geaendert_am = now() where id = p_datei_id; end if;
  return n;
end $$;
revoke execute on function anlage_datei_ablegen(uuid, uuid, uuid, text, text, bigint) from public, anon;

-- Endgültig löschen: die genannten Ordner und Dateien (nur aus dem Papierkorb) und alles, was dort länger als 30 Tage liegt.
-- Liefert die Speicherorte, die die App danach über die Storage-API entfernt (SQL darf das nicht), dazu Reste früherer Läufe.
create function anlage_dateien_endgueltig(p_ordner uuid[] default '{}', p_dateien uuid[] default '{}') returns text[]
language plpgsql security definer set search_path = public as $$
declare
  pfade text[];
  reste text[];
begin
  if not ist_admin() then raise exception 'Nur Admins und Planer dürfen Dateien ändern' using errcode = 'insufficient_privilege'; end if;
  with recursive weg as (
    select id from anlage_ordner where geloescht_am is not null and (id = any (p_ordner) or geloescht_am < now() - interval '30 days')
    union select o.id from anlage_ordner o join weg on o.eltern_id = weg.id)
  select coalesce(array_agg(v.pfad), '{}') into pfade
    from anlage_datei_version v join anlage_datei d on d.id = v.datei_id
   where d.ordner_id in (select id from weg)
      or (d.geloescht_am is not null and (d.id = any (p_dateien) or d.geloescht_am < now() - interval '30 days'));
  delete from anlage_datei where geloescht_am is not null and (id = any (p_dateien) or geloescht_am < now() - interval '30 days');
  delete from anlage_ordner where geloescht_am is not null and (id = any (p_ordner) or geloescht_am < now() - interval '30 days');
  -- Ein Tag Abstand: gerade hochgeladene Dateien haben ihren Eintrag vielleicht noch nicht
  select coalesce(array_agg(x.name), '{}') into reste from (
    select o.name from storage.objects o
     where o.bucket_id = 'anlagendateien' and o.created_at < now() - interval '1 day'
       and not exists (select 1 from anlage_datei_version v where v.pfad = o.name) and o.name <> all (pfade)
     order by o.created_at limit 500) x;
  return pfade || reste;
end $$;
revoke execute on function anlage_dateien_endgueltig(uuid[], uuid[]) from public, anon;
revoke execute on function anlage_datei_objekt_frei(text) from public, anon;
revoke execute on function anlage_ablage_pruefen() from public, anon, authenticated;
revoke execute on function anlage_datei_version_pruefen() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Demomodus, Änderungsprotokoll
-- ---------------------------------------------------------------------------
create trigger aa_demo_schreibsperre before insert or update or delete on anlage_ordner for each row execute function demo_schreibsperre();
create trigger aa_demo_schreibsperre before insert or update or delete on anlage_datei for each row execute function demo_schreibsperre();
create trigger aa_demo_schreibsperre before insert or update or delete on anlage_datei_version for each row execute function demo_schreibsperre();
create trigger anlage_ordner_audit after insert or update or delete on anlage_ordner for each row execute function audit();
create trigger anlage_datei_audit after insert or update or delete on anlage_datei for each row execute function audit();
create trigger anlage_datei_version_audit after insert or update or delete on anlage_datei_version for each row execute function audit();
insert into log_bezeichnung (tabelle, spalte, text) values
  ('anlage_ordner', '', 'Ordner der Anlage'), ('anlage_ordner', 'name', 'Name'), ('anlage_ordner', 'eltern_id', 'Übergeordneter Ordner'),
  ('anlage_ordner', 'geloescht_am', 'Im Papierkorb seit'), ('anlage_ordner', 'geloescht_von', 'Gelöscht von'),
  ('anlage_datei', '', 'Datei der Anlage'), ('anlage_datei', 'name', 'Dateiname'), ('anlage_datei', 'ordner_id', 'Ordner'),
  ('anlage_datei', 'geloescht_am', 'Im Papierkorb seit'), ('anlage_datei', 'geloescht_von', 'Gelöscht von'),
  ('anlage_datei_version', '', 'Fassung einer Datei'), ('anlage_datei_version', 'datei_id', 'Datei'), ('anlage_datei_version', 'nummer', 'Fassung'),
  ('anlage_datei_version', 'pfad', 'Speicherort'), ('anlage_datei_version', 'groesse', 'Größe (Bytes)')
on conflict (tabelle, spalte) do nothing;
select log_ueberwachen('anlage_ordner');
select log_ueberwachen('anlage_datei');
select log_ueberwachen('anlage_datei_version');

-- ---------------------------------------------------------------------------
-- Verschlüsselung: Namen und Dateien der Ablage wie die übrigen (Feldliste, Buckets)
-- ---------------------------------------------------------------------------
create or replace function verschluesselung_felder()
 RETURNS TABLE(tabelle text, spalte text, art text, bucket text)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $$
  values
    ('endkunde', 'name', 'wert', null::text),
    ('endkunde', 'strasse', 'wert', null),
    ('endkunde', 'plz', 'wert', null),
    ('endkunde', 'ort', 'wert', null),
    ('endkunde', 'ansprechpartner', 'wert', null),
    ('endkunde', 'email', 'wert', null),
    ('endkunde', 'telefon', 'wert', null),
    ('endkunde', 'notiz', 'wert', null),
    ('objekt', 'name', 'wert', null),
    ('objekt', 'strasse', 'wert', null),
    ('objekt', 'plz', 'wert', null),
    ('objekt', 'ort', 'wert', null),
    ('objekt', 'zugangshinweise', 'wert', null),
    ('anlagenpruefung', 'kunde_name', 'wert', null),
    ('session', 'kunde_name', 'wert', null),
    ('anlage', 'eigenschaften.ansprechpartner', 'wert', null),
    ('benutzer_sachkunde', 'datei_name', 'wert', null),
    ('anlage_ordner', 'name', 'wert', null),
    ('anlage_datei', 'name', 'wert', null),
    ('anlage_datei_version', 'pfad', 'pfad', 'anlagendateien'),
    ('foto', 'storage_pfad', 'pfad', 'fotos'),
    ('protokoll', 'storage_pfad', 'pfad', 'protokolle'),
    ('benutzer_sachkunde', 'datei_pfad', 'pfad', 'nachweise'),
    ('anlagenpruefung', 'unterschrift', 'pfad', 'unterschriften'),
    ('anlagenpruefung', 'kunde_unterschrift', 'pfad', 'unterschriften'),
    ('anlagenpruefung_mitpruefer', 'unterschrift', 'pfad', 'unterschriften'),
    ('session', 'unterschrift_leiter', 'pfad', 'unterschriften'),
    ('session', 'unterschrift_kunde', 'pfad', 'unterschriften'),
    ('session_teilnehmer', 'unterschrift', 'pfad', 'unterschriften');
$$;

create or replace function verschluesselung_schluesselspalten(p_tabelle text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $$
  select case p_tabelle
    when 'benutzer_sachkunde' then array['benutzer_id', 'anlagenart']
    when 'anlagenpruefung_mitpruefer' then array['anlagenpruefung_id', 'benutzer_id']
    when 'session_teilnehmer' then array['session_id', 'benutzer_id']
    when 'endkunde' then array['id'] when 'objekt' then array['id'] when 'anlagenpruefung' then array['id']
    when 'session' then array['id'] when 'anlage' then array['id'] when 'foto' then array['id'] when 'protokoll' then array['id']
    when 'anlage_ordner' then array['id'] when 'anlage_datei' then array['id'] when 'anlage_datei_version' then array['id']
  end;
$$;

create or replace function verschluesselung_verwaiste_intern(p_ziel text)
 RETURNS TABLE(bucket text, name text, erstellt_am timestamp with time zone, loeschbar boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with ref as materialized (select * from verschluesselung_verweise())
  select o.bucket_id, o.name, o.created_at,
         o.created_at < now() - verschluesselung_mindestalter()
           or exists (select 1 from ref r where r.bucket = o.bucket_id and verschluesselung_pfad_basis(r.pfad) = verschluesselung_pfad_basis(o.name))
    from storage.objects o
   where o.bucket_id in ('fotos', 'unterschriften', 'protokolle', 'nachweise', 'anlagendateien')
     and verschluesselung_pfad_kennung(o.name) is distinct from left(p_ziel, 8)
     and not exists (select 1 from ref r where r.bucket = o.bucket_id and r.pfad = o.name)
   order by o.bucket_id, o.name;
$function$;

create or replace function verschluesselung_tausch_abbrechen()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v verschluesselung;
  neu bigint;
  dateien bigint;
begin
  if not ist_systemadmin() then
    raise exception 'Nur Administratoren können den Schlüssel tauschen' using errcode = 'insufficient_privilege';
  end if;
  select * into v from verschluesselung where id = 1 for update;
  if v.tausch_seit is null then raise exception 'Es läuft kein Schlüsseltausch'; end if;
  if v.tausch_von is distinct from auth.uid() then
    raise exception 'Den Schlüsseltausch hat ein anderer Admin begonnen. Zum Übernehmen das neue Schlüsselblatt scannen.';
  end if;
  neu := (verschluesselung_anzahl(v.tausch_schluessel_id) ->> 'mit')::bigint;
  select count(*) into dateien from storage.objects o
   where o.bucket_id in ('fotos', 'unterschriften', 'protokolle', 'nachweise', 'anlagendateien') and verschluesselung_pfad_kennung(o.name) = left(v.tausch_schluessel_id, 8);
  if neu + dateien > 0 then
    raise exception 'Noch % Werte bzw. Dateien mit dem neuen Schlüssel – bitte zuerst zurückschlüsseln', neu + dateien;
  end if;
  update verschluesselung set tausch_seit = null, tausch_von = null, tausch_schluessel_id = null, tausch_pruefwert = null where id = 1;
end $function$;

create or replace function verschluesselung_stand()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  f record;
  ausdruck text;
  klar bigint;
  geheim bigint;
  felder jsonb := '[]';
  summe_klar bigint := 0;
  summe_geheim bigint := 0;
  v verschluesselung;
  ziel text;
  verwaist bigint := 0;
  verwaist_loeschbar bigint := 0;
begin
  if not ist_systemleser() then
    raise exception 'Nur Administratoren können die Verschlüsselung verwalten' using errcode = 'insufficient_privilege';
  end if;
  select * into v from verschluesselung where id = 1;
  -- Abschaltung: Ziel Klartext (verwaist sind dann Dateien ohne Datensatz mit Kennung)
  ziel := case when v.abschaltung_seit is null then coalesce(v.tausch_schluessel_id, v.schluessel_id) end;
  for f in select * from verschluesselung_felder() loop
    ausdruck := case when f.spalte like '%.%' then format('(%I #>> %L)', split_part(f.spalte, '.', 1), '{' || split_part(f.spalte, '.', 2) || '}')
                     else format('%I', f.spalte) end;
    execute format('select count(*) filter (where coalesce(%1$s, '''') <> '''' and not %2$s), count(*) filter (where %2$s) from %3$I',
                   ausdruck,
                   case f.art when 'wert' then format('coalesce(ist_geheimtext(%s), false)', ausdruck) else format('coalesce(%s like ''%%.enc'', false)', ausdruck) end,
                   f.tabelle)
      into klar, geheim;
    felder := felder || jsonb_build_object('tabelle', f.tabelle, 'spalte', f.spalte, 'art', f.art, 'bucket', f.bucket,
                                           'klartext', klar, 'verschluesselt', geheim);
    summe_klar := summe_klar + klar;
    summe_geheim := summe_geheim + geheim;
  end loop;
  if v.id is not null and v.abgeschaltet_am is null and (ziel is not null or v.abschaltung_seit is not null) then
    select count(*), count(*) filter (where w.loeschbar) into verwaist, verwaist_loeschbar from verschluesselung_verwaiste_intern(ziel) w;
  end if;
  return jsonb_build_object('felder', felder, 'klartext', summe_klar, 'verschluesselt', summe_geheim,
    'verwaist', verwaist, 'verwaist_loeschbar', verwaist_loeschbar,
    'leer', summe_klar + summe_geheim = 0
            and not exists (select 1 from storage.objects o where o.bucket_id in ('fotos', 'unterschriften', 'protokolle', 'nachweise', 'anlagendateien')),
    'tausch_offen', case when v.tausch_seit is not null then (verschluesselung_anzahl(v.tausch_schluessel_id) ->> 'ohne')::bigint end,
    'tausch_neu', case when v.tausch_seit is not null then (verschluesselung_anzahl(v.tausch_schluessel_id) ->> 'mit')::bigint end,
    'abschaltung_offen', case when v.abschaltung_seit is not null then summe_geheim end,
    'enc_dateien', (select count(*) from storage.objects o
                     where o.bucket_id in ('fotos', 'unterschriften', 'protokolle', 'nachweise', 'anlagendateien') and o.name like '%.enc'));
end $function$;

create trigger zzz_verschluesselung before insert or update on anlage_ordner for each row execute function verschluesselung_klartext_pruefen();
create trigger zzz_verschluesselung before insert or update on anlage_datei for each row execute function verschluesselung_klartext_pruefen();
create trigger zzz_verschluesselung before insert or update on anlage_datei_version for each row execute function verschluesselung_klartext_pruefen();

alter policy verschluesselung_nur_enc on storage.objects
  with check (bucket_id not in ('fotos', 'unterschriften', 'protokolle', 'nachweise', 'anlagendateien') or verschluesselung_dateipfad_erlaubt(name));
alter policy verschluesselung_nur_enc_aendern on storage.objects
  with check (bucket_id not in ('fotos', 'unterschriften', 'protokolle', 'nachweise', 'anlagendateien') or verschluesselung_dateipfad_erlaubt(name));
alter policy verschluesselung_loeschen on storage.objects
  using (bucket_id in ('fotos', 'unterschriften', 'protokolle', 'nachweise', 'anlagendateien') and verschluesselung_datei_loeschbar(bucket_id, name));

-- ---------------------------------------------------------------------------
-- Alle Kundendaten löschen, Datensicherung, Log
-- ---------------------------------------------------------------------------
alter policy kundendaten_dateien_loeschen on storage.objects
  using (bucket_id in ('fotos', 'unterschriften', 'protokolle', 'anlagendateien') and kundendatei_loeschbar(bucket_id, name));

create or replace function kundendaten_loeschen(p_bestaetigung text, p_checklisten boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  -- Tabelle und Bezeichnung im Log, Kinder vor Eltern nur zur Lesbarkeit (gelöscht wird unten in eigener Reihenfolge)
  tabellen text[][] := array[
    ['endkunde', 'Kunden'], ['objekt', 'Objekte'], ['anlage', 'Anlagen'], ['anlage_element', 'Elemente'],
    ['anlage_ordner', 'Ordner'], ['anlage_datei', 'Dateien der Anlagen'], ['anlage_datei_version', 'Fassungen der Dateien'],
    ['anlage_faelligkeit', 'Fälligkeiten'], ['anlagenpruefung', 'Prüfungen'], ['antwort', 'Antworten'],
    ['element_ergebnis', 'Element-Ergebnisse'], ['mangel', 'Mängel'], ['foto', 'Fotos'], ['protokoll', 'Protokolle'],
    ['anlagenpruefung_mitpruefer', 'Mitprüfer'], ['anlagenpruefung_freigabe', 'Freigaben'],
    ['anlagenpruefung_revision', 'Wiederöffnungen'], ['anlagenpruefung_aenderung', 'Änderungen in Revisionen'],
    ['session', 'Sessions'], ['session_teilnehmer', 'Session-Teilnehmer'], ['session_revision', 'Session-Revisionen']];
  checklisten text[][] := array[['checkliste', 'Checklisten'], ['checkliste_version', 'Checklisten-Versionen']];
  i int;
  n bigint;
  anzahl jsonb := '{}';
  teile text[] := '{}';
  etiketten int;
  pruefarten int := 0;
  dateien jsonb;
  revision_vorher text := current_setting('session.revision', true);
begin
  if not ist_systemadmin() then
    raise exception 'Nur der Administrator darf alle Kundendaten löschen' using errcode = '42501';
  end if;
  if p_bestaetigung is distinct from 'LÖSCHEN' then
    raise exception 'Zur Bestätigung bitte LÖSCHEN eingeben';
  end if;
  if p_checklisten then tabellen := tabellen || checklisten; end if;

  for i in 1 .. array_length(tabellen, 1) loop
    execute format('select count(*) from %I', tabellen[i][1]) into n;
    anzahl := anzahl || jsonb_build_object(tabellen[i][1], n);
    if n > 0 then teile := teile || format('%s: %s', tabellen[i][2], n); end if;
  end loop;

  -- Schutzregeln (Protokolle, abgeschlossene Prüfungen, Türanlagen, Unterschriften) und Log je Zeile nur in dieser Transaktion aus
  perform set_config('kundendaten.loeschen', 'ja', true);
  perform set_config('session.revision', 'ja', true);
  perform set_config('anlage.tueranlage', 'ja', true);
  perform set_config('app.element_stand', 'ja', true);

  -- PostgREST lädt safeupdate: delete/update ohne where bricht ab, deshalb „where true“
  -- anlage.etikett_id ↔ etikett.anlage_id: Etiketten zuerst lösen, sie bleiben als freie Etiketten erhalten
  update etikett set anlage_id = null, zugeordnet_am = null where anlage_id is not null;
  get diagnostics etiketten = row_count;

  delete from element_ergebnis where true;
  delete from antwort where true;
  delete from foto where true;
  delete from mangel where true;
  delete from protokoll where true;
  delete from anlagenpruefung_aenderung where true;
  delete from anlagenpruefung_revision where true;
  delete from anlagenpruefung_mitpruefer where true;
  delete from anlagenpruefung_freigabe where true;
  delete from anlagenpruefung where true;
  delete from session_teilnehmer where true;
  delete from session_revision where true;
  delete from session where true;
  -- Türen vor ihrer Türanlage (Elemente und Fälligkeiten gehen per Kaskade mit)
  loop
    delete from anlage a where not exists (select 1 from anlage t where t.teil_von_id = a.id);
    exit when not found;
  end loop;
  delete from objekt where true;
  delete from endkunde where true;
  if p_checklisten then
    update pruefart set checkliste_id = null where checkliste_id is not null;
    get diagnostics pruefarten = row_count;
    -- Freigegebene Versionen schützt checkliste_version_schutz: nur hier und nur bis zum Ende dieser Transaktion aus
    alter table checkliste_version disable trigger checkliste_version_schutz;
    delete from checkliste_version where true;
    alter table checkliste_version enable trigger checkliste_version_schutz;
    delete from checkliste where true;
  end if;

  update firma set kundendaten_geloescht_am = now() where id = 1;

  perform set_config('kundendaten.loeschen', '', true);
  perform set_config('session.revision', coalesce(revision_vorher, ''), true);
  perform set_config('anlage.tueranlage', '', true);
  perform set_config('app.element_stand', '', true);

  -- Dateien der gelöschten Datensätze (Nachweise der Sachkunde gehören zu den Benutzern und bleiben)
  select coalesce(jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'pfad', o.name) order by o.bucket_id, o.name), '[]') into dateien
    from storage.objects o where o.bucket_id in ('fotos', 'unterschriften', 'protokolle', 'anlagendateien');

  perform log_schreiben(log_benutzer(), 'Alle Kundendaten gelöscht', concat_ws(' | ',
    coalesce(nullif(array_to_string(teile, ', '), ''), 'keine Datensätze vorhanden'),
    format('%s Etiketten wieder frei', etiketten),
    case when p_checklisten then format('Checklisten mitgelöscht, bei %s Prüfarten entfernt', pruefarten) else 'Checklisten bleiben' end,
    format('%s Dateien zum Löschen', jsonb_array_length(dateien))));
  insert into audit_log (tabelle, datensatz_id, aktion, neu)
  values ('kundendaten', 'alle', 'LOESCHEN', jsonb_build_object('anzahl', anzahl, 'etiketten_frei', etiketten,
    'checklisten', p_checklisten, 'pruefarten_ohne_checkliste', pruefarten, 'dateien', jsonb_array_length(dateien)));

  return jsonb_build_object('anzahl', anzahl, 'etiketten', etiketten, 'pruefarten', pruefarten, 'dateien', dateien,
    'geloescht_am', (select kundendaten_geloescht_am from firma where id = 1));
end $function$;

create or replace function admin_wiederherstellen(p_tabelle text, p_zeilen jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  erlaubt constant text[] := array['benutzer', 'firma', 'erscheinungsbild', 'anlagenart', 'benutzer_sachkunde', 'endkunde', 'objekt', 'checkliste', 'checkliste_version',
    'anlagentyp', 'pruefart', 'etikett', 'anlage', 'anlage_faelligkeit', 'anlage_gruppe', 'anlage_element', 'anlage_ordner', 'anlage_datei', 'anlage_datei_version', 'session', 'session_revision',
    'session_teilnehmer', 'anlagenpruefung', 'anlagenpruefung_mitpruefer', 'anlagenpruefung_revision', 'anlagenpruefung_aenderung', 'antwort', 'mangel',
    'element_ergebnis', 'foto', 'protokoll', 'protokoll_zaehler'];
  zeile jsonb;
  spalten text;
  n int;
  eingefuegt int := 0;
  vorhanden int := 0;
  fehler text[] := '{}';
  neu_angelegt boolean;
begin
  if not ist_systemadmin() then raise exception 'Nur Admins dürfen wiederherstellen'; end if;
  if not (p_tabelle = any (erlaubt)) then raise exception 'Tabelle % kann nicht wiederhergestellt werden', p_tabelle; end if;
  if jsonb_typeof(p_zeilen) <> 'array' then raise exception 'Zeilen müssen ein Array sein'; end if;

  -- Schutzregeln für abgeschlossene Prüfungen gelten beim Wiederherstellen nicht (nur in dieser Transaktion)
  perform set_config('session.revision', 'ja', true);

  for zeile in select * from jsonb_array_elements(p_zeilen) loop
    begin
      if p_tabelle = 'benutzer' then
        -- Zugang anlegen, falls er fehlt (ohne Passwort – Admin vergibt danach ein neues)
        neu_angelegt := false;
        if not exists (select 1 from auth.users where id = (zeile ->> 'id')::uuid) then
          if exists (select 1 from auth.users where lower(email) = lower(zeile ->> 'email')) then
            raise exception 'E-Mail % gehört bereits einem anderen Zugang', zeile ->> 'email';
          end if;
          insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                                  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                                  confirmation_token, recovery_token, email_change_token_new, email_change)
          values ('00000000-0000-0000-0000-000000000000', (zeile ->> 'id')::uuid, 'authenticated', 'authenticated',
                  zeile ->> 'email', '', now(),
                  jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email'), 'rolle', zeile ->> 'rolle'),
                  jsonb_build_object('name', zeile ->> 'name'), now(), now(), '', '', '', '');
          insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
          values (zeile ->> 'id', (zeile ->> 'id')::uuid,
                  jsonb_build_object('sub', zeile ->> 'id', 'email', zeile ->> 'email'), 'email', now(), now())
          on conflict (provider_id, provider) do update set user_id = excluded.user_id, identity_data = excluded.identity_data;
          neu_angelegt := true;
        end if;
        if neu_angelegt then
          update benutzer set name = coalesce(zeile ->> 'name', name), sachkunde_hinweis = zeile ->> 'sachkunde_hinweis',
                 aktiv = coalesce((zeile ->> 'aktiv')::boolean, true)
           where id = (zeile ->> 'id')::uuid;
          eingefuegt := eingefuegt + 1;
        else
          vorhanden := vorhanden + 1;
        end if;
        continue;
      end if;

      if p_tabelle = 'protokoll_zaehler' then
        insert into protokoll_zaehler (jahr, letzte) values ((zeile ->> 'jahr')::int, (zeile ->> 'letzte')::int)
          on conflict (jahr) do update set letzte = greatest(protokoll_zaehler.letzte, excluded.letzte);
        eingefuegt := eingefuegt + 1;
        continue;
      end if;

      -- Etiketten zuerst ohne Tür; die Zuordnung setzt der Trigger beim Wiederherstellen der Tür
      if p_tabelle = 'etikett' then zeile := zeile || '{"anlage_id": null, "zugeordnet_am": null}'::jsonb; end if;

      -- Nur Spalten übernehmen, die im Backup UND in der Tabelle vorkommen (Standardwerte bleiben sonst erhalten)
      select string_agg(quote_ident(k), ', ') into spalten
        from jsonb_object_keys(zeile) k
       where exists (select 1 from information_schema.columns c
                      where c.table_schema = 'public' and c.table_name = p_tabelle and c.column_name = k
                        and c.is_generated = 'NEVER' and c.identity_generation is null);
      begin
        execute format('insert into %I (%s) select %s from jsonb_populate_record(null::%I, $1) on conflict do nothing',
                       p_tabelle, spalten, spalten, p_tabelle) using zeile;
      exception when unique_violation then
        -- Alte freigegebene Checklisten-Version, obwohl heute eine neuere freigegeben ist → als archiviert ergänzen
        if p_tabelle = 'checkliste_version' and zeile ->> 'status' = 'freigegeben' then
          zeile := zeile || '{"status": "archiviert"}'::jsonb;
          execute format('insert into %I (%s) select %s from jsonb_populate_record(null::%I, $1) on conflict do nothing',
                         p_tabelle, spalten, spalten, p_tabelle) using zeile;
        else
          raise;
        end if;
      end;
      get diagnostics n = row_count;
      if n > 0 then eingefuegt := eingefuegt + 1; else vorhanden := vorhanden + 1; end if;
    exception when others then
      if array_length(fehler, 1) is null or array_length(fehler, 1) < 20 then
        fehler := fehler || format('%s %s: %s', p_tabelle, coalesce(zeile ->> 'id', ''), sqlerrm);
      end if;
    end;
  end loop;

  return jsonb_build_object('eingefuegt', eingefuegt, 'vorhanden', vorhanden,
                            'fehlgeschlagen', jsonb_array_length(p_zeilen) - eingefuegt - vorhanden, 'fehler', to_jsonb(fehler));
end $function$;

create or replace function log_titel(p_tabelle text, z jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t text;
begin
  if z is null then return null; end if;
  t := case p_tabelle
    when 'endkunde' then log_zitat(z ->> 'name')
    when 'objekt' then concat_ws(' · ', log_zitat(z ->> 'name'), 'Kunde ' || log_verweis('endkunde', z ->> 'endkunde_id'))
    when 'anlage' then concat_ws(' · ',
        nullif(concat_ws(' ', z ->> 'etikett_id', case when coalesce(z ->> 'kunden_bezeichnung', '') <> '' then log_zitat(z ->> 'kunden_bezeichnung') end), ''),
        'Objekt ' || log_verweis('objekt', z ->> 'objekt_id'))
    when 'anlagentyp' then log_zitat(z ->> 'name')
    when 'pruefart' then concat_ws(' · ', log_zitat(z ->> 'name'), 'Typ ' || log_zitat((log_datensatz('anlagentyp', z ->> 'anlagentyp_id')) ->> 'name'))
    when 'checkliste' then log_zitat(z ->> 'name')
    when 'checkliste_version' then concat_ws(' ', log_verweis('checkliste', z ->> 'checkliste_id'), 'Version ' || (z ->> 'version'))
    when 'anlagenart' then log_zitat(z ->> 'name')
    when 'benutzer' then case when trim(coalesce(z ->> 'name', '')) = '' then z ->> 'email' else trim(z ->> 'name') || ' <' || (z ->> 'email') || '>' end
    when 'benutzer_sachkunde' then concat_ws(' · ', log_verweis('benutzer', z ->> 'benutzer_id'), log_verweis('anlagenart', z ->> 'anlagenart'))
    when 'etikett' then z ->> 'id'
    when 'session' then concat_ws(' · ',
        coalesce('Nr. ' || (z ->> 'protokoll_nr'), 'vom ' || to_char((z ->> 'begonnen_am')::timestamptz at time zone 'UTC', 'DD.MM.YYYY')),
        'Objekt ' || log_verweis('objekt', z ->> 'objekt_id'))
    when 'session_revision' then concat_ws(' · ', 'Revision ' || (z ->> 'revision'), 'Prüfung ' || log_verweis('session', z ->> 'session_id'))
    when 'session_teilnehmer' then concat_ws(' · ', log_verweis('benutzer', z ->> 'benutzer_id'), 'Prüfung ' || log_verweis('session', z ->> 'session_id'))
    when 'anlagenpruefung' then concat_ws(' · ', 'Anlage ' || log_verweis('anlage', z ->> 'anlage_id'),
        'Prüfart ' || log_zitat((log_datensatz('pruefart', z ->> 'pruefart_id')) ->> 'name'))
    when 'anlagenpruefung_freigabe' then concat_ws(' · ', 'Anlage ' || log_verweis('anlage', z ->> 'anlage_id'), 'Prüfer ' || log_verweis('benutzer', z ->> 'pruefer_id'))
    when 'antwort' then concat_ws(' · ', 'Prüfpunkt ' || log_zitat(log_punkt(z ->> 'anlagenpruefung_id', z ->> 'punkt_id'), 80),
        log_verweis('anlagenpruefung', z ->> 'anlagenpruefung_id'))
    when 'mangel' then concat_ws(' · ', log_zitat(coalesce(nullif(z ->> 'beschreibung', ''), log_punkt(z ->> 'entdeckt_in', z ->> 'punkt_id')), 80),
        'Anlage ' || log_verweis('anlage', z ->> 'anlage_id'))
    when 'anlage_faelligkeit' then concat_ws(' · ', 'Anlage ' || log_verweis('anlage', z ->> 'anlage_id'),
        'Prüfart ' || log_zitat((log_datensatz('pruefart', z ->> 'pruefart_id')) ->> 'name'))
    when 'anlage_element' then concat_ws(' · ', concat_ws(' ', z ->> 'nummer', case when coalesce(z ->> 'elementart', '') <> '' then '(' || (z ->> 'elementart') || ')' end),
        'Anlage ' || log_verweis('anlage', z ->> 'anlage_id'))
    when 'anlage_ordner' then 'Anlage ' || log_verweis('anlage', z ->> 'anlage_id')
    when 'anlage_datei' then 'Anlage ' || log_verweis('anlage', z ->> 'anlage_id')
    when 'anlage_datei_version' then concat_ws(' · ', 'Fassung ' || (z ->> 'nummer'), log_verweis('anlage_datei', z ->> 'datei_id'))
    when 'element_ergebnis' then 'Element ' || log_verweis('anlage_element', z ->> 'element_id')
    when 'foto' then 'zu ' || coalesce(log_wert_text('wert', z ->> 'bezug_typ'), '') || ' ' ||
        coalesce(log_verweis(case z ->> 'bezug_typ' when 'tuer' then 'anlage' else z ->> 'bezug_typ' end, z ->> 'bezug_id'), '')
    when 'protokoll' then concat_ws(' · ', log_wert_text('wert', z ->> 'art'), 'Revision ' || (z ->> 'revision'), 'Prüfung ' || log_verweis('session', z ->> 'session_id'))
    when 'protokoll_zaehler' then 'Jahr ' || (z ->> 'jahr')
    when 'firma' then log_zitat(z ->> 'name')
    else null
  end;
  return nullif(t, '');
end $function$;
