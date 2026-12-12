// Đọc ghi CSV dùng chung cho các file chấm tay (rà soát câu sinh, đánh giá lời giải thích)
const escapeCell = (value: string) =>
  /[",\n\r;]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

// Thêm BOM để Excel đọc đúng tiếng Việt
export function toCsv(rows: Record<string, string>[], columns: readonly string[]) {
  const lines = [columns.join(',')];
  for (const row of rows) {
    lines.push(columns.map((column) => escapeCell(row[column] ?? '')).join(','));
  }
  return `﻿${lines.join('\r\n')}\r\n`;
}

// Excel theo vùng Việt Nam có thể lưu bằng dấu chấm phẩy nên dò dấu phân cách từ dòng tiêu đề
export function parseCsv(input: string) {
  const text = input.replace(/^﻿/, '');
  const delimiter = text.split(/\r?\n/, 1)[0].includes(';') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"') {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((cells) => cells.some((value) => value.trim()));
}
