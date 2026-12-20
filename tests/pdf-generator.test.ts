// AF-03: the PDF export must keep the activity text intact (AF-PED-04 / AF-PROD-01D).
// Generates real PDFs with the project's jsPDF in a child process (doc.save writes into an
// isolated temporary cwd), reads the text operators actually drawn on each page and compares the
// body, in order, with expectations written from the synthetic fixtures.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { jsPDF } from 'jspdf';
import type { GeneratedPedagogy } from '../src/types';
import { aiMaterialNotice, markdownWithNotice, plainTextWithNotice } from '../src/utils/aiNotice';
import { translations } from '../src/utils/translations';

const here = dirname(fileURLToPath(import.meta.url));
const generatorUrl = pathToFileURL(join(here, '..', 'src', 'utils', 'pdfGenerator.ts')).href;
const tsxUrl = import.meta.resolve('tsx');
const workRoot = mkdtempSync(join(tmpdir(), 'af03-pdf-'));
after(() => rmSync(workRoot, { recursive: true, force: true }));

const PT_NOTICE =
  'Material gerado por inteligência artificial. Revise a exatidão histórica, as fontes e a adequação pedagógica antes de usar com estudantes.';
const LONGO =
  'Use os mapas para comparar as rotas comerciais da costa oriental da África antes e depois da chegada dos portugueses, por volta de 1500';
const CURTO = 'Por volta de 1500';

function resourceWith(content: string): GeneratedPedagogy {
  return {
    id: 'af03',
    format: 'activity',
    pointId: 'p-af03',
    pointName: 'África',
    title: 'Aula',
    createdAt: '20/12/2026',
    language: 'pt',
    content
  };
}

// ---- PDF generation through the real export function -------------------------------------
let caseCounter = 0;
function exportPdf(resource: GeneratedPedagogy, gradeLevel?: string): Buffer {
  const cwd = join(workRoot, `case-${++caseCounter}`);
  mkdirSync(cwd);
  const args = gradeLevel === undefined ? [resource] : [resource, gradeLevel];
  const script =
    `const m = await import(${JSON.stringify(generatorUrl)});` +
    `m.generatePedagogyPDF(...JSON.parse(process.env.AF03_ARGS));`;
  const env: NodeJS.ProcessEnv = { ...process.env, AF03_ARGS: JSON.stringify(args) };
  delete env.NODE_OPTIONS;
  const run = spawnSync(process.execPath, ['--import', tsxUrl, '--input-type=module', '-e', script], {
    cwd,
    env,
    encoding: 'utf8',
    timeout: 60_000
  });
  assert.equal(run.status, 0, `generator child failed: ${run.error ?? ''} ${run.stderr}`);
  const files = readdirSync(cwd);
  assert.deepEqual(files, ['ancient_africa_pedagogy_aula.pdf'], 'exactly one PDF saved with the usual name');
  const pdf = readFileSync(join(cwd, files[0]));
  assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-', 'valid PDF header');
  assert.ok(pdf.subarray(-6).toString('latin1').includes('%%EOF'), 'complete PDF');
  return pdf;
}

// ---- Focal reader for the uncompressed PDFs jsPDF writes (tests only) ---------------------
interface PdfText { page: number; font: string; size: number; x: number; y: number; text: string; }

const CP1252: Record<number, string> = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡', 0x88: 'ˆ', 0x89: '‰',
  0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž', 0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•',
  0x96: '–', 0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ', 0x9e: 'ž', 0x9f: 'Ÿ'
};
const ESCAPES: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, '(': 40, ')': 41, '\\': 92 };

