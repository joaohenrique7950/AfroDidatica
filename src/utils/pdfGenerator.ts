import { jsPDF } from 'jspdf';
import { GeneratedPedagogy, Language } from '../types';
import { aiMaterialNotice } from './aiNotice';

interface TextSegment {
  text: string;
  isBold: boolean;
}

/**
 * Parses a line containing '**' into text segments with bold markers.
 */
function parseTextSegments(text: string): TextSegment[] {
  const parts = text.split('**');
  return parts.map((part, index) => ({
    text: part,
    isBold: index % 2 !== 0
  }));
}

interface StyledText {
  plain: string; // text without the '**' markers
  bold: boolean[]; // style of each UTF-16 unit of plain
}

interface SourceRange {
  start: number;
  end: number;
}

function toStyledText(text: string): StyledText {
  let plain = '';
  const bold: boolean[] = [];
  parseTextSegments(text).forEach((seg) => {
    plain += seg.text;
    for (let k = 0; k < seg.text.length; k++) bold.push(seg.isBold);
  });
  return { plain, bold };
}

/**
 * Splits styled text into lines that fit maxWidth, measuring every piece with the font it will be
 * drawn with. Each line is a [start, end) range of the source text, in increasing order: whitespace
 * at a line break is consumed (not drawn), whitespace inside a line is kept, and a word wider than
 * a whole line is broken inside without dropping any character.
 */
function wrapStyledText(
  doc: jsPDF,
  styled: StyledText,
  family: string,
  fontSize: number,
  maxWidth: number
): SourceRange[] {
  const { plain, bold } = styled;
  const width = (start: number, end: number): number => {
    let total = 0;
    let i = start;
    while (i < end) {
      let j = i + 1;
      while (j < end && bold[j] === bold[i]) j++;
      doc.setFont(family, bold[i] ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      total += doc.getTextWidth(plain.slice(i, j));
      i = j;
    }
    return total;
  };
  const nextChar = (i: number): number => {
    const code = plain.charCodeAt(i);
    return code >= 0xd800 && code <= 0xdbff && i + 1 < plain.length ? i + 2 : i + 1;
  };

  const lines: SourceRange[] = [];
  let lineStart = -1;
  let lineEnd = -1;
  const startLineWith = (wordStart: number, wordEnd: number) => {
    let s = wordStart;
    while (width(s, wordEnd) > maxWidth) {
      let e = nextChar(s); // at least one character per line
      while (e < wordEnd && width(s, nextChar(e)) <= maxWidth) e = nextChar(e);
      lines.push({ start: s, end: e });
      s = e;
    }
    lineStart = s;
    lineEnd = wordEnd;
  };

  const wordRe = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = wordRe.exec(plain)) !== null) {
    const wordStart = match.index;
    const wordEnd = wordStart + match[0].length;
    if (lineStart < 0) {
      startLineWith(wordStart, wordEnd);
    } else if (width(lineStart, wordEnd) <= maxWidth) {
      lineEnd = wordEnd; // keeps the whitespace between words on the same line
    } else {
      lines.push({ start: lineStart, end: lineEnd });
      startLineWith(wordStart, wordEnd);
    }
  }
  if (lineStart >= 0) lines.push({ start: lineStart, end: lineEnd });
  return lines.length > 0 ? lines : [{ start: 0, end: 0 }];
}

/**
 * Formats and generates a beautiful, high-quality PDF from a GeneratedPedagogy resource
 */
