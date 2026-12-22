// Giełda Leadów: wolne zgłoszenia, kto pierwszy, ten lepszy.
document.addEventListener("DOMContentLoaded", async () => {
    const klient = window.klientSupabase;
    const akcje = window.LeadAkcje;
    const lista = document.getElementById("gielda-lista");
    const pusty = document.getElementById("gielda-pusta");
    const komunikat = document.getElementById("leady-komunikat");

    if (!klient || !akcje || !lista || !pusty) {
        return;
    }

    function pokazKomunikat(tresc, typ) {
        komunikat.textContent = tresc;
        komunikat.className = `leady-komunikat ${typ}`;
        komunikat.hidden = false;
    }

    function ustawSaldo(wartosc) {
        ["leady-saldo", "topbar-saldo"].forEach((id) => {
            document.getElementById(id).textContent = wartosc;
        });
    }

    function odswiezStan() {
        pusty.hidden = lista.children.length > 0;

        if (window.odswiezLicznikGieldy) {
            window.odswiezLicznikGieldy();
        }
    }

    function utworzKarte(lead) {
        const karta = akcje.element("article", "ds-karta gielda-karta");
        const naglowek = akcje.element("div", "gielda-karta-naglowek");
        const data = new Intl.DateTimeFormat("pl-PL", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric"
        }).format(new Date(lead.created_at));

        naglowek.append(
            akcje.element("h2", "", akcje.tytulLeada(lead)),
            akcje.element("span", "", `Dodano ${data}`)
        );

        const blok = akcje.utworzBlokKontaktu(null);
        const odblokuj = akcje.przycisk("Odblokuj za 1 LeadCoin", "primary");

        odblokuj.addEventListener("click", async () => {
            komunikat.hidden = true;
            odblokuj.disabled = true;
            odblokuj.textContent = "Odblokowywanie...";

            try {
                const dane = await akcje.wywolaj("przejmij_lead_z_gieldy", lead.id_leada);

                if (dane.wynik !== "brak_srodkow") {
                    const link = akcje.element(
                        "a",
                        "ds-btn ds-btn-secondary",
                        "Zobacz w Moje Leady"
                    );

                    link.href = "leady.html";
                    blok.replaceWith(akcje.utworzBlokKontaktu(dane));
                    odblokuj.replaceWith(link);
                    ustawSaldo(dane.saldo_po_operacji);
                    pokazKomunikat(
                        "Kontakt odblokowany na wyłączność. Lead jest już w zakładce Moje Leady.",
                        "sukces"
                    );
                    odswiezStan();
                    return;
                }

                pokazKomunikat(akcje.BRAK_SRODKOW, "blad");
            } catch (error) {
                console.error("Błąd przejęcia leada:", error);

                // Nasze komunikaty z bazy (P0001) są po polsku i dla użytkownika.
                pokazKomunikat(
                    error.code === "P0001"
                        ? `${error.message}.`
                        : "Nie udało się odblokować kontaktu. Spróbuj ponownie.",
                    "blad"
                );

                if (/przez inne biuro|nie jest już dostępny/.test(error.message || "")) {
                    karta.remove();
                    odswiezStan();
                    return;
                }
            }

            odblokuj.disabled = false;
            odblokuj.textContent = "Odblokuj za 1 LeadCoin";
        });

        karta.append(naglowek, blok, odblokuj);
        return karta;
    }

    const [leady, portfel] = await Promise.all([
        klient.rpc("pobierz_leady_gieldy"),
        klient.from("portfele_leadcoin").select("saldo").maybeSingle()
    ]);

    if (portfel.data) {
        ustawSaldo(portfel.data.saldo);
    }

    if (leady.error) {
        console.error("Błąd ładowania giełdy:", leady.error);
        pokazKomunikat("Nie udało się załadować Giełdy Leadów. Odśwież stronę.", "blad");
        return;
    }

    lista.replaceChildren(...(leady.data || []).map(utworzKarte));
    pusty.hidden = lista.children.length > 0;
});
