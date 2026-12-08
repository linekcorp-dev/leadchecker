document.addEventListener(
    "DOMContentLoaded",
    async () => {
        const klient =
            window.klientSupabase;

        const formularz =
            document.getElementById(
                "nowe-haslo-formularz"
            );

        const haslo =
            document.getElementById(
                "nowe-haslo"
            );

        const powtorz =
            document.getElementById(
                "nowe-haslo-powtorz"
            );

        const przycisk =
            document.getElementById(
                "nowe-haslo-przycisk"
            );

        const komunikat =
            document.getElementById(
                "nowe-haslo-komunikat"
            );

        let recoveryAktywne =
            false;

        function pokazKomunikat(
            tresc,
            typ
        ) {
            komunikat.textContent =
                tresc;

            komunikat.className =
                "reset-komunikat " +
                typ;

            komunikat.hidden =
                false;
        }

        function pokazFormularz() {
            recoveryAktywne =
                true;

            formularz.hidden =
                false;

            komunikat.hidden =
                true;
        }

        function zablokujFormularz() {
            recoveryAktywne =
                false;

            formularz.hidden =
                true;

            pokazKomunikat(
                "Ten link do zmiany hasła jest nieprawidłowy, wygasł albo strona została otwarta bezpośrednio.",
                "blad"
            );

            const link =
                document.createElement(
                    "a"
                );

            link.href =
                "reset-hasla.html";

            link.textContent =
                "Wygeneruj nowy link do zmiany hasła";

            link.className =
                "reset-powrot";

            if (
                !document.querySelector(
                    ".reset-link-ponowny"
                )
            ) {
                link.classList.add(
                    "reset-link-ponowny"
                );

                komunikat.insertAdjacentElement(
                    "afterend",
                    link
                );
            }
        }

        const adresPoczatkowy =
            window.location.href;

        const zawieraRecovery =
            adresPoczatkowy.includes(
                "type=recovery"
            );

        const zawieraKod =
            new URL(
                adresPoczatkowy
            ).searchParams.has(
                "code"
            );

        const subskrypcja =
            klient.auth.onAuthStateChange(
                (
                    event,
                    session
                ) => {
                    if (
                        event ===
                            "PASSWORD_RECOVERY" &&
                        session &&
                        session.user
                    ) {
                        pokazFormularz();
                    }
                }
            );

        await new Promise(
            resolve => {
                window.setTimeout(
                    resolve,
                    700
                );
            }
        );

        const wynikSesji =
            await klient.auth
                .getSession();

        const sesja =
            wynikSesji.data
                ? wynikSesji.data.session
                : null;

        if (
            !recoveryAktywne &&
            sesja &&
            sesja.user &&
            (
                zawieraRecovery ||
                zawieraKod
            )
        ) {
            pokazFormularz();
        }

        if (
            !recoveryAktywne
        ) {
            zablokujFormularz();
        }

        formularz.addEventListener(
            "submit",
            async event => {
                event.preventDefault();

                if (
                    !recoveryAktywne
                ) {
                    zablokujFormularz();
                    return;
                }

                komunikat.hidden =
                    true;

                const sprawdzenieSesji =
                    await klient.auth
                        .getSession();

                const aktualnaSesja =
                    sprawdzenieSesji.data
                        ? sprawdzenieSesji
                            .data
                            .session
                        : null;

                if (
                    !aktualnaSesja ||
                    !aktualnaSesja.user
                ) {
                    zablokujFormularz();
                    return;
                }

                const noweHaslo =
                    String(
                        haslo.value ||
                        ""
                    );

                const drugieHaslo =
                    String(
                        powtorz.value ||
                        ""
                    );

                if (
                    noweHaslo.length < 8
                ) {
                    pokazKomunikat(
                        "Hasło musi mieć co najmniej 8 znaków.",
                        "blad"
                    );

                    haslo.focus();

                    return;
                }

                if (
                    noweHaslo !==
                    drugieHaslo
                ) {
                    pokazKomunikat(
                        "Podane hasła nie są takie same.",
                        "blad"
                    );

                    powtorz.focus();

                    return;
                }

                przycisk.disabled =
                    true;

                przycisk.textContent =
                    "Zapisywanie...";

                try {
                    const wynik =
                        await klient.auth
                            .updateUser({
                                password:
                                    noweHaslo
                            });

                    if (
                        wynik.error
                    ) {
                        throw wynik.error;
                    }

                    pokazKomunikat(
                        "Hasło zostało zmienione. Za chwilę przejdziesz do logowania.",
                        "sukces"
                    );

                    await klient.auth
                        .signOut();

                    window.setTimeout(
                        () => {
                            window.location.href =
                                "logowanie.html?haslo=zmienione";
                        },
                        1400
                    );
                } catch (error) {
                    console.error(
                        "Błąd zmiany hasła:",
                        error
                    );

                    zablokujFormularz();
                } finally {
                    przycisk.disabled =
                        false;

                    przycisk.textContent =
                        "Zapisz nowe hasło";
                }
            }
        );

        window.addEventListener(
            "beforeunload",
            () => {
                subskrypcja.data
                    .subscription
                    .unsubscribe();
            }
        );
    }
);