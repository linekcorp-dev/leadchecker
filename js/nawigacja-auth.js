document.addEventListener("DOMContentLoaded", async () => {
    const klient = window.klientSupabase;
    const kontenery = document.querySelectorAll("[data-nav-auth]");

    if (!klient || kontenery.length === 0) {
        return;
    }

    function pobierzInicjaly(nazwa) {
        const tekst = String(nazwa || "").trim();

        if (!tekst) {
            return "LC";
        }

        const slowa = tekst.split(/\s+/).filter(Boolean);

        if (slowa.length === 1) {
            return slowa[0].slice(0, 2).toUpperCase();
        }

        return `${slowa[0][0]}${slowa[1][0]}`.toUpperCase();
    }

    function pokazWidokGoscia(kontener) {
        const gosc = kontener.querySelector("[data-nav-auth-gosc]");
        const konto = kontener.querySelector("[data-nav-auth-konto]");

        if (gosc) {
            gosc.hidden = false;
        }

        if (konto) {
            konto.hidden = true;
        }
    }

    function pokazWidokKonta(kontener, agencja, email) {
        const gosc = kontener.querySelector("[data-nav-auth-gosc]");
        const konto = kontener.querySelector("[data-nav-auth-konto]");
        const nazwa = kontener.querySelector("[data-nav-auth-nazwa]");
        const emailElement = kontener.querySelector("[data-nav-auth-email]");
        const avatarZdjecie = kontener.querySelector("[data-nav-auth-avatar-zdjecie]");
        const avatarInicjaly = kontener.querySelector("[data-nav-auth-avatar-inicjaly]");

        if (gosc) {
            gosc.hidden = true;
        }

        if (konto) {
            konto.hidden = false;
        }

        if (nazwa) {
            nazwa.textContent = agencja?.nazwa || "Panel agencji";
        }

        if (emailElement) {
            emailElement.textContent = email || "";
        }

        if (avatarInicjaly) {
            avatarInicjaly.textContent = pobierzInicjaly(
                agencja?.nazwa || email
            );
        }

        if (avatarZdjecie && avatarInicjaly && agencja?.url_logo) {
            avatarZdjecie.src = agencja.url_logo;
            avatarZdjecie.hidden = false;
            avatarInicjaly.hidden = true;
        }
    }

    function skonfigurujMenu(kontener) {
        const konto = kontener.querySelector("[data-nav-auth-konto]");
        const przycisk = kontener.querySelector("[data-nav-auth-avatar]");
        const wyloguj = kontener.querySelector("[data-nav-auth-wyloguj]");

        if (konto && przycisk) {
            przycisk.addEventListener("click", (event) => {
                event.stopPropagation();

                const otwarte = konto.classList.toggle("otwarte");

                przycisk.setAttribute(
                    "aria-expanded",
                    String(otwarte)
                );
            });
        }

        if (wyloguj) {
            wyloguj.addEventListener("click", async () => {
                wyloguj.disabled = true;
                wyloguj.textContent = "Wylogowywanie...";

                await klient.auth.signOut();

                window.location.href = "index.html";
            });
        }
    }

    kontenery.forEach((kontener) => {
        pokazWidokGoscia(kontener);
        skonfigurujMenu(kontener);
    });

    document.addEventListener("click", () => {
        kontenery.forEach((kontener) => {
            const konto = kontener.querySelector("[data-nav-auth-konto]");
            const przycisk = kontener.querySelector("[data-nav-auth-avatar]");

            if (konto) {
                konto.classList.remove("otwarte");
            }

            if (przycisk) {
                przycisk.setAttribute("aria-expanded", "false");
            }
        });
    });

    try {
        const wynikSesji = await klient.auth.getSession();
        const sesja = wynikSesji.data.session;

        if (wynikSesji.error || !sesja) {
            return;
        }

        const uzytkownik = sesja.user;

        const wynikAgencji = await klient
            .from("agencje")
            .select("nazwa, url_logo")
            .eq("id_wlasciciela", uzytkownik.id)
            .maybeSingle();

        if (wynikAgencji.error) {
            console.error(
                "Nie udało się pobrać danych agencji:",
                wynikAgencji.error
            );
        }

        kontenery.forEach((kontener) => {
            pokazWidokKonta(
                kontener,
                wynikAgencji.data,
                uzytkownik.email
            );
        });
    } catch (error) {
        console.error(
            "Nie udało się sprawdzić sesji użytkownika:",
            error
        );
    }
});
