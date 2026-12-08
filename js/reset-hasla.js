document.addEventListener(
    "DOMContentLoaded",
    () => {
        const klient =
            window.klientSupabase;

        const formularz =
            document.getElementById(
                "reset-formularz"
            );

        const email =
            document.getElementById(
                "reset-email"
            );

        const przycisk =
            document.getElementById(
                "reset-przycisk"
            );

        const komunikat =
            document.getElementById(
                "reset-komunikat"
            );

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

        formularz.addEventListener(
            "submit",
            async event => {
                event.preventDefault();

                komunikat.hidden =
                    true;

                const adresEmail =
                    String(
                        email.value ||
                        ""
                    )
                        .trim()
                        .toLowerCase();

                if (
                    !adresEmail ||
                    !adresEmail.includes("@")
                ) {
                    pokazKomunikat(
                        "Podaj poprawny adres email.",
                        "blad"
                    );

                    email.focus();

                    return;
                }

                przycisk.disabled =
                    true;

                przycisk.textContent =
                    "Wysyłanie...";

                try {
                    const lokalnie =
                        window.location.hostname ===
                            "127.0.0.1" ||
                        window.location.hostname ===
                            "localhost";

                    const redirectTo =
                        lokalnie
                            ? (
                                window.location.origin +
                                "/agencja/nowe-haslo.html"
                            )
                            : (
                                "https://leadchecker.pl/agencja/nowe-haslo.html"
                            );

                    const wynik =
                        await klient.auth
                            .resetPasswordForEmail(
                                adresEmail,
                                {
                                    redirectTo:
                                        redirectTo
                                }
                            );

                    if (
                        wynik.error
                    ) {
                        throw wynik.error;
                    }

                    pokazKomunikat(
                        "Jeżeli konto z tym adresem istnieje, wysłaliśmy wiadomość z linkiem do zmiany hasła.",
                        "sukces"
                    );

                    email.value =
                        "";
                } catch (error) {
                    console.error(
                        "Błąd resetowania hasła:",
                        error
                    );

                    pokazKomunikat(
                        "Nie udało się wysłać wiadomości. Spróbuj ponownie za chwilę.",
                        "blad"
                    );
                } finally {
                    przycisk.disabled =
                        false;

                    przycisk.textContent =
                        "Wyślij link do zmiany hasła";
                }
            }
        );
    }
);