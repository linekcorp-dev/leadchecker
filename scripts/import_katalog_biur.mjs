/*
 * Import katalogu nieprzejętych biur z CSV (upsert po NIP).
 *
 *   node scripts/import_katalog_biur.mjs data/katalog.csv
 *       sprawdza plik i zapisuje obok katalog.sql do wklejenia w Supabase (SQL Editor)
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/import_katalog_biur.mjs data/katalog.csv --wyslij
 *       od razu wysyła dane do bazy (klucza nie zapisuj w repo)
 *
 * Kolumny: nazwa,nip,obszar_dzialania,opis (UTF-8, przecinek albo średnik).
 * Kilka obszarów w jednej komórce rozdziel znakiem |, np. "Żary|Żagań" lub "woj. lubuskie".
 *
 * Slug, is_claimed = false i pomijanie przejętych kont robi funkcja
 * importuj_katalog_biur (migracja 20261222100000). Ponowny import tego samego
 * pliku nadpisuje nazwę, opis i obszar tylko biurom bez konta.
 *
 * Firmy z tabeli biura_katalog (opolskie) można dodać bez CSV, w SQL Editor:
 *   select public.importuj_katalog_biur((
 *     select jsonb_agg(jsonb_build_object('nazwa', b.nazwa, 'nip', b.nip, 'opis', b.opis,
 *       'obszary', (select jsonb_agg(coalesce(m.nazwa, 'woj. ' || w.nazwa))
 *                   from biura_obszar o
 *                   join wojewodztwa w on w.id = o.wojewodztwo_id
 *                   left join miejscowosci m on m.id = o.miejscowosc_id
 *                   where o.biuro_id = b.id)))
 *     from biura_katalog b
 *     where b.nip is not null and b.aktywne
 *       and exists (select 1 from biura_obszar o where o.biuro_id = b.id)));
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const obszar = require("../js/obszar-dzialania.js");

const KOLUMNY = ["nazwa", "nip", "obszar_dzialania", "opis"];
const PACZKA = 200;

export function czyPoprawnyNip(nip) {
    if (!/^\d{10}$/.test(nip)) {
        return false;
    }

    const wagi = [6, 5, 7, 2, 3, 4, 5, 6, 7];
    const suma = wagi.reduce((wynik, waga, i) => wynik + waga * Number(nip[i]), 0);

    return suma % 11 === Number(nip[9]);
}

export function parsujCsv(tekst) {
    const dane = tekst.replace(/^\uFEFF/, "");
    const naglowek = dane.split(/\r?\n/, 1)[0];
    const separator = naglowek.includes(";") && !naglowek.includes(",") ? ";" : ",";
    const wiersze = [];
    let wiersz = [];
    let pole = "";
    let wCudzyslowie = false;

    for (let i = 0; i < dane.length; i += 1) {
        const znak = dane[i];

        if (wCudzyslowie) {
            if (znak === '"' && dane[i + 1] === '"') {
                pole += '"';
                i += 1;
            } else if (znak === '"') {
                wCudzyslowie = false;
            } else {
                pole += znak;
            }
        } else if (znak === '"') {
            wCudzyslowie = true;
        } else if (znak === separator) {
            wiersz.push(pole);
            pole = "";
        } else if (znak === "\n") {
            wiersz.push(pole);
            wiersze.push(wiersz);
            wiersz = [];
            pole = "";
        } else if (znak !== "\r") {
            pole += znak;
        }
    }

    if (wCudzyslowie) {
        throw new Error("Niezamknięty cudzysłów w pliku CSV.");
    }

    wiersz.push(pole);
    wiersze.push(wiersz);

    return wiersze.filter((w) => w.some((p) => p.trim()));
}

export function przygotujBiura(tekst) {
    const [naglowek = [], ...wiersze] = parsujCsv(tekst);
    const kolumny = naglowek.map((k) => k.trim().toLowerCase());
    const brak = KOLUMNY.filter((k) => !kolumny.includes(k));

    if (brak.length) {
        throw new Error("Brak kolumn w CSV: " + brak.join(", "));
    }

    const biura = [];
    const bledy = [];
    const nipy = new Set();

    wiersze.forEach((wiersz, i) => {
        const pole = (nazwa) => String(wiersz[kolumny.indexOf(nazwa)] || "").trim();
        const nip = pole("nip").replace(/^PL/i, "").replace(/[\s-]/g, "");
        const biuro = {
            nazwa: pole("nazwa"),
            nip,
            opis: pole("opis"),
            obszary: [...new Set(
                pole("obszar_dzialania").split("|").map(obszar.ujednolic).filter(Boolean)
            )]
        };
        const powod =
            wiersz.length !== kolumny.length ? "zła liczba kolumn (tekst z przecinkiem weź w cudzysłów)" :
            !biuro.nazwa ? "brak nazwy" :
            !czyPoprawnyNip(nip) ? "niepoprawny NIP" :
            nipy.has(nip) ? "powtórzony NIP" :
            !biuro.obszary.length ? "brak obszaru działania" : "";

        if (powod) {
            bledy.push(`rekord ${i + 1} (${biuro.nazwa || "bez nazwy"}): ${powod}`);
            return;
        }

        nipy.add(nip);
        biura.push(biuro);
    });

    return { biura, bledy };
}

export function zbudujSql(biura) {
    const json = JSON.stringify(biura, null, 1).replace(/'/g, "''");
    return `select public.importuj_katalog_biur('${json}'::jsonb);\n`;
}

async function wyslij(biura) {
    const klucz = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!klucz) {
        throw new Error("Ustaw zmienną SUPABASE_SERVICE_ROLE_KEY.");
    }

    const adres = process.env.SUPABASE_URL || "https://vatedfoeiharfsgxiyvy.supabase.co";

    for (let i = 0; i < biura.length; i += PACZKA) {
        const odpowiedz = await fetch(adres + "/rest/v1/rpc/importuj_katalog_biur", {
            method: "POST",
            headers: {
                apikey: klucz,
                Authorization: "Bearer " + klucz,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ p_biura: biura.slice(i, i + PACZKA) })
        });
        const tresc = await odpowiedz.text();

        if (!odpowiedz.ok) {
            throw new Error(`Supabase ${odpowiedz.status}: ${tresc}`);
        }

        console.log(`Paczka ${i / PACZKA + 1}: ${tresc}`);
    }
}

async function main() {
    const argumenty = process.argv.slice(2);
    const plik = argumenty.find((a) => !a.startsWith("--"));

    if (!plik) {
        throw new Error("Podaj plik CSV, np. node scripts/import_katalog_biur.mjs data/katalog.csv");
    }

    const { biura, bledy } = przygotujBiura(readFileSync(plik, "utf8"));

    bledy.forEach((blad) => console.warn("Pominięto " + blad));
    console.log(`Poprawne biura: ${biura.length}, pominięte: ${bledy.length}`);

    if (!biura.length) {
        throw new Error("Brak biur do importu.");
    }

    if (argumenty.includes("--wyslij")) {
        await wyslij(biura);
        return;
    }

    const plikSql = plik.replace(/\.csv$/i, "") + ".sql";
    writeFileSync(plikSql, zbudujSql(biura));
    console.log("Zapisano " + plikSql);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch((blad) => {
        console.error("Błąd: " + blad.message);
        process.exitCode = 1;
    });
}
