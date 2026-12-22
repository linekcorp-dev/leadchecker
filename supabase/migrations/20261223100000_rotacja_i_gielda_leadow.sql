-- Rotacja leadów co 2 h, ukrywanie danych przed odblokowaniem i Giełda Leadów.
-- DO URUCHOMIENIA W SUPABASE (SQL Editor) po migracji 20261222200000,
-- PRZED scaleniem frontu (panel woła nowe funkcje i kolumny).
--
-- 1. Statusy: leady.assignment_status + GIELDA, dopasowania_leadow.status + expired.
-- 2. przekaz_lead_dalej (wewnętrzna): historia, kolejne biuro z rankingu albo Giełda.
-- 3. rotuj_przeterminowane_leady: co 5 minut z pg_cron.
-- 4. odrzuc_lead i wybierz_biuro_po_wycenie: brak kolejnego biura = Giełda.
-- 5. przejmij_lead_z_gieldy: kto pierwszy, ten lepszy, 1 LeadCoin.
-- 6. Odczyt w panelu: przed odblokowaniem tylko miasto i metraż, reszta NULL.
-- 7. Trigger na odblokowane_leady: kontakt kupuje tylko biuro, które ma leada.
--
-- Rotacji podlegają tylko leady AUTOMATIC albo ze zgodą zgoda_auto_przekazania.
-- Pozostałe po upływie 2 h zostają przy wybranym biurze.

begin;

-- ---------------------------------------------------------------------------
-- 1. Statusy
-- ---------------------------------------------------------------------------

alter table public.leady drop constraint if exists leady_assignment_status_check;
alter table public.leady add constraint leady_assignment_status_check check (
    assignment_status is null
    or assignment_status in ('ASSIGNED', 'ACCEPTED', 'RETURNED', 'GIELDA')
);

-- Lead na Giełdzie nigdy nie ma biura.
alter table public.leady drop constraint if exists leady_gielda_bez_agencji_check;
alter table public.leady add constraint leady_gielda_bez_agencji_check check (
    assignment_status is distinct from 'GIELDA' or agency_id is null
);

-- expired = biuro nie zareagowało w 2 h.
alter table public.dopasowania_leadow drop constraint if exists lead_matches_status_check;
alter table public.dopasowania_leadow add constraint lead_matches_status_check
    check (status in ('new', 'unlocked', 'archived', 'returned', 'expired'));

alter table public.historia_przydzialow_leadow
    drop constraint if exists historia_przydzialow_leadow_zrodlo_check;
alter table public.historia_przydzialow_leadow
    add constraint historia_przydzialow_leadow_zrodlo_check
    check (zrodlo in ('profil_agencji', 'perfect_match', 'gielda'));

-- Kontakty już kupione, które nie dostały statusu ACCEPTED.
update public.leady l
set assignment_status = 'ACCEPTED', accepted_at = o.odblokowano
from public.odblokowane_leady o
where o.id_leada = l.id
  and o.id_agencji = l.agency_id
  and l.assignment_status = 'ASSIGNED';

create index if not exists leady_gielda_idx
    on public.leady (utworzono desc) where assignment_status = 'GIELDA';
create index if not exists leady_sla_idx
    on public.leady (sla_deadline) where assignment_status = 'ASSIGNED';

-- Zakup z Giełdy ustawia biuro i ACCEPTED jednym UPDATE: trigger tego nie nadpisuje.
create or replace function public.ustaw_status_przypisania_leada()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
    if new.agency_id is not null
       and new.agency_id is distinct from old.agency_id
       and not (
           new.assignment_status is not distinct from 'ACCEPTED'
           and old.assignment_status is not distinct from 'GIELDA'
       ) then
        new.assignment_status := 'ASSIGNED';
        new.accepted_at := null;
    end if;
    return new;
end;
$function$;

-- E-mail „Zgłoszenie bez biura” do administratora: nie dla leadów z Giełdy,
-- bo czekają tam na biuro i ręczny przydział mógłby się z tym zderzyć.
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
    elsif coalesce(new.assignment_status, '') not in ('ACCEPTED', 'GIELDA')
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

-- ---------------------------------------------------------------------------
-- 2. Historia i przekazanie dalej (funkcje wewnętrzne)
-- ---------------------------------------------------------------------------

