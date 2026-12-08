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
});