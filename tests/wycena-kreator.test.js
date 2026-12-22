/*
 * Testy logiki kreatora wyceny.
 * Uruchomienie: node tests/wycena-kreator.test.js   (Node 14+)
 */
"use strict";

const assert = require("assert");
const kreator = require("../js/wycena-kreator.js");
const silnik = require("../js/wycena-silnik.js");

const tests = [];

function test(name, fn) {
  tests.push({ name: name, fn: fn });
}

function filled(overrides) {
  return Object.assign(kreator.emptyData(), {
    type: "mieszkanie",
    market: "wtorny",
    voivodeship: "opolskie",
    city: "Opole",
    district: "Zaodrze",
    area: "54",
    rooms: "3",
    condition: "dobry",
    timeline: "",
    name: "Jan",
    email: "Jan@Przyklad.pl",
    phone: "+48 500 000 000",
    consentEstimate: true,
    consentPartners: true
  }, overrides || {});
}

test("krok 1 wymaga typu, a rynek tylko dla mieszkania i domu", function () {
  assert.strictEqual(kreator.validateStep(1, kreator.emptyData()).field, "type");
  assert.ok(kreator.validateStep(1, filled()).ok);
  assert.strictEqual(kreator.validateStep(1, filled({ market: "" })).field, "market");
  assert.ok(kreator.validateStep(1, filled({ type: "dzialka", market: "" })).ok);
  assert.ok(kreator.validateStep(1, filled({ type: "lokal", market: "" })).ok);
});

test("krok 2: miasto, województwo, metraż w zakresie i pokoje", function () {
  assert.ok(kreator.validateStep(2, filled()).ok);
  assert.strictEqual(kreator.validateStep(2, filled({ city: "O" })).field, "city");
  assert.strictEqual(kreator.validateStep(2, filled({ voivodeship: "" })).field, "voivodeship");
  assert.strictEqual(kreator.validateStep(2, filled({ area: "abc" })).field, "area");
  assert.strictEqual(kreator.validateStep(2, filled({ area: "5" })).field, "area");
  assert.ok(kreator.validateStep(2, filled({ area: "54,5" })).ok);
  assert.strictEqual(kreator.validateStep(2, filled({ rooms: "" })).field, "rooms");
  assert.ok(kreator.validateStep(2, filled({ type: "dzialka", rooms: "", area: "1200" })).ok);
});

test("krok 3: stan wymagany poza działką, termin opcjonalny", function () {
  assert.strictEqual(kreator.validateStep(3, filled({ condition: "" })).field, "condition");
  assert.ok(kreator.validateStep(3, filled({ type: "dzialka", condition: "" })).ok);
  assert.ok(kreator.validateStep(3, filled({ timeline: "asap" })).ok);
  assert.strictEqual(kreator.validateStep(3, filled({ timeline: "jutro" })).field, "timeline");
});

test("krok 4: imię, e-mail, telefon i zgoda RODO", function () {
  assert.ok(kreator.validateStep(4, filled()).ok);
  assert.strictEqual(kreator.validateStep(4, filled({ email: "jan@" })).field, "email");
  assert.strictEqual(kreator.validateStep(4, filled({ phone: "123" })).field, "phone");
  assert.strictEqual(kreator.validateStep(4, filled({ phone: "22 123 45 67" })).field, "phone");
  assert.strictEqual(kreator.validateStep(4, filled({ phone: "+49 1512 3456789" })).field, "phone");
  assert.strictEqual(kreator.validateStep(4, filled({ consentEstimate: false })).field, "consentEstimate");
  assert.ok(kreator.validateStep(4, filled({ consentPartners: false })).ok);
});

test("stany kreatora pokrywają się 1:1 z mnożnikami silnika LC-16", function () {
  ["wtorny", "pierwotny"].forEach(function (market) {
    assert.deepStrictEqual(Object.keys(kreator.CONDITIONS).sort(), Object.keys(silnik.CONDITION_MULTIPLIERS[market]).sort(), market);
  });
  Object.keys(kreator.TYPES).forEach(function (type) {
    assert.ok(silnik.PROPERTY_TYPES.indexOf(type) >= 0, type);
  });
});

