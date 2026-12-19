// Obszar działania w „Moim profilu”: lista podpowiedzi jak na stronie głównej
// (miejscowość + powiat i województwo) oraz wybór całego województwa
// albo całej Polski.
// Moduł nie zmienia zapisu z js/profil.js: wybraną wartość wpisuje w pole
// #profil-miejscowosc i klika „+ Dodaj”, więc walidacja (duplikaty, limit 20)
// i zapis do tabeli miejscowosci_agencji działają jak dotąd.
document.addEventListener("DOMContentLoaded", () => {
    const pole = document.getElementById("profil-miejscowosc");
    const przyciskDodaj = document.getElementById("profil-miejscowosc-dodaj");
    const kontenerTagow = document.getElementById("profil-miejscowosci");

    if (!pole || !przyciskDodaj || !kontenerTagow) {
        return;
    }

    const CALA_POLSKA = "Cała Polska";
    const PREFIKS_WOJ = "województwo ";
    const WOJEWODZTWA = [
        "dolnośląskie", "kujawsko-pomorskie", "lubelskie", "lubuskie",
        "łódzkie", "małopolskie", "mazowieckie", "opolskie",
        "podkarpackie", "podlaskie", "pomorskie", "śląskie",
        "świętokrzyskie", "warmińsko-mazurskie", "wielkopolskie",
        "zachodniopomorskie"
    ];
    const MAKS_WYNIKOW = 8;

    let miejscowosci = [];
    let wyniki = [];
    let aktywny = -1;

    // Natywny <datalist> zastępujemy własną listą.
    pole.removeAttribute("list");
    pole.setAttribute("role", "combobox");
    pole.setAttribute("aria-autocomplete", "list");
    pole.setAttribute("aria-expanded", "false");
    pole.placeholder = "Miejscowość lub województwo";

    const lista = document.createElement("div");
    lista.className = "obszar-lista";
    lista.id = "profil-obszar-lista";
    lista.setAttribute("role", "listbox");
    lista.hidden = true;
    pole.setAttribute("aria-controls", lista.id);
    pole.closest(".profil-miejscowosc-dodawanie").appendChild(lista);

    function normalizuj(tekst) {
        return String(tekst || "")
            .toLocaleLowerCase("pl-PL")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/ł/g, "l")
            .replace(/\s+/g, " ")
            .trim();
    }

    function wybraneWartosci() {
        return Array.from(
            kontenerTagow.querySelectorAll(".profil-miejscowosc > span")
        ).map((element) => element.textContent.trim());
    }

    function usunTag(wartosc) {
        const klucz = normalizuj(wartosc);

        kontenerTagow
            .querySelectorAll(".profil-miejscowosc")
            .forEach((tag) => {
                const tekst = tag.querySelector("span");
                const przycisk = tag.querySelector("button");

                if (tekst && przycisk && normalizuj(tekst.textContent) === klucz) {
                    przycisk.click();
                }
            });
    }

    function dodaj(wartosc) {
        const wybrane = wybraneWartosci();

        if (wartosc === CALA_POLSKA) {
            // Cała Polska obejmuje wszystko inne.
            wybrane.forEach(usunTag);
        } else if (wybrane.includes(CALA_POLSKA)) {
            usunTag(CALA_POLSKA);
        }

        pole.value = wartosc;
        przyciskDodaj.click();
        zamknij();
    }

    function opcjeObszaru(zapytanie) {
        const opcje = [];
        const cala = { typ: "kraj", wartosc: CALA_POLSKA, opis: "Przyjmujesz zgłoszenia z całego kraju" };

        if (!zapytanie) {
            opcje.push(cala);
            WOJEWODZTWA.forEach((woj) => {
                opcje.push({ typ: "woj", wartosc: PREFIKS_WOJ + woj, opis: "Wszystkie miejscowości w województwie" });
            });
            return opcje;
        }

        if ("cala polska".startsWith(zapytanie) || "polska".startsWith(zapytanie)) {
            opcje.push(cala);
        }

        WOJEWODZTWA.forEach((woj) => {
            const n = normalizuj(woj);
            if (n.startsWith(zapytanie) || ("wojewodztwo " + n).startsWith(zapytanie) || ("woj " + n).startsWith(zapytanie)) {
                opcje.push({ typ: "woj", wartosc: PREFIKS_WOJ + woj, opis: "Wszystkie miejscowości w województwie" });
            }
        });

        return opcje;
    }

    function znajdzMiejscowosci(zapytanie) {
        if (zapytanie.length < 2) {
            return [];
        }

        const naPoczatku = [];
        const wSrodku = [];

        miejscowosci.forEach((m) => {
            const indeks = m.klucz.indexOf(zapytanie);
            if (indeks === 0) {
                naPoczatku.push(m);
            } else if (indeks > 0) {
                wSrodku.push(m);
            }
        });

        return naPoczatku.concat(wSrodku).slice(0, MAKS_WYNIKOW).map((m) => ({
            typ: "miasto",
            wartosc: m.nazwa,
            opis: `powiat ${m.powiat}, woj. ${m.wojewodztwo}`
        }));
    }

    function ustawAktywny(indeks) {
        const opcje = lista.querySelectorAll(".obszar-opcja");
        if (!opcje.length) {
            aktywny = -1;
            return;
        }

        aktywny = (indeks + opcje.length) % opcje.length;

        opcje.forEach((opcja, i) => {
            const czy = i === aktywny;
            opcja.classList.toggle("aktywna", czy);
            opcja.setAttribute("aria-selected", String(czy));
            if (czy) {
                pole.setAttribute("aria-activedescendant", opcja.id);
                opcja.scrollIntoView({ block: "nearest" });
            }
        });
    }

    function otworz() {
        lista.hidden = false;
        pole.setAttribute("aria-expanded", "true");
    }

    function zamknij() {
        lista.hidden = true;
        aktywny = -1;
        pole.setAttribute("aria-expanded", "false");
        pole.removeAttribute("aria-activedescendant");
    }

    function renderuj() {
        const zapytanie = normalizuj(pole.value);
        const wybrane = wybraneWartosci().map(normalizuj);

        wyniki = opcjeObszaru(zapytanie)
            .concat(znajdzMiejscowosci(zapytanie))
            .filter((opcja) => !wybrane.includes(normalizuj(opcja.wartosc)));

        lista.innerHTML = "";

        if (!wyniki.length) {
            if (zapytanie.length >= 2) {
                const pusto = document.createElement("div");
                pusto.className = "obszar-pusto";
                pusto.textContent = "Brak takiej miejscowości na liście.";
                lista.appendChild(pusto);
                otworz();
            } else {
                zamknij();
            }
            return;
        }

        wyniki.forEach((opcja, i) => {
            const przycisk = document.createElement("button");
            przycisk.type = "button";
            przycisk.tabIndex = -1;
            przycisk.id = `profil-obszar-opcja-${i}`;
            przycisk.className = `obszar-opcja obszar-opcja-${opcja.typ}`;
            przycisk.setAttribute("role", "option");
            przycisk.setAttribute("aria-selected", "false");

            const nazwa = document.createElement("span");
            nazwa.className = "obszar-opcja-nazwa";
            nazwa.textContent = opcja.typ === "woj"
                ? "Całe " + opcja.wartosc
                : opcja.wartosc;

            const opis = document.createElement("span");
            opis.className = "obszar-opcja-opis";
            opis.textContent = opcja.opis;

            przycisk.append(nazwa, opis);
            przycisk.addEventListener("pointerdown", (event) => {
                event.preventDefault();
                dodaj(opcja.wartosc);
            });

            lista.appendChild(przycisk);
        });

        otworz();
        aktywny = -1;
    }

    pole.addEventListener("input", renderuj);
    pole.addEventListener("focus", renderuj);
    pole.addEventListener("blur", () => window.setTimeout(zamknij, 120));

    // Faza capture na dokumencie: obsługujemy strzałki i Enter, zanim
    // js/profil.js doda wpisany tekst bez wyboru z listy.
    document.addEventListener(
        "keydown",
        (event) => {
            if (event.target !== pole || lista.hidden) {
                return;
            }

            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                ustawAktywny(aktywny + (event.key === "ArrowDown" ? 1 : -1));
            } else if (event.key === "Enter" && wyniki.length) {
                event.preventDefault();
                event.stopPropagation();
                dodaj(wyniki[aktywny >= 0 ? aktywny : 0].wartosc);
            } else if (event.key === "Escape") {
                zamknij();
            }
        },
        true
    );

    fetch("../dane/miejscowosci_polska.json?v=teryt-2026")
        .then((odpowiedz) => (odpowiedz.ok ? odpowiedz.json() : []))
        .then((dane) => {
            if (!Array.isArray(dane)) {
                return;
            }

            miejscowosci = dane
                .filter((m) => m && m.nazwa)
                .map((m) => ({
                    nazwa: m.nazwa,
                    powiat: m.powiat || "",
                    wojewodztwo: m.wojewodztwo || "",
                    klucz: normalizuj(m.nazwa)
                }));

            if (document.activeElement === pole) {
                renderuj();
            }
        })
        .catch((error) => {
            console.warn("Nie udało się pobrać listy miejscowości.", error);
        });
});
