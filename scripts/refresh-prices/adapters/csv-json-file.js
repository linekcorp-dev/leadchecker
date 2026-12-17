/*
 * CsvJsonFileAdapter – zasilanie bazy z pliku CSV lub JSON (LC-16).
 *
 * Plik może zawierać:
 *  a) surowe ogłoszenia: voivodeship, city, district, property_type, market_type,
 *     price_per_m2 (albo price + area_m2) – skrypt sam policzy medianę;
 *  b) gotowe stawki: ... median_price_per_m2 [, p25_price_per_m2, p75_price_per_m2,
 *     sample_size, source_url, source_date] – zapisywane bez zmian
 *     (np. wartości przepisane z raportu NBP/GUS).
 *
 * CSV: pierwszy wiersz to nagłówki, separator przecinek lub średnik, UTF-8.
 */
"use strict";

const fs = require("fs");
const path = require("path");

function parseCsvLine(line, separator) {
  const cells = [];
  let current = "";
  let quoted = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];

    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === separator) {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }

  cells.push(current);
  return cells.map(function (cell) { return cell.trim(); });
}

function parseCsv(text) {
  const lines = text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter(function (line) { return line.trim() && !line.trim().startsWith("#"); });

  if (!lines.length) return [];

  const separator = lines[0].split(";").length > lines[0].split(",").length ? ";" : ",";
  const headers = parseCsvLine(lines[0], separator);

  return lines.slice(1).map(function (line) {
    const cells = parseCsvLine(line, separator);
    const record = {};
    headers.forEach(function (header, index) {
      const value = cells[index];
      record[header] = value === undefined || value === "" ? null : value;
    });
    return record;
  });
}

class CsvJsonFileAdapter {
  constructor(options) {
    this.file = options.file;
    this.sourceName = options.sourceName || "csv_import";
  }

  get name() {
    return this.sourceName;
  }

  async fetchRecords() {
    const text = fs.readFileSync(this.file, "utf8");
    const ext = path.extname(this.file).toLowerCase();
    const records = ext === ".json" ? JSON.parse(text) : parseCsv(text);

    if (!Array.isArray(records)) {
      throw new Error("Plik " + this.file + " nie zawiera listy rekordów.");
    }

    return records;
  }
}

module.exports = { CsvJsonFileAdapter: CsvJsonFileAdapter, parseCsv: parseCsv };
