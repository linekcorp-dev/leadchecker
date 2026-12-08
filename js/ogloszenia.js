document.addEventListener("DOMContentLoaded", async () => {
    const klient = window.klientSupabase;

    const siatka = document.getElementById(
        "ogloszenia-siatka"
    );

    const pustyStan = document.getElementById(
        "ogloszenia-pusty"
    );

    const licznik = document.getElementById(
        "ogloszenia-licznik"
    );

    const poleUrl = document.getElementById(
        "ogloszenia-url"
    );

    const przyciskImportuj = document.getElementById(
        "ogloszenia-importuj"
    );

    const komunikat = document.getElementById(
        "ogloszenia-komunikat"
    );

    if (
        !klient ||
        !siatka ||
        !pustyStan
    ) {
        return;
    }

    let agencja = null;

    function pokazKomunikat(tresc, typ) {
        komunikat.hidden = false;
        komunikat.textContent = tresc;

        if (typ === "blad") {
            komunikat.style.color = "#b42318";
            komunikat.style.background = "#fef3f2";
            komunikat.style.border = "1px solid #fecdca";
            return;
        }

        komunikat.style.color = "#344054";
        komunikat.style.background = "#f2f4f7";
        komunikat.style.border = "1px solid #d0d5dd";
    }

    function formatujCene(cena) {
        if (
            cena === null ||
            cena === undefined
        ) {
            return "Cena niepodana";
        }

        return new Intl.NumberFormat(
            "pl-PL",
            {
                style: "currency",
                currency: "PLN",
                maximumFractionDigits: 0
            }
        ).format(Number(cena));
    }

    function renderujOgloszenia(ogloszenia) {
        siatka.innerHTML = "";

        licznik.textContent = ogloszenia.length;

        pustyStan.hidden =
            ogloszenia.length !== 0;

        ogloszenia.forEach((ogloszenie) => {
            const karta = document.createElement("article");

            karta.className = "ogloszenie-karta";

            const zdjecie = document.createElement("div");

            zdjecie.className = "ogloszenie-zdjecie";

            if (ogloszenie.url_zdjecia) {
                const obraz = document.createElement("img");

                obraz.src = ogloszenie.url_zdjecia;
                obraz.alt =
                    ogloszenie.tytul ||
                    "Ogłoszenie nieruchomości";

                zdjecie.appendChild(obraz);
            } else {
                const placeholder = document.createElement(
                    "span"
                );

                placeholder.textContent = "Brak zdjęcia";

                zdjecie.appendChild(placeholder);
            }

            const tresc = document.createElement("div");

            tresc.className = "ogloszenie-tresc";

            const status = document.createElement("span");

            status.className = "ogloszenie-status";

            status.textContent =
                ogloszenie.status === "active"
                    ? "Aktywne"
                    : "Nieaktywne";

            const tytul = document.createElement("h3");

            tytul.textContent =
                ogloszenie.tytul ||
                "Ogłoszenie nieruchomości";

            const lokalizacja = document.createElement("p");

            lokalizacja.textContent =
                ogloszenie.miejscowosc ||
                "Brak miejscowości";

            const parametry = document.createElement("div");

            parametry.className = "ogloszenie-parametry";

            const cena = document.createElement("strong");

            cena.textContent = formatujCene(
                ogloszenie.cena_pln
            );

            parametry.appendChild(cena);

            if (ogloszenie.metraz_m2) {
                const metraz = document.createElement("span");

                metraz.textContent =
                    `${ogloszenie.metraz_m2} m²`;

                parametry.appendChild(metraz);
            }

            const akcje = document.createElement("div");

            akcje.className = "ogloszenie-akcje";

            const otworz = document.createElement("a");

            otworz.href = ogloszenie.url_zrodlowy;
            otworz.target = "_blank";
            otworz.rel = "noopener noreferrer";
            otworz.textContent = "Otwórz ogłoszenie";

            const usun = document.createElement("button");

            usun.type = "button";
            usun.textContent = "Usuń";

            usun.addEventListener(
                "click",
                async () => {
                    const wynik = await klient
                        .from("ogloszenia_agencji")
                        .delete()
                        .eq("id", ogloszenie.id);

                    if (wynik.error) {
                        pokazKomunikat(
                            "Nie udało się usunąć ogłoszenia.",
                            "blad"
                        );

                        return;
                    }

                    await pobierzOgloszenia();
                }
            );

            akcje.append(
                otworz,
                usun
            );

            tresc.append(
                status,
                tytul,
                lokalizacja,
                parametry,
                akcje
            );

            karta.append(
                zdjecie,
                tresc
            );

            siatka.appendChild(karta);
        });
    }

    async function pobierzAgencje() {
        const wynikSesji = await klient.auth.getSession();

        if (
            wynikSesji.error ||
            !wynikSesji.data.session
        ) {
            return false;
        }

        const idUzytkownika =
            wynikSesji.data.session.user.id;

        const wynikAgencji = await klient
            .from("agencje")
            .select("id")
            .eq(
                "id_wlasciciela",
                idUzytkownika
            )
            .single();

        if (
            wynikAgencji.error ||
            !wynikAgencji.data
        ) {
            throw wynikAgencji.error;
        }

        agencja = wynikAgencji.data;

        return true;
    }

    async function pobierzOgloszenia() {
        const wynik = await klient
            .from("ogloszenia_agencji")
            .select(
                "id, tytul, cena_pln, metraz_m2, miejscowosc, url_zdjecia, url_zrodlowy, status, utworzono"
            )
            .eq(
                "id_agencji",
                agencja.id
            )
            .order(
                "utworzono",
                {
                    ascending: false
                }
            );

        if (wynik.error) {
            throw wynik.error;
        }

        renderujOgloszenia(wynik.data);
    }

    przyciskImportuj.addEventListener(
        "click",
        () => {
            const url = poleUrl.value.trim();

            if (!url) {
                pokazKomunikat(
                    "Wklej link do ogłoszenia.",
                    "blad"
                );

                return;
            }

            let poprawnyUrl = null;

            try {
                poprawnyUrl = new URL(url);
            } catch (error) {
                pokazKomunikat(
                    "Podaj poprawny adres internetowy.",
                    "blad"
                );

                return;
            }

            if (
                !poprawnyUrl.hostname.includes(
                    "otodom.pl"
                )
            ) {
                pokazKomunikat(
                    "Na tym etapie obsługujemy linki z Otodom.",
                    "blad"
                );

                return;
            }

            pokazKomunikat(
                "Importer Otodom podłączymy w kolejnym etapie.",
                "info"
            );
        }
    );

    try {
        const gotowe = await pobierzAgencje();

        if (!gotowe) {
            return;
        }

        await pobierzOgloszenia();
    } catch (error) {
        console.error(
            "Błąd ładowania ogłoszeń:",
            error
        );

        pokazKomunikat(
            "Nie udało się załadować ogłoszeń.",
            "blad"
        );
    }
});