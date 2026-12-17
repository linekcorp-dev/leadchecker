/*
 * ExternalPortalApiAdapter – SZABLON adaptera zewnętrznego źródła ogłoszeń (LC-16).
 *
 * Przykład: gotowy aktor Apify zbierający ogłoszenia z portalu. Adapter
 * nie zawiera klucza ani nie obchodzi zabezpieczeń antybotowych – tylko
 * odczytuje wynik (dataset) już uruchomionego aktora przez oficjalne API Apify.
 *
 * UWAGA PRAWNA: regulaminy portali ogłoszeniowych (np. Otodom, OLX) mogą
 * zabraniać automatycznego pobierania i ponownego wykorzystania danych.
 * Przed włączeniem sprawdź regulamin źródła albo użyj danych licencjonowanych.
 *
 * Konfiguracja (zmienne środowiskowe / sekrety GitHub Actions):
 *   PORTAL_API_TOKEN    – token API (np. Apify)
 *   PORTAL_DATASET_URL  – URL datasetu, np.
 *     https://api.apify.com/v2/actor-tasks/<TASK_ID>/runs/last/dataset/items
 *   PORTAL_SOURCE_NAME  – nazwa źródła zapisywana w bazie, np. apify_otodom
 *
 * Mapowanie pól datasetu na format skryptu robi mapItem() – dopasuj je
 * do struktury konkretnego aktora.
 */
"use strict";

const VOIVODESHIPS = [
  "dolnośląskie", "kujawsko-pomorskie", "lubelskie", "lubuskie", "łódzkie",
  "małopolskie", "mazowieckie", "opolskie", "podkarpackie", "podlaskie",
  "pomorskie", "śląskie", "świętokrzyskie", "warmińsko-mazurskie",
  "wielkopolskie", "zachodniopomorskie"
];

function mapPropertyType(value) {
  const text = String(value || "").toLowerCase();
  if (text.indexOf("mieszk") !== -1 || text === "flat" || text === "apartment") return "mieszkanie";
  if (text.indexOf("dom") !== -1 || text === "house") return "dom";
  if (text.indexOf("dzia") !== -1 || text === "plot" || text === "terrain") return "dzialka";
  if (text.indexOf("lokal") !== -1 || text === "commercial") return "lokal";
  return null;
}

function mapMarketType(value) {
  const text = String(value || "").toLowerCase();
  if (text.indexOf("pierw") !== -1 || text === "primary") return "pierwotny";
  if (text.indexOf("wt") !== -1 || text === "secondary") return "wtorny";
  return null;
}

function mapVoivodeship(value) {
  const text = String(value || "").toLowerCase().replace(/^województwo\s+/, "").trim();
  return VOIVODESHIPS.indexOf(text) !== -1 ? text : null;
}

// Dopasuj do struktury datasetu wybranego aktora.
function mapItem(item) {
  return {
    voivodeship: mapVoivodeship(item.province || item.voivodeship || item.region),
    city: item.city || null,
    district: item.district || null,
    property_type: mapPropertyType(item.estateType || item.category || item.propertyType),
    market_type: mapMarketType(item.market || item.marketType),
    price: item.price && typeof item.price === "object" ? item.price.value : item.price,
    area_m2: item.area || item.areaInSquareMeters || item.area_m2,
    price_per_m2: item.pricePerSquareMeter || item.price_per_m2
  };
}

class ExternalPortalApiAdapter {
  constructor(options) {
    const opts = options || {};
    this.token = opts.token || process.env.PORTAL_API_TOKEN || "";
    this.datasetUrl = opts.datasetUrl || process.env.PORTAL_DATASET_URL || "";
    this.sourceName = opts.sourceName || process.env.PORTAL_SOURCE_NAME || "external_portal_api";
    this.pageSize = opts.pageSize || 1000;
    this.maxItems = opts.maxItems || 50000;
  }

  get name() {
    return this.sourceName;
  }

  async fetchRecords() {
    if (!this.token || !this.datasetUrl) {
      throw new Error(
        "ExternalPortalApiAdapter: brak PORTAL_API_TOKEN lub PORTAL_DATASET_URL. " +
        "To szablon – skonfiguruj źródło (i sprawdź jego regulamin) przed użyciem."
      );
    }

    if (typeof fetch !== "function") {
      throw new Error("Adapter wymaga Node 18+ (wbudowany fetch).");
    }

    const records = [];

    for (let offset = 0; offset < this.maxItems; offset += this.pageSize) {
      const url = new URL(this.datasetUrl);
      url.searchParams.set("format", "json");
      url.searchParams.set("clean", "true");
      url.searchParams.set("offset", String(offset));
      url.searchParams.set("limit", String(this.pageSize));

      const response = await fetch(url, {
        headers: { Authorization: "Bearer " + this.token }
      });

      if (!response.ok) {
        throw new Error("Źródło zwróciło HTTP " + response.status + ".");
      }

      const page = await response.json();
      if (!Array.isArray(page) || !page.length) break;

      page.forEach(function (item) { records.push(mapItem(item)); });

      if (page.length < this.pageSize) break;
    }

    return records;
  }
}

module.exports = { ExternalPortalApiAdapter: ExternalPortalApiAdapter, mapItem: mapItem };