create or replace function public.zapisz_historie_leada(
    p_lead_id uuid,
    p_id_agencji uuid,
    p_status text,
    p_zrodlo text default 'perfect_match'
)
returns void
language sql
security definer
set search_path to ''
as $function$
    insert into public.historia_przydzialow_leadow (
        id_leada, id_agencji, kolejnosc, wynik_match, zrodlo, status,
        zaoferowano_at, wazny_do, zakonczono_at
    )
    select
        l.id,
        p_id_agencji,
        (select coalesce(max(h.kolejnosc), 0) + 1
         from public.historia_przydzialow_leadow h
         where h.id_leada = l.id),
        l.match_score,
        p_zrodlo,
        p_status,
        coalesce(l.assigned_at, now()),
        coalesce(l.sla_deadline, now()),
        now()
    from public.leady l
    where l.id = p_lead_id
    on conflict (id_leada, id_agencji) do update
    set status = excluded.status,
        zakonczono_at = excluded.zakonczono_at;
$function$;

-- Zamyka obecny przydział i oddaje leada kolejnemu biuru albo na Giełdę.
-- p_powod: 'odrzucona' (biuro odrzuciło) lub 'wygasla' (minęły 2 h).
-- Zwraca: zwrocony (brak zgody na przekazanie dalej), przekazany, gielda.
create or replace function public.przekaz_lead_dalej(p_lead_id uuid, p_powod text)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_lead public.leady%rowtype;
    v_wojewodztwo text;
    v_nastepna uuid;
    v_wynik integer;
    v_liczba integer;
begin
    select * into v_lead
    from public.leady l
    where l.id = p_lead_id
    for update;

    if not found then
        raise exception 'Lead nie istnieje.';
    end if;

    if v_lead.agency_id is not null then
        perform public.zapisz_historie_leada(p_lead_id, v_lead.agency_id, p_powod);

        update public.dopasowania_leadow
        set status = case when p_powod = 'wygasla' then 'expired' else 'returned' end,
            odrzucono_at = now()
        where id_leada = p_lead_id
          and id_agencji = v_lead.agency_id
          and status = 'new';
    end if;

    if (
        v_lead.lead_category is distinct from 'AUTOMATIC'
        and coalesce(v_lead.zgoda_auto_przekazania, false) is not true
    ) or (
        coalesce(v_lead.zgoda_partnerzy, false) is not true
        and v_lead.zgoda_przekazania_biuru_at is null
    ) then
        update public.leady
        set agency_id = null,
            assignment_status = 'RETURNED',
            sla_deadline = null
        where id = p_lead_id;

        return 'zwrocony';
    end if;

    select nullif(trim(v.input_snapshot ->> 'voivodeship'), '')
    into v_wojewodztwo
    from public.lead_valuations v
    where v.lead_id = p_lead_id
    order by v.linked_at desc nulls last
    limit 1;

    -- Ranking zgłasza wyjątek przy braku miasta lub nieaktywnej kategorii.
    -- Taki lead idzie na Giełdę zamiast blokować się na zawsze.
    begin
        select r.agency_id, r.match_score
        into v_nastepna, v_wynik
        from public.ranking_agencji_match(
            v_lead.miejscowosc, v_lead.selected_criteria, v_wojewodztwo
        ) r
        left join public.portfele_leadcoin pl on pl.id_agencji = r.agency_id
        where r.agency_id is distinct from v_lead.agency_id
          and not exists (
              select 1 from public.historia_przydzialow_leadow h
              where h.id_leada = p_lead_id
                and h.id_agencji = r.agency_id
          )
          and not exists (
              select 1 from public.dopasowania_leadow d
              where d.id_leada = p_lead_id
                and d.id_agencji = r.agency_id
                and d.status in ('returned', 'expired')
          )
        order by (coalesce(pl.saldo, 0) > 0) desc, r.pozycja
        limit 1;
    exception when raise_exception then
        v_nastepna := null;
    end;

    -- Jeden UPDATE: lead nie przechodzi przez stan „bez biura”.
    if v_nastepna is null then
        update public.leady
        set agency_id = null,
            assignment_status = 'GIELDA',
            match_score = null,
            sla_deadline = null,
            status = 'new'
        where id = p_lead_id;

        return 'gielda';
    end if;

    update public.leady
    set agency_id = v_nastepna,
        assignment_status = 'ASSIGNED',
        lead_category = 'AUTOMATIC',
        match_score = v_wynik,
        sla_deadline = now() + interval '2 hours',
        assigned_at = now(),
        status = 'matched'
    where id = p_lead_id;

    v_liczba := greatest(coalesce(cardinality(v_lead.selected_criteria), 1), 1);

    insert into public.dopasowania_leadow (
        id_leada, id_agencji, liczba_dopasowanych_uslug,
        wynik_match, liczba_kryteriow_match, status, email_powiadomienie_status
    )
    values (
        p_lead_id, v_nastepna, v_liczba, coalesce(v_wynik, 0), v_liczba, 'new', 'pending'
    )
    on conflict (id_leada, id_agencji) do update
    set wynik_match = excluded.wynik_match,
        liczba_kryteriow_match = excluded.liczba_kryteriow_match,
        status = 'new',
        dopasowano = now(),
        wazny_do = null,
        email_powiadomienie_status = 'pending',
        email_powiadomienie_wyslane_at = null;

    return 'przekazany';
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Rotacja
-- ---------------------------------------------------------------------------

