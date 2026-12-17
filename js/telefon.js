// Walidacja i formatowanie polskich numerów telefonów.
// Akceptuje: 123456789, 123 456 789, +48 123 456 789, 48123456789, 0048123456789.
// Zapisuje zawsze w formacie: +48 123 456 789.
(function () {
    const PRZYKLAD = "+48 123 456 789";

    function cyfryNumeruPL(wartosc) {
        let cyfry = String(wartosc || "").replace(/\D/g, "");

        if (cyfry.length === 13 && cyfry.startsWith("0048")) {
            cyfry = cyfry.slice(4);
        } else if (cyfry.length === 11 && cyfry.startsWith("48")) {
            cyfry = cyfry.slice(2);
        }

        return cyfry;
    }

    function czyPoprawnyTelefonPL(wartosc) {
        const tekst = String(wartosc || "").trim();

        if (!/^[+\d\s()-]+$/.test(tekst)) {
            return false;
        }

        return /^[1-9]\d{8}$/.test(cyfryNumeruPL(tekst));
    }

    function formatujTelefonPL(wartosc) {
        if (!czyPoprawnyTelefonPL(wartosc)) {
            return null;
        }

        const c = cyfryNumeruPL(wartosc);

        return `+48 ${c.slice(0, 3)} ${c.slice(3, 6)} ${c.slice(6)}`;
    }

    function podepnijPoleTelefonu(pole) {
        if (!pole) {
            return;
        }

        pole.placeholder = PRZYKLAD;
        pole.setAttribute("inputmode", "tel");
        pole.setAttribute("maxlength", "20");
        pole.title = `Polski numer telefonu, np. ${PRZYKLAD}`;

        function sprawdz() {
            const wartosc = pole.value.trim();

            if (!wartosc) {
                pole.setCustomValidity("");
                return;
            }

            const sformatowany = formatujTelefonPL(wartosc);

            if (sformatowany) {
                pole.value = sformatowany;
                pole.setCustomValidity("");
            } else {
                pole.setCustomValidity(
                    `Podaj polski numer telefonu (9 cyfr), np. ${PRZYKLAD}`
                );
            }
        }

        pole.addEventListener("blur", sprawdz);

        pole.addEventListener("input", () => {
            pole.setCustomValidity("");
        });

        if (pole.value) {
            sprawdz();
        }
    }

    window.telefonPL = {
        PRZYKLAD,
        czyPoprawny: czyPoprawnyTelefonPL,
        formatuj: formatujTelefonPL,
        podepnij: podepnijPoleTelefonu
    };
})();
