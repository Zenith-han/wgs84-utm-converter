import {
  detectUtmZone,
  formatAngle,
  latLonToUtm,
  parseAngle,
  transformAngleRows,
  transformRows,
  utmToLatLon
} from "./geo.js";
import { parseDelimitedText, rowsToCsv, rowsToWorkbookData } from "./table.js";

const state = {
  mode: getInitialMode(),
  file: null,
  fileText: "",
  workbookMatrix: null,
  parsed: { headers: [], rows: [], matrix: [] },
  coordinateMappings: [{ xColumn: "", yColumn: "", zoneColumn: "", hemisphereColumn: "" }],
  mappingMode: "",
  results: []
};

const $ = (id) => document.getElementById(id);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const modeCopy = {
  ll_to_utm: {
    title: "经纬度转 UTM",
    subtitle: "输入 WGS84 经纬度，输出固定或自动分带的 UTM 米制坐标。"
  },
  utm_to_ll: {
    title: "UTM 转经纬度",
    subtitle: "输入东坐标、北坐标、带号和半球，反算 WGS84 经纬度。"
  },
  angle: {
    title: "经纬度格式转换",
    subtitle: "在十进制度、度分、度分秒之间转换经纬度表达格式。"
  }
};

const exampleCoordinates = {
  longitude: "113.541389",
  latitude: "22.801944",
  easting: "760884.115",
  northing: "2523838.583",
  zone: 49,
  hemisphere: "N"
};

function getInitialMode() {
  const mode = new URLSearchParams(window.location.search).get("mode");
  return ["ll_to_utm", "utm_to_ll", "angle"].includes(mode) ? mode : "ll_to_utm";
}

function init() {
  fillZoneOptions();
  bindEvents();
  renderMode();
  renderPreview();
  renderResults();
}

function bindEvents() {
  $$(".mode-tab").forEach((button) => {
    button.addEventListener("click", () => {
      state.mode = button.dataset.mode;
      renderMode();
      renderColumnOptions();
      renderResults();
    });
  });

  $("fileInput").addEventListener("change", handleFile);
  [
    "startRow",
    "encodingSelect",
    "customDelimiter",
    "trimLeading",
    "mergeDelimiters",
    "decimalComma"
  ].forEach((id) => $(id).addEventListener("change", reparseCurrentFile));
  $$(".delimiter, .quoteChar").forEach((input) => input.addEventListener("change", reparseCurrentFile));
  $("addCoordinatePair").addEventListener("click", addCoordinateMapping);
  $("coordinateMapList").addEventListener("change", updateCoordinateMapping);
  $("coordinateMapList").addEventListener("click", removeCoordinateMapping);
  $("runBatch").addEventListener("click", runBatch);
  $("resultFilter").addEventListener("change", renderResults);
  $("downloadCsv").addEventListener("click", () => downloadCsv(false));
  $("downloadXlsx").addEventListener("click", downloadXlsx);
  $("copyManualResult").addEventListener("click", copyManualResult);
}

function fillZoneOptions() {
  const fixedZone = $("fixedZone");
  fixedZone.innerHTML = "";
  for (let zone = 1; zone <= 60; zone += 1) {
    const option = document.createElement("option");
    option.value = String(zone);
    option.textContent = `${zone}`;
    if (zone === exampleCoordinates.zone) option.selected = true;
    fixedZone.append(option);
  }
}

function renderMode() {
  $$(".mode-tab").forEach((button) => button.classList.toggle("active", button.dataset.mode === state.mode));
  $("pageTitle").textContent = modeCopy[state.mode].title;
  $("pageSubtitle").textContent = modeCopy[state.mode].subtitle;
  renderCoordinateForm();

  const isUtmToLl = state.mode === "utm_to_ll";
  $("batchAngleFormat").closest("label").classList.remove("hidden");
  $("batchAngleFormatLabel").textContent = isUtmToLl ? "经纬度导出格式" : "经纬度格式";
  $("projectionOptions").classList.toggle("angle-actions", state.mode === "angle");
  $("zoneStrategyNotice").classList.toggle("hidden", state.mode !== "ll_to_utm");
  $("fixedZone").closest("label").classList.toggle("hidden", state.mode === "angle");
  $("fixedHemisphere").closest("label").classList.toggle("hidden", state.mode === "angle");
  $("runBatch").textContent = "开始批量转换";
  updateCoordinateMapCopy();
  renderCoordinateMappings();
}

