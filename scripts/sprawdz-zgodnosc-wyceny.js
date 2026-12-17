#!/usr/bin/env node
/*
 * LC-16: sprawdza, czy funkcja SQL public.oblicz_wycene daje te same wyniki
 * co moduł js/wycena-silnik.js na stawkach startowych z pliku CSV.
 *
 * Użycie (Node 14+):
 *   node scripts/sprawdz-zgodnosc-wyceny.js
 *
 * Woła RPC kluczem publicznym (jak formularz), więc każde wywołanie zapisuje
 * wiersz w lead_valuations z lead_id = NULL; identyfikatory są wypisywane
 * na końcu do ewentualnego usunięcia. Sens ma tylko wtedy, gdy baza zawiera
 * dokładnie stawki z pliku.
 */
"use strict";

const fs = require("fs");
const https = require("https");
const path = require("path");

const silnik = require("../js/wycena-silnik.js");
const { parseCsv } = require("./refresh-prices/adapters/csv-json-file");
const { buildRows } = require("./refresh-prices/index");

const CONFIG = fs.readFileSync(path.join(__dirname, "..", "js", "supabase-config.js"), "utf8");
const SUPABASE_URL = /SUPABASE_URL\s*=\s*"([^"]+)"/.exec(CONFIG)[1];
const SUPABASE_KEY = /SUPABASE_PUBLISHABLE_KEY\s*=\s*"([^"]+)"/.exec(CONFIG)[1];

const CASES = [
  { voivodeship: "opolskie", city: "Opole", district: "Śródmieście", propertyType: "mieszkanie", marketType: "wtorny", areaM2: 50, rooms: 2, condition: "do_odswiezenia", extras: [] },
  { voivodeship: "opolskie", city: "Opole", district: "Chabry", propertyType: "mieszkanie", marketType: "wtorny", areaM2: 72, rooms: 3, condition: "dobry", extras: ["balkon", "piwnica"] },
  { voivodeship: "opolskie", city: "Opole", district: "Malinka", propertyType: "mieszkanie", marketType: "pierwotny", areaM2: 30, rooms: 1, condition: "deweloperski", extras: [] },
  { voivodeship: "opolskie", city: "Nysa", district: "", propertyType: "mieszkanie", marketType: "wtorny", areaM2: 90, rooms: 4, condition: "do_remontu", extras: ["parking"] },
  { voivodeship: "opolskie", city: "Opole", district: "", propertyType: "dom", marketType: "wtorny", areaM2: 140, rooms: 5, condition: "wysoki_standard", extras: ["ogrod", "parking"] },
  { voivodeship: "opolskie", city: "Opole", district: "", propertyType: "dzialka", marketType: "wtorny", areaM2: 900, rooms: null, condition: "dobry", extras: [] },
  { voivodeship: "kujawsko-pomorskie", city: "Toruń", district: "", propertyType: "mieszkanie", marketType: "wtorny", areaM2: 55, rooms: 2, condition: "dobry", extras: [] },
  { voivodeship: "mazowieckie", city: "Warszawa", district: "", propertyType: "lokal", marketType: "wtorny", areaM2: 80, rooms: null, condition: "dobry", extras: [] },
  { voivodeship: "", city: "", district: "", propertyType: "mieszkanie", marketType: "wtorny", areaM2: 48, rooms: 2, condition: "dobry", extras: [] },
  { voivodeship: "opolskie", city: "Opole", district: "Śródmieście", propertyType: "mieszkanie", marketType: "pierwotny", areaM2: 50, rooms: 2, condition: "deweloperski", extras: [] },
  { voivodeship: "opolskie", city: "Opole", district: "Zaodrze", propertyType: "mieszkanie", marketType: "pierwotny", areaM2: 70, rooms: 3, condition: "wysoki_standard", extras: ["balkon"] },
  { voivodeship: "dolnośląskie", city: "Wrocław", district: "Stare Miasto", propertyType: "mieszkanie", marketType: "wtorny", areaM2: 50, rooms: 2, condition: "dobry", extras: [] },
  { voivodeship: "dolnośląskie", city: "Wrocław", district: "Stare Miasto", propertyType: "mieszkanie", marketType: "pierwotny", areaM2: 50, rooms: 2, condition: "deweloperski", extras: [] },
  { voivodeship: "podkarpackie", city: "Krosno", district: "", propertyType: "mieszkanie", marketType: "pierwotny", areaM2: 45, rooms: 2, condition: "dobry", extras: [] },
  { voivodeship: "kujawsko-pomorskie", city: "Toruń", district: "", propertyType: "mieszkanie", marketType: "pierwotny", areaM2: 55, rooms: 2, condition: "deweloperski", extras: [] },
  { voivodeship: "opolskie", city: "Opole", district: "", propertyType: "dom", marketType: "pierwotny", areaM2: 130, rooms: 5, condition: "deweloperski", extras: [] },
  { voivodeship: "mazowieckie", city: "Warszawa", district: "", propertyType: "lokal", marketType: "pierwotny", areaM2: 60, rooms: null, condition: "dobry", extras: [] },
  { voivodeship: "opolskie", city: "Opole", district: "", propertyType: "dzialka", marketType: "pierwotny", areaM2: 900, rooms: null, condition: "dobry", extras: [] }
];

