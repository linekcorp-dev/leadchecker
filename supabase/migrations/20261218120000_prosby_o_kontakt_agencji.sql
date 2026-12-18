-- Wizytówka agencji: prośba klienta o dane kontaktowe biura.
--
-- Klient na /agencja/profil.html klika „Wyceń nieruchomość z tym biurem”,
-- podaje imię, telefon, e-mail i (opcjonalnie) wiadomość oraz zgodę RODO.
-- Funkcja zapisuje prośbę (statystyki LeadChecker) i zwraca telefon i e-mail
-- biura, które przeglądarka wtedy odsłania. Rola anon nie ma dostępu do tabeli,
-- tylko do tej funkcji (SECURITY DEFINER).

create table if not exists public.prosby_o_kontakt_agencji (
    id uuid primary key default gen_random_uuid(),
    id_agencji uuid not null references public.agencje(id) on delete cascade,
    imie text not null,
    telefon text not null,
    email text not null,
    wiadomosc text,
    zgoda_przekazanie_danych boolean not null,
    tresc_zgody text not null,
    zrodlo text not null default 'wizytowka',
    utworzono timestamptz not null default now()
);

create index if not exists prosby_o_kontakt_agencji_agencja_idx
    on public.prosby_o_kontakt_agencji (id_agencji, utworzono desc);

create index if not exists prosby_o_kontakt_agencji_email_idx
    on public.prosby_o_kontakt_agencji (lower(email), utworzono desc);

alter table public.prosby_o_kontakt_agencji enable row level security;

revoke all on public.prosby_o_kontakt_agencji from anon, authenticated;

create or replace function public.popros_o_kontakt_agencji(
    p_slug text,
    p_imie text,
    p_telefon text,
    p_email text,
    p_wiadomosc text,
    p_zgoda boolean,
    p_tresc_zgody text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
    v_agencja public.agencje%rowtype;
    v_imie text := left(trim(coalesce(p_imie, '')), 80);
    v_telefon text := left(trim(coalesce(p_telefon, '')), 30);
    v_email text := lower(left(trim(coalesce(p_email, '')), 200));
    v_wiadomosc text := nullif(left(trim(coalesce(p_wiadomosc, '')), 1000), '');
    v_ostatnie integer;
begin
    if p_zgoda is distinct from true then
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

    select a.*
    into v_agencja
    from public.agencje a
    where a.slug = lower(trim(p_slug))
      and a.profil_publiczny = true;

    if v_agencja.id is null then
        raise exception 'Nie znaleziono agencji';
    end if;

    -- Prosty limit nadużyć: max 10 prośb z jednego e-maila na godzinę.
    select count(*)
    into v_ostatnie
    from public.prosby_o_kontakt_agencji p
    where lower(p.email) = v_email
      and p.utworzono > now() - interval '1 hour';

    if v_ostatnie >= 10 then
        raise exception 'Zbyt wiele prób. Spróbuj ponownie za godzinę.';
    end if;

    insert into public.prosby_o_kontakt_agencji (
        id_agencji, imie, telefon, email, wiadomosc,
        zgoda_przekazanie_danych, tresc_zgody
    )
    values (
        v_agencja.id, v_imie, v_telefon, v_email, v_wiadomosc,
        true, left(coalesce(p_tresc_zgody, ''), 2000)
    );

    return jsonb_build_object(
        'nazwa', v_agencja.nazwa,
        'telefon', v_agencja.telefon,
        'email', v_agencja.email
    );
end;
$$;

revoke all on function public.popros_o_kontakt_agencji(text, text, text, text, text, boolean, text) from public;
grant execute on function public.popros_o_kontakt_agencji(text, text, text, text, text, boolean, text) to anon, authenticated;