function readPdfText(pdf: Buffer): { pages: number; items: PdfText[] } {
  const src = pdf.toString('latin1');
  if (/\/Filter/.test(src)) throw new Error('unsupported PDF: filtered (compressed) streams');
  const objects = new Map<number, string>();
  for (const m of src.matchAll(/(\d+) 0 obj\s*([\s\S]*?)endobj/g)) objects.set(Number(m[1]), m[2]);
  const fontDict = src.match(/\/Font\s*<<([\s\S]*?)>>/);
  if (!fontDict) throw new Error('unsupported PDF: no font resources');
  const fonts = new Map<string, string>();
  for (const m of fontDict[1].matchAll(/\/(F\d+)\s+(\d+) 0 R/g)) {
    const base = objects.get(Number(m[2]))?.match(/\/BaseFont\s*\/([^\s/<>]+)/);
    if (!base) throw new Error(`unsupported PDF: font ${m[1]} without BaseFont`);
    fonts.set(m[1], base[1]);
  }
  const pagesObj = [...objects.values()].find((body) => /\/Type\s*\/Pages\b/.test(body));
  const kidsList = pagesObj?.match(/\/Kids\s*\[([^\]]*)\]/);
  if (!kidsList) throw new Error('unsupported PDF: no page tree');
  const kids = [...kidsList[1].matchAll(/(\d+) 0 R/g)].map((m) => Number(m[1]));
  const items: PdfText[] = [];
  kids.forEach((num, index) => {
    const contents = objects.get(num)?.match(/\/Contents\s+(\d+) 0 R/);
    const stream = contents && objects.get(Number(contents[1]))?.match(/stream\r?\n([\s\S]*?)\r?\nendstream/);
    if (!stream) throw new Error(`unsupported PDF: page ${index + 1} without a single content stream`);
    parseContent(stream[1], index + 1, fonts, items);
  });
  return { pages: kids.length, items };
}

function parseContent(stream: string, page: number, fonts: Map<string, string>, out: PdfText[]) {
  type Operand = number | string | { str: string };
  const operands: Operand[] = [];
  let font = '';
  let size = 0;
  let inText = false;
  let tx = 0;
  let ty = 0;
  let i = 0;
  while (i < stream.length) {
    const ch = stream[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '(') {
      const bytes: number[] = [];
      let depth = 1;
      let j = i + 1;
      while (j < stream.length) {
        const c = stream[j];
        if (c === '\\') {
          const n = stream[j + 1];
          if (/[0-7]/.test(n)) {
            let k = j + 1;
            let oct = '';
            while (k < j + 4 && /[0-7]/.test(stream[k])) oct += stream[k++];
            bytes.push(parseInt(oct, 8) & 0xff);
            j = k;
          } else if (n in ESCAPES) {
            bytes.push(ESCAPES[n]);
            j += 2;
          } else if (n === '\r' || n === '\n') {
            j += n === '\r' && stream[j + 2] === '\n' ? 3 : 2;
          } else {
            bytes.push(n.charCodeAt(0));
            j += 2;
          }
          continue;
        }
        if (c === '(') depth++;
        if (c === ')' && --depth === 0) break;
        bytes.push(c.charCodeAt(0));
        j++;
      }
      if (depth !== 0) throw new Error('unsupported PDF: unterminated string');
      operands.push({ str: bytes.map((b) => CP1252[b] ?? String.fromCharCode(b)).join('') });
      i = j + 1;
      continue;
    }
    if (ch === '/') {
      const name = /^\/[^\s/[\]()<>]+/.exec(stream.slice(i, i + 64))![0];
      operands.push(name);
      i += name.length;
      continue;
    }
    if ('[]<>{}'.includes(ch)) throw new Error(`unsupported PDF content token '${ch}' on page ${page}`);
    const token = /^[^\s/[\]()<>]+/.exec(stream.slice(i, i + 64))![0];
    i += token.length;
    if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(token)) { operands.push(Number(token)); continue; }
    switch (token) {
      case 'BT': inText = true; tx = 0; ty = 0; break;
      case 'ET': inText = false; break;
      case 'Tf': {
        const name = String(operands[operands.length - 2]).slice(1);
        const base = fonts.get(name);
        if (!base) throw new Error(`unsupported PDF: unknown font ${name}`);
        font = base;
        size = Number(operands[operands.length - 1]);
        break;
      }
      case 'Td':
        tx += Number(operands[operands.length - 2]);
        ty += Number(operands[operands.length - 1]);
        break;
      case 'Tj': {
        const s = operands[operands.length - 1];
        if (!inText || typeof s !== 'object') throw new Error('unsupported PDF: Tj outside text object');
        out.push({ page, font, size, x: tx, y: ty, text: s.str });
        break;
      }
      case 'TJ': case "'": case '"': case 'Tm': case 'T*': case 'Tc': case 'Tw': case 'Tz': case 'Ts':
        throw new Error(`unsupported PDF text operator ${token} on page ${page}`);
      default:
        break;
    }
    operands.length = 0;
  }
}

