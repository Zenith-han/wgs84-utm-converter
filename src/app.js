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
  angleMappings: [{ lonColumn: "", latColumn: "" }],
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
  $("xColumn").addEventListener("change", maybeRecommendZone);
  $("yColumn").addEventListener("change", maybeRecommendZone);
  $("addAnglePair").addEventListener("click", addAngleMapping);
  $("angleMapList").addEventListener("change", updateAngleMapping);
  $("angleMapList").addEventListener("click", removeAngleMapping);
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
    if (zone === 51) option.selected = true;
    fixedZone.append(option);
  }
}

function renderMode() {
  $$(".mode-tab").forEach((button) => button.classList.toggle("active", button.dataset.mode === state.mode));
  $("pageTitle").textContent = modeCopy[state.mode].title;
  $("pageSubtitle").textContent = modeCopy[state.mode].subtitle;
  renderCoordinateForm();

  const isUtmToLl = state.mode === "utm_to_ll";
  $$(".utm-only").forEach((element) => element.classList.toggle("hidden", !isUtmToLl));
  $("batchAngleFormat").closest("label").classList.toggle("hidden", isUtmToLl);
  document.querySelector(".column-map").classList.toggle("hidden", state.mode === "angle");
  $("angleMapPanel").classList.toggle("hidden", state.mode !== "angle");
  $("projectionOptions").classList.toggle("angle-actions", state.mode === "angle");
  $("fixedZone").closest("label").classList.toggle("hidden", state.mode === "angle");
  $("fixedHemisphere").closest("label").classList.toggle("hidden", state.mode === "angle");
  $("runBatch").textContent = state.mode === "angle" ? "开始格式转换" : "开始批量转换";
  updateColumnLabels();
  renderAngleMappings();
}

function renderCoordinateForm() {
  const form = $("coordinateForm");
  form.innerHTML = "";

  if (state.mode === "ll_to_utm") {
    form.append(
      field("经度", '<input id="manualLon" value="121" placeholder="121 或 121°30′00″E" />'),
      field("纬度", '<input id="manualLat" value="31" placeholder="31 或 31°15′00″N" />'),
      field("输入格式", selectHtml("manualAngleFormat", [["DD", "十进制度"], ["DMM", "度分"], ["DMS", "度分秒"]])),
      field("带号策略", selectHtml("manualZoneMode", [["auto", "自动识别"], ["fixed", "固定投影带"]])),
      field("固定投影带", zoneSelectHtml("manualFixedZone", 51)),
      field("半球", selectHtml("manualHemisphere", [["auto", "自动"], ["N", "北半球 N"], ["S", "南半球 S"]])),
      actionButton("manualConvert", "转换")
    );
  } else if (state.mode === "utm_to_ll") {
    form.append(
      field("东坐标", '<input id="manualEasting" value="309049.536" />'),
      field("北坐标", '<input id="manualNorthing" value="3431318.844" />'),
      field("投影带号", zoneSelectHtml("manualZone", 51)),
      field("半球", selectHtml("manualHemisphere", [["N", "北半球 N"], ["S", "南半球 S"]])),
      field("输出格式", selectHtml("manualOutputFormat", [["DD", "十进制度"], ["DMM", "度分"], ["DMS", "度分秒"]])),
      actionButton("manualConvert", "反算")
    );
  } else {
    form.append(
      field("经纬度值", '<input id="angleValue" value="121°30′00″E" placeholder="121.5 或 121°30′00″E" />'),
      field("坐标类型", selectHtml("angleAxis", [["lon", "经度"], ["lat", "纬度"]])),
      field("目标格式", selectHtml("angleOutputFormat", [["DD", "十进制度"], ["DMM", "度分"], ["DMS", "度分秒"]])),
      actionButton("manualConvert", "转换格式")
    );
  }

  $("manualConvert").addEventListener("click", runManual);
  runManual();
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
      const fixedHemisphere = $("manualHemisphere").value;
      const zone = zoneMode === "fixed" ? Number($("manualFixedZone").value) : undefined;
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
      result.innerHTML = `十进制度: <strong>${value.toFixed(8)}°</strong><br>目标格式: <strong>${formatAngle(value, format, axis)}</strong>`;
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
  updateColumnLabels();
  fillColumnSelect("xColumn", headers);
  fillColumnSelect("yColumn", headers);
  fillColumnSelect("zoneColumn", ["", ...headers], "使用固定值");
  fillColumnSelect("hemisphereColumn", ["", ...headers], "使用固定值");

  if (state.mode === "angle") {
    syncAngleMappingsWithHeaders(headers);
    renderAngleMappings();
    return;
  }

  const xGuess = guessColumn(headers, state.mode === "utm_to_ll" ? ["east", "easting", "x"] : ["lon", "lng", "longitude", "经度", "x"]);
  const yGuess = guessColumn(headers, state.mode === "utm_to_ll" ? ["north", "northing", "y"] : ["lat", "latitude", "纬度", "y"]);
  if (xGuess) $("xColumn").value = xGuess;
  if (yGuess) $("yColumn").value = yGuess;
}