function renderCoordinateForm() {
  const form = $("coordinateForm");
  form.innerHTML = "";

  if (state.mode === "ll_to_utm") {
    form.append(
      field("经度", `<input id="manualLon" class="example-value" value="${exampleCoordinates.longitude}" data-example-value="${exampleCoordinates.longitude}" placeholder="113.541389 或 113°32′29.00″E" />`),
      field("纬度", `<input id="manualLat" class="example-value" value="${exampleCoordinates.latitude}" data-example-value="${exampleCoordinates.latitude}" placeholder="22.801944 或 22°48′07.00″N" />`),
      field("输入格式", selectHtml("manualAngleFormat", [["DD", "十进制度"], ["DMM", "度分"], ["DMS", "度分秒"]])),
      field("分带方式", selectHtml("manualZoneMode", [["auto", "自动识别"], ["fixed", "手动选择"]])),
      field("投影带号", zoneSelectHtml("manualFixedZone", exampleCoordinates.zone)),
      field("半球", selectHtml("manualHemisphere", [["auto", "自动"], ["N", "北半球 N"], ["S", "南半球 S"]])),
      actionButton("manualConvert", "转换")
    );
  } else if (state.mode === "utm_to_ll") {
    form.append(
      field("东坐标", `<input id="manualEasting" class="example-value" value="${exampleCoordinates.easting}" data-example-value="${exampleCoordinates.easting}" />`),
      field("北坐标", `<input id="manualNorthing" class="example-value" value="${exampleCoordinates.northing}" data-example-value="${exampleCoordinates.northing}" />`),
      field("投影带号", zoneSelectHtml("manualZone", exampleCoordinates.zone)),
      field("半球", selectHtml("manualHemisphere", [["N", "北半球 N"], ["S", "南半球 S"]])),
      field("输出格式", selectHtml("manualOutputFormat", [["DD", "十进制度"], ["DMM", "度分"], ["DMS", "度分秒"]])),
      actionButton("manualConvert", "反算")
    );
  } else {
    form.append(
      field("经纬度值", '<input id="angleValue" class="example-value" value="113°32′29.00″E" data-example-value="113°32′29.00″E" placeholder="113.541389 或 113°32′29.00″E" />'),
      field("坐标类型", selectHtml("angleAxis", [["lon", "经度"], ["lat", "纬度"]])),
      field("目标格式", selectHtml("angleOutputFormat", [["DD", "十进制度"], ["DMM", "度分"], ["DMS", "度分秒"]])),
      actionButton("manualConvert", "转换格式")
    );
  }

  $("manualConvert").addEventListener("click", runManual);
  bindExampleInputs();
  if ($("manualZoneMode")) {
    $("manualZoneMode").addEventListener("change", () => {
      syncManualDetectedProjection();
      runManual();
    });
    ["manualLon", "manualLat"].forEach((id) => {
      $(id).addEventListener("input", () => {
        syncManualDetectedProjection();
        runManual();
      });
    });
    ["manualFixedZone", "manualHemisphere"].forEach((id) => {
      $(id).addEventListener("change", () => {
        $("manualZoneMode").value = "fixed";
        updateManualProjectionLabels();
        runManual();
      });
    });
    syncManualDetectedProjection();
  }
  if ($("manualHemisphere") && state.mode === "utm_to_ll") {
    $("manualHemisphere").value = exampleCoordinates.hemisphere;
  }
  runManual();
}

