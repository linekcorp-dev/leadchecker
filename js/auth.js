document.addEventListener("DOMContentLoaded", async () => {
    const formularzRejestracji = document.getElementById(
        "rejestracja-formularz"
    );

    const formularzLogowania = document.getElementById(
        "logowanie-formularz"
    );

    function pokazKomunikat(element, tresc, typ) {
        if (!element) {
            return;
        }

        element.textContent = tresc;
        element.style.display = "block";

        if (typ === "sukces") {
            element.style.background = "#ecfdf3";
            element.style.color = "#067647";
            element.style.border = "1px solid #abefc6";
            return;
        }

        element.style.background = "#fef3f2";
        element.style.color = "#b42318";
        element.style.border = "1px solid #fecdca";
    }

    function ukryjKomunikat(element) {
        if (!element) {
            return;
        }

        element.textContent = "";
        element.style.display = "none";
    }

    function oczyscNip(wartosc) {
        return wartosc.replace(/\D/g, "");
    }

    function czyPoprawnyNip(nip) {
        const czystyNip = oczyscNip(nip);

        if (!/^\d{10}$/.test(czystyNip)) {
            return false;
        }

        const wagi = [6, 5, 7, 2, 3, 4, 5, 6, 7];

        const suma = wagi.reduce((wynik, waga, indeks) => {
            return wynik + Number(czystyNip[indeks]) * waga;
        }, 0);

        const cyfraKontrolna = suma % 11;

        if (cyfraKontrolna === 10) {
            return false;
        }

        return cyfraKontrolna === Number(czystyNip[9]);
    }

    function czyPoprawnyTelefon(telefon) {
        const cyfry = telefon.replace(/\D/g, "");

        return cyfry.length >= 9 && cyfry.length <= 15;
    }

    if (formularzRejestracji) {
        const poleNazwaBiura = document.getElementById("nazwa-biura");
        const poleNip = document.getElementById("nip");
        const poleEmail = document.getElementById("email");
        const poleTelefon = document.getElementById("telefon");
        const poleMiejscowosc = document.getElementById("miejscowosc");
        const poleHaslo = document.getElementById("haslo");

        const polePowtorzHaslo = document.getElementById(
            "powtorz-haslo"
        );

        const zgodaRegulamin = document.getElementById(
            "zgoda-regulamin"
        );

        const zgodaPrywatnosc = document.getElementById(
            "zgoda-prywatnosc"
        );

        const komunikat = document.getElementById(
            "rejestracja-komunikat"
        );

        const przycisk = document.getElementById(
            "rejestracja-przycisk"
        );

        const komunikatPrzejecia = document.getElementById(
            "rejestracja-przejecie"
        );

        // Czy NIP ma wizytówkę z katalogu, którą można przejąć.
        // Błąd sprawdzania nie blokuje rejestracji.
        async function sprawdzPrzejecie() {
            const nip = poleNip.value;

            komunikatPrzejecia.hidden = true;

            if (!czyPoprawnyNip(nip)) {
                return;
            }

            const wynik = await window.klientSupabase.rpc(
                "czy_nip_do_przejecia",
                { p_nip: nip }
            );

            if (poleNip.value === nip) {
                komunikatPrzejecia.hidden =
                    Boolean(wynik.error) || wynik.data !== true;
            }
        }

        poleNip.addEventListener("input", () => {
            poleNip.value = oczyscNip(
                poleNip.value
            ).slice(0, 10);

            sprawdzPrzejecie();
        });

        // Link „Przejmij wizytówkę” podaje NIP w adresie.
        const nipZAdresu = oczyscNip(
            new URLSearchParams(
                window.location.search
            ).get("nip") || ""
        ).slice(0, 10);

        if (nipZAdresu) {
            poleNip.value = nipZAdresu;
            sprawdzPrzejecie();
        }

        formularzRejestracji.addEventListener(
            "submit",
            async (event) => {
                event.preventDefault();

                ukryjKomunikat(komunikat);

                const nazwaBiura = poleNazwaBiura.value.trim();
                const nip = oczyscNip(poleNip.value);

                const email = poleEmail.value
                    .trim()
                    .toLowerCase();

                const telefon = poleTelefon.value.trim();
                const miejscowosc = poleMiejscowosc.value.trim();

                const haslo = poleHaslo.value;
                const powtorzHaslo = polePowtorzHaslo.value;

                if (!nazwaBiura) {
                    pokazKomunikat(
                        komunikat,
                        "Podaj nazwę biura.",
                        "blad"
                    );

                    poleNazwaBiura.focus();
                    return;
                }

                if (!czyPoprawnyNip(nip)) {
                    pokazKomunikat(
                        komunikat,
                        "Podaj poprawny polski numer NIP.",
                        "blad"
                    );

                    poleNip.focus();
                    return;
                }

                if (!email || !poleEmail.validity.valid) {
                    pokazKomunikat(
                        komunikat,
                        "Podaj poprawny adres e mail.",
                        "blad"
                    );

                    poleEmail.focus();
                    return;
                }

                if (!czyPoprawnyTelefon(telefon)) {
                    pokazKomunikat(
                        komunikat,
                        "Podaj poprawny numer telefonu.",
                        "blad"
                    );

                    poleTelefon.focus();
                    return;
                }

                if (!miejscowosc) {
                    pokazKomunikat(
                        komunikat,
                        "Podaj główną miejscowość działania.",
                        "blad"
                    );

                    poleMiejscowosc.focus();
                    return;
                }

                if (haslo.length < 8) {
                    pokazKomunikat(
                        komunikat,
                        "Hasło musi mieć minimum 8 znaków.",
                        "blad"
                    );

                    poleHaslo.focus();
                    return;
                }

                if (haslo !== powtorzHaslo) {
                    pokazKomunikat(
                        komunikat,
                        "Podane hasła nie są takie same.",
                        "blad"
                    );

                    polePowtorzHaslo.focus();
                    return;
                }

                if (
                    !zgodaRegulamin.checked ||
                    !zgodaPrywatnosc.checked
                ) {
                    pokazKomunikat(
                        komunikat,
                        "Zaakceptuj wymagane zgody.",
                        "blad"
                    );

                    return;
                }

                przycisk.disabled = true;
                przycisk.textContent = "Tworzenie konta...";

                try {
                    const wynik =
                        await window.klientSupabase.auth.signUp({
                            email,
                            password: haslo,
                            options: {
                                emailRedirectTo:
                                    window.adresPowrotuZMaila(
                                        "/agencja/logowanie.html"
                                    ),
                                data: {
                                    nazwa_biura: nazwaBiura,
                                    nip,
                                    telefon,
                                    miejscowosc
                                }
                            }
                        });

                    if (wynik.error) {
                        throw wynik.error;
                    }

                    if (!wynik.data.user) {
                        throw new Error(
                            "Nie udało się utworzyć konta."
                        );
                    }

                    const przejecie = !komunikatPrzejecia.hidden;

                    formularzRejestracji.reset();
                    komunikatPrzejecia.hidden = true;

                    pokazKomunikat(
                        komunikat,
                        przejecie
                            ? "Konto zostało utworzone. Potwierdź adres e mail i zaloguj się, a przejmiesz wizytówkę biura."
                            : "Konto zostało utworzone. Sprawdź skrzynkę e mail i potwierdź adres.",
                        "sukces"
                    );
                } catch (error) {
                    console.error(
                        "Błąd rejestracji:",
                        error
                    );

                    const wiadomosc = String(
                        error.message || ""
                    ).toLowerCase();

                    let tresc =
                        "Nie udało się utworzyć konta.";

                    if (wiadomosc.includes("password")) {
                        tresc =
                            "Hasło nie spełnia wymagań bezpieczeństwa.";
                    }

                    if (wiadomosc.includes("email")) {
                        tresc =
                            "Nie udało się użyć podanego adresu e mail.";
                    }

                    if (wiadomosc.includes("database")) {
                        tresc =
                            "Nie udało się zapisać danych biura.";
                    }

                    pokazKomunikat(
                        komunikat,
                        tresc,
                        "blad"
                    );
                } finally {
                    przycisk.disabled = false;
                    przycisk.textContent = "Załóż konto";
                }
            }
        );
    }

    if (formularzLogowania) {
        const poleEmail = document.getElementById(
            "login-email"
        );

        const poleHaslo = document.getElementById(
            "login-haslo"
        );

        const komunikat = document.getElementById(
            "logowanie-komunikat"
        );
        
        const parametry =
            new URLSearchParams(
                window.location.search
            );

        if (
            parametry.get("haslo") ===
            "zmienione"
        ) {
            komunikat.textContent =
                "Hasło zostało zmienione. Możesz się teraz zalogować.";

            komunikat.classList.add(
                "sukces"
            );
        }

        const przycisk = document.getElementById(
            "logowanie-przycisk"
        );

        const sesja =
            await window.klientSupabase.auth.getSession();

        if (sesja.data.session) {
            window.location.href = "../panel/index.html";
            return;
        }

        formularzLogowania.addEventListener(
            "submit",
            async (event) => {
                event.preventDefault();

                ukryjKomunikat(komunikat);

                const email = poleEmail.value
                    .trim()
                    .toLowerCase();

                const haslo = poleHaslo.value;

                if (!email || !poleEmail.validity.valid) {
                    pokazKomunikat(
                        komunikat,
                        "Podaj poprawny adres e mail.",
                        "blad"
                    );

                    poleEmail.focus();
                    return;
                }

                if (!haslo) {
                    pokazKomunikat(
                        komunikat,
                        "Podaj hasło.",
                        "blad"
                    );

                    poleHaslo.focus();
                    return;
                }

                przycisk.disabled = true;
                przycisk.textContent = "Logowanie...";

                try {
                    const wynik =
                        await window.klientSupabase.auth.signInWithPassword({
                            email,
                            password: haslo
                        });

                    if (wynik.error) {
                        throw wynik.error;
                    }

                    if (!wynik.data.session) {
                        throw new Error(
                            "Nie udało się utworzyć sesji."
                        );
                    }

                    window.location.href =
                        "../panel/index.html";
                } catch (error) {
                    console.error(
                        "Błąd logowania:",
                        error
                    );

                    const wiadomosc = String(
                        error.message || ""
                    ).toLowerCase();

                    let tresc =
                        "Nieprawidłowy e mail lub hasło.";

                    if (
                        wiadomosc.includes(
                            "email not confirmed"
                        )
                    ) {
                        tresc =
                            "Najpierw potwierdź adres e mail.";
                    }

                    pokazKomunikat(
                        komunikat,
                        tresc,
                        "blad"
                    );
                } finally {
                    przycisk.disabled = false;
                    przycisk.textContent = "Zaloguj się";
                }
            }
        );
    }
});