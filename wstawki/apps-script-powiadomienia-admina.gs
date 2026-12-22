/*
 * E-maile do administratora o zgłoszeniach do ręcznej obsługi.
 * Część projektu Apps Script LeadChecker (Kod.gs), wklejana na końcu pliku.
 *
 * W przetworzRoutingLeadChecker(), zaraz po „try {”, dochodzi jedna linia:
 *     wyslijPowiadomieniaAdmina();
 *
 * Korzysta z istniejących funkcji: callLeadNotificationEdge, sendBrandEmail,
 * buildEmailTable, displayValue, formatMoney, ensureMailQuota i CONFIG.
 * Wymaga migracji 20261222180000 oraz akcji pobierz_admin / oznacz_admin
 * w edge function powiadomienia_leada.
 */
function wyslijPowiadomieniaAdmina() {
  let lista;

  try {
    lista = callLeadNotificationEdge({ action: "pobierz_admin" }).powiadomienia || [];
    if (!lista.length) return;
    ensureMailQuota(lista.length);
  } catch (error) {
    // Nie zatrzymuje powiadomień dla biur.
    console.error("Powiadomienia admina:", error);
    return;
  }

  const cache = CacheService.getScriptCache();

  lista.forEach(function (wpis) {
    const klucz = "admin_mail_" + wpis.id + "_" + wpis.utworzono;

    try {
      // Gdy samo oznaczenie w bazie zawiedzie, kolejna próba nie wyśle maila drugi raz.
      if (!cache.get(klucz)) {
        const mail = zbudujMailAdmina(wpis);
        sendBrandEmail({
          to: CONFIG.ADMIN_EMAIL,
          replyTo: wpis.email || CONFIG.REPLY_TO_EMAIL,
          subject: mail.subject,
          body: mail.body,
          htmlBody: mail.htmlBody
        });
        cache.put(klucz, "1", 21600);
      }

      callLeadNotificationEdge({ action: "oznacz_admin", id: wpis.id });
    } catch (error) {
      console.error("Nie wysłano powiadomienia admina " + wpis.id + ":", error);
    }
  });
}

function zbudujMailAdmina(wpis) {
  const biuro = displayValue(wpis.biuro);
  const typy = { mieszkanie: "Mieszkanie", dom: "Dom", dzialka: "Działka", lokal: "Lokal" };
  const naglowki = {
    biuro_z_katalogu: {
      tytul: "Przekaż zgłoszenie do biura " + biuro,
      krok: "Klient wybrał to biuro, ale nie ma ono konta i nic nie dostało. Skontaktuj się z nim i przekaż zgłoszenie." +
        (wpis.zgoda_auto ? "" : " Klient zgodził się na przekazanie danych tylko temu biuru.")
    },
    bez_biura: {
      tytul: "Zgłoszenie bez biura" + (wpis.miejscowosc ? ": " + wpis.miejscowosc : ""),
      krok: "Zgłoszenie nie ma teraz przypisanego biura. Dobierz jedno biuro z okolicy i sprawdź zgodę klienta poniżej."
    },
    prosba_o_kontakt: {
      tytul: "Prośba o kontakt z biurem " + biuro,
      krok: "Klient wypełnił formularz na wizytówce biura. Biuro nie dostało powiadomienia, więc przekaż mu prośbę."
    }
  };
  const naglowek = naglowki[wpis.typ];

  if (!naglowek) {
    throw new Error("Nieznany typ powiadomienia: " + wpis.typ);
  }

  const wiersze = [
    ["Co zrobić", naglowek.krok],
    ["Klient", wpis.klient],
    ["Telefon", wpis.telefon],
    ["E-mail", wpis.email]
  ];

  if (wpis.typ !== "bez_biura") {
    wiersze.push(["Biuro", wpis.biuro], ["NIP biura", wpis.biuro_nip]);
  }

  if (wpis.typ === "prosba_o_kontakt") {
    wiersze.push(["Wiadomość", wpis.wiadomosc]);
  } else {
    wiersze.push(
      ["Wiadomość", wpis.wiadomosc],
      ["Miejscowość", wpis.miejscowosc],
      ["Nieruchomość", typy[wpis.typ_nieruchomosci] || wpis.typ_nieruchomosci],
      ["Powierzchnia", wpis.metraz_m2 ? wpis.metraz_m2 + " m²" : ""],
      ["Wycena", wpis.cena_max ? formatMoney(wpis.cena_min) + " do " + formatMoney(wpis.cena_max) : ""],
      ["Priorytety klienta", wpis.priorytety],
      ["Zgoda na przekazanie kolejnemu biuru", wpis.zgoda_auto ? "Tak" : "Nie"]
    );
  }

  return {
    subject: "Do obsługi: " + naglowek.tytul,
    body: wiersze.map(function (w) {
      return w[0] + ": " + displayValue(w[1]);
    }).join("\n"),
    htmlBody: buildEmailTable(naglowek.tytul, wiersze)
  };
}