test("wejście silnika przechodzi walidację silnika", function () {
  const input = kreator.estimatorInput(filled({ area: "54,5", market: "pierwotny", condition: "deweloperski" }));
  assert.strictEqual(input.areaM2, 54.5);
  assert.strictEqual(input.rooms, 3);
  assert.strictEqual(input.marketType, "pierwotny");
  const rows = [{ voivodeship: "polska", city: null, district: null, property_type: "mieszkanie", market_type: "wtorny", median_price_per_m2: 9000, sample_size: null }];
  assert.ok(silnik.estimate(input, rows).found);

  const plot = kreator.estimatorInput(filled({ type: "dzialka", rooms: "3", condition: "do_remontu", district: "X", market: "pierwotny" }));
  assert.strictEqual(plot.rooms, null);
  assert.strictEqual(plot.condition, "dobry");
  assert.strictEqual(plot.district, "");
  assert.strictEqual(plot.marketType, "wtorny");
});

test("Perfect Match: kolejność kliknięć = priorytet i waga 50/30/20, max 3", function () {
  let state = { order: [] };
  ["K04", "K01", "K11"].forEach(function (id) {
    state = kreator.toggleMatch(state.order, id);
  });
  assert.deepStrictEqual(state.order, ["K04", "K01", "K11"]);
  const limited = kreator.toggleMatch(state.order, "K02");
  assert.ok(limited.limited);
  assert.deepStrictEqual(limited.order, state.order);

  const prefs = kreator.matchPreferences(state.order);
  assert.deepStrictEqual(prefs.map(function (p) { return [p.id, p.priorytet, p.waga]; }), [
    ["K04", 1, 50], ["K01", 2, 30], ["K11", 3, 20]
  ]);

  const removed = kreator.toggleMatch(state.order, "K04");
  assert.deepStrictEqual(kreator.matchPreferences(removed.order).map(function (p) { return p.waga; }), [50, 30]);
});

test("6 polecanych kategorii + 6 ukrytych = 12 kategorii K01–K12", function () {
  assert.strictEqual(kreator.MATCH_FEATURED.length, 6);
  assert.strictEqual(kreator.MATCH_FALLBACK.length, 12);
  kreator.MATCH_FEATURED.forEach(function (id) {
    assert.ok(kreator.MATCH_FALLBACK.some(function (c) { return c.id === id; }));
  });
});

test("zgłoszenie dla Apps Script zachowuje dotychczasowe pola", function () {
  const payload = kreator.leadPayload(filled({ timeline: "3_6m" }), {
    value: 540000.4, min: 490000, max: 590000, rate: 9800, source: "Silnik LC-16", individual: false,
    valuation: { valuationId: "abc", matchLevel: "district", confidence: "high" }
  }, { agencySlug: "biuro-x", consentDate: "2026-12-17T12:00:00.000Z" });

  [
    "action", "type", "city", "name", "email", "phone", "value", "minimumValue", "maximumValue",
    "cityRate", "rateSource", "individualEstimate", "valuationId", "marketType", "district",
    "reason", "consentEstimate", "consentPartners", "consentDate", "privacyVersion", "agencySlug",
    "preferences", "matchPreferences", "matchPreferencesJson", "extras", "plotUtilities", "rooms",
    "area", "plotArea", "floor", "buildingFloors", "year", "standard", "plotType", "plotRoad",
    "plotPlan", "street", "buildingNumber", "apartmentNumber", "postalCode", "plotStreet",
    "plotNumber", "plotPostalCode", "googlePlaceId", "addressVerified"
  ].forEach(function (key) {
    assert.ok(Object.prototype.hasOwnProperty.call(payload, key), key);
  });

  assert.strictEqual(payload.action, "sendCode");
  assert.strictEqual(payload.type, "apartment");
  assert.strictEqual(payload.email, "jan@przyklad.pl");
  assert.strictEqual(payload.value, 540000);
  assert.strictEqual(payload.reason, "sprzedaz");
  assert.strictEqual(payload.saleTimeline, "3_6m");
  assert.strictEqual(payload.consentEstimate, "Tak");
  assert.strictEqual(payload.standard, "Dobry / do zamieszkania");
  assert.strictEqual(payload.area, "54");
  assert.strictEqual(payload.plotArea, "brak");
  assert.strictEqual(payload.matchPreferencesJson, "[]");
});

