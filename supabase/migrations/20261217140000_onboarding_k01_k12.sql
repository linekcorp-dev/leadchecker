-- Onboarding biura zapisuje specjalizacje K01–K12 (wspólne tabele
-- match_kategorie / agencje_match_kategorie), bez drugiego słownika.
-- ★ Główne = poziom 5, + Dodatkowe = poziom 3, pozostałe = 0.
--
-- 1. Nowa wersja zapisz_onboarding_agencji(..., p_kategorie jsonb).
--    Stara wersja z p_id_uslug zostaje, żeby obecna strona działała do wdrożenia.
-- 2. zapisz_profil_agencji: dawne 5 usług jest opcjonalne (null/pusta tablica
--    = nie ruszamy uslugi_agencji), bo nowe biura ich nie mają.
-- 3. pobierz_publiczne_agencje: tagi usług z K01–K12 (poziom >= 3),
--    a dla starszych profili dawna lista usług.

create or replace function public.zapisz_onboarding_agencji(
    p_telefon text,
    p_opis text,
    p_url_logo text,
    p_kategorie jsonb
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_id_agencji uuid;
    v_liczba_glownych integer;
begin
    if auth.uid() is null then
        raise exception 'Brak zalogowanego użytkownika';
    end if;

    select id
    into v_id_agencji
    from public.agencje
    where id_wlasciciela = auth.uid();

    if v_id_agencji is null then
        raise exception 'Nie znaleziono agencji';
    end if;

    if p_telefon is null or trim(p_telefon) = '' then
        raise exception 'Numer telefonu jest wymagany';
    end if;

    if p_opis is null or char_length(trim(p_opis)) < 20 then
        raise exception 'Opis musi mieć minimum 20 znaków';
    end if;

    if p_kategorie is null
       or jsonb_typeof(p_kategorie) <> 'array' then
        raise exception 'Nieprawidłowy format kategorii';
    end if;

    select count(*)
    into v_liczba_glownych
    from jsonb_array_elements(p_kategorie) as element
    where element->>'poziom' = '5';

    if v_liczba_glownych < 1 or v_liczba_glownych > 3 then
        raise exception 'Wybierz od 1 do 3 głównych specjalizacji';
    end if;

    -- Walidacja 12 kategorii i poziomów 0–5 oraz zapis w agencje_match_kategorie.
    perform public.zapisz_match_profil_agencji(p_kategorie);

    update public.agencje
    set
        telefon = trim(p_telefon),
        opis = trim(p_opis),
        url_logo = coalesce(
            nullif(trim(p_url_logo), ''),
            url_logo
        ),
        profil_uzupelniony = true
    where id = v_id_agencji;
end;
$function$;

revoke all on function public.zapisz_onboarding_agencji(text, text, text, jsonb) from public, anon;
grant execute on function public.zapisz_onboarding_agencji(text, text, text, jsonb) to authenticated;

create or replace function public.zapisz_profil_agencji(
    p_telefon text,
    p_opis text,
    p_url_logo text,
    p_id_uslug bigint[]
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_id_agencji uuid;
    v_liczba_uslug integer;
begin
    if auth.uid() is null then
        raise exception 'Brak zalogowanego użytkownika';
    end if;

    select id
    into v_id_agencji
    from public.agencje
    where id_wlasciciela = auth.uid();

    if v_id_agencji is null then
        raise exception 'Nie znaleziono agencji';
    end if;

    if p_telefon is null or trim(p_telefon) = '' then
        raise exception 'Numer telefonu jest wymagany';
    end if;

    if p_opis is null or char_length(trim(p_opis)) < 20 then
        raise exception 'Opis musi mieć minimum 20 znaków';
    end if;

    -- Dawna lista usług jest opcjonalna: specjalizacje to teraz K01–K12.
    if coalesce(cardinality(p_id_uslug), 0) > 0 then
        select count(distinct id_uslugi)
        into v_liczba_uslug
        from unnest(p_id_uslug) as id_uslugi;

        if v_liczba_uslug <> 5 then
            raise exception 'Należy wybrać dokładnie 5 usług';
        end if;

        if exists (
            select 1
            from unnest(p_id_uslug) as wybrana_usluga
            where not exists (
                select 1
                from public.uslugi
                where uslugi.id = wybrana_usluga
            )
        ) then
            raise exception 'Wybrano nieprawidłową usługę';
        end if;

        delete from public.uslugi_agencji
        where id_agencji = v_id_agencji;

        insert into public.uslugi_agencji (
            id_agencji,
            id_uslugi
        )
        select
            v_id_agencji,
            id_uslugi
        from (
            select distinct unnest(p_id_uslug) as id_uslugi
        ) as wybrane;
    end if;

    update public.agencje
    set
        telefon = trim(p_telefon),
        opis = trim(p_opis),
        url_logo = coalesce(
            nullif(trim(p_url_logo), ''),
            url_logo
        )
    where id = v_id_agencji;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pobierz_publiczne_agencje(p_miejscowosc text DEFAULT NULL::text, p_szukaj text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$

declare

    v_result jsonb;

    v_szukaj text;

    v_miejscowosc text;

begin

    if p_szukaj is null then

        v_szukaj := null;

    else

        v_szukaj :=

            public.normalizuj_tekst_wyszukiwania(

                p_szukaj

            );

    end if;



    if p_miejscowosc is null then

        v_miejscowosc := null;

    else

        v_miejscowosc :=

            public.normalizuj_tekst_wyszukiwania(

                p_miejscowosc

            );

    end if;



    select coalesce(

        jsonb_agg(

            jsonb_build_object(

                'id', a.id,

                'slug', a.slug,

                'nazwa', a.nazwa,

                'opis', a.opis,

                'urlLogo', a.url_logo,



                'miejscowosci',

                coalesce(

                    (

                        select jsonb_agg(

                            ma.miejscowosc

                            order by ma.miejscowosc

                        )

                        from public.miejscowosci_agencji ma

                        where ma.id_agencji = a.id

                    ),

                    '[]'::jsonb

                ),



                'uslugi',
                coalesce(
                    -- Profil Perfect Match (K01–K12): najpierw główne specjalizacje (poziom 5).
                    (
                        select jsonb_agg(
                            jsonb_build_object(
                                'id', k.id,
                                'nazwa', k.nazwa
                            )
                            order by amk.poziom desc, k.kolejnosc
                        )
                        from public.agencje_match_kategorie amk
                        join public.match_kategorie k
                            on k.id = amk.id_kategorii
                        where amk.id_agencji = a.id
                          and amk.poziom >= 3
                          and k.aktywna = true
                    ),
                    -- Starsze profile bez K01–K12: dawna lista usług.
                    (
                        select jsonb_agg(
                            jsonb_build_object(
                                'id', u.id,
                                'nazwa', u.nazwa
                            )
                            order by u.nazwa
                        )
                        from public.uslugi_agencji ua
                        join public.uslugi u
                            on u.id = ua.id_uslugi
                        where ua.id_agencji = a.id
                    ),
                    '[]'::jsonb
                ),

                'liczbaOgloszen',

                (

                    select count(*)

                    from public.ogloszenia_agencji o

                    where o.id_agencji = a.id

                      and lower(

                          coalesce(

                              o.status,

                              'aktywne'

                          )

                      ) in (

                          'aktywne',

                          'active'

                      )

                )

            )

            order by a.nazwa

        ),

        '[]'::jsonb

    )

    into v_result

    from public.agencje a

    where a.profil_publiczny = true

      and a.profil_uzupelniony = true

      and a.slug is not null



      and (

          v_szukaj is null

          or v_szukaj = ''

          or public.normalizuj_tekst_wyszukiwania(

              a.nazwa

          ) like

              '%' ||

              v_szukaj ||

              '%'

      )



      and (

          v_miejscowosc is null

          or v_miejscowosc = ''

          or exists (

              select 1

              from public.miejscowosci_agencji ma

              where ma.id_agencji = a.id

                and public.normalizuj_tekst_wyszukiwania(

                    ma.miejscowosc

                ) = v_miejscowosc

          )

      );



    return v_result;

end;

$function$;
