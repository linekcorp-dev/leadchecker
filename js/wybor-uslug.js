// Komponent wyboru usług agencji: 3 grupy, do 3 "★ Główne" (primary)
// i do 3 "+ Dodatkowe" (secondary).
// Kliknięcie przełącza: brak → ★ Główne → + Dodatkowe → brak
// (pomija poziom, którego limit jest już wyczerpany).
window.utworzWyborUslug = function (kontener, opcje) {
    const ustawienia = Object.assign(
        {
            slownik: window.SLOWNIK_MATCH,
            limitGlownych: 3,
            limitDodatkowych: 3,
            wybrane: {},
            poZmianie: null
        },
        opcje || {}
    );

    const stan = {};

    Object.keys(ustawienia.wybrane).forEach((kod) => {
        const priorytet = ustawienia.wybrane[kod];

        if (priorytet === "primary" || priorytet === "secondary") {
            stan[kod] = priorytet;
        }
    });

    function policz(priorytet) {
        return Object.values(stan).filter(
            (wartosc) => wartosc === priorytet
        ).length;
    }

    function nastepnyStan(obecny) {
        const kolejnosc = [null, "primary", "secondary"];
        let indeks = kolejnosc.indexOf(obecny || null);

        for (let krok = 0; krok < kolejnosc.length; krok += 1) {
            indeks = (indeks + 1) % kolejnosc.length;

            const kandydat = kolejnosc[indeks];

            if (kandydat === null) {
                return null;
            }

            const limit =
                kandydat === "primary"
                    ? ustawienia.limitGlownych
                    : ustawienia.limitDodatkowych;

            if (policz(kandydat) < limit) {
                return kandydat;
            }
        }

        return null;
    }

    kontener.innerHTML = "";
    kontener.classList.add("wybor-uslug");

    const naglowek = document.createElement("div");
    naglowek.className = "wybor-uslug-naglowek";

    const tekst = document.createElement("div");

    const tytul = document.createElement("strong");
    tytul.textContent = "W czym specjalizuje się Twoje biuro?";

    const podtytul = document.createElement("p");
    podtytul.textContent =
        "Kliknij raz, aby oznaczyć główną przewagę (★), drugi raz, aby oznaczyć usługę dodatkową (+), trzeci raz, aby odznaczyć.";

    tekst.append(tytul, podtytul);

    const liczniki = document.createElement("div");
    liczniki.className = "wybor-uslug-liczniki";

    const licznikGlowne = document.createElement("span");
    licznikGlowne.className = "wybor-uslug-licznik glowne";

    const licznikDodatkowe = document.createElement("span");
    licznikDodatkowe.className = "wybor-uslug-licznik dodatkowe";

    liczniki.append(licznikGlowne, licznikDodatkowe);
    naglowek.append(tekst, liczniki);
    kontener.appendChild(naglowek);

    const przyciski = {};

    ustawienia.slownik.grupy.forEach((grupa, indeksGrupy) => {
        const sekcja = document.createElement("fieldset");
        sekcja.className = "wybor-uslug-grupa";

        const legenda = document.createElement("legend");
        legenda.textContent = `${indeksGrupy + 1}. ${grupa.nazwa}`;
        sekcja.appendChild(legenda);

        const siatka = document.createElement("div");
        siatka.className = "wybor-uslug-siatka";

        ustawienia.slownik.kryteria
            .filter((kryterium) => kryterium.grupa === grupa.kod)
            .forEach((kryterium) => {
                const przycisk = document.createElement("button");
                przycisk.type = "button";
                przycisk.className = "wybor-uslug-chip";
                przycisk.dataset.kod = kryterium.kod;

                const znak = document.createElement("span");
                znak.className = "wybor-uslug-znak";
                znak.setAttribute("aria-hidden", "true");

                const nazwa = document.createElement("span");
                nazwa.textContent = kryterium.etykietaBiura;

                przycisk.append(znak, nazwa);

                przycisk.addEventListener("click", () => {
                    const nowy = nastepnyStan(stan[kryterium.kod]);

                    if (nowy) {
                        stan[kryterium.kod] = nowy;
                    } else {
                        delete stan[kryterium.kod];
                    }

                    odswiez();
                });

                przyciski[kryterium.kod] = przycisk;
                siatka.appendChild(przycisk);
            });

        sekcja.appendChild(siatka);
        kontener.appendChild(sekcja);
    });

    function odswiez() {
        const glowne = policz("primary");
        const dodatkowe = policz("secondary");

        licznikGlowne.textContent =
            `★ Główne: ${glowne}/${ustawienia.limitGlownych}`;

        licznikDodatkowe.textContent =
            `+ Dodatkowe: ${dodatkowe}/${ustawienia.limitDodatkowych}`;

        licznikGlowne.classList.toggle(
            "komplet",
            glowne === ustawienia.limitGlownych
        );

        Object.keys(przyciski).forEach((kod) => {
            const przycisk = przyciski[kod];
            const priorytet = stan[kod] || null;
            const znak = przycisk.querySelector(".wybor-uslug-znak");

            przycisk.classList.toggle("glowne", priorytet === "primary");
            przycisk.classList.toggle("dodatkowe", priorytet === "secondary");

            znak.textContent =
                priorytet === "primary"
                    ? "★"
                    : priorytet === "secondary"
                        ? "+"
                        : "";

            const opis =
                priorytet === "primary"
                    ? "główna przewaga"
                    : priorytet === "secondary"
                        ? "usługa dodatkowa"
                        : "nie wybrano";

            przycisk.setAttribute(
                "aria-label",
                `${przycisk.textContent.replace(/^[★+]/, "").trim()}: ${opis}`
            );

            przycisk.setAttribute(
                "aria-pressed",
                priorytet ? "true" : "false"
            );
        });

        if (typeof ustawienia.poZmianie === "function") {
            ustawienia.poZmianie(pobierzWybor());
        }
    }

    function pobierzWybor() {
        return Object.keys(stan).map((kod) => ({
            kod,
            priorytet: stan[kod]
        }));
    }

    odswiez();

    return {
        pobierzWybor,
        czyKompletny() {
            return policz("primary") === ustawienia.limitGlownych;
        },
        liczbaGlownych() {
            return policz("primary");
        }
    };
};
