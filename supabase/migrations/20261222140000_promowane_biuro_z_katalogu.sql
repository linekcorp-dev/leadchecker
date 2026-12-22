-- Wyróżnione biuro z katalogu na liście wyników /wycena.
-- DO URUCHOMIENIA W SUPABASE (SQL Editor) po migracji 20261222100000.
--
-- Dotąd agencje.promowana_do działało tylko dla kont spoza TOP 3. Teraz działa
-- też dla biura z katalogu (is_claimed = false): pokazuje się zawsze w swoim
-- obszarze działania, jako wyróżniona karta (is_preferred = true), a zwykłych
-- kart jest o jedną mniej (razem nadal 3). Przy 3 kontach w TOP 3 wyróżnione
-- biuro jest czwartą kartą, tak samo jak promowane konto.
--
-- Zmienia tylko funkcję get_matched_agencies (te same parametry i kolumny).
-- Bez aktywnej promocji wynik jest taki sam jak wcześniej.
--
-- Włączenie promocji (osobno, to dane):
--   update public.agencje set promowana_do = '2027-02-01 00:00+01' where nip = '...';
-- Wyłączenie: promowana_do = null.

begin;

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
    katalog as (
        -- Dokładne miasto przed województwem, potem rotacja (najdawniej wybrane).
        select
            a.id,
            coalesce(a.promowana_do > now(), false) as promowana,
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
    promowana as (
        -- Promocja nie zmienia wyniku %: jedna wyróżniona karta. Najpierw konto
        -- spoza TOP 3 (jak dotąd), a gdy go nie ma, promowane biuro z katalogu.
        select p.agency_id, p.match_score, p.matched_criteria,
               true as preferowana, p.pozycja, p.z_katalogu
        from (
            select r.agency_id, r.match_score, r.matched_criteria,
                   r.pozycja, r.ostatni_lead, false as z_katalogu
            from ranking r
            where r.promowana
              and r.pozycja > 3
            union all
            select k.id, null::integer, '[]'::jsonb,
                   k.nr::integer, null::timestamptz, true
            from katalog k
            where k.promowana
        ) p
        order by p.z_katalogu, p.ostatni_lead asc nulls first, p.pozycja
        limit 1
    ),
    dopelnienie as (
        -- Zwykłe karty z katalogu, bez biura pokazanego już jako wyróżnione.
        select k.id, row_number() over (order by k.nr) as nr
        from katalog k
        where not exists (
            select 1 from promowana p where p.agency_id = k.id
        )
    ),
    wybrane as (
        select * from top3
        union all
        select p.agency_id, p.match_score, p.matched_criteria,
               p.preferowana, p.pozycja
        from promowana p
        union all
        -- Razem z wyróżnionym biurem z katalogu nadal najwyżej 3 karty.
        select d.id, null::integer, '[]'::jsonb, false,
               (t.ile + d.nr)::integer
        from dopelnienie d
        cross join (select count(*) as ile from top3) t
        cross join (
            select count(*) as ile from promowana where z_katalogu
        ) p
        where t.ile + p.ile + d.nr <= 3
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
    'Perfect Match: TOP 3 kont w obszarze (wynik %, rotacja) + 1 promowana (konto spoza TOP 3 albo biuro z katalogu z aktywnym promowana_do). Gdy kart jest mniej niż 3, dopełnia do 3 biurami z katalogu (is_claimed = false, match_score = null).';

commit;
