import test from "node:test";
import assert from "node:assert/strict";

import {
  detectUtmZone,
  formatAngle,
  latLonToUtm,
  parseAngle,
  transformAngleRows,
  transformRows,
  utmToLatLon
} from "../src/geo.js";

test("parses DMS longitude and latitude with direction letters", () => {
  assert.equal(parseAngle("121°30'00\"E", "lon"), 121.5);
  assert.equal(parseAngle("31°15'00\"N", "lat"), 31.25);
  assert.equal(parseAngle("8°12'00\"W", "lon"), -8.2);
  assert.equal(parseAngle("12 30 00 S", "lat"), -12.5);
});

test("formats decimal degrees as DMM and DMS", () => {
  assert.equal(formatAngle(121.5, "DMM", "lon"), "121°30.0000′E");
  assert.equal(formatAngle(-12.5, "DMS", "lat"), "12°30′00.00″S");
});

test("carries rounded minutes and seconds instead of showing 60", () => {
  assert.equal(formatAngle(120.9999999996, "DMM", "lon"), "121°00.0000′E");
  assert.equal(formatAngle(120.9999999996, "DMS", "lon"), "121°00′00.00″E");
});

test("converts WGS84 longitude latitude to UTM and back", () => {
  const utm = latLonToUtm(121, 31);
  assert.equal(detectUtmZone(121), 51);
  assert.equal(utm.zone, 51);
  assert.equal(utm.hemisphere, "N");
  assert.ok(Math.abs(utm.easting - 309049.536) < 0.5);
  assert.ok(Math.abs(utm.northing - 3431318.844) < 0.5);

  const ll = utmToLatLon(utm.easting, utm.northing, utm.zone, utm.hemisphere);
  assert.ok(Math.abs(ll.longitude - 121) < 1e-6);
  assert.ok(Math.abs(ll.latitude - 31) < 1e-6);
});

test("uses a fixed export zone and flags cross-zone rows", () => {
  const rows = [
    { name: "west", lon: "119.9", lat: "31" },
    { name: "east", lon: "121.0", lat: "31" }
  ];
  const result = transformRows(rows, {
    direction: "ll_to_utm",
    xColumn: "lon",
    yColumn: "lat",
    angleFormat: "DD",
    zoneMode: "fixed",
    fixedZone: 51,
    hemisphereMode: "auto",
    outputAngleFormat: "DD"
  });

  assert.equal(result.rows[0].natural_zone, 50);
  assert.equal(result.rows[0].export_zone, 51);
  assert.match(result.rows[0].zone_warning, /跨带点/);
  assert.equal(result.rows[1].natural_zone, 51);
  assert.equal(result.rows[1].zone_warning, "");
});

test("converts multiple longitude latitude pairs to UTM in one batch", () => {
  const rows = [
    {
      name: "line-1",
      startLon: "121",
      startLat: "31",
      endLon: "122",
      endLat: "32"
    }
  ];

  const result = transformRows(rows, {
    direction: "ll_to_utm",
    mappings: [
      { xColumn: "startLon", yColumn: "startLat" },
      { xColumn: "endLon", yColumn: "endLat" }
    ],
    angleFormat: "DD",
    zoneMode: "fixed",
    fixedZone: 51,
    hemisphereMode: "auto",
    outputAngleFormat: "DD"
  });

  assert.equal(result.rows[0].startLon_utm_x, 309049.536);
  assert.equal(result.rows[0].startLat_utm_y, 3431318.844);
  assert.equal(result.rows[0].endLon_utm_x, 405542.537);
  assert.equal(result.rows[0].endLat_utm_y, 3540872.531);
  assert.equal(result.rows[0].name, undefined);
  assert.equal(result.rows[0].startLon_longitude_dd, undefined);
  assert.equal(result.rows[0].status, "成功");
});

test("converts multiple UTM pairs to longitude latitude in one batch", () => {
  const first = latLonToUtm(121, 31, { zone: 51 });
  const second = latLonToUtm(122, 32, { zone: 51 });
  const rows = [
    {
      name: "line-1",
      X1: String(first.easting),
      Y1: String(first.northing),
      X2: String(second.easting),
      Y2: String(second.northing)
    }
  ];

  const result = transformRows(rows, {
    direction: "utm_to_ll",
    mappings: [
      { xColumn: "X1", yColumn: "Y1" },
      { xColumn: "X2", yColumn: "Y2" }
    ],
    fixedZone: 51,
    fixedHemisphere: "N",
    outputAngleFormat: "DD"
  });

  assert.ok(Math.abs(result.rows[0].X1_longitude_dd - 121) < 1e-6);
  assert.ok(Math.abs(result.rows[0].Y1_latitude_dd - 31) < 1e-6);
  assert.ok(Math.abs(result.rows[0].X2_longitude_dd - 122) < 1e-6);
  assert.ok(Math.abs(result.rows[0].Y2_latitude_dd - 32) < 1e-6);
  assert.equal(result.rows[0].name, undefined);
  assert.equal(result.rows[0].X1_longitude_dms, undefined);
  assert.equal(result.rows[0].status, "成功");
});

test("uses selected output format for UTM batch latitude longitude export", () => {
  const first = latLonToUtm(121, 31, { zone: 51 });
  const rows = [{ X1: String(first.easting), Y1: String(first.northing) }];

  const result = transformRows(rows, {
    direction: "utm_to_ll",
    mappings: [{ xColumn: "X1", yColumn: "Y1" }],
    fixedZone: 51,
    fixedHemisphere: "N",
    outputAngleFormat: "DMS"
  });

  assert.equal(result.rows[0].longitude_dms, "121°00′00.00″E");
  assert.equal(result.rows[0].latitude_dms, "31°00′00.00″N");
  assert.equal(result.rows[0].longitude_dd, undefined);
  assert.equal(result.rows[0].latitude_dd, undefined);
});

test("converts multiple longitude latitude column pairs in one angle batch", () => {
  const rows = [
    {
      name: "line-1",
      startLon: "121°30'00\"E",
      startLat: "31°15'00\"N",
      endLon: "122°00'00\"E",
      endLat: "32°30'00\"N"
    }
  ];

  const result = transformAngleRows(rows, [
    { lonColumn: "startLon", latColumn: "startLat" },
    { lonColumn: "endLon", latColumn: "endLat" }
  ]);

  assert.equal(result.rows[0].startLon_dd, 121.5);
  assert.equal(result.rows[0].startLat_dd, 31.25);
  assert.equal(result.rows[0].startLon_dms, "121°30′00.00″E");
  assert.equal(result.rows[0].startLat_dms, "31°15′00.00″N");
  assert.equal(result.rows[0].endLon_dd, 122);
  assert.equal(result.rows[0].endLat_dd, 32.5);
  assert.equal(result.rows[0].status, "成功");
});
