-- Melder im Baum umsortieren: Die Reihenfolge innerhalb einer Gruppe ergibt sich aus der Nummer. Wird ein Melder an eine
-- andere Stelle gezogen, reichen die Melder dazwischen ihre Nummern weiter (5 an die Stelle von 2: 5→2, 2→3, 3→4, 4→5).
--
-- Das geht nur zusammen: Einzeln stieße jede Änderung an die eindeutige Nummer je Gruppe (anlage_element_nummer), und bei einem
-- Abbruch blieben halb vergebene Nummern zurück. Die Funktion läuft mit den Rechten des Aufrufers (Policies von anlage_element).

create function elemente_umnummerieren(p_anlage_id uuid, p_nummern jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  gesperrt int;
  offen uuid[];
  naechstes uuid;
begin
  -- p_nummern: [{"id": …, "alt": bisherige Nummer, "neu": neue Nummer}, …]
  select array_agg(x.id order by x.id) into offen from jsonb_to_recordset(p_nummern) as x(id uuid, alt text, neu text);
  if offen is null then return; end if;
  -- Dieselben Nummern, nur anders verteilt: So kann keine mit einem anderen Melder der Gruppe zusammenstoßen
  if (select array_agg(x.alt order by x.alt) is distinct from array_agg(x.neu order by x.neu)
      from (select alt, neu from jsonb_to_recordset(p_nummern) as y(id uuid, alt text, neu text)) x) then
    raise exception 'Beim Umsortieren dürfen nur die vorhandenen Nummern neu verteilt werden';
  end if;

  perform 1 from anlage_element where id = any (offen) order by id for update;
  select count(*) into gesperrt from anlage_element e join jsonb_to_recordset(p_nummern) as x(id uuid, alt text, neu text) on x.id = e.id
    where e.anlage_id = p_anlage_id and e.aktiv and e.nummer = x.alt;
  if gesperrt <> cardinality(offen)
     or (select count(distinct coalesce(gruppe, '')) from anlage_element where id = any (offen)) <> 1 then
    raise exception 'Die Nummern wurden inzwischen geändert. Bitte erneut versuchen.';
  end if;

  while cardinality(offen) > 0 loop
    -- Ein Element, dessen neue Nummer gerade frei ist
    select x.id into naechstes from jsonb_to_recordset(p_nummern) as x(id uuid, alt text, neu text)
      where x.id = any (offen)
        and not exists (select 1 from anlage_element e where e.id = any (offen) and e.id <> x.id and e.nummer = x.neu)
      limit 1;
    if naechstes is null then
      -- Ringtausch: eines macht seine Nummer kurz frei
      update anlage_element set nummer = '~' || id where id = offen[1];
    else
      update anlage_element e set nummer = x.neu from jsonb_to_recordset(p_nummern) as x(id uuid, alt text, neu text)
        where e.id = naechstes and x.id = e.id and e.nummer <> x.neu;
      offen := array_remove(offen, naechstes);
    end if;
  end loop;
end $$;
comment on function elemente_umnummerieren(uuid, jsonb) is 'Verteilt die Nummern aktiver Elemente einer Gruppe in einem Schritt neu (Umsortieren im Baum)';
revoke execute on function elemente_umnummerieren(uuid, jsonb) from public, anon;
grant execute on function elemente_umnummerieren(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
