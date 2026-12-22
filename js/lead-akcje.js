// Wspólne dla Pulpitu, Moich Leadów i Giełdy: blok danych kontaktowych
// (zblurowany albo odblokowany) oraz przyciski „Odblokuj” i „Odrzuć”.
// Prawdziwych danych nie ma w odpowiedzi bazy przed odblokowaniem,
// pod blurem są stałe zaślepki.
(function () {
    const POLA = [
        { klucz: "imie", etykieta: "Imię", zaslepka: "Imię klienta" },
        { klucz: "telefon", etykieta: "Telefon", zaslepka: "000 000 000", link: "tel:" },
        { klucz: "email", etykieta: "E-mail", zaslepka: "klient@email.pl", link: "mailto:" },
        { klucz: "adres", etykieta: "Dokładny adres", zaslepka: "ul. Ulica 00/00" }
    ];

    const KLODKA =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
        '<rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" stroke-width="2"/>' +
        '<path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" stroke-width="2"/></svg>';

    function element(tag, klasa, tresc) {
        const el = document.createElement(tag);

        if (klasa) {
            el.className = klasa;
        }

        if (tresc !== undefined) {
            el.textContent = tresc;
        }

        return el;
    }

    function przycisk(tresc, wariant) {
        const el = element("button", `ds-btn ds-btn-${wariant}`, tresc);
        el.type = "button";
        return el;
    }

    // "Opole · 53 m²"
    function tytulLeada(lead) {
        const miasto = lead.miejscowosc || "Brak miejscowości";

        return lead.metraz_m2
            ? `${miasto} · ${Number(lead.metraz_m2).toLocaleString("pl-PL")} m²`
            : miasto;
    }

    function utworzPole(pole, dane) {
        const kontener = element("div", "lead-kontakt-pole");
        kontener.appendChild(element("span", "", pole.etykieta));

        if (!dane) {
            const ukryte = element("strong", "lead-blur", pole.zaslepka);
            ukryte.setAttribute("aria-hidden", "true");
            kontener.append(ukryte, element("span", "lead-tylko-czytnik", "ukryte"));
            return kontener;
        }

        const wartosc = element("strong");

        if (dane[pole.klucz] && pole.link) {
            const link = element("a", "", dane[pole.klucz]);
            const adres = String(dane[pole.klucz]).trim();

            link.href = pole.link + (
                pole.link === "tel:" ? adres.replace(/[^+\d]/g, "") : adres
            );
            wartosc.appendChild(link);
        } else {
            wartosc.textContent = dane[pole.klucz] || "Nie podano";
        }

        kontener.appendChild(wartosc);
        return kontener;
    }

    // dane = null: zaślepki z blurem i kłódką.
    function utworzBlokKontaktu(dane) {
        const karta = element(
            "div",
            dane ? "lead-kontakt-karta" : "lead-kontakt-karta lead-kontakt-zablokowany"
        );
        const tytul = element("strong", "lead-kontakt-tytul");

        if (!dane) {
            tytul.innerHTML = KLODKA;
        }

        tytul.append(
            dane
                ? "Dane kontaktowe klienta"
                : "Dane kontaktowe zobaczysz po odblokowaniu"
        );

        const pola = element("div", "lead-kontakt-pola");
        POLA.forEach((pole) => pola.appendChild(utworzPole(pole, dane)));
        karta.append(tytul, pola);

        if (dane && dane.wiadomosc_klienta) {
            const wiadomosc = element("div", "lead-kontakt-pole lead-kontakt-wiadomosc");
            wiadomosc.append(
                element("span", "", "Wiadomość od klienta"),
                element("p", "", dane.wiadomosc_klienta)
            );
            karta.appendChild(wiadomosc);
        }

        return karta;
    }

    function czyCzekaNaReakcje(lead) {
        return lead.status === "new" && lead.assignment_status === "ASSIGNED";
    }

    async function wywolaj(nazwa, idLeada) {
        const wynik = await window.klientSupabase.rpc(nazwa, { p_lead_id: idLeada });

        if (wynik.error) {
            throw wynik.error;
        }

        const dane = Array.isArray(wynik.data) ? wynik.data[0] : wynik.data;

        if (!dane) {
            throw new Error("Brak odpowiedzi serwera.");
        }

        return dane;
    }

    const BRAK_SRODKOW =
        "Nie masz wystarczającej liczby LeadCoin. Doładuj portfel, aby odblokować kontakt.";

    // Przyciski dla leada ASSIGNED.
    // opcje: komunikat(tresc, typ), saldo(wartosc), odswiez()
    function utworzPrzyciski(lead, opcje) {
        const kontener = element("div", "lead-sla-akcje");
        const odblokuj = przycisk("Odblokuj kontakt za 1 LeadCoin", "primary");
        const odrzuc = przycisk("Odrzuć", "secondary");

        async function wykonaj(nazwa, tekstPracy, aktywny, poSukcesie, tekstBledu) {
            const przyciski = kontener.querySelectorAll("button");
            const tekst = aktywny.textContent;

            przyciski.forEach((p) => { p.disabled = true; });
            aktywny.textContent = tekstPracy;

            try {
                poSukcesie(await wywolaj(nazwa, lead.id_leada));
            } catch (error) {
                console.error(`Błąd ${nazwa}:`, error);
                opcje.komunikat(
                    /nie jest (przypisany|aktywny)/.test(error.message || "")
                        ? "Czas na reakcję minął i lead został przekazany dalej."
                        : tekstBledu,
                    "blad"
                );
            } finally {
                przyciski.forEach((p) => { p.disabled = false; });
                aktywny.textContent = tekst;
            }

            try {
                await opcje.odswiez();
            } catch (error) {
                console.error("Błąd odświeżania leadów:", error);
            }
        }

        odblokuj.addEventListener("click", () => wykonaj(
            "akceptuj_lead",
            "Odblokowywanie...",
            odblokuj,
            (dane) => {
                if (dane.wynik === "brak_srodkow") {
                    opcje.komunikat(BRAK_SRODKOW, "blad");
                    return;
                }

                opcje.komunikat(
                    dane.wynik === "zaakceptowany"
                        ? "Kontakt odblokowany za 1 LeadCoin. Dane klienta są poniżej."
                        : "Ten kontakt był już odblokowany. Nie pobrano kolejnego LeadCoin.",
                    "sukces"
                );
                opcje.saldo(dane.saldo_po_operacji);
            },
            "Nie udało się odblokować kontaktu. Spróbuj ponownie."
        ));

        // Krótkie potwierdzenie w miejscu, bez okna przeglądarki.
        odrzuc.addEventListener("click", () => {
            const tak = przycisk("Tak, odrzuć", "secondary");
            const anuluj = przycisk("Anuluj", "ghost");

            tak.addEventListener("click", () => wykonaj(
                "odrzuc_lead",
                "Odrzucanie...",
                tak,
                (dane) => opcje.komunikat(
                    dane.wynik === "zwrocony"
                        ? "Lead został odrzucony."
                        : "Lead został odrzucony i przekazany dalej.",
                    "info"
                ),
                "Nie udało się odrzucić leada. Spróbuj ponownie."
            ));
            anuluj.addEventListener("click", () => {
                kontener.replaceChildren(odblokuj, odrzuc);
            });

            kontener.replaceChildren(
                element("span", "lead-odrzuc-pytanie", "Na pewno odrzucić?"),
                tak,
                anuluj
            );
        });

        kontener.append(odblokuj, odrzuc);
        return kontener;
    }

    window.LeadAkcje = {
        BRAK_SRODKOW,
        element,
        przycisk,
        tytulLeada,
        utworzBlokKontaktu,
        utworzPrzyciski,
        czyCzekaNaReakcje,
        wywolaj
    };
})();
