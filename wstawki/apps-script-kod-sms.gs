/*
 * Kod do wyceny wysyłany SMS-em zamiast e-mailem (SMSAPI).
 * Część projektu Apps Script LeadChecker (Kod.gs), wklejana na końcu pliku.
 *
 * Kanał wybiera strona: nowa /wycena przysyła codeChannel = "sms". Żądanie bez
 * tego pola (stara wersja strony) dostaje kod e-mailem, tak jak dotąd.
 *
 * Właściwości skryptu (Ustawienia projektu → Właściwości skryptu):
 *   SMSAPI_TOKEN       token OAuth z panelu SMSAPI (wpisuje właściciel konta)
 *   SMSAPI_NADAWCA     zatwierdzona nazwa nadawcy, np. LeadChecker (bez niej: domyślna SMSAPI)
 *   SMS_LIMIT_DZIENNY  opcjonalnie, domyślnie 100
 *
 * Zmiany w sendCode(data):
 * 1. Pod „const lead = prepareLeadData(data);”:
 *        const kanalSms = data.codeChannel === "sms";
 *        if (kanalSms) lead.phone = numerKomorkowyPL(lead.phone);
 * 2. Nad „replacePendingEntries(sheet, lead.email);”:
 *        if (kanalSms) zarezerwujSms(lead.phone);
 * 3. Zamiast „ensureMailQuota(1); sendVerificationEmail(lead, code);”:
 *        if (kanalSms) {
 *          wyslijKodSms(lead.phone, code);
 *        } else {
 *          ensureMailQuota(1);
 *          sendVerificationEmail(lead, code);
 *        }
 * 4. W catch pod spodem:
 *        sheet.getRange(rowNumber, getColumnNumber("Status"))
 *          .setValue(kanalSms ? "BŁĄD WYSYŁKI SMS" : "BŁĄD WYSYŁKI EMAIL");
 *        if (error && error.dlaKlienta) throw error;
 *        throw new Error("Nie udało się wysłać kodu. Spróbuj ponownie później.");
 *
 * Potem: Wdróż → Zarządzaj wdrożeniami → edycja → Nowa wersja (adres się nie zmienia).
 */
const SMS_KOD = {
  URL: "https://api.smsapi.pl/sms.do",
  ODSTEP_S: 60,
  LIMIT_NA_NUMER: 5, // w ciągu godziny
  LIMIT_DZIENNY: 100
};

const SMS_KIERUNKOWE_STACJONARNE = (
  "12 13 14 15 16 17 18 22 23 24 25 29 32 33 34 41 42 43 44 46 48 52 54 55 56 58 59 " +
  "61 62 63 65 67 68 71 74 75 76 77 81 82 83 84 85 86 87 89 91 94 95"
).split(" ");

function bladDlaKlienta(tekst) {
  const blad = new Error(tekst);
  blad.dlaKlienta = true;
  return blad;
}

/* Tylko polskie komórki: numery zagraniczne to ryzyko nabijania kosztów. */
function numerKomorkowyPL(telefon) {
  let cyfry = String(telefon || "").replace(/\D/g, "");

  if (cyfry.length === 13 && cyfry.indexOf("0048") === 0) cyfry = cyfry.slice(4);
  if (cyfry.length === 11 && cyfry.indexOf("48") === 0) cyfry = cyfry.slice(2);

  if (!/^[4-8]\d{8}$/.test(cyfry) || SMS_KIERUNKOWE_STACJONARNE.indexOf(cyfry.slice(0, 2)) >= 0) {
    throw bladDlaKlienta("Podaj polski numer komórkowy, na który wyślemy SMS z kodem.");
  }

  return "+48 " + cyfry.slice(0, 3) + " " + cyfry.slice(3, 6) + " " + cyfry.slice(6);
}

/*
 * Limity przed wysłaniem płatnego SMS-a. Wywoływać pod blokadą (LockService)
 * i przed unieważnieniem poprzedniego kodu, żeby ten dalej działał.
 */
