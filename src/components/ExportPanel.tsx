import React from 'react';
import { GeneratedPedagogy, Language } from '../types';
import { translations } from '../utils/translations';
import { FileText, Download, Printer, Trash2, FolderOpen, AlertCircle } from 'lucide-react';
import { generatePedagogyPDF } from '../utils/pdfGenerator';
import { buildPrintHtml } from '../utils/printTemplate';
import { aiMaterialNotice, markdownWithNotice, plainTextWithNotice } from '../utils/aiNotice';

interface ExportPanelProps {
  language: Language;
  savedResources: GeneratedPedagogy[];
  onDeleteResource: (id: string) => void;
  activeResource: GeneratedPedagogy | null;
  onSelectResource: (resource: GeneratedPedagogy) => void;
}

export default function ExportPanel({
  language,
  savedResources,
  onDeleteResource,
  activeResource,
  onSelectResource
}: ExportPanelProps) {
  const t = translations[language];

  const downloadTextFile = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadMarkdown = (resource: GeneratedPedagogy) => {
    const markdownContent = markdownWithNotice(
      `# ${resource.title}\n\n*Format: ${t[resource.format]}*\n*History focus: ${resource.pointName}*\n*Created on: ${resource.createdAt}*\n*Language: ${resource.language.toUpperCase()}*`,
      resource.content,
      language
    );
    
    const safeTitle = resource.title.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    downloadTextFile(markdownContent, `ancient_africa_${safeTitle}.md`, 'text/markdown;charset=utf-8');
  };

  const handleDownloadTxt = (resource: GeneratedPedagogy) => {
    const plainTextContent = plainTextWithNotice(
      `${resource.title}\n\nFormat: ${t[resource.format]}\nHistory focus: ${resource.pointName}\nCreated on: ${resource.createdAt}\nLanguage: ${resource.language.toUpperCase()}`,
      resource.content,
      language
    );
    
    const safeTitle = resource.title.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    downloadTextFile(plainTextContent, `ancient_africa_${safeTitle}.txt`, 'text/plain;charset=utf-8');
  };

  // High-fidelity client-side PDF exporter. Downloads nicely structured multi-page PDF files locally.
  const handleDownloadPDFLocal = (resource: GeneratedPedagogy) => {
    generatePedagogyPDF(resource);
  };

  // High-fidelity browser printer. Generates fully styled PDFs with clean margins, fonts, and a classic book look!
  const handlePrintPdf = (resource: GeneratedPedagogy) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert("Please allow pop-ups to generate PDF printing layout");
      return;
    }

    printWindow.document.write(buildPrintHtml(resource, t[resource.format]));
    printWindow.document.close();
  };

  return (
    <div id="export-panel-container" className="bg-[#fcfbf7] rounded-lg border border-[#e5dfd5] p-6 shadow-sm text-slate-800 font-sans">
      <h3 className="text-sm font-serif font-bold uppercase tracking-wider text-[#7a2c22] mb-4 flex items-center gap-2">
        <FolderOpen className="h-4 w-4 text-[#ba9a6f]" />
        {t.savedMaterialsRepo} ({savedResources.length})
      </h3>

      {savedResources.length === 0 ? (
        <div className="p-5 bg-[#faf8f4] rounded border border-[#e5dfd5]/60 text-xs text-[#8c8273] text-center font-serif italic flex flex-col items-center gap-1">
          <AlertCircle className="h-5 w-5 text-[#ba9a6f] mb-1" />
          <span>{t.noSavedMaterials}</span>
          <span>{t.saveToStore}</span>
        </div>
      ) : (
        <div className="space-y-4">
          {/* List of saved resources */}
          <div className="space-y-2 max-h-[190px] overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-[#ebdcc5]">
            {savedResources.map((res) => {
              const isActive = activeResource?.id === res.id;
              return (
                <div
                  key={res.id}
                  id={`saved-card-${res.id}`}
                  className={`p-3 rounded border flex items-center justify-between gap-3 text-left transition-all ${
                    isActive
                      ? 'bg-[#faf6ee] border-[#7a2c22]'
                      : 'bg-[#fafaf6] border-[#e5dfd5]/65 hover:bg-[#faf6f0]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectResource(res)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="text-xs font-serif font-bold text-[#211a15] truncate pr-2">
                      {res.title}
                    </div>
                    <div className="text-[10px] text-[#5c544d] font-mono mt-0.5 flex gap-2">
                      <span>{t[res.format]}</span>
                      <span>•</span>
                      <span>{res.createdAt}</span>
                    </div>
                  </button>

                  <button
                    id={`btn-del-${res.id}`}
                    onClick={() => onDeleteResource(res.id)}
                    className="p-1 px-1.5 rounded bg-white hover:bg-red-50 text-[#8c8273] hover:text-[#7a2c22] border border-[#d5cebf] hover:border-[#7a2c22] transition-all cursor-pointer"
                    title={t.deleteSaved}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Download and printable action center */}
          {activeResource && (
            <div className="bg-[#faf9f4] p-4 rounded border border-[#e5dfd5] flex flex-col gap-3">
              <div className="flex items-center gap-1.5 text-xs text-[#211a15] font-bold border-b border-[#e5dfd5]/85 pb-2">
                <FileText className="h-4 w-4 text-[#7a2c22]" />
                <span>{t.exportOptions}</span>
                <span className="text-[10px] text-[#7a2c22] font-semibold truncate max-w-[130px]">
                  ({activeResource.pointName})
                </span>
              </div>

              <p id="export-ai-notice" role="note" className="text-[10px] leading-snug text-[#8c6731] bg-amber-50/60 border border-[#ebdcc5] rounded px-2 py-1.5">
                {aiMaterialNotice(language)}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {/* Download Direct PDF */}
                <button
                  id="export-pdf-action"
                  onClick={() => handleDownloadPDFLocal(activeResource)}
                  className="py-2.5 px-3 bg-[#7a2c22] hover:bg-[#8e3328] text-white font-serif font-bold text-xs rounded transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                  title={t.downloadPdfTitle}
                >
                  <Download className="h-3.5 w-3.5 text-white" />
                  <span>{t.downloadPdf}</span>
                </button>

                {/* Editable MD */}
                <button
                  id="export-md-action"
                  onClick={() => handleDownloadMarkdown(activeResource)}
                  className="py-2.5 px-3 bg-white hover:bg-[#fafaf6] text-[#2c231e] font-serif font-bold text-xs border border-[#d5cebf] rounded transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Download className="h-3.5 w-3.5 text-[#5c544d]" />
                  <span>Editable (MD)</span>
                </button>

                {/* Plain TXT */}
                <button
                  id="export-txt-action"
                  onClick={() => handleDownloadTxt(activeResource)}
                  className="py-2.5 px-3 bg-white hover:bg-[#fafaf6] text-[#5c544d] hover:text-[#211a15] text-xs border border-[#d5cebf] rounded transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Download className="h-3.5 w-3.5 text-[#8c8273]" />
                  <span>Plain TXT</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