// ---- Body model --------------------------------------------------------------------------
const PT_PER_MM = 72 / 25.4;
const PAGE_H_MM = 297;
type Kind = 'para' | 'list';
interface Piece { text: string; bold: boolean; font: string; size: number; xMm: number; }
interface Line { page: number; yMm: number; kind: Kind; bullet?: string; bulletXMm?: number; pieces: Piece[]; }
interface Block { kind: Kind; marker?: string; text: string; bold: boolean[]; }

const LAYOUT = {
  para: { family: 'times', size: 11, x: 20, width: 170 },
  list: { family: 'helvetica', size: 10, x: 26, width: 162 }
} as const;

function bodyLines(items: PdfText[]): Line[] {
  const lines: Line[] = [];
  let pending: { text: string; xMm: number } | undefined;
  for (const it of items) {
    const xMm = it.x / PT_PER_MM;
    const yMm = PAGE_H_MM - it.y / PT_PER_MM;
    if (it.font === 'Helvetica-Bold' && it.size === 10.5) {
      if (pending) throw new Error(`list marker without text: ${pending.text}`);
      pending = { text: it.text, xMm };
      continue;
    }
    const kind: Kind | null =
      it.size === 11 && it.font.startsWith('Times') ? 'para' : it.size === 10 && it.font.startsWith('Helvetica') ? 'list' : null;
    if (!kind) continue;
    const piece: Piece = { text: it.text, bold: it.font.endsWith('Bold'), font: it.font, size: it.size, xMm };
    const last = lines[lines.length - 1];
    if (!pending && last && last.page === it.page && Math.abs(last.yMm - yMm) < 0.01 && last.kind === kind) {
      last.pieces.push(piece);
    } else {
      lines.push({ page: it.page, yMm, kind, bullet: pending?.text, bulletXMm: pending?.xMm, pieces: [piece] });
      pending = undefined;
    }
  }
  if (pending) throw new Error('dangling list marker');
  return lines;
}

/** Expected blocks written from the fixture: trimmed lines, list markers, '**' toggles bold. */
function expectedBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of content.split('\n')) {
    let line = raw.trim();
    if (!line) continue;
    let kind: Kind = 'para';
    let marker: string | undefined;
    const numbered = line.match(/^(\d+\.)\s+(.*)$/);
    if (line.startsWith('- ') || line.startsWith('* ')) { kind = 'list'; marker = '•'; line = line.slice(2).trim(); }
    else if (numbered) { kind = 'list'; marker = numbered[1]; line = numbered[2].trim(); }
    let text = '';
    const bold: boolean[] = [];
    line.split('**').forEach((part, index) => {
      text += part;
      for (let k = 0; k < part.length; k++) bold.push(index % 2 === 1);
    });
    blocks.push({ kind, marker, text, bold });
  }
  return blocks;
}

const metrics = new jsPDF({ unit: 'mm', format: 'a4' });
function widthMm(text: string, font: string, size: number): number {
  const family = font.startsWith('Times') ? 'times' : 'helvetica';
  const style = font.endsWith('Bold') ? 'bold' : /Oblique|Italic/.test(font) ? 'italic' : 'normal';
  metrics.setFont(family, style);
  metrics.setFontSize(size);
  return metrics.getTextWidth(text);
}
function styledWidthMm(block: Block, start: number, end: number): number {
  const layout = LAYOUT[block.kind];
  let w = 0;
  for (let k = start; k < end; k++) {
    const font = layout.family === 'times' ? (block.bold[k] ? 'Times-Bold' : 'Times-Roman') : block.bold[k] ? 'Helvetica-Bold' : 'Helvetica';
    w += widthMm(block.text[k], font, layout.size);
  }
  return w;
}

/**
 * Compares the drawn body with the expected blocks, in order. Between two lines of a block the
 * PDF cannot show the separator, so a whole whitespace run of the source may be consumed there
 * (and must not be drawn); a boundary with no whitespace is accepted only inside a token that is
 * wider than the available line (an internal word break). Text and bold must match per position.
 */
