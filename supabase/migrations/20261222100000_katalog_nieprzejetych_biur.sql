-- Katalog nieprzejętych biur + przejmowanie wizytówki po NIP.
-- DO URUCHOMIENIA W SUPABASE (SQL Editor) po migracji 20261220100000.
--
-- Biuro z katalogu to wiersz w `agencje` z is_claimed = false:
--   - bez właściciela, e-maila i telefonu (id_wlasciciela, email, telefon = null),
--   - z profil_publiczny = false i profil_uzupelniony = false, dzięki czemu
--     wszystkie dotychczasowe funkcje (lista /agencje, automatyczny przydział,
--     prośby o kontakt) pomijają je bez zmian. Pokazują je tylko funkcje niżej:
--     get_matched_agencies i pobierz_publiczny_profil_agencji.
--
-- NIP: kolumna ma już w bazie UNIQUE (agencies_nip_key), NOT NULL oraz CHECK
-- na 10 cyfr i cyfrę kontrolną. To mocniejsze niż częściowy indeks
-- UNIQUE (nip) WHERE nip IS NOT NULL, więc drugi indeks nie jest potrzebny.
--
-- Migracja nie zmienia danych istniejących kont.

begin;

-- ---------------------------------------------------------------------------
-- 1. Kolumna is_claimed
-- ---------------------------------------------------------------------------

alter table public.agencje
    add column if not exists is_claimed boolean not null default true;

alter table public.agencje alter column id_wlasciciela drop not null;
alter table public.agencje alter column email drop not null;
alter table public.agencje alter column telefon drop not null;

-- Konto przejęte ma właściciela i kontakt, wpis katalogowy nie ma właściciela.
-- Blokuje też ręczną zmianę is_claimed przez zalogowaną agencję.
alter table public.agencje drop constraint if exists agencje_is_claimed_check;
alter table public.agencje add constraint agencje_is_claimed_check check (
    case
        when is_claimed then
            id_wlasciciela is not null and email is not null and telefon is not null
        else id_wlasciciela is null
    end
);

create index if not exists agencje_nieprzejete_idx
    on public.agencje (id) where is_claimed = false;

comment on column public.agencje.is_claimed is
    'false = wpis z katalogu biur bez konta (import CSV). true = konto agencji.';

-- ---------------------------------------------------------------------------
-- 2. Dopasowanie: najpierw konta, potem dopełnienie z katalogu do 3 kart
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
        where a.is_claimed = true
          and a.profil_uzupelniony = true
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

-- Nowa kolumna w wyniku wymaga usunięcia starej wersji funkcji.
drop function if exists public.get_matched_agencies(text, text[], text);

