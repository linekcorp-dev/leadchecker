-- Perfect Match Tura 3: obsługa SLA w panelu agencji ("Moje Leady").
--
-- 1. leady.assignment_status (ASSIGNED / ACCEPTED / RETURNED) + accepted_at.
--    Trigger ustawia ASSIGNED przy każdym przypisaniu (assign_lead, odrzuc_lead).
-- 2. dopasowania_leadow.status dostaje wartość 'returned' (lead odrzucony
--    przez tę agencję; zostaje w historii i blokuje ponowny przydział).
-- 3. akceptuj_lead(p_lead_id): ASSIGNED -> ACCEPTED, 1 LeadCoin (jak dotąd
--    odblokowanie), odblokowuje kontakt.
-- 4. odrzuc_lead(p_lead_id): RETURNED; przy AUTOMATIC lub zgodzie na
--    przekazanie dalej przydziela kolejnej agencji z rankingu (+2 h SLA).
--    Stare leady (bez agency_id) obsługuje dotychczasowa logika.
-- 5. pobierz_leady_agencji / pobierz_ostatnie_dopasowania_pulpitu zwracają
--    lead_category, match_score, sla_deadline, priorytety sprzedającego.
--    pobierz_kontakt_leada akceptuje też zgodę z nowego flow /wycena.

-- ---------------------------------------------------------------------------
-- 1. Kolumny i statusy
-- ---------------------------------------------------------------------------

alter table public.leady add column if not exists assignment_status text;
alter table public.leady add column if not exists accepted_at timestamptz;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'leady_assignment_status_check'
    ) then
        alter table public.leady
            add constraint leady_assignment_status_check
            check (
                assignment_status is null
                or assignment_status in ('ASSIGNED', 'ACCEPTED', 'RETURNED')
            );
    end if;
end;
$$;

alter table public.dopasowania_leadow
    drop constraint if exists lead_matches_status_check;
alter table public.dopasowania_leadow
    add constraint lead_matches_status_check
    check (status in ('new', 'unlocked', 'archived', 'returned'));

-- Istniejące przypisane leady (Tura 2) dostają status ASSIGNED.
update public.leady
set assignment_status = 'ASSIGNED'
where agency_id is not null
  and assignment_status is null;

create or replace function public.ustaw_status_przypisania_leada()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
    if new.agency_id is not null
       and new.agency_id is distinct from old.agency_id then
        new.assignment_status := 'ASSIGNED';
        new.accepted_at := null;
    end if;
    return new;
end;
$function$;

drop trigger if exists leady_status_przypisania on public.leady;
create trigger leady_status_przypisania
    before update of agency_id on public.leady
    for each row
    execute function public.ustaw_status_przypisania_leada();

-- ---------------------------------------------------------------------------
-- 2. akceptuj_lead
-- ---------------------------------------------------------------------------

create or replace function public.akceptuj_lead(p_lead_id uuid)
returns table(
    wynik text,
    saldo_po_operacji bigint,
    imie_nazwisko text,
    email_klienta text,
    telefon_klienta text
)
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_agencja uuid;
    v_lead public.leady%rowtype;
    v_saldo bigint;
