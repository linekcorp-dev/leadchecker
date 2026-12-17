// Wspólny słownik kryteriów Perfect Match K01–K12.
// Źródłem prawdy jest tabela match_kategorie w bazie; ta lista jest wersją
// zapasową i układem grup na kafelkach (onboarding, wybór usług).
window.SLOWNIK_MATCH = {
    grupy: [
        { kod: "cena_sprzedaz", nazwa: "Cena i skuteczna sprzedaż" },
        { kod: "obsluga", nazwa: "Obsługa i zaangażowanie" },
        { kod: "bezpieczenstwo", nazwa: "Bezpieczeństwo i zaufanie" }
    ],
    kryteria: [
        { kod: "K01", grupa: "cena_sprzedaz", etykietaBiura: "Najlepsza cena sprzedaży", etykietaKlienta: "Wycena i strategia cenowa." },
        { kod: "K03", grupa: "cena_sprzedaz", etykietaBiura: "Negocjacje", etykietaKlienta: "Obrona Twoich interesów i ceny." },
        { kod: "K02", grupa: "cena_sprzedaz", etykietaBiura: "Marketing i promocja", etykietaKlienta: "Profesjonalne dotarcie do kupujących." },
        { kod: "K05", grupa: "cena_sprzedaz", etykietaBiura: "Znalezienie kupującego", etykietaKlienta: "Aktywne pozyskiwanie i weryfikacja zainteresowanych." },
        { kod: "K06", grupa: "obsluga", etykietaBiura: "Kontakt i zaangażowanie", etykietaKlienta: "Stała informacja o postępach." },
        { kod: "K07", grupa: "obsluga", etykietaBiura: "Oszczędność czasu", etykietaKlienta: "Kompleksowa obsługa." },
        { kod: "K08", grupa: "obsluga", etykietaBiura: "Przygotowanie nieruchomości", etykietaKlienta: "Doradztwo i home staging." },
        { kod: "K12", grupa: "obsluga", etykietaBiura: "Indywidualne podejście", etykietaKlienta: "Działanie w Twoim interesie." },
        { kod: "K04", grupa: "bezpieczenstwo", etykietaBiura: "Bezpieczeństwo prawne", etykietaKlienta: "Dokumenty i bezpieczna transakcja." },
        { kod: "K09", grupa: "bezpieczenstwo", etykietaBiura: "Organizacja transakcji", etykietaKlienta: "Koordynacja formalności i terminów." },
        { kod: "K10", grupa: "bezpieczenstwo", etykietaBiura: "Przejrzyste wynagrodzenie", etykietaKlienta: "Jasne zasady i koszty." },
        { kod: "K11", grupa: "bezpieczenstwo", etykietaBiura: "Doświadczenie i wiedza", etykietaKlienta: "Znajomość lokalnego rynku." }
    ]
};
