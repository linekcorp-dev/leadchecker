-- Perfect Match, Tura 1: budżet punktów agencji + funkcje dopasowania.
--
-- 1. Budżet profilu (agencje_match_kategorie): suma poziomów <= 28
--    i najwyżej 3 kategorie z poziomem 5. Sprawdzane triggerem przy
--    INSERT/UPDATE (na końcu transakcji), więc stare profile ponad limitem
--    nie są blokowane, dopóki ktoś ich nie edytuje.
-- 2. Nowe kolumny leady: lead_category, match_score, selected_criteria,
--    sla_deadline, agency_id (+ assigned_at do rotacji). Nowa kolumna
--    agencje.promowana_do (agencja promowana w obszarze, do daty).
-- 3. ranking_agencji_match (wewnętrzna), get_matched_agencies (TOP 3 +
--    opcjonalnie 1 promowana), assign_lead (przypisanie leada do 1 agencji).
--
-- Wspólny słownik: match_kategorie / agencje_match_kategorie (bez drugiego).
-- Obszar: miejscowosci_agencji, w tym wpisy "Cała Polska" i "woj. X".
-- Migracja nie usuwa ani nie zmienia istniejących danych.

-- ---------------------------------------------------------------------------
-- 1. Budżet punktów Perfect Match
-- ---------------------------------------------------------------------------

create or replace function public.sprawdz_budzet_match_agencji()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_punkty integer;
    v_piatki integer;
begin
    select
        coalesce(sum(amk.poziom), 0),
        count(*) filter (where amk.poziom = 5)
    into v_punkty, v_piatki
    from public.agencje_match_kategorie amk
    where amk.id_agencji = new.id_agencji;

    if v_punkty > 28 then
        raise exception
            'Przekroczono budżet Perfect Match: % / 28 pkt. Obniż ocenę w innej kategorii.',
            v_punkty
            using errcode = 'check_violation';
    end if;

    if v_piatki > 3 then
        raise exception
            'Maksymalnie 3 główne specjalizacje (ocena 5), wybrano %.',
            v_piatki
            using errcode = 'check_violation';
    end if;

    return null;
end;
$function$;

-- Trigger odroczony: zapis 12 kategorii jedną transakcją (np. przeniesienie
-- "5" z jednej kategorii na drugą) jest sprawdzany dopiero w stanie końcowym.
drop trigger if exists agencje_match_kategorie_budzet
    on public.agencje_match_kategorie;

create constraint trigger agencje_match_kategorie_budzet
    after insert or update
    on public.agencje_match_kategorie
    deferrable initially deferred
    for each row
    execute function public.sprawdz_budzet_match_agencji();

-- ---------------------------------------------------------------------------
-- 2. Kolumny leadów i promocji
-- ---------------------------------------------------------------------------

alter table public.leady add column if not exists lead_category text;
alter table public.leady add column if not exists match_score integer;
alter table public.leady add column if not exists selected_criteria text[];
alter table public.leady add column if not exists sla_deadline timestamptz;
alter table public.leady add column if not exists agency_id uuid
    references public.agencje(id) on delete set null;
alter table public.leady add column if not exists assigned_at timestamptz;

-- Domyślny termin SLA tylko dla nowych wierszy (stare leady zostają z null).
alter table public.leady
    alter column sla_deadline set default (now() + interval '2 hours');

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'leady_lead_category_check'
    ) then
        alter table public.leady
            add constraint leady_lead_category_check
            check (
                lead_category is null
                or lead_category in ('DIRECT', 'PERFECT_MATCH', 'PREFERRED', 'AUTOMATIC')
            );
    end if;

    if not exists (
        select 1 from pg_constraint
        where conname = 'leady_match_score_check'
    ) then
        alter table public.leady
            add constraint leady_match_score_check
            check (match_score is null or match_score between 0 and 100);
    end if;
end;
$$;

create index if not exists leady_agency_id_idx
    on public.leady (agency_id, assigned_at desc);

alter table public.agencje add column if not exists promowana_do timestamptz;

comment on column public.leady.agency_id is
    'Wyłączność: 1 lead = 1 agencja. Ustawia assign_lead.';
comment on column public.agencje.promowana_do is
    'Agencja promowana (karta "Polecane") do tej daty. Nie wpływa na wynik %.';

-- ---------------------------------------------------------------------------
-- 3a. Pełny ranking (wewnętrzny, używany przez obie funkcje niżej)
-- ---------------------------------------------------------------------------

create or replace function public.ranking_agencji_match(
    p_city text,
    p_criteria text[],
    p_wojewodztwo text default null
)
returns table (
    agency_id uuid,
    match_score integer,
    matched_criteria jsonb,
    ostatni_lead timestamptz,
    kompletnosc integer,
    promowana boolean,
    pozycja integer
)
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
    v_liczba integer;