begin
    if auth.uid() is null then
        raise exception 'Brak zalogowanego użytkownika';
    end if;

    select a.id into v_agencja
    from public.agencje a
    where a.id_wlasciciela = auth.uid()
    limit 1;

    if v_agencja is null then
        raise exception 'Nie znaleziono agencji';
    end if;

    select * into v_lead
    from public.leady l
    where l.id = p_lead_id
    for update;

    if not found or v_lead.agency_id is distinct from v_agencja then
        raise exception 'Ten lead nie jest przypisany do Twojej agencji';
    end if;

    if v_lead.assignment_status = 'ACCEPTED' then
        return query
        select 'juz_zaakceptowany'::text,
               (select p.saldo from public.portfele_leadcoin p where p.id_agencji = v_agencja),
               v_lead.imie_nazwisko, v_lead.email_klienta, v_lead.telefon_klienta;
        return;
    end if;

    if coalesce(v_lead.assignment_status, 'ASSIGNED') <> 'ASSIGNED' then
        raise exception 'Ten lead nie czeka na akceptację';
    end if;

    if coalesce(v_lead.zgoda_partnerzy, false) is not true
       and v_lead.zgoda_przekazania_biuru_at is null then
        raise exception 'Brak zgody klienta na przekazanie danych';
    end if;

    select p.saldo into v_saldo
    from public.portfele_leadcoin p
    where p.id_agencji = v_agencja
    for update;

    if not found then
        raise exception 'Nie znaleziono portfela LeadCoin';
    end if;

    if not exists (
        select 1 from public.odblokowane_leady o
        where o.id_agencji = v_agencja and o.id_leada = p_lead_id
    ) then
        if v_saldo < 1 then
            return query
            select 'brak_srodkow'::text, v_saldo, null::text, null::text, null::text;
            return;
        end if;

        update public.portfele_leadcoin
        set saldo = saldo - 1
        where id_agencji = v_agencja
        returning saldo into v_saldo;

        insert into public.odblokowane_leady (id_agencji, id_leada)
        values (v_agencja, p_lead_id);

        insert into public.transakcje_leadcoin (
            id_agencji, typ_operacji, zmiana_salda, saldo_po_operacji, kwota_pln, opis
        )
        values (
            v_agencja, 'lead_unlock', -1, v_saldo, 0, 'Akceptacja leada (SLA)'
        );
    end if;

    update public.leady
    set assignment_status = 'ACCEPTED',
        accepted_at = now()
    where id = p_lead_id;

    update public.dopasowania_leadow
    set status = 'unlocked'
    where id_agencji = v_agencja and id_leada = p_lead_id;

    update public.historia_przydzialow_leadow
    set status = 'odblokowana', zakonczono_at = now()
    where id_agencji = v_agencja and id_leada = p_lead_id and status = 'aktywna';

    return query
    select 'zaakceptowany'::text, v_saldo,
           v_lead.imie_nazwisko, v_lead.email_klienta, v_lead.telefon_klienta;
end;
$function$;

