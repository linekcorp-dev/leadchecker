/*
 * LeadChecker – silnik wyceny orientacyjnej (LC-16).
 *
 * Czysta, deterministyczna logika bez dostępu do sieci i DOM.
 * Ta sama logika działa w bazie jako funkcja public.oblicz_wycene
 * (supabase/migrations/20261217120000_estymator_cen.sql).
 * Zmieniając stałe tutaj, zmień je też w SQL – zgodność sprawdza
 * scripts/sprawdz-zgodnosc-wyceny.js.
 *
 * Działa w przeglądarce (window.LeadCheckerWycena) i w Node (require).
 */
(function (root, factory) {
  "use strict";

  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.LeadCheckerWycena = api;
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const PROPERTY_TYPES = ["mieszkanie", "dom", "dzialka", "lokal"];
  const MARKET_TYPES = ["pierwotny", "wtorny"];

  // Mnożniki stanu technicznego zależne od rynku. Stawka NBP dla rynku
  // pierwotnego dotyczy stanu deweloperskiego, więc tam deweloperski = 1,00.
  const CONDITION_MULTIPLIERS = {
    wtorny: {
      do_remontu: 0.82,
      do_odswiezenia: 0.94,
      dobry: 1.0,
      wysoki_standard: 1.12,
      deweloperski: 0.96
    },
    pierwotny: {
      do_remontu: 0.82,
      do_odswiezenia: 0.94,
      dobry: 1.1,
      wysoki_standard: 1.16,
      deweloperski: 1.0
    }
  };

  const EXTRA_MULTIPLIERS = {
    balkon: 0.02,
    parking: 0.02,
    winda: 0.02,
    piwnica: 0.01,
    ogrod: 0.02
  };

  // Rozrzut przedziału zależny od poziomu dopasowania lokalizacji.
  const LEVEL_SPREAD = {
    district: 0.06,
    city: 0.09,
    voivodeship: 0.13,
    country: 0.18
  };

  // Domy, działki i lokale mają słabsze dane źródłowe niż mieszkania,
  // więc ich przedział jest szerszy.
  const TYPE_SPREAD_EXTRA = {
    mieszkanie: 0,
    dom: 0.04,
    dzialka: 0.06,
    lokal: 0.06
  };

  // Gdy brak stawki dla wskazanego rynku, bierzemy stawkę drugiego rynku
  // przeliczoną o premię rynku pierwotnego i poszerzamy przedział.
  const PRIMARY_PREMIUM = 1.1;
  const MARKET_FALLBACK_SPREAD = 0.03;

  const LEVEL_CONFIDENCE = {
    district: "high",
    city: "medium",
    voivodeship: "low",
    country: "low"
  };

  const LEVELS = ["district", "city", "voivodeship", "country"];
  const MIN_SAMPLE_SIZE = 5;
  const ROUNDING_STEP = 5000;
  const COUNTRY_KEY = "polska";

  function normalize(value) {
    return String(value == null ? "" : value)
      .trim()
      .toLocaleLowerCase("pl")
      .replace(/ł/g, "l")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function normalizeVoivodeship(value) {
    return normalize(value).replace(/^wojewodztwo /, "");
  }

  function roundTo(value, step) {
    return Math.round(value / step) * step;
  }

  function conditionMultiplier(condition, marketType) {
    const table = CONDITION_MULTIPLIERS[marketType] || CONDITION_MULTIPLIERS.wtorny;
    const value = table[condition];

    return typeof value === "number" ? value : 1.0;
  }

  function areaMultiplier(propertyType, areaM2) {
    if (propertyType !== "mieszkanie") return 1.0;
    if (areaM2 < 35) return 1.07;
    if (areaM2 <= 65) return 1.0;
    if (areaM2 <= 85) return 0.96;
    return 0.92;
  }

  function extrasMultiplier(propertyType, extras) {
    if (propertyType === "dzialka" || !Array.isArray(extras)) return 1.0;

    const unique = Array.from(new Set(extras));

    return unique.reduce(function (sum, key) {
      return sum + (EXTRA_MULTIPLIERS[key] || 0);
    }, 1.0);
  }

  function hasEnoughSamples(row) {
    // NULL = stawka z raportu publicznego (np. NBP/GUS), gdzie liczba
    // ogłoszeń nie jest znana – traktujemy ją jako wystarczającą.
    return row.sample_size == null || Number(row.sample_size) >= MIN_SAMPLE_SIZE;
  }

  function rowLevel(row) {
    if (normalizeVoivodeship(row.voivodeship) === COUNTRY_KEY) return "country";
    if (!row.city) return "voivodeship";
    if (!row.district) return "city";
    return "district";
  }

  function locationOf(input) {
    return {
      voiv: normalizeVoivodeship(input.voivodeship),
      city: normalize(input.city),
      district: normalize(input.district)
    };
  }

  function levelAvailable(level, loc) {
    if (level === "district") return Boolean(loc.city && loc.district);
    if (level === "city") return Boolean(loc.city);
    if (level === "voivodeship") return Boolean(loc.voiv);
    return true;
  }

  // Wiersz stawki dla jednego poziomu i rynku (lub undefined).
  function findRow(rows, propertyType, marketType, level, loc) {
    return rows.find(function (row) {
      if (row.property_type !== propertyType) return false;
      if (row.market_type !== marketType) return false;
      if (rowLevel(row) !== level) return false;
      if (!(Number(row.median_price_per_m2) > 0)) return false;
      if (!hasEnoughSamples(row)) return false;
      if (level === "country") return true;
      // Gdy województwo jest nieznane, miasto dopasowujemy po samej nazwie.
      if (loc.voiv && normalizeVoivodeship(row.voivodeship) !== loc.voiv) return false;
      if (level === "voivodeship") return true;
      if (normalize(row.city) !== loc.city) return false;
      if (level === "city") return true;
      return normalize(row.district) === loc.district;
    });
  }

  /*
   * Kaskada dla jednego rynku: dzielnica → miasto → województwo → kraj.
   * Na rynku pierwotnym, gdy brak stawki dzielnicowej, liczymy ją
   * proporcjonalnie: miasto_pierwotny × (dzielnica_wtórny / miasto_wtórny).
   */
  function cascade(rows, propertyType, marketType, loc) {
    for (let i = 0; i < LEVELS.length; i += 1) {
      const level = LEVELS[i];
      if (!levelAvailable(level, loc)) continue;

      const row = findRow(rows, propertyType, marketType, level, loc);

      if (row) {
        return { row: row, level: level, base: Number(row.median_price_per_m2), derived: false };
      }

      if (level === "district" && marketType === "pierwotny") {
        const cityPrimary = findRow(rows, propertyType, "pierwotny", "city", loc);
        const districtSecondary = findRow(rows, propertyType, "wtorny", "district", loc);
        const citySecondary = findRow(rows, propertyType, "wtorny", "city", loc);

        if (cityPrimary && districtSecondary && citySecondary) {
          return {
            row: cityPrimary,
            level: "district",
            base:
              Number(cityPrimary.median_price_per_m2) *
              Number(districtSecondary.median_price_per_m2) /
              Number(citySecondary.median_price_per_m2),
            derived: true
          };
        }
      }
    }

    return null;
  }

  /*
   * Wybór stawki. Działki nie mają podziału na rynek. Dla pozostałych
   * kategorii najpierw wskazany rynek; gdy brak danych – drugi rynek
   * przeliczony premią rynku pierwotnego (×1,10 albo ÷1,10).
   */
  function selectBenchmark(rows, input) {
    const loc = locationOf(input);

    if (input.propertyType === "dzialka") {
      const plot =
        cascade(rows, "dzialka", "wtorny", loc) ||
        cascade(rows, "dzialka", "pierwotny", loc);

      return plot
        ? Object.assign(plot, { marketFallback: false, marketFactor: 1.0 })
        : null;
    }

    const own = cascade(rows, input.propertyType, input.marketType, loc);

    if (own) {
      return Object.assign(own, { marketFallback: false, marketFactor: 1.0 });
    }

    const otherMarket = input.marketType === "pierwotny" ? "wtorny" : "pierwotny";
    const other = cascade(rows, input.propertyType, otherMarket, loc);

    if (!other) return null;

    return Object.assign(other, {
      marketFallback: true,
      marketFactor: input.marketType === "pierwotny" ? PRIMARY_PREMIUM : 1 / PRIMARY_PREMIUM
    });
  }

  function validateInput(input) {
    const errors = [];

    if (PROPERTY_TYPES.indexOf(input.propertyType) === -1) {
      errors.push("Nieznany rodzaj nieruchomości.");
    }

    if (MARKET_TYPES.indexOf(input.marketType) === -1) {
      errors.push("Nieznany rodzaj rynku.");
    }

    const area = Number(input.areaM2);

    if (!Number.isFinite(area) || area <= 0 || area > 10000000) {
      errors.push("Nieprawidłowa powierzchnia.");
    }

    return errors;
  }

  function downgrade(confidence) {
    if (confidence === "high") return "medium";
    return "low";
  }

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  /*
   * input: { voivodeship, city, district, propertyType, marketType,
   *          areaM2, rooms, condition, extras: [] }
   * rows:  wiersze market_price_benchmarks
   */
  function estimate(input, rows) {
    const errors = validateInput(input);

    if (errors.length) {
      throw new Error(errors.join(" "));
    }

    const match = selectBenchmark(rows || [], input);

    if (!match) {
      return { found: false };
    }

    const area = Number(input.areaM2);
    const isPlot = input.propertyType === "dzialka";
    const base = match.base * match.marketFactor;

    const multipliers = {
      condition: isPlot ? 1.0 : conditionMultiplier(input.condition, input.marketType),
      area: areaMultiplier(input.propertyType, area),
      extras: extrasMultiplier(input.propertyType, input.extras),
      market: round2(match.marketFactor)
    };

    const mid = base * area * multipliers.condition * multipliers.area * multipliers.extras;

    const spread =
      LEVEL_SPREAD[match.level] +
      (TYPE_SPREAD_EXTRA[input.propertyType] || 0) +
      (match.marketFallback ? MARKET_FALLBACK_SPREAD : 0);

    const step = ROUNDING_STEP;
    const priceMin = Math.max(step, roundTo(mid * (1 - spread), step));
    const priceMax = Math.max(priceMin, roundTo(mid * (1 + spread), step));

    let confidence = LEVEL_CONFIDENCE[match.level];

    if (match.marketFallback || match.derived) confidence = downgrade(confidence);
    if (input.propertyType !== "mieszkanie" && confidence === "high") confidence = "medium";

    return {
      found: true,
      priceMin: priceMin,
      priceMax: priceMax,
      priceMid: Math.round(mid),
      pricePerM2: Math.round(mid / area),
      basePricePerM2: Math.round(base),
      matchLevel: match.level,
      marketFallback: match.marketFallback,
      baseDerived: match.derived,
      confidence: confidence,
      spread: round2(spread),
      multipliers: multipliers,
      benchmark: {
        voivodeship: match.row.voivodeship,
        city: match.row.city || null,
        district: match.row.district || null,
        marketType: match.row.market_type,
        sampleSize: match.row.sample_size == null ? null : Number(match.row.sample_size),
        sourceName: match.row.source_name || null,
        updatedAt: match.row.updated_at || null
      }
    };
  }

  return {
    PROPERTY_TYPES: PROPERTY_TYPES,
    MARKET_TYPES: MARKET_TYPES,
    CONDITION_MULTIPLIERS: CONDITION_MULTIPLIERS,
    EXTRA_MULTIPLIERS: EXTRA_MULTIPLIERS,
    LEVEL_SPREAD: LEVEL_SPREAD,
    PRIMARY_PREMIUM: PRIMARY_PREMIUM,
    TYPE_SPREAD_EXTRA: TYPE_SPREAD_EXTRA,
    MIN_SAMPLE_SIZE: MIN_SAMPLE_SIZE,
    normalize: normalize,
    roundTo: roundTo,
    conditionMultiplier: conditionMultiplier,
    areaMultiplier: areaMultiplier,
    extrasMultiplier: extrasMultiplier,
    selectBenchmark: selectBenchmark,
    estimate: estimate
  };
});
