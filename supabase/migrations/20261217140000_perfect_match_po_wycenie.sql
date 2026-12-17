-- Kreator wyceny: Perfect Match wybierany PO weryfikacji e-maila.
--
-- Do tej pory priorytety (K01–K12) szły razem z leadem do Apps Script,
-- który zapisywał je funkcją zapisz_match_preferencje_leada (service_role).
-- W nowym kreatorze klient wybiera je dopiero po zobaczeniu wyniku, gdy lead
-- już istnieje. Przeglądarka nie zna ID leada, ale zna ID wyceny
-- (lead_valuations.id, losowy UUID zwracany tylko jej przez oblicz_wycene),
-- które po weryfikacji jest powiązane z leadem (powiaz_wycene_z_leadem).
-- To ID służy tu jako jednorazowy klucz do zapisu preferencji.

create or replace function public.zapisz_match_po_wycenie(
    p_id_wyceny uuid,
    p_kategorie text[]
)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
    v_lead uuid;
    v_preferencje jsonb;
begin
    if p_id_wyceny is null then
        raise exception 'Brak ID wyceny';
    end if;

    if coalesce(array_length(p_kategorie, 1), 0) not between 1 and 3 then
        raise exception 'Należy wybrać od 1 do 3 kategorii';
    end if;

    select v.lead_id
    into v_lead
    from public.lead_valuations v
    where v.id = p_id_wyceny
      and v.lead_id is not null
      and v.linked_at > now() - interval '2 hours';

    if v_lead is null then
        raise exception 'Nie znaleziono potwierdzonego zgłoszenia dla tej wyceny';
    end if;

    select jsonb_agg(
               jsonb_build_object(
                   'id', upper(trim(k.id)),
                   'priorytet', k.pozycja
               )
               order by k.pozycja
           )
    into v_preferencje
    from unnest(p_kategorie) with ordinality as k(id, pozycja);

    -- Walidacja (K01–K12, aktywne, bez powtórzeń, priorytety 1..n)
    -- i zapis w leady_match_preferencje.
    perform public.zapisz_match_preferencje_leada(v_lead, v_preferencje);

    -- Dopasowania biur (tylko przy zgodzie na partnerów – sprawdza funkcja).
    return public.utworz_dopasowania_perfect_match(v_lead);
end;
$$;

revoke all on function public.zapisz_match_po_wycenie(uuid, text[]) from public, anon, authenticated;
grant execute on function public.zapisz_match_po_wycenie(uuid, text[]) to anon, authenticated, service_role;

comment on function public.zapisz_match_po_wycenie(uuid, text[]) is
    'Kreator wyceny: zapis priorytetów Perfect Match (kolejność = waga 50/30/20) dla leada powiązanego z wyceną w ciągu 2 h od weryfikacji.';
