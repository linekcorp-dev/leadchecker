// Wstawka do edge function powiadomienia_leada (Supabase → Edge Functions → Code).
// Miejsce: tuż przed blokiem `if (action === "ping")`.
// Autoryzacja (x-leadchecker-secret) jest już sprawdzona wyżej w tej funkcji.

            if (action === "pobierz_admin") {
                const wynik =
                    await supabaseAdmin.rpc("pobierz_powiadomienia_admina");

                if (wynik.error) {
                    throw new Error(wynik.error.message);
                }

                return jsonResponse({
                    ok: true,
                    powiadomienia: wynik.data || []
                });
            }

            if (action === "oznacz_admin") {
                const id = cleanText(body?.id);

                if (!id) {
                    return jsonResponse(
                        { ok: false, message: "Brak id." },
                        400
                    );
                }

                const wynik =
                    await supabaseAdmin.rpc(
                        "oznacz_powiadomienie_admina",
                        { p_id: id }
                    );

                if (wynik.error) {
                    throw new Error(wynik.error.message);
                }

                return jsonResponse({ ok: true });
            }
