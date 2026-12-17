/*
 * Testy jednostkowe silnika wyceny (LC-16).
 * Uruchomienie: node tests/wycena-silnik.test.js   (Node 14+)
 */
"use strict";

const assert = require("assert");
const silnik = require("../js/wycena-silnik.js");

const tests = [];

function test(name, fn) {
  tests.push({ name: name, fn: fn });
}

const ROWS = [
  { voivodeship: "polska", city: null, district: null, property_type: "mieszkanie", market_type: "wtorny", median_price_per_m2: 9000, sample_size: null, source_name: "test" },
  { voivodeship: "polska", city: null, district: null, property_type: "dom", market_type: "wtorny", median_price_per_m2: 6000, sample_size: null, source_name: "test" },
  { voivodeship: "polska", city: null, district: null, property_type: "dzialka", market_type: "wtorny", median_price_per_m2: 200, sample_size: null, source_name: "test" },
  { voivodeship: "opolskie", city: null, district: null, property_type: "mieszkanie", market_type: "wtorny", median_price_per_m2: 8000, sample_size: 500, source_name: "test" },
  { voivodeship: "opolskie", city: "Opole", district: null, property_type: "mieszkanie", market_type: "wtorny", median_price_per_m2: 10000, sample_size: 300, source_name: "test" },
  { voivodeship: "opolskie", city: "Opole", district: null, property_type: "mieszkanie", market_type: "pierwotny", median_price_per_m2: 11600, sample_size: 80, source_name: "test" },
  { voivodeship: "opolskie", city: "Opole", district: "Centrum", property_type: "mieszkanie", market_type: "wtorny", median_price_per_m2: 10500, sample_size: 42, source_name: "test" },
  { voivodeship: "opolskie", city: "Opole", district: "Gosławice", property_type: "mieszkanie", market_type: "wtorny", median_price_per_m2: 9800, sample_size: 3, source_name: "test" }
];

function input(overrides) {
  return Object.assign(
    {
      voivodeship: "opolskie",
      city: "Opole",
      district: "Centrum",
      propertyType: "mieszkanie",
      marketType: "wtorny",
      areaM2: 50,
      rooms: 2,
      condition: "do_odswiezenia",
      extras: []
    },
    overrides || {}
  );
}

test("przykład ze specyfikacji: 50 m², 2 pokoje, mieszkanie wtórne, do odświeżenia, Opole Centrum", function () {
  const r = silnik.estimate(input(), ROWS);

  assert.strictEqual(r.found, true);
  assert.strictEqual(r.matchLevel, "district");
  assert.strictEqual(r.confidence, "high");
  assert.strictEqual(r.priceMid, 493500); // 10 500 × 50 × 0,94 × 1,00
  assert.strictEqual(r.pricePerM2, 9870);
  // ±6% dla dzielnicy, zaokrąglenie do 5 000 zł
  assert.strictEqual(r.priceMin, 465000);
  assert.strictEqual(r.priceMax, 525000);
});

test("mnożniki stanu technicznego", function () {
  assert.strictEqual(silnik.conditionMultiplier("do_remontu", "wtorny"), 0.82);
  assert.strictEqual(silnik.conditionMultiplier("do_odswiezenia", "wtorny"), 0.94);
  assert.strictEqual(silnik.conditionMultiplier("dobry", "wtorny"), 1.0);
  assert.strictEqual(silnik.conditionMultiplier("wysoki_standard", "wtorny"), 1.12);
  assert.strictEqual(silnik.conditionMultiplier("deweloperski", "wtorny"), 0.96);
  assert.strictEqual(silnik.conditionMultiplier("deweloperski", "pierwotny"), 1.0);
  assert.strictEqual(silnik.conditionMultiplier("nieznany", "wtorny"), 1.0);
});

test("korekta metrażu tylko dla mieszkań", function () {
  assert.strictEqual(silnik.areaMultiplier("mieszkanie", 30), 1.07);
  assert.strictEqual(silnik.areaMultiplier("mieszkanie", 35), 1.0);
  assert.strictEqual(silnik.areaMultiplier("mieszkanie", 65), 1.0);
  assert.strictEqual(silnik.areaMultiplier("mieszkanie", 66), 0.96);
  assert.strictEqual(silnik.areaMultiplier("mieszkanie", 85), 0.96);
  assert.strictEqual(silnik.areaMultiplier("mieszkanie", 86), 0.92);
  assert.strictEqual(silnik.areaMultiplier("dom", 30), 1.0);
});

