/*
 * Testy obszaru działania agencji.
 * Uruchomienie: node tests/obszar-dzialania.test.js   (Node 14+)
 */
"use strict";

const assert = require("assert");
const obszar = require("../js/obszar-dzialania.js");
const dane = require("../dane/miejscowosci_polska.json");

const miasta = obszar.przygotujMiasta(dane);
const nazwy = (fraza) => obszar.podpowiedzi(miasta, fraza).map((o) => o.wartosc);

// Województwa zgodne z listą miast.
assert.deepStrictEqual(
    Array.from(new Set(dane.map((m) => m.wojewodztwo))).sort(),
    obszar.WOJEWODZTWA.slice().sort()
);

// Podpowiedzi
assert.strictEqual(nazwy("").length, 17);
assert.strictEqual(nazwy("")[0], "Cała Polska");
assert.deepStrictEqual(nazwy("o"), []);
assert.strictEqual(nazwy("cala")[0], "Cała Polska");
assert.deepStrictEqual(nazwy("opol").slice(0, 2), ["woj. opolskie", "Opole"]);
assert.ok(nazwy("lodz").includes("woj. łódzkie") && nazwy("lodz").includes("Łódź"));
assert.strictEqual(nazwy("woj").length >= 16, true);
assert.strictEqual(
    obszar.podpowiedzi(miasta, "brzeg")[0].kontekst,
    "pow. brzeski, woj. opolskie"
);

// Jednolity zapis
assert.strictEqual(obszar.ujednolic(" cała  polska "), "Cała Polska");
assert.strictEqual(obszar.ujednolic("województwo Śląskie"), "woj. śląskie");
assert.strictEqual(obszar.ujednolic("opolskie"), "woj. opolskie");
assert.strictEqual(obszar.ujednolic("Turawa"), "Turawa");

// Zawieranie się obszarów
assert.strictEqual(obszar.obejmuje(["Cała Polska"], "Opole", miasta), "Cała Polska");
assert.strictEqual(obszar.obejmuje(["woj. opolskie"], "Opole", miasta), "woj. opolskie");
assert.strictEqual(obszar.obejmuje(["woj. opolskie"], "Radom", miasta), "");
assert.strictEqual(obszar.obejmuje(["woj. opolskie"], "Ujazd", miasta), "");
assert.deepStrictEqual(
    obszar.dodaj(["Opole", "Radom", "Turawa"], "woj. opolskie", miasta),
    ["Radom", "Turawa", "woj. opolskie"]
);
assert.deepStrictEqual(obszar.dodaj(["Opole", "woj. śląskie"], "Cała Polska", miasta), ["Cała Polska"]);

console.log("OK: obszar-dzialania");
