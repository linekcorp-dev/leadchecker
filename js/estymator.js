(function () {
  "use strict";

  if (window.leadCheckerEstimatorLoaded) return;
  window.leadCheckerEstimatorLoaded = true;

  const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwH1LDUAUAHZJJgvwB9OdwX0mabiHGTs8OwPcYp4w1R1TjJEuSZLgwQDrO5vNdCyPXn/exec";
  const CITY_DATA_URL = "miejscowosci_polska.json";
  const CITY_RESULTS_LIMIT = 8;

  const RATES = {
    apartment: {
      cities: {}
    },

    house: {
      cities: {},
      plotCities: {}
    },

    plot: {
      cities: {}
    }
  };

  const EXTRA_MULTIPLIERS = {
    parking: 0.03,
    ogrod: 0.08,
    balkon: 0.02,
    piwnica: 0.02
  };

  const state = {
    type: "apartment",
    value: 0,
    min: 0,
    max: 0,
    cityRate: 0,
    rateSource: "",
    lead: null,
    placesActive: false,
    localitySelected: false,
    addressSelected: false,
    placeId: "",
    localityPlaceId: "",
    formattedAddress: "",
    addressAutofill: false,
    cityDatabaseSelected: false,
    ratesReady: false,
    individualEstimate: false,
    progressStage: 1,
    metaLeadTracked: false,
    profileAccess: null,
    // LC-16: wynik silnika wyceny z Supabase (RPC oblicz_wycene)
    valuation: null,
    voivodeship: "",
    voivodeshipCity: "",
    cityList: [],
    districtCity: ""
  };

  // LC-16: mapowanie typu i mnożniki zapasowe (gdy RPC jest niedostępne)
  const ESTIMATOR_TYPES = {
    apartment: "mieszkanie",
    house: "dom",
    plot: "dzialka"
  };

  const LEGACY_CONDITION_MULTIPLIERS = {
    do_remontu: 0.82,
    do_odswiezenia: 0.94,
    dobry: 1,
    wysoki_standard: 1.12,
    deweloperski: 0.96
  };

  const MATCH_LEVEL_LABELS = {
    district: "dzielnica",
    city: "miasto",
    voivodeship: "województwo",
    country: "średnia krajowa"
  };

  const CONFIDENCE_LABELS = {
    high: "wysoka",
    medium: "średnia",
    low: "niska"
  };

  const qs = (selector, scope = document) => {
    return scope.querySelector(selector);
  };

  const qsa = (selector, scope = document) => {
    return Array.from(scope.querySelectorAll(selector));
  };

  function getSourceAgencySlug() {
    const params =
      new URLSearchParams(
        window.location.search
      );

    const slug =
      String(
        params.get("agencja") || ""
      )
        .trim()
        .toLowerCase();

    if (
      !slug ||
      !/^[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?$/.test(
        slug
      )
    ) {
      return "";
    }

    return slug;
  }

  function profileAccessStorageKey(slug) {
    return (
      "leadchecker_profile_access_" +
      String(slug || "")
    );
  }

  function publishProfileAccess(access) {
    if (
      !access ||
      !access.slug ||
      !access.token
    ) {
      return;
    }

    const payload = {
      type:
        "profil_odblokowany",
      slug:
        String(access.slug)
          .trim()
          .toLowerCase(),
      token:
        String(access.token)
          .trim(),
      wygasa:
        String(
          access.wygasa || ""
        ).trim(),
      timestamp:
        Date.now()
    };

    if (
      !payload.slug ||
      !payload.token
    ) {
      return;
    }

    try {
      localStorage.setItem(
        profileAccessStorageKey(
          payload.slug
        ),
        JSON.stringify(
          payload
        )
      );

      localStorage.setItem(
        "leadchecker_profile_unlock_event",
        JSON.stringify(
          payload
        )
      );
    } catch (error) {
      console.warn(
        "Nie udało się zapisać dostępu do profilu.",
        error
      );
    }

    try {
      if (
        "BroadcastChannel" in window
      ) {
        const channel =
          new BroadcastChannel(
            "leadchecker_profile_unlock"
          );

        channel.postMessage(
          payload
        );

        channel.close();
      }
    } catch (error) {
      console.warn(
        "Nie udało się wysłać sygnału odblokowania profilu.",
        error
      );
    }

    state.profileAccess =
      payload;
  }

  function setVisible(element, visible, display = "block") {
    if (!element) return;

    element.hidden = !visible;
    element.classList.toggle("hidden", !visible);

    element.style.setProperty(
      "display",
      visible ? display : "none",
      "important"
    );
  }

  function scrollToElement(element) {
    if (!element) return;

    window.setTimeout(() => {
      element.scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }, 80);
  }

  function normalizeCity(value) {
    return String(value || "")
      .trim()
      .toLocaleLowerCase("pl")
      .replace(/ł/g, "l")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
  }

  function normalizeSearchText(value) {
    return String(value || "")
      .trim()
      .toLocaleLowerCase("pl")
      .replace(/ł/g, "l")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function resolveRate(rates, city, propertyLabel) {
    const cityKey = normalizeCity(city);
    const direct = Number(rates[cityKey]);

    if (Number.isFinite(direct) && direct > 0) {
      return {
        found: true,
        rate: direct,
        source:
          "Cennik Google Sheets, " +
          propertyLabel
      };
    }

    return {
      found: false,
      rate: 0,
      source:
        "Brak stawki w Cenniku Google Sheets, " +
        propertyLabel
    };
  }

  function clearRateMaps() {
    RATES.apartment.cities = {};
    RATES.house.cities = {};
    RATES.house.plotCities = {};
    RATES.plot.cities = {};
  }

  async function loadRates() {
    clearRateMaps();
    state.ratesReady = false;

    const response = await request({
      action: "getRates"
    });

    if (
      !response ||
      response.status !== "rates_loaded" ||
      !Array.isArray(response.rates)
    ) {
      throw new Error(
        response && response.message
          ? response.message
          : "Nie udało się pobrać cennika."
      );
    }

    response.rates.forEach(item => {
      const cityKey = normalizeCity(
        item && item.city
      );

      if (!cityKey) {
        return;
      }

      const apartment =
        Number(item.apartment);
      const house =
        Number(item.house);
      const plot =
        Number(item.plot);

      if (
        Number.isFinite(apartment) &&
        apartment > 0
      ) {
        RATES.apartment.cities[cityKey] =
          apartment;
      }

      if (
        Number.isFinite(house) &&
        house > 0
      ) {
        RATES.house.cities[cityKey] =
          house;
      }

      if (
        Number.isFinite(plot) &&
        plot > 0
      ) {
        RATES.house.plotCities[cityKey] =
          plot;

        RATES.plot.cities[cityKey] =
          plot;
      }
    });

    state.ratesReady = true;
}

  function valueOf(id) {
    const input = qs("#" + id);

    return input
      ? String(input.value || "").trim()
      : "";
  }

  function selectedText(id) {
    const select = qs("#" + id);

    if (!select || select.selectedIndex < 0) {
      return "brak";
    }

    return String(
      select.options[select.selectedIndex].text || "brak"
    );
  }

  function requiredTextValue(id, label, minLength = 1) {
    const input = qs("#" + id);
    const value = input
      ? String(input.value || "").trim()
      : "";

    if (value.length < minLength) {
      if (input) {
        input.focus();
      }

      throw new Error(
        "Uzupełnij pole: " + label + "."
      );
    }

    return value;
  }

  function postalCodeValue(id, label) {
  const input = qs("#" + id);

  const digits = input
    ? String(input.value || "")
        .replace(/\D/g, "")
        .slice(0, 5)
    : "";

  if (digits.length !== 5) {
    if (input) {
      input.focus();
    }

    throw new Error(
      "Kod pocztowy musi składać się z 5 cyfr."
    );
  }

  const formatted =
    digits.slice(0, 2) +
    "-" +
    digits.slice(2);

  if (input) {
    input.value = formatted;
  }

  return formatted;
}

  function validateSelectedAddress() {
    if (!state.placesActive) {
      return;
    }

    if (!state.localitySelected) {
      const input = qs("#city") || qs("#addressSearch");

      if (input) {
        input.focus();
      }

      throw new Error(
        "Wybierz miejscowość z listy albo pełny adres z podpowiedzi Google."
      );
    }
  }


  function buildingNumberValue() {
    const input = qs("#buildingNumber");
    const value = input
      ? String(input.value || "").trim()
      : "";

    if (!value) {
      if (input) {
        input.focus();
      }

      throw new Error(
        "Uzupełnij pole: numer budynku."
      );
    }

    const match = value.match(/^(\d+)/);

    if (!match || Number(match[1]) === 0) {
      if (input) {
        input.focus();
      }

      throw new Error(
        "Numer budynku nie może mieć wartości 0."
      );
    }

    return value;
  }

  function addressPayload() {
    validateSelectedAddress();

    if (state.type === "plot") {
      return {
        street: "brak",
        buildingNumber: "brak",
        apartmentNumber: "brak",
        postalCode: "brak",
        plotStreet: valueOf("plotStreet") || "brak",
        plotNumber: requiredTextValue(
          "plotNumber",
          "numer działki"
        ),
        plotPostalCode: postalCodeValue(
          "plotPostalCode",
          "kod pocztowy działki"
        ),
        googlePlaceId: state.placeId || "brak",
        addressVerified: state.addressSelected
          ? "Tak"
          : state.localitySelected
            ? "Częściowo"
            : "Nie"
      };
    }

    return {
      street: requiredTextValue(
        "street",
        "ulica",
        3
      ),
      buildingNumber: buildingNumberValue(),
      apartmentNumber:
        valueOf("apartmentNumber") || "brak",
      postalCode: postalCodeValue(
        "postalCode",
        "kod pocztowy"
      ),
      plotStreet: "brak",
      plotNumber: "brak",
      plotPostalCode: "brak",
      googlePlaceId: state.placeId || "brak",
      addressVerified: state.addressSelected
        ? "Tak"
        : state.localitySelected
          ? "Częściowo"
          : "Nie"
    };
  }

  function numberOf(id, label, min, max) {
    const input = qs("#" + id);

    if (!input) {
      throw new Error(
        "Nie znaleziono pola: " + label + "."
      );
    }

    const value = Number(input.value);

    if (!Number.isFinite(value)) {
      input.focus();

      throw new Error(
        "Podaj poprawną wartość w polu: " + label + "."
      );
    }

    if (typeof min === "number" && value < min) {
      input.focus();

      throw new Error(
        "Minimalna wartość pola " +
        label +
        " to " +
        min +
        "."
      );
    }

    if (typeof max === "number" && value > max) {
      input.focus();

      throw new Error(
        "Maksymalna wartość pola " +
        label +
        " to " +
        max +
        "."
      );
    }

    return value;
  }

  function cityValue() {
    const input = qs("#city");
    const city = input
      ? input.value.trim()
      : "";

    if (city.length < 2) {
      if (input) {
        input.focus();
      }

      throw new Error(
        "Wpisz miejscowość nieruchomości."
      );
    }

    return city;
  }

  function reasonValue() {
    const input = qs(
      'input[name="reason"]:checked'
    );

    if (!input) {
      const first = qs(
        'input[name="reason"]'
      );

      if (first) {
        first.focus();
      }

      throw new Error(
        "Wybierz cel wykonania wyceny."
      );
    }

    return input.value;
  }

  function checkedValues(selector) {
    return qsa(selector).map(input => {
      return String(input.value || "").trim();
    });
  }

  function standardMultiplier() {
    const input = qs("#standard");
    const value = input
      ? LEGACY_CONDITION_MULTIPLIERS[input.value]
      : 1;

    return Number.isFinite(value) && value > 0
      ? value
      : 1;
  }

  function extrasMultiplier() {
    return qsa(".extra:checked").reduce(
      (multiplier, input) => {
        const addition =
          Number(EXTRA_MULTIPLIERS[input.value]) || 0;

        return multiplier + addition;
      },
      1
    );
  }

  function validateYear() {
    if (state.type === "plot") {
      return;
    }

    const currentYear =
      new Date().getFullYear();

    numberOf(
      "year",
      "rok budowy",
      1800,
      currentYear + 1
    );
  }

  // Zapasowe liczenie z cennika Google Sheets. Gdy cennik nie jest
  // pobrany, mapy stawek są puste i wynik wraca jako "individual".
  // Funkcja zawsze waliduje pola formularza.
  function calculate(city) {
    validateYear();

    if (state.type === "apartment") {
      numberOf(
        "rooms",
        "liczba pokoi",
        1,
        30
      );

      const area = numberOf(
        "area",
        "metraż",
        10,
        2000
      );

      const floor = numberOf(
        "floor",
        "piętro",
        0,
        100
      );

      const floors = numberOf(
        "buildingFloors",
        "liczba pięter budynku",
        1,
        100
      );

      if (floor > floors) {
        const floorInput = qs("#floor");

        if (floorInput) {
          floorInput.focus();
        }

        throw new Error(
          "Piętro mieszkania nie może być wyższe niż liczba pięter budynku."
        );
      }

      const rateData = resolveRate(
        RATES.apartment.cities,
        city,
        "mieszkanie"
      );

      if (!rateData.found) {
        return {
          individual: true,
          value: 0,
          rate: 0,
          source: rateData.source
        };
      }

      return {
        individual: false,
        value:
          area *
          rateData.rate *
          standardMultiplier() *
          extrasMultiplier(),

        rate: rateData.rate,
        source: rateData.source
      };
    }

    if (state.type === "house") {
      numberOf(
        "houseRooms",
        "liczba pokoi",
        1,
        50
      );

      const area = numberOf(
        "houseArea",
        "metraż domu",
        20,
        5000
      );

      const plot = numberOf(
        "plot",
        "powierzchnia działki",
        0,
        1000000
      );

      numberOf(
        "houseFloors",
        "liczba kondygnacji",
        1,
        10
      );

      const houseRate = resolveRate(
        RATES.house.cities,
        city,
        "dom"
      );

      const plotRate = resolveRate(
        RATES.house.plotCities,
        city,
        "działka przy domu"
      );

      if (
        !houseRate.found ||
        (plot > 0 && !plotRate.found)
      ) {
        const missingSources = [];

        if (!houseRate.found) {
          missingSources.push(
            houseRate.source
          );
        }

        if (
          plot > 0 &&
          !plotRate.found
        ) {
          missingSources.push(
            plotRate.source
          );
        }

        return {
          individual: true,
          value: 0,
          rate: 0,
          source:
            missingSources.join("; ")
        };
      }

      const buildingValue =
        area * houseRate.rate;

      const plotValue =
        plot * plotRate.rate;

      return {
        individual: false,
        value:
          (buildingValue + plotValue) *
          standardMultiplier() *
          extrasMultiplier(),

        rate: houseRate.rate,
        source:
          plot > 0
            ? (
                houseRate.source +
                "; " +
                plotRate.source
              )
            : houseRate.source
      };
    }

    if (state.type === "plot") {
      const area = numberOf(
        "plotArea",
        "powierzchnia działki",
        1,
        10000000
      );

      const rateData = resolveRate(
        RATES.plot.cities,
        city,
        "działka"
      );

      if (!rateData.found) {
        return {
          individual: true,
          value: 0,
          rate: 0,
          source: rateData.source
        };
      }

      return {
        individual: false,
        value: area * rateData.rate,
        rate: rateData.rate,
        source: rateData.source
      };
    }

    throw new Error(
      "Nie rozpoznano rodzaju nieruchomości."
    );
  }

  function propertyPayload() {
    if (state.type === "apartment") {
      return {
        rooms: valueOf("rooms"),
        area: valueOf("area"),
        plotArea: "brak",
        floor: valueOf("floor"),
        buildingFloors: valueOf(
          "buildingFloors"
        ),
        year: valueOf("year"),
        standard: selectedText("standard"),
        plotType: "brak",
        plotRoad: "brak",
        plotPlan: "brak"
      };
    }

    if (state.type === "house") {
      return {
        rooms: valueOf("houseRooms"),
        area: valueOf("houseArea"),
        plotArea: valueOf("plot"),
        floor: "brak",
        buildingFloors: valueOf(
          "houseFloors"
        ),
        year: valueOf("year"),
        standard: selectedText("standard"),
        plotType: "brak",
        plotRoad: "brak",
        plotPlan: "brak"
      };
    }

    const plan = qs("#plotPlan");

    return {
      rooms: "brak",
      area: "brak",
      plotArea: valueOf("plotArea"),
      floor: "brak",
      buildingFloors: "brak",
      year: "brak",
      standard: "brak",
      plotType: selectedText("plotType"),
      plotRoad: selectedText("plotRoad"),
      plotPlan:
        plan && plan.checked
          ? "Tak"
          : "Nie"
    };
  }

  function validEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
      email
    );
  }

  function contactData() {
    const nameInput = qs("#name");
    const emailInput = qs("#email");
    const phoneInput = qs("#phone");
    const consentEstimate = qs("#consentEstimate");
    const consentPartners = qs("#consentPartners");

    const name = nameInput
      ? nameInput.value.trim()
      : "";

    const email = emailInput
      ? emailInput.value.trim().toLowerCase()
      : "";

    const phone = phoneInput
      ? phoneInput.value.trim()
      : "";

    const phoneDigits =
      phone.replace(/\D/g, "");

    if (name.length < 2) {
      if (nameInput) {
        nameInput.focus();
      }

      throw new Error(
        "Podaj imię i nazwisko."
      );
    }

    if (!validEmail(email)) {
      if (emailInput) {
        emailInput.focus();
      }

      throw new Error(
        "Podaj poprawny adres email."
      );
    }

    if (
      phoneDigits.length < 9 ||
      phoneDigits.length > 15
    ) {
      if (phoneInput) {
        phoneInput.focus();
      }

      throw new Error(
        "Podaj poprawny numer telefonu."
      );
    }

    if (!consentEstimate || !consentEstimate.checked) {
      if (consentEstimate) {
        consentEstimate.focus();
      }

      throw new Error(
        "Zaznacz zgodę potrzebną do przygotowania wyceny."
      );
    }

    return {
      name: name,
      email: email,
      phone: phone,
      consentEstimate: "Tak",
      consentPartners:
        consentPartners && consentPartners.checked
          ? "Tak"
          : "Nie",
      consentDate: new Date().toISOString(),
      privacyVersion: "2026-09-13"
    };
  }


  function setProgress(index, name) {
    const safeIndex = Math.min(5, Math.max(1, Number(index) || 1));
    const progress = qs("#formProgress");
    const text = qs("#progressStepText");
    const title = qs("#progressStepName");
    const bar = qs("#progressBar");

    state.progressStage = safeIndex;

    if (progress) {
      progress.setAttribute(
        "aria-valuenow",
        String(safeIndex)
      );
    }

    if (text) {
      text.textContent =
        "Krok " + safeIndex + " z 5";
    }

    if (title) {
      title.textContent = name || "Formularz";
    }

    if (bar) {
      bar.style.width =
        String(safeIndex * 20) + "%";
    }
  }

  function initProgress() {
    const sections = qsa(
      "#calculatorForm [data-progress-index]"
    );

    if (!("IntersectionObserver" in window)) {
      return;
    }

    const observer = new IntersectionObserver(
      entries => {
        if (state.progressStage > 3) {
          return;
        }

        const visible = entries
          .filter(entry => entry.isIntersecting)
          .sort((first, second) => {
            return second.intersectionRatio - first.intersectionRatio;
          });

        if (!visible.length) {
          return;
        }

        const element = visible[0].target;
        const index = Number(
          element.dataset.progressIndex
        );
        const name =
          element.dataset.progressName || "Formularz";

        setProgress(index, name);
      },
      {
        rootMargin: "-24% 0px -55% 0px",
        threshold: [0.05, 0.25, 0.5]
      }
    );

    sections.forEach(section => {
      observer.observe(section);
    });
  }

  const MATCH_WEIGHTS = [50, 30, 20];
  let matchPreferenceOrder = [];

  function matchInputById(id) {
    return qsa(".match-preference").find(input => {
      return input.dataset.matchId === id;
    }) || null;
  }

  function getMatchPreferences() {
    return matchPreferenceOrder.map((id, index) => {
      const input = matchInputById(id);

      return {
        id: id,
        nazwa: input
          ? String(input.dataset.matchName || "").trim()
          : "",
        priorytet: index + 1,
        waga: MATCH_WEIGHTS[index] || 0
      };
    });
  }

  function legacyPreferenceValues() {
    return matchPreferenceOrder
      .map(id => {
        const input = matchInputById(id);
        return input
          ? String(input.dataset.legacy || "").trim()
          : "";
      })
      .filter(Boolean);
  }

  function renderMatchPreferences() {
    const counter = qs("#preferenceCounter");

    qsa(".match-kategoria").forEach(card => {
      const id = String(card.dataset.matchId || "");
      const index = matchPreferenceOrder.indexOf(id);
      const selected = index >= 0;
      const input = matchInputById(id);
      const selectButton = qs(
        ".match-kategoria-wybor",
        card
      );
      const badge = qs(
        ".match-priorytet",
        card
      );
      const actions = qs(
        ".match-kategoria-akcje",
        card
      );
      const up = qs(
        ".match-przesun-gora",
        card
      );
      const down = qs(
        ".match-przesun-dol",
        card
      );

      card.classList.toggle(
        "wybrana",
        selected
      );

      if (input) {
        input.checked = selected;
      }

      if (selectButton) {
        selectButton.setAttribute(
          "aria-pressed",
          String(selected)
        );
      }

      if (badge) {
        badge.hidden = !selected;
        badge.textContent = selected
          ? "Priorytet " +
            String(index + 1) +
            " · " +
            String(MATCH_WEIGHTS[index]) +
            "%"
          : "";
      }

      if (actions) {
        actions.hidden = !selected;
      }

      if (up) {
        up.disabled = !selected || index === 0;
      }

      if (down) {
        down.disabled =
          !selected ||
          index === matchPreferenceOrder.length - 1;
      }
    });

    if (counter) {
      counter.textContent =
        String(matchPreferenceOrder.length) +
        " z 3";
    }
  }

  function selectMatchPreference(id) {
    const existingIndex =
      matchPreferenceOrder.indexOf(id);

    if (existingIndex >= 0) {
      matchPreferenceOrder.splice(
        existingIndex,
        1
      );

      renderMatchPreferences();
      return;
    }

    if (matchPreferenceOrder.length >= 3) {
      window.alert(
        "Możesz wybrać maksymalnie 3 kategorie."
      );
      return;
    }

    matchPreferenceOrder.push(id);
    renderMatchPreferences();
  }

  function moveMatchPreference(id, direction) {
    const index = matchPreferenceOrder.indexOf(id);

    if (index < 0) {
      return;
    }

    const targetIndex = index + direction;

    if (
      targetIndex < 0 ||
      targetIndex >= matchPreferenceOrder.length
    ) {
      return;
    }

    const temp = matchPreferenceOrder[index];
    matchPreferenceOrder[index] =
      matchPreferenceOrder[targetIndex];
    matchPreferenceOrder[targetIndex] = temp;

    renderMatchPreferences();
  }

  function initPreferences() {
    matchPreferenceOrder = qsa(
      ".match-preference:checked"
    )
      .map(input => input.dataset.matchId)
      .filter(Boolean)
      .slice(0, 3);

    qsa(".match-kategoria").forEach(card => {
      const id = String(card.dataset.matchId || "");
      const selectButton = qs(
        ".match-kategoria-wybor",
        card
      );
      const up = qs(
        ".match-przesun-gora",
        card
      );
      const down = qs(
        ".match-przesun-dol",
        card
      );
      const remove = qs(
        ".match-usun",
        card
      );

      if (selectButton) {
        selectButton.addEventListener(
          "click",
          () => selectMatchPreference(id)
        );
      }

      if (up) {
        up.addEventListener(
          "click",
          () => moveMatchPreference(id, -1)
        );
      }

      if (down) {
        down.addEventListener(
          "click",
          () => moveMatchPreference(id, 1)
        );
      }

      if (remove) {
        remove.addEventListener(
          "click",
          () => selectMatchPreference(id)
        );
      }
    });

    renderMatchPreferences();
  }

  function campaignStorageKey(name) {
    return "leadchecker_campaign_" + name;
  }

  function saveCampaignValue(name, value) {
    if (!value) {
      return;
    }

    sessionStorage.setItem(
      campaignStorageKey(name),
      String(value).slice(0, 500)
    );
  }

  function saveCampaignValueIfMissing(name, value) {
    if (!value) {
      return;
    }

    const key = campaignStorageKey(name);

    if (sessionStorage.getItem(key)) {
      return;
    }

    sessionStorage.setItem(
      key,
      String(value).slice(0, 500)
    );
  }

  function readCampaignValue(name) {
    return sessionStorage.getItem(
      campaignStorageKey(name)
    ) || "brak";
  }

  function captureCampaignData() {
    const params = new URLSearchParams(
      window.location.search
    );

    [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term"
    ].forEach(name => {
      saveCampaignValue(
        name,
        params.get(name)
      );
    });

    saveCampaignValueIfMissing(
      "landing_page",
      window.location.href
    );

    saveCampaignValueIfMissing(
      "referrer",
      document.referrer || "wejście bezpośrednie"
    );
  }

  function campaignPayload() {
    const source = readCampaignValue(
      "utm_source"
    );

    return {
      trafficSource:
        source !== "brak"
          ? source
          : readCampaignValue("referrer"),
      utmSource: source,
      utmMedium: readCampaignValue("utm_medium"),
      utmCampaign: readCampaignValue("utm_campaign"),
      utmContent: readCampaignValue("utm_content"),
      utmTerm: readCampaignValue("utm_term"),
      landingPage: readCampaignValue("landing_page"),
      referrer: readCampaignValue("referrer")
    };
  }

  function setAddressStatus(message, type) {
    const status = qs("#addressStatus");

    if (!status) {
      return;
    }

    status.textContent = message;
    status.classList.toggle(
      "poprawny",
      type === "success"
    );
    status.classList.toggle(
      "blad",
      type === "error"
    );
  }

  function setRawInputValue(id, value) {
    const input = qs("#" + id);

    if (!input) {
      return;
    }

    input.value = String(value || "");

    input.dispatchEvent(
      new Event("input", {
        bubbles: true
      })
    );
  }

  function updatePlaceIdInput() {
    const placeInput = qs("#googlePlaceId");

    if (placeInput) {
      placeInput.value = state.placeId;
    }
  }







  function clearAddressSelection(showMessage = true) {
    if (state.addressAutofill) {
      return;
    }

    state.localitySelected = false;
    state.addressSelected = false;
    state.placeId = "";
    state.localityPlaceId = "";
    state.formattedAddress = "";
    state.cityDatabaseSelected = false;
    updatePlaceIdInput();

    if (showMessage && state.placesActive) {
      setAddressStatus(
        "Wybierz miejscowość lub pełny adres z listy podpowiedzi.",
        "error"
      );
    }
  }


  function addressComponent(components, types) {
    for (const type of types) {
      const component = components.find(item => {
        return Array.isArray(item.types) &&
          item.types.includes(type);
      });

      if (component) {
        return component.long_name ||
          component.short_name ||
          "";
      }
    }

    return "";
  }

  function addressParts(place) {
    const components = Array.isArray(
      place.address_components
    )
      ? place.address_components
      : [];

    const city = addressComponent(
      components,
      [
        "locality",
        "postal_town",
        "sublocality_level_1",
        "sublocality",
        "administrative_area_level_3",
        "administrative_area_level_4"
      ]
    );

    const street = addressComponent(
      components,
      ["route"]
    );

    const buildingNumber = addressComponent(
      components,
      ["street_number"]
    );

    const postalCode = addressComponent(
      components,
      ["postal_code"]
    );

    return {
      city: city,
      street: street,
      buildingNumber: buildingNumber,
      postalCode: postalCode
    };
  }







  function markLocality(place, city) {
    state.localitySelected = Boolean(city);
    state.localityPlaceId = String(
      place.place_id || ""
    );
    state.placeId = state.localityPlaceId;
    updatePlaceIdInput();
  }


  function fillAddressFromMainPlace(place) {
    const parts = addressParts(place);
    const formatted = String(
      place.formatted_address ||
      place.name ||
      ""
    );

    if (!parts.city) {
      clearAddressSelection(false);

      setAddressStatus(
        "Nie udało się rozpoznać miejscowości. Wybierz inny wynik.",
        "error"
      );
      return;
    }

    state.addressAutofill = true;

    setRawInputValue(
      "city",
      parts.city
    );

    if (parts.street) {
      setRawInputValue(
        "street",
        parts.street
      );
      setRawInputValue(
        "plotStreet",
        parts.street
      );
    } else {
      setRawInputValue(
        "street",
        ""
      );
      setRawInputValue(
        "plotStreet",
        ""
      );
    }

    if (parts.buildingNumber) {
      setRawInputValue(
        "buildingNumber",
        parts.buildingNumber
      );
    } else {
      setRawInputValue(
        "buildingNumber",
        ""
      );
    }

    if (parts.postalCode) {
      setRawInputValue(
        "postalCode",
        parts.postalCode
      );
      setRawInputValue(
        "plotPostalCode",
        parts.postalCode
      );
    }

    state.addressAutofill = false;

    markLocality(
      place,
      parts.city
    );

    state.cityDatabaseSelected = false;

    setCityStatus(
      "Miejscowość uzupełniona na podstawie wybranego adresu.",
      "success"
    );

    state.addressSelected = Boolean(
      parts.street &&
      parts.buildingNumber
    );
    state.placeId = String(
      place.place_id ||
      state.localityPlaceId ||
      ""
    );
    state.formattedAddress = formatted;
    updatePlaceIdInput();

    const searchInput =
      qs("#addressSearch");

    if (searchInput && formatted) {
      searchInput.value = formatted;
    }

    if (
      parts.street &&
      parts.buildingNumber
    ) {
      setAddressStatus(
        "Pełny adres został wybrany. Sprawdź automatycznie uzupełnione pola.",
        "success"
      );
      return;
    }

    if (parts.street) {
      setAddressStatus(
        "Ulica została rozpoznana. Uzupełnij numer budynku i brakujące dane.",
        "success"
      );

      const buildingInput =
        qs("#buildingNumber");

      if (buildingInput) {
        window.setTimeout(() => {
          buildingInput.focus();
        }, 100);
      }
      return;
    }

    setAddressStatus(
      "Miejscowość została wybrana. Uzupełnij ulicę, numer budynku i kod pocztowy w polach poniżej.",
      "success"
    );

    const manualInput = qs(
      state.type === "plot"
        ? "#plotStreet"
        : "#street"
    );

    if (manualInput) {
      window.setTimeout(() => {
        manualInput.focus();
      }, 100);
    }
  }






  function setCityStatus(message, type) {
    const status = qs("#cityStatus");

    if (!status) {
      return;
    }

    status.textContent = message;
    status.classList.toggle(
      "miejscowosc-status-poprawny",
      type === "success"
    );
    status.classList.toggle(
      "miejscowosc-status-blad",
      type === "error"
    );
  }

  async function loadCityDatabase() {
    const response = await fetch(
      CITY_DATA_URL,
      {
        cache: "no-store"
      }
    );

    if (!response.ok) {
      throw new Error(
        "Nie udało się pobrać bazy miejscowości."
      );
    }

    const data = await response.json();

    if (!Array.isArray(data)) {
      throw new Error(
        "Baza miejscowości ma nieprawidłowy format."
      );
    }

    return data
      .map(item => {
        const name = String(
          item && item.nazwa
            ? item.nazwa
            : ""
        ).trim();

        const voivodeship = String(
          item && item.wojewodztwo
            ? item.wojewodztwo
            : ""
        ).trim();

        const county = String(
          item && item.powiat
            ? item.powiat
            : ""
        ).trim();

        return {
          name: name,
          voivodeship: voivodeship,
          county: county,
          normalizedName:
            normalizeSearchText(name)
        };
      })
      .filter(item => {
        return Boolean(
          item.name &&
          item.normalizedName
        );
      })
      .sort((first, second) => {
        return first.name.localeCompare(
          second.name,
          "pl"
        );
      });
  }

  function cityMatchScore(city, query) {
    if (city.normalizedName === query) {
      return 0;
    }

    if (city.normalizedName.startsWith(query)) {
      return 1;
    }

    const words =
      city.normalizedName.split(" ");

    if (
      words.some(word => {
        return word.startsWith(query);
      })
    ) {
      return 2;
    }

    if (city.normalizedName.includes(query)) {
      return 3;
    }

    return 99;
  }

  function findMatchingCities(cities, value) {
    const query =
      normalizeSearchText(value);

    if (query.length < 2) {
      return [];
    }

    return cities
      .map(city => {
        return {
          city: city,
          score: cityMatchScore(
            city,
            query
          )
        };
      })
      .filter(item => {
        return item.score < 99;
      })
      .sort((first, second) => {
        if (first.score !== second.score) {
          return first.score - second.score;
        }

        if (
          first.city.name.length !==
          second.city.name.length
        ) {
          return (
            first.city.name.length -
            second.city.name.length
          );
        }

        return first.city.name.localeCompare(
          second.city.name,
          "pl"
        );
      })
      .slice(0, CITY_RESULTS_LIMIT)
      .map(item => {
        return item.city;
      });
  }

  async function initCityAutocomplete() {
    const input = qs("#city");
    const list = qs("#citySuggestions");

    if (!input || !list) {
      return;
    }

    let cities = [];
    let results = [];
    let activeIndex = -1;

    function closeList() {
      activeIndex = -1;
      list.hidden = true;
      input.setAttribute(
        "aria-expanded",
        "false"
      );
      input.setAttribute(
        "aria-activedescendant",
        ""
      );
    }

    function openList() {
      list.hidden = false;
      input.setAttribute(
        "aria-expanded",
        "true"
      );
    }

    function setActiveIndex(index) {
      const options = qsa(
        ".miejscowosc-opcja",
        list
      );

      if (!options.length) {
        activeIndex = -1;
        input.setAttribute(
          "aria-activedescendant",
          ""
        );
        return;
      }

      if (index < 0) {
        activeIndex =
          options.length - 1;
      } else if (
        index >= options.length
      ) {
        activeIndex = 0;
      } else {
        activeIndex = index;
      }

      options.forEach((option, optionIndex) => {
        const active =
          optionIndex === activeIndex;

        option.classList.toggle(
          "aktywna",
          active
        );

        option.setAttribute(
          "aria-selected",
          String(active)
        );
      });

      const activeOption =
        options[activeIndex];

      if (activeOption) {
        input.setAttribute(
          "aria-activedescendant",
          activeOption.id
        );

        activeOption.scrollIntoView({
          block: "nearest"
        });
      }
    }

    function clearOldAddressFields() {
      state.addressAutofill = true;

      [
        "street",
        "buildingNumber",
        "apartmentNumber",
        "postalCode",
        "plotStreet",
        "plotPostalCode"
      ].forEach(id => {
        setRawInputValue(id, "");
      });

      state.addressAutofill = false;
    }

    function selectCity(city) {
      const hadAddress =
        state.addressSelected ||
        Boolean(state.placeId);

      input.value = city.name;

      if (hadAddress) {
        clearOldAddressFields();
      }

      state.localitySelected = true;
      state.addressSelected = false;
      state.placeId = "";
      state.localityPlaceId = "";
      state.formattedAddress = "";
      state.cityDatabaseSelected = true;
      state.voivodeship = city.voivodeship || "";
      state.voivodeshipCity = city.name;
      updatePlaceIdInput();
      refreshDistricts(city.name);

      const searchInput =
        qs("#addressSearch");

      if (searchInput) {
        searchInput.value = city.name;
      }

      setCityStatus(
        city.name +
        ", woj. " +
        city.voivodeship,
        "success"
      );

      setAddressStatus(
        "Miejscowość została wybrana z bazy. Uzupełnij ulicę, numer budynku i kod pocztowy.",
        "success"
      );

      closeList();

      const nextInput = qs(
        state.type === "plot"
          ? "#plotStreet"
          : "#street"
      );

      if (nextInput) {
        window.setTimeout(() => {
          nextInput.focus();
        }, 80);
      }
    }

    function renderResults(nextResults) {
      results = nextResults;
      activeIndex = -1;
      list.replaceChildren();

      if (!results.length) {
        const empty =
          document.createElement("div");

        empty.className =
          "miejscowosc-brak";

        empty.textContent =
          "Brak pasujących miejscowości. Możesz wybrać pełny adres z podpowiedzi Google.";

        list.appendChild(empty);
        openList();
        return;
      }

      results.forEach((city, index) => {
        const option =
          document.createElement("button");

        const name =
          document.createElement("span");

        const context =
          document.createElement("span");

        option.type = "button";
        option.tabIndex = -1;
        option.id =
          "citySuggestion" + index;

        option.className =
          "miejscowosc-opcja";

        option.setAttribute(
          "role",
          "option"
        );

        option.setAttribute(
          "aria-selected",
          "false"
        );

        name.className =
          "miejscowosc-opcja-nazwa";

        name.textContent = city.name;

        context.className =
          "miejscowosc-opcja-kontekst";

        context.textContent =
          "woj. " + city.voivodeship;

        option.appendChild(name);
        option.appendChild(context);

        option.addEventListener(
          "pointerdown",
          event => {
            event.preventDefault();
            selectCity(city);
          }
        );

        list.appendChild(option);
      });

      openList();
    }

    try {
      cities =
        await loadCityDatabase();

      state.cityList = cities;

      setCityStatus(
        "Wpisz co najmniej 2 litery i wybierz miejscowość z listy.",
        ""
      );
    } catch (error) {
      console.error(error);

      setCityStatus(
        "Nie udało się wczytać listy miejscowości. Skorzystaj z pola pełnego adresu.",
        "error"
      );

      return;
    }

    input.addEventListener(
      "input",
      () => {
        if (state.addressAutofill) {
          closeList();

          setCityStatus(
            "Miejscowość uzupełniona na podstawie wybranego adresu.",
            "success"
          );

          return;
        }

        state.cityDatabaseSelected = false;

        const query =
          normalizeSearchText(
            input.value
          );

        if (query.length < 2) {
          closeList();

          setCityStatus(
            "Wpisz co najmniej 2 litery i wybierz miejscowość z listy.",
            ""
          );

          return;
        }

        renderResults(
          findMatchingCities(
            cities,
            input.value
          )
        );
      }
    );

    input.addEventListener(
      "focus",
      () => {
        const query =
          normalizeSearchText(
            input.value
          );

        if (
          query.length >= 2 &&
          !state.cityDatabaseSelected
        ) {
          renderResults(
            findMatchingCities(
              cities,
              input.value
            )
          );
        }
      }
    );

    input.addEventListener(
      "keydown",
      event => {
        if (
          event.key === "ArrowDown"
        ) {
          const matches =
            findMatchingCities(
              cities,
              input.value
            );

          if (!matches.length) {
            return;
          }

          event.preventDefault();

          if (list.hidden) {
            renderResults(matches);
          }

          setActiveIndex(
            activeIndex + 1
          );
          return;
        }

        if (
          event.key === "ArrowUp"
        ) {
          const matches =
            findMatchingCities(
              cities,
              input.value
            );

          if (!matches.length) {
            return;
          }

          event.preventDefault();

          if (list.hidden) {
            renderResults(matches);
          }

          setActiveIndex(
            activeIndex - 1
          );
          return;
        }

        if (
          event.key === "Enter" &&
          !list.hidden &&
          results.length
        ) {
          event.preventDefault();

          selectCity(
            results[
              activeIndex >= 0
                ? activeIndex
                : 0
            ]
          );
          return;
        }

        if (event.key === "Escape") {
          closeList();
        }
      }
    );

    input.addEventListener(
      "blur",
      () => {
        window.setTimeout(
          closeList,
          120
        );
      }
    );

    document.addEventListener(
      "pointerdown",
      event => {
        const wrapper = input.closest(
          ".miejscowosc-autocomplete"
        );

        if (
          wrapper &&
          !wrapper.contains(event.target)
        ) {
          closeList();
        }
      }
    );
  }

  function hasGooglePlacesConsent() {
    return Boolean(
      window.LeadCheckerConsent &&
      window.LeadCheckerConsent.has(
        "googlePlaces"
      )
    );
  }

  function loadGooglePlaces() {
    if (!hasGooglePlacesConsent()) {
      return Promise.resolve(false);
    }

    const key = String(
      window.LEADCHECKER_GOOGLE_MAPS_KEY || ""
    ).trim();

    if (!key) {
return Promise.resolve(false);
    }

    if (
      window.google &&
      window.google.maps &&
      window.google.maps.places
    ) {
      return Promise.resolve(true);
    }

    return new Promise(resolve => {
      const script =
        document.createElement("script");

      const callbackName =
        "__leadCheckerEstimatorGoogleReady";

      const params =
        new URLSearchParams({
          key: key,
          loading: "async",
          libraries: "places",
          language: "pl",
          region: "PL",
          v: "weekly",
          callback: callbackName
        });

      script.src =
        "https://maps.googleapis.com/maps/api/js?" +
        params.toString();
      script.async = true;
      script.defer = true;

      window[callbackName] = function () {
        resolve(Boolean(
          window.google &&
          window.google.maps &&
          window.google.maps.places
        ));
      };

script.addEventListener(
        "error",
        () => {
          resolve(false);
        }
      );

      document.head.appendChild(script);
    });
  }




  async function initAddressAutocomplete() {
    const input = qs("#addressSearch");

    if (!input) {
      return;
    }

    const loaded =
      await loadGooglePlaces();

    if (!loaded) {
      if (!hasGooglePlacesConsent()) {
        input.placeholder =
          "Wybierz miasto z listy i uzupełnij adres ręcznie";

        setAddressStatus(
          "Podpowiedzi pełnego adresu Google są wyłączone. Miasto wybierz z lokalnej listy, a pozostałe dane uzupełnij ręcznie.",
          ""
        );
      } else {
        setAddressStatus(
          "Podpowiedzi Google są chwilowo niedostępne. Uzupełnij adres ręcznie.",
          ""
        );
      }

      return;
    }

    state.placesActive = true;

    input.placeholder =
      "Wpisz miasto i ulicę, np. Opole, Ozimska 10";

    const autocomplete =
      new google.maps.places.Autocomplete(
        input,
        {
          componentRestrictions: {
            country: "pl"
          },
          fields: [
            "address_components",
            "formatted_address",
            "place_id",
            "name",
            "types"
          ],
          types: ["geocode"]
        }
      );

    autocomplete.addListener(
      "place_changed",
      () => {
        const place =
          autocomplete.getPlace();

        if (!place || !place.place_id) {
          clearAddressSelection();
          return;
        }

        fillAddressFromMainPlace(place);
      }
    );

    input.addEventListener(
      "input",
      () => {
        if (
          state.formattedAddress &&
          input.value ===
            state.formattedAddress
        ) {
          return;
        }

        clearAddressSelection();
      }
    );

    const cityInput = qs("#city");

    if (cityInput) {
      cityInput.addEventListener(
        "input",
        () => {
          clearAddressSelection();
        }
      );
    }

    [
      "street",
      "buildingNumber",
      "postalCode",
      "plotStreet",
      "plotPostalCode"
    ].forEach(id => {
      const field = qs("#" + id);

      if (!field) {
        return;
      }

      field.addEventListener(
        "input",
        () => {
          if (
            state.addressAutofill ||
            !state.localitySelected
          ) {
            return;
          }

          state.addressSelected = false;

          setAddressStatus(
            "Miejscowość jest zweryfikowana. Sprawdź ręcznie uzupełnione dane adresowe.",
            "success"
          );
        }
      );
    });

    setAddressStatus(
      "Wpisz miasto i ulicę, a następnie wybierz adres z podpowiedzi.",
      ""
    );
  }


  async function request(payload) {
  const controller = new AbortController();

  const timeout = window.setTimeout(function () {
    controller.abort();
  }, 60000);

  try {
const response = await fetch(SCRIPT_URL, {
      method: "POST",

      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },

      body: JSON.stringify(payload),
      signal: controller.signal,
      redirect: "follow"
    });

    const responseText = await response.text();
if (!response.ok) {
      throw new Error(
        "Serwer zwrócił błąd HTTP " +
        response.status +
        "."
      );
    }

    if (!responseText.trim()) {
      throw new Error(
        "Serwer zwrócił pustą odpowiedź."
      );
    }

    let responseData;

    try {
      responseData = JSON.parse(responseText);
    } catch (error) {
      console.error(
        "Nie można odczytać odpowiedzi JSON:",
        responseText
      );

      throw new Error(
        "Serwer zwrócił odpowiedź w nieprawidłowym formacie."
      );
    }

    return responseData;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(
        "Wysyłanie trwało zbyt długo. Spróbuj ponownie za chwilę."
      );
    }

    if (
      error instanceof TypeError &&
      String(error.message).includes("fetch")
    ) {
      throw new Error(
        "Nie udało się połączyć z usługą wyceny."
      );
    }

    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

  function loading(
    button,
    active,
    text
  ) {
    if (!button) {
      return;
    }

    if (active) {
      if (!button.dataset.originalText) {
        button.dataset.originalText =
          button.textContent.trim();
      }

      button.disabled = true;
      button.textContent = text;

      button.setAttribute(
        "aria-busy",
        "true"
      );

      return;
    }

    button.disabled = false;

    button.textContent =
      button.dataset.originalText ||
      button.textContent;

    button.removeAttribute(
      "aria-busy"
    );
  }

  function resetResult() {
    state.value = 0;
    state.min = 0;
    state.max = 0;
    state.cityRate = 0;
    state.rateSource = "";
    state.individualEstimate = false;
    state.lead = null;
    state.valuation = null;

    setVisible(
      qs("#result"),
      false
    );

    setVisible(
      qs("#codeBox"),
      false
    );
  }

  function showType(type) {
    state.type = type;

    setVisible(
      qs("#apartmentFields"),
      type === "apartment"
    );

    setVisible(
      qs("#houseFields"),
      type === "house"
    );

    setVisible(
      qs("#plotFields"),
      type === "plot"
    );

    setVisible(
      qs("#buildingDetails"),
      type !== "plot"
    );

    setVisible(
      qs("#buildingAddressFields"),
      type !== "plot"
    );

    setVisible(
      qs("#plotAddressFields"),
      type === "plot"
    );

    [
      [
        qs("#apartmentBtn"),
        "apartment"
      ],
      [
        qs("#houseBtn"),
        "house"
      ],
      [
        qs("#plotBtn"),
        "plot"
      ]
    ].forEach(entry => {
      const button = entry[0];
      const buttonType = entry[1];

      if (!button) {
        return;
      }

      const active =
        buttonType === type;

      button.classList.toggle(
        "active",
        active
      );

      button.setAttribute(
        "aria-pressed",
        String(active)
      );
    });

    resetResult();
    setProgress(
      1,
      "Lokalizacja"
    );
  }

  function initTypeButtons() {
    const apartment =
      qs("#apartmentBtn");

    const house =
      qs("#houseBtn");

    const plot =
      qs("#plotBtn");

    if (
      !apartment ||
      !house ||
      !plot
    ) {
      throw new Error(
        "Nie znaleziono przycisków rodzaju nieruchomości."
      );
    }

    apartment.addEventListener(
      "click",
      () => {
        showType("apartment");
      }
    );

    house.addEventListener(
      "click",
      () => {
        showType("house");
      }
    );

    plot.addEventListener(
      "click",
      () => {
        showType("plot");
      }
    );

    showType("apartment");
  }

  // ---------------------------------------------------------------
  // LC-16: silnik wyceny w Supabase
  // ---------------------------------------------------------------

  function supabaseClient() {
    return window.klientSupabase &&
      typeof window.klientSupabase.rpc === "function"
      ? window.klientSupabase
      : null;
  }

  function voivodeshipFor(city) {
    const key = normalizeSearchText(city);

    if (
      state.voivodeship &&
      normalizeSearchText(state.voivodeshipCity) === key
    ) {
      return state.voivodeship;
    }

    const found = state.cityList.find(item => {
      return item.normalizedName === key;
    });

    return found ? found.voivodeship : "";
  }

  async function refreshDistricts(city) {
    const field = qs("#districtField");
    const select = qs("#district");
    const client = supabaseClient();

    if (!field || !select) {
      return;
    }

    const key = normalizeSearchText(city);

    if (key === state.districtCity) {
      return;
    }

    state.districtCity = key;
    select.length = 1;
    select.value = "";
    field.hidden = true;

    if (!client || key.length < 2) {
      return;
    }

    try {
      const { data, error } = await client.rpc(
        "pobierz_dzielnice_wyceny",
        { p_miasto: city }
      );

      if (error) {
        throw error;
      }

      if (state.districtCity !== key) {
        return;
      }

      (Array.isArray(data) ? data : []).forEach(row => {
        const name = row && row.district
          ? String(row.district)
          : "";

        if (!name) {
          return;
        }

        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        select.appendChild(option);
      });

      field.hidden = select.length <= 1;
    } catch (error) {
      console.error("Nie udało się pobrać dzielnic:", error);
    }
  }

  function estimatorArea() {
    if (state.type === "apartment") return Number(valueOf("area"));
    if (state.type === "house") return Number(valueOf("houseArea"));
    return Number(valueOf("plotArea"));
  }

  function estimatorInput(city) {
    const rooms = state.type === "apartment"
      ? valueOf("rooms")
      : state.type === "house"
        ? valueOf("houseRooms")
        : "";

    return {
      voivodeship: voivodeshipFor(city),
      city: city,
      district: state.type === "plot" ? "" : valueOf("district"),
      propertyType: ESTIMATOR_TYPES[state.type],
      marketType: state.type === "plot"
        ? "wtorny"
        : (valueOf("marketType") || "wtorny"),
      areaM2: estimatorArea(),
      rooms: rooms === "" ? null : Number(rooms),
      condition: state.type === "plot"
        ? "dobry"
        : (valueOf("standard") || "dobry"),
      extras: state.type === "plot"
        ? []
        : checkedValues(".extra:checked")
    };
  }

  async function fetchValuation(input) {
    const client = supabaseClient();

    if (!client) {
      return null;
    }

    try {
      const { data, error } = await client.rpc(
        "oblicz_wycene",
        { p_dane: input }
      );

      if (error) {
        throw error;
      }

      return data && data.found ? data : null;
    } catch (error) {
      console.error("Silnik wyceny niedostępny, używam cennika zapasowego:", error);
      return null;
    }
  }

  async function linkValuationToLead(email) {
    const client = supabaseClient();

    if (!client || !state.valuation || !state.valuation.valuationId) {
      return;
    }

    try {
      const { error } = await client.rpc(
        "powiaz_wycene_z_leadem",
        {
          p_id_wyceny: state.valuation.valuationId,
          p_email: email
        }
      );

      if (error) {
        throw error;
      }
    } catch (error) {
      console.error("Nie udało się powiązać wyceny z leadem:", error);
    }
  }

  function formatPln(value) {
    return Math.round(Number(value) || 0).toLocaleString("pl-PL") + " zł";
  }

  function valuationCard() {
    const valuation = state.valuation;

    const card = document.createElement("div");
    card.className = "wynik-wyceny";

    const label = document.createElement("p");
    label.className = "wynik-wyceny-etykieta";
    label.textContent = "Orientacyjna wartość Twojej nieruchomości";

    const range = document.createElement("p");
    range.className = "wynik-wyceny-przedzial";

    const details = document.createElement("ul");
    details.className = "wynik-wyceny-szczegoly";

    function addDetail(name, value) {
      const item = document.createElement("li");
      const strong = document.createElement("strong");
      strong.textContent = value;
      item.append(name + ": ", strong);
      details.appendChild(item);
    }

    if (valuation) {
      range.textContent =
        formatPln(valuation.priceMin) +
        " – " +
        formatPln(valuation.priceMax);

      addDetail(
        "Szacowana cena za m²",
        "ok. " + formatPln(valuation.pricePerM2)
      );

      addDetail(
        "Dokładność",
        (CONFIDENCE_LABELS[valuation.confidence] || valuation.confidence) +
        " (dane: " +
        (MATCH_LEVEL_LABELS[valuation.matchLevel] || valuation.matchLevel) +
        ")"
      );
    } else {
      range.textContent =
        formatPln(state.min) + " – " + formatPln(state.max);

      addDetail("Dokładność", "orientacyjna (cennik ogólny)");
    }

    const hook = document.createElement("p");
    hook.className = "wynik-wyceny-haczyk";
    hook.textContent =
      "Chcesz sprzedać bliżej górnej granicy (" +
      formatPln(valuation ? valuation.priceMax : state.max) +
      ")? Dobre biuro w Twojej okolicy pomoże to osiągnąć.";

    const legal = document.createElement("p");
    legal.className = "wynik-wyceny-nota";
    legal.textContent =
      "To wycena orientacyjna, wyliczona automatycznie na podstawie średnich cen ofertowych w okolicy. " +
      "Nie jest operatem szacunkowym w rozumieniu ustawy o gospodarce nieruchomościami.";

    card.append(label, range, details, hook, legal);

    return card;
  }

  function initCalculator() {
    const form =
      qs("#calculatorForm");

    const result =
      qs("#result");

    const price =
      qs("#price");

    const leadForm =
      qs("#leadForm");

    const codeBox =
      qs("#codeBox");

    if (
      !form ||
      !result ||
      !price ||
      !leadForm ||
      !codeBox
    ) {
      throw new Error(
        "Brakuje elementów formularza estymatora."
      );
    }

    form.noValidate = true;

    const cityInput = qs("#city");

    if (cityInput) {
      cityInput.addEventListener("change", () => {
        refreshDistricts(cityInput.value.trim());
      });
    }

    form.addEventListener(
      "submit",
      async event => {
        event.preventDefault();

        const submitButton = qs(
          'button[type="submit"]',
          form
        );

        try {
          const city =
            cityValue();

          addressPayload();

          const reason =
            reasonValue();

          // Walidacja pól + zapasowy wynik z cennika Google Sheets
          const estimate =
            calculate(city);

          if (submitButton) {
            loading(submitButton, true, "Liczę wycenę");
          }

          // LC-16: właściwa wycena z silnika w Supabase
          state.valuation =
            await fetchValuation(
              estimatorInput(city)
            );

          if (state.valuation) {
            estimate.individual = false;
            estimate.value = state.valuation.priceMid;
            estimate.rate = state.valuation.basePricePerM2;
            estimate.source =
              "Silnik LC-16: " +
              (state.valuation.benchmark &&
               state.valuation.benchmark.sourceName
                ? state.valuation.benchmark.sourceName
                : "baza stawek") +
              ", poziom: " +
              state.valuation.matchLevel;
          }

          state.individualEstimate =
            Boolean(
              estimate.individual
            );

          if (
            !state.individualEstimate &&
            (
              !Number.isFinite(
                estimate.value
              ) ||
              estimate.value <= 0
            )
          ) {
            throw new Error(
              "Nie udało się obliczyć wartości nieruchomości."
            );
          }

          state.value =
            state.individualEstimate
              ? 0
              : Math.round(
                  estimate.value
                );

          state.min =
            state.individualEstimate
              ? 0
              : state.valuation
                ? state.valuation.priceMin
                : Math.round(
                    state.value * 0.9
                  );

          state.max =
            state.individualEstimate
              ? 0
              : state.valuation
                ? state.valuation.priceMax
                : Math.round(
                    state.value * 1.1
                  );

          state.cityRate =
            state.individualEstimate
              ? 0
              : Math.round(
                  estimate.rate
                );

          state.rateSource =
            estimate.source;

          state.lead = {
            city: city,
            reason: reason
          };

          price.innerHTML =
            "<h3>Dokończ zgłoszenie</h3>" +
            "<p>Podaj dane kontaktowe i potwierdź adres email. Po weryfikacji zgłoszenia zespół LeadChecker zajmie się jego dalszą obsługą.</p>";

          setVisible(
            result,
            true
          );

          setVisible(
            leadForm,
            true,
            "grid"
          );

          setProgress(
            4,
            "Dane kontaktowe"
          );

          setVisible(
            codeBox,
            false
          );

          scrollToElement(
            result
          );
        } catch (error) {
          console.error(error);

          window.alert(
            error.message ||
            "Sprawdź wprowadzone dane."
          );
        } finally {
          loading(
            submitButton,
            false
          );
        }
      }
    );
  }

  function initLeadForm() {
    const form =
      qs("#leadForm");

    const codeBox =
      qs("#codeBox");

    if (!form || !codeBox) {
      throw new Error(
        "Brakuje formularza danych kontaktowych."
      );
    }

    form.noValidate = true;

    form.addEventListener(
      "submit",
      async event => {
        event.preventDefault();

        const button = qs(
          'button[type="submit"]',
          form
        );

        try {
          if (
            state.value <= 0 &&
            !state.individualEstimate
          ) {
            throw new Error(
              "Najpierw oblicz wartość nieruchomości."
            );
          }

          const contact =
            contactData();

          const payload =
            Object.assign(
              {
                action: "sendCode",
                type: state.type,
                city: cityValue(),
                name: contact.name,
                email: contact.email,
                phone: contact.phone,
                value: state.value,
                minimumValue: state.min,
                maximumValue: state.max,
                cityRate: state.cityRate,
                rateSource:
                  state.rateSource,
                individualEstimate:
                  state.individualEstimate
                    ? "Tak"
                    : "Nie",
                // LC-16: dane silnika wyceny (Apps Script może je pominąć)
                valuationId:
                  state.valuation
                    ? state.valuation.valuationId
                    : "",
                valuationLevel:
                  state.valuation
                    ? state.valuation.matchLevel
                    : "",
                valuationConfidence:
                  state.valuation
                    ? state.valuation.confidence
                    : "",
                marketType:
                  state.type === "plot"
                    ? "brak"
                    : valueOf("marketType"),
                district:
                  state.type === "plot"
                    ? "brak"
                    : (valueOf("district") || "brak"),
                reason: reasonValue(),
                consentEstimate:
                  contact.consentEstimate,
                consentPartners:
                  contact.consentPartners,
                consentDate:
                  contact.consentDate,
                privacyVersion:
                  contact.privacyVersion,

                agencySlug:
                  getSourceAgencySlug(),

                preferences:
                  legacyPreferenceValues().join(", "),

                matchPreferences:
                  getMatchPreferences()
                    .map(item => {
                      return (
                        item.id +
                        ":" +
                        String(item.priorytet) +
                        ":" +
                        String(item.waga)
                      );
                    })
                    .join(", "),

                matchPreferencesJson:
                  JSON.stringify(
                    getMatchPreferences()
                  ),

                extras:
                  checkedValues(
                    ".extra:checked"
                  ).join(", "),

                plotUtilities:
                  checkedValues(
                    ".plotUtility:checked"
                  ).join(", ")
              },

              propertyPayload(),
              addressPayload(),
              campaignPayload()
            );

          state.lead = payload;

          loading(
            button,
            true,
            "Wysyłanie kodu"
          );

          const response =
            await request(payload);

          if (
            !response ||
            response.status !==
              "code_sent"
          ) {
            throw new Error(
              response &&
              response.message
                ? response.message
                : "Nie udało się wysłać kodu weryfikacyjnego."
            );
          }

          setVisible(
            form,
            false
          );

          setVisible(
            codeBox,
            true
          );

          setProgress(
            5,
            "Potwierdzenie email"
          );

          scrollToElement(
            codeBox
          );

          const codeInput =
            qs("#verifyCode");

          if (codeInput) {
            codeInput.focus();
          }
        } catch (error) {
          console.error(error);

          window.alert(
            error.message ||
            "Nie udało się wysłać kodu weryfikacyjnego."
          );
        } finally {
          loading(
            button,
            false
          );
        }
      }
    );
  }

  function showResult() {
    const result =
        qs("#result");

    const price =
        qs("#price");

    const heading =
        qs(
            ".wynik-estymatora-naglowek h2"
        );

    if (
        !result ||
        !price
    ) {
        return;
    }

    if (heading) {
        heading.textContent =
            "Dziękujemy za zgłoszenie";
    }

    price.innerHTML = "";

    const tytul =
        document.createElement(
            "h3"
        );

    tytul.textContent =
        "Adres email został potwierdzony";

    const tekst =
        document.createElement(
            "p"
        );

    tekst.textContent =
        "Twoje zgłoszenie oraz dane nieruchomości zostały przekazane do zespołu LeadChecker.";

    const kontakt =
        document.createElement(
            "p"
        );

    kontakt.textContent =
        state.profileAccess
            ? "Profil wybranej agencji został odblokowany w poprzedniej karcie. Możesz do niej wrócić."
            : "Skontaktujemy się z Tobą w sprawie dalszych szczegółów.";

    price.append(
        tytul
    );

    // LC-16: karta z wyceną orientacyjną po potwierdzeniu kontaktu
    if (
        !state.individualEstimate &&
        state.max > 0
    ) {
        price.appendChild(
            valuationCard()
        );
    }

    price.append(
        tekst,
        kontakt
    );

    const miejscowosc =
        String(
            state.lead &&
            state.lead.city
                ? state.lead.city
                : ""
        ).trim();

    const zgodaPartnerska =
        state.lead &&
        state.lead.consentPartners ===
            "Tak";

    const matchIds =
        getMatchPreferences()
            .map(item => {
                return String(
                    item &&
                    item.id
                        ? item.id
                        : ""
                ).trim();
            })
            .filter(Boolean)
            .slice(0, 3);

    if (
        miejscowosc &&
        zgodaPartnerska
    ) {
        const lokalnie =
            window.location.hostname ===
                "127.0.0.1" ||
            window.location.hostname ===
                "localhost";

        const parametry =
            new URLSearchParams();

        parametry.set(
            "miejscowosc",
            miejscowosc
        );

        if (matchIds.length) {
            parametry.set(
                "match",
                matchIds.join(",")
            );
        }

        const adres =
            (
                lokalnie
                    ? "agencje.html?"
                    : "/agencje?"
            ) +
            parametry.toString();

        const sekcjaAgencji =
            document.createElement(
                "div"
            );

        sekcjaAgencji.className =
            "wynik-agencje";

        const opisAgencji =
            document.createElement(
                "p"
            );

        opisAgencji.textContent =
            matchIds.length
                ? "Na podstawie Twoich priorytetów możemy pokazać biura najlepiej dopasowane do Twoich oczekiwań."
                : "Możesz również sprawdzić biura nieruchomości działające w Twojej okolicy.";

        const link =
            document.createElement(
                "a"
            );

        link.className =
            "wynik-agencje-link";

        link.href =
            adres;

        link.textContent =
            matchIds.length
                ? "Zobacz najlepiej dopasowane agencje"
                : "Zobacz agencje w " +
                  miejscowosc;

        sekcjaAgencji.append(
            opisAgencji,
            link
        );

        price.appendChild(
            sekcjaAgencji
        );
    }

    setVisible(
        result,
        true
    );

    setVisible(
        qs("#leadForm"),
        false
    );

    setVisible(
        qs("#codeBox"),
        false
    );

    setProgress(
        5,
        "Gotowe"
    );

    scrollToElement(
        result
    );
}

  function trackMetaLead() {
    if (state.metaLeadTracked) {
      return;
    }

    if (
      !window.LeadCheckerMeta ||
      typeof window.LeadCheckerMeta.track !==
        "function"
    ) {
      return;
    }

    const tracked =
      window.LeadCheckerMeta.track(
        "Lead"
      );

    if (tracked) {
      state.metaLeadTracked = true;
    }
  }

  function initVerifyForm() {
    const form =
      qs("#verifyForm");

    if (!form) {
      throw new Error(
        "Brakuje formularza weryfikacji kodu."
      );
    }

    form.noValidate = true;

    form.addEventListener(
      "submit",
      async event => {
        event.preventDefault();

        const button = qs(
          'button[type="submit"]',
          form
        );

        const input =
          qs("#verifyCode");

        const code = input
          ? String(
              input.value || ""
            ).trim()
          : "";

        try {
          if (
            !state.lead ||
            !state.lead.email
          ) {
            throw new Error(
              "Najpierw wyślij dane kontaktowe."
            );
          }

          if (!/^\d{6}$/.test(code)) {
            if (input) {
              input.focus();
            }

            throw new Error(
              "Kod powinien składać się z 6 cyfr."
            );
          }

          loading(
            button,
            true,
            "Sprawdzanie kodu"
          );

          const response =
            await request({
              action: "verifyCode",
              email: state.lead.email,
              code: code
            });

          if (
            response &&
            response.status ===
              "verified"
          ) {
            if (
              response.profileAccess &&
              response.profileAccess.token
            ) {
              publishProfileAccess(
                response.profileAccess
              );
            }

            trackMetaLead();
            await linkValuationToLead(
              state.lead.email
            );
            showResult();
            return;
          }

          if (
            response &&
            response.status ===
              "expired"
          ) {
            throw new Error(
              "Kod wygasł. Wyślij nowy kod."
            );
          }

          if (
            response &&
            response.status ===
              "wrong_code"
          ) {
            throw new Error(
              "Podany kod jest nieprawidłowy."
            );
          }

          throw new Error(
            response &&
            response.message
              ? response.message
              : "Nie udało się sprawdzić kodu."
          );
        } catch (error) {
          console.error(error);

          window.alert(
            error.message ||
            "Nie udało się sprawdzić kodu."
          );
        } finally {
          loading(
            button,
            false
          );
        }
      }
    );
  }

  window.changeValue = function (
    id,
    amount
  ) {
    const input =
      qs("#" + id);

    if (!input) {
      return;
    }

    const current =
      Number(input.value) || 0;

    const min =
      input.min !== ""
        ? Number(input.min)
        : null;

    const max =
      input.max !== ""
        ? Number(input.max)
        : null;

    let next =
      current +
      Number(amount || 0);

    if (Number.isFinite(min)) {
      next = Math.max(
        min,
        next
      );
    }

    if (Number.isFinite(max)) {
      next = Math.min(
        max,
        next
      );
    }

    input.value = next;

    input.dispatchEvent(
      new Event(
        "input",
        {
          bubbles: true
        }
      )
    );
  };

  function parseHeroAddress(rawAddress) {
  let address = String(rawAddress || "")
    .trim()
    .replace(/\s+/g, " ");

  let postalCode = "";

  const postalMatch = address.match(/\b\d{2}-\d{3}\b/);

  if (postalMatch) {
    postalCode = postalMatch[0];

    address = address
      .replace(postalMatch[0], "")
      .trim();
  }

  const parts = address
    .split(",")
    .map(function (part) {
      return part.trim();
    })
    .filter(function (part) {
      return part.length > 0;
    });

  let city = "";
  let streetPart = "";

  if (parts.length >= 2) {
    city = parts[0];
    streetPart = parts.slice(1).join(" ");
  } else {
    streetPart = address;
  }

  streetPart = streetPart
    .replace(/^(ul\.?|ulica)\s+/i, "")
    .trim();

  let street = streetPart;
  let buildingNumber = "";
  let apartmentNumber = "";

  const numberMatch = streetPart.match(
    /\s+([0-9]+[A-Za-z]?(?:\/[0-9A-Za-z]+)?)$/
  );

  if (numberMatch) {
    const fullNumber = numberMatch[1];
    const numberParts = fullNumber.split("/");

    buildingNumber = numberParts[0] || "";
    apartmentNumber = numberParts[1] || "";

    street = streetPart
      .slice(0, numberMatch.index)
      .trim();
  }

  return {
    city: city,
    street: street,
    buildingNumber: buildingNumber,
    apartmentNumber: apartmentNumber,
    postalCode: postalCode
  };
}

function setInputValue(id, value) {
  const input = qs("#" + id);

  if (!input || !value) {
    return;
  }

  input.value = value;

  input.dispatchEvent(
    new Event("input", {
      bubbles: true
    })
  );
}

function prefillAddressFromHero() {
  const structuredValue = sessionStorage.getItem(
    "leadcheckerAdresGoogle"
  );

  const legacyValue = sessionStorage.getItem(
    "leadcheckerAdresNieruchomosci"
  );

  let address = null;

  if (structuredValue) {
    try {
      address = JSON.parse(structuredValue);
    } catch (error) {
      console.error(
        "Nie udało się odczytać adresu ze strony głównej:",
        error
      );
    }
  }

  if (address && address.city) {
    state.addressAutofill = true;

    setRawInputValue("city", address.city);
    setRawInputValue("street", address.street || "");
    setRawInputValue(
      "buildingNumber",
      address.buildingNumber || ""
    );
    setRawInputValue("postalCode", address.postalCode || "");
    setRawInputValue("plotStreet", address.street || "");
    setRawInputValue(
      "plotPostalCode",
      address.postalCode || ""
    );

    state.addressAutofill = false;
    state.localitySelected = true;
    state.addressSelected = Boolean(
      address.street && address.buildingNumber
    );
    state.placeId = String(address.placeId || "");
    state.localityPlaceId = state.placeId;
    state.formattedAddress = String(
      address.formattedAddress || legacyValue || ""
    );

    updatePlaceIdInput();

    const searchInput = qs("#addressSearch");

    if (searchInput) {
      searchInput.value = state.formattedAddress;
    }

    state.cityDatabaseSelected = false;

    setCityStatus(
      "Miejscowość została przeniesiona ze strony głównej.",
      "success"
    );

    if (state.addressSelected) {
      setAddressStatus(
        "Adres ze strony głównej został przeniesiony i zweryfikowany.",
        "success"
      );
    } else {
      setAddressStatus(
        "Miejscowość została przeniesiona. Uzupełnij brakujące dane adresowe.",
        "success"
      );
    }

    sessionStorage.removeItem("leadcheckerAdresGoogle");
    sessionStorage.removeItem("leadcheckerAdresNieruchomosci");
    return;
  }

  if (!legacyValue) {
    return;
  }

  const parsed = parseHeroAddress(legacyValue);

  state.addressAutofill = true;

  setRawInputValue("city", parsed.city);
  setRawInputValue("street", parsed.street);
  setRawInputValue(
    "buildingNumber",
    parsed.buildingNumber
  );
  setRawInputValue(
    "apartmentNumber",
    parsed.apartmentNumber
  );
  setRawInputValue("postalCode", parsed.postalCode);
  setRawInputValue("plotStreet", parsed.street);
  setRawInputValue(
    "plotPostalCode",
    parsed.postalCode
  );

  state.addressAutofill = false;
  state.localitySelected = Boolean(parsed.city);
  state.addressSelected = Boolean(
    parsed.street && parsed.buildingNumber
  );
  state.formattedAddress = legacyValue;

  const searchInput = qs("#addressSearch");

  if (searchInput) {
    searchInput.value = legacyValue;
  }

  setCityStatus(
    "Miejscowość została przeniesiona ze strony głównej.",
    "success"
  );

  setAddressStatus(
    "Adres ze strony głównej został przeniesiony. Sprawdź uzupełnione pola.",
    "success"
  );

  sessionStorage.removeItem("leadcheckerAdresNieruchomosci");
}

function initPostalCodeFormatting() {
  [
    "postalCode",
    "plotPostalCode"
  ].forEach(function (id) {
    const input = qs("#" + id);

    if (!input) {
      return;
    }

    input.addEventListener(
      "input",
      function () {
        const digits = String(
          input.value || ""
        )
          .replace(/\D/g, "")
          .slice(0, 5);

        input.value =
          digits.length > 2
            ? digits.slice(0, 2) +
              "-" +
              digits.slice(2)
            : digits;
      }
    );
  });
}

  async function init() {
    if (!qs("#calculatorForm")) {
      return;
    }

    try {
      captureCampaignData();
      initTypeButtons();
      initPostalCodeFormatting();
      initProgress();
      initPreferences();
      initCalculator();
      initLeadForm();
      initVerifyForm();

      try {
        await loadRates();
      } catch (error) {
        console.error(
          "Nie udało się pobrać cennika:",
          error
        );
      }

      await initCityAutocomplete();

      document.addEventListener(
        "leadchecker:consent-changed",
        async event => {
          const nextConsent =
            event.detail || {};

          if (
            nextConsent.googlePlaces &&
            !state.placesActive
          ) {
            await initAddressAutocomplete();
          }
        }
      );

      await initAddressAutocomplete();
      prefillAddressFromHero();
} catch (error) {
      console.error(
        "Błąd uruchamiania estymatora:",
        error
      );
    }
  }

  if (
    document.readyState ===
    "loading"
  ) {
    document.addEventListener(
      "DOMContentLoaded",
      init,
      {
        once: true
      }
    );
  } else {
    init();
  }
})();