const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
const K0 = 0.9996;

const degToRad = (degrees) => (degrees * Math.PI) / 180;
const radToDeg = (radians) => (radians * 180) / Math.PI;

export function detectUtmZone(longitude) {
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error("经度必须在 -180 到 180 之间");
  }
  return Math.min(60, Math.max(1, Math.floor((longitude + 180) / 6) + 1));
}

export function normalizeHemisphere(value, latitude) {
  if (value === "N" || value === "北半球" || value === "北") return "N";
  if (value === "S" || value === "南半球" || value === "南") return "S";
  if (typeof value === "string") {
    const upper = value.trim().toUpperCase();
    if (upper === "N" || upper === "NORTH") return "N";
    if (upper === "S" || upper === "SOUTH") return "S";
  }
  if (Number.isFinite(latitude)) return latitude >= 0 ? "N" : "S";
  throw new Error("半球必须为 N 或 S");
}

function assertLatitude(latitude) {
  if (!Number.isFinite(latitude) || latitude < -80 || latitude > 84) {
    throw new Error("纬度必须在 UTM 适用范围 -80 到 84 之间");
  }
}

function assertZone(zone) {
  const normalized = Number(zone);
  if (!Number.isInteger(normalized) || normalized < 1 || normalized > 60) {
    throw new Error("UTM 带号必须为 1 到 60 的整数");
  }
  return normalized;
}

