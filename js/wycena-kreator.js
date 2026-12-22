/*
 * LeadChecker – logika kreatora wyceny (wycena.html).
 *
 * Czyste funkcje bez DOM i sieci: konfiguracja kroków, walidacja,
 * mapowanie danych na wejście silnika LC-16 (oblicz_wycene) i na
 * zgłoszenie wysyłane do Apps Script, Perfect Match (kolejność = waga).
 *
 * Działa w przeglądarce (window.LeadCheckerKreator) i w Node (require).
 */
(function (root, factory) {
  "use strict";

  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.LeadCheckerKreator = api;
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const STEP_COUNT = 4;

  const STEP_NAMES = {
    1: "Rodzaj nieruchomości",
    2: "Lokalizacja i metraż",
    3: "Stan nieruchomości",
    4: "Odbierz wynik wyceny"
  };

  // Klucz = property_type silnika LC-16. legacy = typ znany Apps Script
  // i funkcji zapisz_zweryfikowany_lead (apartment/house/plot).
  const TYPES = {
    mieszkanie: {
      label: "Mieszkanie",
      legacy: "apartment",
      market: true,
      rooms: true,
      condition: true,
      area: { min: 10, max: 2000 }
    },
    dom: {
      label: "Dom",
      legacy: "house",
      market: true,
      rooms: true,
      condition: true,
      area: { min: 20, max: 5000 }
    },
    dzialka: {
      label: "Działka",
      legacy: "plot",
      market: false,
      rooms: false,
      condition: false,
      area: { min: 50, max: 10000000 }
    },
    lokal: {
      label: "Lokal",
      legacy: "lokal",
      market: false,
      rooms: false,
      condition: true,
      area: { min: 5, max: 20000 }
    }
  };

  const MARKETS = {
    wtorny: "Rynek wtórny",
    pierwotny: "Rynek pierwotny"
  };

  // 1:1 z mnożnikami silnika (wycena-silnik.js, wycena_mnoznik_stanu w SQL).
  const CONDITIONS = {
    do_remontu: "Do remontu",
    do_odswiezenia: "Do odświeżenia",
    dobry: "Dobry / do zamieszkania",
    wysoki_standard: "Wysoki standard",
    deweloperski: "Stan deweloperski"
  };

  const TIMELINES = {
    asap: { label: "Jak najszybciej", reason: "sprzedaz" },
    "3_6m": { label: "3–6 miesięcy", reason: "sprzedaz" },
    sprawdzam: { label: "Tylko sprawdzam wartość", reason: "ciekawosc" }
  };

  const ROOM_OPTIONS = ["1", "2", "3", "4", "5"];

  const MATCH_WEIGHTS = [50, 30, 20];
  const MATCH_LIMIT = 3;

  // Domyślnie widoczne 6 kategorii (siatka 2x3), reszta pod „Pokaż więcej”.
  const MATCH_FEATURED = ["K01", "K05", "K04", "K03", "K02", "K10"];

  // Kopia tabeli public.match_kategorie (id, nazwa, opis_klienta) na wypadek,
  // gdyby odczyt z Supabase się nie udał.
  const MATCH_FALLBACK = [
    { id: "K01", nazwa: "Najlepsza cena sprzedaży", opis: "Wycena i strategia cenowa." },
    { id: "K02", nazwa: "Marketing i promocja", opis: "Profesjonalne dotarcie do kupujących." },
    { id: "K03", nazwa: "Negocjacje", opis: "Obrona Twoich interesów i ceny." },
    { id: "K04", nazwa: "Bezpieczeństwo prawne", opis: "Dokumenty i bezpieczna transakcja." },
    { id: "K05", nazwa: "Znalezienie kupującego", opis: "Aktywne pozyskiwanie i weryfikacja zainteresowanych." },
    { id: "K06", nazwa: "Kontakt i zaangażowanie", opis: "Stała informacja o postępach." },
    { id: "K07", nazwa: "Oszczędność czasu", opis: "Kompleksowa obsługa." },
    { id: "K08", nazwa: "Przygotowanie nieruchomości", opis: "Doradztwo i home staging." },
    { id: "K09", nazwa: "Organizacja transakcji", opis: "Koordynacja formalności i terminów." },
    { id: "K10", nazwa: "Przejrzyste wynagrodzenie", opis: "Jasne zasady i koszty." },
    { id: "K11", nazwa: "Doświadczenie i wiedza", opis: "Znajomość lokalnego rynku." },
    { id: "K12", nazwa: "Indywidualne podejście", opis: "Działanie w Twoim interesie." }
  ];

  // Wartości pola „preferences” (kolumna tekstowa w arkuszu Apps Script),
  // zgodne z data-legacy w dawnym formularzu.
  const MATCH_LEGACY = {
    K01: "Maksymalizacja ceny sprzedaży",
    K02: "Szeroka promocja ogłoszenia",
    K03: "Prowadzenie trudnych negocjacji",
    K04: "Bezpieczeństwo prawne transakcji",
    K05: "Weryfikacja kupujących",
    K06: "Raportowanie postępów",
    K07: "Jak najszybsza sprzedaż",
    K08: "Home staging",
    K09: "Pełna obsługa dokumentacji",
    K10: "Niska prowizja biura",
    K11: "Długoletnia obecność biura na rynku",
    K12: "Jeden dedykowany agent"
  };

  const VOIVODESHIPS = [
    "dolnośląskie", "kujawsko-pomorskie", "lubelskie", "lubuskie",
    "łódzkie", "małopolskie", "mazowieckie", "opolskie",
    "podkarpackie", "podlaskie", "pomorskie", "śląskie",
    "świętokrzyskie", "warmińsko-mazurskie", "wielkopolskie",
    "zachodniopomorskie"
  ];

  const PRIVACY_VERSION = "2026-12-22";

  function emptyData() {
    return {
      type: "",
      market: "wtorny",
      voivodeship: "",
      city: "",
      district: "",
      area: "",
      rooms: "",
      condition: "",
      timeline: "",
      name: "",
      email: "",
      phone: "",
      consentEstimate: false,
      consentPartners: false
    };
  }

  function typeConfig(type) {
    return TYPES[type] || null;
  }

  function text(value) {
    return String(value == null ? "" : value).trim();
  }

  function parseArea(value) {
    const normalized = text(value).replace(/\s+/g, "").replace(",", ".");

    if (!/^\d+(\.\d+)?$/.test(normalized)) {
      return NaN;
    }

    return Number(normalized);
  }

  function validEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(email));
  }

  function phoneDigits(phone) {
    return text(phone).replace(/\D/g, "");
  }

  /* Numery kierunkowe telefonów stacjonarnych: na nie SMS z kodem nie dojdzie. */
  const LANDLINE_PREFIXES = (
    "12 13 14 15 16 17 18 22 23 24 25 29 32 33 34 41 42 43 44 46 48 52 54 55 56 58 59 " +
    "61 62 63 65 67 68 71 74 75 76 77 81 82 83 84 85 86 87 89 91 94 95"
  ).split(" ");

  /* Polski numer komórkowy jako „+48 500 000 000” albo "" (tylko taki dostaje kod). */
  function mobilePhonePL(phone) {
    let digits = phoneDigits(phone);

    if (digits.length === 13 && digits.indexOf("0048") === 0) digits = digits.slice(4);
    if (digits.length === 11 && digits.indexOf("48") === 0) digits = digits.slice(2);

    if (!/^[4-8]\d{8}$/.test(digits) || LANDLINE_PREFIXES.indexOf(digits.slice(0, 2)) >= 0) {
      return "";
    }

    return "+48 " + digits.slice(0, 3) + " " + digits.slice(3, 6) + " " + digits.slice(6);
  }

  function fail(field, message) {
    return { ok: false, field: field, message: message };
  }

  /*
   * Walidacja pól bieżącego kroku. Zwraca { ok: true } albo
   * { ok: false, field, message } – field to nazwa pola do podświetlenia.
   */
  function validateStep(step, data) {
    const config = typeConfig(data.type);

    if (step === 1) {
      if (!config) return fail("type", "Wybierz rodzaj nieruchomości.");
      if (config.market && !MARKETS[data.market]) {
        return fail("market", "Wybierz rynek: wtórny lub pierwotny.");
      }
      return { ok: true };
    }

    if (!config) return fail("type", "Wybierz rodzaj nieruchomości.");

    if (step === 2) {
      if (text(data.city).length < 2) {
        return fail("city", "Wpisz miasto i wybierz je z listy.");
      }
      if (!text(data.voivodeship)) {
        return fail("voivodeship", "Wybierz województwo.");
      }

      const area = parseArea(data.area);

      if (!Number.isFinite(area)) {
        return fail("area", "Podaj powierzchnię w m², np. 54.");
      }
      if (area < config.area.min || area > config.area.max) {
        return fail(
          "area",
          "Powierzchnia powinna mieścić się w zakresie " +
            config.area.min.toLocaleString("pl-PL") +
            "–" +
            config.area.max.toLocaleString("pl-PL") +
            " m²."
        );
      }
      if (config.rooms && ROOM_OPTIONS.indexOf(text(data.rooms)) < 0) {
        return fail("rooms", "Wybierz liczbę pokoi.");
      }
      return { ok: true };
    }

    if (step === 3) {
      if (config.condition && !CONDITIONS[data.condition]) {
        return fail("condition", "Wybierz stan nieruchomości.");
      }
      if (data.timeline && !TIMELINES[data.timeline]) {
        return fail("timeline", "Wybierz termin sprzedaży z listy.");
      }
      return { ok: true };
    }

    if (step === 4) {
      if (text(data.name).length < 2) {
        return fail("name", "Podaj swoje imię.");
      }
      if (!validEmail(data.email)) {
        return fail("email", "Podaj poprawny adres e-mail.");
      }
      if (!mobilePhonePL(data.phone)) {
        return fail("phone", "Podaj polski numer komórkowy – wyślemy na niego SMS z kodem.");
      }
      if (!data.consentEstimate) {
        return fail("consentEstimate", "Zaznacz zgodę potrzebną do przygotowania wyceny.");
      }
      return { ok: true };
    }

    return { ok: true };
  }

  /* Pierwszy krok, który nie przechodzi walidacji (do przywracania stanu). */
  function firstInvalidStep(data, upTo) {
    const last = Math.min(upTo || STEP_COUNT, STEP_COUNT);

    for (let step = 1; step <= last; step += 1) {
      if (!validateStep(step, data).ok) return step;
    }

    return 0;
  }

  /* Wejście funkcji public.oblicz_wycene (p_dane) i silnika JS. */
  function estimatorInput(data) {
    const config = typeConfig(data.type);

    if (!config) {
      throw new Error("Nie wybrano rodzaju nieruchomości.");
    }

    return {
      voivodeship: text(data.voivodeship),
      city: text(data.city),
      district: data.type === "dzialka" ? "" : text(data.district),
      propertyType: data.type,
      marketType: config.market ? data.market || "wtorny" : "wtorny",
      areaM2: parseArea(data.area),
      rooms: config.rooms && text(data.rooms) ? Number(data.rooms) : null,
      condition: config.condition ? data.condition || "dobry" : "dobry",
      extras: []
    };
  }

  /* Zmiana wyboru kategorii: klik dodaje na koniec (kolejny priorytet) albo usuwa. */
  function toggleMatch(order, id) {
    const current = Array.isArray(order) ? order.slice() : [];
    const index = current.indexOf(id);

    if (index >= 0) {
      current.splice(index, 1);
      return { order: current, limited: false };
    }

    if (current.length >= MATCH_LIMIT) {
      return { order: current, limited: true };
    }

    current.push(id);
    return { order: current, limited: false };
  }

  function matchPreferences(order, categories) {
    const names = {};

    (categories || MATCH_FALLBACK).forEach(function (item) {
      names[item.id] = item.nazwa;
    });

    return (order || []).slice(0, MATCH_LIMIT).map(function (id, index) {
      return {
        id: id,
        nazwa: names[id] || "",
        priorytet: index + 1,
        waga: MATCH_WEIGHTS[index]
      };
    });
  }

  function reasonFromTimeline(timeline) {
    return TIMELINES[timeline] ? TIMELINES[timeline].reason : "ciekawosc";
  }

  function brak(value) {
    const value2 = text(value);
    return value2 ? value2 : "brak";
  }

  /*
   * Zgłoszenie dla Apps Script (action: sendCode). Zachowuje wszystkie
   * dotychczasowe pola – te, których kreator już nie zbiera, mają „brak”.
   * valuation: { value, min, max, rate, source, individual, valuation (wynik RPC) }
   */
  function leadPayload(data, valuation, extra) {
    const config = typeConfig(data.type);
    const result = valuation || {};
    const rpc = result.valuation || null;
    const isPlot = data.type === "dzialka";
    const area = text(data.area).replace(",", ".");
    const matches = matchPreferences((extra && extra.matchOrder) || []);

    return {
      action: "sendCode",
      // Bez tego pola Apps Script wysyła kod e-mailem (stara wersja strony).
      codeChannel: "sms",
      type: config ? config.legacy : "",
      propertyType: data.type,
      city: text(data.city),
      voivodeship: text(data.voivodeship),
      name: text(data.name),
      email: text(data.email).toLowerCase(),
      phone: mobilePhonePL(data.phone) || text(data.phone),
      value: result.individual ? 0 : Math.round(Number(result.value) || 0),
      minimumValue: result.individual ? 0 : Math.round(Number(result.min) || 0),
      maximumValue: result.individual ? 0 : Math.round(Number(result.max) || 0),
      cityRate: result.individual ? 0 : Math.round(Number(result.rate) || 0),
      rateSource: text(result.source),
      individualEstimate: result.individual ? "Tak" : "Nie",
      valuationId: rpc ? rpc.valuationId || "" : "",
      valuationLevel: rpc ? rpc.matchLevel || "" : "",
      valuationConfidence: rpc ? rpc.confidence || "" : "",
      marketType: config && config.market ? data.market : "brak",
      district: isPlot ? "brak" : brak(data.district),
      reason: reasonFromTimeline(data.timeline),
      saleTimeline: TIMELINES[data.timeline] ? data.timeline : "nie_podano",
      consentEstimate: data.consentEstimate ? "Tak" : "Nie",
      consentPartners: data.consentPartners ? "Tak" : "Nie",
      consentDate: (extra && extra.consentDate) || new Date().toISOString(),
      privacyVersion: PRIVACY_VERSION,
      agencySlug: (extra && extra.agencySlug) || "",
      // Perfect Match wybiera się dopiero po wyniku – zapis przez RPC
      // zapisz_match_po_wycenie. Pola zostają dla zgodności z Apps Script.
      preferences: matches
        .map(function (item) { return MATCH_LEGACY[item.id] || ""; })
        .filter(Boolean)
        .join(", "),
      matchPreferences: matches
        .map(function (item) { return item.id + ":" + item.priorytet + ":" + item.waga; })
        .join(", "),
      matchPreferencesJson: JSON.stringify(matches),
      extras: "",
      plotUtilities: "",
      rooms: config && config.rooms ? brak(data.rooms) : "brak",
      area: isPlot ? "brak" : brak(area),
      plotArea: isPlot ? brak(area) : "brak",
      floor: "brak",
      buildingFloors: "brak",
      year: "brak",
      standard: config && config.condition ? CONDITIONS[data.condition] || "brak" : "brak",
      plotType: "brak",
      plotRoad: "brak",
      plotPlan: "brak",
      street: "brak",
      buildingNumber: "brak",
      apartmentNumber: "brak",
      postalCode: "brak",
      plotStreet: "brak",
      plotNumber: "brak",
      plotPostalCode: "brak",
      googlePlaceId: "brak",
      addressVerified: "Nie"
    };
  }

  /* Pigułki podsumowania na żywo (lewa kolumna). */
  function summaryPills(data) {
    const pills = [];
    const config = typeConfig(data.type);

    if (config) {
      pills.push({ key: "type", label: "Typ", value: config.label });
      if (config.market && MARKETS[data.market]) {
        pills.push({ key: "market", label: "Rynek", value: data.market === "pierwotny" ? "Pierwotny" : "Wtórny" });
      }
    }
    if (text(data.city)) {
      pills.push({
        key: "city",
        label: "Lokalizacja",
        value: text(data.city) + (text(data.district) ? ", " + text(data.district) : "")
      });
    }
    const area = parseArea(data.area);
    if (Number.isFinite(area) && area > 0) {
      pills.push({ key: "area", label: "Powierzchnia", value: area.toLocaleString("pl-PL") + " m²" });
    }
    if (config && config.rooms && ROOM_OPTIONS.indexOf(text(data.rooms)) >= 0) {
      pills.push({ key: "rooms", label: "Pokoje", value: data.rooms === "5" ? "5+" : data.rooms });
    }
    if (config && config.condition && CONDITIONS[data.condition]) {
      pills.push({ key: "condition", label: "Stan", value: CONDITIONS[data.condition] });
    }
    if (TIMELINES[data.timeline]) {
      pills.push({ key: "timeline", label: "Sprzedaż", value: TIMELINES[data.timeline].label });
    }

    return pills;
  }

  /* „Mieszkanie, 54 m² (Opole)” do nagłówka kroku 4. */
  function headlineSubject(data) {
    const config = typeConfig(data.type);
    const area = parseArea(data.area);
    const parts = [];

    if (config) parts.push(config.label);
    if (Number.isFinite(area) && area > 0) parts.push(area.toLocaleString("pl-PL") + " m²");

    let subject = parts.join(", ");

    if (text(data.city)) {
      subject += (subject ? " " : "") + "(" + text(data.city) + ")";
    }

    return subject;
  }

  /*
   * Bezpieczne odtworzenie zapisanego stanu (sessionStorage) –
   * odrzuca nieznane pola i wartości spoza słowników.
   */
  function restoreState(saved) {
    const data = emptyData();
    const source = saved && typeof saved === "object" ? saved : {};
    const input = source.data && typeof source.data === "object" ? source.data : {};

    if (TYPES[input.type]) data.type = input.type;
    if (MARKETS[input.market]) data.market = input.market;
    if (CONDITIONS[input.condition]) data.condition = input.condition;
    if (TIMELINES[input.timeline]) data.timeline = input.timeline;
    if (ROOM_OPTIONS.indexOf(text(input.rooms)) >= 0) data.rooms = text(input.rooms);

    ["voivodeship", "city", "district", "area", "name", "email", "phone"].forEach(function (key) {
      data[key] = text(input[key]).slice(0, 160);
    });

    data.consentEstimate = input.consentEstimate === true;
    data.consentPartners = input.consentPartners === true;

    const known = {};
    MATCH_FALLBACK.forEach(function (item) { known[item.id] = true; });

    const matchOrder = (Array.isArray(source.matchOrder) ? source.matchOrder : [])
      .filter(function (id, index, list) {
        return known[id] && list.indexOf(id) === index;
      })
      .slice(0, MATCH_LIMIT);

    let step = Number(source.step);
    if (!(step >= 1 && step <= STEP_COUNT)) step = 1;

    // Nie wracamy na krok, do którego dane nie pozwalają dojść.
    const invalid = firstInvalidStep(data, step - 1);
    if (invalid) step = invalid;

    return {
      step: step,
      data: data,
      matchOrder: matchOrder
    };
  }

  return {
    STEP_COUNT: STEP_COUNT,
    STEP_NAMES: STEP_NAMES,
    TYPES: TYPES,
    MARKETS: MARKETS,
    CONDITIONS: CONDITIONS,
    TIMELINES: TIMELINES,
    ROOM_OPTIONS: ROOM_OPTIONS,
    MATCH_WEIGHTS: MATCH_WEIGHTS,
    MATCH_LIMIT: MATCH_LIMIT,
    MATCH_FEATURED: MATCH_FEATURED,
    MATCH_FALLBACK: MATCH_FALLBACK,
    VOIVODESHIPS: VOIVODESHIPS,
    PRIVACY_VERSION: PRIVACY_VERSION,
    mobilePhonePL: mobilePhonePL,
    emptyData: emptyData,
    parseArea: parseArea,
    validateStep: validateStep,
    firstInvalidStep: firstInvalidStep,
    estimatorInput: estimatorInput,
    toggleMatch: toggleMatch,
    matchPreferences: matchPreferences,
    reasonFromTimeline: reasonFromTimeline,
    leadPayload: leadPayload,
    summaryPills: summaryPills,
    headlineSubject: headlineSubject,
    restoreState: restoreState
  };
});
