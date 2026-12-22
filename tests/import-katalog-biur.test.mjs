/*
 * Testy importu katalogu biur (CSV).
 * Uruchomienie: node tests/import-katalog-biur.test.mjs   (Node 18+)
 */
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { czyPoprawnyNip, parsujCsv, przygotujBiura, zbudujSql } from "../scripts/import_katalog_biur.mjs";

const przyklad = przygotujBiura(
    readFileSync(new URL("../data/katalog_biur.example.csv", import.meta.url), "utf8")
);

assert.deepStrictEqual(przyklad.bledy, []);
assert.strictEqual(przyklad.biura.length, 3);
assert.strictEqual(przyklad.biura[1].nip, "0000000023");
assert.deepStrictEqual(przyklad.biura[2].obszary, ["Żary", "Żagań"]);

assert.strictEqual(czyPoprawnyNip("0000000018"), false);
assert.strictEqual(czyPoprawnyNip("123"), false);

// Excel: BOM, średnik, CRLF, cudzysłowy
assert.deepStrictEqual(
    parsujCsv('\uFEFFnazwa;nip\r\n"A ""B""; C";1\r\n\r\n'),
    [["nazwa", "nip"], ['A "B"; C', "1"]]
);

const bledne = przygotujBiura([
    "nazwa,nip,obszar_dzialania,opis",
    "A,0000000017,lubuskie,x",
    "B,0000000017,Żary,x",
    "C,0000000018,Żary,x",
    "D,0000000023,,x",
    "E,0000000046,Żary,opis, z przecinkiem"
].join("\n"));

assert.deepStrictEqual(bledne.biura.map((b) => b.obszary), [["woj. lubuskie"]]);
assert.strictEqual(bledne.bledy.length, 4);
assert.throws(() => przygotujBiura("nazwa,nip\nA,1"), /Brak kolumn/);
assert.ok(zbudujSql([{ nazwa: "O'Hara" }]).includes("O''Hara"));

console.log("Import katalogu biur: OK");
