/*
 * Obszar działania agencji: podpowiedzi miast, całych województw i całej Polski.
 * Czysta logika (bez DOM), używana przez js/profil.js. Testy: tests/obszar-dzialania.test.js
 *
 * Obszar zapisujemy jako tekst w miejscowosci_agencji.miejscowosc:
 * "Opole" (miasto), "woj. opolskie" (całe województwo) albo "Cała Polska".
 * Te same zapisy rozpoznaje w bazie funkcja obszar_regionalny_obejmuje().
 */
(function (root, factory) {
    const api = factory();

    if (typeof module === "object" && module.exports) {
        module.exports = api;
    } else {
        root.obszarDzialania = api;
    }
})(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    const CALA_POLSKA = "Cała Polska";
    const PREFIKS_WOJ = "woj. ";
    const LIMIT_MIAST = 8;

    const WOJEWODZTWA = [
        "dolnośląskie", "kujawsko-pomorskie", "lubelskie", "lubuskie",
        "łódzkie", "małopolskie", "mazowieckie", "opolskie",
        "podkarpackie", "podlaskie", "pomorskie", "śląskie",
        "świętokrzyskie", "warmińsko-mazurskie", "wielkopolskie",
        "zachodniopomorskie"
    ];

    function normalizuj(wartosc) {
        return String(wartosc || "")
            .toLocaleLowerCase("pl")
            .replace(/ł/g, "l")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, " ")
            .trim();
    }

    // "woj. opolskie", "województwo opolskie", "całe woj. opolskie" → "opolskie"
    function wojewodztwoZObszaru(wartosc) {
        const tekst = normalizuj(wartosc);
        const nazwa = tekst.replace(/^(cale )?(woj|wojewodztwo) /, "");

        if (nazwa === tekst) {
            return "";
        }

        return WOJEWODZTWA.find((woj) => normalizuj(woj) === nazwa) || "";
    }

    function czyCalaPolska(wartosc) {
        return normalizuj(wartosc) === "cala polska";
    }

    // Wpis z pola tekstowego w jednolitym zapisie.
    function ujednolic(wartosc) {
        const tekst = String(wartosc || "").trim().replace(/\s+/g, " ");
        const samaNazwa = normalizuj(tekst);

        if (czyCalaPolska(tekst) || samaNazwa === "polska") {
            return CALA_POLSKA;
        }

        const woj =
            wojewodztwoZObszaru(tekst) ||
            WOJEWODZTWA.find((nazwa) => normalizuj(nazwa) === samaNazwa);

        return woj ? PREFIKS_WOJ + woj : tekst;
    }

    function przygotujMiasta(dane) {
        return (Array.isArray(dane) ? dane : [])
            .map((element) => ({
                nazwa: String((element && element.nazwa) || "").trim(),
                wojewodztwo: String((element && element.wojewodztwo) || "").trim(),
                powiat: String((element && element.powiat) || "").trim(),
                klucz: normalizuj(element && element.nazwa)
            }))
            .filter((miasto) => miasto.klucz);
    }

    const opcjaPolska = {
        wartosc: CALA_POLSKA,
        nazwa: CALA_POLSKA,
        kontekst: "wszystkie województwa",
        region: true
    };

    function opcjaWojewodztwa(woj) {
        return {
            wartosc: PREFIKS_WOJ + woj,
            nazwa: "Całe woj. " + woj,
            kontekst: "całe województwo",
            region: true
        };
    }

    // Puste pole: Cała Polska i województwa. Wpisany tekst: pasujące regiony, potem miasta.
    function podpowiedzi(miasta, wartosc) {
        const fraza = normalizuj(wartosc);

        if (!fraza) {
            return [opcjaPolska].concat(WOJEWODZTWA.map(opcjaWojewodztwa));
        }

        if (fraza.length < 2) {
            return [];
        }

        const regiony = [];

        if (["cala polska", "polska"].some((nazwa) => nazwa.startsWith(fraza))) {
            regiony.push(opcjaPolska);
        }

        WOJEWODZTWA.forEach((woj) => {
            const nazwa = normalizuj(woj);

            if (
                [nazwa, "woj " + nazwa, "wojewodztwo " + nazwa, "cale woj " + nazwa]
                    .some((wariant) => wariant.startsWith(fraza))
            ) {
                regiony.push(opcjaWojewodztwa(woj));
            }
        });

        const znalezione = miasta
            .map((miasto) => {
                let ocena = 99;

                if (miasto.klucz === fraza) ocena = 0;
                else if (miasto.klucz.startsWith(fraza)) ocena = 1;
                else if (miasto.klucz.split(" ").some((slowo) => slowo.startsWith(fraza))) ocena = 2;
                else if (miasto.klucz.includes(fraza)) ocena = 3;

                return { miasto, ocena };
            })
            .filter((element) => element.ocena < 99)
            .sort((a, b) =>
                a.ocena - b.ocena ||
                a.miasto.nazwa.length - b.miasto.nazwa.length ||
                a.miasto.nazwa.localeCompare(b.miasto.nazwa, "pl")
            )
            .slice(0, LIMIT_MIAST)
            .map(({ miasto }) => ({
                wartosc: miasto.nazwa,
                nazwa: miasto.nazwa,
                kontekst:
                    (miasto.powiat && miasto.powiat !== miasto.nazwa
                        ? "pow. " + miasto.powiat + ", "
                        : "") +
                    "woj. " + miasto.wojewodztwo,
                region: false
            }));

        return regiony.concat(znalezione);
    }

    // Szerszy obszar, który już obejmuje nowy wpis ("" = żaden).
    // Miasto o nazwie z kilku województw jest objęte dopiero, gdy wybrano je wszystkie.
    function obejmuje(obszary, nowy, miasta) {
        if (czyCalaPolska(nowy)) {
            return "";
        }

        if (obszary.some(czyCalaPolska)) {
            return CALA_POLSKA;
        }

        if (wojewodztwoZObszaru(nowy)) {
            return "";
        }

        const wybrane = obszary.map(wojewodztwoZObszaru).filter(Boolean);
        const klucz = normalizuj(nowy);
        const wojewodztwaMiasta = miasta
            .filter((miasto) => miasto.klucz === klucz)
            .map((miasto) => miasto.wojewodztwo);

        return wojewodztwaMiasta.length &&
            wojewodztwaMiasta.every((woj) => wybrane.includes(woj))
            ? PREFIKS_WOJ + wojewodztwaMiasta[0]
            : "";
    }

    // Dodaje obszar i usuwa wpisy, które są w nim w całości zawarte.
    function dodaj(obszary, nowy, miasta) {
        if (czyCalaPolska(nowy)) {
            return [CALA_POLSKA];
        }

        const lista = obszary.concat(nowy);

        if (!wojewodztwoZObszaru(nowy)) {
            return lista;
        }

        return lista.filter(
            (obszar) => obszar === nowy || !obejmuje(lista, obszar, miasta)
        );
    }

    return {
        CALA_POLSKA,
        WOJEWODZTWA,
        normalizuj,
        ujednolic,
        wojewodztwoZObszaru,
        przygotujMiasta,
        podpowiedzi,
        obejmuje,
        dodaj
    };
});