function bindExampleInputs() {
  $$("#coordinateForm input[data-example-value]").forEach((input) => {
    input.classList.toggle("example-value", input.value === input.dataset.exampleValue);
    input.addEventListener("input", () => {
      input.classList.toggle("example-value", input.value === input.dataset.exampleValue);
    });
  });
}

function syncManualDetectedProjection() {
  const zoneMode = $("manualZoneMode");
  if (!zoneMode) return;
  if (zoneMode.value === "auto") {
    try {
      const lon = parseAngle($("manualLon").value, "lon");
      const lat = parseAngle($("manualLat").value, "lat");
      $("manualFixedZone").value = String(detectUtmZone(lon));
      $("manualHemisphere").value = lat >= 0 ? "N" : "S";
    } catch {
      // Keep the last visible value until the coordinate input is valid again.
    }
  }
  updateManualProjectionLabels();
}

function updateManualProjectionLabels() {
  const zoneMode = $("manualZoneMode");
  if (!zoneMode) return;
  const isAuto = zoneMode.value === "auto";
  const zoneLabel = $("manualFixedZone")?.closest("label");
  const hemisphereLabel = $("manualHemisphere")?.closest("label");
  if (zoneLabel) zoneLabel.firstChild.textContent = isAuto ? "识别投影带" : "投影带号";
  if (hemisphereLabel) hemisphereLabel.firstChild.textContent = isAuto ? "识别半球" : "半球";
  $("manualFixedZone")?.classList.toggle("detected-select", isAuto);
  $("manualHemisphere")?.classList.toggle("detected-select", isAuto);
}

function field(label, html) {
  const wrapper = document.createElement("label");
  wrapper.innerHTML = `${label}${html}`;
  return wrapper;
}

function actionButton(id, label) {
  const wrapper = document.createElement("div");
  wrapper.className = "form-action";
  wrapper.innerHTML = `<button class="primary-button" id="${id}" type="button">${label}</button>`;
  return wrapper;
}

function selectHtml(id, options) {
  return `<select id="${id}">${options.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select>`;
}

function zoneSelectHtml(id, selected) {
  return `<select id="${id}">${Array.from({ length: 60 }, (_, index) => {
    const zone = index + 1;
    return `<option value="${zone}" ${zone === selected ? "selected" : ""}>${zone}</option>`;
  }).join("")}</select>`;
}

function runManual() {
  const result = $("manualResult");
  try {
    if (state.mode === "ll_to_utm") {
      const lon = parseAngle($("manualLon").value, "lon");
      const lat = parseAngle($("manualLat").value, "lat");
      const zoneMode = $("manualZoneMode").value;
      const zone = zoneMode === "fixed" ? Number($("manualFixedZone").value) : undefined;
      const fixedHemisphere = zoneMode === "fixed" ? $("manualHemisphere").value : "auto";
      const hemisphere = fixedHemisphere === "auto" ? undefined : fixedHemisphere;
      const utm = latLonToUtm(lon, lat, { zone, hemisphere });
      const warning =
        utm.zone !== utm.naturalZone
          ? `<br><span class="tag warning">跨带点：自然带 ${utm.naturalZone}，当前按 ${utm.zone}${utm.hemisphere} 输出</span>`
          : "";
      result.innerHTML = `东坐标: <strong>${utm.easting}</strong> 米<br>北坐标: <strong>${utm.northing}</strong> 米<br>带号: <strong>${utm.zone}${utm.hemisphere}</strong>${warning}`;
    } else if (state.mode === "utm_to_ll") {
      const ll = utmToLatLon(
        $("manualEasting").value,
        $("manualNorthing").value,
        $("manualZone").value,
        $("manualHemisphere").value
      );
      const format = $("manualOutputFormat").value;
      result.innerHTML = `
        <div class="result-highlight">
          <span>${formatLabel(format)}输出</span>
          <strong>${formatAngle(ll.longitude, format, "lon")}，${formatAngle(ll.latitude, format, "lat")}</strong>
        </div>
      `;
    } else {
      const axis = $("angleAxis").value;
      const value = parseAngle($("angleValue").value, axis);
      const format = $("angleOutputFormat").value;
      result.innerHTML = `转换结果：<strong>${formatAngle(value, format, axis)}</strong>`;
    }
  } catch (error) {
    result.innerHTML = `<span class="tag error">错误</span> ${error.message}`;
  }
}

