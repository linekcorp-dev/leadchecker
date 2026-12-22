const SUPABASE_URL = "https://vatedfoeiharfsgxiyvy.supabase.co";

const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_zKOiequpFZqEf6mYvETGNQ_UpAELmc6";

const klientSupabase = supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);

window.klientSupabase = klientSupabase;

// Adres, na który wraca link z maila (potwierdzenie konta, zmiana hasła).
// Podgląd i wersja lokalna wracają do siebie, reszta na leadchecker.pl.
// Każdy z tych adresów musi być w Supabase: Authentication → URL Configuration.
window.adresPowrotuZMaila = function (sciezka) {
    const wracaDoSiebie = [
        "podglad.leadchecker.pl",
        "localhost",
        "127.0.0.1"
    ].includes(window.location.hostname);

    return (
        (wracaDoSiebie
            ? window.location.origin
            : "https://leadchecker.pl") + sciezka
    );
};
