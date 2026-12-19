-- Perfect Match, Tura 2: sprzedający wybiera biuro po wycenie (/wycena).
-- DO URUCHOMIENIA W SUPABASE (SQL Editor) po migracji 20261219200000.
--
-- Przeglądarka nie zna ID leada, tylko ID wyceny (lead_valuations.id),
-- powiązane z leadem po weryfikacji e-maila (jak w zapisz_match_po_wycenie).
-- Funkcja wybierz_biuro_po_wycenie:
--   - przyjmuje tylko PERFECT_MATCH / PREFERRED / AUTOMATIC (bez DIRECT),
--   - wymaga zgody na przekazanie danych wybranemu biuru,
--   - PERFECT_MATCH / PREFERRED: biuro musi być w wynikach
--     get_matched_agencies dla miejscowości leada (TOP 3 / promowane),
--   - zapisuje priorytety (leady_match_preferencje) i przypisuje lead
--     przez assign_lead (1 lead = 1 agencja),
--   - zostawia w panelu agencji jedno dopasowanie (dopasowania_leadow)
--     zamiast wielu.
-- AUTOMATIC bez biura w obszarze: lead zostaje w lejku bez agencji
-- (lead_category = AUTOMATIC) do ręcznego przydziału.

alter table public.leady add column if not exists zgoda_przekazania_biuru_at timestamptz;
alter table public.leady add column if not exists zgoda_auto_przekazania boolean;

comment on column public.leady.zgoda_przekazania_biuru_at is
    'Kiedy sprzedający zgodził się na przekazanie danych wybranemu (jednemu) biuru.';
comment on column public.leady.zgoda_auto_przekazania is
    'Opcjonalna zgoda na automatyczne dopasowanie / przekazanie kolejnemu biuru, gdy pierwsze nie zareaguje.';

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
        status
    )
    values (
        v_lead,
        v_agencja,
        v_liczba_kryteriow,
        coalesce(v_wynik, 0),
        v_liczba_kryteriow,
        'new'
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
            'lead_category', v_kategoria,
            'juz_przypisany', false
        )
        from public.agencje a
        where a.id = v_agencja
    );
end;
$function$;

revoke all on function public.wybierz_biuro_po_wycenie(uuid, text[], text, uuid, boolean, boolean)
    from public, anon, authenticated;
grant execute on function public.wybierz_biuro_po_wycenie(uuid, text[], text, uuid, boolean, boolean)
    to anon, authenticated, service_role;

comment on function public.wybierz_biuro_po_wycenie(uuid, text[], text, uuid, boolean, boolean) is
    '/wycena: wybór biura przez sprzedającego (PERFECT_MATCH / PREFERRED / AUTOMATIC) dla leada powiązanego z wyceną w ciągu 2 h. 1 lead = 1 agencja.';
