(function () {
    "use strict";

    const supabaseClient =
        window.klientSupabase;

    const loading =
        document.querySelector(
            "[data-profil-ladowanie]"
        );

    const errorBox =
        document.querySelector(
            "[data-profil-blad]"
        );

    const content =
        document.querySelector(
            "[data-profil-tresc]"
        );

    let unlockChannel = null;

    function getSlug() {
        const params =
            new URLSearchParams(
                window.location.search
            );

        const querySlug =
            String(
                params.get("slug") || ""
            )
                .trim()
                .toLowerCase();

        if (
            querySlug &&
            /^[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?$/.test(
                querySlug
            )
        ) {
            return querySlug;
        }

        const parts =
            window.location.pathname
                .split("/")
                .map(function (part) {
                    return String(
                        part || ""
                    )
                        .trim()
                        .toLowerCase();
                })
                .filter(Boolean);

        const pathSlug =
            parts.length
                ? parts[
                    parts.length - 1
                ]
                : "";

        if (
            pathSlug &&
            pathSlug !== "agencja" &&
            pathSlug !== "profil.html" &&
            /^[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?$/.test(
                pathSlug
            )
        ) {
            return pathSlug;
        }

        return "";
    }

    function profileAccessStorageKey(
        slug
    ) {
        return (
            "leadchecker_profile_access_" +
            String(slug || "")
        );
    }

    function initials(name) {
        return String(name || "")
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map(function (word) {
                return word.charAt(0);
            })
            .join("")
            .toUpperCase();
    }

    function showError() {
        if (loading) {
            loading.hidden = true;
        }

        if (content) {
            content.hidden = true;
        }

        if (errorBox) {
            errorBox.hidden = false;
        }
    }

    function updateSeo(profile) {
        const name =
            String(
                profile.nazwa || ""
            ).trim();

        if (!name) {
            return;
        }

        document.title =
            name +
            " | Agencja nieruchomości | LeadChecker";

        const description =
            document.querySelector(
                'meta[name="description"]'
            );

        if (description) {
            description.setAttribute(
                "content",
                name +
                " w LeadChecker. Sprawdź obszar działania, zakres wsparcia i profil biura."
            );
        }
    }

    function renderHeader(profile) {
        const name =
            String(
                profile.nazwa || ""
            ).trim();

        const logo =
            String(
                profile.urlLogo || ""
            ).trim();

        const nameElement =
            document.querySelector(
                "[data-agencja-nazwa]"
            );

        const imageElement =
            document.querySelector(
                "[data-agencja-logo]"
            );

        const initialsElement =
            document.querySelector(
                "[data-agencja-inicjaly]"
            );

        if (nameElement) {
            nameElement.textContent =
                name ||
                "Agencja nieruchomości";
        }

        if (initialsElement) {
            initialsElement.textContent =
                initials(name) ||
                "LC";
        }

        if (
            imageElement &&
            logo
        ) {
            imageElement.src =
                logo;

            imageElement.alt =
                "Logo " +
                name;

            imageElement.hidden =
                false;

            if (initialsElement) {
                initialsElement.hidden =
                    true;
            }
        }

        const locations =
            Array.isArray(
                profile.miejscowosci
            )
                ? profile.miejscowosci
                : [];

        const locationsElement =
            document.querySelector(
                "[data-agencja-lokalizacje]"
            );

        if (locationsElement) {
            locationsElement.textContent =
                locations.join(", ");
        }
    }

    function renderDescription(profile) {
        const descriptionElement =
            document.querySelector(
                "[data-agencja-opis]"
            );

        if (!descriptionElement) {
            return;
        }

        const description =
            String(
                profile.opis || ""
            ).trim();

        descriptionElement.textContent =
            description ||
            "Agencja nie dodała jeszcze opisu swojej działalności.";
    }

    function renderCities(profile) {
        const container =
            document.querySelector(
                "[data-agencja-miasta]"
            );

        if (!container) {
            return;
        }

        container.replaceChildren();

        const cities =
            Array.isArray(
                profile.miejscowosci
            )
                ? profile.miejscowosci
                : [];

        cities.forEach(
            function (city) {
                const item =
                    document.createElement(
                        "span"
                    );

                item.textContent =
                    String(
                        city || ""
                    );

                container.appendChild(
                    item
                );
            }
        );
    }

    function configureUnlockLinks(
        slug
    ) {
        const links =
            Array.from(
                document.querySelectorAll(
                    ".profil-agencji-odblokuj"
                )
            );

        const params =
            new URLSearchParams();

        params.set(
            "agencja",
            slug
        );

        const href =
            "../wycena.html?" +
            params.toString();

        links.forEach(
            function (link) {
                link.href =
                    href;

                link.target =
                    "_blank";

                link.rel =
                    "noopener";
            }
        );
    }

    function formatPrice(value) {
        const number =
            Number(value);

        if (
            !Number.isFinite(
                number
            )
        ) {
            return "";
        }

        return new Intl.NumberFormat(
            "pl-PL",
            {
                style: "currency",
                currency: "PLN",
                maximumFractionDigits: 0
            }
        ).format(number);
    }

    function renderUnlockedContact(
        profile
    ) {
        const wrapper =
            document.querySelector(
                ".profil-agencji-kontakt"
            );

        const dataBox =
            document.querySelector(
                ".profil-agencji-kontakt-dane"
            );

        if (
            !wrapper ||
            !dataBox
        ) {
            return;
        }

        dataBox.replaceChildren();

        const phone =
            String(
                profile.telefon || ""
            ).trim();

        const email =
            String(
                profile.email || ""
            ).trim();

        if (phone) {
            const phoneLink =
                document.createElement(
                    "a"
                );

            phoneLink.className =
                "profil-agencji-kontakt-pole";

            phoneLink.textContent =
                phone;

            phoneLink.href =
                "tel:" +
                phone.replace(
                    /\s+/g,
                    ""
                );

            dataBox.appendChild(
                phoneLink
            );
        }

        if (email) {
            const emailLink =
                document.createElement(
                    "a"
                );

            emailLink.className =
                "profil-agencji-kontakt-pole";

            emailLink.textContent =
                email;

            emailLink.href =
                "mailto:" +
                email;

            dataBox.appendChild(
                emailLink
            );
        }

        wrapper.classList.add(
            "odblokowany"
        );
    }

    function renderUnlockedServices(
        profile
    ) {
        const wrapper =
            document.querySelector(
                ".profil-agencji-oferta-zablokowana"
            );

        if (!wrapper) {
            return;
        }

        const container =
            wrapper.querySelector(
                ".profil-agencji-uslugi"
            );

        if (!container) {
            return;
        }

        container.replaceChildren();

        const services =
            Array.isArray(
                profile.uslugi
            )
                ? profile.uslugi
                : [];

        services.forEach(
            function (service) {
                const item =
                    document.createElement(
                        "div"
                    );

                item.className =
                    "profil-agencji-usluga";

                item.textContent =
                    String(
                        service &&
                        service.nazwa
                            ? service.nazwa
                            : ""
                    );

                container.appendChild(
                    item
                );
            }
        );

        if (!services.length) {
            const item =
                document.createElement(
                    "div"
                );

            item.className =
                "profil-agencji-usluga";

            item.textContent =
                "Szczegóły oferty dostępne bezpośrednio u agencji.";

            container.appendChild(
                item
            );
        }

        wrapper.classList.add(
            "odblokowany"
        );
    }

    function createListingCard(
        listing
    ) {
        const article =
            document.createElement(
                "article"
            );

        article.className =
            "profil-ogloszenie";

        const imageWrap =
            document.createElement(
                "div"
            );

        imageWrap.className =
            "profil-ogloszenie-zdjecie";

        const imageUrl =
            String(
                listing &&
                listing.urlZdjecia
                    ? listing.urlZdjecia
                    : ""
            ).trim();

        if (imageUrl) {
            const image =
                document.createElement(
                    "img"
                );

            image.src =
                imageUrl;

            image.alt =
                String(
                    listing.tytul ||
                    "Ogłoszenie nieruchomości"
                );

            image.loading =
                "lazy";

            imageWrap.appendChild(
                image
            );
        }

        const body =
            document.createElement(
                "div"
            );

        body.className =
            "profil-ogloszenie-tresc";

        const title =
            document.createElement(
                "h3"
            );

        title.textContent =
            String(
                listing.tytul ||
                "Nieruchomość"
            );

        const details =
            document.createElement(
                "p"
            );

        const parts = [];

        if (listing.miejscowosc) {
            parts.push(
                String(
                    listing.miejscowosc
                )
            );
        }

        if (listing.metrazM2) {
            parts.push(
                String(
                    listing.metrazM2
                ) +
                " m²"
            );
        }

        details.textContent =
            parts.join(" • ");

        const price =
            document.createElement(
                "strong"
            );

        price.textContent =
            formatPrice(
                listing.cenaPln
            );

        const sourceUrl =
            String(
                listing.urlZrodlowy ||
                ""
            ).trim();

        if (sourceUrl) {
            const link =
                document.createElement(
                    "a"
                );

            link.textContent =
                "Zobacz ofertę";

            link.href =
                sourceUrl;

            link.target =
                "_blank";

            link.rel =
                "noopener noreferrer";

            body.append(
                title,
                details,
                price,
                link
            );
        } else {
            body.append(
                title,
                details,
                price
            );
        }

        article.append(
            imageWrap,
            body
        );

        return article;
    }

    function renderUnlockedListings(
        profile
    ) {
        const wrapper =
            document.querySelector(
                ".profil-agencji-ogloszenia-zablokowane"
            );

        if (!wrapper) {
            return;
        }

        const container =
            wrapper.querySelector(
                ".profil-agencji-ogloszenia-grid"
            );

        const countElement =
            document.querySelector(
                ".profil-agencji-naglowek-sekcji > p"
            );

        if (!container) {
            return;
        }

        container.replaceChildren();

        const listings =
            Array.isArray(
                profile.ogloszenia
            )
                ? profile.ogloszenia
                : [];

        listings.forEach(
            function (listing) {
                container.appendChild(
                    createListingCard(
                        listing
                    )
                );
            }
        );

        if (!listings.length) {
            const empty =
                document.createElement(
                    "div"
                );

            empty.className =
                "profil-agencji-empty profil-agencji-empty-inline";

            const heading =
                document.createElement(
                    "h3"
                );

            heading.textContent =
                "Brak aktywnych ogłoszeń";

            const paragraph =
                document.createElement(
                    "p"
                );

            paragraph.textContent =
                "Agencja nie udostępnia obecnie aktywnych ofert nieruchomości.";

            empty.append(
                heading,
                paragraph
            );

            container.appendChild(
                empty
            );
        }

        if (countElement) {
            countElement.textContent =
                listings.length
                    ? String(
                        listings.length
                    ) +
                    " aktywnych ofert"
                    : "";
        }

        wrapper.classList.add(
            "odblokowany"
        );
    }

    function renderUnlockedProfile(
        profile
    ) {
        renderUnlockedContact(
            profile
        );

        renderUnlockedServices(
            profile
        );

        renderUnlockedListings(
            profile
        );

        document.body.classList.add(
            "profil-agencji-ma-dostep"
        );
    }

    function readStoredAccess(
        slug
    ) {
        try {
            const raw =
                localStorage.getItem(
                    profileAccessStorageKey(
                        slug
                    )
                );

            if (!raw) {
                return null;
            }

            const parsed =
                JSON.parse(raw);

            if (
                !parsed ||
                parsed.slug !== slug ||
                !parsed.token
            ) {
                return null;
            }

            if (parsed.wygasa) {
                const expiresAt =
                    new Date(
                        parsed.wygasa
                    ).getTime();

                if (
                    Number.isFinite(
                        expiresAt
                    ) &&
                    expiresAt <=
                        Date.now()
                ) {
                    localStorage.removeItem(
                        profileAccessStorageKey(
                            slug
                        )
                    );

                    return null;
                }
            }

            return parsed;
        } catch (error) {
            console.warn(
                "Nie udało się odczytać dostępu do profilu.",
                error
            );

            return null;
        }
    }

    async function tryUnlockProfile(
        slug,
        token
    ) {
        if (
            !supabaseClient ||
            !slug ||
            !token
        ) {
            return false;
        }

        const result =
            await supabaseClient.rpc(
                "pobierz_odblokowany_profil_agencji",
                {
                    p_slug:
                        slug,
                    p_token:
                        token
                }
            );

        if (
            result.error ||
            !result.data
        ) {
            if (result.error) {
                console.warn(
                    "Dostęp do profilu nie został potwierdzony:",
                    result.error
                );
            }

            try {
                localStorage.removeItem(
                    profileAccessStorageKey(
                        slug
                    )
                );
            } catch (error) {
                console.warn(
                    "Nie udało się usunąć nieaktualnego dostępu.",
                    error
                );
            }

            return false;
        }

        renderUnlockedProfile(
            result.data
        );

        return true;
    }

    function handleAccessPayload(
        payload
    ) {
        const slug =
            getSlug();

        if (
            !payload ||
            payload.type !==
                "profil_odblokowany" ||
            payload.slug !==
                slug ||
            !payload.token
        ) {
            return;
        }

        tryUnlockProfile(
            slug,
            payload.token
        );
    }

    function initUnlockListeners() {
        try {
            if (
                "BroadcastChannel" in window
            ) {
                unlockChannel =
                    new BroadcastChannel(
                        "leadchecker_profile_unlock"
                    );

                unlockChannel.addEventListener(
                    "message",
                    function (event) {
                        handleAccessPayload(
                            event.data
                        );
                    }
                );
            }
        } catch (error) {
            console.warn(
                "BroadcastChannel nie jest dostępny.",
                error
            );
        }

        window.addEventListener(
            "storage",
            function (event) {
                if (
                    event.key !==
                        "leadchecker_profile_unlock_event" ||
                    !event.newValue
                ) {
                    return;
                }

                try {
                    handleAccessPayload(
                        JSON.parse(
                            event.newValue
                        )
                    );
                } catch (error) {
                    console.warn(
                        "Nie udało się odczytać sygnału odblokowania.",
                        error
                    );
                }
            }
        );
    }

    async function loadProfile() {
        if (!supabaseClient) {
            showError();
            return;
        }

        const slug =
            getSlug();

        if (!slug) {
            showError();
            return;
        }

        configureUnlockLinks(
            slug
        );

        const result =
            await supabaseClient.rpc(
                "pobierz_publiczny_profil_agencji",
                {
                    p_slug:
                        slug
                }
            );

        if (
            result.error ||
            !result.data
        ) {
            console.error(
                "Błąd pobierania profilu:",
                result.error
            );

            showError();

            return;
        }

        const profile =
            result.data;

        updateSeo(profile);
        renderHeader(profile);
        renderDescription(profile);
        renderCities(profile);

        if (loading) {
            loading.hidden =
                true;
        }

        if (errorBox) {
            errorBox.hidden =
                true;
        }

        if (content) {
            content.hidden =
                false;
        }

        const storedAccess =
            readStoredAccess(
                slug
            );

        if (
            storedAccess &&
            storedAccess.token
        ) {
            await tryUnlockProfile(
                slug,
                storedAccess.token
            );
        }
    }

    initUnlockListeners();
    loadProfile();
})();