test("dodatki sumują się i nie liczą się podwójnie", function () {
  assert.strictEqual(silnik.extrasMultiplier("mieszkanie", ["balkon", "parking", "balkon"]), 1.04);
  assert.strictEqual(silnik.extrasMultiplier("dzialka", ["balkon"]), 1.0);
  assert.strictEqual(silnik.extrasMultiplier("mieszkanie", ["coś"]), 1.0);
});

test("dzielnica z próbką < 5 spada do miasta (±9%)", function () {
  const r = silnik.estimate(input({ district: "Gosławice", condition: "dobry" }), ROWS);

  assert.strictEqual(r.matchLevel, "city");
  assert.strictEqual(r.confidence, "medium");
  assert.strictEqual(r.priceMid, 500000);
  assert.strictEqual(r.priceMin, 455000);
  assert.strictEqual(r.priceMax, 545000);
});

test("nieznane miasto spada do województwa, nieznane województwo do kraju", function () {
  const woj = silnik.estimate(input({ city: "Nysa", district: "" }), ROWS);
  assert.strictEqual(woj.matchLevel, "voivodeship");
  assert.strictEqual(woj.confidence, "low");
  assert.strictEqual(woj.spread, 0.13);

  const kraj = silnik.estimate(input({ voivodeship: "lubuskie", city: "Zielona Góra" }), ROWS);
  assert.strictEqual(kraj.matchLevel, "country");
  assert.strictEqual(kraj.spread, 0.18);
});

test("porównanie nazw ignoruje wielkość liter, polskie znaki i prefiks 'województwo'", function () {
  const r = silnik.estimate(input({ voivodeship: "Województwo OPOLSKIE", city: "opole", district: "centrum" }), ROWS);
  assert.strictEqual(r.matchLevel, "district");
});

test("nieznane województwo: miasto dopasowane po samej nazwie", function () {
  const r = silnik.estimate(input({ voivodeship: "", district: "" }), ROWS);
  assert.strictEqual(r.matchLevel, "city");

  const kraj = silnik.estimate(input({ voivodeship: "", city: "", district: "" }), ROWS);
  assert.strictEqual(kraj.matchLevel, "country");
});

test("rynek pierwotny bez danych dzielnicowych bierze stawkę miejską pierwotną", function () {
  const r = silnik.estimate(input({ marketType: "pierwotny", condition: "deweloperski" }), ROWS);
  assert.strictEqual(r.matchLevel, "city");
  assert.strictEqual(r.benchmark.marketType, "pierwotny");
  assert.strictEqual(r.marketFallback, false);
  assert.strictEqual(r.priceMid, 11600 * 50);
});

test("brak danych dla rynku → drugi rynek i niższa pewność", function () {
  const rows = ROWS.filter(function (row) { return row.market_type === "wtorny"; });
  const r = silnik.estimate(input({ marketType: "pierwotny" }), rows);
  assert.strictEqual(r.matchLevel, "district");
  assert.strictEqual(r.marketFallback, true);
  assert.strictEqual(r.confidence, "medium");
});

test("dom ma szerszy przedział i nie dostaje pewności 'high'", function () {
  const r = silnik.estimate(input({ propertyType: "dom", areaM2: 140, condition: "dobry" }), ROWS);
  assert.strictEqual(r.matchLevel, "country");
  assert.strictEqual(r.spread, 0.22);
  assert.strictEqual(r.priceMid, 840000);
});

test("działka: bez mnożnika stanu i metrażu", function () {
  const r = silnik.estimate(input({ propertyType: "dzialka", areaM2: 1000, condition: "do_remontu", extras: ["balkon"] }), ROWS);
  assert.strictEqual(r.priceMid, 200000);
  assert.strictEqual(r.priceMin % 5000, 0);
  assert.strictEqual(r.priceMax % 5000, 0);
});

test("brak jakichkolwiek stawek → found: false", function () {
  const r = silnik.estimate(input({ propertyType: "lokal" }), ROWS);
  assert.strictEqual(r.found, false);
});

test("walidacja wejścia", function () {
  assert.throws(function () { silnik.estimate(input({ propertyType: "zamek" }), ROWS); });
  assert.throws(function () { silnik.estimate(input({ marketType: "czarny" }), ROWS); });
  assert.throws(function () { silnik.estimate(input({ areaM2: 0 }), ROWS); });
});

let failed = 0;

tests.forEach(function (t) {
  try {
    t.fn();
    console.log("ok   - " + t.name);
  } catch (error) {
    failed += 1;
    console.log("FAIL - " + t.name);
    console.log("       " + String(error && error.message).split("\n").join("\n       "));
  }
});

console.log("\n" + (tests.length - failed) + "/" + tests.length + " testów zaliczonych");

if (failed) {
  process.exitCode = 1;
}