function zarezerwujSms(telefon) {
  const cache = CacheService.getScriptCache();
  const properties = PropertiesService.getScriptProperties();
  const numer = String(telefon).replace(/\D/g, "");
  const teraz = Date.now();
  const historia = JSON.parse(cache.get("sms_" + numer) || "[]").filter(function (czas) {
    return teraz - czas < 3600 * 1000;
  });
  const ostatni = historia.length ? historia[historia.length - 1] : 0;
  const czekaj = Math.ceil((ostatni + SMS_KOD.ODSTEP_S * 1000 - teraz) / 1000);

  if (czekaj > 0) {
    throw bladDlaKlienta(
      "Przed chwilą wysłaliśmy SMS na ten numer. Kolejny kod możesz zamówić za " + czekaj + " s."
    );
  }

  if (historia.length >= SMS_KOD.LIMIT_NA_NUMER) {
    throw bladDlaKlienta("Zbyt wiele kodów na ten numer. Spróbuj ponownie za godzinę.");
  }

  const dzis = Utilities.formatDate(new Date(), "Europe/Warsaw", "yyyy-MM-dd");
  const licznik = JSON.parse(properties.getProperty("SMS_LICZNIK") || "{}");
  const wyslane = licznik.dzien === dzis ? Number(licznik.ile) || 0 : 0;
  const limit = Number(properties.getProperty("SMS_LIMIT_DZIENNY")) || SMS_KOD.LIMIT_DZIENNY;

  if (wyslane >= limit) {
    ostrzezAdminaSms("Dzienny limit SMS-ów (" + limit + ") został wykorzystany.");
    throw bladDlaKlienta("Chwilowo nie możemy wysłać SMS-a. Spróbuj ponownie jutro.");
  }

  historia.push(teraz);
  cache.put("sms_" + numer, JSON.stringify(historia), 3600);
  properties.setProperty("SMS_LICZNIK", JSON.stringify({ dzien: dzis, ile: wyslane + 1 }));
}

function wyslijKodSms(telefon, code) {
  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty("SMSAPI_TOKEN");
  const nadawca = properties.getProperty("SMSAPI_NADAWCA");

  if (!token) {
    throw new Error("Brak właściwości SMSAPI_TOKEN.");
  }

  const dane = {
    to: String(telefon).replace(/\D/g, ""),
    // Bez polskich znaków: całość mieści się w jednym SMS-ie.
    message: "LeadChecker: Twoj kod to " + code + ". Wazny " + CONFIG.CODE_TTL_MINUTES +
      " minut. Nie podawaj go nikomu.",
    format: "json"
  };

  if (nadawca) dane.from = nadawca;

  const response = UrlFetchApp.fetch(SMS_KOD.URL, {
    method: "post",
    headers: { Authorization: "Bearer " + token },
    payload: dane,
    muteHttpExceptions: true
  });

  let wynik = null;

  try {
    wynik = JSON.parse(response.getContentText());
  } catch (error) {
    // Odpowiedź bez JSON traktujemy jak błąd niżej.
  }

  if (response.getResponseCode() === 200 && wynik && !wynik.error && Number(wynik.count) > 0) {
    return;
  }

  // SMSAPI zwraca kod błędu w treści. Numeru i kodu klienta nie logujemy.
  const kod = wynik && wynik.error ? wynik.error : "HTTP " + response.getResponseCode();
  console.error("SMSAPI, błąd:", kod);

  if (Number(kod) === 13) {
    throw bladDlaKlienta("Nie możemy wysłać SMS-a na ten numer. Sprawdź, czy jest poprawny.");
  }

  ostrzezAdminaSms(
    "SMSAPI nie przyjęło SMS-a z kodem (błąd " + kod + ")." +
    (Number(kod) === 103 ? " Doładuj konto SMSAPI." : "")
  );
  throw new Error("SMSAPI: " + kod);
}

/* Najwyżej jeden e-mail z ostrzeżeniem na 6 godzin. */
function ostrzezAdminaSms(tekst) {
  const cache = CacheService.getScriptCache();

  if (cache.get("sms_ostrzezenie")) return;
  cache.put("sms_ostrzezenie", "1", 21600);

  try {
    const opis = tekst + " Klienci nie dostają teraz kodów do wyceny.";
    sendBrandEmail({
      to: CONFIG.ADMIN_EMAIL,
      subject: "Kody SMS nie wychodzą",
      body: opis,
      htmlBody: "<p>" + escapeHtml(opis) + "</p>"
    });
  } catch (error) {
    console.error("Ostrzeżenie SMS:", error);
  }
}
