// Warstwa wizualna strony "Mój profil": zakładki, licznik znaków,
// kopiowanie linku, pasek postępu Perfect Match i status zapisu.
// Nie zmienia logiki zapisu z js/profil.js.
document.addEventListener("DOMContentLoaded", () => {
    const formularz = document.getElementById("profil-formularz");

    if (!formularz) {
        return;
    }

    // Pierwsze wejście po przejęciu wizytówki z katalogu (js/panel-auth.js).
    const przejeto = document.getElementById("profil-przejeto");

    if (przejeto) {
        przejeto.hidden =
            new URLSearchParams(window.location.search).get("przejeto") !== "1";
    }

    // Zapis tylko przy zmianie, żeby obserwator DOM nie wpadł w pętlę.
    function ustawTekst(element, tekst) {
        if (element && element.textContent !== tekst) {
            element.textContent = tekst;
        }
    }

    const zakladki = document.querySelectorAll(".profil-zakladka");

    function pokazZakladke(nazwa) {
        zakladki.forEach((zakladka) => {
            const aktywna = zakladka.dataset.zakladka === nazwa;

            zakladka.classList.toggle("aktywna", aktywna);
            zakladka.setAttribute("aria-selected", String(aktywna));

            const panel = document.getElementById(
                zakladka.getAttribute("aria-controls")
            );

            if (panel) {
                panel.hidden = !aktywna;
            }
        });
    }

    zakladki.forEach((zakladka) => {
        zakladka.addEventListener("click", () => {
            pokazZakladke(zakladka.dataset.zakladka);
        });
    });

    // Gdy wymagane pole jest w ukrytej zakładce, przełącz na nią przed walidacją.
    document.querySelectorAll("[data-zapisz]").forEach((przycisk) => {
        przycisk.addEventListener("click", () => {
            const bledne = formularz.querySelector(":invalid");
            const panel = bledne && bledne.closest(".profil-zakladka-panel");

            if (panel && panel.hidden) {
                pokazZakladke(panel.id.replace("zakladka-", ""));
            }
        });
    });

    // Licznik znaków biogramu.
    const opis = document.getElementById("profil-opis");
    const licznikOpisu = document.getElementById("profil-opis-licznik");

    function odswiezLicznikOpisu() {
        if (!opis || !licznikOpisu) {
            return;
        }

        const limit = opis.maxLength > 0 ? opis.maxLength : 1000;

        ustawTekst(licznikOpisu, `${opis.value.length} / ${limit} znaków`);
    }

    if (opis) {
        opis.addEventListener("input", odswiezLicznikOpisu);
    }

    // Nazwa agencji w wizytówce (z pola formularza lub paska górnego).
    const nazwaWizytowki = document.getElementById("profil-wizytowka-nazwa");
    const poleNazwy = document.getElementById("profil-nazwa");
    const nazwaTopbar = document.getElementById("topbar-nazwa-agencji");

    function odswiezNazwe() {
        const tekst =
            (poleNazwy && poleNazwy.value.trim()) ||
            (nazwaTopbar && nazwaTopbar.textContent.trim()) ||
            "";

        if (nazwaWizytowki && tekst && tekst !== "Ładowanie...") {
            ustawTekst(nazwaWizytowki, tekst);
        }
    }

    // Link publiczny: przycisk "Kopiuj link" widoczny tylko przy aktywnym profilu.
    const przyciskPubliczny = document.getElementById("profil-publiczny-przycisk");
    const przyciskKopiuj = document.getElementById("profil-kopiuj-link");

    function odswiezKopiowanie() {
        if (przyciskKopiuj && przyciskPubliczny && przyciskKopiuj.hidden !== przyciskPubliczny.hidden) {
            przyciskKopiuj.hidden = przyciskPubliczny.hidden;
        }
    }

    if (przyciskKopiuj) {
        przyciskKopiuj.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText(przyciskPubliczny.href);
                przyciskKopiuj.textContent = "Skopiowano ✓";
            } catch (blad) {
                przyciskKopiuj.textContent = "Nie udało się skopiować";
            }

            setTimeout(() => {
                przyciskKopiuj.textContent = "Kopiuj link";
            }, 2000);
        });
    }

    // Licznik Perfect Match: odznaka zakładki i pasek postępu.
    const licznikMatch = document.getElementById("profil-match-licznik");
    const licznikZakladki = document.getElementById("profil-zakladka-licznik");
    const postep = document.getElementById("profil-match-postep");

    function odswiezMatch() {
        if (!licznikMatch) {
            return;
        }

        const tekst = licznikMatch.textContent.trim();
        const [aktywne, wszystkie] = tekst.split("/").map((liczba) => Number(liczba));

        ustawTekst(licznikZakladki, tekst);

        const szerokosc = `${Math.round((aktywne / wszystkie) * 100)}%`;

        if (postep && wszystkie > 0 && postep.style.width !== szerokosc) {
            postep.style.width = szerokosc;
        }
    }

    // Status zapisu w przypiętym pasku.
    const status = document.getElementById("profil-zapis-status");
    const komunikat = document.getElementById("profil-komunikat");
    let zaladowano = false;

    function ustawStatus(niezapisane) {
        if (!status) {
            return;
        }

        status.classList.toggle("niezapisane", niezapisane);
        ustawTekst(
            status.querySelector("strong"),
            niezapisane ? "Masz niezapisane zmiany" : "Wszystko zapisane"
        );
    }

    function oznaczZmiane(event) {
        if (!zaladowano) {
            return;
        }

        if (
            event.type === "click" &&
            !event.target.closest(".profil-match-poziom, .profil-miejscowosc button, #profil-miejscowosc-dodaj")
        ) {
            return;
        }

        ustawStatus(true);
    }

    formularz.addEventListener("input", oznaczZmiane);
    formularz.addEventListener("change", oznaczZmiane);
    formularz.addEventListener("click", oznaczZmiane);

    // Wszystko, co ustawia js/profil.js po załadowaniu danych.
    const obserwator = new MutationObserver(() => {
        odswiezLicznikOpisu();
        odswiezNazwe();
        odswiezKopiowanie();
        odswiezMatch();

        if (
            komunikat &&
            !komunikat.hidden &&
            komunikat.style.color === "rgb(6, 118, 71)"
        ) {
            ustawStatus(false);
        }
    });

    obserwator.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["hidden", "style", "href"]
    });

    const aplikacja = document.getElementById("panel-aplikacja");

    // Zmiany liczymy dopiero po wczytaniu profilu.
    const czekajNaProfil = setInterval(() => {
        if (aplikacja && !aplikacja.hidden) {
            clearInterval(czekajNaProfil);
            setTimeout(() => {
                zaladowano = true;
                odswiezLicznikOpisu();
                odswiezNazwe();
            }, 300);
        }
    }, 200);
});
