document.addEventListener("DOMContentLoaded", async () => {
    const klient = window.klientSupabase;

    const formularz = document.getElementById(
        "onboarding-formularz"
    );

    const telefon = document.getElementById(
        "onboarding-telefon"
    );

    const opis = document.getElementById(
        "onboarding-opis"
    );

    const logo = document.getElementById(
        "onboarding-logo"
    );

    const logoPodglad = document.getElementById(
        "onboarding-logo-podglad"
    );

    const logoPlaceholder = document.getElementById(
        "onboarding-logo-placeholder"
    );

    const listaUslug = document.getElementById(
        "onboarding-uslugi"
    );

    const licznik = document.getElementById(
        "onboarding-licznik"
    );

    const komunikat = document.getElementById(
        "onboarding-komunikat"
    );

    const przycisk = document.getElementById(
        "onboarding-zapisz"
    );

    let uzytkownik = null;
    let agencja = null;

    function pokazKomunikat(tresc, typ) {
        komunikat.hidden = false;
        komunikat.textContent = tresc;

        if (typ === "sukces") {
            komunikat.style.color = "#067647";
            komunikat.style.background = "#ecfdf3";
            komunikat.style.border = "1px solid #abefc6";
            return;
        }

        komunikat.style.color = "#b42318";
        komunikat.style.background = "#fef3f2";
        komunikat.style.border = "1px solid #fecdca";
    }

    function aktualizujLicznik() {
        const zaznaczone = listaUslug.querySelectorAll(
            'input[type="checkbox"]:checked'
        );

        licznik.textContent = `${zaznaczone.length} / 5`;

        const wszystkie = listaUslug.querySelectorAll(
            'input[type="checkbox"]'
        );

        wszystkie.forEach((checkbox) => {
            if (
                zaznaczone.length >= 5 &&
                !checkbox.checked
            ) {
                checkbox.disabled = true;
            } else {
                checkbox.disabled = false;
            }
        });
    }

    async function pobierzDane() {
        const wynikSesji = await klient.auth.getSession();

        if (
            wynikSesji.error ||
            !wynikSesji.data.session
        ) {
            window.location.replace(
                "../agencja/logowanie.html"
            );

            return false;
        }

        uzytkownik = wynikSesji.data.session.user;

        const wynikAgencji = await klient
            .from("agencje")
            .select(
                "id, telefon, opis, url_logo, profil_uzupelniony"
            )
            .eq("id_wlasciciela", uzytkownik.id)
            .single();

        if (
            wynikAgencji.error ||
            !wynikAgencji.data
        ) {
            throw wynikAgencji.error;
        }

        agencja = wynikAgencji.data;

        if (agencja.profil_uzupelniony) {
            window.location.replace("index.html");
            return false;
        }

        telefon.value = agencja.telefon || "";

        window.telefonPL.podepnij(telefon);
        opis.value = agencja.opis || "";

        if (agencja.url_logo) {
            logoPodglad.src = agencja.url_logo;
            logoPodglad.hidden = false;
            logoPlaceholder.hidden = true;
        }

        return true;
    }

    async function pobierzUslugi() {
        const wynik = await klient
            .from("uslugi")
            .select("id, nazwa")
            .order("id");

        if (wynik.error) {
            throw wynik.error;
        }

        listaUslug.innerHTML = "";

        wynik.data.forEach((usluga) => {
            const etykieta = document.createElement("label");

            etykieta.className = "onboarding-usluga";

            const checkbox = document.createElement("input");

            checkbox.type = "checkbox";
            checkbox.value = String(usluga.id);

            const nazwa = document.createElement("span");

            nazwa.textContent = usluga.nazwa;

            checkbox.addEventListener(
                "change",
                aktualizujLicznik
            );

            etykieta.append(
                checkbox,
                nazwa
            );

            listaUslug.appendChild(etykieta);
        });

        aktualizujLicznik();
    }

    logo.addEventListener("change", () => {
        const plik = logo.files[0];

        if (!plik) {
            return;
        }

        const dozwoloneTypy = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!dozwoloneTypy.includes(plik.type)) {
            logo.value = "";

            pokazKomunikat(
                "Logo musi być plikiem JPG, PNG lub WEBP.",
                "blad"
            );

            return;
        }

        if (plik.size > 5 * 1024 * 1024) {
            logo.value = "";

            pokazKomunikat(
                "Logo może mieć maksymalnie 5 MB.",
                "blad"
            );

            return;
        }

        logoPodglad.src = URL.createObjectURL(plik);
        logoPodglad.hidden = false;
        logoPlaceholder.hidden = true;
    });

    async function wyslijLogo() {
        const plik = logo.files[0];

        if (!plik) {
            return agencja.url_logo || "";
        }

        const sciezka = `${uzytkownik.id}/logo`;

        const wynikUploadu = await klient.storage
            .from("loga_agencji")
            .upload(
                sciezka,
                plik,
                {
                    upsert: true,
                    contentType: plik.type
                }
            );

        if (wynikUploadu.error) {
            throw wynikUploadu.error;
        }

        const wynikUrl = klient.storage
            .from("loga_agencji")
            .getPublicUrl(sciezka);

        return `${wynikUrl.data.publicUrl}?v=${Date.now()}`;
    }

    formularz.addEventListener(
        "submit",
        async (event) => {
            event.preventDefault();

            const wybrane = Array.from(
                listaUslug.querySelectorAll(
                    'input[type="checkbox"]:checked'
                )
            ).map((element) => Number(element.value));

            const telefonSformatowany =
                window.telefonPL.formatuj(
                    telefon.value
                );

            if (!telefonSformatowany) {
                pokazKomunikat(
                    `Podaj poprawny polski numer telefonu (9 cyfr), np. ${window.telefonPL.PRZYKLAD}`,
                    "blad"
                );

                telefon.focus();

                return;
            }

            telefon.value = telefonSformatowany;

            if (opis.value.trim().length < 20) {
                pokazKomunikat(
                    "Biogram musi mieć minimum 20 znaków.",
                    "blad"
                );

                return;
            }

            if (wybrane.length !== 5) {
                pokazKomunikat(
                    "Wybierz dokładnie 5 usług.",
                    "blad"
                );

                return;
            }

            przycisk.disabled = true;
            przycisk.textContent = "Zapisywanie...";

            try {
                const urlLogo = await wyslijLogo();

                const wynik = await klient.rpc(
                    "zapisz_onboarding_agencji",
                    {
                        p_telefon: telefon.value.trim(),
                        p_opis: opis.value.trim(),
                        p_url_logo: urlLogo,
                        p_id_uslug: wybrane
                    }
                );

                if (wynik.error) {
                    throw wynik.error;
                }

                pokazKomunikat(
                    "Profil został zapisany.",
                    "sukces"
                );

                window.location.replace("index.html");
            } catch (error) {
                console.error(
                    "Błąd zapisu onboardingu:",
                    error
                );

                pokazKomunikat(
                    "Nie udało się zapisać profilu. Spróbuj ponownie.",
                    "blad"
                );

                przycisk.disabled = false;
                przycisk.textContent =
                    "Zapisz i przejdź do panelu";
            }
        }
    );

    try {
        const moznaKontynuowac = await pobierzDane();

        if (!moznaKontynuowac) {
            return;
        }

        await pobierzUslugi();
    } catch (error) {
        console.error(
            "Błąd inicjalizacji onboardingu:",
            error
        );

        pokazKomunikat(
            "Nie udało się załadować danych profilu.",
            "blad"
        );
    }
});