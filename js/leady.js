document.addEventListener("DOMContentLoaded", async () => {
    const klient = window.klientSupabase;

    const tabela = document.getElementById(
        "leady-tabela-body"
    );

    const pustyStan = document.getElementById(
        "leady-pusty"
    );

    const filtrStatus = document.getElementById(
        "leady-status"
    );

    const filtrMiejscowosc = document.getElementById(
        "leady-miejscowosc"
    );

    const saldoWidoku = document.getElementById(
        "leady-saldo"
    );

    const saldoTopbar = document.getElementById(
        "topbar-saldo"
    );

    const komunikat = document.getElementById(
        "leady-komunikat"
    );

    if (
        !klient ||
        !tabela ||
        !pustyStan
    ) {
        return;
    }

    let wszystkieLeady = [];
    let aktualneIdAgencji = null;
    let licznikTimer = null;

    function pokazKomunikat(tresc, typ) {
        if (!komunikat) {
            return;
        }

        komunikat.hidden = false;
        komunikat.textContent = tresc;

        if (typ === "sukces") {
            komunikat.className =
                "leady-komunikat sukces";

            return;
        }

        if (typ === "blad") {
            komunikat.className =
                "leady-komunikat blad";

            return;
        }

        komunikat.className =
            "leady-komunikat info";
    }

    function ukryjKomunikat() {
        if (komunikat) {
            komunikat.hidden = true;
        }
    }

    function formatujDate(wartosc) {
        if (!wartosc) {
            return "";
        }

        return new Intl.DateTimeFormat(
            "pl-PL",
            {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit"
            }
        ).format(
            new Date(wartosc)
        );
    }

    function nazwaTypu(typ) {
        const nazwy = {
            mieszkanie: "Mieszkanie",
            dom: "Dom",
            dzialka: "Działka",
            apartment: "Mieszkanie",
            house: "Dom",
            plot: "Działka"
        };

        return (
            nazwy[typ] ||
            typ ||
            "Nieruchomość"
        );
    }

    function pobierzStatusWidoczny(lead) {
        if (lead.status === "returned") {
            return "returned";
        }

        if (lead.status === "unlocked") {
            return "unlocked";
        }

        if (lead.status === "archived") {
            return "archived";
        }

        if (
            lead.status === "new" &&
            lead.wazny_do
        ) {
            const koniec =
                new Date(
                    lead.wazny_do
                ).getTime();

            if (
                Number.isFinite(koniec) &&
                koniec <= Date.now()
            ) {
                return "expired";
            }
        }

        return "new";
    }

    function formatujPozostalyCzas(waznyDo) {
        const koniec =
            new Date(waznyDo).getTime();

        if (!Number.isFinite(koniec)) {
            return "Brak terminu";
        }

        const pozostalo =
            Math.max(
                0,
                koniec - Date.now()
            );

        const sekundy =
            Math.floor(
                pozostalo / 1000
            );

        const godziny =
            Math.floor(
                sekundy / 3600
            );

        const minuty =
            Math.floor(
                (sekundy % 3600) / 60
            );

        const sekundyReszta =
            sekundy % 60;

        const pad = (wartosc) =>
            String(wartosc).padStart(2, "0");

        return (
            pad(godziny) +
            ":" +
            pad(minuty) +
            ":" +
            pad(sekundyReszta)
        );
    }

    function aktualizujLiczniki() {
        const liczniki =
            document.querySelectorAll(
                "[data-lead-wazny-do]"
            );

        liczniki.forEach((element) => {
            const waznyDo =
                element.dataset.leadWaznyDo;

            const koniec =
                new Date(waznyDo).getTime();

            if (!Number.isFinite(koniec)) {
                element.textContent =
                    "Brak terminu";
                return;
            }

            const wygasl =
                koniec <= Date.now();

            element.textContent =
                wygasl
                    ? "Czas minął"
                    : "Pozostało " +
                      formatujPozostalyCzas(
                          waznyDo
                      );

            element.classList.toggle(
                "wygasl",
                wygasl
            );

            const akcje =
                element.closest(
                    ".lead-akcje"
                );

            if (
                wygasl &&
                akcje
            ) {
                akcje
                    .querySelectorAll(
                        "button"
                    )
                    .forEach((przycisk) => {
                        przycisk.disabled = true;
                    });
            }
        });
    }

    function uruchomLiczniki() {
        if (licznikTimer) {
            window.clearInterval(
                licznikTimer
            );
        }

        aktualizujLiczniki();

        if (window.LeadZrodlo) {
            window.LeadZrodlo.odswiezWszystkieSla();
        }

        licznikTimer =
            window.setInterval(
                () => {
                    aktualizujLiczniki();

                    if (window.LeadZrodlo) {
                        window.LeadZrodlo.odswiezWszystkieSla();
                    }
                },
                1000
            );
    }

    function nazwaStatusu(status) {
        const nazwy = {
            new: "Nowy",
            expired: "Wygasł",
            available: "Dostępny",
            unlocked: "Odblokowany",
            returned: "Odrzucony",
            archived: "Archiwalny"
        };

        return (
            nazwy[status] ||
            "Dostępny"
        );
    }

    function utworzTag(tresc) {
        const tag =
            document.createElement("span");

        tag.className = "lead-tag";
        tag.textContent = tresc;

        return tag;
    }

    function utworzDaneKontaktu(
        dane
    ) {
        const kontener =
            document.createElement("div");

        kontener.className =
            "lead-kontakt-karta";

        const tytul =
            document.createElement("strong");

        tytul.className =
            "lead-kontakt-tytul";

        tytul.textContent =
            "Dane kontaktowe klienta";

        const pola =
            document.createElement("div");

        pola.className =
            "lead-kontakt-pola";

        const danePol = [
            {
                etykieta: "Imię i nazwisko",
                wartosc:
                    dane.imie_nazwisko
            },
            {
                etykieta: "Telefon",
                wartosc:
                    dane.telefon_klienta
            },
            {
                etykieta: "E mail",
                wartosc:
                    dane.email_klienta
            }
        ];

        danePol.forEach((pole) => {
            const element =
                document.createElement("div");

            element.className =
                "lead-kontakt-pole";

            const etykieta =
                document.createElement("span");

            etykieta.textContent =
                pole.etykieta;

            const wartosc =
                document.createElement("strong");

            wartosc.textContent =
                pole.wartosc ||
                "Brak danych";

            element.append(
                etykieta,
                wartosc
            );

            pola.appendChild(element);
        });

        kontener.append(
            tytul,
            pola
        );

        // Wiadomość z formularza na wizytówce (lead Bezpośredni).
        if (dane.wiadomosc_klienta) {
            const wiadomosc =
                document.createElement("div");

            wiadomosc.className =
                "lead-kontakt-pole lead-kontakt-wiadomosc";

            const etykieta =
                document.createElement("span");

            etykieta.textContent =
                "Wiadomość od klienta";

            const tresc =
                document.createElement("p");

            tresc.textContent =
                dane.wiadomosc_klienta;

            wiadomosc.append(etykieta, tresc);
            kontener.appendChild(wiadomosc);
        }

        return kontener;
    }

    async function pobierzKontakt(
        idLeada,
        kontener
    ) {
        kontener.hidden = false;
        kontener.innerHTML = "";

        const ladowanie =
            document.createElement("span");

        ladowanie.className =
            "lead-kontakt-ladowanie";

        ladowanie.textContent =
            "Pobieranie danych kontaktowych...";

        kontener.appendChild(
            ladowanie
        );

        const wynik =
            await klient.rpc(
                "pobierz_kontakt_leada",
                {
                    p_id_leada: idLeada
                }
            );

        if (wynik.error) {
            kontener.innerHTML = "";

            const blad =
                document.createElement("span");

            blad.className =
                "lead-kontakt-blad";

            blad.textContent =
                "Nie udało się pobrać kontaktu.";

            kontener.appendChild(blad);

            return;
        }

        const dane =
            Array.isArray(wynik.data)
                ? wynik.data[0]
                : wynik.data;

        if (!dane) {
            kontener.innerHTML = "";

            const brak =
                document.createElement("span");

            brak.className =
                "lead-kontakt-blad";

            brak.textContent =
                "Kontakt nie jest odblokowany.";

            kontener.appendChild(brak);

            return;
        }

        kontener.innerHTML = "";

        kontener.appendChild(
            utworzDaneKontaktu(dane)
        );
    }

    async function odblokujKontakt(
        lead,
        przycisk
    ) {
        ukryjKomunikat();

        const poprzedniTekst =
            przycisk.textContent;

        przycisk.disabled = true;

        przycisk.textContent =
            "Odblokowywanie...";

        try {
            const wynik =
                await klient.rpc(
                    "odblokuj_lead",
                    {
                        p_id_leada:
                            lead.id_leada
                    }
                );

            if (wynik.error) {
                throw wynik.error;
            }

            const dane =
                Array.isArray(wynik.data)
                    ? wynik.data[0]
                    : wynik.data;

            if (!dane) {
                throw new Error(
                    "Brak odpowiedzi serwera."
                );
            }

            if (
                dane.wynik ===
                "brak_srodkow"
            ) {
                pokazKomunikat(
                    "Nie masz wystarczającej liczby LeadCoin. Doładuj portfel, aby odkryć kontakt.",
                    "blad"
                );

                return;
            }

            if (
                dane.wynik ===
                "odblokowany"
            ) {
                pokazKomunikat(
                    "Kontakt został odblokowany za 1 LeadCoin.",
                    "sukces"
                );
            }

            if (
                dane.wynik ===
                "juz_odblokowany"
            ) {
                pokazKomunikat(
                    "Ten kontakt był już wcześniej odblokowany. Nie pobrano kolejnego LeadCoin.",
                    "info"
                );
            }

            if (saldoWidoku) {
                saldoWidoku.textContent =
                    dane.saldo_po_operacji;
            }

            if (saldoTopbar) {
                saldoTopbar.textContent =
                    dane.saldo_po_operacji;
            }

            await pobierzLeady();
        } catch (error) {
            console.error(
                "Błąd odblokowania kontaktu:",
                error
            );

            pokazKomunikat(
                "Nie udało się odblokować kontaktu. Spróbuj ponownie.",
                "blad"
            );
        } finally {
            przycisk.disabled = false;

            przycisk.textContent =
                poprzedniTekst;
        }
    }

    async function odrzucLead(
        lead,
        przyciskOdrzuc,
        przyciskOdkryj
    ) {
        ukryjKomunikat();

        przyciskOdrzuc.disabled = true;

        if (przyciskOdkryj) {
            przyciskOdkryj.disabled = true;
        }

        const poprzedniTekst =
            przyciskOdrzuc.textContent;

        przyciskOdrzuc.textContent =
            "Odrzucanie...";

        try {
            const wynik =
                await klient.rpc(
                    "odrzuc_lead",
                    {
                        p_lead_id:
                            lead.id_leada
                    }
                );

            if (wynik.error) {
                throw wynik.error;
            }

            const dane =
                wynik.data || {};

            if (dane.wynik === "zwrocony") {
                pokazKomunikat(
                    "Lead został odrzucony.",
                    "info"
                );
            } else if (
                dane.wynik ===
                "brak_kolejnej_agencji"
            ) {
                pokazKomunikat(
                    "Lead został odrzucony. Obecnie nie ma kolejnej pasującej agencji.",
                    "info"
                );
            } else {
                pokazKomunikat(
                    "Lead został odrzucony i przekazany dalej.",
                    "sukces"
                );
            }

            await pobierzLeady();
        } catch (error) {
            console.error(
                "Błąd odrzucania leada:",
                error
            );

            pokazKomunikat(
                "Nie udało się odrzucić leada. Spróbuj ponownie.",
                "blad"
            );

            przyciskOdrzuc.disabled = false;

            if (przyciskOdkryj) {
                przyciskOdkryj.disabled = false;
            }
        } finally {
            przyciskOdrzuc.textContent =
                poprzedniTekst;
        }
    }

    // Tura 3: badge źródła + priorytety sprzedającego (bez kodów K01–K12).
    function renderujZrodlo(komorka, lead) {
        const narzedzia = window.LeadZrodlo;

        if (!narzedzia) {
            return;
        }

        const badge =
            narzedzia.utworzBadge(lead);

        if (badge) {
            komorka.appendChild(badge);
        }

        const priorytety =
            narzedzia.utworzPriorytety(
                lead.kryteria_match
            );

        if (priorytety) {
            komorka.appendChild(priorytety);
        }
    }

    // Tura 3: SLA dla leada w statusie ASSIGNED.
    function renderujAkcjeSla(kontener, lead) {
        const sla =
            window.LeadZrodlo.utworzSla(
                lead.sla_deadline
            );

        const przyciski =
            document.createElement("div");

        przyciski.className =
            "lead-sla-akcje";

        const akceptuj =
            document.createElement("button");

        akceptuj.type = "button";
        akceptuj.className =
            "ds-btn ds-btn-primary";
        akceptuj.textContent =
            "Akceptuj i odbierz";

        const odrzuc =
            document.createElement("button");

        odrzuc.type = "button";
        odrzuc.className =
            "ds-btn ds-btn-secondary";
        odrzuc.textContent = "Odrzuć";

        function pokazPrzyciski() {
            przyciski.replaceChildren(
                akceptuj,
                odrzuc
            );
        }

        // Krótkie potwierdzenie w miejscu, bez okna przeglądarki.
        function pokazPotwierdzenie() {
            const pytanie =
                document.createElement("span");

            pytanie.className =
                "lead-odrzuc-pytanie";
            pytanie.textContent =
                "Na pewno odrzucić?";

            const tak =
                document.createElement("button");

            tak.type = "button";
            tak.className =
                "ds-btn ds-btn-secondary";
            tak.textContent = "Tak, odrzuć";

            const anuluj =
                document.createElement("button");

            anuluj.type = "button";
            anuluj.className =
                "ds-btn ds-btn-ghost";
            anuluj.textContent = "Anuluj";

            tak.addEventListener("click", () => {
                anuluj.disabled = true;
                odrzucLead(lead, tak, null);
            });

            anuluj.addEventListener(
                "click",
                pokazPrzyciski
            );

            przyciski.replaceChildren(
                pytanie,
                tak,
                anuluj
            );
        }

        akceptuj.addEventListener("click", () => {
            akceptujLead(lead, akceptuj, odrzuc);
        });

        odrzuc.addEventListener(
            "click",
            pokazPotwierdzenie
        );

        pokazPrzyciski();

        kontener.append(sla, przyciski);
    }

    async function akceptujLead(
        lead,
        przycisk,
        przyciskOdrzuc
    ) {
        ukryjKomunikat();

        przycisk.disabled = true;
        przyciskOdrzuc.disabled = true;

        const poprzedniTekst =
            przycisk.textContent;

        przycisk.textContent =
            "Akceptowanie...";

        try {
            const wynik =
                await klient.rpc(
                    "akceptuj_lead",
                    {
                        p_lead_id:
                            lead.id_leada
                    }
                );

            if (wynik.error) {
                throw wynik.error;
            }

            const dane =
                Array.isArray(wynik.data)
                    ? wynik.data[0]
                    : wynik.data;

            if (!dane) {
                throw new Error(
                    "Brak odpowiedzi serwera."
                );
            }

            if (dane.wynik === "brak_srodkow") {
                pokazKomunikat(
                    "Nie masz wystarczającej liczby LeadCoin. Doładuj portfel, aby zaakceptować lead.",
                    "blad"
                );
                return;
            }

            pokazKomunikat(
                dane.wynik === "zaakceptowany"
                    ? "Lead zaakceptowany. Dane kontaktowe klienta są poniżej."
                    : "Ten lead był już zaakceptowany.",
                "sukces"
            );

            if (dane.saldo_po_operacji !== null && dane.saldo_po_operacji !== undefined) {
                ustawSaldo(dane.saldo_po_operacji);
            }

            await pobierzLeady();
        } catch (error) {
            console.error(
                "Błąd akceptacji leada:",
                error
            );

            pokazKomunikat(
                "Nie udało się zaakceptować leada. Spróbuj ponownie.",
                "blad"
            );
        } finally {
            przycisk.disabled = false;
            przyciskOdrzuc.disabled = false;
            przycisk.textContent =
                poprzedniTekst;
        }
    }

    function ustawSaldo(wartosc) {
        if (saldoWidoku) {
            saldoWidoku.textContent = wartosc;
        }

        if (saldoTopbar) {
            saldoTopbar.textContent = wartosc;
        }

        const baner =
            document.getElementById(
                "leady-baner-saldo"
            );

        if (baner) {
            baner.hidden =
                Number(wartosc) > 0;
        }
    }

    function pobierzWynikMatch(lead) {
        const wartosc =
            Number(
                lead.wynik_match
            );

        if (!Number.isFinite(wartosc)) {
            return null;
        }

        return Math.max(
            0,
            Math.min(
                100,
                wartosc
            )
        );
    }

    function klasaWynikuMatch(wynik) {
        if (wynik >= 85) {
            return "bardzo-wysoki";
        }

        if (wynik >= 70) {
            return "wysoki";
        }

        if (wynik >= 50) {
            return "sredni";
        }

        return "niski";
    }

    function renderujLeady(leady) {
        tabela.innerHTML = "";

        pustyStan.hidden =
            leady.length !== 0;

        leady.forEach((lead) => {
            const wiersz =
                document.createElement("tr");

            const data =
                document.createElement("td");

            data.textContent =
                formatujDate(
                    lead.data_dopasowania
                );

            const lokalizacja =
                document.createElement("td");

            const lokalizacjaNazwa =
                document.createElement(
                    "strong"
                );

            lokalizacjaNazwa.textContent =
                lead.miejscowosc ||
                "Brak miejscowości";

            lokalizacja.appendChild(
                lokalizacjaNazwa
            );

            const nieruchomosc =
                document.createElement("td");

            const nieruchomoscTyp =
                document.createElement(
                    "strong"
                );

            nieruchomoscTyp.textContent =
                nazwaTypu(
                    lead.typ_nieruchomosci
                );

            const parametry =
                document.createElement("div");

            parametry.className =
                "lead-parametry";

            if (lead.metraz_m2) {
                parametry.appendChild(
                    utworzTag(
                        `${lead.metraz_m2} m²`
                    )
                );
            }

            if (lead.liczba_pokoi) {
                parametry.appendChild(
                    utworzTag(
                        `${lead.liczba_pokoi} pok.`
                    )
                );
            }

            nieruchomosc.append(
                nieruchomoscTyp,
                parametry
            );

            const dopasowanie =
                document.createElement("td");

            const wynikMatch =
                pobierzWynikMatch(
                    lead
                );

            if (lead.lead_category) {
                renderujZrodlo(
                    dopasowanie,
                    lead
                );
            } else if (wynikMatch !== null) {
                const matchKarta =
                    document.createElement("div");

                matchKarta.className =
                    "lead-perfect-match";

                const matchGora =
                    document.createElement("div");

                matchGora.className =
                    "lead-perfect-match-gora";

                const matchWynik =
                    document.createElement("strong");

                matchWynik.className =
                    "lead-perfect-match-wynik";

                matchWynik.textContent =
                    `${wynikMatch.toFixed(0)}%`;

                const matchEtykieta =
                    document.createElement("span");

                matchEtykieta.className =
                    "lead-perfect-match-etykieta";

                matchEtykieta.textContent =
                    "Perfect Match";

                matchGora.append(
                    matchWynik,
                    matchEtykieta
                );

                const pasek =
                    document.createElement("div");

                pasek.className =
                    "lead-perfect-match-pasek";

                const pasekWypelnienie =
                    document.createElement("span");

                pasekWypelnienie.className =
                    `lead-perfect-match-wypelnienie ${klasaWynikuMatch(wynikMatch)}`;

                pasekWypelnienie.style.width =
                    `${wynikMatch}%`;

                pasek.appendChild(
                    pasekWypelnienie
                );

                const szczegoly =
                    document.createElement("div");

                szczegoly.className =
                    "lead-perfect-match-szczegoly";

                const liczbaKryteriow =
                    Number(
                        lead.liczba_kryteriow_match
                    );

                if (
                    Number.isFinite(
                        liczbaKryteriow
                    ) &&
                    liczbaKryteriow > 0
                ) {
                    const opisKryteriow =
                        document.createElement("span");

                    opisKryteriow.textContent =
                        `${liczbaKryteriow} kryteria`;

                    szczegoly.appendChild(
                        opisKryteriow
                    );
                }

                const kryteria =
                    Array.isArray(
                        lead.kryteria_match
                    )
                        ? lead.kryteria_match
                        : [];

                if (kryteria.length) {
                    const tagi =
                        document.createElement("div");

                    tagi.className =
                        "lead-dopasowanie-tagi";

                    kryteria.forEach(
                        (kryterium) => {
                            tagi.appendChild(
                                utworzTag(
                                    kryterium
                                )
                            );
                        }
                    );

                    szczegoly.appendChild(
                        tagi
                    );
                }

                matchKarta.append(
                    matchGora,
                    pasek,
                    szczegoly
                );

                dopasowanie.appendChild(
                    matchKarta
                );
            } else {
                const liczbaDopasowania =
                    document.createElement(
                        "strong"
                    );

                liczbaDopasowania.className =
                    "lead-dopasowanie-liczba";

                liczbaDopasowania.textContent =
                    `${lead.liczba_dopasowanych_uslug} wspólnych`;

                const tagi =
                    document.createElement("div");

                tagi.className =
                    "lead-dopasowanie-tagi";

                const uslugi =
                    Array.isArray(
                        lead.wspolne_uslugi
                    )
                        ? lead.wspolne_uslugi
                        : [];

                uslugi.forEach((usluga) => {
                    tagi.appendChild(
                        utworzTag(
                            usluga
                        )
                    );
                });

                dopasowanie.append(
                    liczbaDopasowania,
                    tagi
                );
            }

            const status =
                document.createElement("td");

            const statusElement =
                document.createElement(
                    "span"
                );

            const statusWidoczny =
                pobierzStatusWidoczny(
                    lead
                );

            statusElement.className =
                `lead-status lead-status-${statusWidoczny}`;

            statusElement.textContent =
                nazwaStatusu(
                    statusWidoczny
                );

            status.appendChild(
                statusElement
            );

            const akcja =
                document.createElement("td");

            const akcjeKontener =
                document.createElement("div");

            akcjeKontener.className =
                "lead-akcje";

            const przycisk =
                document.createElement(
                    "button"
                );

            przycisk.type = "button";
            przycisk.className =
                "lead-odkryj";

            przycisk.dataset.idLeada =
                lead.id_leada;

            przycisk.dataset.idDopasowania =
                lead.id_dopasowania;

            if (
                lead.sla_deadline &&
                lead.status === "new"
            ) {
                renderujAkcjeSla(
                    akcjeKontener,
                    lead
                );
            } else if (lead.status === "returned") {
                const info =
                    document.createElement("span");

                info.className = "lead-odrzuc-pytanie";
                info.textContent =
                    "Lead odrzucony przez Twoje biuro";

                akcjeKontener.appendChild(info);
            } else if (
                lead.status ===
                "unlocked"
            ) {
                przycisk.textContent =
                    "Kontakt odkryty";

                przycisk.disabled = true;

                akcjeKontener.appendChild(
                    przycisk
                );
            } else {
                const licznik =
                    document.createElement(
                        "div"
                    );

                licznik.className =
                    "lead-czas";

                if (lead.wazny_do) {
                    licznik.dataset.leadWaznyDo =
                        lead.wazny_do;

                    licznik.textContent =
                        "Pozostało " +
                        formatujPozostalyCzas(
                            lead.wazny_do
                        );
                } else {
                    licznik.textContent =
                        "Brak terminu";
                }

                przycisk.textContent =
                    "Odkryj za 1 LC";

                const przyciskOdrzuc =
                    document.createElement(
                        "button"
                    );

                przyciskOdrzuc.type =
                    "button";

                przyciskOdrzuc.className =
                    "lead-odrzuc";

                przyciskOdrzuc.textContent =
                    "Odrzuć lead";

                const wygasl =
                    lead.wazny_do &&
                    new Date(
                        lead.wazny_do
                    ).getTime() <= Date.now();

                if (wygasl) {
                    przycisk.disabled = true;
                    przyciskOdrzuc.disabled = true;
                } else {
                    przycisk.addEventListener(
                        "click",
                        () => {
                            odblokujKontakt(
                                lead,
                                przycisk
                            );
                        }
                    );

                    przyciskOdrzuc.addEventListener(
                        "click",
                        () => {
                            odrzucLead(
                                lead,
                                przyciskOdrzuc,
                                przycisk
                            );
                        }
                    );
                }

                const przyciski =
                    document.createElement(
                        "div"
                    );

                przyciski.className =
                    "lead-akcje-przyciski";

                przyciski.append(
                    przycisk,
                    przyciskOdrzuc
                );

                akcjeKontener.append(
                    licznik,
                    przyciski
                );
            }

            akcja.appendChild(
                akcjeKontener
            );

            wiersz.append(
                data,
                lokalizacja,
                nieruchomosc,
                dopasowanie,
                status,
                akcja
            );

            tabela.appendChild(
                wiersz
            );

            const kontaktWiersz =
                document.createElement("tr");

            kontaktWiersz.className =
                "lead-kontakt-wiersz";

            const kontaktKomorka =
                document.createElement("td");

            kontaktKomorka.colSpan = 6;

            const kontaktKontener =
                document.createElement("div");

            kontaktKontener.className =
                "lead-kontakt-kontener";

            kontaktKontener.hidden = true;

            kontaktKomorka.appendChild(
                kontaktKontener
            );

            kontaktWiersz.appendChild(
                kontaktKomorka
            );

            tabela.appendChild(
                kontaktWiersz
            );

            if (
                lead.status ===
                "unlocked"
            ) {
                pobierzKontakt(
                    lead.id_leada,
                    kontaktKontener
                ).catch((error) => {
                    console.error(
                        "Błąd pobierania kontaktu:",
                        error
                    );
                });
            }
        });

        uruchomLiczniki();
    }

    function zastosujFiltry() {
        const status =
            filtrStatus
                ? filtrStatus.value
                : "wszystkie";

        const miejscowosc =
            filtrMiejscowosc
                ? filtrMiejscowosc.value
                    .trim()
                    .toLocaleLowerCase(
                        "pl"
                    )
                : "";

        const filtrowane =
            wszystkieLeady.filter(
                (lead) => {
                    let statusPasuje = true;

                    const statusWidoczny =
                        pobierzStatusWidoczny(
                            lead
                        );

                    if (status === "nowe") {
                        statusPasuje =
                            statusWidoczny ===
                            "new";
                    }

                    if (
                        status ===
                        "dostepne"
                    ) {
                        statusPasuje =
                            statusWidoczny ===
                            "available";
                    }

                    if (
                        status ===
                        "odblokowane"
                    ) {
                        statusPasuje =
                            statusWidoczny ===
                            "unlocked";
                    }

                    const miasto =
                        String(
                            lead.miejscowosc ||
                            ""
                        ).toLocaleLowerCase(
                            "pl"
                        );

                    const miastoPasuje =
                        !miejscowosc ||
                        miasto.includes(
                            miejscowosc
                        );

                    return (
                        statusPasuje &&
                        miastoPasuje
                    );
                }
            );

        renderujLeady(
            filtrowane
        );
    }

    async function pobierzSaldo(
        idAgencji
    ) {
        const wynik =
            await klient
                .from(
                    "portfele_leadcoin"
                )
                .select("saldo")
                .eq(
                    "id_agencji",
                    idAgencji
                )
                .single();

        if (
            !wynik.error &&
            wynik.data
        ) {
            ustawSaldo(
                wynik.data.saldo
            );
        }
    }

    async function pobierzAgencje() {
        const wynikSesji =
            await klient.auth.getSession();

        if (
            wynikSesji.error ||
            !wynikSesji.data.session
        ) {
            return null;
        }

        const idUzytkownika =
            wynikSesji
                .data
                .session
                .user
                .id;

        const wynik =
            await klient
                .from("agencje")
                .select("id")
                .eq(
                    "id_wlasciciela",
                    idUzytkownika
                )
                .single();

        if (
            wynik.error ||
            !wynik.data
        ) {
            throw wynik.error;
        }

        return wynik.data;
    }

    async function pobierzLeady() {
        const wynik =
            await klient.rpc(
                "pobierz_leady_agencji"
            );

        if (wynik.error) {
            throw wynik.error;
        }

        wszystkieLeady =
            wynik.data || [];

        zastosujFiltry();
    }

    if (filtrStatus) {
        filtrStatus.addEventListener(
            "change",
            zastosujFiltry
        );
    }

    if (filtrMiejscowosc) {
        filtrMiejscowosc.addEventListener(
            "input",
            zastosujFiltry
        );
    }

    try {
        const agencja =
            await pobierzAgencje();

        if (!agencja) {
            return;
        }

        aktualneIdAgencji =
            agencja.id;

        await Promise.all([
            pobierzSaldo(
                aktualneIdAgencji
            ),
            pobierzLeady()
        ]);
    } catch (error) {
        console.error(
            "Błąd ładowania leadów:",
            error
        );

        pokazKomunikat(
            "Nie udało się załadować leadów.",
            "blad"
        );
    }
});