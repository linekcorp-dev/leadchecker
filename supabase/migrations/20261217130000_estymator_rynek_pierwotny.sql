-- LC-16: pełna obsługa rynku pierwotnego w estymatorze.
-- Logika odpowiada js/wycena-silnik.js (zgodność: scripts/sprawdz-zgodnosc-wyceny.js).
--  * mnożniki stanu zależne od rynku (pierwotny: deweloperski 1,00, dobry 1,10, wysoki 1,16),
--  * rynek pierwotny bez stawki dzielnicowej: miasto_pierwotny × (dzielnica_wtórny / miasto_wtórny),
--  * brak stawek dla rynku: stawka drugiego rynku ×1,10 (lub ÷1,10) i przedział szerszy o 3 pp,
--  * działki bez podziału na rynek.
-- Stawki: 20261217130100_estymator_stawki_pierwotny_wroclaw.sql.

-- 1. Mnożnik stanu zależny od rynku ------------------------------------------------

create or replace function public.wycena_mnoznik_stanu(p_stan text, p_rynek text)
returns numeric
language sql
immutable
set search_path to ''
as $$
    select case
        when p_rynek = 'pierwotny' then case p_stan
            when 'do_remontu' then 0.82
            when 'do_odswiezenia' then 0.94
            when 'dobry' then 1.10
            when 'wysoki_standard' then 1.16
            when 'deweloperski' then 1.00
            else 1.00
        end
        else case p_stan
            when 'do_remontu' then 0.82
            when 'do_odswiezenia' then 0.94
            when 'dobry' then 1.00
            when 'wysoki_standard' then 1.12
            when 'deweloperski' then 0.96
            else 1.00
        end
    end
$$;

-- 2. Wyszukanie stawki dla jednego poziomu i rynku ---------------------------------

create or replace function public.wycena_znajdz_stawke(
    p_typ text, p_rynek text, p_poziom text, p_woj text, p_miasto text, p_dzielnica text
)
returns public.market_price_benchmarks
language sql
stable
set search_path to ''
as $$
    select b.*
    from public.market_price_benchmarks b
    where b.property_type = p_typ
      and b.market_type = p_rynek
      and b.median_price_per_m2 > 0
      and (b.sample_size is null or b.sample_size >= 5)
      and case p_poziom
            when 'country' then public.wycena_normalizuj_woj(b.voivodeship) = 'polska'
            when 'voivodeship' then public.wycena_normalizuj_woj(b.voivodeship) = p_woj
                 and b.city is null
            when 'city' then (p_woj = '' or public.wycena_normalizuj_woj(b.voivodeship) = p_woj)
                 and public.wycena_normalizuj_woj(b.voivodeship) <> 'polska'
                 and public.katalog_normalizuj(b.city) = p_miasto
                 and b.district is null
            else (p_woj = '' or public.wycena_normalizuj_woj(b.voivodeship) = p_woj)
                 and public.wycena_normalizuj_woj(b.voivodeship) <> 'polska'
                 and public.katalog_normalizuj(b.city) = p_miasto
                 and public.katalog_normalizuj(b.district) = p_dzielnica
          end
    order by b.updated_at desc
    limit 1
$$;

-- 3. Kaskada dla jednego rynku (z wyliczaniem dzielnicy na rynku pierwotnym) -------

create or replace function public.wycena_kaskada(
    p_typ text, p_rynek text, p_woj text, p_miasto text, p_dzielnica text,
    out o_wiersz public.market_price_benchmarks,
    out o_poziom text,
    out o_baza numeric,
    out o_wyliczona boolean
)
language plpgsql
stable
set search_path to ''
as $$
declare
    v_p text;
    v_miasto_p public.market_price_benchmarks;
    v_dzielnica_w public.market_price_benchmarks;
    v_miasto_w public.market_price_benchmarks;
begin
    o_wyliczona := false;

    foreach v_p in array array['district', 'city', 'voivodeship', 'country'] loop
        continue when v_p = 'district' and (p_miasto is null or p_dzielnica is null);
        continue when v_p = 'city' and p_miasto is null;
        continue when v_p = 'voivodeship' and p_woj = '';

        o_wiersz := public.wycena_znajdz_stawke(p_typ, p_rynek, v_p, p_woj, p_miasto, p_dzielnica);

        if o_wiersz.id is not null then
            o_poziom := v_p;
            o_baza := o_wiersz.median_price_per_m2;
            return;
        end if;

        if v_p = 'district' and p_rynek = 'pierwotny' then
            v_miasto_p := public.wycena_znajdz_stawke(p_typ, 'pierwotny', 'city', p_woj, p_miasto, p_dzielnica);
            v_dzielnica_w := public.wycena_znajdz_stawke(p_typ, 'wtorny', 'district', p_woj, p_miasto, p_dzielnica);
            v_miasto_w := public.wycena_znajdz_stawke(p_typ, 'wtorny', 'city', p_woj, p_miasto, p_dzielnica);

            if v_miasto_p.id is not null and v_dzielnica_w.id is not null and v_miasto_w.id is not null then
                o_wiersz := v_miasto_p;
                o_poziom := 'district';
                o_baza := v_miasto_p.median_price_per_m2
                    * v_dzielnica_w.median_price_per_m2
                    / v_miasto_w.median_price_per_m2;
                o_wyliczona := true;
                return;
            end if;
        end if;
    end loop;

    o_wiersz := null;
    o_poziom := null;
    o_baza := null;
