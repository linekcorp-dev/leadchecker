-- LC-16: Estymator cen nieruchomości
-- Tabele stawek rynkowych, logów odświeżania i historii wycen + funkcje RPC.
-- Logika wyceny odpowiada js/wycena-silnik.js (zgodność: scripts/sprawdz-zgodnosc-wyceny.js).

-- 1. Zagregowane stawki (źródło dla estymatora) ---------------------------------

create table if not exists public.market_price_benchmarks (
    id uuid primary key default gen_random_uuid(),
    voivodeship text not null,             -- 'opolskie' albo 'polska' dla średniej krajowej
    city text,                             -- NULL = poziom województwa / kraju
    district text,                         -- NULL = poziom miasta
    property_type varchar(30) not null
        check (property_type in ('mieszkanie', 'dom', 'dzialka', 'lokal')),
    market_type varchar(20) not null
        check (market_type in ('pierwotny', 'wtorny')),
    median_price_per_m2 numeric(10, 2) not null check (median_price_per_m2 > 0),
    p25_price_per_m2 numeric(10, 2),
    p75_price_per_m2 numeric(10, 2),
    -- liczba ogłoszeń w próbce; NULL = stawka z raportu publicznego,
    -- dla którego liczebność próby nie jest znana (traktowana jako wystarczająca)
    sample_size int check (sample_size is null or sample_size >= 0),
    source_name text not null,             -- np. 'seed_domiporta_2026_12', 'csv_import', 'apify_otodom'
    source_url text,
    source_date date,                      -- data, której dotyczą dane źródłowe
    updated_at timestamptz not null default now(),
    check (district is null or city is not null),
    constraint market_price_benchmarks_klucz
        unique nulls not distinct (voivodeship, city, district, property_type, market_type)
);

comment on table public.market_price_benchmarks is
    'LC-16: orientacyjne stawki zł/m² do estymatora. Nie są operatem szacunkowym.';

create index if not exists market_price_benchmarks_lookup
    on public.market_price_benchmarks (property_type, market_type, voivodeship, city, district);

-- 2. Logi cyklicznych aktualizacji ------------------------------------------------

create table if not exists public.price_refresh_runs (
    id uuid primary key default gen_random_uuid(),
    source_name text not null,
    status varchar(20) not null check (status in ('RUNNING', 'SUCCESS', 'FAILED')),
    records_updated int default 0,
    error_message text,
    started_at timestamptz not null default now(),
    finished_at timestamptz
);

-- 3. Historia wycen ----------------------------------------------------------------

create table if not exists public.lead_valuations (
    id uuid primary key default gen_random_uuid(),
    lead_id uuid references public.leady(id) on delete cascade,
    price_min int not null,
    price_max int not null,
    price_per_m2 int not null,
    match_level varchar(20) not null
        check (match_level in ('district', 'city', 'voivodeship', 'country')),
    confidence varchar(15) not null check (confidence in ('high', 'medium', 'low')),
    benchmark_id uuid references public.market_price_benchmarks(id) on delete set null,
    input_snapshot jsonb not null,
    created_at timestamptz not null default now(),
    linked_at timestamptz
);

create index if not exists lead_valuations_lead_id on public.lead_valuations (lead_id);

-- 4. RLS: brak polityk = brak bezpośredniego dostępu dla anon/authenticated.
--    Dostęp tylko przez funkcje SECURITY DEFINER poniżej.

alter table public.market_price_benchmarks enable row level security;
alter table public.price_refresh_runs enable row level security;
alter table public.lead_valuations enable row level security;

revoke all on public.market_price_benchmarks from anon, authenticated;
revoke all on public.price_refresh_runs from anon, authenticated;
revoke all on public.lead_valuations from anon, authenticated;

-- 5. Funkcje pomocnicze -----------------------------------------------------------

create or replace function public.wycena_normalizuj_woj(t text)
returns text
language sql
immutable
parallel safe
set search_path to ''
as $$
    select regexp_replace(coalesce(public.katalog_normalizuj(t), ''), '^wojewodztwo ', '')
$$;

create or replace function public.wycena_mnoznik_stanu(p_stan text, p_rynek text)
returns numeric
language sql
immutable
set search_path to ''
as $$
    select case p_stan
        when 'do_remontu' then 0.82
        when 'do_odswiezenia' then 0.94
        when 'dobry' then 1.00
        when 'wysoki_standard' then 1.12
        when 'deweloperski' then case when p_rynek = 'pierwotny' then 1.00 else 0.96 end
        else 1.00
    end
$$;