function syncAngleMappingsWithHeaders(headers) {
  if (!headers.length) {
    state.angleMappings = [{ lonColumn: "", latColumn: "" }];
    return;
  }
  const hasSelection = state.angleMappings.some((mapping) => mapping.lonColumn || mapping.latColumn);
  if (hasSelection) {
    state.angleMappings = state.angleMappings.map((mapping) => ({
      lonColumn: headers.includes(mapping.lonColumn) ? mapping.lonColumn : "",
      latColumn: headers.includes(mapping.latColumn) ? mapping.latColumn : ""
    }));
    if (!state.angleMappings.length) state.angleMappings = [{ lonColumn: "", latColumn: "" }];
    return;
  }

  const lonColumns = headers.filter((header) => /经度|longitude|lng|lon/i.test(header));
  const latColumns = headers.filter((header) => /纬度|latitude|lat/i.test(header));
  const guessed = [];
  lonColumns.forEach((lonColumn) => {
    const lonKey = normalizeCoordColumnName(lonColumn);
    const latColumn =
      latColumns.find((candidate) => normalizeCoordColumnName(candidate) === lonKey) ||
      latColumns.find((candidate) => candidate !== lonColumn);
    if (latColumn && !guessed.some((mapping) => mapping.latColumn === latColumn)) {
      guessed.push({ lonColumn, latColumn });
    }
  });
  state.angleMappings = guessed.length ? guessed : [{ lonColumn: lonColumns[0] || "", latColumn: latColumns[0] || "" }];
}

function normalizeCoordColumnName(name) {
  return String(name)
    .toLowerCase()
    .replace(/longitude|lng|lon|latitude|lat|经度|纬度/g, "")
    .replace(/[_\-\s（）()]/g, "");
}

function renderAngleMappings() {
  const list = $("angleMapList");
  if (!list) return;
  const headers = state.parsed.headers;
  list.innerHTML = state.angleMappings
    .map(
      (mapping, index) => `
        <div class="angle-map-row" data-index="${index}">
          <div class="angle-map-index">${index + 1}</div>
          <label>
            经度列
            ${columnSelectHtml("lonColumn", headers, mapping.lonColumn)}
          </label>
          <label>
            纬度列
            ${columnSelectHtml("latColumn", headers, mapping.latColumn)}
          </label>
          <button class="ghost-button remove-angle-pair" type="button" ${state.angleMappings.length === 1 ? "disabled" : ""}>删除</button>
        </div>
      `
    )
    .join("");
}

function columnSelectHtml(role, headers, selected) {
  return `<select data-role="${role}">
    <option value="">不选择</option>
    ${headers.map((header) => `<option value="${escapeHtml(header)}" ${header === selected ? "selected" : ""}>${escapeHtml(header)}</option>`).join("")}
  </select>`;
}

function addAngleMapping() {
  state.angleMappings.push({ lonColumn: "", latColumn: "" });
  renderAngleMappings();
}

function updateAngleMapping(event) {
  const select = event.target.closest("select[data-role]");
  if (!select) return;
  const row = select.closest(".angle-map-row");
  const index = Number(row.dataset.index);
  state.angleMappings[index][select.dataset.role] = select.value;
}

function removeAngleMapping(event) {
  const button = event.target.closest(".remove-angle-pair");
  if (!button || button.disabled) return;
  const row = button.closest(".angle-map-row");
  const index = Number(row.dataset.index);
  state.angleMappings.splice(index, 1);
  if (!state.angleMappings.length) state.angleMappings = [{ lonColumn: "", latColumn: "" }];
  renderAngleMappings();
}

function updateColumnLabels() {
  const xLabel = $("xColumnLabel");
  const yLabel = $("yColumnLabel");
  if (!xLabel || !yLabel) return;
  if (state.mode === "utm_to_ll") {
    xLabel.textContent = "东坐标列";
    yLabel.textContent = "北坐标列";
    return;
  }
  if (state.mode === "angle") {
    xLabel.textContent = "角度值列";
    yLabel.textContent = "辅助列（可不选）";
    return;
  }
  xLabel.textContent = "经度列";
  yLabel.textContent = "纬度列";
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
  const xColumn = $("xColumn").value;
  const counts = new Map();
  state.parsed.rows.forEach((row) => {
    try {
      const zone = detectUtmZone(parseAngle(row[xColumn], "lon"));
      counts.set(zone, (counts.get(zone) ?? 0) + 1);
    } catch {
      // Ignore bad preview rows while recommending.
    }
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
    state.results = transformAngleRows(state.parsed.rows, state.angleMappings).rows;
  } else {
    state.results = transformRows(state.parsed.rows, {
      direction: state.mode,
      xColumn: $("xColumn").value,
      yColumn: $("yColumn").value,
      angleFormat: $("batchAngleFormat").value,
      zoneMode: "fixed",
      fixedZone: Number($("fixedZone").value),
      hemisphereMode: $("fixedHemisphere").value === "auto" ? "auto" : "fixed",
      fixedHemisphere: $("fixedHemisphere").value === "auto" ? undefined : $("fixedHemisphere").value,
      zoneColumn: $("zoneColumn").value,
      hemisphereColumn: $("hemisphereColumn").value,
      outputAngleFormat: "DD"
    }).rows;
  }

  renderResults();
}

function convertAngleRow(row, index, axis) {
  try {
    const value = parseAngle(row[$("xColumn").value], axis);
    return {
      ...row,
      source_row: index + 1,
      angle_dd: value,
      angle_dmm: formatAngle(value, "DMM", axis),
      angle_dms: formatAngle(value, "DMS", axis),
      status: "成功",
      message: ""
    };
  } catch (error) {
    return { ...row, source_row: index + 1, status: "错误", message: error.message };
  }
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
