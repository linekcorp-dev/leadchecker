# CLAUDE.md – Leadchecker.pl

## O projekcie

Leadchecker.pl łączy osoby sprzedające nieruchomości z biurami nieruchomości.
Zasada: **1 lead = 1 agencja**. Żadnego spamu, klient nie dostaje telefonów od dziesięciu biur.

- Sprzedający robi wycenę mieszkania (`wycena.html`) i staje się leadem.
- Agencje rejestrują się (`agencja/`), kupują LeadCoiny (Stripe) i w panelu (`panel/`) odblokowują kontakty do leadów.

## Aktualny etap: MVP

- Budujemy MVP: formularz wyceny, weryfikacja SMS, karta agencji, lejek leadów, prosta dystrybucja (Direct + prosty Perfect Match + „Kup teraz”), zgody RODO, prosty panel admina, podstawowe rozliczenia.
- **Nie budujemy jeszcze silnika aukcyjnego.** Aukcje czasowe to Etap 2 (etykieta `Etap-2`).
- Zadania MVP są w GitHub Issues z etykietami `MVP` i `claude-task` (LC-01 do LC-08).

## Stack

- Statyczne HTML/CSS/vanilla JS, bez kroku budowania. Nazwy plików i funkcji po polsku.
- Supabase (auth e-mail, baza, RPC, edge function `utworz_checkout`, storage `loga_agencji`). Konfiguracja w `js/supabase-config.js`.
- Stripe Checkout do zakupu LeadCoinów.
- Wycena i kody SMS/e-mail idą przez Google Apps Script (kod poza repo). Formularze kontaktowe przez formsubmit.co.
- Schemat bazy, RLS, RPC i edge functions **nie są w repo** (tylko w panelu Supabase). Przy zmianach w bazie opisz w PR, co trzeba zmienić w Supabase.

## Zasady pracy

1. **Zawsze pracuj na nowym branchu** `feat/nazwa` (np. `feat/lc-02-weryfikacja-sms`). Nigdy nie commituj bezpośrednio do `main`.
2. **Otwieraj Pull Request z opisem po polsku**: co zmieniono, dlaczego, jak przetestować, numer zadania (np. `Closes #12`).
3. **Styl wizualny: Tailwind CSS** i paleta marki:
   - `#0F172A` – granat (tekst, tło nagłówków)
   - `#2563EB` – niebieski (akcje, przyciski główne)
   - `#10B981` – zielony (sukces, potwierdzenia)
   Obecne strony używają własnych plików w `css/`. Nowe elementy rób w Tailwindzie z tą paletą i nie mieszaj innych kolorów.
4. **Nie usuwaj zgód RODO** (checkboxy zgód w formularzach, klauzule informacyjne, `polityka-prywatnosci.html`, baner cookies `js/cookies.js`). Zgody mają być odrębne i niezaznaczone domyślnie.
5. Nie commituj sekretów (klucze Stripe secret, service role Supabase). Klucz anon Supabase jest publiczny z założenia.

## Znane braki

- Import z Otodom (`js/ogloszenia.js`) to na razie zaślepka.
- `js/panel.js` jest pusty.
- Nazwy plików `assets/Zdjęcie *.png` mają zepsute kodowanie (NFD), warto je przemianować na ASCII.
- Brak README i schematu bazy w repo.