create or replace function public.wycena_mnoznik_metrazu(p_typ text, p_metraz numeric)
returns numeric
language sql
immutable
set search_path to ''
as $$
    select case
        when p_typ <> 'mieszkanie' then 1.00
        when p_metraz < 35 then 1.07
        when p_metraz <= 65 then 1.00
        when p_metraz <= 85 then 0.96
        else 0.92
    end
$$;

-- 6. RPC: oblicz_wycene (anon) ------------------------------------------------------
-- p_dane: { voivodeship, city, district, propertyType, marketType, areaM2, rooms,
--           condition, extras: [] , zrodlo? }
-- Zwraca wynik wyceny i id zapisu w lead_valuations (lead_id uzupełnia się później).

create or replace function public.oblicz_wycene(p_dane jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
    v_typ text := p_dane ->> 'propertyType';
    v_rynek text := p_dane ->> 'marketType';
    v_inny_rynek text;
    v_stan text := coalesce(p_dane ->> 'condition', 'dobry');
    v_woj text := public.wycena_normalizuj_woj(p_dane ->> 'voivodeship');
    v_miasto text := public.katalog_normalizuj(p_dane ->> 'city');
    v_dzielnica text := public.katalog_normalizuj(p_dane ->> 'district');
    v_metraz numeric;
    v_pokoje int;
    v_dodatki text[];
    v_wiersz public.market_price_benchmarks;
    v_poziom text;
    v_zmiana_rynku boolean := false;
    v_rynki text[];
    v_poziomy text[] := array['district', 'city', 'voivodeship', 'country'];
    v_r text;
    v_p text;
    v_m_stan numeric;
    v_m_metraz numeric;
    v_m_dodatki numeric := 1.00;
    v_srodek numeric;
    v_rozrzut numeric;
    v_min int;
    v_max int;
    v_pewnosc text;
    v_id uuid;
begin
    if v_typ is null or v_typ not in ('mieszkanie', 'dom', 'dzialka', 'lokal') then
        raise exception 'Nieznany rodzaj nieruchomości.';
    end if;

    if v_rynek is null or v_rynek not in ('pierwotny', 'wtorny') then
        raise exception 'Nieznany rodzaj rynku.';
    end if;

    begin
        v_metraz := (p_dane ->> 'areaM2')::numeric;
        v_pokoje := nullif(p_dane ->> 'rooms', '')::int;
    exception when others then
        raise exception 'Nieprawidłowa powierzchnia lub liczba pokoi.';
    end;

    if v_metraz is null or v_metraz <= 0 or v_metraz > 10000000 then
        raise exception 'Nieprawidłowa powierzchnia.';
    end if;

    if v_pokoje is not null and (v_pokoje < 0 or v_pokoje > 100) then
        raise exception 'Nieprawidłowa liczba pokoi.';
    end if;

    if length(coalesce(p_dane ->> 'city', '')) > 120
       or length(coalesce(p_dane ->> 'district', '')) > 120
       or length(coalesce(p_dane ->> 'voivodeship', '')) > 60 then
        raise exception 'Zbyt długa nazwa lokalizacji.';
    end if;

    v_inny_rynek := case when v_rynek = 'pierwotny' then 'wtorny' else 'pierwotny' end;
    v_rynki := array[v_rynek, v_inny_rynek];

    -- Kaskada: dzielnica → miasto → województwo → kraj; najpierw wskazany rynek.
    <<szukaj>>
    foreach v_r in array v_rynki loop
        foreach v_p in array v_poziomy loop
            -- Gdy województwo jest nieznane, miasto dopasowujemy po samej nazwie.
            continue when v_p = 'district' and (v_miasto is null or v_dzielnica is null);
            continue when v_p = 'city' and v_miasto is null;
            continue when v_p = 'voivodeship' and v_woj = '';

            select b.*
            into v_wiersz
            from public.market_price_benchmarks b
            where b.property_type = v_typ
              and b.market_type = v_r
              and b.median_price_per_m2 > 0
              and (b.sample_size is null or b.sample_size >= 5)
              and case v_p
                    when 'country' then public.wycena_normalizuj_woj(b.voivodeship) = 'polska'
                    when 'voivodeship' then public.wycena_normalizuj_woj(b.voivodeship) = v_woj
                         and b.city is null
                    when 'city' then (v_woj = '' or public.wycena_normalizuj_woj(b.voivodeship) = v_woj)
                         and public.katalog_normalizuj(b.city) = v_miasto
                         and b.district is null
                    else (v_woj = '' or public.wycena_normalizuj_woj(b.voivodeship) = v_woj)
                         and public.katalog_normalizuj(b.city) = v_miasto
                         and public.katalog_normalizuj(b.district) = v_dzielnica
                  end
            order by b.updated_at desc
            limit 1;

            if found then
                v_poziom := v_p;
                v_zmiana_rynku := v_r <> v_rynek;
                exit szukaj;
            end if;
        end loop;
    end loop;

    if v_poziom is null then
        return jsonb_build_object('found', false);
    end if;

    if v_typ = 'dzialka' then
        v_m_stan := 1.00;
    else
        v_m_stan := public.wycena_mnoznik_stanu(v_stan, v_rynek);

        select coalesce(array_agg(distinct e), '{}')
        into v_dodatki
        from jsonb_array_elements_text(
            case when jsonb_typeof(p_dane -> 'extras') = 'array' then p_dane -> 'extras' else '[]'::jsonb end
        ) as e;

        v_m_dodatki := 1.00
            + case when 'balkon' = any(v_dodatki) then 0.02 else 0 end
            + case when 'parking' = any(v_dodatki) then 0.02 else 0 end
            + case when 'winda' = any(v_dodatki) then 0.02 else 0 end
            + case when 'piwnica' = any(v_dodatki) then 0.01 else 0 end
            + case when 'ogrod' = any(v_dodatki) then 0.02 else 0 end;
    end if;

    v_m_metraz := public.wycena_mnoznik_metrazu(v_typ, v_metraz);

    v_srodek := v_wiersz.median_price_per_m2 * v_metraz * v_m_stan * v_m_metraz * v_m_dodatki;

    v_rozrzut := case v_poziom
            when 'district' then 0.06
            when 'city' then 0.09
            when 'voivodeship' then 0.13
            else 0.18
        end
        + case v_typ when 'dom' then 0.04 when 'dzialka' then 0.06 when 'lokal' then 0.06 else 0 end;

    v_min := greatest(5000, (round(v_srodek * (1 - v_rozrzut) / 5000) * 5000)::int);
    v_max := greatest(v_min, (round(v_srodek * (1 + v_rozrzut) / 5000) * 5000)::int);

    v_pewnosc := case v_poziom when 'district' then 'high' when 'city' then 'medium' else 'low' end;

    if v_zmiana_rynku then
        v_pewnosc := case when v_pewnosc = 'high' then 'medium' else 'low' end;
    end if;

    if v_typ <> 'mieszkanie' and v_pewnosc = 'high' then
        v_pewnosc := 'medium';
    end if;

    insert into public.lead_valuations (
        price_min, price_max, price_per_m2, match_level, confidence, benchmark_id, input_snapshot
    )
    values (
        v_min,
        v_max,
        round(v_srodek / v_metraz)::int,
        v_poziom,
        v_pewnosc,
        v_wiersz.id,
        jsonb_build_object(
            'voivodeship', p_dane ->> 'voivodeship',
            'city', p_dane ->> 'city',
            'district', p_dane ->> 'district',
            'propertyType', v_typ,
            'marketType', v_rynek,
            'areaM2', v_metraz,
            'rooms', v_pokoje,
            'condition', v_stan,
            'extras', to_jsonb(coalesce(v_dodatki, '{}')),
            'basePricePerM2', v_wiersz.median_price_per_m2,
            'priceMid', round(v_srodek),
            'source', v_wiersz.source_name
        )
    )
    returning id into v_id;

    return jsonb_build_object(
        'found', true,
        'valuationId', v_id,
        'priceMin', v_min,
        'priceMax', v_max,
        'priceMid', round(v_srodek)::int,
        'pricePerM2', round(v_srodek / v_metraz)::int,
        'basePricePerM2', round(v_wiersz.median_price_per_m2)::int,
        'matchLevel', v_poziom,
        'marketFallback', v_zmiana_rynku,
        'confidence', v_pewnosc,
        'spread', v_rozrzut,
        'benchmark', jsonb_build_object(
            'voivodeship', v_wiersz.voivodeship,
            'city', v_wiersz.city,
            'district', v_wiersz.district,
            'marketType', v_wiersz.market_type,
            'sampleSize', v_wiersz.sample_size,
            'sourceName', v_wiersz.source_name,
            'sourceDate', v_wiersz.source_date,
            'updatedAt', v_wiersz.updated_at
        )
    );
end;
$$;

-- 7. RPC: lista dzielnic z danymi dla miasta (anon) -------------------------------

create or replace function public.pobierz_dzielnice_wyceny(p_miasto text)
returns table (district text)
language sql
stable
security definer
set search_path to ''
as $$
    select distinct b.district
    from public.market_price_benchmarks b
    where b.district is not null
      and public.katalog_normalizuj(b.city) = public.katalog_normalizuj(p_miasto)
    order by 1
$$;

-- 8. RPC: powiązanie wyceny z leadem po weryfikacji (anon) -----------------------
-- Lead zapisuje Apps Script (zapisz_zweryfikowany_lead), który nie zna id wyceny.
-- Wiążemy tylko świeżą, niepowiązaną wycenę ze świeżym leadem o tym samym emailu,
-- który jeszcze nie ma wyceny. Aktualizuje też wartości w leady.

create or replace function public.powiaz_wycene_z_leadem(p_id_wyceny uuid, p_email text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
declare
    v_lead uuid;
    v_wycena public.lead_valuations;
begin
    if p_id_wyceny is null or coalesce(trim(p_email), '') = '' then
        return false;
    end if;

    select *
    into v_wycena
    from public.lead_valuations
    where id = p_id_wyceny
      and lead_id is null
      and created_at > now() - interval '2 hours'
    for update;

    if not found then
        return false;
    end if;

    select l.id
    into v_lead
    from public.leady l
    where l.email_klienta = lower(trim(p_email))
      and l.utworzono > now() - interval '30 minutes'
      and not exists (select 1 from public.lead_valuations v where v.lead_id = l.id)
    order by l.utworzono desc
    limit 1;

    if v_lead is null then
        return false;
    end if;

    update public.lead_valuations
    set lead_id = v_lead,
        linked_at = now()
    where id = p_id_wyceny;

    update public.leady
    set wartosc_min = coalesce(wartosc_min, v_wycena.price_min),
        wartosc_max = coalesce(wartosc_max, v_wycena.price_max),
        wartosc_szacowana = coalesce(
            wartosc_szacowana,
            nullif(v_wycena.input_snapshot ->> 'priceMid', '')::numeric
        )
    where id = v_lead;

    return true;
end;
$$;

-- 9. RPC: upsert stawek przez skrypt odświeżający (tylko service_role) -----------

create or replace function public.zapisz_stawki_rynkowe(p_rekordy jsonb)
returns int
language plpgsql
security definer
set search_path to ''
as $$
declare
    v_liczba int;
begin
    insert into public.market_price_benchmarks as b (
        voivodeship, city, district, property_type, market_type,
        median_price_per_m2, p25_price_per_m2, p75_price_per_m2,
        sample_size, source_name, source_url, source_date, updated_at
    )
    select
        lower(trim(r ->> 'voivodeship')),
        nullif(trim(r ->> 'city'), ''),
        nullif(trim(r ->> 'district'), ''),
        r ->> 'property_type',
        r ->> 'market_type',
        (r ->> 'median_price_per_m2')::numeric,
        nullif(r ->> 'p25_price_per_m2', '')::numeric,
        nullif(r ->> 'p75_price_per_m2', '')::numeric,
        nullif(r ->> 'sample_size', '')::int,
        r ->> 'source_name',
        nullif(r ->> 'source_url', ''),
        nullif(r ->> 'source_date', '')::date,
        now()
    from jsonb_array_elements(p_rekordy) as r
    on conflict on constraint market_price_benchmarks_klucz do update
    set median_price_per_m2 = excluded.median_price_per_m2,
        p25_price_per_m2 = excluded.p25_price_per_m2,
        p75_price_per_m2 = excluded.p75_price_per_m2,
        sample_size = excluded.sample_size,
        source_name = excluded.source_name,
        source_url = excluded.source_url,
        source_date = excluded.source_date,
        updated_at = now();

    get diagnostics v_liczba = row_count;
    return v_liczba;
end;
$$;

-- 10. Uprawnienia funkcji ---------------------------------------------------------

revoke all on function public.oblicz_wycene(jsonb) from public, anon, authenticated;
revoke all on function public.pobierz_dzielnice_wyceny(text) from public, anon, authenticated;
revoke all on function public.powiaz_wycene_z_leadem(uuid, text) from public, anon, authenticated;
revoke all on function public.zapisz_stawki_rynkowe(jsonb) from public, anon, authenticated;
revoke all on function public.wycena_normalizuj_woj(text) from public, anon, authenticated;
revoke all on function public.wycena_mnoznik_stanu(text, text) from public, anon, authenticated;
revoke all on function public.wycena_mnoznik_metrazu(text, numeric) from public, anon, authenticated;

grant execute on function public.oblicz_wycene(jsonb) to anon, authenticated, service_role;
grant execute on function public.pobierz_dzielnice_wyceny(text) to anon, authenticated, service_role;
grant execute on function public.powiaz_wycene_z_leadem(uuid, text) to anon, authenticated, service_role;
grant execute on function public.zapisz_stawki_rynkowe(jsonb) to service_role;
