-- E-maile do administratora LeadChecker o zgłoszeniach, które wymagają ręcznej obsługi.
-- DO URUCHOMIENIA W SUPABASE (SQL Editor).
--
-- Trzy przypadki:
--   biuro_z_katalogu – klient wybrał biuro bez konta (nie dostaje żadnego powiadomienia),
--   bez_biura        – „Dopasuj biuro za mnie” bez biura w okolicy albo biuro odrzuciło
--                      zgłoszenie i nie ma kolejnego,
--   prosba_o_kontakt – formularz na wizytówce biura.
--
-- Triggery dopisują zdarzenie do kolejki powiadomienia_admina. Wysyła Apps Script
-- (apps-script/powiadomienia-admina.gs) przez edge function powiadomienia_leada.
-- Kolejka nie kopiuje danych klienta: są czytane dopiero przy wysyłce, a po usunięciu
-- zgłoszenia (retencja RODO) znika też wpis.
-- Zdarzenia sprzed uruchomienia migracji nie są wysyłane.

begin;

create table if not exists public.powiadomienia_admina (
    id uuid primary key default gen_random_uuid(),
    typ text not null
        check (typ in ('biuro_z_katalogu', 'bez_biura', 'prosba_o_kontakt')),
    id_leada uuid references public.leady(id) on delete cascade,
    id_prosby uuid references public.prosby_o_kontakt_agencji(id) on delete cascade,
    utworzono timestamptz not null default now(),
    wyslano_at timestamptz,
    check (num_nonnulls(id_leada, id_prosby) = 1)
);

create unique index if not exists powiadomienia_admina_lead_uidx
    on public.powiadomienia_admina (id_leada, typ);
create unique index if not exists powiadomienia_admina_prosba_uidx
    on public.powiadomienia_admina (id_prosby);
create index if not exists powiadomienia_admina_oczekujace_idx
    on public.powiadomienia_admina (utworzono) where wyslano_at is null;

alter table public.powiadomienia_admina enable row level security;
revoke all on table public.powiadomienia_admina from public, anon, authenticated;
grant select, insert, update, delete on table public.powiadomienia_admina to service_role;

-- ---------------------------------------------------------------------------
-- Triggery. Błąd powiadomienia nie może zablokować zapisu zgłoszenia klienta.
-- ---------------------------------------------------------------------------

create or replace function public.dodaj_powiadomienie_admina_o_leadzie()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_typ text;
begin
    if new.agency_id is not null then
        if new.agency_id is distinct from old.agency_id
           and exists (
               select 1 from public.agencje a
               where a.id = new.agency_id and a.is_claimed = false
           ) then
            v_typ := 'biuro_z_katalogu';
        end if;
    elsif new.assignment_status is distinct from 'ACCEPTED'
          and (
              old.agency_id is not null
              or (new.lead_category = 'AUTOMATIC'
                  and old.lead_category is distinct from 'AUTOMATIC')
          ) then
        v_typ := 'bez_biura';
    end if;

    if v_typ is not null then
        insert into public.powiadomienia_admina (typ, id_leada)
        values (v_typ, new.id)
        on conflict (id_leada, typ) do update
        set utworzono = now(), wyslano_at = null;
    end if;

    return null;
exception when others then
    raise warning 'Powiadomienie admina (lead %): %', new.id, sqlerrm;
    return null;
end;
$function$;

drop trigger if exists leady_powiadomienie_admina on public.leady;
create trigger leady_powiadomienie_admina
    after update of agency_id, lead_category on public.leady
    for each row
    execute function public.dodaj_powiadomienie_admina_o_leadzie();

create or replace function public.dodaj_powiadomienie_admina_o_prosbie()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
    insert into public.powiadomienia_admina (typ, id_prosby)
    values ('prosba_o_kontakt', new.id)
    on conflict (id_prosby) do nothing;
    return null;
exception when others then
    raise warning 'Powiadomienie admina (prośba %): %', new.id, sqlerrm;
    return null;
end;
$function$;

drop trigger if exists prosby_powiadomienie_admina on public.prosby_o_kontakt_agencji;
create trigger prosby_powiadomienie_admina
    after insert on public.prosby_o_kontakt_agencji
    for each row
    execute function public.dodaj_powiadomienie_admina_o_prosbie();

-- ---------------------------------------------------------------------------
-- Odczyt i oznaczanie wysyłki (tylko service_role, przez edge function)
-- ---------------------------------------------------------------------------

create or replace function public.pobierz_powiadomienia_admina()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
    select coalesce(jsonb_agg(x.dane order by x.utworzono), '[]'::jsonb)
    from (
        select
            p.utworzono,
            jsonb_build_object(
                'id', p.id,
                'typ', p.typ,
                'utworzono', p.utworzono,
                'klient', coalesce(l.imie_nazwisko, r.imie),
                'telefon', coalesce(l.telefon_klienta, r.telefon),
                'email', coalesce(l.email_klienta, r.email),
                'wiadomosc', r.wiadomosc,
                'miejscowosc', l.miejscowosc,
                'typ_nieruchomosci', l.typ_nieruchomosci,
                'metraz_m2', l.metraz_m2,
                'cena_min', w.price_min,
                'cena_max', w.price_max,
                'priorytety', (
                    select string_agg(k.nazwa, ', ' order by s.poz)
                    from unnest(l.selected_criteria) with ordinality as s(id, poz)
                    join public.match_kategorie k on k.id = s.id
                ),
                'zgoda_auto', l.zgoda_auto_przekazania,
                'biuro', a.nazwa,
                'biuro_nip', a.nip,
                'biuro_slug', a.slug,
                'biuro_ma_konto', a.is_claimed
            ) as dane
        from public.powiadomienia_admina p
        left join public.leady l on l.id = p.id_leada
        left join public.prosby_o_kontakt_agencji r on r.id = p.id_prosby
        left join public.agencje a on a.id = coalesce(l.agency_id, r.id_agencji)
        left join lateral (
            select v.price_min, v.price_max
            from public.lead_valuations v
            where v.lead_id = l.id
            order by v.linked_at desc nulls last
            limit 1
        ) w on true
        where p.wyslano_at is null
          -- Sytuacja mogła się zmienić (np. zgłoszenie dostało już inne biuro).
          and case p.typ
              when 'bez_biura' then l.agency_id is null
              when 'biuro_z_katalogu' then a.is_claimed = false
              else true
          end
        order by p.utworzono
        limit 20
    ) x;
$function$;

create or replace function public.oznacz_powiadomienie_admina(p_id uuid)
returns void
language sql
security definer
set search_path to ''
as $function$
    update public.powiadomienia_admina set wyslano_at = now() where id = p_id;
$function$;

revoke all on function public.dodaj_powiadomienie_admina_o_leadzie() from public, anon, authenticated;
revoke all on function public.dodaj_powiadomienie_admina_o_prosbie() from public, anon, authenticated;
revoke all on function public.pobierz_powiadomienia_admina() from public, anon, authenticated;
revoke all on function public.oznacz_powiadomienie_admina(uuid) from public, anon, authenticated;
grant execute on function public.pobierz_powiadomienia_admina() to service_role;
grant execute on function public.oznacz_powiadomienie_admina(uuid) to service_role;

commit;
