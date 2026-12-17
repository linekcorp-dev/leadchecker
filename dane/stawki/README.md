# Stawki rynkowe estymatora (LC-16)

`stawki-startowe-2026-12.csv` to dane startowe tabeli `market_price_benchmarks`
(ten sam zestaw wgrywa migracja `20261217120100_estymator_stawki_seed.sql`).

**To są orientacyjne średnie ceny ofertowe, nie ceny transakcyjne i nie operat szacunkowy.**

| `source_name` | Co to jest |
|---|---|
| `seed_domiporta_2026_12` | Średnie ceny z ogłoszeń w raportach cen Domiporta (domiporta.pl/ceny), grudzień 2026, rynek wtórny. `sample_size` = liczba ofert. Pominięto rynek pierwotny (strony często zwracały wartość regionu zamiast miasta) i poziom woj. kujawsko-pomorskiego (strony zwracały liczby woj. pomorskiego). |
| `seed_pochodna_domiporta_2026_12` | Średnia krajowa = średnia województw ważona liczbą ofert. |
| `seed_opole_dzielnice_tabelaofert_2026_12` | Dzielnice Opola: stawka miejska Opola × (średnia dzielnicy / średnia miasta) wg Tabelaofert (oferty + baza NBP), grudzień 2026. Brak danych dla Chabrów i Nowej Wsi Królewskiej – tam estymator używa stawki miasta (±9%). |

## Aktualizacja

Raporty NBP wychodzą raz na kwartał. Najprościej przepisać tabelę z raportu do CSV
w tym samym formacie (kolumny jak w pliku startowym; `sample_size` puste = liczba nieznana)
i uruchomić:

```
node scripts/refresh-prices --source=file --file=dane/stawki/nbp-2026q3.csv --source-name=nbp_2026q3 --dry-run
```

Bez `--dry-run` skrypt zapisze stawki do bazy (wymaga Node 18+ oraz `SUPABASE_URL`
i `SUPABASE_SERVICE_ROLE_KEY`). To samo można uruchomić z GitHub Actions:
*Actions → Odświeżanie stawek rynkowych → Run workflow*.

Plik może też zawierać surowe ogłoszenia (`price_per_m2` albo `price` + `area_m2`
zamiast `median_price_per_m2`) – wtedy skrypt odrzuca 10% skrajnych ofert,
liczy medianę i P25/P75 dla dzielnicy, miasta, województwa i kraju.
