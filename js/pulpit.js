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

    const ogloszenia = document.getElementById(
        "statystyka-ogloszenia"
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
        !ogloszenia ||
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
        archived: "Archiwalny"
    };

    return (
        statusy[status] ||
        "Dostępny"
    );
}

    function nazwaNieruchomosci(typ) {
        if (!typ) {
            return "Nieruchomość";
        }

        return typ;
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
                lead.miejscowosc ||
                "Brak miejscowości";

            const data = document.createElement("span");

            data.textContent = formatujDate(
                lead.dopasowano
            );

            gora.append(
                lokalizacja,
                data
            );

            const typ = document.createElement("h3");

            typ.textContent = nazwaNieruchomosci(
                lead.typ_nieruchomosci
            );

            const parametry = document.createElement("div");

            parametry.className = "pulpit-lead-parametry";

            if (lead.metraz_m2) {
                const metraz = document.createElement("span");

                metraz.textContent =
                    `${lead.metraz_m2} m²`;

                parametry.appendChild(metraz);
            }

            if (lead.liczba_pokoi) {
                const pokoje = document.createElement("span");

                pokoje.textContent =
                    `${lead.liczba_pokoi} pok.`;

                parametry.appendChild(pokoje);
            }

            glowna.append(
                gora,
                typ,
                parametry
            );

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

            prawa.append(
                dopasowanie,
                status,
                link
            );

            element.append(
                glowna,
                prawa
            );

            lista.appendChild(element);
        });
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
            wynikOgloszen,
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
                .single(),

            klient
                .from("ogloszenia_agencji")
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
                    "active"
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

        if (wynikOgloszen.error) {
            throw wynikOgloszen.error;
        }

        if (wynikOstatnich.error) {
            throw wynikOstatnich.error;
        }

        noweLeady.textContent =
            wynikNowych.count || 0;

        odblokowane.textContent =
            wynikOdblokowanych.count || 0;

        saldo.textContent =
            wynikSalda.data.saldo || 0;

        ogloszenia.textContent =
            wynikOgloszen.count || 0;

        renderujLeady(
            wynikOstatnich.data || []
        );
    } catch (error) {
        console.error(
            "Błąd ładowania pulpitu:",
            error
        );
    }
});