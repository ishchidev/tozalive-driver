// Svod (nazorat pushlari hisoboti) → Excel va PDF fayl.
// Raqamlar va jadvallar backenddan tayyor keladi (GET /schedule/monitor/digest-report),
// web admin ham xuddi shu `tables` dan fayl yasaydi — fayl, Telegram xabari va
// AI javobi bir-biridan farq qilmaydi. Bu yerda faqat joylashtiriladi:
//  - Excel: birinchi varaqda ko'rsatkichlar, har jadval — alohida varaq;
//  - PDF: sarlavha, ko'rsatkichlar va hamma jadvallar.
// Telefonda fayl "Ulashish" oynasi orqali Telegram va boshqa ilovalarga ketadi,
// web'da yuklab olinadi (Excel) yoki chop etish oynasi ochiladi (PDF).
import { Platform } from 'react-native';
import { zipSync, strToU8 } from 'fflate';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import type { DigestReport } from '@/api/admin';

type Cell = string | number | null;
type Sheet = { name: string; columns: string[]; rows: Cell[][] };

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const dmy = (d: string) => d.split('-').reverse().join('.');

const xml = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // XML 1.0 da ruxsat etilmagan boshqaruv belgilari.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

/** Ustun harfi: 0 → A, 26 → AA. */
function colName(i: number): string {
  let n = i + 1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** Excel varaq nomi: 31 belgigacha, []:*?/\ siz, takrorlanmas. */
function sheetName(raw: string, used: Set<string>): string {
  const base = (raw.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim() || 'Varaq').slice(0, 31);
  let name = base;
  for (let i = 2; used.has(name.toLowerCase()); i += 1) name = `${base.slice(0, 31 - String(i).length - 1)} ${i}`;
  used.add(name.toLowerCase());
  return name;
}

/** "1 234" yoki "89%" emas — faqat toza son raqam bo'lib yoziladi. */
const asNumber = (v: Cell): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : null;

function sheetXml(sheet: Sheet): string {
  const all: Cell[][] = [sheet.columns, ...sheet.rows];
  const widths = sheet.columns.map((_, c) =>
    Math.min(60, Math.max(8, ...all.map((r) => String(r[c] ?? '').length + 2))),
  );
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const rows = all
    .map((r, ri) => {
      const cells = r
        .map((v, ci) => {
          const ref = `${colName(ci)}${ri + 1}`;
          const style = ri === 0 ? ' s="1"' : '';
          const num = ri === 0 ? null : asNumber(v);
          if (num !== null) return `<c r="${ref}"${style}><v>${num}</v></c>`;
          const text = v == null || v === '' ? '—' : String(v);
          return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
        })
        .join('');
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join('');
  // Sarlavha qatori qotirilgan: pastga aylantirganda ustun nomlari ko'rinib turadi.
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>`
  );
}

function reportSheets(r: DigestReport, tuman: string): Sheet[] {
  const head: Sheet = {
    name: 'Ko‘rsatkichlar',
    columns: ['Ko‘rsatkich', 'Qiymat'],
    rows: [
      ['Hisobot', r.title],
      ['Sana', dmy(r.date)],
      ['Holat', r.at],
      ['Hudud', tuman || 'Viloyat'],
      ...r.kpis.map((k): Cell[] => [k.label, k.value]),
    ],
  };
  return [head, ...r.tables.map((tb) => ({ name: tb.title, columns: tb.columns, rows: tb.rows }))];
}

/** Haqiqiy .xlsx (Office Open XML zip) — Excel, Google Sheets, telefon ilovalari ochadi. */
export function buildXlsx(r: DigestReport, tuman: string): Uint8Array {
  const used = new Set<string>();
  const sheets = reportSheets(r, tuman).map((s) => ({ ...s, name: sheetName(s.name, used) }));
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets
          .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
          .join('') +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    ),
    'xl/workbook.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        '</sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets
          .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
          .join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>',
    ),
    // 0 — oddiy, 1 — qalin sarlavha och yashil fonda.
    'xl/styles.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFDDEFE3"/><bgColor indexed="64"/></patternFill></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>' +
        '</styleSheet>',
    ),
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s));
  });
  return zipSync(files, { level: 6 });
}

/** PDF uchun HTML: A4, sarlavha, ko'rsatkichlar, har jadval o'z sarlavhasi bilan. */
export function buildReportHtml(r: DigestReport, tuman: string): string {
  const esc = (v: Cell) => xml(v == null || v === '' ? '—' : String(v));
  const kpis = r.kpis.map((k) => `<div class="kpi"><b>${esc(k.value)}</b><span>${esc(k.label)}</span></div>`).join('');
  const tables = r.tables
    .map(
      (tb) =>
        `<h2>${esc(tb.title)}</h2><table><thead><tr>${tb.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>` +
        tb.rows
          .map((row) => `<tr>${row.map((v) => `<td class="${asNumber(v) !== null ? 'n' : ''}">${esc(v)}</td>`).join('')}</tr>`)
          .join('') +
        '</tbody></table>',
    )
    .join('');
  // Jadval bo'lmasa — Telegram matni (bo'limlari bilan) o'zi chiqadi.
  const text = r.tables.length
    ? ''
    : [r.summary, ...r.sections.map((s) => s.text)].filter(Boolean).map((p) => `<pre>${xml(p)}</pre>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(r.title)}</title><style>
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; }
body { font-family: -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #10231B; font-size: 11px; margin: 0; }
header { border-bottom: 4px solid #C6F432; padding-bottom: 8px; margin-bottom: 12px; }
header h1 { font-size: 18px; margin: 0 0 2px; color: #0E3B2C; }
header p { margin: 0; color: #4A5C54; font-size: 12px; }
.kpis { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
.kpi { border: 1px solid #D5E0DA; border-radius: 6px; padding: 6px 9px; min-width: 23%; flex-grow: 1; }
.kpi b { display: block; font-size: 16px; color: #0E3B2C; }
.kpi span { color: #4A5C54; font-size: 10px; }
h2 { font-size: 13px; margin: 16px 0 6px; color: #0E3B2C; }
table { width: 100%; border-collapse: collapse; page-break-inside: auto; }
tr { page-break-inside: avoid; }
th { background: #DDEFE3; text-align: left; font-weight: 700; }
th, td { border: 1px solid #D5E0DA; padding: 4px 6px; vertical-align: top; }
td.n { text-align: right; font-variant-numeric: tabular-nums; }
pre { white-space: pre-wrap; font-family: inherit; font-size: 11px; line-height: 1.45; border: 1px solid #D5E0DA; border-radius: 6px; padding: 8px; }
footer { margin-top: 16px; color: #7A8B83; font-size: 9px; }
</style></head><body>
<header><h1>${esc(r.title)}</h1><p>${esc(tuman || 'Viloyat bo‘yicha')} · ${esc(dmy(r.date))} · ${esc(r.at)}</p></header>
<div class="kpis">${kpis}</div>${tables}${text}
<footer>Tozalive · ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))}</footer>
</body></html>`;
}

export function reportFileName(r: DigestReport, tuman: string, ext: 'xlsx' | 'pdf'): string {
  const area = (tuman || 'viloyat').replace(/[^\p{L}\p{N}]+/gu, '-');
  return `svod_${r.kind}_${r.date}_${area}.${ext}`;
}

/** Telefonda: fayl kesh papkaga yoziladi va "Ulashish" oynasi ochiladi. */
async function shareFile(name: string, bytes: Uint8Array, mimeType: string, uti: string): Promise<void> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  await file.write(bytes);
  await Sharing.shareAsync(file.uri, { mimeType, UTI: uti, dialogTitle: name });
}

export async function exportXlsx(r: DigestReport, tuman: string): Promise<void> {
  const bytes = buildXlsx(r, tuman);
  const name = reportFileName(r, tuman, 'xlsx');
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: XLSX_MIME }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return;
  }
  await shareFile(name, bytes, XLSX_MIME, 'org.openxmlformats.spreadsheetml.sheet');
}

export async function exportPdf(r: DigestReport, tuman: string): Promise<void> {
  const html = buildReportHtml(r, tuman);
  if (Platform.OS === 'web') {
    // Brauzerning chop etish oynasi — "PDF sifatida saqlash" shu yerda.
    await Print.printAsync({ html });
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  // Fayl nomi tushunarli bo'lsin (Telegram'da shunday ko'rinadi).
  const named = new File(Paths.cache, reportFileName(r, tuman, 'pdf'));
  if (named.exists) named.delete();
  new File(uri).move(named);
  await Sharing.shareAsync(named.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: named.name });
}