function compareBody(blocks: Block[], lines: Line[]): string[] {
  const errors: string[] = [];
  let li = 0;
  for (let bi = 0; bi < blocks.length; bi++) {
    const b = blocks[bi];
    let pos = 0;
    let first = true;
    while (pos < b.text.length) {
      const line = lines[li];
      if (!line) { errors.push(`block ${bi}: missing ${JSON.stringify(b.text.slice(pos))}`); return errors; }
      if (line.kind !== b.kind) errors.push(`block ${bi}: line ${li} drawn as ${line.kind}, expected ${b.kind}`);
      if (first && b.kind === 'list' && line.bullet !== b.marker) errors.push(`block ${bi}: marker ${line.bullet} != ${b.marker}`);
      if (!first && line.bullet !== undefined) errors.push(`block ${bi}: repeated marker on line ${li}`);
      if (!first) {
        const ws = /^\s+/.exec(b.text.slice(pos));
        if (ws) pos += ws[0].length;
        else {
          let s = pos;
          let e = pos;
          while (s > 0 && !/\s/.test(b.text[s - 1])) s--;
          while (e < b.text.length && !/\s/.test(b.text[e])) e++;
          if (styledWidthMm(b, s, e) <= LAYOUT[b.kind].width) errors.push(`block ${bi}: break without separator at ${pos} inside a token that fits`);
        }
      }
      const text = line.pieces.map((p) => p.text).join('');
      if (!text) { errors.push(`block ${bi}: empty line ${li}`); return errors; }
      if (/^\s|\s$/.test(text)) errors.push(`block ${bi}: line ${li} has edge whitespace ${JSON.stringify(text)}`);
      if (!b.text.startsWith(text, pos)) {
        errors.push(`block ${bi}: at ${pos} expected ${JSON.stringify(b.text.slice(pos, pos + text.length))} observed ${JSON.stringify(text)}`);
        return errors;
      }
      let k = pos;
      for (const p of line.pieces) {
        for (let c = 0; c < p.text.length; c++, k++) {
          if (b.bold[k] !== p.bold) { errors.push(`block ${bi}: style at ${k} (${JSON.stringify(b.text[k])}) bold=${p.bold}`); break; }
        }
      }
      pos += text.length;
      li++;
      first = false;
    }
  }
  if (li < lines.length) errors.push(`extra drawn lines: ${JSON.stringify(lines.slice(li).map((l) => l.pieces.map((p) => p.text).join('')))}`);
  return errors;
}

/** Positions with the effective fonts: inside margins, contiguous pieces, clear of header/footer. */
function geometryErrors(lines: Line[], firstBodyYMm: number): string[] {
  const errors: string[] = [];
  for (const line of lines) {
    const layout = LAYOUT[line.kind];
    if (Math.abs(line.pieces[0].xMm - layout.x) > 0.01) errors.push(`indent ${line.pieces[0].xMm} on page ${line.page}`);
    if (line.bullet !== undefined && Math.abs((line.bulletXMm ?? 0) - 21) > 0.01) errors.push(`marker x ${line.bulletXMm}`);
    let right = line.pieces[0].xMm;
    for (const p of line.pieces) {
      if (Math.abs(p.xMm - right) > 0.01) errors.push(`gap/overlap before ${JSON.stringify(p.text)}`);
      right = p.xMm + widthMm(p.text, p.font, p.size);
    }
    if (right > layout.x + layout.width + 0.01) errors.push(`right edge ${right.toFixed(2)}mm > ${layout.x + layout.width}mm: ${JSON.stringify(line.pieces.map((p) => p.text).join(''))}`);
    const ascentMm = (line.pieces[0].size * 0.8) / PT_PER_MM;
    const top = line.page === 1 ? firstBodyYMm : 14 + ascentMm;
    if (line.yMm < top - 0.01) errors.push(`line above body area on page ${line.page} at ${line.yMm}`);
    if (line.yMm > PAGE_H_MM - 20 + 0.01) errors.push(`line into footer area on page ${line.page} at ${line.yMm}`);
  }
  return errors;
}