create or replace function public.rotuj_przeterminowane_leady()
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_id uuid;
    v_liczba integer := 0;
begin
    for v_id in
        select l.id
        from public.leady l
        where (
                (l.assignment_status = 'ASSIGNED' and l.sla_deadline < now())
                -- Zgłoszenia, które zostały bez biura.
                or (
                    l.agency_id is null
                    and l.lead_category is not null
                    and coalesce(l.assignment_status, 'RETURNED') = 'RETURNED'
                )
              )
          and (l.lead_category = 'AUTOMATIC' or l.zgoda_auto_przekazania = true)
          and (l.zgoda_partnerzy = true or l.zgoda_przekazania_biuru_at is not null)
          -- Kontakt już sprzedany: nigdy nie rotuje.
          and not exists (
              select 1 from public.odblokowane_leady o where o.id_leada = l.id
          )
        order by l.sla_deadline nulls first
        limit 200
        for update of l skip locked
    loop
        begin
            perform public.przekaz_lead_dalej(v_id, 'wygasla');
            v_liczba := v_liczba + 1;
        exception when others then
            -- Jeden wadliwy lead nie zatrzymuje pozostałych.
            raise warning 'Rotacja leada %: %', v_id, sqlerrm;
        end;
    end loop;

    return v_liczba;
end;
$function$;

revoke all on function public.zapisz_historie_leada(uuid, uuid, text, text)
    from public, anon, authenticated;
revoke all on function public.przekaz_lead_dalej(uuid, text) from public, anon, authenticated;
revoke all on function public.rotuj_przeterminowane_leady() from public, anon, authenticated;
grant execute on function public.rotuj_przeterminowane_leady() to service_role;

-- ---------------------------------------------------------------------------
-- 4. odrzuc_lead i wybierz_biuro_po_wycenie
-- ---------------------------------------------------------------------------

