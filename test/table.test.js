import test from "node:test";
import assert from "node:assert/strict";

import { parseDelimitedText, rowsToCsv } from "../src/table.js";

test("parses tab and space delimited text from a selected start row", () => {
  const text = "标题行\nID\tLon   Lat\n1\t121.0   31.0\n2\t122.0   32.0";
  const parsed = parseDelimitedText(text, {
    startRow: 2,
    hasHeader: true,
    delimiters: ["tab", "space"],
    customDelimiter: "",
    quoteChars: ['"', "'"],
    trimLeading: true,
    mergeDelimiters: true,
    decimalComma: false
  });

  assert.deepEqual(parsed.headers, ["ID", "Lon", "Lat"]);
  assert.deepEqual(parsed.rows[0], { ID: "1", Lon: "121.0", Lat: "31.0" });
});

test("keeps quoted delimiter content and supports comma decimals", () => {
  const text = 'name;lon;lat\n"A;1";121,5;31,25';
  const parsed = parseDelimitedText(text, {
    startRow: 1,
    hasHeader: true,
    delimiters: ["semicolon"],
    customDelimiter: "",
    quoteChars: ['"'],
    trimLeading: true,
    mergeDelimiters: false,
    decimalComma: true
  });

  assert.deepEqual(parsed.rows[0], { name: "A;1", lon: "121.5", lat: "31.25" });
});

test("exports rows as UTF-8 BOM CSV with escaped values", () => {
  const csv = rowsToCsv([{ name: 'A "site"', lon: 121, note: "a,b" }]);
  assert.equal(csv, '\uFEFFname,lon,note\n"A ""site""",121,"a,b"');
});