function noticeYMm(items: PdfText[]): number {
  const notice = items.filter((it) => it.page === 1 && it.font === 'Helvetica-Oblique' && it.size === 9);
  return Math.max(...notice.map((it) => PAGE_H_MM - it.y / PT_PER_MM));
}

function checkExport(content: string, gradeLevel?: string) {
  const { pages, items } = readPdfText(exportPdf(resourceWith(content), gradeLevel));
  const lines = bodyLines(items);
  const blocks = expectedBlocks(content);
  return { pages, items, lines, blocks, errors: compareBody(blocks, lines), geometry: geometryErrors(lines, noticeYMm(items) + 3) };
}

// ---- T1: long and short activity, with and without gradeLevel ------------------------------
test('T1 activity text ending in 1500 is exported whole (long and short, both signatures)', async (t) => {
  for (const gradeLevel of [undefined, 'primary']) {
    await t.test(`LONGO gradeLevel=${gradeLevel ?? '(omitted)'}`, () => {
      const r = checkExport(LONGO, gradeLevel);
      assert.ok(r.lines.length >= 2, 'the long activity wraps');
      assert.deepEqual(r.errors, []);
      assert.deepEqual(r.geometry, []);
      const drawn = r.lines.map((l) => l.pieces.map((p) => p.text).join(''));
      assert.ok(drawn[drawn.length - 1].endsWith('por volta de 1500'), `last line: ${drawn[drawn.length - 1]}`);
      assert.equal(drawn.join(' '), LONGO, 'whole body, separators consumed only at line breaks');
    });
    await t.test(`CURTO (control) gradeLevel=${gradeLevel ?? '(omitted)'}`, () => {
      const r = checkExport(CURTO, gradeLevel);
      assert.deepEqual(r.lines.map((l) => l.pieces.map((p) => p.text).join('')), [CURTO]);
      assert.deepEqual(r.errors, []);
    });
  }
});

// ---- T2: lists with real wrapping ---------------------------------------------------------
const LIST_CONTENT = [
  '- Primeiro item da lista com marcador de hífen e texto suficiente para ocupar mais de uma linha no corpo do documento exportado, com recuo estável sentinela-hifen até o fim',
  '* Segundo item da lista com marcador de asterisco e texto suficiente para ocupar mais de uma linha no corpo do documento exportado, com recuo estável sentinela-asterisco até o fim',
  '12. Item numerado doze com texto suficiente para ocupar mais de uma linha no corpo do documento exportado e conferir que o número aparece uma única vez sentinela-doze no fim'
].join('\n');

test('T2 list items keep one marker, stable indent and their whole text across lines', () => {
  const r = checkExport(LIST_CONTENT);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.geometry, []);
  const starts = r.lines.map((l, i) => (l.bullet !== undefined ? i : -1)).filter((i) => i >= 0);
  assert.deepEqual(r.lines.filter((l) => l.bullet !== undefined).map((l) => l.bullet), ['•', '•', '12.']);
  starts.forEach((start, n) => {
    const end = n + 1 < starts.length ? starts[n + 1] : r.lines.length;
    assert.ok(end - start >= 2, `item ${n} spans ${end - start} lines`);
  });
});

// ---- T3: bold across a line break, adjacent segments, repeated and accented words ---------
const BOLD_CONTENT =
  'Texto normal no começo da frase, com acentuação em ação e coração, e então **um trecho em negrito que começa antes da quebra de linha e continua depois dela com África e São Tomé** e volta ao normal**colado**adjacente com repetida repetida repetida no fim único';

test('T3 bold spans keep text and style on both sides of a line break', () => {
  const r = checkExport(BOLD_CONTENT);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.geometry, []);
  const crossing = r.lines.some((l, i) => i > 0 && r.lines[i - 1].pieces[r.lines[i - 1].pieces.length - 1].bold && l.pieces[0].bold);
  assert.ok(crossing, 'the bold span really crosses a line break');
  assert.ok(r.lines.some((l) => l.pieces.some((p) => p.text === 'colado' && p.bold)), 'adjacent bold segment');
});