const FILES = ["stawki-startowe-2026-12.csv", "stawki-nbp-pierwotny-2026q3.csv", "stawki-wroclaw-dzielnice-2026-12.csv"];

function rpc(name, body) {
  return new Promise(function (resolve, reject) {
    const url = new URL(SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/rpc/" + name);
    const payload = JSON.stringify(body);
    const req = https.request(url, {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: "Bearer " + SUPABASE_KEY,
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(payload)
      }
    }, function (res) {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", function (chunk) { data += chunk; });
      res.on("end", function () {
        if (res.statusCode >= 300) {
          reject(new Error("HTTP " + res.statusCode + ": " + data.slice(0, 300)));
        } else {
          resolve(JSON.parse(data));
        }
      });
    });
    req.on("error", reject);
    req.end(payload);
  });
}

async function main() {
  const rows = FILES.reduce(function (all, file) {
    const text = fs.readFileSync(path.join(__dirname, "..", "dane", "stawki", file), "utf8");
    return all.concat(buildRows(parseCsv(text), "csv").rows);
  }, []);
  const fields = ["found", "priceMin", "priceMax", "priceMid", "pricePerM2", "basePricePerM2", "matchLevel", "confidence", "marketFallback"];
  const ids = [];
  let mismatches = 0;

  for (const input of CASES) {
    const js = silnik.estimate(input, rows);
    const sql = await rpc("oblicz_wycene", { p_dane: input });
    if (sql.valuationId) ids.push(sql.valuationId);

    const diff = fields.filter(function (f) {
      return !(js.found === false && sql.found === false) && js[f] !== sql[f];
    });

    const label = [input.city || "(brak)", input.district, input.propertyType, input.marketType, input.areaM2 + " m²"].filter(Boolean).join(", ");

    if (diff.length) {
      mismatches += 1;
      console.log("RÓŻNICA " + label);
      diff.forEach(function (f) { console.log("   " + f + ": JS=" + js[f] + " SQL=" + sql[f]); });
    } else {
      console.log("ok      " + label + " → " + (js.found ? js.priceMin + "–" + js.priceMax + " zł (" + js.matchLevel + ")" : "brak danych"));
    }
  }

  console.log("\nZapisane wyceny testowe (lead_id = NULL): " + ids.join(", "));

  if (mismatches) {
    console.log(mismatches + " niezgodności");
    process.exitCode = 1;
  } else {
    console.log("JS i SQL zgodne dla " + CASES.length + " przypadków.");
  }
}

main().catch(function (error) {
  console.error(error.message);
  process.exitCode = 1;
});
