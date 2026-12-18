document.addEventListener(
    "DOMContentLoaded",
    async () => {
        const klient =
            window.klientSupabase;

        const szukaj =
            document.getElementById(
                "agencje-szukaj"
            );

        const miasto =
            document.getElementById(
                "agencje-miasto"
            );

        const przycisk =
            document.getElementById(
                "agencje-szukaj-przycisk"
            );

        const grid =
            document.getElementById(
                "agencje-grid"
            );

        const loader =
            document.getElementById(
                "agencje-loader"
            );

        const pusty =
            document.getElementById(
                "agencje-pusto"
            );

        const blad =
            document.getElementById(
                "agencje-blad"
            );

        const liczba =
            document.getElementById(
                "agencje-liczba"
            );

        const listaMiast =
            document.getElementById(
                "agencje-miasta-lista"
            );

        const matchGrid =
            document.getElementById(
                "agencje-match-grid"
            );

        const matchLicznik =
            document.getElementById(
                "agencje-match-licznik"
            );

        const matchKomunikat =
            document.getElementById(
                "agencje-match-komunikat"
            );

        const matchWyczysc =
            document.getElementById(
                "agencje-match-wyczysc"
            );

        let kategorieMatch = [];
        let wybraneKategorie = [];

        function pobierzAdresProfilu(
            slug
        ) {
            const lokalnie =
                window.location.hostname ===
                    "127.0.0.1" ||
                window.location.hostname ===
                    "localhost";

            if (lokalnie) {
                return (
                    "agencja/profil.html?slug=" +
                    encodeURIComponent(
                        slug
                    )
                );
            }

            return (
                "/agencja/" +
                encodeURIComponent(
                    slug
                )
            );
        }

        function skrocOpis(
            wartosc,
            limit
        ) {
            const tekst =
                String(
                    wartosc || ""
                ).trim();

            if (
                tekst.length <= limit
            ) {
                return tekst;
            }

            return (
                tekst
                    .slice(
                        0,
                        limit
                    )
                    .trim() +
                "…"
            );
        }

        function stworzLogo(
            agencja
        ) {
            const kontener =
                document.createElement(
                    "div"
                );

            kontener.className =
                "agencje-karta-logo";

            const adres =
                String(
                    agencja.urlLogo ||
                    ""
                ).trim();

            if (adres) {
                const obraz =
                    document.createElement(
                        "img"
                    );

                obraz.src =
                    adres;

                obraz.alt =
                    "Logo " +
                    String(
                        agencja.nazwa ||
                        "agencji"
                    );

                kontener.appendChild(
                    obraz
                );

                return kontener;
            }

            const inicjaly =
                String(
                    agencja.nazwa ||
                    "LC"
                )
                    .trim()
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map(
                        element =>
                            element.charAt(0)
                    )
                    .join("")
                    .toUpperCase();

            const span =
                document.createElement(
                    "span"
                );

            span.textContent =
                inicjaly ||
                "LC";

            kontener.appendChild(
                span
            );

            return kontener;
        }

        function pokazMatchKomunikat(
            tresc
        ) {
            if (!matchKomunikat) {
                return;
            }

            matchKomunikat.textContent =
                tresc;

            matchKomunikat.hidden =
                !tresc;
        }

        function aktualizujMatchLicznik() {
            if (matchLicznik) {
                matchLicznik.textContent =
                    `${wybraneKategorie.length} / 3`;
            }

            if (matchWyczysc) {
                matchWyczysc.hidden =
                    wybraneKategorie.length === 0;
            }
        }

        function renderujKategorieMatch() {
            if (!matchGrid) {
                return;
            }

            matchGrid.replaceChildren();

            const fragment =
                document.createDocumentFragment();

            kategorieMatch.forEach(
                kategoria => {
                    const przyciskOpcji =
                        document.createElement(
                            "button"
                        );

                    przyciskOpcji.type =
                        "button";

                    przyciskOpcji.className =
                        "agencje-match-opcja";

                    const indeks =
                        wybraneKategorie.indexOf(
                            kategoria.id
                        );

                    if (indeks >= 0) {
                        przyciskOpcji.classList.add(
                            "wybrana"
                        );
                    }

                    const kod =
                        document.createElement(
                            "span"
                        );

                    kod.className =
                        "agencje-match-kod";

                    kod.textContent =
                        kategoria.id;

                    const nazwa =
                        document.createElement(
                            "span"
                        );

                    nazwa.className =
                        "agencje-match-nazwa";

                    nazwa.textContent =
                        kategoria.nazwa;

                    przyciskOpcji.append(
                        kod,
                        nazwa
                    );

                    if (indeks >= 0) {
                        const priorytet =
                            document.createElement(
                                "span"
                            );

                        priorytet.className =
                            "agencje-match-priorytet";

                        priorytet.textContent =
                            String(
                                indeks + 1
                            );

                        przyciskOpcji.appendChild(
                            priorytet
                        );
                    }

                    przyciskOpcji.addEventListener(
                        "click",
                        () => {
                            const obecnyIndeks =
                                wybraneKategorie.indexOf(
                                    kategoria.id
                                );

                            if (
                                obecnyIndeks >=
                                0
                            ) {
                                wybraneKategorie.splice(
                                    obecnyIndeks,
                                    1
                                );

                                pokazMatchKomunikat(
                                    ""
                                );
                            } else {
                                if (
                                    wybraneKategorie.length >=
                                    3
                                ) {
                                    pokazMatchKomunikat(
                                        "Możesz wybrać maksymalnie 3 priorytety."
                                    );

                                    return;
                                }

                                wybraneKategorie.push(
                                    kategoria.id
                                );

                                pokazMatchKomunikat(
                                    ""
                                );
                            }

                            renderujKategorieMatch();
                            aktualizujMatchLicznik();
                        }
                    );

                    fragment.appendChild(
                        przyciskOpcji
                    );
                }
            );

            matchGrid.appendChild(
                fragment
            );

            aktualizujMatchLicznik();
        }

        async function pobierzKategorieMatch() {
            if (!matchGrid) {
                return;
            }

            const wynik =
                await klient
                    .from(
                        "match_kategorie"
                    )
                    .select(
                        "id,nazwa,opis_klienta,kolejnosc"
                    )
                    .eq(
                        "aktywna",
                        true
                    )
                    .order(
                        "kolejnosc",
                        {
                            ascending: true
                        }
                    );

            if (wynik.error) {
                console.error(
                    "Błąd pobierania kategorii Perfect Match:",
                    wynik.error
                );

                matchGrid.textContent =
                    "Nie udało się pobrać kryteriów Perfect Match.";

                return;
            }

            kategorieMatch =
                Array.isArray(
                    wynik.data
                )
                    ? wynik.data
                    : [];

            renderujKategorieMatch();
        }

        function klasaWynikuMatch(
            wynik
        ) {
            if (wynik >= 85) {
                return "bardzo-wysoki";
            }

            if (wynik >= 50) {
                return "sredni";
            }

            return "niski";
        }

        function aktualizujAdres() {
            const adres =
                new URL(
                    window.location.href
                );

            const miejscowosc =
                String(
                    miasto.value ||
                    ""
                ).trim();

            const fraza =
                String(
                    szukaj.value ||
                    ""
                ).trim();

            if (miejscowosc) {
                adres.searchParams.set(
                    "miejscowosc",
                    miejscowosc
                );
            } else {
                adres.searchParams.delete(
                    "miejscowosc"
                );
            }

            if (fraza) {
                adres.searchParams.set(
                    "szukaj",
                    fraza
                );
            } else {
                adres.searchParams.delete(
                    "szukaj"
                );
            }

            if (
                wybraneKategorie.length
            ) {
                adres.searchParams.set(
                    "match",
                    wybraneKategorie.join(
                        ","
                    )
                );
            } else {
                adres.searchParams.delete(
                    "match"
                );
            }

            window.history.replaceState(
                null,
                "",
                adres
            );
        }

        function stworzKarte(
            agencja
        ) {
            const artykul =
                document.createElement(
                    "article"
                );

            artykul.className =
                "agencje-karta";

            const gora =
                document.createElement(
                    "div"
                );

            gora.className =
                "agencje-karta-gora";

            const logo =
                stworzLogo(
                    agencja
                );

            const dane =
                document.createElement(
                    "div"
                );

            dane.className =
                "agencje-karta-dane";

            const nazwa =
                document.createElement(
                    "h3"
                );

            nazwa.textContent =
                String(
                    agencja.nazwa ||
                    "Agencja nieruchomości"
                );

            const miasta =
                Array.isArray(
                    agencja.miejscowosci
                )
                    ? agencja.miejscowosci
                    : [];

            const lokalizacja =
                document.createElement(
                    "p"
                );

            lokalizacja.className =
                "agencje-karta-lokalizacja";

            lokalizacja.textContent =
                miasta.length > 0
                    ? miasta.join(", ")
                    : "Polska";

            dane.append(
                nazwa,
                lokalizacja
            );

            gora.append(
                logo,
                dane
            );

            let kartaMatch =
                null;

            const maWynikMatch =
                agencja.wynikMatch !==
                    null &&
                typeof agencja.wynikMatch !==
                    "undefined" &&
                Number.isFinite(
                    Number(
                        agencja.wynikMatch
                    )
                );

            if (maWynikMatch) {
                const wynikMatch =
                    Math.max(
                        0,
                        Math.min(
                            100,
                            Number(
                                agencja.wynikMatch
                            )
                        )
                    );

                kartaMatch =
                    document.createElement(
                        "div"
                    );

                kartaMatch.className =
                    "agencje-karta-match " +
                    klasaWynikuMatch(
                        wynikMatch
                    );

                const matchGora =
                    document.createElement(
                        "div"
                    );

                matchGora.className =
                    "agencje-karta-match-gora";

                const procent =
                    document.createElement(
                        "strong"
                    );

                procent.textContent =
                    `${Math.round(wynikMatch)}%`;

                const etykieta =
                    document.createElement(
                        "span"
                    );

                etykieta.textContent =
                    "Perfect Match";

                matchGora.append(
                    procent,
                    etykieta
                );

                const pasek =
                    document.createElement(
                        "div"
                    );

                pasek.className =
                    "agencje-karta-match-pasek";

                const wypelnienie =
                    document.createElement(
                        "span"
                    );

                wypelnienie.style.width =
                    `${wynikMatch}%`;

                pasek.appendChild(
                    wypelnienie
                );

                const opisMatch =
                    document.createElement(
                        "small"
                    );

                const liczbaKryteriow =
                    Number(
                        agencja.liczbaKryteriowMatch ||
                        wybraneKategorie.length
                    );

                opisMatch.textContent =
                    `${liczbaKryteriow} priorytety klienta`;

                kartaMatch.append(
                    matchGora,
                    pasek,
                    opisMatch
                );
            }

            const opis =
                document.createElement(
                    "p"
                );

            opis.className =
                "agencje-karta-opis";

            opis.textContent =
                skrocOpis(
                    agencja.opis,
                    180
                ) ||
                "Poznaj ofertę i obszar działania agencji.";

            const uslugi =
                document.createElement(
                    "div"
                );

            uslugi.className =
                "agencje-karta-uslugi";

            const listaUslug =
                Array.isArray(
                    agencja.uslugi
                )
                    ? agencja.uslugi
                    : [];

            listaUslug
                .slice(0, 3)
                .forEach(
                    element => {
                        const nazwaUslugi =
                            String(
                                element.nazwa ||
                                ""
                            ).trim();

                        if (
                            !nazwaUslugi
                        ) {
                            return;
                        }

                        const tag =
                            document.createElement(
                                "span"
                            );

                        tag.textContent =
                            nazwaUslugi;

                        uslugi.appendChild(
                            tag
                        );
                    }
                );

            if (
                listaUslug.length > 3
            ) {
                const pozostale =
                    document.createElement(
                        "span"
                    );

                pozostale.textContent =
                    "+" +
                    String(
                        listaUslug.length -
                        3
                    );

                uslugi.appendChild(
                    pozostale
                );
            }

            const dol =
                document.createElement(
                    "div"
                );

            dol.className =
                "agencje-karta-dol";

            const oferty =
                document.createElement(
                    "span"
                );

            const liczbaOgloszen =
                Number(
                    agencja.liczbaOgloszen ||
                    0
                );

            if (
                liczbaOgloszen === 1
            ) {
                oferty.textContent =
                    "1 aktywne ogłoszenie";
            } else {
                oferty.textContent =
                    liczbaOgloszen +
                    " aktywnych ogłoszeń";
            }

            const link =
                document.createElement(
                    "a"
                );

            link.href =
                pobierzAdresProfilu(
                    agencja.slug
                );

            link.textContent =
                "Zobacz profil";

            dol.append(
                oferty,
                link
            );

            artykul.append(
                gora
            );

            if (kartaMatch) {
                artykul.appendChild(
                    kartaMatch
                );
            }

            artykul.append(
                opis,
                uslugi,
                dol
            );

            return artykul;
        }

        function renderuj(
            agencje
        ) {
            grid.replaceChildren();

            const lista =
                Array.isArray(
                    agencje
                )
                    ? agencje
                    : [];

            const rankingAktywny =
                lista.some(
                    agencja =>
                        agencja.wynikMatch !==
                            null &&
                        typeof agencja.wynikMatch !==
                            "undefined"
                );

            if (
                lista.length === 1
            ) {
                liczba.textContent =
                    rankingAktywny
                        ? "1 agencja · ranking Perfect Match"
                        : "1 agencja";
            } else {
                liczba.textContent =
                    lista.length +
                    (
                        rankingAktywny
                            ? " agencji · ranking Perfect Match"
                            : " agencji"
                    );
            }

            pusty.hidden =
                lista.length !== 0;

            grid.hidden =
                lista.length === 0;

            lista.forEach(
                agencja => {
                    grid.appendChild(
                        stworzKarte(
                            agencja
                        )
                    );
                }
            );
        }

        async function pobierzAgencje() {
            loader.hidden = false;
            grid.hidden = true;
            pusty.hidden = true;
            blad.hidden = true;

            przycisk.disabled =
                true;

            const fraza =
                String(
                    szukaj.value ||
                    ""
                ).trim();

            const miejscowosc =
                String(
                    miasto.value ||
                    ""
                ).trim();

            pokazMatchKomunikat(
                ""
            );

            if (
                wybraneKategorie.length &&
                !miejscowosc
            ) {
                pokazMatchKomunikat(
                    "Wybierz miejscowość, aby policzyć Perfect Match."
                );
            }

            try {
                const wynik =
                    await klient.rpc(
                        "pobierz_publiczne_agencje",
                        {
                            p_miejscowosc:
                                miejscowosc ||
                                null,

                            p_szukaj:
                                fraza ||
                                null
                        }
                    );

                if (
                    wynik.error
                ) {
                    throw wynik.error;
                }

                let listaAgencji =
                    Array.isArray(
                        wynik.data
                    )
                        ? wynik.data
                        : [];

                if (
                    miejscowosc &&
                    wybraneKategorie.length
                ) {
                    const wynikMatch =
                        await klient.rpc(
                            "pobierz_publiczny_match_agencji",
                            {
                                p_miejscowosc:
                                    miejscowosc,

                                p_kategorie:
                                    wybraneKategorie
                            }
                        );

                    if (
                        wynikMatch.error
                    ) {
                        throw wynikMatch.error;
                    }

                    const mapaMatch =
                        new Map(
                            (
                                wynikMatch.data ||
                                []
                            ).map(
                                element => [
                                    element.id_agencji,
                                    element
                                ]
                            )
                        );

                    listaAgencji =
                        listaAgencji
                            .map(
                                agencja => {
                                    const match =
                                        mapaMatch.get(
                                            agencja.id
                                        );

                                    return {
                                        ...agencja,

                                        wynikMatch:
                                            match
                                                ? Number(
                                                    match.wynik_match
                                                )
                                                : 0,

                                        liczbaKryteriowMatch:
                                            match
                                                ? Number(
                                                    match.liczba_kryteriow
                                                )
                                                : wybraneKategorie.length
                                    };
                                }
                            )
                            .sort(
                                (
                                    pierwsza,
                                    druga
                                ) =>
                                    druga.wynikMatch -
                                    pierwsza.wynikMatch
                            );
                }

                aktualizujAdres();

                renderuj(
                    listaAgencji
                );
            } catch (error) {
                console.error(
                    "Błąd pobierania agencji:",
                    error
                );

                grid.hidden = true;
                pusty.hidden = true;
                blad.hidden = false;

                liczba.textContent =
                    "";
            } finally {
                loader.hidden = true;

                przycisk.disabled =
                    false;
            }
        }

        async function pobierzMiasta() {
            try {
                const odpowiedz =
                    await fetch(
                        "dane/miejscowosci_polska.json?v=teryt-2026"
                    );

                if (
                    !odpowiedz.ok
                ) {
                    return;
                }

                const dane =
                    await odpowiedz.json();

                if (
                    !Array.isArray(
                        dane
                    )
                ) {
                    return;
                }

                const nazwy =
                    dane
                        .map(
                            element => {
                                if (
                                    typeof element ===
                                    "string"
                                ) {
                                    return element;
                                }

                                if (
                                    !element ||
                                    typeof element !==
                                    "object"
                                ) {
                                    return "";
                                }

                                return (
                                    element.nazwa ||
                                    element.miejscowosc ||
                                    element.name ||
                                    element.city ||
                                    ""
                                );
                            }
                        )
                        .map(
                            wartosc =>
                                String(
                                    wartosc ||
                                    ""
                                ).trim()
                        )
                        .filter(Boolean);

                const unikalne =
                    Array.from(
                        new Set(
                            nazwy
                        )
                    );

                const fragment =
                    document.createDocumentFragment();

                unikalne.forEach(
                    nazwa => {
                        const opcja =
                            document.createElement(
                                "option"
                            );

                        opcja.value =
                            nazwa;

                        fragment.appendChild(
                            opcja
                        );
                    }
                );

                listaMiast.replaceChildren(
                    fragment
                );
            } catch (error) {
                console.warn(
                    "Nie udało się pobrać miejscowości.",
                    error
                );
            }
        }

        function pobierzFiltryZAdresu() {
            const parametry =
                new URLSearchParams(
                    window.location.search
                );

            const miejscowosc =
                String(
                    parametry.get(
                        "miejscowosc"
                    ) ||
                    ""
                ).trim();

            const fraza =
                String(
                    parametry.get(
                        "szukaj"
                    ) ||
                    ""
                ).trim();

            const matchRaw =
                String(
                    parametry.get(
                        "match"
                    ) ||
                    parametry.get(
                        "kategorie"
                    ) ||
                    ""
                );

            const match =
                Array.from(
                    new Set(
                        matchRaw
                            .split(",")
                            .map(
                                wartosc =>
                                    wartosc
                                        .trim()
                                        .toUpperCase()
                            )
                            .filter(
                                wartosc =>
                                    /^K(0[1-9]|1[0-2])$/.test(
                                        wartosc
                                    )
                            )
                    )
                ).slice(
                    0,
                    3
                );

            if (miejscowosc) {
                miasto.value =
                    miejscowosc;
            }

            if (fraza) {
                szukaj.value =
                    fraza;
            }

            wybraneKategorie =
                match;

            aktualizujMatchLicznik();
        }

        przycisk.addEventListener(
            "click",
            pobierzAgencje
        );

        if (matchWyczysc) {
            matchWyczysc.addEventListener(
                "click",
                () => {
                    wybraneKategorie = [];

                    pokazMatchKomunikat(
                        ""
                    );

                    renderujKategorieMatch();
                    aktualizujMatchLicznik();
                    pobierzAgencje();
                }
            );
        }

        szukaj.addEventListener(
            "keydown",
            event => {
                if (
                    event.key !==
                    "Enter"
                ) {
                    return;
                }

                event.preventDefault();

                pobierzAgencje();
            }
        );

        miasto.addEventListener(
            "keydown",
            event => {
                if (
                    event.key !==
                    "Enter"
                ) {
                    return;
                }

                event.preventDefault();

                pobierzAgencje();
            }
        );

        pobierzFiltryZAdresu();

        await Promise.all([
            pobierzMiasta(),
            pobierzKategorieMatch()
        ]);

        await pobierzAgencje();
    }
);