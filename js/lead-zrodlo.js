// Wspólne elementy leada w panelu agencji (Moje Leady + Pulpit):
// badge źródła (lead_category + match_score), priorytety sprzedającego, licznik SLA.
(function () {
    const ZRODLA = {
        PERFECT_MATCH: { klasa: "perfect", nazwa: "Perfect Match" },
        PREFERRED: { klasa: "wyrozniony", nazwa: "Wyróżniony" },
        AUTOMATIC: { klasa: "automatyczny", nazwa: "Automatyczny" },
        DIRECT: { klasa: "bezposredni", nazwa: "Bezpośredni" }
    };

    function utworzBadge(lead) {
        const zrodlo = ZRODLA[String(lead.lead_category || "").toUpperCase()];

        if (!zrodlo) {
            return null;
        }

        const badge = document.createElement("span");
        badge.className = `ds-pigulka lead-zrodlo lead-zrodlo-${zrodlo.klasa}`;

        const wynik = Number(lead.match_score);
        badge.textContent =
            zrodlo.klasa === "perfect" && lead.match_score !== null && Number.isFinite(wynik)
                ? `${zrodlo.nazwa} · ${Math.round(wynik)}%`
                : zrodlo.nazwa;

        return badge;
    }

    function utworzPriorytety(kryteria) {
        const lista = (Array.isArray(kryteria) ? kryteria : []).slice(0, 3);

        if (!lista.length) {
            return null;
        }

        const kontener = document.createElement("div");
        kontener.className = "lead-priorytety";

        const etykieta = document.createElement("span");
        etykieta.className = "lead-priorytety-etykieta";
        etykieta.textContent = "Priorytety sprzedającego";

        const tagi = document.createElement("div");
        tagi.className = "lead-priorytety-tagi";

        lista.forEach((nazwa, indeks) => {
            const tag = document.createElement("span");
            tag.className = "lead-priorytet";
            tag.textContent = `${indeks + 1}. ${nazwa}`;
            tagi.appendChild(tag);
        });

        kontener.append(etykieta, tagi);
        return kontener;
    }

    // "1h 42 min" / "12 min" / null gdy termin minął
    function formatujSla(termin) {
        const koniec = new Date(termin).getTime();

        if (!Number.isFinite(koniec)) {
            return null;
        }

        const minuty = Math.ceil((koniec - Date.now()) / 60000);

        if (minuty <= 0) {
            return null;
        }

        const godziny = Math.floor(minuty / 60);
        const reszta = minuty % 60;

        return godziny > 0 ? `${godziny}h ${reszta} min` : `${reszta} min`;
    }

    function odswiezSla(element) {
        const czas = formatujSla(element.dataset.leadSla);
        element.textContent = czas ? `Czas na reakcję: ${czas}` : "Termin minął";
        element.classList.toggle("lead-sla-minal", !czas);
    }

    function utworzSla(termin) {
        const element = document.createElement("span");
        element.className = "lead-sla";
        element.dataset.leadSla = termin;
        odswiezSla(element);
        return element;
    }

    function odswiezWszystkieSla() {
        document.querySelectorAll("[data-lead-sla]").forEach(odswiezSla);
    }

    window.LeadZrodlo = {
        utworzBadge,
        utworzPriorytety,
        utworzSla,
        odswiezWszystkieSla
    };
})();
