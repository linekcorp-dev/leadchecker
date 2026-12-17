-- Nowe kategorie Perfect Match K01–K12 (nazwy i opisy od Pawła, 2026-12-17).
-- Kody K01–K12 zostają, zmieniają się nazwy, opisy i kolejność 1–12.

update public.match_kategorie k
set
    nazwa = v.nazwa,
    opis_klienta = v.opis,
    kolejnosc = v.kolejnosc,
    aktywna = true
from (
    values
    ('K01', 'Najlepsza cena sprzedaży', 'Wycena i strategia cenowa.', 1),
    ('K02', 'Marketing i promocja', 'Profesjonalne dotarcie do kupujących.', 2),
    ('K03', 'Negocjacje', 'Obrona Twoich interesów i ceny.', 3),
    ('K04', 'Bezpieczeństwo prawne', 'Dokumenty i bezpieczna transakcja.', 4),
    ('K05', 'Znalezienie kupującego', 'Aktywne pozyskiwanie i weryfikacja zainteresowanych.', 5),
    ('K06', 'Kontakt i zaangażowanie', 'Stała informacja o postępach.', 6),
    ('K07', 'Oszczędność czasu', 'Kompleksowa obsługa.', 7),
    ('K08', 'Przygotowanie nieruchomości', 'Doradztwo i home staging.', 8),
    ('K09', 'Organizacja transakcji', 'Koordynacja formalności i terminów.', 9),
    ('K10', 'Przejrzyste wynagrodzenie', 'Jasne zasady i koszty.', 10),
    ('K11', 'Doświadczenie i wiedza', 'Znajomość lokalnego rynku.', 11),
    ('K12', 'Indywidualne podejście', 'Działanie w Twoim interesie.', 12)
) as v(id, nazwa, opis, kolejnosc)
where k.id = v.id;
