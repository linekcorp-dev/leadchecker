/*
 * Testy wysyłki kodu SMS w Apps Script (wstawki/apps-script-kod-sms.gs)
 * na atrapach usług Google i SMSAPI. Uruchomienie: node tests/kod-sms.test.js
 */
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const kreator = require("../js/wycena-kreator.js");

const zrodlo = fs.readFileSync(path.join(__dirname, "../wstawki/apps-script-kod-sms.gs"), "utf8");
const TEL = "+48 500 600 700";

function srodowisko(odpowiedz, wlasciwosci) {
  const s = { teraz: 1e12, cache: {}, props: Object.assign({ SMSAPI_TOKEN: "test" }, wlasciwosci), sms: [], maile: [] };
  class Data extends Date { static now() { return s.teraz; } }
  s.ctx = vm.createContext({
    Date: Data,
    console: { error() {} },
    CONFIG: { CODE_TTL_MINUTES: 10, ADMIN_EMAIL: "admin@example.com" },
    CacheService: { getScriptCache: () => ({ get: k => s.cache[k] || null, put: (k, v) => { s.cache[k] = v; } }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => s.props[k] || null, setProperty: (k, v) => { s.props[k] = v; }
    }) },
    Utilities: { formatDate: () => s.dzien || "2026-12-22" },
    UrlFetchApp: { fetch: (url, opcje) => {
      s.sms.push({ url, opcje });
      const o = odpowiedz || { http: 200, tresc: '{"count":1,"list":[{"status":"QUEUE","error":null}]}' };
      return { getResponseCode: () => o.http, getContentText: () => o.tresc };
    } },
    sendBrandEmail: m => s.maile.push(m),
    escapeHtml: t => t
  });
  vm.runInContext(zrodlo, s.ctx);
  return s;
}

const testy = {
  "numer: strona i Apps Script przyjmują to samo"() {
    const { ctx } = srodowisko();
    ["500600700", "+48 500 600 700", "0048500600700", "48500600700", "221234567", "713456789",
      "+49 1512 3456789", "123", "", "900600700", "452345678"].forEach(numer => {
      let skrypt = "";
      try { skrypt = ctx.numerKomorkowyPL(numer); } catch (e) { assert.ok(e.dlaKlienta); }
      assert.strictEqual(skrypt, kreator.mobilePhonePL(numer), numer);
    });
    assert.strictEqual(ctx.numerKomorkowyPL("500600700"), TEL);
  },
  "SMS: jeden, bez polskich znaków, z nadawcą i tokenem w nagłówku"() {
    const s = srodowisko(null, { SMSAPI_NADAWCA: "LeadChecker" });
    s.ctx.wyslijKodSms(TEL, "123456");
    const { url, opcje } = s.sms[0];
    assert.ok(!url.includes("?"));
    assert.strictEqual(opcje.headers.Authorization, "Bearer test");
    assert.strictEqual(opcje.payload.to, "48500600700");
    assert.strictEqual(opcje.payload.from, "LeadChecker");
    assert.match(opcje.payload.message, /^[\x20-\x7e]{1,160}$/);
    assert.ok(opcje.payload.message.includes("123456"));
  },
  "limit: minuta przerwy, 5 na godzinę na numer"() {
    const s = srodowisko();
    s.ctx.zarezerwujSms(TEL);
    s.teraz += 20000;
    assert.throws(() => s.ctx.zarezerwujSms(TEL), /za 40 s/);
    for (let i = 0; i < 4; i += 1) { s.teraz += 61000; s.ctx.zarezerwujSms(TEL); }
    s.teraz += 61000;
    assert.throws(() => s.ctx.zarezerwujSms(TEL), /za godzinę/);
    s.ctx.zarezerwujSms("+48 500 600 701");
    s.teraz += 3600000;
    s.ctx.zarezerwujSms(TEL);
  },
  "limit dzienny zatrzymuje wysyłkę, ostrzega raz i zeruje się następnego dnia"() {
    const s = srodowisko(null, { SMS_LIMIT_DZIENNY: "2" });
    s.ctx.zarezerwujSms("+48 500 600 701");
    s.ctx.zarezerwujSms("+48 500 600 702");
    assert.throws(() => s.ctx.zarezerwujSms("+48 500 600 703"), /jutro/);
    assert.throws(() => s.ctx.zarezerwujSms("+48 500 600 704"), /jutro/);
    assert.strictEqual(s.maile.length, 1);
    s.dzien = "2026-12-23";
    s.ctx.zarezerwujSms("+48 500 600 703");
  },
  "błędy SMSAPI: zły numer dla klienta, brak środków dla admina"() {
    const zly = srodowisko({ http: 200, tresc: '{"error":13,"message":"x"}' });
    assert.throws(() => zly.ctx.wyslijKodSms(TEL, "123456"), e => e.dlaKlienta === true);
    assert.strictEqual(zly.maile.length, 0);

    const brak = srodowisko({ http: 200, tresc: '{"error":103,"message":"x"}' });
    assert.throws(() => brak.ctx.wyslijKodSms(TEL, "123456"), e => !e.dlaKlienta);
    assert.match(brak.maile[0].body, /Doładuj/);

    const awaria = srodowisko({ http: 502, tresc: "<html>" });
    assert.throws(() => awaria.ctx.wyslijKodSms(TEL, "123456"), /HTTP 502/);
  },
  "bez tokenu nic nie wychodzi"() {
    const s = srodowisko(null, { SMSAPI_TOKEN: "" });
    assert.throws(() => s.ctx.wyslijKodSms(TEL, "123456"), /SMSAPI_TOKEN/);
    assert.strictEqual(s.sms.length, 0);
  }
};

Object.entries(testy).forEach(([nazwa, fn]) => { fn(); console.log("ok  " + nazwa); });
