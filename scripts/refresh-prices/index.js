#!/usr/bin/env node
/*
 * LC-16: cykliczna aktualizacja stawek rynkowych.
 *
 * Użycie:
 *   node scripts/refresh-prices --source=file --file=dane/stawki.csv [--source-name=nbp_2026q3] [--dry-run]
 *   node scripts/refresh-prices --source=portal [--dry-run]
 *
 * Zmienne środowiskowe (poza --dry-run):
 *   SUPABASE_URL               – np. https://vatedfoeiharfsgxiyvy.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY  – klucz service_role (sekret, NIGDY w repo/froncie)
 *
 * Kroki: adapter.fetchRecords() → czyszczenie (odrzucenie 10% skrajnych) →
 * mediana + P25/P75 → upsert do market_price_benchmarks (RPC zapisz_stawki_rynkowe)
 * → raport w price_refresh_runs.
 *
 * Interfejs PriceSourceAdapter:
 *   { name: string, fetchRecords(): Promise<object[]> }
 */
"use strict";

const { CsvJsonFileAdapter } = require("./adapters/csv-json-file");
const { ExternalPortalApiAdapter } = require("./adapters/external-portal-api");
const { aggregateListings } = require("./agregacja");

const PROPERTY_TYPES = ["mieszkanie", "dom", "dzialka", "lokal"];
const MARKET_TYPES = ["pierwotny", "wtorny"];

function parseArgs(argv) {
  const args = {};
  argv.forEach(function (arg) {
    const match = /^--([^=]+)(?:=(.*))?$/.exec(arg);
    if (match) args[match[1]] = match[2] === undefined ? true : match[2];
  });
  return args;
}

function toNumber(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number") return value;
  const number = Number(String(value).replace(/[\s ]/g, "").replace(",", "."));
  return Number.isFinite(number) ? number : null;
}

function createAdapter(args) {
  if (args.source === "file") {
    if (!args.file) throw new Error("Podaj --file=ścieżka.csv|json");
    return new CsvJsonFileAdapter({ file: args.file, sourceName: args["source-name"] });
  }

  if (args.source === "portal") {
    return new ExternalPortalApiAdapter({ sourceName: args["source-name"] });
  }

  throw new Error("Nieznane źródło. Użyj --source=file albo --source=portal.");
}

function normalizePreAggregated(record, sourceName) {
  const row = {
    voivodeship: String(record.voivodeship || "").trim().toLowerCase(),
    city: record.city ? String(record.city).trim() : null,
    district: record.district ? String(record.district).trim() : null,
    property_type: String(record.property_type || "").trim(),
    market_type: String(record.market_type || "").trim(),
    median_price_per_m2: toNumber(record.median_price_per_m2),
    p25_price_per_m2: toNumber(record.p25_price_per_m2),
    p75_price_per_m2: toNumber(record.p75_price_per_m2),
    sample_size: toNumber(record.sample_size),
    source_name: record.source_name || sourceName,
    source_url: record.source_url || null,
    source_date: record.source_date || null
  };

  const valid =
    row.voivodeship &&
    PROPERTY_TYPES.indexOf(row.property_type) !== -1 &&
    MARKET_TYPES.indexOf(row.market_type) !== -1 &&
    row.median_price_per_m2 > 0 &&
    !(row.district && !row.city);

  return valid ? row : null;
}

function buildRows(records, sourceName, sourceDate) {
  const preAggregated = records.filter(function (r) { return r.median_price_per_m2 != null; });
  const listings = records.filter(function (r) { return r.median_price_per_m2 == null; });

  const rows = [];
  let rejected = 0;

  preAggregated.forEach(function (record) {
    const row = normalizePreAggregated(record, sourceName);
    if (row) rows.push(row); else rejected += 1;
  });

  if (listings.length) {
    const result = aggregateListings(
      listings.map(function (l) {
        return Object.assign({}, l, {
          price: toNumber(l.price),
          area_m2: toNumber(l.area_m2),
          price_per_m2: toNumber(l.price_per_m2)
        });
      }),
      { sourceName: sourceName, sourceDate: sourceDate }
    );
    rejected += result.rejected;
    result.rows.forEach(function (row) { rows.push(row); });
  }

  return { rows: rows, rejected: rejected };
}

async function supabase(pathname, options) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error("Brak SUPABASE_URL lub SUPABASE_SERVICE_ROLE_KEY.");
  }

  if (typeof fetch !== "function") {
    throw new Error("Zapis do bazy wymaga Node 18+ (wbudowany fetch). Użyj --dry-run na starszym Node.");
  }

  const response = await fetch(url.replace(/\/$/, "") + pathname, {
    method: options.method || "POST",
    headers: Object.assign(
      {
        apikey: key,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json"
      },
      options.headers || {}
    ),
    body: options.body ? JSON.stringify(options.body) : undefined
  });

  const text = await response.text();

  if (!response.ok) {
    throw new Error("Supabase " + pathname + " HTTP " + response.status + ": " + text.slice(0, 300));
  }

  return text ? JSON.parse(text) : null;
}

async function startRun(sourceName) {
  const rows = await supabase("/rest/v1/price_refresh_runs", {
    headers: { Prefer: "return=representation" },
    body: { source_name: sourceName, status: "RUNNING" }
  });
  return rows[0].id;
}

async function finishRun(id, status, recordsUpdated, errorMessage) {
  await supabase("/rest/v1/price_refresh_runs?id=eq." + encodeURIComponent(id), {
    method: "PATCH",
    body: {
      status: status,
      records_updated: recordsUpdated,
      error_message: errorMessage || null,
      finished_at: new Date().toISOString()
    }
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dryRun = Boolean(args["dry-run"]);
  const adapter = createAdapter(args);
  const sourceName = adapter.name;
  const sourceDate = args["source-date"] || new Date().toISOString().slice(0, 10);

  let runId = null;

  if (!dryRun) runId = await startRun(sourceName);

  try {
    const records = await adapter.fetchRecords();
    const built = buildRows(records, sourceName, sourceDate);

    console.log(
      "Źródło: " + sourceName +
      " | rekordów: " + records.length +
      " | stawek: " + built.rows.length +
      " | odrzuconych: " + built.rejected
    );

    if (dryRun) {
      console.table(built.rows.slice(0, 40).map(function (r) {
        return {
          woj: r.voivodeship, miasto: r.city, dzielnica: r.district,
          typ: r.property_type, rynek: r.market_type,
          mediana: r.median_price_per_m2, proba: r.sample_size
        };
      }));
      return;
    }

    let updated = 0;
    const batchSize = 500;

    for (let i = 0; i < built.rows.length; i += batchSize) {
      updated += await supabase("/rest/v1/rpc/zapisz_stawki_rynkowe", {
        body: { p_rekordy: built.rows.slice(i, i + batchSize) }
      });
    }

    await finishRun(runId, "SUCCESS", updated);
    console.log("Zapisano stawek: " + updated);
  } catch (error) {
    if (runId) {
      await finishRun(runId, "FAILED", 0, String(error && error.message).slice(0, 1000))
        .catch(function () {});
    }
    throw error;
  }
}

if (require.main === module) {
  main().catch(function (error) {
    console.error(error && error.message ? error.message : error);
    process.exitCode = 1;
  });
}

module.exports = { buildRows: buildRows, toNumber: toNumber };
