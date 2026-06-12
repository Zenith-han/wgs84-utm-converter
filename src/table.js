const DELIMITER_MAP = {
  tab: "\t",
  comma: ",",
  semicolon: ";",
  space: " "
};

export function getDelimiterChars(config) {
  const chars = (config.delimiters ?? [])
    .map((delimiter) => DELIMITER_MAP[delimiter])
    .filter(Boolean);
  if (config.customDelimiter) chars.push(config.customDelimiter);
  return [...new Set(chars)];
}

export function parseDelimitedText(text, config = {}) {
  const lines = String(text ?? "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const startIndex = Math.max(0, Number(config.startRow || 1) - 1);
  const activeLines = lines.slice(startIndex).filter((line) => line.trim() !== "");
  const delimiters = getDelimiterChars(config);
  if (delimiters.length === 0) throw new Error("请至少选择一个分隔符");

  const matrix = activeLines.map((line) => parseLine(line, delimiters, config));
  if (matrix.length === 0) return { headers: [], rows: [], matrix: [] };

  const headers = config.hasHeader
    ? matrix[0].map((header, index) => header || `第 ${index + 1} 列`)
    : matrix[0].map((_, index) => `第 ${index + 1} 列`);
  const dataRows = config.hasHeader ? matrix.slice(1) : matrix;
  const rows = dataRows.map((cells) =>
    Object.fromEntries(headers.map((header, index) => [header, normalizeCell(cells[index] ?? "", config)]))
  );

  return { headers, rows, matrix };
}

export function parseLine(line, delimiters, config = {}) {
  const quoteChars = config.quoteChars?.length ? config.quoteChars : ['"'];
  const cells = [];
  let current = "";
  let quote = null;
  let index = 0;
  let source = config.trimLeading ? line.trimStart() : line;

  while (index < source.length) {
    const char = source[index];
    if (quote) {
      if (char === quote) {
        if (source[index + 1] === quote) {
          current += char;
          index += 2;
          continue;
        }
        quote = null;
      } else {
        current += char;
      }
      index += 1;
      continue;
    }

    if (quoteChars.includes(char)) {
      quote = char;
      index += 1;
      continue;
    }

    if (delimiters.includes(char)) {
      cells.push(normalizeCell(current, config));
      current = "";
      index += 1;
      if (config.mergeDelimiters) {
        while (delimiters.includes(source[index])) index += 1;
      }
      continue;
    }

    current += char;
    index += 1;
  }

  cells.push(normalizeCell(current, config));
  return cells;
}

function normalizeCell(value, config) {
  const trimmed = String(value ?? "").trim();
  if (!config.decimalComma) return trimmed;
  return /^[-+]?\d+,\d+$/.test(trimmed) ? trimmed.replace(",", ".") : trimmed;
}

export function rowsToCsv(rows, columns) {
  if (!rows.length) return "\uFEFF";
  const headers = columns?.length ? columns : Object.keys(rows[0]);
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => headers.map((header) => escapeCsvCell(row[header] ?? "")).join(","))
  ];
  return `\uFEFF${lines.join("\n")}`;
}

function escapeCsvCell(value) {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function rowsToWorkbookData(rows) {
  if (!rows.length) return [[]];
  const headers = Object.keys(rows[0]);
  return [headers, ...rows.map((row) => headers.map((header) => row[header] ?? ""))];
}