export function parseAngle(input, axis = "lon") {
  if (typeof input === "number") {
    validateAngle(input, axis);
    return input;
  }
  const raw = String(input ?? "").trim();
  if (!raw) throw new Error("经纬度不能为空");

  const directionMatch = raw.match(/[NSEW北南东西]$/i) || raw.match(/[NSEW北南东西]/i);
  const direction = directionMatch?.[0]?.toUpperCase();
  const numericPart = raw
    .replace(/[NSEW北南东西]/gi, "")
    .replace(/[度°º]/g, " ")
    .replace(/[分′']/g, " ")
    .replace(/[秒″"]/g, " ")
    .replace(/,/g, ".")
    .trim();
  const parts = numericPart.match(/[+-]?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (parts.length === 0 || parts.some((part) => !Number.isFinite(part))) {
    throw new Error("经纬度格式错误");
  }

  const negative = parts[0] < 0 || ["W", "S", "西", "南"].includes(direction);
  const degrees = Math.abs(parts[0]);
  const minutes = parts.length > 1 ? Math.abs(parts[1]) : 0;
  const seconds = parts.length > 2 ? Math.abs(parts[2]) : 0;
  if (minutes >= 60 || seconds >= 60) {
    throw new Error("分和秒必须小于 60");
  }

  const value = degrees + minutes / 60 + seconds / 3600;
  const signed = negative ? -value : value;
  validateAngle(signed, axis);
  return Number(signed.toFixed(12));
}

function validateAngle(value, axis) {
  if (!Number.isFinite(value)) throw new Error("经纬度必须为有效数字");
  if (axis === "lat" && (value < -90 || value > 90)) {
    throw new Error("纬度必须在 -90 到 90 之间");
  }
  if (axis === "lon" && (value < -180 || value > 180)) {
    throw new Error("经度必须在 -180 到 180 之间");
  }
}

export function formatAngle(value, format = "DD", axis = "lon") {
  const number = Number(value);
  validateAngle(number, axis);
  const positiveDirection = axis === "lat" ? "N" : "E";
  const negativeDirection = axis === "lat" ? "S" : "W";
  const direction = number < 0 ? negativeDirection : positiveDirection;
  const absolute = Math.abs(number);

  if (format === "DD") {
    return `${number.toFixed(8)}°`;
  }
  if (format === "DMM") {
    const totalMinutes = Math.round(absolute * 60 * 10000) / 10000;
    const degrees = Math.floor(totalMinutes / 60);
    const minuteFloat = totalMinutes - degrees * 60;
    return `${degrees}°${minuteFloat.toFixed(4).padStart(7, "0")}′${direction}`;
  }
  if (format === "DMS") {
    const totalSeconds = Math.round(absolute * 3600 * 100) / 100;
    const degrees = Math.floor(totalSeconds / 3600);
    const remainingSeconds = totalSeconds - degrees * 3600;
    const minutes = Math.floor(remainingSeconds / 60);
    const seconds = remainingSeconds - minutes * 60;
    return `${degrees}°${String(minutes).padStart(2, "0")}′${seconds.toFixed(2).padStart(5, "0")}″${direction}`;
  }
  throw new Error("未知角度格式");
}

export function latLonToUtm(longitudeInput, latitudeInput, options = {}) {
  const longitude = Number(longitudeInput);
  const latitude = Number(latitudeInput);
  validateAngle(longitude, "lon");
  assertLatitude(latitude);

  const naturalZone = detectUtmZone(longitude);
  const zone = options.zone ? assertZone(options.zone) : naturalZone;
  const hemisphere = normalizeHemisphere(options.hemisphere, latitude);
  const lambda0 = degToRad((zone - 1) * 6 - 180 + 3);
  const phi = degToRad(latitude);
  const lambda = degToRad(longitude);

  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const tanPhi = Math.tan(phi);
  const n = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi * sinPhi);
  const t = tanPhi * tanPhi;
  const c = WGS84_EP2 * cosPhi * cosPhi;
  const a = cosPhi * (lambda - lambda0);

  const m =
    WGS84_A *
    ((1 - WGS84_E2 / 4 - (3 * WGS84_E2 ** 2) / 64 - (5 * WGS84_E2 ** 3) / 256) * phi -
      ((3 * WGS84_E2) / 8 + (3 * WGS84_E2 ** 2) / 32 + (45 * WGS84_E2 ** 3) / 1024) * Math.sin(2 * phi) +
      ((15 * WGS84_E2 ** 2) / 256 + (45 * WGS84_E2 ** 3) / 1024) * Math.sin(4 * phi) -
      ((35 * WGS84_E2 ** 3) / 3072) * Math.sin(6 * phi));

  let easting =
    K0 *
      n *
      (a +
        ((1 - t + c) * a ** 3) / 6 +
        ((5 - 18 * t + t * t + 72 * c - 58 * WGS84_EP2) * a ** 5) / 120) +
    500000;
  let northing =
    K0 *
    (m +
      n *
        tanPhi *
        ((a * a) / 2 +
          ((5 - t + 9 * c + 4 * c * c) * a ** 4) / 24 +
          ((61 - 58 * t + t * t + 600 * c - 330 * WGS84_EP2) * a ** 6) / 720));

  if (hemisphere === "S") northing += 10000000;

  easting = Number(easting.toFixed(3));
  northing = Number(northing.toFixed(3));
  return { easting, northing, zone, hemisphere, naturalZone };
}

export function utmToLatLon(eastingInput, northingInput, zoneInput, hemisphereInput = "N") {
  const easting = Number(eastingInput);
  let northing = Number(northingInput);
  if (!Number.isFinite(easting) || !Number.isFinite(northing)) {
    throw new Error("UTM X/Y 必须为有效数字");
  }
  const zone = assertZone(zoneInput);
  const hemisphere = normalizeHemisphere(hemisphereInput);
  if (hemisphere === "S") northing -= 10000000;

  const x = easting - 500000;
  const m = northing / K0;
  const mu =
    m /
    (WGS84_A * (1 - WGS84_E2 / 4 - (3 * WGS84_E2 ** 2) / 64 - (5 * WGS84_E2 ** 3) / 256));
  const e1 = (1 - Math.sqrt(1 - WGS84_E2)) / (1 + Math.sqrt(1 - WGS84_E2));
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);

  const sinPhi1 = Math.sin(phi1);
  const cosPhi1 = Math.cos(phi1);
  const tanPhi1 = Math.tan(phi1);
  const n1 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinPhi1 * sinPhi1);
  const r1 = (WGS84_A * (1 - WGS84_E2)) / (1 - WGS84_E2 * sinPhi1 * sinPhi1) ** 1.5;
  const t1 = tanPhi1 * tanPhi1;
  const c1 = WGS84_EP2 * cosPhi1 * cosPhi1;
  const d = x / (n1 * K0);
  const lambda0 = degToRad((zone - 1) * 6 - 180 + 3);

  const latitude =
    phi1 -
    ((n1 * tanPhi1) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * WGS84_EP2) * d ** 4) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * WGS84_EP2 - 3 * c1 * c1) * d ** 6) / 720);
  const longitude =
    lambda0 +
    (d -
      ((1 + 2 * t1 + c1) * d ** 3) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * WGS84_EP2 + 24 * t1 * t1) * d ** 5) / 120) /
      cosPhi1;

  return {
    longitude: Number(radToDeg(longitude).toFixed(10)),
    latitude: Number(radToDeg(latitude).toFixed(10))
  };
}