create or replace function public.odrzuc_lead(p_lead_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_agencja uuid;
    v_lead public.leady%rowtype;
begin
    if auth.uid() is null then
        raise exception 'Brak zalogowanego użytkownika.';
    end if;

    select a.id into v_agencja
    from public.agencje a
    where a.id_wlasciciela = auth.uid()
    limit 1;

    if v_agencja is null then
        raise exception 'Nie znaleziono agencji.';
    end if;

    select * into v_lead
    from public.leady l
    where l.id = p_lead_id
    for update;

    if not found then
        raise exception 'Lead nie istnieje.';
    end if;

    -- Stare leady (sprzed Perfect Match): dotychczasowa logika.
    if v_lead.agency_id is null and v_lead.assignment_status is null then
        if not exists (
            select 1 from public.dopasowania_leadow d
            where d.id_leada = p_lead_id
              and d.id_agencji = v_agencja
              and d.status = 'new'
        ) then
            raise exception 'Ten lead nie jest aktywny dla Twojej agencji.';
        end if;

        update public.historia_przydzialow_leadow h
        set status = 'odrzucona', zakonczono_at = now()
        where h.id_leada = p_lead_id and h.id_agencji = v_agencja and h.status = 'aktywna';

        delete from public.dopasowania_leadow d
        where d.id_leada = p_lead_id and d.id_agencji = v_agencja and d.status = 'new';

        return public.przydziel_lead_do_jednej_agencji(p_lead_id, null);
    end if;

    if v_lead.agency_id is distinct from v_agencja
       or coalesce(v_lead.assignment_status, 'ASSIGNED') <> 'ASSIGNED' then
        raise exception 'Ten lead nie jest aktywny dla Twojej agencji.';
    end if;

    return jsonb_build_object(
        'wynik', public.przekaz_lead_dalej(p_lead_id, 'odrzucona')
    );
end;
$function$;

-- Jak w 20261222200000; zmieniona tylko gałąź „brak biur w obszarze”.
create or replace function public.wybierz_biuro_po_wycenie(
    p_id_wyceny uuid,
    p_kategorie text[],
    p_kategoria_leada text,
    p_id_agencji uuid default null,
    p_zgoda_przekazanie boolean default false,
    p_zgoda_auto boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_kategoria text := upper(trim(coalesce(p_kategoria_leada, '')));
    v_lead uuid;
    v_miejscowosc text;
    v_wojewodztwo text;
    v_przypisana uuid;
    v_kryteria text[];
    v_wynik integer;
    v_agencja uuid;
    v_liczba_kryteriow integer;
    v_przejete boolean;
begin
    if p_id_wyceny is null then
        raise exception 'Brak ID wyceny';
    end if;

    if v_kategoria not in ('PERFECT_MATCH', 'PREFERRED', 'AUTOMATIC', 'DIRECT') then
        raise exception 'Nieprawidłowy rodzaj wyboru';
    end if;

    if coalesce(p_zgoda_przekazanie, false) is not true then
        raise exception 'Wymagana zgoda na przekazanie danych wybranemu biuru';
    end if;

    v_liczba_kryteriow := coalesce(array_length(p_kategorie, 1), 0);

    if v_liczba_kryteriow not between 1 and 3 then
        raise exception 'Należy wybrać od 1 do 3 kategorii';
    end if;

    select v.lead_id, nullif(trim(v.input_snapshot ->> 'voivodeship'), '')
    into v_lead, v_wojewodztwo
    from public.lead_valuations v
    where v.id = p_id_wyceny
      and v.lead_id is not null
      and v.linked_at > now() - interval '2 hours';

    if v_lead is null then
        raise exception 'Nie znaleziono potwierdzonego zgłoszenia dla tej wyceny';
    end if;

    select l.miejscowosc, l.agency_id
    into v_miejscowosc, v_przypisana
    from public.leady l
    where l.id = v_lead
    for update;

    -- Lead już ma biuro (np. podwójne kliknięcie): zwracamy to samo biuro.
    if v_przypisana is not null then
        return (
            select jsonb_build_object(
                'agency_id', a.id,
                'nazwa', a.nazwa,
                'slug', a.slug,
                'is_claimed', a.is_claimed,
                'lead_category', l.lead_category,
                'juz_przypisany', true
            )
            from public.leady l
            join public.agencje a on a.id = l.agency_id
            where l.id = v_lead
        );
    end if;

    select array_agg(upper(trim(k.id)) order by k.poz)
    into v_kryteria
    from unnest(p_kategorie) with ordinality as k(id, poz);

    -- Walidacja kategorii (K01–K12, aktywne, bez powtórzeń) i zapis priorytetów.
    perform public.zapisz_match_preferencje_leada(
        v_lead,
        (
            select jsonb_agg(
                jsonb_build_object('id', k.id, 'priorytet', k.poz)
                order by k.poz
            )
            from unnest(v_kryteria) with ordinality as k(id, poz)
        )
    );

    update public.leady
    set zgoda_przekazania_biuru_at = now(),
        zgoda_auto_przekazania = coalesce(p_zgoda_auto, false)
    where id = v_lead;

    if v_kategoria in ('PERFECT_MATCH', 'PREFERRED') then
        if p_id_agencji is null then
            raise exception 'Wybierz biuro';
        end if;

        select m.match_score
        into v_wynik
        from public.get_matched_agencies(v_miejscowosc, v_kryteria, v_wojewodztwo) m
        where m.agency_id = p_id_agencji
          and m.is_preferred = (v_kategoria = 'PREFERRED');

        if not found then
            raise exception 'To biuro nie jest już dostępne dla tej lokalizacji. Odśwież wyniki.';
        end if;

        v_agencja := public.assign_lead(
            v_lead, v_kategoria, p_id_agencji, v_kryteria, v_wynik
        );
    elsif v_kategoria = 'DIRECT' then
        -- Klient przyszedł z wizytówki biura: wystarczy, że wizytówka jest dostępna.
        if not exists (
            select 1 from public.agencje a
            where a.id = p_id_agencji
              and (
                  a.is_claimed = false
                  or (a.profil_publiczny = true and a.profil_uzupelniony = true)
              )
        ) then
            raise exception 'To biuro nie jest już dostępne. Wybierz inne z listy.';
        end if;

        v_agencja := public.assign_lead(
            v_lead, 'DIRECT', p_id_agencji, v_kryteria, null
        );
    else
        if exists (
            select 1
            from public.ranking_agencji_match(v_miejscowosc, v_kryteria, v_wojewodztwo)
        ) then
            v_agencja := public.assign_lead(
                v_lead, 'AUTOMATIC', null, v_kryteria, null
            );
        else
            -- Brak biur w obszarze: lead trafia na Giełdę Leadów.
            update public.leady
            set lead_category = 'AUTOMATIC',
                selected_criteria = v_kryteria,
                assignment_status = 'GIELDA',
                sla_deadline = null
            where id = v_lead;

            delete from public.dopasowania_leadow d
            where d.id_leada = v_lead
              and d.status <> 'unlocked';

            return jsonb_build_object(
                'agency_id', null,
                'lead_category', 'AUTOMATIC',
                'juz_przypisany', false
            );
        end if;
    end if;

    select l.match_score into v_wynik from public.leady l where l.id = v_lead;
    select a.is_claimed into v_przejete from public.agencje a where a.id = v_agencja;

    -- Panel agencji: jedno dopasowanie dla wybranego biura, pozostałe usuwamy.
    delete from public.dopasowania_leadow d
    where d.id_leada = v_lead
      and d.id_agencji <> v_agencja
      and d.status <> 'unlocked';

    insert into public.dopasowania_leadow (
        id_leada,
        id_agencji,
        liczba_dopasowanych_uslug,
        wynik_match,
        liczba_kryteriow_match,
        status,
        email_powiadomienie_status
    )
    values (
        v_lead,
        v_agencja,
        v_liczba_kryteriow,
        case when v_przejete then coalesce(v_wynik, 0) end,
        v_liczba_kryteriow,
        'new',
        -- Biuro z katalogu nie ma e-maila w systemie: kontaktuje się admin.
        case when v_przejete then 'pending' else 'pominiete' end
    )
    on conflict (id_leada, id_agencji) do update
    set wynik_match = excluded.wynik_match,
        liczba_kryteriow_match = excluded.liczba_kryteriow_match,
        status = case
            when public.dopasowania_leadow.status = 'unlocked' then 'unlocked'
            else 'new'
        end;

    update public.leady set status = 'matched' where id = v_lead;

    return (
        select jsonb_build_object(
            'agency_id', a.id,
            'nazwa', a.nazwa,
            'slug', a.slug,
            'is_claimed', a.is_claimed,
            'lead_category', v_kategoria,
            'juz_przypisany', false
        )
        from public.agencje a
        where a.id = v_agencja
    );
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Giełda Leadów
-- ---------------------------------------------------------------------------

-- Tylko dane niezbędne na karcie. Dane klienta nie opuszczają bazy.
create or replace function public.pobierz_leady_gieldy()
returns table(
    id_leada uuid,
    miejscowosc text,
    metraz_m2 numeric,
    created_at timestamptz,
    status text
)
language sql
stable
security definer
set search_path to ''
as $function$
    select l.id, l.miejscowosc, l.metraz_m2, l.utworzono, l.assignment_status
    from public.leady l
    where l.assignment_status = 'GIELDA'
      and l.agency_id is null
      and (l.zgoda_partnerzy = true or l.zgoda_przekazania_biuru_at is not null)
      and exists (
          select 1 from public.agencje a
          where a.id_wlasciciela = auth.uid()
            and a.profil_uzupelniony = true
      )
    order by l.utworzono desc;
$function$;

create or replace function public.policz_leady_gieldy()
returns integer
language sql
stable
security definer
set search_path to ''
as $function$
    select count(*)::integer from public.pobierz_leady_gieldy();
$function$;

create or replace function public.przejmij_lead_z_gieldy(p_lead_id uuid)
returns table(
    wynik text,
    saldo_po_operacji bigint,
    imie text,
    telefon text,
    email text,
    adres text,
    wiadomosc_klienta text
)
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_agencja uuid;
    v_lead public.leady%rowtype;
    v_saldo bigint;
    v_wynik text := 'odblokowany';
begin
    if auth.uid() is null then
        raise exception 'Brak zalogowanego użytkownika';
    end if;

    select a.id into v_agencja
    from public.agencje a
    where a.id_wlasciciela = auth.uid()
      and a.profil_uzupelniony = true
    limit 1;

    if v_agencja is null then
        raise exception 'Nie znaleziono agencji';
    end if;

    -- Drugie biuro czeka tu na pierwsze i widzi już zmieniony status.
    select * into v_lead
    from public.leady l
    where l.id = p_lead_id
    for update;

    if not found then
        raise exception 'Ten lead nie jest już dostępny';
    end if;

    select p.saldo into v_saldo
    from public.portfele_leadcoin p
    where p.id_agencji = v_agencja
    for update;

    if not found then
        raise exception 'Nie znaleziono portfela LeadCoin';
    end if;

    if v_lead.agency_id = v_agencja and v_lead.assignment_status = 'ACCEPTED' then
        -- Podwójne kliknięcie: te same dane, bez drugiej opłaty.
        v_wynik := 'juz_odblokowany';
    else
        if v_lead.assignment_status is distinct from 'GIELDA'
           or v_lead.agency_id is not null then
            raise exception 'Ten lead został już odblokowany przez inne biuro';
        end if;

        if v_lead.zgoda_partnerzy is not true
           and v_lead.zgoda_przekazania_biuru_at is null then
            raise exception 'Brak zgody klienta na przekazanie danych';
        end if;

        if v_saldo < 1 then
            return query
            select 'brak_srodkow'::text, v_saldo,
                   null::text, null::text, null::text, null::text, null::text;
            return;
        end if;

        update public.leady
        set agency_id = v_agencja,
            assignment_status = 'ACCEPTED',
            accepted_at = now(),
            assigned_at = now(),
            sla_deadline = null,
            status = 'matched'
        where id = p_lead_id;

        update public.portfele_leadcoin
        set saldo = saldo - 1
        where id_agencji = v_agencja
        returning saldo into v_saldo;

        insert into public.dopasowania_leadow (
            id_leada, id_agencji, status, zrodlo_przydzialu, email_powiadomienie_status
        )
        values (p_lead_id, v_agencja, 'unlocked', 'gielda', 'pominiete')
        on conflict (id_leada, id_agencji) do update
        set status = 'unlocked',
            zrodlo_przydzialu = 'gielda',
            dopasowano = now(),
            wazny_do = null,
            odrzucono_at = null,
            email_powiadomienie_status = 'pominiete';

        insert into public.odblokowane_leady (id_agencji, id_leada)
        values (v_agencja, p_lead_id);

        insert into public.transakcje_leadcoin (
            id_agencji, typ_operacji, zmiana_salda, saldo_po_operacji,
            kwota_pln, id_leada, opis
        )
        values (
            v_agencja, 'lead_unlock', -1, v_saldo, 0, p_lead_id,
            'Odblokowanie leada z Giełdy'
        );

        perform public.zapisz_historie_leada(p_lead_id, v_agencja, 'odblokowana', 'gielda');
    end if;

    return query
    select v_wynik, v_saldo,
           v_lead.imie_nazwisko, v_lead.telefon_klienta, v_lead.email_klienta,
           nullif(trim(v_lead.adres_nieruchomosci), ''), v_lead.wiadomosc_klienta;
end;
$function$;

revoke all on function public.pobierz_leady_gieldy() from public, anon;
revoke all on function public.policz_leady_gieldy() from public, anon;
revoke all on function public.przejmij_lead_z_gieldy(uuid) from public, anon;
grant execute on function public.pobierz_leady_gieldy() to authenticated;
grant execute on function public.policz_leady_gieldy() to authenticated;
grant execute on function public.przejmij_lead_z_gieldy(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Odczyt w panelu
-- ---------------------------------------------------------------------------

-- Pulpit korzysta z pobierz_leady_agencji, więc reguła ukrywania jest jedna.
drop function if exists public.pobierz_ostatnie_dopasowania_pulpitu(integer);
drop function if exists public.pobierz_leady_agencji();

create function public.pobierz_leady_agencji()
returns table(
    id_dopasowania uuid,
    id_leada uuid,
    data_dopasowania timestamptz,
    created_at timestamptz,
    miejscowosc text,
    typ_nieruchomosci text,
    metraz_m2 numeric,
    liczba_pokoi integer,
    liczba_dopasowanych_uslug integer,
    wspolne_uslugi text[],
    status text,
    wynik_match numeric,
    liczba_kryteriow_match integer,
    kryteria_match text[],
    selected_criteria text[],
    wazny_do timestamptz,
    zrodlo_przydzialu text,
    lead_category text,
    match_score integer,
    sla_deadline timestamptz,
    assignment_status text,
    imie text,
    telefon text,
    email text,
    adres text,
    wiadomosc_klienta text
)
language sql
stable
security definer
set search_path to ''
as $function$
    select
        d.id,
        d.id_leada,
        d.dopasowano,
        l.utworzono,
        l.miejscowosc,
        case when o.odblokowany then l.typ_nieruchomosci end,
        l.metraz_m2,
        case when o.odblokowany then l.liczba_pokoi end,
        d.liczba_dopasowanych_uslug,
        case when o.odblokowany then coalesce((
            select array_agg(u.nazwa order by u.nazwa)
            from public.potrzeby_leadow pl
            join public.uslugi_agencji ua on ua.id_agencji = a.id and ua.id_uslugi = pl.id_uslugi
            join public.uslugi u on u.id = ua.id_uslugi
            where pl.id_leada = l.id
        ), array[]::text[]) else array[]::text[] end,
        d.status,
        d.wynik_match,
        d.liczba_kryteriow_match,
        coalesce(
            (
                select array_agg(mk.nazwa order by k.poz)
                from unnest(l.selected_criteria) with ordinality as k(id, poz)
                join public.match_kategorie mk on mk.id = upper(trim(k.id))
            ),
            (
                select array_agg(mk.nazwa order by lmp.priorytet)
                from public.leady_match_preferencje lmp
                join public.match_kategorie mk on mk.id = lmp.id_kategorii
                where lmp.id_leada = l.id
            ),
            array[]::text[]
        ),
        l.selected_criteria,
        d.wazny_do,
        d.zrodlo_przydzialu,
        l.lead_category,
        -- match_score leada dotyczy obecnego biura, poprzednie widzą własny wynik.
        case when l.agency_id = a.id then l.match_score
             else round(d.wynik_match)::integer end,
        case when l.agency_id = a.id and d.status = 'new' then l.sla_deadline end,
        case when l.agency_id = a.id then l.assignment_status end,
        case when o.odblokowany then l.imie_nazwisko end,
        case when o.odblokowany then l.telefon_klienta end,
        case when o.odblokowany then l.email_klienta end,
        case when o.odblokowany then nullif(trim(l.adres_nieruchomosci), '') end,
        case when o.odblokowany then l.wiadomosc_klienta end
    from public.dopasowania_leadow d
    join public.agencje a on a.id = d.id_agencji
    join public.leady l on l.id = d.id_leada
    cross join lateral (
        select exists (
            select 1 from public.odblokowane_leady ol
            where ol.id_leada = l.id and ol.id_agencji = a.id
        ) and (
            (l.assignment_status = 'ACCEPTED' and l.agency_id = a.id)
            -- Kontakt kupiony w starym obiegu (bez statusów przypisania).
            or (l.assignment_status is null and l.agency_id is null)
        ) as odblokowany
    ) o
    where a.id_wlasciciela = auth.uid()
      and (
          coalesce(l.zgoda_partnerzy, false) = true
          or l.zgoda_przekazania_biuru_at is not null
      )
    order by d.dopasowano desc;
$function$;

create function public.pobierz_ostatnie_dopasowania_pulpitu(p_limit integer default 5)
returns table(
    id_dopasowania uuid,
    id_leada uuid,
    miejscowosc text,
    typ_nieruchomosci text,
    metraz_m2 numeric,
    liczba_pokoi integer,
    liczba_dopasowanych_uslug integer,
    status text,
    dopasowano timestamptz,
    lead_category text,
    match_score integer,
    sla_deadline timestamptz,
    assignment_status text,
    imie text,
    telefon text,
    email text,
    adres text,
    wiadomosc_klienta text
)
language sql
stable
security definer
set search_path to ''
as $function$
    select
        p.id_dopasowania, p.id_leada, p.miejscowosc, p.typ_nieruchomosci,
        p.metraz_m2, p.liczba_pokoi, p.liczba_dopasowanych_uslug, p.status,
        p.data_dopasowania, p.lead_category, p.match_score, p.sla_deadline,
        p.assignment_status, p.imie, p.telefon, p.email, p.adres, p.wiadomosc_klienta
    from public.pobierz_leady_agencji() p
    order by p.data_dopasowania desc
    limit least(greatest(coalesce(p_limit, 5), 1), 10);
$function$;

create or replace function public.pobierz_kontakt_leada(p_id_leada uuid)
returns table(
    imie_nazwisko text,
    email_klienta text,
    telefon_klienta text,
    wiadomosc_klienta text
)
language sql
security definer
set search_path to ''
as $function$
    select p.imie, p.email, p.telefon, p.wiadomosc_klienta
    from public.pobierz_leady_agencji() p
    where p.id_leada = p_id_leada
      and p.telefon is not null
    limit 1;
$function$;

revoke all on function public.pobierz_leady_agencji() from public, anon;
revoke all on function public.pobierz_ostatnie_dopasowania_pulpitu(integer) from public, anon;
grant execute on function public.pobierz_leady_agencji() to authenticated;
grant execute on function public.pobierz_ostatnie_dopasowania_pulpitu(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Blokada sprzedaży z pominięciem przypisania (stare odblokuj_lead)
-- ---------------------------------------------------------------------------

-- Bez tego biuro mogło kupić kontakt z pominięciem statusu ACCEPTED,
-- a rotacja sprzedałaby tego samego leada drugi raz.
create or replace function public.pilnuj_odblokowania_leada()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_lead public.leady%rowtype;
begin
    select * into v_lead
    from public.leady l
    where l.id = new.id_leada
    for update;

    if (v_lead.agency_id is not null or v_lead.assignment_status is not null)
       and v_lead.agency_id is distinct from new.id_agencji then
        raise exception 'Ten lead nie jest przypisany do Twojej agencji';
    end if;

    if v_lead.agency_id = new.id_agencji and v_lead.assignment_status = 'ASSIGNED' then
        update public.leady
        set assignment_status = 'ACCEPTED', accepted_at = now()
        where id = new.id_leada;
    end if;

    return new;
end;
$function$;

revoke all on function public.pilnuj_odblokowania_leada() from public, anon, authenticated;

drop trigger if exists odblokowane_leady_pilnuj on public.odblokowane_leady;
create trigger odblokowane_leady_pilnuj
    before insert on public.odblokowane_leady
    for each row
    execute function public.pilnuj_odblokowania_leada();

commit;

-- ---------------------------------------------------------------------------
-- 8. Harmonogram co 5 minut. Bez pg_cron migracja przechodzi, a rotację
--    trzeba uruchomić po włączeniu rozszerzenia (ponów ten blok).
-- ---------------------------------------------------------------------------

do $$
begin
    if exists (select 1 from pg_extension where extname = 'pg_cron') then
        perform cron.schedule(
            'leadchecker_rotacja_leadow',
            '*/5 * * * *',
            'select public.rotuj_przeterminowane_leady();'
        );
    else
        raise notice 'pg_cron nie jest włączony: rotacja nie ma harmonogramu';
    end if;
exception when others then
    raise notice 'Nie ustawiono harmonogramu rotacji: %', sqlerrm;
end;
$$;