create function public.get_matched_agencies(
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
    pozycja integer,
    is_claimed boolean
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
        select r.agency_id, r.match_score, r.matched_criteria,
               false as preferowana, r.pozycja
        from ranking r
        where r.pozycja <= 3
    ),
    promowana as (
        -- Promocja nie zmienia wyniku %: tylko dodatkowa karta spoza TOP 3.
        select r.agency_id, r.match_score, r.matched_criteria,
               true as preferowana, r.pozycja
        from ranking r
        where r.promowana
          and r.pozycja > 3
        order by r.ostatni_lead asc nulls first, r.pozycja
        limit 1
    ),
    katalog as (
        -- Dokładne miasto przed województwem, potem rotacja (najdawniej wybrane).
        select
            a.id,
            row_number() over (
                order by
                    o.dokladne_miasto desc,
                    (select max(l.assigned_at)
                     from public.leady l
                     where l.agency_id = a.id) asc nulls first,
                    a.id
            ) as nr
        from public.agencje a
        cross join lateral (
            select bool_or(
                lower(trim(ma.miejscowosc)) = lower(trim(p_city))
            ) as dokladne_miasto
            from public.miejscowosci_agencji ma
            where ma.id_agencji = a.id
              and (
                  lower(trim(ma.miejscowosc)) = lower(trim(p_city))
                  or public.obszar_regionalny_obejmuje(
                      ma.miejscowosc, p_city, p_wojewodztwo
                  )
              )
        ) o
        where a.is_claimed = false
          and o.dokladne_miasto is not null
    ),
    wybrane as (
        select * from top3
        union all
        select * from promowana
        union all
        select k.id, null::integer, '[]'::jsonb, false,
               (t.ile + k.nr)::integer
        from katalog k
        cross join (select count(*) as ile from top3) t
        where t.ile + k.nr <= 3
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
        w.pozycja,
        a.is_claimed
    from wybrane w
    join public.agencje a on a.id = w.agency_id
    order by w.preferowana, w.pozycja;
$function$;

revoke all on function public.get_matched_agencies(text, text[], text) from public;
grant execute on function public.get_matched_agencies(text, text[], text)
    to anon, authenticated, service_role;

comment on function public.get_matched_agencies(text, text[], text) is
    'Perfect Match: TOP 3 kont w obszarze (wynik %, rotacja) + 1 promowana. Gdy kont jest mniej niż 3, dopełnia do 3 kart biurami z katalogu (is_claimed = false, match_score = null).';

-- ---------------------------------------------------------------------------
-- 3. Wybór biura po wycenie: także karta z katalogu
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
              and (a.profil_uzupelniony = true or a.is_claimed = false)
        ) then
            raise exception 'Nie znaleziono aktywnej agencji';
        end if;

        v_agencja := p_agency_id;
        v_wynik := p_match_score;

        -- Biuro z katalogu nie ma ocen K01–K12: wynik zostaje pusty (null).
        if v_wynik is null
           and exists (
               select 1 from public.agencje a
               where a.id = v_agencja and a.is_claimed = true
           )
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

    if v_kategoria not in ('PERFECT_MATCH', 'PREFERRED', 'AUTOMATIC') then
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
    else
        if exists (
            select 1
            from public.ranking_agencji_match(v_miejscowosc, v_kryteria, v_wojewodztwo)
        ) then
            v_agencja := public.assign_lead(
                v_lead, 'AUTOMATIC', null, v_kryteria, null
            );
        else
            -- Brak biur w obszarze: zostaje w lejku do ręcznego przydziału.
            update public.leady
            set lead_category = 'AUTOMATIC',
                selected_criteria = v_kryteria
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
-- 4. Publiczna wizytówka: także biuro z katalogu (z is_claimed i NIP-em)
-- ---------------------------------------------------------------------------

