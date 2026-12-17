/** Lectura y escritura de CSV compatibles con Excel en español (separador `;`, coma decimal, BOM). */

const escapeCell = (value: string) => /[";\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

export const toCsv = (rows: string[][]) => `\ufeff${rows.map(row => row.map(escapeCell).join(';')).join('\r\n')}`;

export function downloadText(content: string, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  Object.assign(document.createElement('a'), { href: url, download: fileName }).click();
  URL.revokeObjectURL(url);
}

export const downloadCsv = (rows: string[][], fileName: string) => downloadText(toCsv(rows), fileName, 'text/csv;charset=utf-8');

/** Separador más usado en la primera línea: `;` (Excel en español), tabulador o `,`. */
function detectSeparator(text: string) {
  const header = text.split(/\r?\n/, 1)[0];
  return [';', '\t', ','].sort((a, b) => header.split(b).length - header.split(a).length)[0];
}

/** Filas de un CSV, respetando comillas. Omite las filas vacías y conserva el número de línea. */
export function parseCsv(source: string): { line: number; cells: string[] }[] {
  const text = source.replace(/^\ufeff/, '');
  const separator = detectSeparator(text);
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = []; let cell = ''; let quoted = false; let line = 1; let start = 1;
  const endRow = () => {
    cells.push(cell.trim());
    if (cells.some(Boolean)) rows.push({ line: start, cells });
    cells = []; cell = '';
  };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\n') line += 1;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') { cell += '"'; index += 1; } else quoted = false;
    } else if (char === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (char === separator) { cells.push(cell.trim()); cell = ''; }
    else if (char === '\n') { endRow(); start = line; }
    else if (char !== '\r') cell += char;
  }
  endRow();
  return rows;
}

/** Excel guarda CSV en UTF-8 o en la codificación de Windows; se prueban en ese orden. */
export function decodeText(buffer: ArrayBuffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { return new TextDecoder('windows-1252').decode(buffer); }
}