export function generatePedagogyPDF(resource: GeneratedPedagogy, gradeLevel: string = '') {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageHeight = 297;
  const pageWidth = 210;
  const marginX = 20;
  const printableWidth = pageWidth - (marginX * 2); // 170mm

  // Styled branding colors
  const primaryColor = [122, 44, 34]; // Charcoal red/terracotta (#7a2c22)
  const textColor = [44, 35, 30]; // Soft charcoal (#2c231e)
  const grayColor = [92, 84, 77]; // Secondary slate gray (#5c544d)
  const lightBgColor = [250, 248, 243]; // Off-white/cream (#faf8f3)
  const outlineColor = [229, 223, 213]; // Soft border (#e5dfd5)

  let yCursor = 25;
  let pageNumber = 1;

  // Translation helpers for PDF metadata
  const translations = {
    pt: {
      header: 'AFRODIDÁTICA: PORTAL PEDAGÓGICO',
      civilization: 'Sítio / Civilização: ',
      format: 'Formato: ',
      created: 'Criado em: ',
      lang: 'Idioma: ',
      grade: 'Nível de Ensino: ',
      footer: 'AfroDidática • Base de Dados Alinhada ao Seshat',
      lesson_plan: 'Plano de Aula',
      activity: 'Atividade Prática',
      didactic_sequence: 'Sequência Didática',
      primary: 'Ensino Fundamental I',
      middle: 'Ensino Fundamental II',
      high: 'Ensino Médio',
      university: 'Ensino Superior'
    },
    en: {
      header: 'AFRODIDÁTICA: PEDAGOGICAL PORTAL',
      civilization: 'Site / Civilization: ',
      format: 'Format: ',
      created: 'Created on: ',
      lang: 'Language: ',
      grade: 'Grade Level: ',
      footer: 'AfroDidática • Database Aligned with Seshat',
      lesson_plan: 'Lesson Plan',
      activity: 'Practical Activity',
      didactic_sequence: 'Didactic Sequence',
      primary: 'Primary School',
      middle: 'Middle School',
      high: 'High School',
      university: 'Higher Education'
    },
    fr: {
      header: 'AFRODIDÁTICA : PORTAIL PÉDAGOGIQUE',
      civilization: 'Site / Civilisation : ',
      format: 'Format : ',
      created: 'Créé le : ',
      lang: 'Langue : ',
      grade: 'Niveau Scolaire : ',
      footer: 'AfroDidática • Base de Données Directe Seshat',
      lesson_plan: 'Plan de Cours',
      activity: 'Activité Pratique',
      didactic_sequence: 'Séquence Didactique',
      primary: 'École Primaire',
      middle: 'Collège',
      high: 'Lycée',
      university: 'Enseignement Supérieur'
    },
    es: {
      header: 'AFRODIDÁTICA: PORTAL PEDAGÓGICO',
      civilization: 'Sitio / Civilización: ',
      format: 'Formato: ',
      created: 'Creado el: ',
      lang: 'Idioma: ',
      grade: 'Nivel Escolar: ',
      footer: 'AfroDidática • Base de Datos Directa Seshat',
      lesson_plan: 'Plan de Clase',
      activity: 'Actividad Práctica',
      didactic_sequence: 'Secuencia Didáctica',
      primary: 'Primaria',
      middle: 'Secundaria',
      high: 'Preparatoria / Bachillerato',
      university: 'Universidad'
    }
  };

  const activeLang = resource.language in translations ? resource.language : 'en';
  const labels = translations[activeLang];

  const formatLabel = labels[resource.format] || resource.format;
  const gradeLabel = gradeLevel ? (labels[gradeLevel as keyof typeof labels] || gradeLevel) : '';

  /**
   * Helper to draw headers and footers on pages
   */
  const drawPageDecoration = (pageNum: number) => {
    // Top border accent
    doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.rect(0, 0, pageWidth, 4, 'F');

    // Page margin line or header text (from page 2 onwards)
    if (pageNum > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
      doc.text(labels.header, marginX, 12);
      
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(grayColor[0], grayColor[1], grayColor[2]);
      doc.text(resource.title.substring(0, 50) + (resource.title.length > 50 ? '...' : ''), pageWidth - marginX - 60, 12, { align: 'right' });

      doc.setDrawColor(outlineColor[0], outlineColor[1], outlineColor[2]);
      doc.setLineWidth(0.2);
      doc.line(marginX, 14, pageWidth - marginX, 14);
    }

    // Footers
    doc.setDrawColor(outlineColor[0], outlineColor[1], outlineColor[2]);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 15, pageWidth - marginX, pageHeight - 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(grayColor[0], grayColor[1], grayColor[2]);
    doc.text(labels.footer, marginX, pageHeight - 10);
    doc.text(`${pageNum}`, pageWidth - marginX, pageHeight - 10, { align: 'right' });
  };

  /**
   * Check height and add a new page if necessary
   */
  const checkPageBreak = (neededHeight: number) => {
    if (yCursor + neededHeight > pageHeight - 20) {
      doc.addPage();
      pageNumber += 1;
      drawPageDecoration(pageNumber);
      yCursor = 22; // Start coordinates on subsequent pages
      return true;
    }
    return false;
  };

  /**
   * Draws one wrapped line (a range of the source text) at yCursor, piece by piece, with the same
   * fonts used to measure it in wrapStyledText.
   */
  const drawStyledLine = (styled: StyledText, range: SourceRange, family: string, fontSize: number, x: number) => {
    let currentX = x;
    let i = range.start;
    while (i < range.end) {
      let j = i + 1;
      while (j < range.end && styled.bold[j] === styled.bold[i]) j++;
      const pieceText = styled.plain.slice(i, j);
      doc.setFont(family, styled.bold[i] ? 'bold' : 'normal');
      doc.setFontSize(fontSize);
      doc.setTextColor(textColor[0], textColor[1], textColor[2]);
      doc.text(pieceText, currentX, yCursor);
      currentX += doc.getTextWidth(pieceText);
      i = j;
    }
  };

  // --- RENDERING PAGE 1 HEADER ---
  drawPageDecoration(1);

  // Portal Super Header text
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.text(labels.header, marginX, 15);

  yCursor = 20;
  doc.setDrawColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.setLineWidth(1.2);
  doc.line(marginX, yCursor, pageWidth - marginX, yCursor);

  // Document Title
  yCursor += 10;
  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  
  const wrappedTitle = doc.splitTextToSize(resource.title, printableWidth);
  wrappedTitle.forEach((line: string) => {
    doc.text(line, marginX, yCursor);
    yCursor += 9;
  });

  // Space before Meta Box
  yCursor += 1;

  // Metadata Display Box (Beige)
  doc.setFillColor(lightBgColor[0], lightBgColor[1], lightBgColor[2]);
  doc.setDrawColor(outlineColor[0], outlineColor[1], outlineColor[2]);
  doc.setLineWidth(0.3);
  doc.rect(marginX, yCursor, printableWidth, gradeLabel ? 26 : 21, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(textColor[0], textColor[1], textColor[2]);

  let boxY = yCursor + 6;

  // Left Column
  doc.text(labels.civilization, marginX + 5, boxY);
  doc.setFont('helvetica', 'normal');
  doc.text(resource.pointName, marginX + 38, boxY);
  
  doc.setFont('helvetica', 'bold');
  doc.text(labels.format, marginX + 5, boxY + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(formatLabel, marginX + 38, boxY + 6);

  // Right Column
  doc.setFont('helvetica', 'bold');
  doc.text(labels.created, marginX + 90, boxY);
  doc.setFont('helvetica', 'normal');
  doc.text(resource.createdAt, marginX + 115, boxY);

  doc.setFont('helvetica', 'bold');
  doc.text(labels.lang, marginX + 90, boxY + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(resource.language.toUpperCase(), marginX + 115, boxY + 6);

  if (gradeLabel) {
    doc.setFont('helvetica', 'bold');
    doc.text(labels.grade, marginX + 5, boxY + 12);
    doc.setFont('helvetica', 'normal');
    doc.text(gradeLabel, marginX + 38, boxY + 12);
  }

  yCursor += (gradeLabel ? 32 : 27);

  // Fixed AI notice (added by the application, not taken from the model's text), once.
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9);
  doc.setTextColor(grayColor[0], grayColor[1], grayColor[2]);
  const noticeLines: string[] = doc.splitTextToSize(aiMaterialNotice(activeLang), printableWidth);
  noticeLines.forEach((line: string) => {
    doc.text(line, marginX, yCursor);
    yCursor += 4.5;
  });
  yCursor += 3;

  // --- RENDERING BODY CONTENT ---
  // Let's divide content by lines and group into paragraphs
  const rawLines = resource.content.split('\n');
  
  // Custom smart rendering
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!line) {
      yCursor += 3.5; // blank line
      continue;
    }

    // Horizontal Rule
    if (line.startsWith('---')) {
      checkPageBreak(8);
      yCursor += 2;
      doc.setDrawColor(outlineColor[0], outlineColor[1], outlineColor[2]);
      doc.setLineWidth(0.4);
      doc.line(marginX, yCursor, pageWidth - marginX, yCursor);
      yCursor += 4;
      continue;
    }

    // Main Headers (# ou ##)
    if (line.startsWith('# ') || line.startsWith('## ')) {
      const headerText = line.replace(/^#+\s+/, '');
      checkPageBreak(15);
      
      yCursor += 5;
      doc.setFont('times', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
      
      const wrappedH = doc.splitTextToSize(headerText, printableWidth);
      wrappedH.forEach((hl: string) => {
        doc.text(hl, marginX, yCursor);
        yCursor += 6;
      });
      // Draw a subtle line under main headings
      doc.setDrawColor(primaryColor[0], primaryColor[1], primaryColor[2]);
      doc.setLineWidth(0.2);
      doc.line(marginX, yCursor - 1, marginX + 45, yCursor - 1);
      
      yCursor += 2;
      continue;
    }

    // Sub-headers (###)
    if (line.startsWith('### ')) {
      const subheaderText = line.replace(/^###+\s+/, '');
      checkPageBreak(12);
      
      yCursor += 4;
      doc.setFont('times', 'bold');
      doc.setFontSize(12.5);
      doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
      
      const wrappedS = doc.splitTextToSize(subheaderText, printableWidth);
      wrappedS.forEach((sl: string) => {
        doc.text(sl, marginX, yCursor);
        yCursor += 5.5;
      });
      yCursor += 1;
      continue;
    }

    // Lists (bullet points starts with - or * or digit like 1.)
    const isBulletList = line.startsWith('- ') || line.startsWith('* ');
    const isNumberedList = /^\d+\.\s+/.test(line);

    if (isBulletList || isNumberedList) {
      let cleanText = '';
      let bulletChar = '•';
      
      if (isBulletList) {
        cleanText = line.substring(2).trim();
      } else {
        const match = line.match(/^(\d+\.)\s+(.*)$/);
        bulletChar = match ? match[1] : '1.';
        cleanText = match ? match[2].trim() : line;
      }

      checkPageBreak(8);
      
      const listIndentX = marginX + 6;
      const listTextWidth = printableWidth - 8;
      
      // Wrap with the list font, keeping each line tied to its range of the source text
      const styled = toStyledText(cleanText);
      const wrappedLines = wrapStyledText(doc, styled, 'helvetica', 10, listTextWidth);

      // Draw Bullet
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
      doc.text(bulletChar, marginX + 1, yCursor);

      // Draw Multi-line List Content
      wrappedLines.forEach((range, lineIndex) => {
        if (lineIndex > 0) {
          checkPageBreak(6);
        }
        drawStyledLine(styled, range, 'helvetica', 10, listIndentX);
        yCursor += 5.5;
      });

      yCursor += 1; // space after bullet item
      continue;
    }

    // Regular Paragraph (not list or header)
    checkPageBreak(10);
    // We use times for standard textbook feel
    const styled = toStyledText(line);
    const wrappedLines = wrapStyledText(doc, styled, 'times', 11, printableWidth);

    wrappedLines.forEach((range, lineIndex) => {
      if (lineIndex > 0) {
        checkPageBreak(5.5);
      }
      drawStyledLine(styled, range, 'times', 11, marginX);
      yCursor += 5.5;
    });

    yCursor += 1.5; // space after paragraph
  }

  // Save the PDF binary as blob/URL and trigger download
  const safeTitle = resource.title.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  doc.save(`ancient_africa_pedagogy_${safeTitle}.pdf`);
}