async function handleFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  state.file = file;
  state.fileText = "";
  state.workbookMatrix = null;
  $("fileMeta").textContent = `${file.name}，${(file.size / 1024).toFixed(1)} KB`;
  await loadFile(file);
  reparseCurrentFile();
}

async function loadFile(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (["xlsx", "xls"].includes(ext)) {
    if (!window.XLSX) {
      throwVisible("Excel 解析库未加载。请联网打开页面，或改用 CSV/TXT。");
      return;
    }
    const buffer = await file.arrayBuffer();
    const workbook = window.XLSX.read(buffer, { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    state.workbookMatrix = window.XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "" });
    return;
  }

  const encoding = $("encodingSelect").value || "utf-8";
  state.fileText = await file.text().catch(() => readFileAsText(file, encoding));
  if (encoding !== "utf-8") state.fileText = await readFileAsText(file, encoding);
}

function readFileAsText(file, encoding) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsText(file, encoding);
  });
}

function reparseCurrentFile() {
  if (!state.file) return;
  try {
    if (state.workbookMatrix) {
      state.parsed = parseMatrix(state.workbookMatrix, Number($("startRow").value));
    } else {
      state.parsed = parseDelimitedText(state.fileText, collectDelimiterConfig());
    }
    renderPreview();
    renderColumnOptions();
    maybeRecommendZone();
  } catch (error) {
    throwVisible(error.message);
  }
}

function collectDelimiterConfig() {
  return {
    startRow: Number($("startRow").value || 1),
    hasHeader: true,
    delimiters: $$(".delimiter:checked").map((input) => input.value),
    customDelimiter: $("customDelimiter").value,
    quoteChars: $$(".quoteChar:checked").map((input) => input.value),
    trimLeading: $("trimLeading").checked,
    mergeDelimiters: $("mergeDelimiters").checked,
    decimalComma: $("decimalComma").checked
  };
}

function parseMatrix(matrix, startRow) {
  const active = matrix.slice(Math.max(0, startRow - 1)).filter((row) => row.some((cell) => String(cell).trim() !== ""));
  if (!active.length) return { headers: [], rows: [], matrix: [] };
  const width = Math.max(...active.map((row) => row.length));
  const normalized = active.map((row) => Array.from({ length: width }, (_, index) => String(row[index] ?? "").trim()));
  const headers = normalized[0].map((cell, index) => cell || `第 ${index + 1} 列`);
  const dataRows = normalized.slice(1);
  return {
    headers,
    rows: dataRows.map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ""]))),
    matrix: normalized
  };
}

function renderPreview() {
  const table = $("previewTable");
  const { headers, rows } = state.parsed;
  $("previewCount").textContent = `${rows.length} 行`;
  if (!headers.length) {
    table.innerHTML = `<tbody><tr><td>上传文件后显示预览。</td></tr></tbody>`;
    return;
  }
  const previewRows = rows.slice(0, 8);
  table.innerHTML = `
    <thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr></thead>
    <tbody>${previewRows
      .map((row) => `<tr>${headers.map((header) => `<td>${escapeHtml(row[header])}</td>`).join("")}</tr>`)
      .join("")}</tbody>
  `;
}

function renderColumnOptions() {
  const headers = state.parsed.headers;
  syncCoordinateMappingsWithHeaders(headers);
  renderCoordinateMappings();
}