end;
$$;

-- 4. RPC: oblicz_wycene (anon) – nowa wersja --------------------------------------

create or replace function public.oblicz_wycene(p_dane jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
    v_typ text := p_dane ->> 'propertyType';
    v_rynek text := p_dane ->> 'marketType';
    v_stan text := coalesce(p_dane ->> 'condition', 'dobry');
    v_woj text := public.wycena_normalizuj_woj(p_dane ->> 'voivodeship');
    v_miasto text := public.katalog_normalizuj(p_dane ->> 'city');
    v_dzielnica text := public.katalog_normalizuj(p_dane ->> 'district');
    v_metraz numeric;
    v_pokoje int;
    v_dodatki text[];
    v_k record;
    v_zmiana_rynku boolean := false;
    v_czynnik_rynku numeric := 1.00;
    v_baza numeric;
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

    if v_typ = 'dzialka' then
        -- Działki: bez podziału na rynek.
        select * into v_k from public.wycena_kaskada('dzialka', 'wtorny', v_woj, v_miasto, v_dzielnica);
        if v_k.o_poziom is null then
            select * into v_k from public.wycena_kaskada('dzialka', 'pierwotny', v_woj, v_miasto, v_dzielnica);
        end if;
    else
        select * into v_k from public.wycena_kaskada(v_typ, v_rynek, v_woj, v_miasto, v_dzielnica);

        if v_k.o_poziom is null then
            select * into v_k from public.wycena_kaskada(
                v_typ,
                case when v_rynek = 'pierwotny' then 'wtorny' else 'pierwotny' end,
                v_woj, v_miasto, v_dzielnica
            );

            if v_k.o_poziom is not null then
                v_zmiana_rynku := true;
                v_czynnik_rynku := case when v_rynek = 'pierwotny' then 1.10 else 1 / 1.10 end;
            end if;
        end if;
    end if;

    if v_k.o_poziom is null then
        return jsonb_build_object('found', false);
    end if;

    v_baza := v_k.o_baza * v_czynnik_rynku;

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

    v_srodek := v_baza * v_metraz * v_m_stan * v_m_metraz * v_m_dodatki;

    v_rozrzut := case v_k.o_poziom
            when 'district' then 0.06
            when 'city' then 0.09
            when 'voivodeship' then 0.13
            else 0.18
        end
        + case v_typ when 'dom' then 0.04 when 'dzialka' then 0.06 when 'lokal' then 0.06 else 0 end
        + case when v_zmiana_rynku then 0.03 else 0 end;

    v_min := greatest(5000, (round(v_srodek * (1 - v_rozrzut) / 5000) * 5000)::int);
    v_max := greatest(v_min, (round(v_srodek * (1 + v_rozrzut) / 5000) * 5000)::int);

    v_pewnosc := case v_k.o_poziom when 'district' then 'high' when 'city' then 'medium' else 'low' end;

    if v_zmiana_rynku or v_k.o_wyliczona then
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
        v_k.o_poziom,
        v_pewnosc,
        (v_k.o_wiersz).id,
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
            'basePricePerM2', round(v_baza, 2),
            'baseDerived', v_k.o_wyliczona,
            'marketFallback', v_zmiana_rynku,
            'priceMid', round(v_srodek),
            'source', (v_k.o_wiersz).source_name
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
        'basePricePerM2', round(v_baza)::int,
        'matchLevel', v_k.o_poziom,
        'marketFallback', v_zmiana_rynku,
        'baseDerived', v_k.o_wyliczona,
        'confidence', v_pewnosc,
        'spread', v_rozrzut,
        'benchmark', jsonb_build_object(
            'voivodeship', (v_k.o_wiersz).voivodeship,
            'city', (v_k.o_wiersz).city,
            'district', (v_k.o_wiersz).district,
            'marketType', (v_k.o_wiersz).market_type,
            'sampleSize', (v_k.o_wiersz).sample_size,
            'sourceName', (v_k.o_wiersz).source_name,
            'sourceDate', (v_k.o_wiersz).source_date,
            'updatedAt', (v_k.o_wiersz).updated_at
        )
    );
end;
$$;

-- 5. Uprawnienia ---------------------------------------------------------------------

revoke all on function public.wycena_mnoznik_stanu(text, text) from public, anon, authenticated;
revoke all on function public.wycena_znajdz_stawke(text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.wycena_kaskada(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.oblicz_wycene(jsonb) from public, anon, authenticated;
grant execute on function public.oblicz_wycene(jsonb) to anon, authenticated, service_role;
