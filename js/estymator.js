/*
 * LeadChecker – kreator wyceny nieruchomości (wycena.html).
 *
 * 4 kroki (typ → lokalizacja i metraż → stan → kontakt z kodem SMS),
 * potem karta wyniku z silnika LC-16 (RPC oblicz_wycene) i opcjonalny
 * Perfect Match (kategorie z public.match_kategorie, wagi 50/30/20).
 *
 * Logika bez DOM: js/wycena-kreator.js (window.LeadCheckerKreator).
 * Weryfikacja kodem i zapis leada: Google Apps Script (sendCode/verifyCode).
 */
(function () {
  "use strict";

  if (window.leadCheckerEstimatorLoaded) return;
  window.leadCheckerEstimatorLoaded = true;

  const K = window.LeadCheckerKreator;

  const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwH1LDUAUAHZJJgvwB9OdwX0mabiHGTs8OwPcYp4w1R1TjJEuSZLgwQDrO5vNdCyPXn/exec";
  // Wszystkie miasta z TERYT (GUS); parametr v zmieniamy przy każdej aktualizacji listy.
  const CITY_DATA_URL = "dane/miejscowosci_polska.json?v=teryt-2026";
  const CITY_RESULTS_LIMIT = 6;
  const STORAGE_KEY = "leadchecker_wycena_kreator_v1";
  const AUTO_ADVANCE_MS = 260;

  // Mnożniki stanu dla zapasowego cennika (gdy RPC LC-16 jest niedostępne).
  const FALLBACK_CONDITION = {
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
    high: "Wysoka",
    medium: "Średnia",
    low: "Niska"
  };

  // Ikony kategorii Perfect Match (kod zostaje tylko w danych).
  const MATCH_ICONS = {
    K01: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L3 13V3h10l7.6 7.6a2 2 0 010 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    K02: '<path d="M3 11v2a1 1 0 001 1h2l5 4V6L6 10H4a1 1 0 00-1 1z"/><path d="M15 9a3 3 0 010 6M18 6a7 7 0 010 12"/>',
    K03: '<path d="M4 5h11v8H8l-4 3z"/><path d="M15 9h5v8l-3-2h-6v-2"/>',
    K04: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/>',
    K05: '<circle cx="10" cy="8" r="4"/><path d="M3 20a7 7 0 0111.5-5.4"/><path d="M15 19l2 2 4-4"/>',
    K06: '<path d="M6 16v-5a6 6 0 0112 0v5l2 2H4z"/><path d="M10 21h4"/>',
    K07: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
    K08: '<path d="M4 20h16M6 20V10l6-5 6 5v10"/><path d="M15 3l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
    K09: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    K10: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5a3 3 0 00-3-1.5c-1.7 0-3 .9-3 2s1.3 1.8 3 2 3 .9 3 2-1.3 2-3 2a3 3 0 01-3-1.5M12 6v2M12 16v2"/>',
    K11: '<circle cx="12" cy="10" r="3"/><path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11z"/>',
    K12: '<circle cx="12" cy="8" r="4"/><path d="M5 21a7 7 0 0114 0"/>'
  };

  const RESEND_WAIT_MS = 60000;
  let resendTimer = 0;

  const state = {
    step: 1,
    view: "steps", // steps | result | match | wyniki | potwierdzenie
    data: K.emptyData(),
    matchOrder: [],
    codeSent: false,
    codeEmail: "",
    codePhone: "",
    codeSentAt: 0,
    verified: false,
    result: null,
    resultKey: "",
    consentDate: "",
    cityList: [],
    districtCity: "",
    categories: K.MATCH_FALLBACK.slice(),
    showMoreMatch: false,
    profileAccess: null,
    metaLeadTracked: false,
    rates: null,
    busy: false,
    matches: null, // wynik get_matched_agencies dla bieżących priorytetów
    matchesKey: "",
    assignment: null, // wynik wybierz_biuro_po_wycenie
    choosing: false,
    abandoned: false // użytkownik potwierdził opuszczenie wyceny
  };

  const qs = (selector, scope) => (scope || document).querySelector(selector);
  const qsa = (selector, scope) => Array.from((scope || document).querySelectorAll(selector));

  // -------------------------------------------------------------
  // Pomocnicze
  // -------------------------------------------------------------

  function normalizeSearchText(value) {
    return String(value || "")
      .trim()
      .toLocaleLowerCase("pl")
      .replace(/ł/g, "l")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function formatPln(value) {
    return Math.round(Number(value) || 0).toLocaleString("pl-PL") + " zł";
  }

  function supabaseClient() {
    return window.klientSupabase && typeof window.klientSupabase.rpc === "function"
      ? window.klientSupabase
      : null;
  }

  function isLocalHost() {
    return ["127.0.0.1", "localhost"].indexOf(window.location.hostname) >= 0;
  }

  function getSourceAgencySlug() {
    const slug = String(new URLSearchParams(window.location.search).get("agencja") || "")
      .trim()
      .toLowerCase();

    return /^[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?$/.test(slug) ? slug : "";
  }

  // Biuro, z którego wizytówki klient przyszedł (/wycena?agency=<slug>).
  // null = brak parametru albo wizytówka niedostępna.
  let sourceAgencyPromise = null;

  function loadSourceAgency() {
    if (sourceAgencyPromise) return sourceAgencyPromise;

    const slug = String(new URLSearchParams(window.location.search).get("agency") || "")
      .trim()
      .toLowerCase();
    const client = supabaseClient();

    if (!client || !/^[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?$/.test(slug)) return Promise.resolve(null);

    sourceAgencyPromise = Promise.resolve(client.rpc("pobierz_publiczny_profil_agencji", { p_slug: slug }))
      .then(({ data, error }) => {
        if (error) throw error;
        return data && data.id
          ? {
              agency_id: data.id,
              nazwa: data.nazwa,
              slug: data.slug,
              opis: data.opis,
              url_logo: data.urlLogo,
              is_claimed: data.isClaimed
            }
          : null;
      })
      .catch(error => {
        console.warn("Nie udało się wczytać biura z wizytówki.", error);
        sourceAgencyPromise = null;
        return null;
      });

    return sourceAgencyPromise;
  }

  function publishProfileAccess(access) {
    if (!access || !access.slug || !access.token) return;

    const payload = {
      type: "profil_odblokowany",
      slug: String(access.slug).trim().toLowerCase(),
      token: String(access.token).trim(),
      wygasa: String(access.wygasa || "").trim(),
      timestamp: Date.now()
    };

    try {
      localStorage.setItem("leadchecker_profile_access_" + payload.slug, JSON.stringify(payload));
      localStorage.setItem("leadchecker_profile_unlock_event", JSON.stringify(payload));
    } catch (error) {
      console.warn("Nie udało się zapisać dostępu do profilu.", error);
    }

    try {
      if ("BroadcastChannel" in window) {
        const channel = new BroadcastChannel("leadchecker_profile_unlock");
        channel.postMessage(payload);
        channel.close();
      }
    } catch (error) {
      console.warn("Nie udało się wysłać sygnału odblokowania profilu.", error);
    }

    state.profileAccess = payload;
  }

  function trackMetaLead() {
    if (state.metaLeadTracked) return;

    if (window.LeadCheckerMeta && typeof window.LeadCheckerMeta.track === "function") {
      state.metaLeadTracked = Boolean(window.LeadCheckerMeta.track("Lead"));
    }
  }

  // --- kampanie (UTM) ----------------------------------------------

  function campaignKey(name) {
    return "leadchecker_campaign_" + name;
  }

  function captureCampaignData() {
    const params = new URLSearchParams(window.location.search);

    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(name => {
      const value = params.get(name);
      if (value) sessionStorage.setItem(campaignKey(name), String(value).slice(0, 500));
    });

    if (!sessionStorage.getItem(campaignKey("landing_page"))) {
      sessionStorage.setItem(campaignKey("landing_page"), window.location.href.slice(0, 500));
    }

    if (!sessionStorage.getItem(campaignKey("referrer"))) {
      sessionStorage.setItem(campaignKey("referrer"), (document.referrer || "wejście bezpośrednie").slice(0, 500));
    }
  }

  function campaignPayload() {
    const read = name => sessionStorage.getItem(campaignKey(name)) || "brak";
    const source = read("utm_source");

    return {
      trafficSource: source !== "brak" ? source : read("referrer"),
      utmSource: source,
      utmMedium: read("utm_medium"),
      utmCampaign: read("utm_campaign"),
      utmContent: read("utm_content"),
      utmTerm: read("utm_term"),
      landingPage: read("landing_page"),
      referrer: read("referrer")
    };
  }

  // --- Apps Script ---------------------------------------------------

  async function request(payload) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 60000);

    try {
      const response = await fetch(SCRIPT_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        signal: controller.signal,
        redirect: "follow"
      });

      const responseText = await response.text();

      if (!response.ok) {
        throw new Error("Serwer zwrócił błąd HTTP " + response.status + ".");
      }

      if (!responseText.trim()) {
        throw new Error("Serwer zwrócił pustą odpowiedź.");
      }

      try {
        return JSON.parse(responseText);
      } catch (error) {
        console.error("Nie można odczytać odpowiedzi JSON:", responseText);
        throw new Error("Serwer zwrócił odpowiedź w nieprawidłowym formacie.");
      }
    } catch (error) {
      if (error.name === "AbortError") {
        throw new Error("Wysyłanie trwało zbyt długo. Spróbuj ponownie za chwilę.");
      }

      if (error instanceof TypeError && String(error.message).includes("fetch")) {
        throw new Error("Nie udało się połączyć z usługą wyceny.");
      }

      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  // -------------------------------------------------------------
  // Stan w sessionStorage
  // -------------------------------------------------------------

  function clearSaved() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      // brak dostępu do sessionStorage
    }
  }

  // Nowe wejście (link, przycisk, adres) zaczyna pustą wycenę. Odświeżenie
  // i „Wstecz/Dalej” w przeglądarce zachowują dane, np. przy czekaniu na kod.
  function isNewVisit() {
    const entry = window.performance && performance.getEntriesByType
      ? performance.getEntriesByType("navigation")[0]
      : null;
    return Boolean(entry && entry.type === "navigate");
  }

  function save() {
    if (state.abandoned) return;

    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
        step: state.step,
        view: state.view,
        data: state.data,
        matchOrder: state.matchOrder,
        codeSent: state.codeSent,
        codeEmail: state.codeEmail,
        codePhone: state.codePhone,
        codeSentAt: state.codeSentAt,
        verified: state.verified,
        result: state.result,
        resultKey: state.resultKey,
        consentDate: state.consentDate,
        assignment: state.assignment
      }));
    } catch (error) {
      // Tryb prywatny / pełna pamięć – kreator działa dalej bez zapisu.
    }
  }

  function load() {
    let saved = null;

    try {
      saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null");
    } catch (error) {
      saved = null;
    }

    const restored = K.restoreState(saved);

    state.step = restored.step;
    state.data = restored.data;
    state.matchOrder = restored.matchOrder;

    if (!saved) return;

    const allValid = !K.firstInvalidStep(state.data, 4);

    if (allValid && saved.codeSent === true && typeof saved.codeEmail === "string") {
      state.codeSent = true;
      state.codeEmail = saved.codeEmail;
      state.codePhone = String(saved.codePhone || state.data.phone);
      state.codeSentAt = Number(saved.codeSentAt) || 0;
      state.consentDate = String(saved.consentDate || "");
    }

    if (allValid && saved.verified === true && saved.result && typeof saved.result === "object") {
      state.verified = true;
      state.result = saved.result;
      state.resultKey = String(saved.resultKey || "");
      state.view = ["match", "wyniki"].indexOf(saved.view) >= 0 ? saved.view : "result";

      if (saved.assignment && typeof saved.assignment === "object") {
        state.assignment = saved.assignment;
        state.view = "potwierdzenie";
      }

      if (state.view === "wyniki" && !state.matchOrder.length) state.view = "match";
    }
  }

  // -------------------------------------------------------------
  // Formularz <-> stan
  // -------------------------------------------------------------

  function setRadio(name, value) {
    qsa('input[name="' + name + '"]').forEach(input => {
      input.checked = input.value === value;
    });
  }

  function writeInputs() {
    const data = state.data;

    setRadio("type", data.type);
    setRadio("market", data.market);
    setRadio("rooms", data.rooms);
    setRadio("condition", data.condition);
    setRadio("timeline", data.timeline);

    ["voivodeship", "city", "area", "name", "email", "phone"].forEach(key => {
      const input = qs("#" + key);
      if (input) input.value = data[key] || "";
    });

    qs("#consentEstimate").checked = data.consentEstimate;
    qs("#consentPartners").checked = data.consentPartners;
  }

  function readInput(target) {
    const name = target.name;

    if (!name || !(name in state.data)) return false;

    if (target.type === "checkbox") {
      state.data[name] = target.checked;
    } else if (target.type === "radio") {
      if (!target.checked) return false;
      state.data[name] = target.value;
    } else {
      state.data[name] = target.value;
    }

    return true;
  }

  // -------------------------------------------------------------
  // Render
  // -------------------------------------------------------------

  function renderProgress() {
    const text = qs("#progressStepText");
    const name = qs("#progressStepName");
    const progress = qs("#formProgress");
    let filled = state.step;

    if (state.view === "steps") {
      text.textContent = "Krok " + state.step + " z " + K.STEP_COUNT;
      name.textContent = state.step === 4 && state.codeSent
        ? "Potwierdź numer telefonu"
        : K.STEP_NAMES[state.step];
      progress.setAttribute("aria-valuenow", String(state.step));
    } else if (state.view === "result") {
      filled = 4;
      text.textContent = "Gotowe";
      name.textContent = "Twoja wycena";
      progress.setAttribute("aria-valuenow", "4");
    } else {
      filled = 4;
      text.textContent = "Opcjonalnie";
      name.textContent = "Dopasowanie biura";
      progress.setAttribute("aria-valuenow", "4");
    }

    qsa("[data-progress-segment]").forEach(segment => {
      const index = Number(segment.dataset.progressSegment);
      segment.classList.toggle("wypelniony", index < filled || (index === filled && state.view !== "steps"));
      segment.classList.toggle("biezacy", state.view === "steps" && index === filled);
    });
  }

  function renderSummary() {
    const list = qs("#summaryPills");
    const empty = qs("#summaryEmpty");
    const pills = K.summaryPills(state.data);

    list.replaceChildren();

    pills.forEach(pill => {
      const item = document.createElement("li");
      const label = document.createElement("span");
      const value = document.createElement("strong");

      label.textContent = pill.label;
      value.textContent = pill.value;
      item.className = "pigulka pigulka-" + pill.key;
      item.append(label, value);
      list.appendChild(item);
    });

    if (state.result && state.verified && !state.result.individual) {
      const item = document.createElement("li");
      const label = document.createElement("span");
      const value = document.createElement("strong");

      label.textContent = "Wycena";
      value.textContent = formatPln(state.result.min) + " – " + formatPln(state.result.max);
      item.className = "pigulka pigulka-wynik";
      item.append(label, value);
      list.appendChild(item);
    }

    empty.hidden = pills.length > 0;
  }

  function renderTypeDependent() {
    const config = K.TYPES[state.data.type] || null;
    const isPlot = state.data.type === "dzialka";

    qs("#marketField").hidden = !(config && config.market);
    qs("#roomsField").hidden = !(config && config.rooms);
    qs("#conditionField").hidden = Boolean(config && !config.condition);
    qs("#plotConditionNote").hidden = !isPlot;
    qs("#krok3Tytul").textContent = isPlot
      ? "Kiedy planujesz sprzedaż?"
      : "W jakim stanie jest nieruchomość?";
    qs("#areaLabel").textContent = isPlot ? "Powierzchnia działki (m²)" : "Powierzchnia (m²)";
    qs("#area").placeholder = isPlot ? "Np. 1000" : "Np. 54";

    // Dzielnice nie dotyczą działek.
    if (isPlot) {
      qs("#districtField").hidden = true;
    } else if (qs("#district").length > 1) {
      qs("#districtField").hidden = false;
    }
  }

  function renderStepHeadings() {
    const subject = K.headlineSubject(state.data);

    qs("#krok4Tytul").textContent = subject
      ? "Twoja orientacyjna wycena jest gotowa: " + subject
      : "Twoja orientacyjna wycena jest gotowa";

    qs("#codePhone").textContent = state.codePhone || state.data.phone;
    qs("#contactView").hidden = state.codeSent;
    qs("#codeBox").hidden = !state.codeSent;
    renderResend();
  }

  // Kolejny SMS dopiero po minucie (ten sam limit pilnuje Apps Script).
  function renderResend() {
    const button = qs("#resendCodeBtn");
    const left = Math.ceil((state.codeSentAt + RESEND_WAIT_MS - Date.now()) / 1000);

    window.clearTimeout(resendTimer);

    if (state.codeSent && left > 0) {
      button.disabled = true;
      button.textContent = "Wyślij ponownie za " + Math.min(left, RESEND_WAIT_MS / 1000) + " s";
      resendTimer = window.setTimeout(renderResend, 1000);
    } else {
      button.disabled = false;
      button.textContent = "Wyślij kod ponownie";
    }
  }

  function renderNav() {
    const back = qs("#backBtn");
    const next = qs("#nextBtn");

    qs("#wizardNav").hidden = state.view !== "steps";
    qs("#matchNav").hidden = state.view !== "match";

    back.hidden = state.step === 1 && !state.codeSent;

    if (state.busy) return;

    if (state.step === 4 && state.codeSent) {
      next.textContent = "Pokaż wycenę";
    } else if (state.step === 4) {
      next.textContent = "Odbierz wycenę";
    } else {
      next.textContent = "Dalej";
    }
  }

  function showError(message, field) {
    const box = qs("#stepError");

    qsa(".pole-blad").forEach(element => element.classList.remove("pole-blad"));

    if (!message) {
      box.hidden = true;
      box.textContent = "";
      return;
    }

    box.textContent = message;
    box.hidden = false;

    const target = field ? qs('[name="' + field + '"]', qs("#wizardForm")) : null;

    if (target) {
      const holder = target.closest(".pole, .kafelki-typ, .kafelki-stan, .przelacznik-rynek, .zgoda") || target;
      holder.classList.add("pole-blad");

      if (target.type !== "radio") {
        target.focus({ preventScroll: true });
      }
    }
  }

  function animate(element, direction) {
    if (!element) return;

    element.classList.remove("wchodzi-dalej", "wchodzi-wstecz");
    void element.offsetWidth;
    element.classList.add(direction < 0 ? "wchodzi-wstecz" : "wchodzi-dalej");
  }

  function render(direction) {
    const form = qs("#wizardForm");
    const result = qs("#result");
    const match = qs("#matchSection");
    const wyniki = qs("#wynikiSection");
    const potwierdzenie = qs("#potwierdzenieSection");

    form.hidden = state.view !== "steps";
    result.hidden = state.view !== "result";
    match.hidden = state.view !== "match";
    wyniki.hidden = state.view !== "wyniki";
    potwierdzenie.hidden = state.view !== "potwierdzenie";

    qsa(".kreator-krok").forEach(step => {
      step.hidden = Number(step.dataset.step) !== state.step;
    });

    renderTypeDependent();
    renderStepHeadings();
    renderProgress();
    renderSummary();
    renderNav();

    if (state.view === "result") renderResult();
    if (state.view === "match") renderMatch();
    if (state.view === "wyniki") renderWyniki();
    if (state.view === "potwierdzenie") renderPotwierdzenie();

    if (direction) {
      const active = {
        steps: qs('.kreator-krok[data-step="' + state.step + '"]'),
        result: result,
        match: match,
        wyniki: wyniki,
        potwierdzenie: potwierdzenie
      }[state.view];

      animate(active, direction);

      const body = active && active.closest(".kreator-tresc");
      if (body) body.scrollTop = 0;
    }

    save();
  }

  function focusFirstField() {
    const step = qs('.kreator-krok[data-step="' + state.step + '"]');

    if (!step || window.matchMedia("(pointer: coarse)").matches) return;

    const target = state.step === 4 && state.codeSent
      ? qs("#verifyCode")
      : qs("input:not([type=radio]):not([type=checkbox]), select", step);

    if (state.step === 2 && target) {
      const city = qs("#city");
      (city.value ? qs("#area") : city).focus({ preventScroll: true });
      return;
    }

    if (target && state.step !== 1 && state.step !== 3) {
      target.focus({ preventScroll: true });
    }
  }

  // -------------------------------------------------------------
  // Nawigacja kroków
  // -------------------------------------------------------------

  function goTo(step, direction) {
    state.step = Math.min(K.STEP_COUNT, Math.max(1, step));
    showError("");
    render(direction);
    focusFirstField();
  }

  function setBusy(active, label) {
    const next = qs("#nextBtn");

    state.busy = active;
    next.disabled = active;
    qs("#backBtn").disabled = active;

    if (active) {
      next.textContent = label;
      next.setAttribute("aria-busy", "true");
    } else {
      next.removeAttribute("aria-busy");
      renderNav();
    }
  }

  async function next() {
    if (state.busy) return;

    if (state.step === 4 && state.codeSent) {
      await verifyCode();
      return;
    }

    const check = K.validateStep(state.step, state.data);

    if (!check.ok) {
      showError(check.message, check.field);
      return;
    }

    if (state.step < K.STEP_COUNT) {
      goTo(state.step + 1, 1);
      return;
    }

    await sendCode();
  }

  function back() {
    if (state.busy) return;

    if (state.step === 4 && state.codeSent) {
      state.codeSent = false;
      showError("");
      render(-1);
      qs("#phone").focus({ preventScroll: true });
      return;
    }

    if (state.step > 1) {
      goTo(state.step - 1, -1);
    }
  }

  // -------------------------------------------------------------
  // Miasto, województwo, dzielnice
  // -------------------------------------------------------------

  function fillVoivodeships() {
    const select = qs("#voivodeship");

    K.VOIVODESHIPS.forEach(name => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      select.appendChild(option);
    });
  }

  async function loadCityDatabase() {
    const response = await fetch(CITY_DATA_URL, { cache: "force-cache" });

    if (!response.ok) {
      throw new Error("Nie udało się pobrać bazy miejscowości.");
    }

    const data = await response.json();

    return (Array.isArray(data) ? data : [])
      .map(item => ({
        name: String(item && item.nazwa || "").trim(),
        voivodeship: String(item && item.wojewodztwo || "").trim(),
        county: String(item && item.powiat || "").trim(),
        normalizedName: normalizeSearchText(item && item.nazwa)
      }))
      .filter(item => item.name && item.normalizedName);
  }

  function findMatchingCities(value) {
    const query = normalizeSearchText(value);
    const voivodeship = state.data.voivodeship;

    if (query.length < 2) return [];

    return state.cityList
      .filter(city => !voivodeship || city.voivodeship === voivodeship)
      .map(city => {
        let score = 99;
        if (city.normalizedName === query) score = 0;
        else if (city.normalizedName.startsWith(query)) score = 1;
        else if (city.normalizedName.split(" ").some(word => word.startsWith(query))) score = 2;
        else if (city.normalizedName.includes(query)) score = 3;
        return { city: city, score: score };
      })
      .filter(item => item.score < 99)
      .sort((a, b) => a.score - b.score || a.city.name.length - b.city.name.length || a.city.name.localeCompare(b.city.name, "pl"))
      .slice(0, CITY_RESULTS_LIMIT)
      .map(item => item.city);
  }

  async function refreshDistricts(city) {
    const field = qs("#districtField");
    const select = qs("#district");
    const client = supabaseClient();
    const key = normalizeSearchText(city);

    if (key === state.districtCity) return;

    state.districtCity = key;
    select.length = 1;
    field.hidden = true;

    if (!client || key.length < 2) {
      state.data.district = "";
      return;
    }

    try {
      const { data, error } = await client.rpc("pobierz_dzielnice_wyceny", { p_miasto: city });

      if (error) throw error;
      if (state.districtCity !== key) return;

      (Array.isArray(data) ? data : []).forEach(row => {
        const name = row && row.district ? String(row.district) : "";
        if (!name) return;
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        select.appendChild(option);
      });

      const known = qsa("option", select).some(option => option.value === state.data.district);
      if (!known) state.data.district = "";
      select.value = state.data.district;

      field.hidden = select.length <= 1 || state.data.type === "dzialka";
      renderSummary();
      save();
    } catch (error) {
      console.error("Nie udało się pobrać dzielnic:", error);
    }
  }

  function exactCity(value) {
    const query = normalizeSearchText(value);
    const voivodeship = state.data.voivodeship;
    const matches = state.cityList.filter(city => {
      return city.normalizedName === query && (!voivodeship || city.voivodeship === voivodeship);
    });

    return matches.length === 1 ? matches[0] : null;
  }

  function initCityAutocomplete() {
    const input = qs("#city");
    const list = qs("#citySuggestions");
    let results = [];
    let activeIndex = -1;

    function close() {
      activeIndex = -1;
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.setAttribute("aria-activedescendant", "");
    }

    function select(city) {
      input.value = city.name;
      state.data.city = city.name;
      state.data.voivodeship = city.voivodeship;
      qs("#voivodeship").value = city.voivodeship;
      close();
      showError("");
      refreshDistricts(city.name);

      if (!window.matchMedia("(pointer: coarse)").matches) {
        qs("#area").focus({ preventScroll: true });
      }
      renderSummary();
      save();
    }

    function setActive(index) {
      const options = qsa(".miejscowosc-opcja", list);
      if (!options.length) return;
      activeIndex = (index + options.length) % options.length;
      options.forEach((option, i) => {
        option.classList.toggle("aktywna", i === activeIndex);
        option.setAttribute("aria-selected", String(i === activeIndex));
      });
      input.setAttribute("aria-activedescendant", options[activeIndex].id);
    }

    function show(found) {
      results = found;
      activeIndex = -1;
      list.replaceChildren();

      if (!results.length) {
        close();
        return;
      }

      results.forEach((city, index) => {
        const option = document.createElement("button");
        const name = document.createElement("span");
        const context = document.createElement("span");

        option.type = "button";
        option.tabIndex = -1;
        option.id = "citySuggestion" + index;
        option.className = "miejscowosc-opcja";
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        name.className = "miejscowosc-opcja-nazwa";
        name.textContent = city.name;
        context.className = "miejscowosc-opcja-kontekst";
        context.textContent = (city.county && city.county !== city.name ? "pow. " + city.county + ", " : "") + "woj. " + city.voivodeship;
        option.append(name, context);
        option.addEventListener("pointerdown", event => {
          event.preventDefault();
          select(city);
        });
        list.appendChild(option);
      });

      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }

    input.addEventListener("input", () => show(findMatchingCities(input.value)));

    input.addEventListener("keydown", event => {
      if (list.hidden || !results.length) return;

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setActive(activeIndex + (event.key === "ArrowDown" ? 1 : -1));
      } else if (event.key === "Enter") {
        event.preventDefault();
        select(results[activeIndex >= 0 ? activeIndex : 0]);
      } else if (event.key === "Escape") {
        close();
      }
    });

    input.addEventListener("blur", () => {
      window.setTimeout(close, 120);

      const city = exactCity(input.value);

      if (city) {
        select(city);
      } else {
        refreshDistricts(input.value.trim());
      }
    });

    qs("#voivodeship").addEventListener("change", () => {
      const city = exactCity(input.value);
      if (input.value && !city && state.cityList.some(c => normalizeSearchText(c.name) === normalizeSearchText(input.value))) {
        // Miasto z innego województwa – wyczyść, żeby nie wysłać sprzecznych danych.
        input.value = "";
        state.data.city = "";
        refreshDistricts("");
      }
    });
  }

  async function prefillFromHomepage() {
    let address = null;

    try {
      address = JSON.parse(sessionStorage.getItem("leadcheckerAdresGoogle") || "null");
    } catch (error) {
      address = null;
    }

    const legacy = sessionStorage.getItem("leadcheckerAdresNieruchomosci") || "";
    const city = address && address.city
      ? String(address.city)
      : legacy.split(",")[0].trim();

    sessionStorage.removeItem("leadcheckerAdresGoogle");
    sessionStorage.removeItem("leadcheckerAdresNieruchomosci");

    if (!city || state.data.city) return;

    state.data.city = city.slice(0, 80);
    const known = exactCity(state.data.city);
    if (known) state.data.voivodeship = known.voivodeship;
    writeInputs();
    renderSummary();
    refreshDistricts(state.data.city);
    save();
  }

  // -------------------------------------------------------------
  // Wycena (LC-16 + zapasowy cennik)
  // -------------------------------------------------------------

  async function fetchValuation(input) {
    const client = supabaseClient();
    if (!client) return null;

    try {
      const { data, error } = await client.rpc("oblicz_wycene", { p_dane: input });
      if (error) throw error;
      return data && data.found ? data : null;
    } catch (error) {
      console.error("Silnik wyceny niedostępny, używam cennika zapasowego:", error);
      return null;
    }
  }

  async function loadFallbackRates() {
    if (state.rates) return state.rates;

    const response = await request({ action: "getRates" });

    if (!response || response.status !== "rates_loaded" || !Array.isArray(response.rates)) {
      throw new Error("Nie udało się pobrać cennika.");
    }

    const rates = { mieszkanie: {}, dom: {}, dzialka: {} };

    response.rates.forEach(item => {
      const key = normalizeSearchText(item && item.city);
      if (!key) return;
      if (Number(item.apartment) > 0) rates.mieszkanie[key] = Number(item.apartment);
      if (Number(item.house) > 0) rates.dom[key] = Number(item.house);
      if (Number(item.plot) > 0) rates.dzialka[key] = Number(item.plot);
    });

    state.rates = rates;
    return rates;
  }

  async function fallbackValuation(input) {
    const individual = { individual: true, value: 0, min: 0, max: 0, rate: 0, source: "Brak stawki – wycena indywidualna", valuation: null };

    try {
      const rates = await loadFallbackRates();
      const rate = Number((rates[input.propertyType] || {})[normalizeSearchText(input.city)]);

      if (!(rate > 0)) return individual;

      const condition = input.propertyType === "dzialka" ? 1 : (FALLBACK_CONDITION[input.condition] || 1);
      const value = Math.round(input.areaM2 * rate * condition);

      return {
        individual: false,
        value: value,
        min: Math.round(value * 0.9),
        max: Math.round(value * 1.1),
        rate: rate,
        perM2: Math.round(value / input.areaM2),
        source: "Cennik Google Sheets, " + input.propertyType,
        valuation: null
      };
    } catch (error) {
      console.error("Nie udało się pobrać cennika zapasowego:", error);
      return individual;
    }
  }

  async function computeValuation() {
    const input = K.estimatorInput(state.data);
    const key = JSON.stringify(input);

    // Ten sam zestaw danych = ta sama wycena (bez zbędnych wierszy w lead_valuations).
    if (state.result && state.resultKey === key) return state.result;

    const rpc = await fetchValuation(input);

    state.result = rpc
      ? {
          individual: false,
          value: rpc.priceMid,
          min: rpc.priceMin,
          max: rpc.priceMax,
          rate: rpc.basePricePerM2,
          perM2: rpc.pricePerM2,
          source: "Silnik LC-16: " +
            (rpc.benchmark && rpc.benchmark.sourceName ? rpc.benchmark.sourceName : "baza stawek") +
            ", poziom: " + rpc.matchLevel,
          valuation: {
            valuationId: rpc.valuationId || "",
            matchLevel: rpc.matchLevel,
            confidence: rpc.confidence
          }
        }
      : await fallbackValuation(input);

    state.resultKey = key;
    return state.result;
  }

  async function linkValuationToLead(email) {
    const client = supabaseClient();
    const valuation = state.result && state.result.valuation;

    if (!client || !valuation || !valuation.valuationId) return;

    try {
      const { error } = await client.rpc("powiaz_wycene_z_leadem", {
        p_id_wyceny: valuation.valuationId,
        p_email: email
      });
      if (error) throw error;
    } catch (error) {
      console.error("Nie udało się powiązać wyceny z leadem:", error);
    }
  }

  // -------------------------------------------------------------
  // Kod SMS (Apps Script)
  // -------------------------------------------------------------

  async function sendCode() {
    setBusy(true, "Przygotowuję wycenę…");

    try {
      const result = await computeValuation();

      setBusy(true, "Wysyłam kod…");

      state.consentDate = new Date().toISOString();

      const payload = Object.assign(
        K.leadPayload(state.data, result, {
          agencySlug: getSourceAgencySlug(),
          consentDate: state.consentDate,
          matchOrder: []
        }),
        campaignPayload()
      );

      const response = await request(payload);

      if (!response || response.status !== "code_sent") {
        throw new Error(response && response.message ? response.message : "Nie udało się wysłać kodu weryfikacyjnego.");
      }

      state.codeSent = true;
      state.codeEmail = payload.email;
      state.codePhone = payload.phone;
      state.codeSentAt = Date.now();
      qs("#verifyCode").value = "";
      setBusy(false);
      showError("");
      render(1);
      focusFirstField();
    } catch (error) {
      console.error(error);
      setBusy(false);
      render(0);
      showError(error.message || "Nie udało się wysłać kodu weryfikacyjnego.");
    }
  }

  async function verifyCode() {
    const input = qs("#verifyCode");
    const code = String(input.value || "").replace(/\D/g, "");

    if (!/^\d{6}$/.test(code)) {
      showError("Kod powinien składać się z 6 cyfr.", "verifyCode");
      input.focus();
      return;
    }

    setBusy(true, "Sprawdzam kod…");

    try {
      const response = await request({
        action: "verifyCode",
        email: state.codeEmail,
        code: code
      });

      if (response && response.status === "verified") {
        if (response.profileAccess && response.profileAccess.token) {
          publishProfileAccess(response.profileAccess);
        }

        trackMetaLead();
        await linkValuationToLead(state.codeEmail);

        state.verified = true;
        state.view = "result";
        setBusy(false);
        showError("");
        render(1);
        return;
      }

      if (response && response.status === "expired") {
        throw new Error("Kod wygasł. Kliknij „Wyślij kod ponownie”.");
      }

      if (response && response.status === "blocked") {
        throw new Error("Zbyt wiele błędnych prób. Kliknij „Wyślij kod ponownie”, a wyślemy nowy kod.");
      }

      if (response && response.status === "wrong_code") {
        throw new Error("Podany kod jest nieprawidłowy.");
      }

      throw new Error(response && response.message ? response.message : "Nie udało się sprawdzić kodu.");
    } catch (error) {
      console.error(error);
      setBusy(false);
      showError(error.message || "Nie udało się sprawdzić kodu.", "verifyCode");
      input.select();
    }
  }

  // -------------------------------------------------------------
  // Wynik
  // -------------------------------------------------------------

  function agenciesUrl(matchIds) {
    const params = new URLSearchParams();
    params.set("miejscowosc", state.data.city);
    if (matchIds && matchIds.length) params.set("match", matchIds.join(","));
    return (isLocalHost() ? "agencje.html?" : "/agencje?") + params.toString();
  }

  function renderResult() {
    const holder = qs("#price");
    const result = state.result || { individual: true };
    const card = document.createElement("div");

    card.className = "wynik-karta";

    const label = document.createElement("p");
    label.className = "wynik-etykieta";
    label.textContent = "Orientacyjna wartość: " + K.headlineSubject(state.data);
    card.appendChild(label);

    if (result.individual) {
      const title = document.createElement("p");
      title.className = "wynik-przedzial wynik-przedzial-indywidualny";
      title.textContent = "Wycena indywidualna";

      const info = document.createElement("p");
      info.className = "wynik-opis";
      info.textContent = "Dla tej lokalizacji i rodzaju nieruchomości nie mamy jeszcze wystarczających danych. Twoje zgłoszenie jest zapisane – lokalny ekspert przygotuje wycenę indywidualnie.";

      card.append(title, info);
    } else {
      const range = document.createElement("p");
      range.className = "wynik-przedzial";
      [formatPln(result.min), " – ", formatPln(result.max)].forEach((part, index) => {
        const span = document.createElement("span");
        span.textContent = part;
        if (index !== 1) span.className = "bez-lamania";
        range.appendChild(span);
      });

      const stats = document.createElement("dl");
      stats.className = "wynik-statystyki";

      const addStat = (name, value) => {
        const box = document.createElement("div");
        const dt = document.createElement("dt");
        const dd = document.createElement("dd");
        dt.textContent = name;
        dd.textContent = value;
        box.append(dt, dd);
        stats.appendChild(box);
      };

      const perM2 = result.perM2 || (K.parseArea(state.data.area) ? Math.round(result.value / K.parseArea(state.data.area)) : 0);

      addStat("Cena za m²", "ok. " + formatPln(perM2));

      const valuation = result.valuation;
      addStat(
        "Dokładność",
        valuation
          ? (CONFIDENCE_LABELS[valuation.confidence] || valuation.confidence) +
            " · " + (MATCH_LEVEL_LABELS[valuation.matchLevel] || valuation.matchLevel)
          : "Orientacyjna · cennik ogólny"
      );

      const hook = document.createElement("p");
      hook.className = "wynik-opis";
      hook.textContent = "Chcesz sprzedać bliżej górnej granicy (" + formatPln(result.max) + ")? Dobre biuro w Twojej okolicy pomoże to osiągnąć.";

      card.append(range, stats, hook);
    }

    const legal = document.createElement("p");
    legal.className = "wynik-nota";
    legal.textContent = "Wycena orientacyjna, wyliczona automatycznie na podstawie średnich cen ofertowych w okolicy. Nie jest operatem szacunkowym.";
    card.appendChild(legal);

    if (state.profileAccess) {
      const access = document.createElement("p");
      access.className = "wynik-opis";
      access.textContent = "Profil wybranej agencji został odblokowany w poprzedniej karcie. Możesz do niej wrócić.";
      card.appendChild(access);
    }

    holder.replaceChildren(card);
    qs("#skipToAgenciesLink").href = agenciesUrl([]);
  }

  // -------------------------------------------------------------
  // Perfect Match
  // -------------------------------------------------------------

  async function loadCategories() {
    const client = supabaseClient();
    if (!client) return;

    try {
      const { data, error } = await client
        .from("match_kategorie")
        .select("id, nazwa, opis_klienta, kolejnosc")
        .eq("aktywna", true)
        .order("kolejnosc");

      if (error) throw error;

      if (Array.isArray(data) && data.length) {
        state.categories = data.map(row => ({
          id: String(row.id),
          nazwa: String(row.nazwa || ""),
          opis: String(row.opis_klienta || "")
        }));
        state.matchOrder = state.matchOrder.filter(id => state.categories.some(c => c.id === id));
        if (state.view === "match") renderMatch();
      }
    } catch (error) {
      console.warn("Nie udało się pobrać kategorii Perfect Match, używam kopii lokalnej:", error);
    }
  }

  function matchTile(category) {
    const position = state.matchOrder.indexOf(category.id);
    const selected = position >= 0;
    const button = document.createElement("button");

    button.type = "button";
    button.className = "match-kafelek" + (selected ? " wybrany" : "");
    button.dataset.criteriaCode = category.id;
    button.setAttribute("aria-pressed", String(selected));
    button.title = category.opis;
    button.setAttribute(
      "aria-label",
      category.nazwa + (selected ? ", priorytet " + (position + 1) : "") + ". " + category.opis
    );

    button.innerHTML =
      '<span class="match-ikona" aria-hidden="true"><svg viewBox="0 0 24 24">' + (MATCH_ICONS[category.id] || MATCH_ICONS.K06) + "</svg></span>" +
      '<span class="match-nazwa"></span>' +
      (selected ? '<span class="match-numer" aria-hidden="true">' + (position + 1) + "</span>" : "");

    qs(".match-nazwa", button).textContent = category.nazwa;

    button.addEventListener("click", () => {
      const change = K.toggleMatch(state.matchOrder, category.id);

      if (change.limited) {
        const counter = qs("#preferenceCounter");
        counter.textContent = "Możesz wybrać maksymalnie 3 – odznacz jedną, aby zmienić.";
        counter.classList.add("ostrzezenie");
        return;
      }

      state.matchOrder = change.order;
      renderMatch();
      save();

      const again = qs('[data-criteria-code="' + category.id + '"]');
      if (again) again.focus({ preventScroll: true });
    });

    return button;
  }

  function renderMatch() {
    const featured = state.categories.filter(c => K.MATCH_FEATURED.indexOf(c.id) >= 0);
    const others = state.categories.filter(c => K.MATCH_FEATURED.indexOf(c.id) < 0);
    const grid = qs("#matchGrid");
    const more = qs("#matchMoreGrid");
    const moreBtn = qs("#matchMoreBtn");
    const counter = qs("#preferenceCounter");

    // Wybrana kategoria z ukrytej puli zawsze zostaje widoczna.
    if (state.matchOrder.some(id => others.some(c => c.id === id))) {
      state.showMoreMatch = true;
    }

    grid.replaceChildren.apply(grid, featured.map(matchTile));
    more.replaceChildren.apply(more, others.map(matchTile));
    more.hidden = !state.showMoreMatch;
    moreBtn.hidden = !others.length;
    moreBtn.setAttribute("aria-expanded", String(state.showMoreMatch));
    moreBtn.textContent = state.showMoreMatch
      ? "− Pokaż mniej"
      : "+ Pokaż więcej wymagań (" + others.length + ")";

    counter.classList.remove("ostrzezenie");
    counter.textContent = "Wybrano: " + state.matchOrder.length + " / " + K.MATCH_LIMIT +
      (state.matchOrder.length ? " – numer to priorytet" : "");

    const showBtn = qs("#showAgenciesBtn");
    showBtn.disabled = state.matchOrder.length < 1;
    showBtn.textContent = "Pokaż najlepiej dopasowane biura";
  }

  // Bez ID wyceny (zapasowy cennik) nie da się bezpiecznie przypisać leada:
  // wtedy zostaje dotychczasowa lista agencji z parametrem „match”.
  function canAssign() {
    const valuation = state.result && state.result.valuation;
    return Boolean(supabaseClient() && valuation && valuation.valuationId);
  }

  function showAgencies() {
    const ids = state.matchOrder.slice(0, K.MATCH_LIMIT);
    if (!ids.length) return;

    if (!canAssign()) {
      window.location.href = agenciesUrl(ids);
      return;
    }

    state.view = "wyniki";
    render(1);
  }

  // -------------------------------------------------------------
  // Wyniki dopasowania (get_matched_agencies + wybierz_biuro_po_wycenie)
  // -------------------------------------------------------------

  function matchesKey() {
    return [state.data.city, state.data.voivodeship].concat(state.matchOrder).join("|");
  }

  async function loadMatches() {
    const key = matchesKey();
    if (state.matches && state.matchesKey === key) return;

    state.matches = null;
    state.matchesKey = key;
    state.matchesError = false;
    state.sourceAgency = null;
    renderWyniki();

    const source = await loadSourceAgency();

    try {
      const { data, error } = await supabaseClient().rpc("get_matched_agencies", {
        p_city: state.data.city,
        p_criteria: state.matchOrder.slice(0, K.MATCH_LIMIT),
        p_wojewodztwo: state.data.voivodeship || null
      });
      if (error) throw error;
      if (state.matchesKey !== key) return;
      state.matches = Array.isArray(data) ? data : [];
    } catch (error) {
      console.error("Nie udało się pobrać dopasowanych biur:", error);
      if (state.matchesKey !== key) return;
      state.matches = [];
      state.matchesError = true;
    }

    state.sourceAgency = source;
    renderWyniki();
  }

  function wynikiBlad(message) {
    const box = qs("#wynikiBlad");
    box.textContent = message || "";
    box.hidden = !message;
    if (message) box.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function profileUrl(slug) {
    return "agencja/profil.html?slug=" + encodeURIComponent(slug);
  }

  function initials(name) {
    return String(name || "?")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(part => part.charAt(0).toUpperCase())
      .join("") || "?";
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // Zielone tagi: tylko priorytety klienta, w których biuro ma mocną ocenę (>= 3).
  function strongCriteria(agency) {
    const list = Array.isArray(agency.matched_criteria) ? agency.matched_criteria : [];
    return list
      .filter(item => Number(item && item.poziom) >= 3)
      .map(item => {
        const category = state.categories.find(c => c.id === item.id);
        return category ? category.nazwa : String(item.nazwa || "");
      })
      .filter(Boolean);
  }

  function agencyCard(agency, category) {
    const card = el("article", "dop-karta" + (category === "PREFERRED" || category === "DIRECT" ? " dop-karta-wyrozniona" : ""));
    // Biuro z katalogu (bez konta) nie ma ocen: neutralna pigułka i opis zamiast %.
    const fromCatalog = agency.is_claimed === false;

    if (category === "DIRECT") {
      card.appendChild(el("p", "dop-wyroznienie", "Biuro z wizytówki, z której przychodzisz"));
    } else if (category === "PREFERRED") {
      // Biuro bez konta nie jest jeszcze partnerem, więc nie nazywamy go tak.
      const label = fromCatalog ? "Wyróżnione biuro" : "Wyróżniony Partner";
      card.appendChild(el("p", "dop-wyroznienie", label + " · " + state.data.city));
    }

    const logo = el("div", "dop-logo");
    const url = String(agency.url_logo || "");

    if (/^https:\/\//i.test(url)) {
      const img = document.createElement("img");
      img.src = url;
      img.alt = "";
      img.loading = "lazy";
      logo.appendChild(img);
    } else {
      logo.textContent = initials(agency.nazwa);
    }

    const info = el("div", "dop-info");
    info.appendChild(el("h3", "dop-nazwa", String(agency.nazwa || "Biuro nieruchomości")));

    const meta = el("div", "dop-meta");
    if (fromCatalog) meta.appendChild(el("span", "ds-pigulka dop-region", "Biuro z regionu"));
    if (agency.slug) {
      const link = el("a", "dop-wizytowka", "Zobacz wizytówkę ↗");
      link.href = profileUrl(agency.slug);
      link.target = "_blank";
      link.rel = "noopener";
      meta.appendChild(link);
    }
    if (meta.childElementCount) info.appendChild(meta);

    if (fromCatalog && agency.opis) {
      const opis = el("p", "dop-opis", String(agency.opis));
      opis.title = String(agency.opis);
      info.appendChild(opis);
    }

    const tags = fromCatalog ? [] : strongCriteria(agency);
    if (tags.length) {
      const list = el("ul", "dop-tagi");
      list.setAttribute("aria-label", "Mocne strony biura w Twoich priorytetach");
      tags.forEach(name => list.appendChild(el("li", "", name)));
      info.appendChild(list);
    }

    card.append(logo, info);

    const action = el("div", "dop-akcja");
    if (!fromCatalog && agency.match_score != null) {
      const score = el("div", "dop-wynik");
      score.appendChild(el("strong", "", Math.max(0, Math.min(100, Number(agency.match_score) || 0)) + "%"));
      score.appendChild(el("span", "", "dopasowania"));
      action.appendChild(score);
    }

    const button = el("button", "ds-btn ds-btn-primary dop-wybierz", "Wybierz");
    button.type = "button";
    button.setAttribute("aria-label", "Wybierz biuro " + String(agency.nazwa || "nieruchomości"));
    button.addEventListener("click", () => choose(category, agency.agency_id, button));
    action.appendChild(button);
    card.appendChild(action);

    return card;
  }

  function renderWyniki() {
    const loading = qs("#wynikiLadowanie");
    const preferred = qs("#wynikiPreferowany");
    const list = qs("#wynikiLista");
    const auto = qs("#wynikiAuto");
    const empty = qs("#wynikiPusty");

    if (state.matchesKey !== matchesKey()) {
      loadMatches();
      return;
    }

    const ready = Array.isArray(state.matches);
    const source = ready ? state.sourceAgency : null;
    const others = ready ? state.matches.filter(a => !source || a.agency_id !== source.agency_id) : [];
    const organic = others.filter(a => !a.is_preferred);
    const promo = others.find(a => a.is_preferred);

    loading.hidden = ready;
    preferred.hidden = !promo && !source;
    preferred.replaceChildren();
    if (source) {
      const matched = state.matches.find(a => a.agency_id === source.agency_id);
      preferred.appendChild(agencyCard(Object.assign({}, source, matched), "DIRECT"));
    }
    if (promo) preferred.appendChild(agencyCard(promo, "PREFERRED"));

    list.replaceChildren.apply(list, organic.map(a => agencyCard(a, "PERFECT_MATCH")));

    const onlyCatalog = ready && state.matches.length > 0 && state.matches.every(a => a.is_claimed === false);
    qs("#wynikiTytul").textContent = onlyCatalog
      ? "Biura z Twojego regionu"
      : "Biura najlepiej dopasowane do Twoich potrzeb";
    qs("#wynikiAuto p").textContent = onlyCatalog
      ? "Nie chcesz wybierać? Dobierzemy dla Ciebie jedno biuro z regionu."
      : "Nie chcesz wybierać? Przekażemy zgłoszenie biuru z najwyższym dopasowaniem.";

    auto.hidden = !ready || !organic.length;
    // Brak biur albo błąd pobierania listy: zawsze zostaje przycisk zgłoszenia
    // (przydział automatyczny), żeby klient nie utknął na pustym ekranie.
    empty.hidden = !ready || organic.length > 0 || Boolean(promo) || Boolean(source);

    const emptyTitle = qs("#wynikiPusty .dop-pusty-tytul");
    if (state.matchesError) {
      emptyTitle.textContent = "Nie udało się wczytać listy biur";
    } else {
      emptyTitle.textContent = "Nie mamy jeszcze biura partnerskiego w ";
      const city = el("span", "", state.data.city);
      city.id = "wynikiPustyMiasto";
      emptyTitle.appendChild(city);
    }

    qs("#wynikiPodtytul").textContent = ready && !organic.length && !promo && !source
      ? "Twoje priorytety zapisaliśmy. Zero spamu – dane trafią tylko do jednego biura."
      : "Wybierz jedno biuro – tylko ono dostanie Twoje dane. Zero spamu.";
  }

  async function choose(category, agencyId, button) {
    if (state.choosing) return;

    if (!qs("#zgodaPrzekazanie").checked) {
      qs("#zgodaPrzekazanie").closest(".zgoda").classList.add("pole-blad");
      wynikiBlad("Zaznacz zgodę na przekazanie danych wybranemu biuru.");
      qs("#zgodaPrzekazanie").focus({ preventScroll: true });
      return;
    }

    wynikiBlad("");
    state.choosing = true;

    const buttons = qsa("#wynikiSection .ds-btn");
    const label = button ? button.textContent : "";
    buttons.forEach(b => { b.disabled = true; });
    if (button) button.textContent = "Zapisuję…";

    try {
      const valuation = state.result && state.result.valuation;
      const { data, error } = await supabaseClient().rpc("wybierz_biuro_po_wycenie", {
        p_id_wyceny: valuation.valuationId,
        p_kategorie: state.matchOrder.slice(0, K.MATCH_LIMIT),
        p_kategoria_leada: category,
        p_id_agencji: agencyId || null,
        p_zgoda_przekazanie: true,
        p_zgoda_auto: qs("#zgodaAuto").checked
      });
      if (error) throw error;

      state.assignment = data && typeof data === "object" ? data : { agency_id: null };
      state.view = "potwierdzenie";
      render(1);
    } catch (error) {
      console.error("Nie udało się zapisać wyboru biura:", error);
      const message = String(error && error.message || "");
      wynikiBlad(
        /dostępne|zgłoszenia/i.test(message)
          ? message
          : "Nie udało się zapisać wyboru. Spróbuj ponownie za chwilę."
      );
      buttons.forEach(b => { b.disabled = false; });
      if (button) button.textContent = label;
    } finally {
      state.choosing = false;
    }
  }

  function renderPotwierdzenie() {
    const assignment = state.assignment || {};
    const text = qs("#potwierdzenieTekst");
    const spam = qs("#potwierdzenieSpam");
    const linkBox = qs("#potwierdzenieLink");
    const name = String(assignment.nazwa || "");

    linkBox.replaceChildren();
    linkBox.hidden = true;

    if (assignment.agency_id && name) {
      // Biuro z katalogu nie ma jeszcze konta: zgłoszenie przekazuje mu LeadChecker.
      if (assignment.is_claimed === false) {
        text.textContent = "Przyjęliśmy zgłoszenie. Przekażemy je wybranemu biuru: " + name + ".";
        spam.textContent = "Zero spamu — Twoje dane trafią wyłącznie do tego jednego biura.";
      } else {
        text.textContent = "Twoje zgłoszenie trafiło do biura " + name + ". Biuro skontaktuje się z Tobą wkrótce.";
        spam.textContent = "Zero spamu — Twoje dane trafiły wyłącznie do tego jednego biura.";
      }

      if (assignment.slug) {
        const link = el("a", "", "Zobacz wizytówkę biura ↗");
        link.href = profileUrl(assignment.slug);
        link.target = "_blank";
        link.rel = "noopener";
        linkBox.appendChild(link);
        linkBox.hidden = false;
      }
    } else {
      text.textContent = "Przyjęliśmy zgłoszenie. Dobierzemy dla Ciebie jedno sprawdzone biuro z regionu, które się z Tobą skontaktuje.";
      spam.textContent = "Zero spamu — Twoje dane trafią wyłącznie do tego jednego biura.";
    }
  }

  // -------------------------------------------------------------
  // Zdarzenia
  // -------------------------------------------------------------

  function hasProgress() {
    if (state.view === "potwierdzenie") return false;
    const empty = K.emptyData();
    return Object.keys(empty).some(key => state.data[key] !== empty[key]);
  }

  // Logo: ostrzeżenie przed utratą danych, potem czysty start.
  function initExit() {
    const logo = qs(".kreator-logo");
    const dialog = qs("#wyjscieDialog");

    function leave() {
      state.abandoned = true;
      clearSaved();
      window.location.href = logo.href;
    }

    logo.addEventListener("click", event => {
      // Otwarcie w nowej karcie nie przerywa wyceny.
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;

      event.preventDefault();

      if (hasProgress() && typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        leave();
      }
    });

    qs("#wyjscieZostan").addEventListener("click", () => dialog.close());
    qs("#wyjscieOpusc").addEventListener("click", leave);

    // Klik w tło zamyka okno.
    dialog.addEventListener("click", event => {
      if (event.target === dialog) dialog.close();
    });

    // „Wstecz” po opuszczeniu nie może pokazać starej strony z pamięci przeglądarki.
    window.addEventListener("pageshow", event => {
      if (event.persisted && state.abandoned) {
        window.location.reload();
      } else if (!event.persisted) {
        // Przeglądarka sama odtwarza pola formularza – pokazujemy tylko nasz stan.
        writeInputs();
      }
    });
  }

  function initEvents() {
    const form = qs("#wizardForm");

    initExit();

    form.addEventListener("submit", event => {
      event.preventDefault();
      next();
    });

    form.addEventListener("input", event => {
      if (event.target.id === "verifyCode") {
        event.target.value = event.target.value.replace(/\D/g, "").slice(0, 6);
        if (event.target.value.length === 6 && !state.busy) next();
        return;
      }

      if (readInput(event.target)) {
        if (event.target.name === "city") state.data.district = "";
        if (!qs("#stepError").hidden) showError("");
        renderSummary();
        save();
      }
    });

    form.addEventListener("change", event => {
      const target = event.target;

      if (!readInput(target)) return;

      if (target.name === "district" || target.name === "voivodeship") {
        renderSummary();
      }

      if (target.name === "type") {
        state.data.district = target.value === "dzialka" ? "" : state.data.district;
        renderTypeDependent();
        renderSummary();
        showError("");
        save();

        // Działka i lokal nie mają przełącznika rynku – od razu krok 2.
        if (!K.TYPES[target.value].market) {
          window.setTimeout(() => {
            if (state.step === 1 && state.data.type === target.value) next();
          }, AUTO_ADVANCE_MS);
        }
        return;
      }

      if (target.type === "radio" || target.type === "checkbox") {
        if (!qs("#stepError").hidden) showError("");
        renderSummary();
        save();
      }
    });

    // Drugi klik w wybrany termin sprzedaży odznacza go (pole opcjonalne).
    qsa('input[name="timeline"]').forEach(input => {
      input.addEventListener("click", () => {
        if (input.dataset.wasChecked === "true") {
          input.checked = false;
          state.data.timeline = "";
          renderSummary();
          save();
        }
        qsa('input[name="timeline"]').forEach(other => {
          other.dataset.wasChecked = String(other.checked);
        });
      });
    });

    // Enter na kafelkach/checkboxach też przechodzi dalej.
    form.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.defaultPrevented) return;

      const target = event.target;

      if (target.type === "radio" || target.type === "checkbox" || target.tagName === "SELECT") {
        event.preventDefault();
        next();
      }
    });

    qs("#backBtn").addEventListener("click", back);

    qs("#changePhoneBtn").addEventListener("click", back);

    qs("#resendCodeBtn").addEventListener("click", async () => {
      if (!state.busy) await sendCode();
    });

    qs("#goMatchBtn").addEventListener("click", () => {
      state.view = "match";
      render(1);
    });

    qs("#matchMoreBtn").addEventListener("click", () => {
      state.showMoreMatch = !state.showMoreMatch;
      renderMatch();
    });

    qs("#skipMatchBtn").addEventListener("click", () => {
      window.location.href = agenciesUrl([]);
    });

    qs("#showAgenciesBtn").addEventListener("click", showAgencies);

    qs("#autoBtn").addEventListener("click", event => choose("AUTOMATIC", null, event.currentTarget));
    qs("#pustyBtn").addEventListener("click", event => choose("AUTOMATIC", null, event.currentTarget));

    qs("#zgodaPrzekazanie").addEventListener("change", event => {
      if (event.target.checked) {
        event.target.closest(".zgoda").classList.remove("pole-blad");
        wynikiBlad("");
      }
    });

    qs("#zmienPriorytetyBtn").addEventListener("click", () => {
      wynikiBlad("");
      state.view = "match";
      render(-1);
    });

    qs("#nowaWycenaBtn").addEventListener("click", () => {
      clearSaved();
      window.location.reload();
    });

    qs("#newValuationBtn").addEventListener("click", () => {
      clearSaved();
      window.location.reload();
    });
  }

  // -------------------------------------------------------------
  // Start
  // -------------------------------------------------------------

  async function init() {
    if (!K || !qs("#wizardForm")) return;

    captureCampaignData();
    fillVoivodeships();
    if (isNewVisit()) clearSaved();
    load();
    writeInputs();
    initEvents();
    render(0);

    const year = qs("#rok");
    if (year) year.textContent = String(new Date().getFullYear());

    try {
      state.cityList = await loadCityDatabase();
    } catch (error) {
      console.error(error);
    }

    initCityAutocomplete();
    await prefillFromHomepage();

    if (state.data.city) refreshDistricts(state.data.city);

    loadCategories();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