function syncCoordinateMappingsWithHeaders(headers) {
  if (!headers.length) {
    state.coordinateMappings = [emptyCoordinateMapping()];
    state.mappingMode = state.mode;
    return;
  }
  const sameMode = state.mappingMode === state.mode;
  const hasSelection = state.coordinateMappings.some((mapping) =>
    mapping.xColumn || mapping.yColumn || mapping.zoneColumn || mapping.hemisphereColumn
  );
  if (sameMode && hasSelection) {
    state.coordinateMappings = state.coordinateMappings.map((mapping) => ({
      xColumn: headers.includes(mapping.xColumn) ? mapping.xColumn : "",
      yColumn: headers.includes(mapping.yColumn) ? mapping.yColumn : "",
      zoneColumn: headers.includes(mapping.zoneColumn) ? mapping.zoneColumn : "",
      hemisphereColumn: headers.includes(mapping.hemisphereColumn) ? mapping.hemisphereColumn : ""
    }));
    if (!state.coordinateMappings.length) state.coordinateMappings = [emptyCoordinateMapping()];
    state.mappingMode = state.mode;
    return;
  }

  state.coordinateMappings = guessCoordinateMappings(headers);
  state.mappingMode = state.mode;
}

function guessCoordinateMappings(headers) {
  if (state.mode === "utm_to_ll") {
    const xColumns = headers.filter((header) => /(^x\d*$)|east|easting|东坐标/i.test(header));
    const yColumns = headers.filter((header) => /(^y\d*$)|north|northing|北坐标/i.test(header));
    return pairColumnsByKey(xColumns, yColumns, "x", "y").map(({ xColumn, yColumn }) => ({
      xColumn,
      yColumn,
      zoneColumn: "",
      hemisphereColumn: ""
    }));
  }

  const lonColumns = headers.filter((header) => /经度|longitude|lng|lon/i.test(header));
  const latColumns = headers.filter((header) => /纬度|latitude|lat/i.test(header));
  const guessed = pairColumnsByKey(lonColumns, latColumns, "lon", "lat");
  return guessed.length ? guessed : [emptyCoordinateMapping(headers)];
}

function pairColumnsByKey(xColumns, yColumns, xToken, yToken) {
  const usedY = new Set();
  const pairs = [];
  xColumns.forEach((xColumn) => {
    const xKey = normalizeCoordColumnName(xColumn, xToken, yToken);
    const yColumn =
      yColumns.find((candidate) => normalizeCoordColumnName(candidate, xToken, yToken) === xKey && !usedY.has(candidate)) ||
      yColumns.find((candidate) => !usedY.has(candidate));
    if (yColumn) {
      usedY.add(yColumn);
      pairs.push({ xColumn, yColumn, zoneColumn: "", hemisphereColumn: "" });
    }
  });
  return pairs;
}

function emptyCoordinateMapping(headers = []) {
  return { xColumn: headers[0] || "", yColumn: headers[1] || "", zoneColumn: "", hemisphereColumn: "" };
}

function normalizeCoordColumnName(name, xToken = "lon", yToken = "lat") {
  const extra = xToken === "x" ? /east|easting|north|northing|东坐标|北坐标|[xy]/gi : /longitude|lng|lon|latitude|lat|经度|纬度/gi;
  return String(name)
    .toLowerCase()
    .replace(extra, "")
    .replace(/[_\-\s（）()]/g, "");
}

