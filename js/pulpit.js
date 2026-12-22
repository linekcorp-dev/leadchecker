document.addEventListener("DOMContentLoaded", async () => {
    const klient = window.klientSupabase;

    const noweLeady = document.getElementById(
        "statystyka-nowe-leady"
    );

    const odblokowane = document.getElementById(
        "statystyka-odblokowane"
    );

    const saldo = document.getElementById(
        "statystyka-saldo"
    );

    const statystykaProfil = document.getElementById(
        "statystyka-profil"
    );

    const lista = document.getElementById(
        "pulpit-ostatnie-leady"
    );

    const pustyStan = document.getElementById(
        "pulpit-brak-leadow"
    );

    if (
        !klient ||
        !noweLeady ||
        !odblokowane ||
        !saldo ||
        !statystykaProfil ||
        !lista ||
        !pustyStan
    ) {
        return;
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
        ).format(new Date(wartosc));
    }

    function pobierzStatusWidoczny(lead) {
    if (
        lead.status === "returned" ||
        lead.status === "expired"
    ) {
        return lead.status;
    }

    if (lead.status === "unlocked") {
        return "unlocked";
    }

    if (lead.status === "archived") {
        return "archived";
    }

    if (
        lead.status === "new" &&
        lead.dopasowano
    ) {
        const czasDopasowania =
            new Date(
                lead.dopasowano
            ).getTime();

        const wiekLeada =
            Date.now() -
            czasDopasowania;

        if (
            Number.isFinite(
                czasDopasowania
            ) &&
            wiekLeada >=
                24 * 60 * 60 * 1000
        ) {
            return "available";
        }
    }

    return "new";
}

function nazwaStatusu(status) {
    const statusy = {
        new: "Nowy",
        available: "Dostępny",
        unlocked: "Odblokowany",
        archived: "Archiwalny",
        returned: "Odrzucony",
        expired: "Wygasł"
    };

    return (
        statusy[status] ||
        "Dostępny"
    );
}

    function renderujLeady(leady) {
        lista.innerHTML = "";

        pustyStan.hidden = leady.length !== 0;

        leady.forEach((lead) => {
            const element = document.createElement("article");

            element.className = "pulpit-lead";

            const glowna = document.createElement("div");

            glowna.className = "pulpit-lead-glowna";

            const gora = document.createElement("div");

            gora.className = "pulpit-lead-gora";

            const lokalizacja = document.createElement(
                "strong"
            );

            lokalizacja.textContent =
                window.LeadAkcje.tytulLeada(lead);

            const data = document.createElement("span");

            data.textContent = formatujDate(
                lead.dopasowano
            );

            gora.append(
                lokalizacja,
                data
            );

            glowna.append(gora);

            const prawa = document.createElement("div");

            prawa.className = "pulpit-lead-prawa";

            const dopasowanie = document.createElement(
                "span"
            );

            dopasowanie.className =
                "pulpit-lead-dopasowanie";

            dopasowanie.textContent =
                `${lead.liczba_dopasowanych_uslug} wspólnych usług`;

            const status = document.createElement("span");

            const statusWidoczny =
                pobierzStatusWidoczny(
                    lead
                );

            status.className =
                `pulpit-lead-status status-${statusWidoczny}`;

            status.textContent =
                nazwaStatusu(
                    statusWidoczny
                );

            const link = document.createElement("a");

            link.href = "leady.html";
            link.textContent = "Zobacz lead";

            const narzedzia = window.LeadZrodlo;
            const badge =
                narzedzia && lead.lead_category
                    ? narzedzia.utworzBadge(lead)
                    : null;

            prawa.append(
                badge || dopasowanie,
                status
            );

            if (
                narzedzia &&
                lead.sla_deadline &&
                lead.status === "new"
            ) {
                prawa.appendChild(
                    narzedzia.utworzSla(
                        lead.sla_deadline
                    )
                );
            }

            prawa.appendChild(link);

            element.append(
                glowna,
                prawa
            );

            const odblokowany =
                lead.status === "unlocked" &&
                Boolean(lead.telefon);

            const czeka =
                window.LeadAkcje.czyCzekaNaReakcje(lead);

            if (odblokowany || czeka) {
                const kontakt = document.createElement("div");

                kontakt.className = "pulpit-lead-kontakt";
                kontakt.appendChild(
                    window.LeadAkcje.utworzBlokKontaktu(
                        odblokowany ? lead : null
                    )
                );

                if (czeka) {
                    kontakt.appendChild(
                        window.LeadAkcje.utworzPrzyciski(lead, {
                            komunikat: pokazKomunikat,
                            saldo: ustawSaldo,
                            odswiez: odswiezLeady
                        })
                    );
                }

                element.appendChild(kontakt);
            }

            lista.appendChild(element);
        });
    }

    function pokazKomunikat(tresc, typ) {
        const komunikat = document.getElementById(
            "pulpit-akcja-komunikat"
        );

        komunikat.className = `leady-komunikat ${typ}`;
        komunikat.textContent = tresc;
        komunikat.hidden = false;
    }

    function ustawSaldo(wartosc) {
        const topbar = document.getElementById("topbar-saldo");

        if (Number(saldo.textContent) !== Number(wartosc)) {
            odblokowane.textContent =
                Number(odblokowane.textContent) + 1;
        }

        saldo.textContent = wartosc;

        if (topbar) {
            topbar.textContent = wartosc;
        }
    }

    async function odswiezLeady() {
        const wynik = await klient.rpc(
            "pobierz_ostatnie_dopasowania_pulpitu",
            { p_limit: 5 }
        );

        if (wynik.error) {
            throw wynik.error;
        }

        renderujLeady(wynik.data || []);
    }

    function pokazBlad(tresc) {
        const komunikat = document.getElementById(
            "pulpit-komunikat"
        );

        if (!komunikat) {
            return;
        }

        komunikat.textContent = tresc;
        komunikat.hidden = false;
    }

    function obliczKrokiProfilu(agencja, liczbaMiejscowosci) {
        const opis = String(agencja.opis || "").trim();

        return [
            {
                nazwa: "Logo biura",
                gotowe: Boolean(agencja.url_logo)
            },
            {
                nazwa: "Opis biura (min. 100 znaków)",
                gotowe: opis.length >= 100
            },
            {
                nazwa: "Telefon kontaktowy",
                gotowe: Boolean(
                    String(agencja.telefon || "").trim()
                )
            },
            {
                nazwa: "Numer NIP",
                gotowe: Boolean(
                    String(agencja.nip || "").trim()
                )
            },
            {
                nazwa: "Obszar działania (miejscowości)",
                gotowe: liczbaMiejscowosci > 0
            },
            {
                nazwa: "Publiczna wizytówka",
                gotowe:
                    agencja.profil_publiczny === true &&
                    Boolean(agencja.slug)
            }
        ];
    }

    function renderujProfil(agencja, liczbaMiejscowosci) {
        const kroki = obliczKrokiProfilu(
            agencja,
            liczbaMiejscowosci
        );

        const gotowe = kroki.filter(
            (krok) => krok.gotowe
        ).length;

        const procent = Math.round(
            (gotowe / kroki.length) * 100
        );

        statystykaProfil.textContent = procent;

        const procentKarta = document.getElementById(
            "pulpit-profil-procent"
        );

        const pasek = document.getElementById(
            "pulpit-profil-pasek"
        );

        const wypelnienie = document.getElementById(
            "pulpit-profil-wypelnienie"
        );

        const opis = document.getElementById(
            "pulpit-profil-opis"
        );

        const listaKrokow = document.getElementById(
            "pulpit-profil-kroki"
        );

        if (procentKarta) {
            procentKarta.textContent = procent;
        }

        if (pasek && wypelnienie) {
            pasek.setAttribute(
                "aria-valuenow",
                String(procent)
            );

            wypelnienie.style.width = `${procent}%`;
        }

        if (opis && procent === 100) {
            opis.textContent =
                "Twój profil jest kompletny. Dbaj o aktualny opis i obszar działania.";
        }

        if (listaKrokow) {
            listaKrokow.innerHTML = "";

            kroki.forEach((krok) => {
                const element = document.createElement("li");

                element.className = krok.gotowe
                    ? "pulpit-krok gotowy"
                    : "pulpit-krok";

                const znacznik = document.createElement("span");

                znacznik.className = "pulpit-krok-znacznik";
                znacznik.setAttribute("aria-hidden", "true");
                znacznik.textContent = krok.gotowe ? "✓" : "";

                const nazwa = document.createElement("span");

                nazwa.textContent = krok.nazwa;

                element.append(znacznik, nazwa);

                if (!krok.gotowe) {
                    const link = document.createElement("a");

                    link.href = "profil.html";
                    link.textContent = "Uzupełnij";

                    element.appendChild(link);
                }

                listaKrokow.appendChild(element);
            });
        }

        const wizytowka = document.getElementById(
            "pulpit-akcja-wizytowka"
        );

        if (
            wizytowka &&
            agencja.profil_publiczny === true &&
            agencja.slug
        ) {
            wizytowka.href =
                "https://leadchecker.pl/agencja/" +
                encodeURIComponent(agencja.slug);

            wizytowka.hidden = false;
        }
    }

    try {
        const wynikSesji = await klient.auth.getSession();

        if (
            wynikSesji.error ||
            !wynikSesji.data.session
        ) {
            return;
        }

        const idUzytkownika =
            wynikSesji.data.session.user.id;

        const wynikAgencji = await klient
            .from("agencje")
            .select(
                "id, nip, telefon, opis, url_logo, slug, profil_publiczny"
            )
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

        const idAgencji = wynikAgencji.data.id;
        
        const granicaNowosci =
    new Date(
        Date.now() -
        24 * 60 * 60 * 1000
    ).toISOString();

        const [
            wynikNowych,
            wynikOdblokowanych,
            wynikSalda,
            wynikMiejscowosci,
            wynikOstatnich
        ] = await Promise.all([
            klient
            .from("dopasowania_leadow")
            .select(
                "id",
                {
                    count: "exact",
                    head: true
                }
            )
            .eq(
                "id_agencji",
                idAgencji
            )
            .eq(
                "status",
                "new"
            )
            .gte(
                "dopasowano",
                granicaNowosci
            ),

            klient
                .from("odblokowane_leady")
                .select(
                    "id_leada",
                    {
                        count: "exact",
                        head: true
                    }
                )
                .eq(
                    "id_agencji",
                    idAgencji
                ),

            klient
                .from("portfele_leadcoin")
                .select("saldo")
                .eq(
                    "id_agencji",
                    idAgencji
                )
                .maybeSingle(),

            klient
                .from("miejscowosci_agencji")
                .select(
                    "id",
                    {
                        count: "exact",
                        head: true
                    }
                )
                .eq(
                    "id_agencji",
                    idAgencji
                ),

            klient.rpc(
                "pobierz_ostatnie_dopasowania_pulpitu",
                {
                    p_limit: 5
                }
            )
        ]);

        if (wynikNowych.error) {
            throw wynikNowych.error;
        }

        if (wynikOdblokowanych.error) {
            throw wynikOdblokowanych.error;
        }

        if (wynikSalda.error) {
            throw wynikSalda.error;
        }

        if (wynikMiejscowosci.error) {
            throw wynikMiejscowosci.error;
        }

        if (wynikOstatnich.error) {
            throw wynikOstatnich.error;
        }

        noweLeady.textContent =
            wynikNowych.count || 0;

        odblokowane.textContent =
            wynikOdblokowanych.count || 0;

        const aktualneSaldo =
            Number(
                wynikSalda.data &&
                wynikSalda.data.saldo
            ) || 0;

        saldo.textContent = aktualneSaldo;

        const banerSaldo = document.getElementById(
            "pulpit-baner-saldo"
        );

        if (banerSaldo) {
            banerSaldo.hidden = aktualneSaldo > 0;
        }

        renderujProfil(
            wynikAgencji.data,
            wynikMiejscowosci.count || 0
        );

        renderujLeady(
            wynikOstatnich.data || []
        );

        if (window.LeadZrodlo) {
            window.setInterval(
                window.LeadZrodlo.odswiezWszystkieSla,
                30000
            );
        }
    } catch (error) {
        console.error(
            "Błąd ładowania pulpitu:",
            error
        );

        pokazBlad(
            "Nie udało się wczytać wszystkich danych pulpitu. Odśwież stronę lub spróbuj ponownie za chwilę."
        );
    }
});