// ---- T4: spaces, long token, numbers, signs, punctuation ---------------------------------
const LONG_TOKEN = 'TermoLongoSemEspaçosQueOMotorPrecisaDividirNoMeioParaCaberNaLarguraDaPáginaSemPerderNenhumaLetraNemDuplicarTrechosAtéOFinalDoTermo';
const MIXED_CONTENT = `Valores  com   espaços: 1500, -350 e 1500–1600; zero 0 e 150 (entre parênteses) com barra \\ invertida ${LONG_TOKEN} e depois disso termina com palavra final singular`;

test('T4 spaces, long words, numbers and punctuation survive wrapping', () => {
  const r = checkExport(MIXED_CONTENT);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.geometry, []);
  const drawn = r.lines.map((l) => l.pieces.map((p) => p.text).join(''));
  assert.ok(drawn[0].startsWith('Valores  com   espaços: 1500, -350 e 1500–1600;'), drawn[0]);
  assert.ok(drawn.some((d, i) => i > 0 && LONG_TOKEN.includes(d.split(' ')[0]) && drawn[i - 1].length > 0 && LONG_TOKEN.includes(drawn[i - 1].split(' ').pop()!)), 'long token split without separator');
  assert.ok(drawn[drawn.length - 1].endsWith('palavra final singular'));
});

// ---- T5: page breaks inside a list item ---------------------------------------------------
const PAGE_CONTENT = Array.from({ length: 14 }, (_, n) => {
  const id = String(n + 1).padStart(2, '0');
  const body = `texto de preenchimento para empurrar o conteúdo pela página com palavras comuns e datas como 1500 e -350 sentinela-${id}`;
  if (n % 3 === 0) return `Trecho ${id}: parágrafo ${body} e mais um pouco de texto para garantir duas linhas no parágrafo exportado`;
  const more = Array.from({ length: 6 }, (_, k) => body.replace(`sentinela-${id}`, `continuação-${k + 1}`)).join(' ');
  return `${n + 1}. Item ${id} da lista ${body} ${more} fim-${id}`;
}).join('\n\n');

test('T5 a list item split across pages keeps its marker once and all its text', () => {
  const r = checkExport(PAGE_CONTENT);
  assert.ok(r.pages >= 2, `pages: ${r.pages}`);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.geometry, []);
  const split = r.lines.some((l, i) => i > 0 && l.kind === 'list' && l.bullet === undefined && r.lines[i - 1].kind === 'list' && r.lines[i - 1].page < l.page);
  assert.ok(split, 'one list item continues on the next page');
  const body = r.lines.map((l) => l.pieces.map((p) => p.text).join('')).join(' ');
  for (let n = 1; n <= 14; n++) {
    const id = String(n).padStart(2, '0');
    assert.equal(body.split(`sentinela-${id}`).length - 1, 1, `sentinela-${id} once`);
  }
});

// ---- T6: PDF, Markdown and TXT through the ExportPanel calls (interface language pt) ------
test('T6 PDF, Markdown and TXT carry the same body and the AI notice once', () => {
  const content = `${LONGO}\n\n${LIST_CONTENT}\n\n${BOLD_CONTENT}\n\n${PAGE_CONTENT}`;
  const resource = resourceWith(content);
  const language = 'pt';
  const t = translations[language];
  assert.equal(aiMaterialNotice(language), PT_NOTICE);
  // Same arguments as ExportPanel.handleDownloadPDFLocal / handleDownloadMarkdown / handleDownloadTxt.
  const { items } = readPdfText(exportPdf(resource));
  const md = markdownWithNotice(
    `# ${resource.title}\n\n*Format: ${t[resource.format]}*\n*History focus: ${resource.pointName}*\n*Created on: ${resource.createdAt}*\n*Language: ${resource.language.toUpperCase()}*`,
    resource.content,
    language
  );
  const txt = plainTextWithNotice(
    `${resource.title}\n\nFormat: ${t[resource.format]}\nHistory focus: ${resource.pointName}\nCreated on: ${resource.createdAt}\nLanguage: ${resource.language.toUpperCase()}`,
    resource.content,
    language
  );
  const pdfAll = items.map((it) => it.text).join(' ');
  for (const [name, out] of [['pdf', pdfAll], ['md', md], ['txt', txt]] as const) {
    assert.equal(out.split('Material gerado por inteligência artificial.').length - 1, 1, `${name}: notice once`);
  }
  const noticeDrawn = items.filter((it) => it.font === 'Helvetica-Oblique' && it.size === 9).map((it) => it.text).join(' ');
  assert.equal(noticeDrawn, PT_NOTICE, 'pdf notice text (pt)');
  const blocks = expectedBlocks(content);
  const lines = bodyLines(items);
  assert.deepEqual(compareBody(blocks, lines), [], 'pdf body');
  for (const out of [md, txt]) assert.ok(out.endsWith(`\n\n${content}`), 'text exports keep the content verbatim');
  const mdBody = md.slice(md.length - content.length);
  assert.deepEqual(expectedBlocks(mdBody).map((b) => b.text), blocks.map((b) => b.text), 'md body without visual markup');
  assert.ok(!lines.some((l) => l.pieces.some((p) => p.text.includes('Material gerado'))), 'notice outside the body');
});

