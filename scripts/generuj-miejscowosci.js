#!/usr/bin/env node
/*
 * Generuje dane/miejscowosci_polska.json – wszystkie miasta w Polsce
 * z oficjalnego rejestru TERYT (GUS).
 *
 * Źródło: https://eteryt.stat.gov.pl → Pobieranie → Pliki pełne:
 *   - TERC (wersja urzędowa) – nazwy województw i powiatów,
 *   - SIMC (wersja urzędowa) – miejscowości; RM = 96 oznacza miasto.
 *
 * Użycie (po rozpakowaniu obu plików ZIP):
 *   node scripts/generuj-miejscowosci.js TERC_Urzedowy_RRRR-MM-DD.csv SIMC_Urzedowy_RRRR-MM-DD.csv
 *
 * Lista zmienia się zwykle raz w roku (nowe prawa miejskie od 1 stycznia).
 */
"use strict";

const fs = require("fs");
const path = require("path");

const RODZAJ_MIASTO = "96";

function czytajCsv(plik) {
  return fs.readFileSync(plik, "utf8")
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter(Boolean)
    .map(wiersz => wiersz.split(";"));
}

function kolumny(naglowek, wymagane) {
  const indeksy = {};
  wymagane.forEach(nazwa => {
    const i = naglowek.indexOf(nazwa);
    if (i < 0) throw new Error("Brak kolumny " + nazwa);
    indeksy[nazwa] = i;
  });
  return indeksy;
}

function generuj(plikTerc, plikSimc) {
  const terc = czytajCsv(plikTerc);
  const simc = czytajCsv(plikSimc);
  const kt = kolumny(terc[0], ["WOJ", "POW", "GMI", "NAZWA"]);
  const ks = kolumny(simc[0], ["WOJ", "POW", "RM", "NAZWA", "SYM", "SYMPOD"]);
  const wojewodztwa = {};
  const powiaty = {};

  terc.slice(1).forEach(w => {
    if (!w[kt.POW]) wojewodztwa[w[kt.WOJ]] = w[kt.NAZWA].toLowerCase();
    else if (!w[kt.GMI]) powiaty[w[kt.WOJ] + w[kt.POW]] = w[kt.NAZWA];
  });

  const miasta = simc.slice(1)
    .filter(w => w[ks.RM] === RODZAJ_MIASTO && w[ks.SYM] === w[ks.SYMPOD])
    .map(w => ({
      nazwa: w[ks.NAZWA],
      wojewodztwo: wojewodztwa[w[ks.WOJ]],
      powiat: powiaty[w[ks.WOJ] + w[ks.POW]]
    }));

  miasta.forEach(m => {
    if (!m.wojewodztwo || !m.powiat) throw new Error("Brak województwa/powiatu dla " + m.nazwa);
  });

  return miasta.sort((a, b) =>
    a.nazwa.localeCompare(b.nazwa, "pl") || a.wojewodztwo.localeCompare(b.wojewodztwo, "pl")
  );
}

if (require.main === module) {
  const [plikTerc, plikSimc] = process.argv.slice(2);
  if (!plikTerc || !plikSimc) {
    console.error("Użycie: node scripts/generuj-miejscowosci.js TERC.csv SIMC.csv");
    process.exit(1);
  }

  const miasta = generuj(plikTerc, plikSimc);
  const cel = path.join(__dirname, "..", "dane", "miejscowosci_polska.json");
  const tresc = "[\r\n" + miasta.map(m => "  " + JSON.stringify(m)).join(",\r\n") + "\r\n]\r\n";
  fs.writeFileSync(cel, tresc);

  const naWoj = {};
  miasta.forEach(m => { naWoj[m.wojewodztwo] = (naWoj[m.wojewodztwo] || 0) + 1; });
  console.log("Zapisano " + miasta.length + " miast do " + cel);
  console.log(naWoj);
}

module.exports = { generuj };
