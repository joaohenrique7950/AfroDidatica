import type { GeneratedPedagogy } from '../types';
import { escapeHtml } from './escapeHtml';

// Printable HTML document for a saved material (meant to be opened in a new window and printed).
// Not wired to any control at present: ExportPanel's handlePrintPdf is never called, so this path
// is unreachable in the interface. The escaping below is a defensive measure: every value from the
// resource is untrusted text (model output, teacher edits, data restored from localStorage) and is
// escaped, so it cannot add markup, scripts or links. If this path is ever wired to a control, it
// must also carry the AI-generated notice (see utils/aiNotice.ts), as the other exports do.
export function buildPrintHtml(resource: GeneratedPedagogy, formatLabel: string): string {
  return `
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(resource.title)}</title>
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,700;1,400&family=Inter:wght@400;500;600&display=swap');
            body {
              font-family: 'Inter', sans-serif;
              line-height: 1.6;
              color: #211a14;
              margin: 50px;
              max-width: 820px;
              font-size: 13.5px;
              background-color: #fdfdfa;
            }
            .header {
              border-bottom: 2px solid #7a2c22;
              padding-bottom: 15px;
              margin-bottom: 30px;
            }
            .meta-grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 12px;
              font-size: 11px;
              text-transform: uppercase;
              font-weight: 600;
              color: #5c544d;
              letter-spacing: 0.5px;
              background-color: #faf8f3;
              padding: 12px 16px;
              border-radius: 4px;
              border: 1px solid #e5dfd5;
              margin-top: 15px;
            }
            h1 {
              font-family: 'Cormorant Garamond', serif;
              font-size: 28px;
              color: #7a2c22;
              margin: 0;
              line-height: 1.25;
              font-weight: 700;
            }
            h2, h3, h4 {
              font-family: 'Cormorant Garamond', serif;
              color: #7a2c22;
              margin-top: 25px;
              font-weight: 700;
            }
            h2 {
              font-size: 21px;
              border-bottom: 1px dashed #d5cebf;
              padding-bottom: 4px;
            }
            h3 {
              font-size: 16px;
            }
            p {
              margin-top: 8px;
              margin-bottom: 12px;
              text-align: justify;
            }
            ul, ol {
              padding-left: 20px;
              margin-bottom: 15px;
            }
            li {
              margin-bottom: 5px;
            }
            .content {
              font-family: 'Cormorant Garamond', serif;
              font-size: 16px;
              line-height: 1.6;
              color: #2c231e;
            }
            .footer {
              margin-top: 60px;
              padding-top: 15px;
              border-top: 1px solid #e5dfd5;
              font-size: 10px;
              color: #8c8273;
              text-align: center;
              font-family: 'Inter', sans-serif;
              text-transform: uppercase;
              letter-spacing: 1px;
            }
            @media print {
              body { margin: 30px; background-color: #fff; }
              .no-print { display: none; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <h1>${escapeHtml(resource.title)}</h1>
            <div class="meta-grid">
              <div>📍 Sítio / Civilização: ${escapeHtml(resource.pointName)}</div>
              <div>📚 Formato: ${escapeHtml(formatLabel)}</div>
              <div>📅 Criado em: ${escapeHtml(resource.createdAt)}</div>
              <div>🌍 Tradução: ${escapeHtml(String(resource.language).toUpperCase())}</div>
            </div>
          </div>
          
          <div class="content" style="white-space: pre-wrap;">${escapeHtml(resource.content)}</div>
          
          <div class="footer">
            África Antiga: Portal Pedagógico • Base de Dados Polaris2026 Alinhada ao Seshat
          </div>
          
          <script>
            window.onload = function() {
              window.print();
            };
          </script>
        </body>
      </html>
`;
}