create or replace function public.pobierz_publiczny_profil_agencji(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
    select jsonb_build_object(
        'id', a.id,
        'slug', a.slug,
        'nazwa', a.nazwa,
        'opis', a.opis,
        'urlLogo', a.url_logo,
        'isClaimed', a.is_claimed,
        -- NIP tylko dla katalogu: potrzebny w linku „Przejmij wizytówkę”.
        'nip', case when a.is_claimed then null else a.nip end,
        'miejscowosci', coalesce(
            (
                select jsonb_agg(ma.miejscowosc order by ma.miejscowosc)
                from public.miejscowosci_agencji ma
                where ma.id_agencji = a.id
            ),
            '[]'::jsonb
        ),
        'uslugi', '[]'::jsonb,
        'ogloszenia', '[]'::jsonb
    )
    from public.agencje a
    where a.slug = trim(lower(p_slug))
      and (
          a.is_claimed = false
          or (a.profil_publiczny = true and a.profil_uzupelniony = true)
      )
    limit 1;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Przejęcie wizytówki po NIP
-- ---------------------------------------------------------------------------

-- Formularz rejestracji: czy ten NIP ma wizytówkę do przejęcia.
create or replace function public.czy_nip_do_przejecia(p_nip text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
    select exists (
        select 1
        from public.agencje a
        where a.nip = regexp_replace(coalesce(p_nip, ''), '[^0-9]', '', 'g')
          and a.is_claimed = false
    );
$function$;

revoke all on function public.czy_nip_do_przejecia(text) from public;
grant execute on function public.czy_nip_do_przejecia(text)
    to anon, authenticated, service_role;

-- Rejestracja: jak dotąd, ale dla NIP-u z katalogu nie tworzy drugiego wiersza
-- (byłby błąd duplikatu). Przepięcie robi przejmij_agencje_po_nip przy pierwszym
-- logowaniu, bo w tym momencie adres e-mail nie jest jeszcze potwierdzony.
create or replace function public.utworz_agencje_po_rejestracji()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
    nowe_id_agencji uuid;
    nazwa_biura text;
    numer_nip text;
    numer_telefonu text;
    glowna_miejscowosc text;
begin
    nazwa_biura := trim(new.raw_user_meta_data ->> 'nazwa_biura');
    numer_nip := regexp_replace(new.raw_user_meta_data ->> 'nip', '[^0-9]', '', 'g');
    numer_telefonu := trim(new.raw_user_meta_data ->> 'telefon');
    glowna_miejscowosc := trim(new.raw_user_meta_data ->> 'miejscowosc');

    if nazwa_biura is null or nazwa_biura = '' then
        raise exception 'Brak nazwy biura';
    end if;

    if numer_nip is null or not public.czy_poprawny_nip(numer_nip) then
        raise exception 'Niepoprawny NIP';
    end if;

    if numer_telefonu is null or numer_telefonu = '' then
        raise exception 'Brak numeru telefonu';
    end if;

    if public.czy_nip_do_przejecia(numer_nip) then
        return new;
    end if;

    insert into public.agencje (id_wlasciciela, nazwa, nip, email, telefon)
    values (new.id, nazwa_biura, numer_nip, new.email, numer_telefonu)
    returning id into nowe_id_agencji;

    if glowna_miejscowosc is not null and glowna_miejscowosc <> '' then
        insert into public.miejscowosci_agencji (id_agencji, miejscowosc)
        values (nowe_id_agencji, glowna_miejscowosc);
    end if;

    return new;
end;
$function$;

-- Wywoływana z panelu, gdy zalogowany użytkownik nie ma jeszcze agencji.
-- NIP, telefon i miejscowość pochodzą z formularza rejestracji (metadane konta).
-- Zwraca id przejętej agencji albo null, gdy nie ma czego przejąć.
create or replace function public.przejmij_agencje_po_nip()
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_uzytkownik uuid := auth.uid();
    v_email text;
    v_nip text;
    v_telefon text;
    v_miejscowosc text;
    v_agencja uuid;
begin
    if v_uzytkownik is null then
        raise exception 'Brak zalogowanego użytkownika';
    end if;

    if exists (
        select 1 from public.agencje a where a.id_wlasciciela = v_uzytkownik
    ) then
        return null;
    end if;

    select
        u.email,
        regexp_replace(u.raw_user_meta_data ->> 'nip', '[^0-9]', '', 'g'),
        nullif(trim(u.raw_user_meta_data ->> 'telefon'), ''),
        nullif(trim(u.raw_user_meta_data ->> 'miejscowosc'), '')
    into v_email, v_nip, v_telefon, v_miejscowosc
    from auth.users u
    where u.id = v_uzytkownik
      and u.email_confirmed_at is not null;

    if v_email is null or v_nip is null or v_telefon is null then
        return null;
    end if;

    -- Warunek is_claimed = false w UPDATE: przy dwóch osobach naraz wygrywa jedna.
    -- Nazwa, opis, logo, obszar i przypisane leady zostają. profil_uzupelniony
    -- = true omija onboarding, a trigger ustawia profil_publiczny = true.
    update public.agencje a
    set id_wlasciciela = v_uzytkownik,
        is_claimed = true,
        email = v_email,
        telefon = v_telefon,
        profil_uzupelniony = true
    where a.nip = v_nip
      and a.is_claimed = false
    returning a.id into v_agencja;

    if v_agencja is null then
        return null;
    end if;

    if v_miejscowosc is not null and not exists (
        select 1
        from public.miejscowosci_agencji ma
        where ma.id_agencji = v_agencja
          and (
              lower(trim(ma.miejscowosc)) = lower(v_miejscowosc)
              or public.obszar_regionalny_obejmuje(ma.miejscowosc, v_miejscowosc)
          )
    ) then
        insert into public.miejscowosci_agencji (id_agencji, miejscowosc)
        values (v_agencja, v_miejscowosc);
    end if;

    return v_agencja;
end;
$function$;

revoke all on function public.przejmij_agencje_po_nip() from public, anon;
grant execute on function public.przejmij_agencje_po_nip() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Import katalogu (scripts/import_katalog_biur.mjs)
-- ---------------------------------------------------------------------------

-- p_biura: [{"nazwa", "nip", "opis", "obszary": ["woj. lubuskie", "Żary"]}]
-- Upsert po NIP. Konta (is_claimed = true) są pomijane, slug przy aktualizacji
-- zostaje bez zmian. Jeden błędny wiersz wycofuje cały import.
create or replace function public.importuj_katalog_biur(p_biura jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_biuro jsonb;
    v_nip text;
    v_nazwa text;
    v_opis text;
    v_baza text;
    v_slug text;
    v_numer integer;
    v_id uuid;
    v_przejete boolean;
    v_dodane integer := 0;
    v_zaktualizowane integer := 0;
    v_pominiete integer := 0;
begin
    -- Jeden import naraz: numeracja slugów bez wyścigu.
    perform pg_advisory_xact_lock(hashtext('importuj_katalog_biur')::bigint);

    for v_biuro in select * from jsonb_array_elements(p_biura)
    loop
        v_nip := regexp_replace(coalesce(v_biuro ->> 'nip', ''), '[^0-9]', '', 'g');
        v_nazwa := trim(coalesce(v_biuro ->> 'nazwa', ''));
        v_opis := nullif(trim(coalesce(v_biuro ->> 'opis', '')), '');

        if v_nazwa = ''
           or not public.czy_poprawny_nip(v_nip)
           or jsonb_array_length(coalesce(v_biuro -> 'obszary', '[]'::jsonb)) = 0 then
            raise exception 'Błędny wiersz katalogu: %', v_biuro;
        end if;

        v_id := null;
        select a.id, a.is_claimed into v_id, v_przejete
        from public.agencje a
        where a.nip = v_nip
        for update;

        if v_id is not null and v_przejete then
            v_pominiete := v_pominiete + 1;
            continue;
        end if;

        if v_id is not null then
            update public.agencje
            set nazwa = v_nazwa, opis = v_opis
            where id = v_id;

            delete from public.miejscowosci_agencji where id_agencji = v_id;
            v_zaktualizowane := v_zaktualizowane + 1;
        else
            v_baza := coalesce(
                nullif(replace(public.normalizuj_tekst_wyszukiwania(v_nazwa), ' ', '-'), ''),
                'agencja'
            );
            v_slug := v_baza;
            v_numer := 1;

            while exists (select 1 from public.agencje a where a.slug = v_slug)
            loop
                v_numer := v_numer + 1;
                v_slug := v_baza || '-' || v_numer;
            end loop;

            insert into public.agencje (nazwa, nip, opis, slug, is_claimed)
            values (v_nazwa, v_nip, v_opis, v_slug, false)
            returning id into v_id;

            v_dodane := v_dodane + 1;
        end if;

        insert into public.miejscowosci_agencji (id_agencji, miejscowosc)
        select distinct on (lower(trim(o.nazwa))) v_id, trim(o.nazwa)
        from jsonb_array_elements_text(v_biuro -> 'obszary') as o(nazwa)
        where trim(o.nazwa) <> '';
    end loop;

    return jsonb_build_object(
        'dodane', v_dodane,
        'zaktualizowane', v_zaktualizowane,
        'pominiete_przejete', v_pominiete
    );
end;
$function$;

revoke all on function public.importuj_katalog_biur(jsonb) from public, anon, authenticated;
grant execute on function public.importuj_katalog_biur(jsonb) to service_role;

commit;