// ---- Comparator self-check against deliberately corrupted output -------------------------
function syntheticLines(block: Block, cuts: number[], mutate?: (texts: string[]) => string[]): Line[] {
  const ranges: Array<[number, number]> = [];
  let start = 0;
  for (const cut of [...cuts, block.text.length]) {
    let end = cut;
    while (end > start && /\s/.test(block.text[end - 1])) end--;
    ranges.push([start, end]);
    start = cut;
    while (start < block.text.length && /\s/.test(block.text[start])) start++;
  }
  let texts = ranges.map(([s, e]) => block.text.slice(s, e));
  if (mutate) texts = mutate(texts);
  return texts.map((text, i) => ({ page: 1, yMm: 100 + i * 5.5, kind: block.kind, pieces: [{ text, bold: false, font: 'Times-Roman', size: 11, xMm: 20 }] }));
}

test('comparator rejects corrupted bodies', () => {
  const text = 'Rotas de 1500 e -350 antes de tudo';
  const block: Block = { kind: 'para', text, bold: [...text].map(() => false) };
  const cuts = [text.indexOf('e -350')];
  assert.deepEqual(compareBody([block], syntheticLines(block, cuts)), [], 'faithful copy accepted');
  const corrupt: Record<string, (t: string[]) => string[]> = {
    'zero removed': (t) => t.map((s) => s.replace('1500', '150')),
    'sign removed': (t) => t.map((s) => s.replace('-350', '350')),
    'words joined': (t) => t.map((s) => s.replace('antes de', 'antesde')),
    'stretch duplicated': (t) => [...t.slice(0, 1), 'de 1500', ...t.slice(1)]
  };
  for (const [name, mutate] of Object.entries(corrupt)) {
    assert.notDeepEqual(compareBody([block], syntheticLines(block, cuts, mutate)), [], `${name} must be rejected`);
  }
  const longText = `Antes ${LONG_TOKEN} depois`;
  const longBlock: Block = { kind: 'para', text: longText, bold: [...longText].map(() => false) };
  const mid = longText.indexOf(LONG_TOKEN) + 60;
  assert.deepEqual(compareBody([longBlock], syntheticLines(longBlock, [mid])), [], 'internal word break accepted');
  assert.notDeepEqual(
    compareBody([longBlock], syntheticLines(longBlock, [mid], (t) => [t[0].slice(0, -1), t[1]])),
    [],
    'internal break losing a letter must be rejected'
  );
  const shortBlock: Block = { kind: 'para', text: 'palavra curta', bold: [...'palavra curta'].map(() => false) };
  assert.notDeepEqual(compareBody([shortBlock], syntheticLines(shortBlock, [4])), [], 'break inside a fitting word must be rejected');
  const boldText = 'um dois tres';
  const boldBlock: Block = { kind: 'para', text: boldText, bold: [...boldText].map((_, k) => k >= 3 && k < 7) };
  const shifted: Line[] = [{ page: 1, yMm: 100, kind: 'para', pieces: [
    { text: 'um d', bold: false, font: 'Times-Roman', size: 11, xMm: 20 },
    { text: 'ois ', bold: true, font: 'Times-Bold', size: 11, xMm: 30 },
    { text: 'tres', bold: false, font: 'Times-Roman', size: 11, xMm: 40 }
  ] }];
  assert.notDeepEqual(compareBody([boldBlock], shifted), [], 'shifted bold span must be rejected');
});