revoke all on function public.akceptuj_lead(uuid) from public, anon;
grant execute on function public.akceptuj_lead(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. odrzuc_lead (zmiana nazwy parametru: p_id_leada -> p_lead_id)
-- ---------------------------------------------------------------------------

drop function if exists public.odrzuc_lead(uuid);

create function public.odrzuc_lead(p_lead_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_agencja uuid;
    v_lead public.leady%rowtype;
    v_wojewodztwo text;
    v_nastepna uuid;
    v_wynik integer;
    v_liczba integer;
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

    -- Stare leady (sprzed Perfect Match, bez agency_id): dotychczasowa logika.
    if v_lead.agency_id is null then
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

    if v_lead.agency_id <> v_agencja
       or coalesce(v_lead.assignment_status, 'ASSIGNED') <> 'ASSIGNED' then
        raise exception 'Ten lead nie jest aktywny dla Twojej agencji.';
    end if;

    -- Zwrot przez obecną agencję.
    update public.dopasowania_leadow
    set status = 'returned', odrzucono_at = now()
    where id_leada = p_lead_id and id_agencji = v_agencja;

    update public.historia_przydzialow_leadow h
    set status = 'odrzucona', zakonczono_at = now()
    where h.id_leada = p_lead_id and h.id_agencji = v_agencja and h.status = 'aktywna';

    update public.leady
    set agency_id = null,
        assignment_status = 'RETURNED',
        sla_deadline = null
    where id = p_lead_id;

    if v_lead.lead_category <> 'AUTOMATIC'
       and coalesce(v_lead.zgoda_auto_przekazania, false) is not true then
        return jsonb_build_object('wynik', 'zwrocony');
    end if;

    if v_lead.selected_criteria is null or cardinality(v_lead.selected_criteria) = 0 then
        return jsonb_build_object('wynik', 'brak_kolejnej_agencji');
    end if;

    select nullif(trim(v.input_snapshot ->> 'voivodeship'), '')
    into v_wojewodztwo
    from public.lead_valuations v
    where v.lead_id = p_lead_id
    order by v.linked_at desc nulls last
    limit 1;

    -- Kolejna agencja z rankingu, bez tych, które już zwróciły ten lead.
    select r.agency_id, r.match_score
    into v_nastepna, v_wynik
    from public.ranking_agencji_match(
        v_lead.miejscowosc, v_lead.selected_criteria, v_wojewodztwo
    ) r
    left join public.portfele_leadcoin pl on pl.id_agencji = r.agency_id
    where r.agency_id <> v_agencja
      and not exists (
          select 1 from public.dopasowania_leadow d
          where d.id_leada = p_lead_id
            and d.id_agencji = r.agency_id
            and d.status = 'returned'
      )
    order by (coalesce(pl.saldo, 0) > 0) desc, r.pozycja
    limit 1;

    if v_nastepna is null then
        return jsonb_build_object('wynik', 'brak_kolejnej_agencji');
    end if;

    update public.leady
    set agency_id = v_nastepna,
        lead_category = 'AUTOMATIC',
        match_score = v_wynik,
        sla_deadline = now() + interval '2 hours',
        assigned_at = now()
    where id = p_lead_id;

    v_liczba := greatest(cardinality(v_lead.selected_criteria), 1);

    insert into public.dopasowania_leadow (
        id_leada, id_agencji, liczba_dopasowanych_uslug,
        wynik_match, liczba_kryteriow_match, status
    )
    values (
        p_lead_id, v_nastepna, v_liczba, coalesce(v_wynik, 0), v_liczba, 'new'
    )
    on conflict (id_leada, id_agencji) do update
    set wynik_match = excluded.wynik_match,
        liczba_kryteriow_match = excluded.liczba_kryteriow_match,
        status = 'new',
        dopasowano = now();

    return jsonb_build_object('wynik', 'przekazany');
end;
$function$;

revoke all on function public.odrzuc_lead(uuid) from public, anon;
grant execute on function public.odrzuc_lead(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Odczyt w panelu
-- ---------------------------------------------------------------------------

drop function if exists public.pobierz_leady_agencji();

create function public.pobierz_leady_agencji()
returns table(
    id_dopasowania uuid,
    id_leada uuid,
    data_dopasowania timestamptz,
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
    wazny_do timestamptz,
    zrodlo_przydzialu text,
    lead_category text,
    match_score integer,
    sla_deadline timestamptz,
    assignment_status text
)
language sql
security definer
set search_path to ''
as $function$
    select
        d.id,
        d.id_leada,
        d.dopasowano,
        l.miejscowosc,
        l.typ_nieruchomosci,
        l.metraz_m2,
        l.liczba_pokoi,
        d.liczba_dopasowanych_uslug,
        coalesce((
            select array_agg(u.nazwa order by u.nazwa)
            from public.potrzeby_leadow pl
            join public.uslugi_agencji ua on ua.id_agencji = a.id and ua.id_uslugi = pl.id_uslugi
            join public.uslugi u on u.id = ua.id_uslugi
            where pl.id_leada = l.id
        ), array[]::text[]),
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
        d.wazny_do,
        d.zrodlo_przydzialu,
        l.lead_category,
        l.match_score,
        case when l.agency_id = a.id and d.status = 'new' then l.sla_deadline end,
        case when l.agency_id = a.id then l.assignment_status end
    from public.dopasowania_leadow d
    join public.agencje a on a.id = d.id_agencji
    join public.leady l on l.id = d.id_leada
    where a.id_wlasciciela = auth.uid()
      and (
          coalesce(l.zgoda_partnerzy, false) = true
          or l.zgoda_przekazania_biuru_at is not null
      )
    order by d.dopasowano desc;
$function$;

revoke all on function public.pobierz_leady_agencji() from public, anon;
grant execute on function public.pobierz_leady_agencji() to authenticated;

drop function if exists public.pobierz_ostatnie_dopasowania_pulpitu(integer);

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
    sla_deadline timestamptz
)
language sql
security definer
set search_path to ''
as $function$
    select
        d.id,
        d.id_leada,
        l.miejscowosc,
        l.typ_nieruchomosci,
        l.metraz_m2,
        l.liczba_pokoi,
        d.liczba_dopasowanych_uslug,
        d.status,
        d.dopasowano,
        l.lead_category,
        l.match_score,
        case when l.agency_id = a.id and d.status = 'new' then l.sla_deadline end
    from public.dopasowania_leadow d
    join public.agencje a on a.id = d.id_agencji
    join public.leady l on l.id = d.id_leada
    where a.id_wlasciciela = auth.uid()
    order by d.dopasowano desc
    limit least(greatest(coalesce(p_limit, 5), 1), 10);
$function$;

revoke all on function public.pobierz_ostatnie_dopasowania_pulpitu(integer) from public, anon;
grant execute on function public.pobierz_ostatnie_dopasowania_pulpitu(integer) to authenticated;

create or replace function public.pobierz_kontakt_leada(p_id_leada uuid)
returns table(imie_nazwisko text, email_klienta text, telefon_klienta text)
language sql
security definer
set search_path to ''
as $function$
    select l.imie_nazwisko, l.email_klienta, l.telefon_klienta
    from public.leady l
    join public.odblokowane_leady o on o.id_leada = l.id
    join public.agencje a on a.id = o.id_agencji
    where l.id = p_id_leada
      and a.id_wlasciciela = auth.uid()
      and (
          coalesce(l.zgoda_partnerzy, false) = true
          or l.zgoda_przekazania_biuru_at is not null
      )
    limit 1;
$function$;
