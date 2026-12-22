-- Version 2.105.0: Nach einem Update bestätigt ein Admin die Nutzungs- und Lizenzbedingungen für die ganze Instanz (bisher jeder
-- Benutzer für sich). Prüfer und Planer können nicht mehr bestätigen; bis zur Bestätigung zeigt ihnen die App nur einen Hinweis.
-- Nachweis wie bisher in lizenz_akzeptanz: Person, Zeitpunkt, Version, Stand – ohne IP-Adresse.

-- Bestätigungen als Admin von den früheren je Benutzer unterscheiden. Alte Zeilen bleiben unverändert (rolle leer).
alter table lizenz_akzeptanz add column rolle text check (rolle = 'admin');
comment on column lizenz_akzeptanz.rolle is '„admin“ = Bestätigung für die ganze Instanz; leer = frühere Zustimmung eines Benutzers nur für sich (bis 2.104)';
comment on table lizenz_akzeptanz is 'Nachweis: welcher Admin hat die Nutzungs- und Lizenzbedingungen für welche App-Version wann bestätigt (bis 2.104: jeder Benutzer für sich)';

-- Eindeutig nur unter den Admin-Bestätigungen: Eine frühere Zustimmung derselben Person zur selben Version steht nicht im Weg
alter table lizenz_akzeptanz drop constraint lizenz_akzeptanz_benutzer_id_version_key;
create unique index lizenz_akzeptanz_admin on lizenz_akzeptanz (benutzer_id, version) where rolle = 'admin';

-- Hat ein Admin diese App-Version für die Instanz bestätigt? (lizenz_akzeptiert bleibt für Geräte mit älterer App)
create function lizenz_freigabe(p_version text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from lizenz_akzeptanz where version = p_version and rolle = 'admin');
$$;
revoke all on function lizenz_freigabe(text) from public, anon;
grant execute on function lizenz_freigabe(text) to authenticated;

create or replace function lizenz_akzeptieren(p_version text, p_stand text default null, p_zeitpunkt timestamptz default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  b benutzer;
begin
  select * into b from benutzer where id = auth.uid() and aktiv;
  if b.id is null then raise exception 'Nicht angemeldet'; end if;
  -- Der Supportzugang gehört dem Lizenzgeber und kann nicht für den Lizenznehmer zustimmen
  if not ist_systemadmin() or b.support then
    raise exception 'Nur ein Administrator kann die Nutzungs- und Lizenzbedingungen bestätigen' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(trim(p_version), '') = '' then raise exception 'Version fehlt'; end if;
  insert into lizenz_akzeptanz (benutzer_id, benutzer_name, version, lizenz_stand, akzeptiert_am, rolle)
  values (b.id, b.name, p_version, p_stand,
          -- Zeitpunkt des Klicks (ältere Apps melden ihn nach); nie in der Zukunft
          least(coalesce(p_zeitpunkt, now()), now()), 'admin')
  on conflict (benutzer_id, version) where rolle = 'admin' do nothing;
end $$;

-- Bestätigungen erscheinen auch in den Logdateien (die Tabelle war dort bisher als einzige nicht erfasst)
insert into log_bezeichnung (tabelle, spalte, text) values
  ('lizenz_akzeptanz', '', 'Bestätigung der Lizenz'), ('lizenz_akzeptanz', 'benutzer_id', 'Benutzer'), ('lizenz_akzeptanz', 'benutzer_name', 'Name'),
  ('lizenz_akzeptanz', 'version', 'App-Version'), ('lizenz_akzeptanz', 'lizenz_stand', 'Stand der Bedingungen'),
  ('lizenz_akzeptanz', 'akzeptiert_am', 'Bestätigt am'), ('lizenz_akzeptanz', 'rolle', 'Bestätigt als')
on conflict (tabelle, spalte) do nothing;
select log_ueberwachen('lizenz_akzeptanz');
