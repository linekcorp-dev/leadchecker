// Wspólny słownik kryteriów Perfect Match K01–K12.
// Te same kody zapisuje formularz wyceny (sprzedający) i profil agencji.
// Docelowo słownik będzie czytany z bazy; ta lista jest wersją zapasową.
window.SLOWNIK_MATCH = {
    grupy: [
        { kod: "cena_czas", nazwa: "Cena, czas i model współpracy" },
        { kod: "marketing", nazwa: "Marketing i dotarcie do kupujących" },
        { kod: "obsluga_prawo", nazwa: "Bezpieczeństwo i kompleksowa obsługa" }
    ],
    kryteria: [
        { kod: "K01", grupa: "cena_czas", etykietaBiura: "Wycena i negocjacje ceny", etykietaKlienta: "Uzyskanie maksymalnej ceny sprzedaży" },
        { kod: "K11", grupa: "cena_czas", etykietaBiura: "Szybka sprzedaż", etykietaKlienta: "Zależy mi na jak najszybszej sprzedaży" },
        { kod: "K10", grupa: "cena_czas", etykietaBiura: "Konkurencyjna prowizja", etykietaKlienta: "Niska / elastyczna prowizja biura" },
        { kod: "K08", grupa: "cena_czas", etykietaBiura: "Umowa na wyłączność", etykietaKlienta: "Pełne zaangażowanie jednego biura (wyłączność)" },
        { kod: "K02", grupa: "marketing", etykietaBiura: "Marketing, dron i zdjęcia 3D", etykietaKlienta: "Profesjonalne zdjęcia, dron i mocna promocja" },
        { kod: "K03", grupa: "marketing", etykietaBiura: "Home staging", etykietaKlienta: "Przygotowanie mieszkania do prezentacji" },
        { kod: "K04", grupa: "marketing", etykietaBiura: "Kwalifikacja kupujących", etykietaKlienta: "Tylko sprawdzeni kupujący (bez „turystów”)" },
        { kod: "K12", grupa: "marketing", etykietaBiura: "Sieć kontaktów off-market", etykietaKlienta: "Dyskretna sprzedaż / baza gotowych klientów" },
        { kod: "K05", grupa: "obsluga_prawo", etykietaBiura: "Pełna obsługa transakcji", etykietaKlienta: "Oddaję klucze – biuro zajmuje się wszystkim" },
        { kod: "K06", grupa: "obsluga_prawo", etykietaBiura: "Dokumentacja i notariusz", etykietaKlienta: "Pomoc w dokumentach i sprawach prawnych" },
        { kod: "K07", grupa: "obsluga_prawo", etykietaBiura: "Pomoc w finansowaniu", etykietaKlienta: "Wsparcie kredytowe dla kupujących" },
        { kod: "K09", grupa: "obsluga_prawo", etykietaBiura: "Specjalizacja rynkowa", etykietaKlienta: "Ekspert od mojego typu nieruchomości i okolicy" }
    ]
};
