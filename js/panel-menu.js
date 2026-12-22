document.addEventListener("DOMContentLoaded", () => {
    const linkiMenu =
        document.querySelectorAll(
            ".panel-menu-link"
        );

    let aktualnaStrona =
        window.location.pathname
            .split("/")
            .filter(Boolean)
            .pop();

    if (
        !aktualnaStrona ||
        aktualnaStrona === "panel"
    ) {
        aktualnaStrona = "index.html";
    }

    linkiMenu.forEach(link => {
        link.classList.remove(
            "aktywny"
        );

        const href =
            link.getAttribute("href");

        if (
            href === aktualnaStrona
        ) {
            link.classList.add(
                "aktywny"
            );
        }
    });

    const licznik =
        document.getElementById(
            "menu-licznik-gieldy"
        );

    // Liczba wolnych leadów przy „Giełda Leadów”. Błąd nie psuje menu.
    window.odswiezLicznikGieldy = async () => {
        if (!licznik || !window.klientSupabase) {
            return;
        }

        const wynik =
            await window.klientSupabase.rpc(
                "policz_leady_gieldy"
            );

        const liczba =
            wynik.error ? 0 : Number(wynik.data) || 0;

        licznik.textContent =
            liczba > 99 ? "99+" : String(liczba);
        licznik.hidden = liczba === 0;
    };

    window.odswiezLicznikGieldy();
});
