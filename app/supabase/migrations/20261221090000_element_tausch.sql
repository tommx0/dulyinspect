-- Melder tauschen: Der neue Melder merkt sich, welchen er ersetzt (ersetzt_id).
--
-- Beim Anlegen mit ersetzt_id legt die Datenbank den alten Melder in derselben Transaktion still. So gibt es nie zwei aktive
-- Melder an einer Stelle und nie eine Lücke, auch wenn die Verbindung mittendrin abbricht. Offline getauschte Melder kommen
-- über die Warteschlange des Geräts: dort ist der alte dann schon stillgelegt, der Trigger ändert nichts mehr.

alter table anlage_element add column ersetzt_id uuid references anlage_element (id) on delete set null;
create index anlage_element_ersetzt on anlage_element (ersetzt_id) where ersetzt_id is not null;
comment on column anlage_element.ersetzt_id is 'Stillgelegtes Element, an dessen Stelle dieses eingebaut wurde (Melder tauschen)';

insert into log_bezeichnung (tabelle, spalte, text) values ('anlage_element', 'ersetzt_id', 'Ersetzt')
on conflict (tabelle, spalte) do nothing;

create function element_tausch() returns trigger
language plpgsql set search_path = public as $$
declare
  alt anlage_element;
begin
  -- Wiederherstellen einer Datensicherung: Zeilen unverändert übernehmen
  if coalesce(current_setting('session.revision', true), '') = 'ja' then return new; end if;
  if tg_op = 'UPDATE' then
    -- Der Verweis steht seit dem Tausch fest; nur das Löschen des alten Elements leert ihn
    if new.ersetzt_id is not null then new.ersetzt_id := old.ersetzt_id; end if;
    return new;
  end if;
  -- Ein Upsert eines schon vorhandenen Elements (spätere Änderung vor Ort) ist kein neuer Tausch
  if new.ersetzt_id is null or exists (select 1 from anlage_element where id = new.id) then return new; end if;
  select * into alt from anlage_element where id = new.ersetzt_id;
  if alt.id is null or alt.anlage_id <> new.anlage_id then
    raise exception 'Der alte Melder gehört nicht zu dieser Anlage';
  end if;
  if alt.aktiv then
    update anlage_element set aktiv = false where id = alt.id;
    if not found then raise exception 'Keine Berechtigung, den alten Melder stillzulegen'; end if;
  end if;
  return new;
end $$;
create trigger anlage_element_tausch before insert or update of ersetzt_id on anlage_element
  for each row execute function element_tausch();

notify pgrst, 'reload schema';