function renderCoordinateMappings() {
  const list = $("coordinateMapList");
  if (!list) return;
  const headers = state.parsed.headers;
  list.innerHTML = state.coordinateMappings
    .map(
      (mapping, index) => `
        <div class="coordinate-map-row ${state.mode === "utm_to_ll" ? "utm-pair" : ""}" data-index="${index}">
          <div class="coordinate-map-index">${index + 1}</div>
          <label>
            ${state.mode === "utm_to_ll" ? "东坐标列" : "经度列"}
            ${columnSelectHtml("xColumn", headers, mapping.xColumn)}
          </label>
          <label>
            ${state.mode === "utm_to_ll" ? "北坐标列" : "纬度列"}
            ${columnSelectHtml("yColumn", headers, mapping.yColumn)}
          </label>
          ${state.mode === "utm_to_ll" ? `
            <label>
              带号来源列
              ${columnSelectHtml("zoneColumn", headers, mapping.zoneColumn, "使用固定值")}
            </label>
            <label>
              半球来源列
              ${columnSelectHtml("hemisphereColumn", headers, mapping.hemisphereColumn, "使用固定值")}
            </label>
          ` : ""}
          <button class="ghost-button remove-coordinate-pair" type="button" ${state.coordinateMappings.length === 1 ? "disabled" : ""}>删除</button>
        </div>
      `
    )
    .join("");
}

function columnSelectHtml(role, headers, selected, blankLabel = "不选择") {
  return `<select data-role="${role}">
    <option value="">${blankLabel}</option>
    ${headers.map((header) => `<option value="${escapeHtml(header)}" ${header === selected ? "selected" : ""}>${escapeHtml(header)}</option>`).join("")}
  </select>`;
}

function addCoordinateMapping() {
  state.coordinateMappings.push(emptyCoordinateMapping());
  renderCoordinateMappings();
}

function updateCoordinateMapping(event) {
  const select = event.target.closest("select[data-role]");
  if (!select) return;
  const row = select.closest(".coordinate-map-row");
  const index = Number(row.dataset.index);
  state.coordinateMappings[index][select.dataset.role] = select.value;
  maybeRecommendZone();
}

function removeCoordinateMapping(event) {
  const button = event.target.closest(".remove-coordinate-pair");
  if (!button || button.disabled) return;
  const row = button.closest(".coordinate-map-row");
  const index = Number(row.dataset.index);
  state.coordinateMappings.splice(index, 1);
  if (!state.coordinateMappings.length) state.coordinateMappings = [emptyCoordinateMapping()];
  renderCoordinateMappings();
}

function updateCoordinateMapCopy() {
  const title = $("coordinateMapTitle");
  const hint = $("coordinateMapHint");
  if (state.mode === "utm_to_ll") {
    title.textContent = "UTM 坐标列组";
    hint.textContent = "可一次反算多组东坐标/北坐标，例如线段起点和终点。";
    return;
  }
  if (state.mode === "angle") {
    title.textContent = "经纬度列组";
    hint.textContent = "可一次转换多组经度/纬度的角度格式。";
    return;
  }
  title.textContent = "经纬度列组";
  hint.textContent = "可一次转换多组经度/纬度，例如线段起点和终点。";
}

function formatLabel(format) {
  return { DD: "十进制度", DMM: "度分", DMS: "度分秒" }[format] ?? format;
}

function fillColumnSelect(id, headers, blankLabel = "") {
  const select = $(id);
  select.innerHTML = "";
  headers.forEach((header) => {
    const option = document.createElement("option");
    option.value = header;
    option.textContent = header || blankLabel;
    select.append(option);
  });
}

function guessColumn(headers, candidates) {
  const normalized = headers.map((header) => [header, String(header).toLowerCase()]);
  return normalized.find(([, lower]) => candidates.some((candidate) => lower.includes(candidate.toLowerCase())))?.[0];
}

function maybeRecommendZone() {
  if (state.mode !== "ll_to_utm" || !state.parsed.rows.length) return;
  const xColumns = state.coordinateMappings.map((mapping) => mapping.xColumn).filter(Boolean);
  const counts = new Map();
  state.parsed.rows.forEach((row) => {
    xColumns.forEach((xColumn) => {
      try {
        const zone = detectUtmZone(parseAngle(row[xColumn], "lon"));
        counts.set(zone, (counts.get(zone) ?? 0) + 1);
      } catch {
        // Ignore bad preview rows while recommending.
      }
    });
  });
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (best) $("fixedZone").value = String(best);
}

