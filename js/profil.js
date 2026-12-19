document.addEventListener("DOMContentLoaded", async () => {
    const klient = window.klientSupabase;

    const formularz = document.getElementById(
        "profil-formularz"
    );

    if (!formularz) {
        return;
    }

    const nazwa = document.getElementById("profil-nazwa");
    const email = document.getElementById("profil-email");
    const nip = document.getElementById("profil-nip");
    const telefon = document.getElementById("profil-telefon");
    const opis = document.getElementById("profil-opis");

    const logo = document.getElementById("profil-logo");

    const logoPodglad = document.getElementById(
        "profil-logo-podglad"
    );

    const logoPlaceholder = document.getElementById(
        "profil-logo-placeholder"
    );

    const listaMatch = document.getElementById(
        "profil-match-lista"
    );

    const licznikMatch = document.getElementById(
        "profil-match-licznik"
    );

    const poleMiejscowosc = document.getElementById(
        "profil-miejscowosc"
    );

    const przyciskDodajMiejscowosc = document.getElementById(
        "profil-miejscowosc-dodaj"
    );

    const kontenerMiejscowosci = document.getElementById(
        "profil-miejscowosci"
    );

    const pustyStanMiejscowosci = document.getElementById(
        "profil-miejscowosci-pusty"
    );

    const listaPodpowiedzi = document.getElementById(
        "profil-lista-miejscowosci"
    );

    const obszar = window.obszarDzialania;

    const komunikat = document.getElementById(
        "profil-komunikat"
    );

    const przycisk = document.getElementById(
        "profil-zapisz"
    );

    const kartaPubliczna = document.getElementById(
    "profil-publiczny-karta"
);

const statusPubliczny = document.getElementById(
    "profil-publiczny-status"
);

const urlPubliczny = document.getElementById(
    "profil-publiczny-url"
);

const przyciskPubliczny = document.getElementById(
    "profil-publiczny-przycisk"
);

    let uzytkownik = null;
    let agencja = null;

    let miejscowosci = [];
    let miejscowosciZBazy = [];
    let bazaMiast = [];
    let podpowiedzi = [];
    let aktywnaPodpowiedz = -1;

    let uslugiLegacy = [];
    let matchKategorie = [];

    const etykietyPoziomow = {
        0: "Nie oferujemy",
        1: "Podstawowy zakres",
        2: "Rozszerzony zakres",
        3: "Profesjonalna usługa",
        4: "Mocna specjalizacja",
        5: "Kluczowa przewaga"
    };

    function pokazKomunikat(tresc, typ) {
        komunikat.hidden = false;
        komunikat.textContent = tresc;

        if (typ === "sukces") {
            komunikat.style.color = "#067647";
            komunikat.style.background = "#ecfdf3";
            komunikat.style.border = "1px solid #abefc6";
            return;
        }

        komunikat.style.color = "#b42318";
        komunikat.style.background = "#fef3f2";
        komunikat.style.border = "1px solid #fecdca";
    }

    function normalizujMiejscowosc(wartosc) {
        return String(wartosc || "")
            .trim()
            .replace(/\s+/g, " ");
    }

    function kluczMiejscowosci(wartosc) {
        return normalizujMiejscowosc(wartosc)
            .toLocaleLowerCase("pl-PL");
    }

    function aktualizujLicznikMatch() {
        if (!licznikMatch) {
            return;
        }

        const aktywne = matchKategorie.filter(
            (kategoria) => Number(kategoria.poziom) > 0
        ).length;

        licznikMatch.textContent =
            `${aktywne} / ${matchKategorie.length || 12}`;
    }

    // Budżet punktów Perfect Match (js/budzet-match.js): pasek + blokada cyfr.
    const budzetKontener = document.getElementById(
        "profil-match-budzet"
    );

    const pasekBudzetu =
        window.BudzetMatch && budzetKontener
            ? window.BudzetMatch.utworzPasek(budzetKontener)
            : null;

    function stanBudzetuMatch() {
        return window.BudzetMatch.policz(
            matchKategorie.map((kategoria) => kategoria.poziom)
        );
    }

    function odswiezBudzetMatch() {
        if (!pasekBudzetu || !listaMatch) {
            return;
        }

        const stan = stanBudzetuMatch();

        pasekBudzetu.odswiez(stan);

        matchKategorie.forEach((kategoria) => {
            const karta = listaMatch.querySelector(
                `[data-match-id="${kategoria.id}"]`
            );

            if (!karta) {
                return;
            }

            karta
                .querySelectorAll(".profil-match-poziom")
                .forEach((przyciskPoziomu) => {
                    przyciskPoziomu.disabled =
                        !window.BudzetMatch.czyDozwolony(
                            stan,
                            kategoria.poziom,
                            Number(przyciskPoziomu.dataset.poziom)
                        );
                });
        });
    }

    function ustawPoziomMatch(idKategorii, poziom) {
        const kategoria = matchKategorie.find(
            (element) => element.id === idKategorii
        );

        if (!kategoria) {
            return;
        }

        kategoria.poziom = poziom;

        const karta = listaMatch.querySelector(
            `[data-match-id="${idKategorii}"]`
        );

        if (!karta) {
            return;
        }

        const przyciski = karta.querySelectorAll(
            ".profil-match-poziom"
        );

        przyciski.forEach((przyciskPoziomu) => {
            const aktywny =
                Number(przyciskPoziomu.dataset.poziom) === poziom;

            przyciskPoziomu.classList.toggle(
                "aktywny",
                aktywny
            );

            przyciskPoziomu.setAttribute(
                "aria-pressed",
                String(aktywny)
            );
        });

        const opisPoziomu = karta.querySelector(
            ".profil-match-wybrany"
        );

        if (opisPoziomu) {
            opisPoziomu.textContent =
                etykietyPoziomow[poziom] || "";
        }

        karta.classList.toggle(
            "profil-match-nieaktywna",
            poziom === 0
        );

        aktualizujLicznikMatch();
        odswiezBudzetMatch();
    }

    function renderujMatchKategorie() {
        if (!listaMatch) {
            return;
        }

        listaMatch.innerHTML = "";

        const fragment =
            document.createDocumentFragment();

        matchKategorie.forEach((kategoria) => {
            const karta = document.createElement("article");

            karta.className = "profil-match-element";
            karta.dataset.matchId = kategoria.id;

            if (Number(kategoria.poziom) === 0) {
                karta.classList.add(
                    "profil-match-nieaktywna"
                );
            }

            const gora = document.createElement("div");
            gora.className = "profil-match-element-gora";

            const id = document.createElement("span");
            id.className = "profil-match-id";
            id.textContent = kategoria.id;

            const tresc = document.createElement("div");
            tresc.className = "profil-match-element-tresc";

            const nazwaKategorii =
                document.createElement("h3");

            nazwaKategorii.textContent =
                kategoria.nazwa || kategoria.id;

            const opisKategorii =
                document.createElement("p");

            opisKategorii.textContent =
                kategoria.opisKlienta || "";

            tresc.append(
                nazwaKategorii,
                opisKategorii
            );

            gora.append(
                id,
                tresc
            );

            const sterowanie =
                document.createElement("div");

            sterowanie.className =
                "profil-match-sterowanie";

            const skala =
                document.createElement("div");

            skala.className =
                "profil-match-poziomy";

            skala.setAttribute(
                "role",
                "group"
            );

            skala.setAttribute(
                "aria-label",
                `Poziom oferty: ${kategoria.nazwa}`
            );

            for (
                let poziom = 0;
                poziom <= 5;
                poziom += 1
            ) {
                const przyciskPoziomu =
                    document.createElement("button");

                przyciskPoziomu.type = "button";

                przyciskPoziomu.className =
                    "profil-match-poziom";

                przyciskPoziomu.dataset.poziom =
                    String(poziom);

                przyciskPoziomu.textContent =
                    String(poziom);

                const aktywny =
                    Number(kategoria.poziom) === poziom;

                przyciskPoziomu.classList.toggle(
                    "aktywny",
                    aktywny
                );

                przyciskPoziomu.setAttribute(
                    "aria-pressed",
                    String(aktywny)
                );

                przyciskPoziomu.setAttribute(
                    "aria-label",
                    `${poziom}: ${etykietyPoziomow[poziom]}`
                );

                przyciskPoziomu.addEventListener(
                    "click",
                    () => {
                        ustawPoziomMatch(
                            kategoria.id,
                            poziom
                        );
                    }
                );

                skala.appendChild(
                    przyciskPoziomu
                );
            }

            const wybrany =
                document.createElement("span");

            wybrany.className =
                "profil-match-wybrany";

            wybrany.textContent =
                etykietyPoziomow[
                    Number(kategoria.poziom)
                ] || "";

            sterowanie.append(
                skala,
                wybrany
            );

            karta.append(
                gora,
                sterowanie
            );

            fragment.appendChild(karta);
        });

        listaMatch.appendChild(fragment);

        aktualizujLicznikMatch();
        odswiezBudzetMatch();
    }

    function renderujMiejscowosci() {
        kontenerMiejscowosci.innerHTML = "";

        pustyStanMiejscowosci.hidden =
            miejscowosci.length !== 0;

        miejscowosci.forEach((miejscowosc) => {
            const element = document.createElement("div");

            element.className = "profil-miejscowosc";

            const tekst = document.createElement("span");

            tekst.textContent = miejscowosc;

            const usun = document.createElement("button");

            usun.type = "button";
            usun.textContent = "×";

            usun.setAttribute(
                "aria-label",
                `Usuń obszar ${miejscowosc}`
            );

            usun.addEventListener("click", () => {
                miejscowosci = miejscowosci.filter(
                    (elementMiejscowosci) =>
                        kluczMiejscowosci(elementMiejscowosci) !==
                        kluczMiejscowosci(miejscowosc)
                );

                renderujMiejscowosci();
            });

            element.append(
                tekst,
                usun
            );

            kontenerMiejscowosci.appendChild(element);
        });
    }

    function dodajMiejscowosc(wartosc) {
        const nowaMiejscowosc = obszar.ujednolic(
            wartosc || poleMiejscowosc.value
        );

        if (nowaMiejscowosc.length < 2) {
            pokazKomunikat(
                "Podaj nazwę miejscowości, województwo albo całą Polskę.",
                "blad"
            );

            return;
        }

        const juzIstnieje = miejscowosci.some(
            (miejscowosc) =>
                kluczMiejscowosci(miejscowosc) ===
                kluczMiejscowosci(nowaMiejscowosc)
        );

        if (juzIstnieje) {
            pokazKomunikat(
                "Ten obszar jest już dodany.",
                "blad"
            );

            return;
        }

        const szerszyObszar = obszar.obejmuje(
            miejscowosci,
            nowaMiejscowosc,
            bazaMiast
        );

        if (szerszyObszar) {
            pokazKomunikat(
                `„${nowaMiejscowosc}” zawiera się już w obszarze „${szerszyObszar}”. Usuń go, jeśli chcesz zawęzić obszar działania.`,
                "blad"
            );

            return;
        }

        const noweObszary = obszar.dodaj(
            miejscowosci,
            nowaMiejscowosc,
            bazaMiast
        );

        if (noweObszary.length > 20) {
            pokazKomunikat(
                "Możesz dodać maksymalnie 20 obszarów.",
                "blad"
            );

            return;
        }

        miejscowosci = noweObszary;

        poleMiejscowosc.value = "";

        zamknijPodpowiedzi();

        komunikat.hidden = true;

        renderujMiejscowosci();

        // Wybór z listy nie wywołuje zdarzenia pola, a pasek zapisu go potrzebuje.
        poleMiejscowosc.dispatchEvent(
            new Event("change", { bubbles: true })
        );
    }

    function zamknijPodpowiedzi() {
        aktywnaPodpowiedz = -1;
        listaPodpowiedzi.hidden = true;
        poleMiejscowosc.setAttribute("aria-expanded", "false");
        poleMiejscowosc.removeAttribute("aria-activedescendant");
    }

    function ustawAktywnaPodpowiedz(indeks) {
        const opcje = Array.from(listaPodpowiedzi.children);

        aktywnaPodpowiedz = (indeks + opcje.length) % opcje.length;

        opcje.forEach((opcja, i) => {
            const aktywna = i === aktywnaPodpowiedz;

            opcja.classList.toggle("aktywna", aktywna);
            opcja.setAttribute("aria-selected", String(aktywna));
        });

        const aktywnaOpcja = opcje[aktywnaPodpowiedz];

        poleMiejscowosc.setAttribute("aria-activedescendant", aktywnaOpcja.id);
        aktywnaOpcja.scrollIntoView({ block: "nearest" });
    }

    function pokazPodpowiedzi() {
        const wybrane = new Set(miejscowosci.map(kluczMiejscowosci));

        podpowiedzi = obszar
            .podpowiedzi(bazaMiast, poleMiejscowosc.value)
            .filter((opcja) => !wybrane.has(kluczMiejscowosci(opcja.wartosc)));

        zamknijPodpowiedzi();
        listaPodpowiedzi.replaceChildren();

        if (!podpowiedzi.length) {
            return;
        }

        podpowiedzi.forEach((podpowiedz, indeks) => {
            const opcja = document.createElement("button");
            const nazwaOpcji = document.createElement("span");
            const kontekst = document.createElement("span");

            opcja.type = "button";
            opcja.tabIndex = -1;
            opcja.id = `profil-podpowiedz-${indeks}`;
            opcja.className = "profil-podpowiedz";
            opcja.classList.toggle("region", podpowiedz.region);
            opcja.setAttribute("role", "option");
            opcja.setAttribute("aria-selected", "false");

            nazwaOpcji.className = "profil-podpowiedz-nazwa";
            nazwaOpcji.textContent = podpowiedz.nazwa;

            kontekst.className = "profil-podpowiedz-kontekst";
            kontekst.textContent = podpowiedz.kontekst;

            opcja.append(nazwaOpcji, kontekst);

            // Pole zachowuje fokus; "click" pozwala przewijać listę palcem.
            opcja.addEventListener("mousedown", (event) => {
                event.preventDefault();
            });

            opcja.addEventListener("click", () => {
                dodajMiejscowosc(podpowiedz.wartosc);
            });

            listaPodpowiedzi.appendChild(opcja);
        });

        listaPodpowiedzi.hidden = false;
        listaPodpowiedzi.scrollTop = 0;

        // Na dole ekranu jest przypięty pasek zapisu: gdy brakuje miejsca, lista otwiera się w górę.
        const pole = listaPodpowiedzi.parentElement.getBoundingClientRect();
        const pasek = przycisk.parentElement.getBoundingClientRect();
        const miejscePod = Math.min(window.innerHeight, pasek.top) - pole.bottom;

        listaPodpowiedzi.classList.toggle(
            "w-gore",
            miejscePod < listaPodpowiedzi.offsetHeight + 8 &&
            pole.top > miejscePod
        );

        poleMiejscowosc.setAttribute("aria-expanded", "true");
    }

    function renderujProfilPubliczny() {
    if (
        !kartaPubliczna ||
        !statusPubliczny ||
        !urlPubliczny ||
        !przyciskPubliczny ||
        !agencja
    ) {
        return;
    }

    kartaPubliczna.hidden = false;

    const slug = String(
        agencja.slug || ""
    ).trim();

    const profilAktywny =
        agencja.profil_publiczny === true &&
        Boolean(slug);

    if (!profilAktywny) {
        statusPubliczny.textContent =
            "Nieaktywny";

        statusPubliczny.classList.add(
            "nieaktywny"
        );

        urlPubliczny.textContent =
            "Profil publiczny zostanie aktywowany po uzupełnieniu wymaganych danych.";

        przyciskPubliczny.hidden = true;

        return;
    }

    statusPubliczny.textContent =
        "Aktywny";

    statusPubliczny.classList.remove(
        "nieaktywny"
    );

    const adres =
        window.location.origin +
        "/agencja/profil.html?slug=" +
        encodeURIComponent(slug);

    urlPubliczny.textContent =
        adres;

    przyciskPubliczny.href =
        adres;

    przyciskPubliczny.hidden = false;
}

    async function pobierzProfil() {
        const wynikSesji = await klient.auth.getSession();

        if (
            wynikSesji.error ||
            !wynikSesji.data.session
        ) {
            window.location.replace(
                "../agencja/logowanie.html"
            );

            return false;
        }

        uzytkownik = wynikSesji.data.session.user;

        const wynikAgencji = await klient
            .from("agencje")
            .select(
                "id, nazwa, nip, email, telefon, opis, url_logo, slug, profil_publiczny, profil_uzupelniony"
            )
            .eq("id_wlasciciela", uzytkownik.id)
            .single();

        if (
            wynikAgencji.error ||
            !wynikAgencji.data
        ) {
            throw wynikAgencji.error;
        }

        agencja = wynikAgencji.data;
        
        renderujProfilPubliczny();

        nazwa.value = agencja.nazwa || "";

        email.value =
            agencja.email ||
            uzytkownik.email ||
            "";

        nip.value = agencja.nip || "";
        telefon.value = agencja.telefon || "";

        window.telefonPL.podepnij(telefon);
        opis.value = agencja.opis || "";

        if (agencja.url_logo) {
            logoPodglad.src = agencja.url_logo;
            logoPodglad.hidden = false;
            logoPlaceholder.hidden = true;
        }

        return true;
    }

    async function pobierzMiejscowosci() {
        const wynik = await klient
            .from("miejscowosci_agencji")
            .select("id, miejscowosc")
            .eq("id_agencji", agencja.id)
            .order("miejscowosc");

        if (wynik.error) {
            throw wynik.error;
        }

        miejscowosciZBazy = wynik.data.map(
            (element) => ({
                id: element.id,
                miejscowosc: element.miejscowosc
            })
        );

        miejscowosci = miejscowosciZBazy.map(
            (element) => element.miejscowosc
        );

        renderujMiejscowosci();
    }

    async function pobierzPodpowiedziMiejscowosci() {
        try {
            const odpowiedz = await fetch(
                "../dane/miejscowosci_polska.json?v=teryt-2026"
            );

            if (!odpowiedz.ok) {
                return;
            }

            bazaMiast = obszar.przygotujMiasta(await odpowiedz.json());

            // Ktoś mógł zacząć pisać, zanim baza się wczytała.
            if (document.activeElement === poleMiejscowosc) {
                pokazPodpowiedzi();
            }
        } catch (error) {
            console.warn(
                "Nie udało się pobrać podpowiedzi miejscowości.",
                error
            );
        }
    }

    async function pobierzUslugiLegacy() {
        const wynik = await klient
            .from("uslugi_agencji")
            .select("id_uslugi")
            .eq("id_agencji", agencja.id);

        if (wynik.error) {
            throw wynik.error;
        }

        uslugiLegacy = wynik.data.map(
            (element) => Number(element.id_uslugi)
        );

        // Dawna lista 5 usług jest opcjonalna: nowe biura mają tylko
        // specjalizacje K01–K12 (agencje_match_kategorie).
        if (uslugiLegacy.length !== 5) {
            uslugiLegacy = [];
        }
    }

    async function pobierzMatchProfil() {
        const wynik = await klient.rpc(
            "pobierz_match_profil_agencji"
        );

        if (wynik.error) {
            throw wynik.error;
        }

        if (
            !Array.isArray(wynik.data) ||
            wynik.data.length !== 12
        ) {
            throw new Error(
                "Profil Perfect Match ma nieprawidłową liczbę kategorii."
            );
        }

        matchKategorie = wynik.data.map(
            (kategoria) => ({
                id: String(kategoria.id || ""),
                nazwa: String(kategoria.nazwa || ""),
                opisKlienta: String(
                    kategoria.opisKlienta || ""
                ),
                kolejnosc: Number(
                    kategoria.kolejnosc || 0
                ),
                poziom: Number(
                    kategoria.poziom || 0
                ),
                parametry:
                    kategoria.parametry &&
                    typeof kategoria.parametry === "object"
                        ? kategoria.parametry
                        : {}
            })
        );

        matchKategorie.sort(
            (pierwsza, druga) =>
                pierwsza.kolejnosc -
                druga.kolejnosc
        );

        renderujMatchKategorie();
    }

    async function zapiszMatchProfil() {
        const payload = matchKategorie.map(
            (kategoria) => ({
                id: kategoria.id,
                poziom: Number(kategoria.poziom),
                parametry:
                    kategoria.parametry || {}
            })
        );

        const wynik = await klient.rpc(
            "zapisz_match_profil_agencji",
            {
                p_kategorie: payload
            }
        );

        if (wynik.error) {
            throw wynik.error;
        }
    }

    async function zapiszMiejscowosci() {
        if (miejscowosci.length === 0) {
            throw new Error(
                "Agencja musi mieć przynajmniej jedną miejscowość."
            );
        }

        const aktualneKlucze = new Set(
            miejscowosci.map(kluczMiejscowosci)
        );

        const zapisaneKlucze = new Set(
            miejscowosciZBazy.map(
                (element) =>
                    kluczMiejscowosci(element.miejscowosc)
            )
        );

        const doDodania = miejscowosci.filter(
            (miejscowosc) =>
                !zapisaneKlucze.has(
                    kluczMiejscowosci(miejscowosc)
                )
        );

        const doUsuniecia = miejscowosciZBazy.filter(
            (element) =>
                !aktualneKlucze.has(
                    kluczMiejscowosci(element.miejscowosc)
                )
        );

        if (doDodania.length > 0) {
            const wynikDodawania = await klient
                .from("miejscowosci_agencji")
                .insert(
                    doDodania.map(
                        (miejscowosc) => ({
                            id_agencji: agencja.id,
                            miejscowosc
                        })
                    )
                );

            if (wynikDodawania.error) {
                throw wynikDodawania.error;
            }
        }

        if (doUsuniecia.length > 0) {
            const wynikUsuwania = await klient
                .from("miejscowosci_agencji")
                .delete()
                .in(
                    "id",
                    doUsuniecia.map(
                        (element) => element.id
                    )
                );

            if (wynikUsuwania.error) {
                throw wynikUsuwania.error;
            }
        }

        await pobierzMiejscowosci();
    }

    logo.addEventListener("change", () => {
        const plik = logo.files[0];

        if (!plik) {
            return;
        }

        const dozwoloneTypy = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!dozwoloneTypy.includes(plik.type)) {
            logo.value = "";

            pokazKomunikat(
                "Logo musi być plikiem JPG, PNG lub WEBP.",
                "blad"
            );

            return;
        }

        if (plik.size > 5 * 1024 * 1024) {
            logo.value = "";

            pokazKomunikat(
                "Logo może mieć maksymalnie 5 MB.",
                "blad"
            );

            return;
        }

        logoPodglad.src = URL.createObjectURL(plik);
        logoPodglad.hidden = false;
        logoPlaceholder.hidden = true;
    });

    async function wyslijLogo() {
        const plik = logo.files[0];

        if (!plik) {
            return agencja.url_logo || "";
        }

        const sciezka =
            `${uzytkownik.id}/logo`;

        const wynikUploadu = await klient.storage
            .from("loga_agencji")
            .upload(
                sciezka,
                plik,
                {
                    upsert: true,
                    contentType: plik.type
                }
            );

        if (wynikUploadu.error) {
            throw wynikUploadu.error;
        }

        const wynikUrl = klient.storage
            .from("loga_agencji")
            .getPublicUrl(sciezka);

        return `${wynikUrl.data.publicUrl}?v=${Date.now()}`;
    }

    przyciskDodajMiejscowosc.addEventListener(
        "click",
        () => dodajMiejscowosc()
    );

    poleMiejscowosc.addEventListener("input", pokazPodpowiedzi);
    poleMiejscowosc.addEventListener("focus", pokazPodpowiedzi);
    poleMiejscowosc.addEventListener("click", () => {
        if (listaPodpowiedzi.hidden) {
            pokazPodpowiedzi();
        }
    });
    poleMiejscowosc.addEventListener("blur", zamknijPodpowiedzi);

    poleMiejscowosc.addEventListener(
        "keydown",
        (event) => {
            const otwarta = !listaPodpowiedzi.hidden;

            if (event.key === "Escape") {
                zamknijPodpowiedzi();
                return;
            }

            if (
                otwarta &&
                (event.key === "ArrowDown" || event.key === "ArrowUp")
            ) {
                event.preventDefault();

                if (event.key === "ArrowDown") {
                    ustawAktywnaPodpowiedz(aktywnaPodpowiedz + 1);
                } else {
                    ustawAktywnaPodpowiedz(
                        aktywnaPodpowiedz < 0 ? -1 : aktywnaPodpowiedz - 1
                    );
                }

                return;
            }

            if (event.key !== "Enter") {
                return;
            }

            event.preventDefault();

            dodajMiejscowosc(
                otwarta && aktywnaPodpowiedz >= 0
                    ? podpowiedzi[aktywnaPodpowiedz].wartosc
                    : ""
            );
        }
    );

    async function odswiezDanePublicznegoProfilu() {
    const wynik = await klient
        .from("agencje")
        .select(
            "slug, profil_publiczny, profil_uzupelniony"
        )
        .eq(
            "id",
            agencja.id
        )
        .single();

    if (wynik.error) {
        throw wynik.error;
    }

    agencja.slug =
        wynik.data.slug;

    agencja.profil_publiczny =
        wynik.data.profil_publiczny;

    agencja.profil_uzupelniony =
        wynik.data.profil_uzupelniony;

    renderujProfilPubliczny();
}

    formularz.addEventListener(
        "submit",
        async (event) => {
            event.preventDefault();

            komunikat.hidden = true;

            const telefonSformatowany =
                window.telefonPL.formatuj(
                    telefon.value
                );

            if (!telefonSformatowany) {
                pokazKomunikat(
                    `Podaj poprawny polski numer telefonu (9 cyfr), np. ${window.telefonPL.PRZYKLAD}`,
                    "blad"
                );

                telefon.focus();

                return;
            }

            telefon.value = telefonSformatowany;

            if (opis.value.trim().length < 20) {
                pokazKomunikat(
                    "Biogram musi mieć minimum 20 znaków.",
                    "blad"
                );

                return;
            }

            if (miejscowosci.length === 0) {
                pokazKomunikat(
                    "Dodaj przynajmniej jeden obszar działania.",
                    "blad"
                );

                return;
            }

            if (matchKategorie.length !== 12) {
                pokazKomunikat(
                    "Nie udało się załadować pełnego profilu Perfect Match.",
                    "blad"
                );

                return;
            }

            if (
                window.BudzetMatch &&
                window.BudzetMatch.czyPrzekroczony(stanBudzetuMatch())
            ) {
                pokazKomunikat(
                    window.BudzetMatch.komunikatPrzekroczenia(
                        stanBudzetuMatch()
                    ),
                    "blad"
                );

                return;
            }

            przycisk.disabled = true;
            przycisk.textContent = "Zapisywanie...";

            try {
                const urlLogo = await wyslijLogo();

                const wynik = await klient.rpc(
                    "zapisz_profil_agencji",
                    {
                        p_telefon: telefon.value.trim(),
                        p_opis: opis.value.trim(),
                        p_url_logo: urlLogo,
                        p_id_uslug:
                            uslugiLegacy.length === 5
                                ? uslugiLegacy
                                : null
                    }
                );

                if (wynik.error) {
                    throw wynik.error;
                }

                await zapiszMatchProfil();
                await zapiszMiejscowosci();

                agencja.url_logo = urlLogo;

                await odswiezDanePublicznegoProfilu();

                pokazKomunikat(
                    "Zmiany zostały zapisane.",
                    "sukces"
                );
            } catch (error) {
                console.error(
                    "Błąd zapisu profilu:",
                    error
                );

                pokazKomunikat(
                    "Nie udało się zapisać zmian.",
                    "blad"
                );
            } finally {
                przycisk.disabled = false;
                przycisk.textContent =
                    "Zapisz zmiany";
            }
        }
    );

    try {
        const gotowe = await pobierzProfil();

        if (!gotowe) {
            return;
        }

        await Promise.all([
            pobierzMiejscowosci(),
            pobierzUslugiLegacy(),
            pobierzMatchProfil(),
            pobierzPodpowiedziMiejscowosci()
        ]);
    } catch (error) {
        console.error(
            "Błąd ładowania profilu:",
            error
        );

        pokazKomunikat(
            "Nie udało się załadować profilu.",
            "blad"
        );
    }
});