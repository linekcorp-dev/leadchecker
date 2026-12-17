/*
 * Testy agregacji stawek (LC-16).
 * Uruchomienie: node tests/refresh-prices.test.js   (Node 14+)
 */
"use strict";

const assert = require("assert");
const agregacja = require("../scripts/refresh-prices/agregacja");
const { parseCsv } = require("../scripts/refresh-prices/adapters/csv-json-file");
const { buildRows } = require("../scripts/refresh-prices/index");

const tests = [];

function test(name, fn) {
  tests.push({ name: name, fn: fn });
}

function listing(price, district) {
  return {
    voivodeship: "opolskie",
    city: "Opole",
    district: district || "Centrum",
    property_type: "mieszkanie",
    market_type: "wtorny",
    price_per_m2: price
  };
}

test("odrzuca 10% skrajnych wartości z obu stron", function () {
  const values = [1, 9000, 9100, 9200, 9300, 9400, 9500, 9600, 9700, 90000];
  assert.deepStrictEqual(agregacja.trimOutliers(values), [9000, 9100, 9200, 9300, 9400, 9500, 9600, 9700]);
});

test("mediana i percentyle", function () {
  const sorted = [10, 20, 30, 40];
  assert.strictEqual(agregacja.quantile(sorted, 0.5), 25);
  assert.strictEqual(agregacja.quantile(sorted, 0.25), 17.5);
  assert.strictEqual(agregacja.quantile([5], 0.75), 5);
});

test("fejk za 1 zł i luksusowy apartament nie ruszają mediany", function () {
  const listings = [1, 9000, 9100, 9200, 9300, 9400, 9500, 9600, 9700, 90000].map(function (p) { return listing(p); });
  const result = agregacja.aggregateListings(listings, { sourceName: "test" });
  const district = result.rows.find(function (r) { return r.district === "Centrum"; });

  assert.strictEqual(district.sample_size, 10);
  assert.strictEqual(district.median_price_per_m2, 9350);
  assert.strictEqual(result.rows.length, 4); // dzielnica, miasto, województwo, kraj
});

test("cena z price/area_m2 i odrzucenie niepełnych rekordów", function () {
  const result = agregacja.aggregateListings([
    { voivodeship: "opolskie", city: "Opole", property_type: "dom", market_type: "wtorny", price: 800000, area_m2: 100 },
    { voivodeship: "opolskie", city: "Opole", property_type: "zamek", market_type: "wtorny", price_per_m2: 5000 },
    { voivodeship: "opolskie", city: "Opole", property_type: "dom", market_type: "wtorny" }
  ]);

  assert.strictEqual(result.rejected, 2);
  const city = result.rows.find(function (r) { return r.city === "Opole"; });
  assert.strictEqual(city.median_price_per_m2, 8000);
});

test("CSV ze średnikiem, cudzysłowem i gotowymi stawkami", function () {
  const csv = "﻿voivodeship;city;district;property_type;market_type;median_price_per_m2;sample_size\r\n" +
    "# komentarz\r\n" +
    "opolskie;Opole;\"Centrum; Śródmieście\";mieszkanie;wtorny;10 500,50;42\r\n" +
    "opolskie;;;dom;wtorny;5394;\r\n";
  const records = parseCsv(csv);
  assert.strictEqual(records.length, 2);
  assert.strictEqual(records[0].district, "Centrum; Śródmieście");

  const built = buildRows(records, "csv_test", "2026-12-01");
  assert.strictEqual(built.rows.length, 2);
  assert.strictEqual(built.rows[0].median_price_per_m2, 10500.5);
  assert.strictEqual(built.rows[0].sample_size, 42);
  assert.strictEqual(built.rows[1].city, null);
  assert.strictEqual(built.rows[1].sample_size, null);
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
