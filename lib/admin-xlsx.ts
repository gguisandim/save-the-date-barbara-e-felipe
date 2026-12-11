import { deflateRawSync } from "node:zlib";
import type { AdminInvitation } from "./invitations-repository.ts";
import { invitationExportRows } from "./admin-csv.ts";

// Minimal OOXML ZIP writer: all cells are explicit text, never formulas.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  return c >>> 0;
});
function crc32(data: Buffer) {
  let c = 0xffffffff;
  for (const b of data) c = (c >>> 8) ^ crcTable[(c ^ b) & 255];
  return (c ^ 0xffffffff) >>> 0;
}
function zip(entries: Record<string, string>) {
  const parts: Buffer[] = [], directory: Buffer[] = [];
  let offset = 0, directorySize = 0;
  for (const [name, content] of Object.entries(entries)) {
    const filename = Buffer.from(name), raw = Buffer.from(content), data = deflateRawSync(raw);
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(33, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(filename.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
    central.writeUInt16LE(33, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(filename.length, 28); central.writeUInt32LE(offset, 42);
    parts.push(local, filename, data); directory.push(central, filename);
    offset += local.length + filename.length + data.length; directorySize += central.length + filename.length;
  }
  const end = Buffer.alloc(22), count = Object.keys(entries).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(directorySize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...directory, end]);
}
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
function xmlText(value: string) {
  return value.replace(/_x[0-9a-fA-F]{4}_/g, v => '_x005F_' + v.slice(1))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDFFF]/gu, '\uFFFD')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
export type WorkbookSheet = { name: string; values: (string | number)[][]; widths: number[]; filter?: boolean; wrapColumns?: number[] };
function columnName(index: number) {
  let result = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) result = String.fromCharCode(65 + (n - 1) % 26) + result;
  return result;
}
function worksheet({ values, widths, filter = true, wrapColumns = [] }: WorkbookSheet) {
  const last = `${columnName(values[0].length - 1)}${values.length}`;
  const sheetRows = values.map((row, i) => {
    const lines = i === 0 ? 1 : Math.max(1, ...wrapColumns.map(j => String(row[j] ?? "").split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / Math.max(1, (widths[j] ?? 24) * 0.85))), 0)));
    const height = i === 0 ? ' ht="23" customHeight="1"' : lines > 1 ? ` ht="${Math.min(409, 16 * lines + 4)}" customHeight="1"` : '';
    return `<row r="${i+1}"${height}>${row.map((v,j) => {
    const address = `${columnName(j)}${i+1}`;
    if (typeof v === "number" && Number.isFinite(v)) return `<c r="${address}" s="2" t="n"><v>${v}</v></c>`;
    return `<c r="${address}" t="inlineStr"${i === 0 ? ' s="1"' : wrapColumns.includes(j) ? ' s="3"' : ' s="0"'}><is><t xml:space="preserve">${xmlText(String(v))}</t></is></c>`;
  }).join('')}</row>`;
  }).join('');
  const cols = widths.map((w,i) => `<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('');
  return declaration + `<worksheet xmlns="${ns}"><dimension ref="A1:${last}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/><cols>${cols}</cols><sheetData>${sheetRows}</sheetData>${filter ? `<autoFilter ref="A1:${last}"/>` : ''}</worksheet>`;
}
export function writeWorkbook(sheets: WorkbookSheet[]) {
  const overrides = sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('');
  const sheetList = sheets.map((s,i) => `<sheet name="${xmlText(s.name).replaceAll('"', '&quot;')}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('');
  const sheetRels = sheets.map((_,i) => `<Relationship Id="rId${i+1}" Type="${rel}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('');
  const entries: Record<string,string> = {
    '[Content_Types].xml': declaration + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${overrides}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': declaration + `<Relationships xmlns="${pkg}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': declaration + `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${sheetList}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': declaration + `<Relationships xmlns="${pkg}">${sheetRels}<Relationship Id="rId${sheets.length+1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': declaration + `<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF254B53"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  sheets.forEach((s,i) => { entries[`xl/worksheets/sheet${i+1}.xml`] = worksheet(s); });
  return zip(entries);
}
export function invitationXlsx(rows: AdminInvitation[]) {
  return writeWorkbook([{name:"Convidados", values:invitationExportRows(rows), widths:[34,21,26,42,16,30,24,25,24]}]);
}
