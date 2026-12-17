/*
 * Agregacja surowych ogłoszeń do stawek market_price_benchmarks (LC-16).
 * Odrzuca 10% najtańszych i 10% najdroższych ofert w każdej grupie,
 * liczy medianę oraz P25/P75. Bez zależności, działa w Node 14+.
 */
"use strict";

const TRIM_RATIO = 0.1;
const PROPERTY_TYPES = ["mieszkanie", "dom", "dzialka", "lokal"];
const MARKET_TYPES = ["pierwotny", "wtorny"];

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lower = Math.floor(pos);
  const upper = Math.ceil(pos);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (pos - lower);
}

function trimOutliers(values, ratio) {
  const sorted = values.slice().sort(function (a, b) { return a - b; });
  const cut = Math.floor(sorted.length * (ratio == null ? TRIM_RATIO : ratio));
  return sorted.slice(cut, sorted.length - cut);
}

function round2(value) {
  return value == null ? null : Math.round(value * 100) / 100;
}

function pricePerM2(listing) {
  const direct = Number(listing.price_per_m2);
  if (Number.isFinite(direct) && direct > 0) return direct;

  const price = Number(listing.price);
  const area = Number(listing.area_m2);
  if (Number.isFinite(price) && Number.isFinite(area) && price > 0 && area > 0) {
    return price / area;
  }

  return null;
}

function cleanText(value) {
  const text = String(value == null ? "" : value).trim();
  return text || null;
}

/*
 * listings: [{ voivodeship, city, district, property_type, market_type,
 *              price_per_m2 | (price + area_m2) }]
 * Zwraca wiersze dla każdego poziomu: dzielnica, miasto, województwo, kraj.
 */
function aggregateListings(listings, options) {
  const opts = options || {};
  const groups = new Map();
  let rejected = 0;

  listings.forEach(function (listing) {
    const value = pricePerM2(listing);
    const voivodeship = cleanText(listing.voivodeship);
    const type = cleanText(listing.property_type);
    const market = cleanText(listing.market_type);

    if (
      value == null ||
      !voivodeship ||
      PROPERTY_TYPES.indexOf(type) === -1 ||
      MARKET_TYPES.indexOf(market) === -1
    ) {
      rejected += 1;
      return;
    }

    const city = cleanText(listing.city);
    const district = city ? cleanText(listing.district) : null;
    const voiv = voivodeship.toLowerCase();

    const keys = [
      ["polska", null, null],
      [voiv, null, null]
    ];

    if (city) keys.push([voiv, city, null]);
    if (city && district) keys.push([voiv, city, district]);

    keys.forEach(function (key) {
      const id = JSON.stringify(key.concat([type, market]));
      if (!groups.has(id)) {
        groups.set(id, {
          voivodeship: key[0],
          city: key[1],
          district: key[2],
          property_type: type,
          market_type: market,
          values: []
        });
      }
      groups.get(id).values.push(value);
    });
  });

  const rows = [];

  groups.forEach(function (group) {
    const trimmed = trimOutliers(group.values, opts.trimRatio);
    if (!trimmed.length) return;

    rows.push({
      voivodeship: group.voivodeship,
      city: group.city,
      district: group.district,
      property_type: group.property_type,
      market_type: group.market_type,
      median_price_per_m2: round2(quantile(trimmed, 0.5)),
      p25_price_per_m2: round2(quantile(trimmed, 0.25)),
      p75_price_per_m2: round2(quantile(trimmed, 0.75)),
      sample_size: group.values.length,
      source_name: opts.sourceName || "nieznane",
      source_url: opts.sourceUrl || null,
      source_date: opts.sourceDate || null
    });
  });

  return { rows: rows, rejected: rejected };
}

module.exports = {
  TRIM_RATIO: TRIM_RATIO,
  quantile: quantile,
  trimOutliers: trimOutliers,
  pricePerM2: pricePerM2,
  aggregateListings: aggregateListings
};
