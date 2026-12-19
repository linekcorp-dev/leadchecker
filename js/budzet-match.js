// Budżet punktów Perfect Match (wspólny dla "Mój profil" i onboardingu).
// Suma ocen ze wszystkich 12 kategorii <= 28 pkt, maks. 3 kategorie z oceną 5.
// Te same limity sprawdza baza (trigger na agencje_match_kategorie).
window.BudzetMatch = (function () {
    const LIMIT_PUNKTOW = 28;
    const LIMIT_GLOWNYCH = 3;
    const OCENA_GLOWNA = 5;

    function policz(poziomy) {
        let punkty = 0;
        let glowne = 0;

        (poziomy || []).forEach((wartosc) => {
            const poziom = Number(wartosc) || 0;

            punkty += poziom;

            if (poziom === OCENA_GLOWNA) {
                glowne += 1;
            }
        });

        return { punkty, glowne };
    }

    // Czy można zmienić ocenę kategorii z "obecny" na "nowy"?
    // Obniżenie oceny jest zawsze dozwolone (także przy starym profilu ponad limitem).
    function czyDozwolony(stan, obecny, nowy) {
        const z = Number(obecny) || 0;
        const na = Number(nowy) || 0;

        if (na <= z) {
            return true;
        }

        if (LIMIT_PUNKTOW - stan.punkty < na - z) {
            return false;
        }

        if (
            na === OCENA_GLOWNA &&
            z !== OCENA_GLOWNA &&
            stan.glowne >= LIMIT_GLOWNYCH
        ) {
            return false;
        }

        return true;
    }

    function czyPrzekroczony(stan) {
        return (
            stan.punkty > LIMIT_PUNKTOW ||
            stan.glowne > LIMIT_GLOWNYCH
        );
    }

    function komunikatPrzekroczenia(stan) {
        if (stan.punkty > LIMIT_PUNKTOW) {
            return `Profil ma ${stan.punkty} pkt, a limit to ${LIMIT_PUNKTOW}. Obniż oceny, aby zapisać zmiany (maks. ${LIMIT_PUNKTOW} pkt).`;
        }

        return `Masz ${stan.glowne} kategorie z oceną 5, a limit to ${LIMIT_GLOWNYCH}. Obniż ocenę w nadmiarowych kategoriach, aby zapisać zmiany.`;
    }

    function element(tag, klasa, tekst) {
        const el = document.createElement(tag);

        if (klasa) {
            el.className = klasa;
        }

        if (tekst) {
            el.textContent = tekst;
        }

        return el;
    }

    // Kompaktowy pasek: punkty X / 28 z paskiem postępu + główne Y / 3 + podpowiedź.
    function utworzPasek(kontener) {
        const pasek = element("div", "budzet-match");
        pasek.setAttribute("role", "group");
        pasek.setAttribute("aria-label", "Budżet punktów Perfect Match");

        const wiersz = element("div", "budzet-match-wiersz");

        const licznikPunktow = element("div", "budzet-match-licznik");
        const wartoscPunktow = element("strong", "budzet-match-wartosc");
        licznikPunktow.append(
            element("span", "", "Wykorzystane punkty:"),
            wartoscPunktow
        );

        const licznikGlownych = element("div", "budzet-match-licznik");
        const wartoscGlownych = element("strong", "budzet-match-wartosc");
        licznikGlownych.append(
            element("span", "", "Główne specjalizacje (5/5):"),
            wartoscGlownych
        );

        wiersz.append(licznikPunktow, licznikGlownych);

        const postep = element("div", "budzet-match-postep");
        postep.setAttribute("role", "progressbar");
        postep.setAttribute("aria-valuemin", "0");
        postep.setAttribute("aria-valuemax", String(LIMIT_PUNKTOW));

        const wypelnienie = element("span");
        postep.appendChild(wypelnienie);

        const podpowiedz = element("p", "budzet-match-podpowiedz");
        podpowiedz.setAttribute("aria-live", "polite");
        podpowiedz.hidden = true;

        pasek.append(wiersz, postep, podpowiedz);

        if (kontener) {
            kontener.innerHTML = "";
            kontener.appendChild(pasek);
        }

        // opcje.brakMiejsca: żadnej pozycji nie da się już dodać (np. onboarding 27/28).
        function odswiez(stan, opcje) {
            const ponadPunkty = stan.punkty > LIMIT_PUNKTOW;
            const ponadGlowne = stan.glowne > LIMIT_GLOWNYCH;

            wartoscPunktow.textContent =
                `${stan.punkty} / ${LIMIT_PUNKTOW} pkt`;
            wartoscGlownych.textContent =
                `${stan.glowne} / ${LIMIT_GLOWNYCH}`;

            licznikPunktow.classList.toggle("przekroczony", ponadPunkty);
            licznikGlownych.classList.toggle("przekroczony", ponadGlowne);
            pasek.classList.toggle("przekroczony", ponadPunkty || ponadGlowne);

            wypelnienie.style.width =
                `${Math.min(100, (stan.punkty / LIMIT_PUNKTOW) * 100)}%`;
            postep.setAttribute("aria-valuenow", String(stan.punkty));

            let tekst = "";

            if (ponadPunkty || ponadGlowne) {
                tekst = komunikatPrzekroczenia(stan);
            } else if (
                stan.punkty === LIMIT_PUNKTOW ||
                (opcje && opcje.brakMiejsca)
            ) {
                tekst =
                    "Osiągnięto limit — obniż ocenę w innej kategorii, aby dodać punkty tutaj.";
            } else if (stan.glowne === LIMIT_GLOWNYCH) {
                tekst =
                    "Osiągnięto limit 3 głównych specjalizacji — obniż ocenę 5 w innej kategorii, aby dać 5 tutaj.";
            }

            podpowiedz.textContent = tekst;
            podpowiedz.hidden = !tekst;
        }

        return { element: pasek, odswiez };
    }

    return {
        LIMIT_PUNKTOW,
        LIMIT_GLOWNYCH,
        OCENA_GLOWNA,
        policz,
        czyDozwolony,
        czyPrzekroczony,
        komunikatPrzekroczenia,
        utworzPasek
    };
})();
