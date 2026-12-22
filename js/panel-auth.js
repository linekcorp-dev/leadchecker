document.addEventListener("DOMContentLoaded", async () => {
    const loader = document.getElementById("panel-loader");
    const aplikacja = document.getElementById("panel-aplikacja");

    const klient = window.klientSupabase;

    function przekierujDoLogowania() {
        window.location.replace(
            "../agencja/logowanie.html"
        );
    }

    function pobierzInicjaly(nazwa) {
        if (!nazwa) {
            return "LC";
        }

        const slowa = nazwa
            .trim()
            .split(/\s+/)
            .filter(Boolean);

        if (slowa.length === 1) {
            return slowa[0]
                .slice(0, 2)
                .toUpperCase();
        }

        return (
            slowa[0][0] +
            slowa[1][0]
        ).toUpperCase();
    }

    function ukryjLoader() {
        if (loader) {
            loader.style.display = "none";
        }

        if (aplikacja) {
            aplikacja.hidden = false;
        }
    }

    function skonfigurujMobilneMenu() {
        const sidebar = document.querySelector(
            ".panel-sidebar"
        );

        const topbar = document.querySelector(
            ".panel-topbar"
        );

        if (!sidebar || !topbar) {
            return;
        }

        const przycisk = document.createElement(
            "button"
        );

        przycisk.type = "button";
        przycisk.className = "panel-hamburger";
        przycisk.setAttribute(
            "aria-label",
            "Otwórz menu panelu"
        );

        przycisk.setAttribute(
            "aria-expanded",
            "false"
        );

        przycisk.innerHTML = `
            <span></span>
            <span></span>
            <span></span>
        `;

        const tlo = document.createElement("div");

        tlo.className = "panel-sidebar-tlo";

        document.body.appendChild(tlo);

        topbar.prepend(przycisk);

        function otworzMenu() {
            sidebar.classList.add(
                "panel-sidebar-otwarty"
            );

            tlo.classList.add("aktywne");

            document.body.classList.add(
                "panel-menu-otwarte"
            );

            przycisk.classList.add("aktywny");

            przycisk.setAttribute(
                "aria-expanded",
                "true"
            );
        }

        function zamknijMenu() {
            sidebar.classList.remove(
                "panel-sidebar-otwarty"
            );

            tlo.classList.remove("aktywne");

            document.body.classList.remove(
                "panel-menu-otwarte"
            );

            przycisk.classList.remove("aktywny");

            przycisk.setAttribute(
                "aria-expanded",
                "false"
            );
        }

        przycisk.addEventListener(
            "click",
            (event) => {
                event.stopPropagation();

                if (
                    sidebar.classList.contains(
                        "panel-sidebar-otwarty"
                    )
                ) {
                    zamknijMenu();
                    return;
                }

                otworzMenu();
            }
        );

        tlo.addEventListener(
            "click",
            zamknijMenu
        );

        sidebar
            .querySelectorAll("a")
            .forEach((link) => {
                link.addEventListener(
                    "click",
                    zamknijMenu
                );
            });

        document.addEventListener(
            "keydown",
            (event) => {
                if (event.key === "Escape") {
                    zamknijMenu();
                }
            }
        );

        window.addEventListener(
            "resize",
            () => {
                if (window.innerWidth > 800) {
                    zamknijMenu();
                }
            }
        );
    }

    skonfigurujMobilneMenu();

    try {
        const wynikSesji = await klient.auth.getSession();

        if (
            wynikSesji.error ||
            !wynikSesji.data.session
        ) {
            przekierujDoLogowania();
            return;
        }

        const uzytkownik =
            wynikSesji.data.session.user;

        const wynikAgencji = await klient
            .from("agencje")
            .select(
                "id, nazwa, email, telefon, opis, url_logo, profil_uzupelniony"
            )
            .eq(
                "id_wlasciciela",
                uzytkownik.id
            )
            .single();

        if (
            wynikAgencji.error ||
            !wynikAgencji.data
        ) {
            // Konto założone na NIP z katalogu: przy pierwszym logowaniu
            // przejmuje istniejącą wizytówkę i trafia do edycji profilu.
            const przejecie = await klient.rpc(
                "przejmij_agencje_po_nip"
            );

            if (!przejecie.error && przejecie.data) {
                window.location.replace(
                    "profil.html?przejeto=1"
                );

                return;
            }

            console.error(
                "Nie udało się pobrać agencji:",
                wynikAgencji.error
            );

            await klient.auth.signOut();

            przekierujDoLogowania();
            return;
        }

        const agencja = wynikAgencji.data;

        if (!agencja.profil_uzupelniony) {
            window.location.replace(
                "onboarding.html"
            );

            return;
        }

        const wynikPortfela = await klient
            .from("portfele_leadcoin")
            .select("saldo")
            .eq(
                "id_agencji",
                agencja.id
            )
            .single();

        let saldo = 0;

        if (
            !wynikPortfela.error &&
            wynikPortfela.data
        ) {
            saldo = wynikPortfela.data.saldo;
        }

        const topbarNazwa =
            document.getElementById(
                "topbar-nazwa-agencji"
            );

        const menuNazwa =
            document.getElementById(
                "menu-nazwa-agencji"
            );

        const menuEmail =
            document.getElementById(
                "menu-email"
            );

        const powitanieNazwa =
            document.getElementById(
                "powitanie-nazwa"
            );

        const topbarSaldo =
            document.getElementById(
                "topbar-saldo"
            );

        const statystykaSaldo =
            document.getElementById(
                "statystyka-saldo"
            );

        const avatarZdjecie =
            document.getElementById(
                "panel-avatar-zdjecie"
            );

        const avatarInicjaly =
            document.getElementById(
                "panel-avatar-inicjaly"
            );

        if (topbarNazwa) {
            topbarNazwa.textContent =
                agencja.nazwa;
        }

        if (menuNazwa) {
            menuNazwa.textContent =
                agencja.nazwa;
        }

        if (menuEmail) {
            menuEmail.textContent =
                agencja.email ||
                uzytkownik.email;
        }

        if (powitanieNazwa) {
            powitanieNazwa.textContent =
                agencja.nazwa;
        }

        if (topbarSaldo) {
            topbarSaldo.textContent =
                saldo;
        }

        if (statystykaSaldo) {
            statystykaSaldo.textContent =
                saldo;
        }

        if (avatarInicjaly) {
            avatarInicjaly.textContent =
                pobierzInicjaly(
                    agencja.nazwa
                );
        }

        if (
            agencja.url_logo &&
            avatarZdjecie &&
            avatarInicjaly
        ) {
            avatarZdjecie.src =
                agencja.url_logo;

            avatarZdjecie.hidden = false;
            avatarInicjaly.hidden = true;
        }

        const kontenerUzytkownika =
            document.getElementById(
                "panel-uzytkownik"
            );

        const przyciskAvatar =
            document.getElementById(
                "panel-avatar-przycisk"
            );

        if (
            kontenerUzytkownika &&
            przyciskAvatar
        ) {
            przyciskAvatar.addEventListener(
                "click",
                (event) => {
                    event.stopPropagation();

                    const czyOtwarte =
                        kontenerUzytkownika.classList.toggle(
                            "menu-otwarte"
                        );

                    przyciskAvatar.setAttribute(
                        "aria-expanded",
                        String(czyOtwarte)
                    );
                }
            );

            document.addEventListener(
                "click",
                () => {
                    kontenerUzytkownika.classList.remove(
                        "menu-otwarte"
                    );

                    przyciskAvatar.setAttribute(
                        "aria-expanded",
                        "false"
                    );
                }
            );
        }

        const przyciskWyloguj =
            document.getElementById(
                "panel-wyloguj"
            );

        if (przyciskWyloguj) {
            przyciskWyloguj.addEventListener(
                "click",
                async () => {
                    przyciskWyloguj.disabled = true;

                    przyciskWyloguj.textContent =
                        "Wylogowywanie...";

                    await klient.auth.signOut();

                    przekierujDoLogowania();
                }
            );
        }

        ukryjLoader();
    } catch (error) {
        console.error(
            "Błąd inicjalizacji panelu:",
            error
        );

        przekierujDoLogowania();
    }
});