test("zgłoszenie: działka trafia do plotArea, brak terminu = ciekawość", function () {
  const payload = kreator.leadPayload(filled({ type: "dzialka", area: "1200" }), { individual: true });
  assert.strictEqual(payload.type, "plot");
  assert.strictEqual(payload.area, "brak");
  assert.strictEqual(payload.plotArea, "1200");
  assert.strictEqual(payload.rooms, "brak");
  assert.strictEqual(payload.marketType, "brak");
  assert.strictEqual(payload.individualEstimate, "Tak");
  assert.strictEqual(payload.value, 0);
  assert.strictEqual(payload.reason, "ciekawosc");
  assert.strictEqual(payload.saleTimeline, "nie_podano");
});

test("pigułki podsumowania i nagłówek kroku 4", function () {
  const pills = kreator.summaryPills(filled({ timeline: "asap", rooms: "5" }));
  assert.deepStrictEqual(pills.map(function (p) { return p.value; }), [
    "Mieszkanie", "Wtórny", "Opole, Zaodrze", "54 m²", "5+", "Dobry / do zamieszkania", "Jak najszybciej"
  ]);
  assert.deepStrictEqual(kreator.summaryPills(kreator.emptyData()), []);
  assert.strictEqual(kreator.headlineSubject(filled()), "Mieszkanie, 54 m² (Opole)");
});

test("odtwarzanie stanu z sessionStorage odrzuca złe dane i cofa na brakujący krok", function () {
  const restored = kreator.restoreState({
    step: 4,
    data: { type: "dom", market: "pierwotny", city: "Opole", voivodeship: "opolskie", area: "", rooms: "9", evil: "x" },
    matchOrder: ["K01", "K01", "K99", "K02", "K03", "K04"]
  });
  assert.strictEqual(restored.step, 2);
  assert.strictEqual(restored.data.rooms, "");
  assert.strictEqual(restored.data.evil, undefined);
  assert.deepStrictEqual(restored.matchOrder, ["K01", "K02", "K03"]);

  const full = kreator.restoreState({ step: 4, data: filled() });
  assert.strictEqual(full.step, 4);
  assert.strictEqual(kreator.restoreState(null).step, 1);
  assert.strictEqual(kreator.restoreState({ step: 99, data: {} }).step, 1);
});

test("lista miast z TERYT obejmuje każde województwo kreatora, bez duplikatów", function () {
  const miasta = require("../dane/miejscowosci_polska.json");
  assert.ok(miasta.length >= 1000, "za mało miast: " + miasta.length);
  const klucze = new Set();
  miasta.forEach(function (m) {
    assert.ok(m.nazwa && m.wojewodztwo && m.powiat, JSON.stringify(m));
    const klucz = m.nazwa + "|" + m.wojewodztwo;
    assert.ok(!klucze.has(klucz), "duplikat " + klucz);
    klucze.add(klucz);
  });
  kreator.VOIVODESHIPS.forEach(function (woj) {
    const wartosc = typeof woj === "string" ? woj : woj.value;
    assert.ok(miasta.some(function (m) { return m.wojewodztwo === wartosc; }), wartosc);
  });
  ["Opole", "Warszawa", "Olsztyn", "Zakopane"].forEach(function (nazwa) {
    assert.ok(miasta.some(function (m) { return m.nazwa === nazwa; }), nazwa);
  });
});

let failed = 0;

tests.forEach(function (item) {
  try {
    item.fn();
    console.log("ok   " + item.name);
  } catch (error) {
    failed += 1;
    console.log("FAIL " + item.name);
    console.log("     " + (error && error.message));
  }
});

console.log("\n" + (tests.length - failed) + "/" + tests.length + " testów przeszło");

if (failed) {
  process.exit(1);
}