function runBatch() {
  if (!state.parsed.rows.length) {
    throwVisible("请先上传并解析文件。");
    return;
  }

  if (state.mode === "angle") {
    state.results = transformAngleRows(state.parsed.rows, state.coordinateMappings.map((mapping) => ({
      lonColumn: mapping.xColumn,
      latColumn: mapping.yColumn
    }))).rows;
  } else {
    state.results = transformRows(state.parsed.rows, {
      direction: state.mode,
      mappings: state.coordinateMappings,
      angleFormat: $("batchAngleFormat").value,
      zoneMode: "fixed",
      fixedZone: Number($("fixedZone").value),
      hemisphereMode: $("fixedHemisphere").value === "auto" ? "auto" : "fixed",
      fixedHemisphere: $("fixedHemisphere").value === "auto" ? undefined : $("fixedHemisphere").value,
      outputAngleFormat: $("batchAngleFormat").value
    }).rows;
  }

  renderResults();
}

function renderResults() {
  const rows = getFilteredResults();
  const table = $("resultTable");
  const all = state.results;
  const success = all.filter((row) => row.status === "成功").length;
  const warning = all.filter((row) => row.zone_warning).length;
  const error = all.filter((row) => row.status === "错误").length;
  $("totalRows").textContent = all.length;
  $("successRows").textContent = success;
  $("warningRows").textContent = warning;
  $("errorRows").textContent = error;
  $("resultSummary").textContent = all.length
    ? `已生成 ${all.length} 行，成功 ${success} 行，跨带提醒 ${warning} 行，错误 ${error} 行。`
    : "转换后会在这里显示状态、跨带提醒和导出字段。";

  if (!rows.length) {
    table.innerHTML = `<tbody><tr><td>暂无结果。</td></tr></tbody>`;
    return;
  }
  const columns = Object.keys(rows[0]);
  table.innerHTML = `
    <thead><tr>${columns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}</tr></thead>
    <tbody>${rows
      .map((row) => `<tr>${columns.map((column) => `<td>${renderCell(column, row[column])}</td>`).join("")}</tr>`)
      .join("")}</tbody>
  `;
}

function getFilteredResults() {
  const filter = $("resultFilter").value;
  if (filter === "success") return state.results.filter((row) => row.status === "成功");
  if (filter === "warning") return state.results.filter((row) => row.zone_warning);
  if (filter === "error") return state.results.filter((row) => row.status === "错误");
  return state.results;
}

function renderCell(column, value) {
  if (column === "status") {
    const cls = value === "成功" ? "success" : "error";
    return `<span class="tag ${cls}">${escapeHtml(value)}</span>`;
  }
  if (column === "zone_warning" && value) return `<span class="tag warning">${escapeHtml(value)}</span>`;
  return escapeHtml(value);
}

function downloadCsv() {
  const rows = getFilteredResults();
  if (!rows.length) return throwVisible("没有可导出的结果。");
  downloadBlob(rowsToCsv(rows), "utm转换结果.csv", "text/csv;charset=utf-8");
}

function downloadXlsx() {
  const rows = getFilteredResults();
  if (!rows.length) return throwVisible("没有可导出的结果。");
  if (!window.XLSX) {
    throwVisible("Excel 导出库未加载，已自动改为 CSV 导出。");
    downloadCsv();
    return;
  }
  const worksheet = window.XLSX.utils.aoa_to_sheet(rowsToWorkbookData(rows));
  const workbook = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(workbook, worksheet, "转换结果");
  window.XLSX.writeFile(workbook, "utm转换结果.xlsx");
}

function downloadBlob(content, fileName, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function copyManualResult() {
  const text = $("manualResult").innerText;
  await navigator.clipboard?.writeText(text);
}

function throwVisible(message) {
  $("fileMeta").innerHTML = `<span class="tag error">错误</span> ${escapeHtml(message)}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

init();