export function transformRows(rows, config) {
  const outputRows = rows.map((source, index) => {
    try {
      if (config.direction === "utm_to_ll") {
        const zoneValue = config.zoneColumn ? source[config.zoneColumn] : config.fixedZone;
        const hemisphereValue = config.hemisphereColumn ? source[config.hemisphereColumn] : config.fixedHemisphere;
        const converted = utmToLatLon(source[config.xColumn], source[config.yColumn], zoneValue, hemisphereValue);
        return {
          ...source,
          source_row: index + 1,
          longitude_dd: converted.longitude,
          latitude_dd: converted.latitude,
          longitude_dmm: formatAngle(converted.longitude, "DMM", "lon"),
          latitude_dmm: formatAngle(converted.latitude, "DMM", "lat"),
          longitude_dms: formatAngle(converted.longitude, "DMS", "lon"),
          latitude_dms: formatAngle(converted.latitude, "DMS", "lat"),
          status: "成功",
          message: ""
        };
      }

      const longitude = parseAngle(source[config.xColumn], "lon");
      const latitude = parseAngle(source[config.yColumn], "lat");
      const naturalZone = detectUtmZone(longitude);
      const exportZone = config.zoneMode === "fixed" ? assertZone(config.fixedZone) : naturalZone;
      const hemisphere =
        config.hemisphereMode === "fixed" ? normalizeHemisphere(config.fixedHemisphere) : normalizeHemisphere(null, latitude);
      const converted = latLonToUtm(longitude, latitude, { zone: exportZone, hemisphere });
      const crossed = naturalZone !== exportZone;
      return {
        ...source,
        source_row: index + 1,
        longitude_dd: longitude,
        latitude_dd: latitude,
        longitude_dms: formatAngle(longitude, "DMS", "lon"),
        latitude_dms: formatAngle(latitude, "DMS", "lat"),
        utm_x: converted.easting,
        utm_y: converted.northing,
        export_zone: exportZone,
        hemisphere,
        natural_zone: naturalZone,
        zone_warning: crossed ? `跨带点：自然带为 ${naturalZone}，已按固定 ${exportZone}${hemisphere} 导出` : "",
        status: "成功",
        message: crossed ? "跨带提醒" : ""
      };
    } catch (error) {
      return {
        ...source,
        source_row: index + 1,
        status: "错误",
        message: error.message
      };
    }
  });

  const warnings = outputRows.filter((row) => row.zone_warning).length;
  const errors = outputRows.filter((row) => row.status === "错误").length;
  return { rows: outputRows, warnings, errors };
}

export function transformAngleRows(rows, mappings) {
  const activeMappings = mappings.filter((mapping) => mapping.lonColumn || mapping.latColumn);
  if (!activeMappings.length) {
    throw new Error("请至少添加一组经纬度列");
  }

  const outputRows = rows.map((source, index) => {
    const output = { ...source, source_row: index + 1 };
    const messages = [];

    activeMappings.forEach((mapping) => {
      if (mapping.lonColumn) {
        appendAngleColumns(output, mapping.lonColumn, source[mapping.lonColumn], "lon", messages);
      }
      if (mapping.latColumn) {
        appendAngleColumns(output, mapping.latColumn, source[mapping.latColumn], "lat", messages);
      }
    });

    output.status = messages.length ? "错误" : "成功";
    output.message = messages.join("；");
    return output;
  });

  const errors = outputRows.filter((row) => row.status === "错误").length;
  return { rows: outputRows, warnings: 0, errors };
}

function appendAngleColumns(output, columnName, value, axis, messages) {
  try {
    const decimal = parseAngle(value, axis);
    output[`${columnName}_dd`] = decimal;
    output[`${columnName}_dm`] = formatAngle(decimal, "DMM", axis);
    output[`${columnName}_dms`] = formatAngle(decimal, "DMS", axis);
  } catch (error) {
    output[`${columnName}_dd`] = "";
    output[`${columnName}_dm`] = "";
    output[`${columnName}_dms`] = "";
    messages.push(`${columnName}: ${error.message}`);
  }
}
