// Publiczna wizytówka agencji: agencja/profil.html?slug=<slug>
// (oraz /agencja/<slug> przekierowane przez 404.html).
// Właściciel zalogowany w panelu widzi podgląd także nieopublikowanego profilu.
(function () {
    "use strict";

    const klient = window.klientSupabase;
    const $ = (selektor) => document.querySelector(selektor);

    const ladowanie = $("[data-profil-ladowanie]");
    const blad = $("[data-profil-blad]");
    const tresc = $("[data-profil-tresc]");

    const WZOR_SLUGA = /^[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?$/;

    function pobierzSlug() {
        const zParametru = String(
            new URLSearchParams(window.location.search).get("slug") || ""
        ).trim().toLowerCase();

        if (zParametru && WZOR_SLUGA.test(zParametru)) {
            return zParametru;
        }

        const czesci = window.location.pathname
            .split("/")
            .map((czesc) => String(czesc || "").trim().toLowerCase())
            .filter(Boolean);

        const zeSciezki = czesci[czesci.length - 1] || "";

        if (
            zeSciezki &&
            zeSciezki !== "agencja" &&
            zeSciezki !== "profil.html" &&
            WZOR_SLUGA.test(zeSciezki)
        ) {
            return zeSciezki;
        }

        return "";
    }

    const slug = pobierzSlug();

    function inicjaly(nazwa) {
        return String(nazwa || "")
            .trim()
            .split(/\s+/)
            .filter((slowo) => /[\p{L}\d]/u.test(slowo))
            .slice(0, 2)
            .map((slowo) => slowo.charAt(0).toUpperCase())
            .join("");
    }

    function pokazBlad() {
        ladowanie.hidden = true;
        tresc.hidden = true;
        blad.hidden = false;
    }

    function pokazTresc() {
        ladowanie.hidden = true;
        blad.hidden = true;
        tresc.hidden = false;
    }

    function ustawTagi(kontener, pusto, lista) {
        kontener.replaceChildren();

        lista.forEach((tekst) => {
            const tag = document.createElement("span");
            tag.textContent = tekst;
            kontener.appendChild(tag);
        });

        pusto.hidden = lista.length > 0;
    }

    // ---------- Okno „Skontaktuj się z biurem” (lead DIRECT) ----------

    const KLUCZ_KONTAKTU = "leadchecker_kontakt_agencji_" + slug;
    const WAZNOSC_KONTAKTU_MS = 30 * 24 * 60 * 60 * 1000;

    function pokazKrok(nazwa) {
        document.querySelectorAll(".wizytowka-krok").forEach((krok) => {
            krok.hidden = krok.dataset.krok !== nazwa;
        });
    }

    function zapamietajKontakt(dane) {
        try {
            localStorage.setItem(KLUCZ_KONTAKTU, JSON.stringify({
                telefon: dane.telefon || "",
                email: dane.email || "",
                zapisano: Date.now()
            }));
        } catch (blad) {
            // brak localStorage – kontakt pokażemy tylko w tej sesji
        }
    }

    function odczytajZapamietanyKontakt() {
        try {
            const zapis = JSON.parse(localStorage.getItem(KLUCZ_KONTAKTU) || "null");

            if (!zapis || Date.now() - Number(zapis.zapisano || 0) > WAZNOSC_KONTAKTU_MS) {
                return null;
            }

            return zapis;
        } catch (blad) {
            return null;
        }
    }

    function odslonKontakt(dane) {
        renderujKontakt(dane, "");
        pokazKrok("sukces");
    }

    // Dane biura zwrócone przez utworz_lead_direct: link + przycisk kopiowania.
    function utworzDana(etykieta, wartosc, href) {
        const wiersz = document.createElement("div");
        wiersz.className = "kontakt-dana";

        const link = document.createElement("a");
        link.href = href;

        const opis = document.createElement("span");
        opis.textContent = etykieta;
        link.append(opis, wartosc);

        const kopiuj = document.createElement("button");
        kopiuj.type = "button";
        kopiuj.className = "ds-btn ds-btn-secondary ds-btn-sm";
        kopiuj.textContent = "Kopiuj";
        kopiuj.setAttribute("aria-label", "Kopiuj: " + etykieta);

        kopiuj.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText(wartosc);
                kopiuj.textContent = "Skopiowano";
            } catch (blad) {
                kopiuj.textContent = "Nie udało się";
            }

            setTimeout(() => {
                kopiuj.textContent = "Kopiuj";
            }, 2000);
        });

        wiersz.append(link, kopiuj);
        return wiersz;
    }

    // Stan sukcesu w oknie i w karcie. Bez telefonu i e-maila (biuro
    // z katalogu) zostaje samo potwierdzenie przyjęcia zgłoszenia.
    function pokazSukces(dane) {
        const telefon = String(dane.telefon || "").trim();
        const email = String(dane.email || "").trim();
        const odkryte = $("[data-odkryte-dane]");

        odkryte.replaceChildren();

        if (telefon) {
            odkryte.appendChild(utworzDana("Telefon", telefon, "tel:" + telefon.replace(/\s+/g, "")));
        }

        if (email) {
            odkryte.appendChild(utworzDana("E-mail", email, "mailto:" + email));
        }

        const saDane = Boolean(telefon || email);
        odkryte.hidden = !saDane;

        $("[data-sukces-tekst]").textContent = saDane
            ? "Prośba o kontakt została wysłana. Twoje dane trafiły wyłącznie do tego biura. Zero spamu."
            : "Przyjęliśmy Twoje zgłoszenie. Skontaktujemy się z Tobą w sprawie tej nieruchomości, a Twoje dane przekażemy wyłącznie temu biuru. Zero spamu.";

        if (saDane) {
            zapamietajKontakt(dane);
            odslonKontakt(dane);
        } else {
            $("[data-karta-sukces-tytul]").textContent = "Dziękujemy! Przyjęliśmy zgłoszenie.";
            $("[data-karta-sukces-opis]").textContent = "Skontaktujemy się z Tobą w sprawie tej nieruchomości.";
            pokazKrok("sukces");
        }

        $('[data-kontakt-widok="wybor"]').hidden = true;
        $('[data-kontakt-widok="sukces"]').hidden = false;
        $("#kontaktTytul").textContent = "Dziękujemy!";
        $("#kontaktTytul").focus();
    }

    function ustawOkno(profil, nieprzejete, trybPodgladu) {
        const okno = $("[data-kontakt-okno]");
        const formularz = $("[data-kontakt-formularz]");
        const bladEl = $("[data-blad-formularza]");
        const przycisk = $("[data-wyslij]");
        // Nie obiecujemy odkrycia danych, których nie mamy w bazie.
        const etykietaWyslij = nieprzejete
            ? "Poproś o kontakt z tym biurem"
            : "Poproś o kontakt i odkryj dane biura";

        przycisk.textContent = etykietaWyslij;
        $("[data-kontakt-biuro]").textContent = String(profil.nazwa || "").trim() || "Biuro nieruchomości";

        if (nieprzejete) {
            $("[data-opis-szybki]").textContent = "Zostaw dane, a zajmiemy się kontaktem z tym biurem.";
        }

        if (window.telefonPL) {
            window.telefonPL.podepnij(formularz.elements.telefon);
        }

        function pokazBladFormularza(tekst) {
            bladEl.textContent = tekst;
            bladEl.hidden = !tekst;
        }

        $("[data-otworz-kontakt]").addEventListener("click", () => okno.showModal());

        okno.querySelectorAll("[data-kontakt-zamknij]").forEach((element) => {
            element.addEventListener("click", () => okno.close());
        });

        // Klik w tło: tylko gdy naciśnięcie też zaczęło się na tle
        // (zaznaczanie tekstu myszą nie może zamknąć okna).
        let naTle = false;

        okno.addEventListener("pointerdown", (event) => {
            naTle = event.target === okno;
        });

        okno.addEventListener("click", (event) => {
            if (naTle && event.target === okno) {
                okno.close();
            }
        });

        okno.querySelectorAll('[name="kontakt-opcja"]').forEach((opcja) => {
            opcja.addEventListener("change", () => {
                okno.querySelectorAll("[data-kontakt-panel]").forEach((panel) => {
                    panel.hidden = panel.dataset.kontaktPanel !== opcja.value;
                });
            });
        });

        ["input", "change"].forEach((zdarzenie) => {
            formularz.addEventListener(zdarzenie, (event) => {
                event.target.removeAttribute("aria-invalid");
            });
        });

        formularz.addEventListener("submit", async (event) => {
            event.preventDefault();

            if (przycisk.disabled) {
                return;
            }

            pokazBladFormularza("");

            const pola = formularz.elements;
            const telefon = window.telefonPL
                ? window.telefonPL.formatuj(pola.telefon.value)
                : pola.telefon.value.trim();

            Array.from(pola).forEach((pole) => pole.removeAttribute("aria-invalid"));

            const bledy = [];

            if (pola.imie.value.trim().length < 2) {
                bledy.push([pola.imie, "Podaj swoje imię."]);
            }

            if (!telefon) {
                bledy.push([pola.telefon, "Podaj poprawny numer telefonu, np. +48 123 456 789."]);
            }

            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(pola.email.value.trim())) {
                bledy.push([pola.email, "Podaj poprawny adres e-mail."]);
            }

            if (!pola.zgoda.checked) {
                bledy.push([pola.zgoda, "Zaznacz zgodę na przekazanie danych biuru."]);
            }

            if (bledy.length) {
                bledy.forEach(([pole]) => pole.setAttribute("aria-invalid", "true"));
                pokazBladFormularza(bledy[0][1]);
                bledy[0][0].focus();
                return;
            }

            if (trybPodgladu) {
                pokazBladFormularza("To tylko podgląd. W trybie właściciela formularz nie wysyła danych.");
                return;
            }

            przycisk.disabled = true;
            przycisk.textContent = "Wysyłanie...";

            let wynik;

            try {
                wynik = await klient.rpc("utworz_lead_direct", {
                    p_agency_slug: slug,
                    p_imie: pola.imie.value.trim(),
                    p_telefon: telefon,
                    p_email: pola.email.value.trim(),
                    p_wiadomosc: pola.wiadomosc.value.trim(),
                    p_zgoda_rodo: true,
                    p_tresc_zgody: $("[data-tresc-zgody]").textContent.trim()
                });
            } catch (error) {
                wynik = { error };
            }

            przycisk.disabled = false;
            przycisk.textContent = etykietaWyslij;

            if (wynik.error || !wynik.data) {
                console.error("Prośba o kontakt nie została zapisana:", wynik.error);
                pokazBladFormularza(
                    (wynik.error && /Zbyt wiele/.test(wynik.error.message || ""))
                        ? "Zbyt wiele prób. Spróbuj ponownie za godzinę."
                        : "Nie udało się wysłać. Sprawdź dane i spróbuj ponownie."
                );
                return;
            }

            pokazSukces(wynik.data);
        });
    }

    // ---------- Render ----------

    function renderujSeo(profil) {
        const nazwa = String(profil.nazwa || "").trim();

        if (!nazwa) {
            return;
        }

        document.title = nazwa + " | Agencja nieruchomości | LeadChecker";

        const opis = $('meta[name="description"]');

        if (opis) {
            opis.setAttribute(
                "content",
                nazwa + " w LeadChecker. Sprawdź obszar działania, specjalizacje i profil biura."
            );
        }
    }

    function renderujHero(profil) {
        const nazwa = String(profil.nazwa || "").trim() || "Agencja nieruchomości";
        const logo = String(profil.urlLogo || "").trim();
        const obraz = $("[data-agencja-logo]");
        const inicjalyEl = $("[data-agencja-inicjaly]");

        $("[data-agencja-nazwa]").textContent = nazwa;
        inicjalyEl.textContent = inicjaly(nazwa) || "LC";

        if (logo) {
            obraz.src = logo;
            obraz.alt = "Logo " + nazwa;
            obraz.hidden = false;
            inicjalyEl.hidden = true;
        }

        const miasta = profil.miejscowosci || [];
        const lokalizacje = $("[data-agencja-lokalizacje]");

        if (miasta.length) {
            lokalizacje.textContent =
                miasta.slice(0, 3).join(", ") +
                (miasta.length > 3 ? " i " + (miasta.length - 3) + " więcej" : "");
            lokalizacje.hidden = false;
        }
    }

    function renderujOpis(profil, podglad) {
        const element = $("[data-agencja-opis]");
        const opis = String(profil.opis || "").trim();

        element.classList.toggle("wizytowka-placeholder", !opis);

        if (opis) {
            element.textContent = opis;
        } else if (podglad) {
            element.textContent = "Dodaj opis swojej agencji w ustawieniach profilu.";
        } else {
            element.textContent = "Agencja nie dodała jeszcze opisu swojej działalności.";
        }
    }

    function renderujKontakt(dane, uwaga) {
        const kontener = $("[data-agencja-kontakt]");
        const telefon = String(dane.telefon || "").trim();
        const email = String(dane.email || "").trim();

        if (!telefon && !email) {
            return;
        }

        kontener.replaceChildren();
        kontener.classList.add("odblokowane");

        function pole(etykieta, wartosc, href) {
            const link = document.createElement("a");
            link.className = "wizytowka-kontakt-pole";
            link.href = href;

            const opis = document.createElement("span");
            opis.textContent = etykieta;

            const tekst = document.createElement("strong");
            tekst.textContent = wartosc;

            link.append(opis, tekst);
            kontener.appendChild(link);
        }

        if (telefon) {
            pole("Telefon", telefon, "tel:" + telefon.replace(/\s+/g, ""));
        }

        if (email) {
            pole("E-mail", email, "mailto:" + email);
        }

        $("[data-agencja-kontakt-info]").textContent = uwaga;

        const nip = String(dane.nip || "").trim();

        if (nip) {
            const nipEl = $("[data-agencja-nip]");
            nipEl.textContent = "NIP: " + nip;
            nipEl.hidden = false;
        }
    }

    function formatujCene(wartosc) {
        const liczba = Number(wartosc);

        if (!Number.isFinite(liczba) || liczba <= 0) {
            return "";
        }

        return new Intl.NumberFormat("pl-PL", {
            style: "currency",
            currency: "PLN",
            maximumFractionDigits: 0
        }).format(liczba);
    }

    function renderujOgloszenia(lista) {
        if (!Array.isArray(lista) || !lista.length) {
            return;
        }

        const kontener = $("[data-agencja-ogloszenia]");
        kontener.replaceChildren();

        lista.forEach((ogloszenie) => {
            const karta = document.createElement(ogloszenie.urlZrodlowy ? "a" : "article");
            karta.className = "wizytowka-ogloszenie";

            const url = String(ogloszenie.urlZrodlowy || "");

            if (/^https:\/\//.test(url)) {
                karta.href = url;
                karta.target = "_blank";
                karta.rel = "noopener noreferrer";
            }

            const zdjecie = String(ogloszenie.urlZdjecia || "");

            if (/^https:\/\//.test(zdjecie)) {
                const img = document.createElement("img");
                img.src = zdjecie;
                img.alt = "";
                img.loading = "lazy";
                karta.appendChild(img);
            }

            const opis = document.createElement("div");
            const tytul = document.createElement("strong");
            tytul.textContent = ogloszenie.tytul || "Oferta nieruchomości";

            const szczegoly = document.createElement("span");
            szczegoly.textContent = [
                ogloszenie.miejscowosc,
                ogloszenie.metrazM ? ogloszenie.metrazM + " m²" : "",
                formatujCene(ogloszenie.cenaPln)
            ].filter(Boolean).join(" · ");

            opis.append(tytul, szczegoly);
            karta.appendChild(opis);
            kontener.appendChild(karta);
        });

        $("[data-agencja-ogloszenia-licznik]").textContent = "(" + lista.length + ")";
        $("[data-agencja-ogloszenia-sekcja]").hidden = false;
    }

    function renderujPodglad(publiczny) {
        const pasek = $("[data-wizytowka-podglad]");
        pasek.hidden = false;

        if (!publiczny) {
            $("[data-wizytowka-podglad-opis]").textContent =
                "— profil nie jest jeszcze publiczny, klienci go nie widzą";
        }
    }

    // Biuro z katalogu nie ma konta: bez odznaki partnera i bez zakrytych
    // danych (nie mamy jego telefonu ani e-maila), z paskiem przejęcia.
    function renderujNieprzejete(profil) {
        const status = $("[data-agencja-status]");
        status.textContent = "Biuro z regionu";
        status.classList.remove("wizytowka-odznaka-aktywna");

        $("[data-agencja-specjalizacje-sekcja]").hidden = true;
        $("[data-agencja-kontakt]").hidden = true;
        $("[data-wizytowka-przejmij-link]").href =
            "rejestracja.html?nip=" + encodeURIComponent(String(profil.nip || ""));
        $("[data-wizytowka-przejmij]").hidden = false;

        if (!String(profil.opis || "").trim()) {
            $("[data-agencja-opis]").textContent = "To biuro nie ma jeszcze opisu.";
        }
    }

    // ---------- Dane ----------

    async function pobierzPodgladWlasciciela() {
        try {
            const sesja = await klient.auth.getSession();
            const uzytkownik = sesja.data && sesja.data.session && sesja.data.session.user;

            if (!uzytkownik) {
                return null;
            }

            const wynik = await klient
                .from("agencje")
                .select("id, nazwa, nip, email, telefon, opis, url_logo, slug, profil_publiczny")
                .eq("id_wlasciciela", uzytkownik.id)
                .maybeSingle();

            if (wynik.error || !wynik.data || wynik.data.slug !== slug) {
                return null;
            }

            const agencja = wynik.data;

            const [miasta, match] = await Promise.all([
                klient
                    .from("miejscowosci_agencji")
                    .select("miejscowosc")
                    .eq("id_agencji", agencja.id)
                    .order("miejscowosc"),
                klient.rpc("pobierz_match_profil_agencji")
            ]);

            const specjalizacje = (Array.isArray(match.data) ? match.data : [])
                .filter((kategoria) => Number(kategoria.poziom) > 0)
                .sort((a, b) =>
                    Number(b.poziom) - Number(a.poziom) ||
                    Number(a.kolejnosc || 0) - Number(b.kolejnosc || 0)
                )
                .map((kategoria) => String(kategoria.nazwa || ""))
                .filter(Boolean);

            return {
                publiczny: agencja.profil_publiczny === true,
                profil: {
                    nazwa: agencja.nazwa,
                    opis: agencja.opis,
                    urlLogo: agencja.url_logo,
                    miejscowosci: (miasta.data || []).map((wiersz) => wiersz.miejscowosc),
                    specjalizacje
                },
                kontakt: {
                    telefon: agencja.telefon,
                    email: agencja.email,
                    nip: agencja.nip
                }
            };
        } catch (blad) {
            console.warn("Nie udało się sprawdzić podglądu właściciela.", blad);
            return null;
        }
    }

    async function pobierzSpecjalizacjePubliczne() {
        try {
            const wynik = await klient.rpc("pobierz_publiczne_agencje");
            const agencja = (wynik.data || []).find((element) => element.slug === slug);

            return ((agencja && agencja.uslugi) || [])
                .map((usluga) => String((usluga && usluga.nazwa) || ""))
                .filter(Boolean);
        } catch (blad) {
            return [];
        }
    }

    // ---------- Odblokowanie kontaktu po wycenie (bez zmian w logice) ----------

    function kluczDostepu() {
        return "leadchecker_profile_access_" + slug;
    }

    function odczytajDostep() {
        try {
            const zapis = JSON.parse(localStorage.getItem(kluczDostepu()) || "null");

            if (!zapis || zapis.slug !== slug || !zapis.token) {
                return null;
            }

            if (zapis.wygasa && new Date(zapis.wygasa).getTime() <= Date.now()) {
                localStorage.removeItem(kluczDostepu());
                return null;
            }

            return zapis;
        } catch (blad) {
            return null;
        }
    }

    async function odblokujProfil(token) {
        if (!token) {
            return;
        }

        const wynik = await klient.rpc("pobierz_odblokowany_profil_agencji", {
            p_slug: slug,
            p_token: token
        });

        if (wynik.error || !wynik.data) {
            try {
                localStorage.removeItem(kluczDostepu());
            } catch (blad) {
                // brak dostępu do localStorage
            }
            return;
        }

        renderujKontakt(
            wynik.data,
            "Dziękujemy za wycenę. Biuro ma Twoje zgłoszenie i skontaktuje się z Tobą."
        );
        renderujOgloszenia(wynik.data.ogloszenia);
        pokazKrok("sukces");
        document.body.classList.add("profil-agencji-ma-dostep");
    }

    function obsluzSygnal(dane) {
        if (dane && dane.type === "profil_odblokowany" && dane.slug === slug && dane.token) {
            odblokujProfil(dane.token);
        }
    }

    function nasluchujOdblokowania() {
        try {
            if ("BroadcastChannel" in window) {
                new BroadcastChannel("leadchecker_profile_unlock")
                    .addEventListener("message", (event) => obsluzSygnal(event.data));
            }
        } catch (blad) {
            // BroadcastChannel niedostępny
        }

        window.addEventListener("storage", (event) => {
            if (event.key !== "leadchecker_profile_unlock_event" || !event.newValue) {
                return;
            }

            try {
                obsluzSygnal(JSON.parse(event.newValue));
            } catch (blad) {
                // nieprawidłowy sygnał
            }
        });
    }

    // ---------- Akcje ----------

    function ustawPrzyciski() {
        const kopiuj = $("[data-wizytowka-kopiuj]");
        const adres = window.location.origin + "/agencja/profil.html?slug=" + slug;

        kopiuj.addEventListener("click", async () => {
            const tekstStart = "Udostępnij / Kopiuj link";

            try {
                if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
                    await navigator.share({ title: document.title, url: adres });
                    return;
                }

                await navigator.clipboard.writeText(adres);
                kopiuj.textContent = "Skopiowano link ✓";
            } catch (blad) {
                if (blad && blad.name === "AbortError") {
                    return;
                }
                kopiuj.textContent = "Nie udało się skopiować";
            }

            setTimeout(() => {
                kopiuj.textContent = tekstStart;
            }, 2000);
        });
    }

    async function zaladuj() {
        if (!klient || !slug) {
            pokazBlad();
            return;
        }

        ustawPrzyciski();

        const [publiczny, podglad] = await Promise.all([
            klient.rpc("pobierz_publiczny_profil_agencji", { p_slug: slug }),
            pobierzPodgladWlasciciela()
        ]);

        const profilPubliczny = !publiczny.error && publiczny.data ? publiczny.data : null;

        if (!profilPubliczny && !podglad) {
            pokazBlad();
            return;
        }

        const profil = podglad ? podglad.profil : profilPubliczny;

        const nieprzejete = !podglad && profil.isClaimed === false;

        if (!podglad && !nieprzejete) {
            profil.specjalizacje = await pobierzSpecjalizacjePubliczne();
        }

        renderujSeo(profil);
        renderujHero(profil);
        renderujOpis(profil, Boolean(podglad));
        ustawTagi($("[data-agencja-specjalizacje]"), $("[data-agencja-specjalizacje-pusto]"), profil.specjalizacje || []);
        ustawTagi($("[data-agencja-miasta]"), $("[data-agencja-miasta-pusto]"), profil.miejscowosci || []);

        document.querySelectorAll("[data-link-wyceny]").forEach((link) => {
            link.href = "../wycena?agency=" + encodeURIComponent(slug);
        });

        ustawOkno(profil, nieprzejete, Boolean(podglad));

        if (nieprzejete) {
            renderujNieprzejete(profil);
            pokazTresc();
            return;
        }

        if (podglad) {
            renderujPodglad(podglad.publiczny && Boolean(profilPubliczny));
            renderujKontakt(
                podglad.kontakt,
                "Podgląd właściciela. Klienci zobaczą te dane dopiero po zostawieniu swoich danych."
            );
        }

        pokazTresc();

        if (podglad) {
            return;
        }

        const zapamietany = odczytajZapamietanyKontakt();

        if (zapamietany) {
            odslonKontakt(zapamietany);
            return;
        }

        const dostep = odczytajDostep();

        if (dostep) {
            await odblokujProfil(dostep.token);
        }
    }

    nasluchujOdblokowania();
    zaladuj();
})();
