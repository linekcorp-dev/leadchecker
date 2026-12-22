-- Wizytówka biura: lead DIRECT z okna „Skontaktuj się z biurem”.
-- DO URUCHOMIENIA W SUPABASE (SQL Editor) po migracji 20261222180000.
--
-- 1. leady: wiadomość klienta i treść zgody.
-- 2. utworz_lead_direct (anon): zapisuje lead DIRECT dla jednego biura (SLA 2 h)
--    i dopiero wtedy zwraca telefon i e-mail tego biura.
-- 3. pobierz_kontakt_leada: po akceptacji zwraca też wiadomość klienta.
-- 4. wybierz_biuro_po_wycenie: dodatkowo DIRECT, dla /wycena?agency=<slug>.
-- 5. pobierz_powiadomienia_admina: wiadomość klienta także dla leadów.
--
-- Powiadomienia: biuro z kontem dostaje e-mail jak przy każdym leadzie
-- (dopasowania_leadow, pending), a przy biurze z katalogu istniejący trigger
-- na leady.agency_id dodaje zadanie do kolejki administratora.

begin;

alter table public.leady add column if not exists wiadomosc_klienta text;
alter table public.leady add column if not exists tresc_zgody_przekazania text;

comment on column public.leady.wiadomosc_klienta is
    'Wiadomość klienta z wizytówki biura. Biuro widzi ją po akceptacji leada.';
comment on column public.leady.tresc_zgody_przekazania is
    'Treść zgody RODO zaznaczonej na wizytówce (moment: zgoda_przekazania_biuru_at).';

create index if not exists leady_direct_email_idx
    on public.leady (email_klienta, utworzono desc)
    where zrodlo = 'wizytowka';

-- ---------------------------------------------------------------------------
-- utworz_lead_direct
-- ---------------------------------------------------------------------------

create or replace function public.utworz_lead_direct(
    p_agency_slug text,
    p_imie text,
    p_telefon text,
    p_email text,
    p_wiadomosc text default null,
    p_zgoda_rodo boolean default false,
    p_tresc_zgody text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_agencja public.agencje%rowtype;
    v_imie text := left(trim(coalesce(p_imie, '')), 80);
    v_telefon text := left(trim(coalesce(p_telefon, '')), 30);
    v_email text := lower(left(trim(coalesce(p_email, '')), 200));
    v_wiadomosc text := nullif(left(trim(coalesce(p_wiadomosc, '')), 1000), '');
    v_lead uuid;
begin
    if p_zgoda_rodo is distinct from true then
        raise exception 'Wymagana zgoda na przekazanie danych biuru';
    end if;

    if length(v_imie) < 2 then
        raise exception 'Podaj imię';
    end if;

    if regexp_replace(v_telefon, '[^0-9]', '', 'g') !~ '^(48)?[0-9]{9}$' then
        raise exception 'Podaj poprawny numer telefonu';
    end if;

    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
        raise exception 'Podaj poprawny adres e-mail';
    end if;

    -- Te same biura, które mają publiczną wizytówkę.
    select a.* into v_agencja
    from public.agencje a
    where a.slug = lower(trim(p_agency_slug))
      and (
          a.is_claimed = false
          or (a.profil_publiczny = true and a.profil_uzupelniony = true)
      );

    if not found then
        raise exception 'Nie znaleziono agencji';
    end if;

    -- Równoległe wysłania z jednego e-maila czekają na siebie.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_email));

    -- Ponowne wysłanie tego samego zgłoszenia nie tworzy drugiego leada.
    select l.id into v_lead
    from public.leady l
    where l.zrodlo = 'wizytowka'
      and l.email_klienta = v_email
      and l.telefon_klienta = v_telefon
      and l.agency_id = v_agencja.id
      and l.utworzono > now() - interval '24 hours'
    limit 1;

    if v_lead is not null then
        update public.leady
        set wiadomosc_klienta = coalesce(v_wiadomosc, wiadomosc_klienta)
        where id = v_lead;
    else
        -- Prosty limit nadużyć: max 10 zgłoszeń z jednego e-maila na godzinę.
        if (
            select count(*)
            from public.leady l
            where l.zrodlo = 'wizytowka'
              and l.email_klienta = v_email
              and l.utworzono > now() - interval '1 hour'
        ) >= 10 then
            raise exception 'Zbyt wiele prób. Spróbuj ponownie za godzinę.';
        end if;

        -- Miejscowości i adresu klient tu nie podaje (kolumny są NOT NULL),
        -- panel pokazuje wtedy „Brak miejscowości”.
        insert into public.leady (
            imie_nazwisko, telefon_klienta, email_klienta,
            adres_nieruchomosci, miejscowosc, zrodlo,
            wiadomosc_klienta, tresc_zgody_przekazania,
            zgoda_przekazania_biuru_at, zgoda_auto_przekazania
        )
        values (
            v_imie, v_telefon, v_email,
            '', '', 'wizytowka',
            v_wiadomosc, left(p_tresc_zgody, 2000),
            now(), false
        )
        returning id into v_lead;

        -- agency_id, lead_category = DIRECT, sla_deadline = now() + 2 h.
        -- Osobny UPDATE uruchamia triggery statusu i powiadomień administratora.
        perform public.assign_lead(v_lead, 'DIRECT', v_agencja.id, null, null);

        insert into public.dopasowania_leadow (
            id_leada, id_agencji, status, zrodlo_przydzialu,
            email_powiadomienie_status
        )
        values (
            v_lead, v_agencja.id, 'new', 'wizytowka',
            case when v_agencja.is_claimed then 'pending' else 'pominiete' end
        );

        update public.leady set status = 'matched' where id = v_lead;
    end if;

    return jsonb_build_object(
        'nazwa', v_agencja.nazwa,
        'telefon', nullif(trim(v_agencja.telefon), ''),
        'email', nullif(trim(v_agencja.email), '')
    );
end;
$function$;

revoke all on function public.utworz_lead_direct(text, text, text, text, text, boolean, text)
    from public;
grant execute on function public.utworz_lead_direct(text, text, text, text, text, boolean, text)
    to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- pobierz_kontakt_leada: + wiadomosc_klienta
-- ---------------------------------------------------------------------------

drop function if exists public.pobierz_kontakt_leada(uuid);

create function public.pobierz_kontakt_leada(p_id_leada uuid)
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
    select l.imie_nazwisko, l.email_klienta, l.telefon_klienta, l.wiadomosc_klienta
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

revoke all on function public.pobierz_kontakt_leada(uuid) from public, anon;
grant execute on function public.pobierz_kontakt_leada(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- wybierz_biuro_po_wycenie: + DIRECT (reszta bez zmian)
-- ---------------------------------------------------------------------------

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
-- pobierz_powiadomienia_admina: wiadomość także z leada (reszta bez zmian)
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
                'wiadomosc', coalesce(r.wiadomosc, l.wiadomosc_klienta),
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

commit;
