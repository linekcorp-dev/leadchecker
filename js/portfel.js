document.addEventListener("DOMContentLoaded", async () => {
    const klient = window.klientSupabase;

    const saldoElement =
        document.getElementById("portfel-saldo");

    const topbarSaldo =
        document.getElementById("topbar-saldo");

    const tabela =
        document.getElementById("portfel-transakcje");

    const pustyStan =
        document.getElementById("portfel-pusty");

    const komunikat =
        document.getElementById("portfel-komunikat");

    const przyciskiKup =
        document.querySelectorAll(
            "[data-stripe-pakiet]"
        );

    if (
        !klient ||
        !saldoElement ||
        !tabela ||
        !komunikat
    ) {
        return;
    }

    let agencja = null;

    function pokazKomunikat(tresc, typ = "info") {
        komunikat.hidden = false;
        komunikat.textContent = tresc;

        komunikat.style.padding = "14px 16px";
        komunikat.style.borderRadius = "10px";
        komunikat.style.marginTop = "18px";
        komunikat.style.fontWeight = "600";

        if (typ === "sukces") {
            komunikat.style.color = "#067647";
            komunikat.style.background = "#ecfdf3";
            komunikat.style.border =
                "1px solid #abefc6";
            return;
        }

        if (typ === "blad") {
            komunikat.style.color = "#b42318";
            komunikat.style.background = "#fef3f2";
            komunikat.style.border =
                "1px solid #fecdca";
            return;
        }

        komunikat.style.color = "#344054";
        komunikat.style.background = "#f2f4f7";
        komunikat.style.border =
            "1px solid #d0d5dd";
    }

    function ukryjKomunikat() {
        komunikat.hidden = true;
        komunikat.textContent = "";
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

    function formatujKwote(wartosc) {
        const liczba = Number(wartosc || 0);

        if (liczba === 0) {
            return "0 zł";
        }

        return new Intl.NumberFormat(
            "pl-PL",
            {
                style: "currency",
                currency: "PLN"
            }
        ).format(liczba);
    }

    function nazwaOperacji(typ) {
        const nazwy = {
            purchase: "Zakup pakietu",
            lead_unlock: "Odblokowanie leada",
            refund: "Zwrot",
            adjustment: "Korekta"
        };

        return nazwy[typ] ||
            "Operacja LeadCoin";
    }

    function klasaZmiany(wartosc) {
        return Number(wartosc) > 0
            ? "portfel-zmiana-plus"
            : "portfel-zmiana-minus";
    }

    function tekstZmiany(wartosc) {
        const liczba = Number(wartosc);

        if (liczba > 0) {
            return `+${liczba}`;
        }

        return String(liczba);
    }

    function renderujTransakcje(transakcje) {
        tabela.innerHTML = "";

        pustyStan.hidden =
            transakcje.length !== 0;

        transakcje.forEach((transakcja) => {
            const wiersz =
                document.createElement("tr");

            const data =
                document.createElement("td");

            data.textContent =
                formatujDate(
                    transakcja.utworzono
                );

            const operacja =
                document.createElement("td");

            const operacjaNazwa =
                document.createElement("strong");

            operacjaNazwa.textContent =
                nazwaOperacji(
                    transakcja.typ_operacji
                );

            operacja.appendChild(
                operacjaNazwa
            );

            const zmiana =
                document.createElement("td");

            const zmianaElement =
                document.createElement("span");

            zmianaElement.className =
                klasaZmiany(
                    transakcja.zmiana_salda
                );

            zmianaElement.textContent =
                tekstZmiany(
                    transakcja.zmiana_salda
                );

            zmiana.appendChild(
                zmianaElement
            );

            const saldo =
                document.createElement("td");

            saldo.textContent =
                `${transakcja.saldo_po_operacji} LC`;

            const kwota =
                document.createElement("td");

            kwota.textContent =
                formatujKwote(
                    transakcja.kwota_pln
                );

            wiersz.append(
                data,
                operacja,
                zmiana,
                saldo,
                kwota
            );

            tabela.appendChild(wiersz);
        });
    }

    async function pobierzAgencje() {
        const wynikSesji =
            await klient.auth.getSession();

        if (
            wynikSesji.error ||
            !wynikSesji.data.session
        ) {
            return false;
        }

        const idUzytkownika =
            wynikSesji.data.session.user.id;

        const wynikAgencji =
            await klient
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

    async function pobierzSaldo() {
        const wynik =
            await klient
                .from("portfele_leadcoin")
                .select("saldo")
                .eq(
                    "id_agencji",
                    agencja.id
                )
                .single();

        if (wynik.error) {
            throw wynik.error;
        }

        const saldo =
            Number(wynik.data.saldo || 0);

        saldoElement.textContent =
            String(saldo);

        if (topbarSaldo) {
            topbarSaldo.textContent =
                String(saldo);
        }

        return saldo;
    }

    async function pobierzTransakcje() {
        const wynik =
            await klient
                .from("transakcje_leadcoin")
                .select(
                    "id, typ_operacji, zmiana_salda, saldo_po_operacji, kwota_pln, opis, utworzono"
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

        renderujTransakcje(
            wynik.data || []
        );

        return wynik.data || [];
    }

    async function odswiezPortfel() {
        await Promise.all([
            pobierzSaldo(),
            pobierzTransakcje()
        ]);
    }

    function pobierzStatusPlatnosci() {
        const parametry =
            new URLSearchParams(
                window.location.search
            );

        const status =
            String(
                parametry.get("platnosc") || ""
            )
                .trim()
                .toLowerCase();

        if (
            status !== "success" &&
            status !== "cancel"
        ) {
            return "";
        }

        return status;
    }

   function wyczyscStatusPlatnosciZAdresu() {
    const adres =
        new URL(window.location.href);

    adres.searchParams.delete(
        "platnosc"
    );

    adres.searchParams.delete(
        "session_id"
    );

    window.history.replaceState(
        {},
        document.title,
        adres.pathname +
            adres.search +
            adres.hash
    );
}

    function czekaj(ms) {
        return new Promise((resolve) => {
            window.setTimeout(resolve, ms);
        });
    }

    async function obsluzPowrotZeStripe() {
        const status =
            pobierzStatusPlatnosci();

        if (!status) {
            return;
        }

        if (status === "cancel") {
            pokazKomunikat(
                "Płatność została anulowana. Nie pobrano środków.",
                "info"
            );

            wyczyscStatusPlatnosciZAdresu();
            return;
        }

        pokazKomunikat(
            "Płatność zakończona pomyślnie. Aktualizujemy saldo LeadCoin.",
            "sukces"
        );

        const saldoPoczatkowe =
            await pobierzSaldo();

        let saldoAktualne =
            saldoPoczatkowe;

        for (
            let proba = 0;
            proba < 6;
            proba += 1
        ) {
            await czekaj(1000);

            try {
                saldoAktualne =
                    await pobierzSaldo();

                await pobierzTransakcje();

                if (
                    saldoAktualne !==
                    saldoPoczatkowe
                ) {
                    break;
                }
            } catch (error) {
                console.error(
                    "Błąd odświeżania portfela po płatności:",
                    error
                );
            }
        }

        pokazKomunikat(
            "Płatność zakończona pomyślnie. LeadCoin zostały dodane do portfela.",
            "sukces"
        );

        wyczyscStatusPlatnosciZAdresu();
    }

    async function otworzCheckout(
        przycisk
    ) {
        const pakiet =
            String(
                przycisk.dataset
                    .stripePakiet || ""
            )
                .trim()
                .toLowerCase();

        if (
            ![
                "start",
                "biznes",
                "pro"
            ].includes(pakiet)
        ) {
            pokazKomunikat(
                "Wybrano nieprawidłowy pakiet.",
                "blad"
            );

            return;
        }

        const poprzedniTekst =
            przycisk.textContent;

        przyciskiKup.forEach(
            (element) => {
                element.disabled = true;
            }
        );

        przycisk.textContent =
            "Przekierowanie...";

        ukryjKomunikat();

        try {
            const wynikSesji =
                await klient.auth
                    .getSession();

            if (
                wynikSesji.error ||
                !wynikSesji.data.session
            ) {
                throw new Error(
                    "Sesja wygasła. Zaloguj się ponownie."
                );
            }

            const wynik =
                await klient.functions.invoke(
                    "utworz_checkout",
                    {
                        body: {
                            pakiet
                        }
                    }
                );

            if (wynik.error) {
                throw wynik.error;
            }

            const url =
                wynik.data &&
                wynik.data.url
                    ? String(
                        wynik.data.url
                    )
                    : "";

            if (
                !url.startsWith(
                    "https://checkout.stripe.com/"
                )
            ) {
                throw new Error(
                    "Stripe nie zwrócił poprawnego adresu Checkout."
                );
            }

            window.location.href = url;
        } catch (error) {
            console.error(
                "Błąd tworzenia Stripe Checkout:",
                error
            );

            pokazKomunikat(
                error &&
                error.message
                    ? error.message
                    : "Nie udało się uruchomić płatności.",
                "blad"
            );

            przyciskiKup.forEach(
                (element) => {
                    element.disabled = false;
                }
            );

            przycisk.textContent =
                poprzedniTekst;
        }
    }

    przyciskiKup.forEach(
        (przycisk) => {
            przycisk.addEventListener(
                "click",
                () => {
                    otworzCheckout(
                        przycisk
                    );
                }
            );
        }
    );

    try {
        const gotowe =
            await pobierzAgencje();

        if (!gotowe) {
            return;
        }

        await odswiezPortfel();

        await obsluzPowrotZeStripe();
    } catch (error) {
        console.error(
            "Błąd ładowania portfela:",
            error
        );

        pokazKomunikat(
            "Nie udało się załadować danych portfela.",
            "blad"
        );
    }
});