begin
    if p_city is null or trim(p_city) = '' then
        raise exception 'Brak miejscowości';
    end if;

    v_liczba := coalesce(array_length(p_criteria, 1), 0);

    if v_liczba < 1 or v_liczba > 3 then
        raise exception 'Należy wybrać od 1 do 3 kategorii';
    end if;

    if exists (
        select 1
        from unnest(p_criteria) as w(id)
        where not exists (
            select 1
            from public.match_kategorie k
            where k.id = upper(trim(w.id))
              and k.aktywna = true
        )
    ) then
        raise exception 'Wybrano nieprawidłową kategorię';
    end if;

    if (
        select count(distinct upper(trim(id)))
        from unnest(p_criteria) as w(id)
    ) <> v_liczba then
        raise exception 'Kategorie nie mogą się powtarzać';
    end if;

    return query
    with kryteria as (
        select upper(trim(w.id)) as id, w.poz::integer as poz
        from unnest(p_criteria) with ordinality as w(id, poz)
    ),
    kandydaci as (
        select a.id, a.url_logo, a.opis, a.telefon, a.promowana_do
        from public.agencje a
        where a.profil_uzupelniony = true
          and a.profil_publiczny = true
          -- suma punktów Perfect Match > 0
          and exists (
              select 1
              from public.agencje_match_kategorie amk
              where amk.id_agencji = a.id
                and amk.poziom > 0
          )
          -- obszar działania: miasto (bez wielkości liter), województwo, cała Polska
          and exists (
              select 1
              from public.miejscowosci_agencji ma
              where ma.id_agencji = a.id
                and (
                    lower(trim(ma.miejscowosc)) = lower(trim(p_city))
                    or public.obszar_regionalny_obejmuje(
                        ma.miejscowosc, p_city, p_wojewodztwo
                    )
                )
          )
    ),
    wyniki as (
        select
            c.id,
            round(
                coalesce(sum(amk.poziom), 0)::numeric
                / (v_liczba * 5) * 100
            )::integer as wynik,
            coalesce(
                jsonb_agg(
                    jsonb_build_object(
                        'id', k.id,
                        'nazwa', mk.nazwa,
                        'poziom', amk.poziom
                    )
                    order by k.poz
                ) filter (where amk.poziom > 0),
                '[]'::jsonb
            ) as dopasowane
        from kandydaci c
        cross join kryteria k
        left join public.agencje_match_kategorie amk
            on amk.id_agencji = c.id
           and amk.id_kategorii = k.id
        left join public.match_kategorie mk
            on mk.id = k.id
        group by c.id
    ),
    rotacja as (
        select
            c.id,
            greatest(
                (select max(coalesce(l.assigned_at, l.utworzono))
                 from public.leady l
                 where l.agency_id = c.id),
                (select max(d.dopasowano)
                 from public.dopasowania_leadow d
                 where d.id_agencji = c.id)
            ) as ostatni,
            (case when nullif(trim(c.url_logo), '') is not null then 1 else 0 end
             + case when char_length(coalesce(trim(c.opis), '')) >= 20 then 1 else 0 end
             + case when nullif(trim(c.telefon), '') is not null then 1 else 0 end
            ) as kompletnosc,
            coalesce(c.promowana_do > now(), false) as promowana
        from kandydaci c
    )
    select
        w.id,
        w.wynik,
        w.dopasowane,
        r.ostatni,
        r.kompletnosc,
        r.promowana,
        (row_number() over (
            order by
                w.wynik desc,
                r.ostatni asc nulls first,
                r.kompletnosc desc,
                w.id
        ))::integer
    from wyniki w
    join rotacja r on r.id = w.id
    order by 7;
end;
$function$;

revoke all on function public.ranking_agencji_match(text, text[], text)
    from public, anon, authenticated;
grant execute on function public.ranking_agencji_match(text, text[], text)
    to service_role;

-- ---------------------------------------------------------------------------
-- 3b. get_matched_agencies: TOP 3 organiczne + opcjonalnie 1 promowana
-- ---------------------------------------------------------------------------

create or replace function public.get_matched_agencies(
    p_city text,
    p_criteria text[],
    p_wojewodztwo text default null
)
returns table (
    agency_id uuid,
    nazwa text,
    slug text,
    url_logo text,
    opis text,
    match_score integer,
    matched_criteria jsonb,
    is_preferred boolean,
    pozycja integer
)
language sql
stable
security definer
set search_path to ''
as $function$
    with ranking as (
        select *
        from public.ranking_agencji_match(p_city, p_criteria, p_wojewodztwo)
    ),
    top3 as (
        select r.*, false as preferowana
        from ranking r
        where r.pozycja <= 3
    ),
    promowana as (
        -- Promocja nie zmienia wyniku %: tylko dodatkowa karta spoza TOP 3.
        select r.*, true as preferowana
        from ranking r
        where r.promowana
          and r.pozycja > 3
        order by r.ostatni_lead asc nulls first, r.pozycja
        limit 1
    ),
    wybrane as (
        select * from top3
        union all
        select * from promowana
    )
    select
        a.id,
        a.nazwa,
        a.slug,
        a.url_logo,
        left(a.opis, 300),
        w.match_score,
        w.matched_criteria,
        w.preferowana,
        w.pozycja
    from wybrane w
    join public.agencje a on a.id = w.agency_id
    order by w.preferowana, w.pozycja;
$function$;

revoke all on function public.get_matched_agencies(text, text[], text) from public;
grant execute on function public.get_matched_agencies(text, text[], text)
    to anon, authenticated, service_role;

comment on function public.get_matched_agencies(text, text[], text) is
    'Perfect Match: TOP 3 aktywnych agencji w obszarze (wynik %, rotacja, kompletność profilu) + 1 promowana (is_preferred).';

-- ---------------------------------------------------------------------------
-- 3c. assign_lead: przypisanie leada z lejka do jednej agencji
-- ---------------------------------------------------------------------------

create or replace function public.assign_lead(
    p_lead_id uuid,
    p_category text,
    p_agency_id uuid default null,
    p_criteria text[] default null,
    p_match_score integer default null
)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_kategoria text := upper(trim(coalesce(p_category, '')));
    v_miejscowosc text;
    v_przypisana uuid;
    v_wojewodztwo text;
    v_kryteria text[];
    v_agencja uuid;
    v_wynik integer;
begin
    if v_kategoria not in ('DIRECT', 'PERFECT_MATCH', 'PREFERRED', 'AUTOMATIC') then
        raise exception 'Nieprawidłowa kategoria leada: %', p_category;
    end if;

    select l.miejscowosc, l.agency_id, l.selected_criteria
    into v_miejscowosc, v_przypisana, v_kryteria
    from public.leady l
    where l.id = p_lead_id
    for update;

    if not found then
        raise exception 'Nie znaleziono leada';
    end if;

    -- 1 lead = 1 agencja
    if v_przypisana is not null then
        raise exception 'Lead jest już przypisany do agencji';
    end if;

    v_kryteria := coalesce(p_criteria, v_kryteria);

    if v_kryteria is null or cardinality(v_kryteria) = 0 then
        select array_agg(p.id_kategorii order by p.priorytet)
        into v_kryteria
        from public.leady_match_preferencje p
        where p.id_leada = p_lead_id;
    end if;

    select nullif(trim(v.input_snapshot ->> 'voivodeship'), '')
    into v_wojewodztwo
    from public.lead_valuations v
    where v.lead_id = p_lead_id
    order by v.linked_at desc nulls last
    limit 1;

    if v_kategoria = 'AUTOMATIC' then
        if v_kryteria is null or cardinality(v_kryteria) = 0 then
            raise exception 'Brak kryteriów do automatycznego przydziału';
        end if;

        -- Agencja #1 z rankingu, z pierwszeństwem dla dodatniego salda LeadCoin.
        select r.agency_id, r.match_score
        into v_agencja, v_wynik
        from public.ranking_agencji_match(v_miejscowosc, v_kryteria, v_wojewodztwo) r
        left join public.portfele_leadcoin pl on pl.id_agencji = r.agency_id
        order by (coalesce(pl.saldo, 0) > 0) desc, r.pozycja
        limit 1;

        if v_agencja is null then
            raise exception 'Brak pasującej agencji w obszarze leada';
        end if;
    else
        if p_agency_id is null then
            raise exception 'Wskaż agencję dla leada %', v_kategoria;
        end if;

        if not exists (
            select 1 from public.agencje a
            where a.id = p_agency_id
              and a.profil_uzupelniony = true
        ) then
            raise exception 'Nie znaleziono aktywnej agencji';
        end if;

        v_agencja := p_agency_id;
        v_wynik := p_match_score;

        if v_wynik is null
           and v_kryteria is not null
           and cardinality(v_kryteria) between 1 and 3 then
            select round(
                coalesce(sum(amk.poziom), 0)::numeric
                / (cardinality(v_kryteria) * 5) * 100
            )::integer
            into v_wynik
            from unnest(v_kryteria) as k(id)
            left join public.agencje_match_kategorie amk
                on amk.id_agencji = v_agencja
               and amk.id_kategorii = upper(trim(k.id));
        end if;
    end if;

    update public.leady
    set
        agency_id = v_agencja,
        lead_category = v_kategoria,
        match_score = v_wynik,
        selected_criteria = v_kryteria,
        sla_deadline = now() + interval '2 hours',
        assigned_at = now()
    where id = p_lead_id;

    return v_agencja;
end;
$function$;

-- Na razie tylko serwer (Apps Script / edge function). Wywołanie z /wycena
-- dostanie osobną, weryfikowaną funkcję w Turze 2.
revoke all on function public.assign_lead(uuid, text, uuid, text[], integer)
    from public, anon, authenticated;
grant execute on function public.assign_lead(uuid, text, uuid, text[], integer)
    to service_role;
