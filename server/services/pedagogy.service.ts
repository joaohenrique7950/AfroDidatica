import { GEMINI_MODEL, getGeminiClient } from './gemini.service';
import { buildPedagogyPrompt, type PedagogyPromptInput } from '../prompts/pedagogy.prompt';
import { languageNameFor } from '../utils/language';

export interface PedagogyRequest extends Omit<PedagogyPromptInput, 'languageName'> {
  format: any;
}

export interface PedagogyResult {
  title: string;
  text: string;
  htmlContent: string;
}

// Server-side grounded Gemini generation of pedagogical material.
// Expects a request already validated by the route (language code and required fields).
export async function generatePedagogy(request: PedagogyRequest): Promise<PedagogyResult> {
  const { language, pointName, format } = request;
  const languageName = languageNameFor(language);

  // Initialize client lazily and securely. As in the PRE server, this happens before the
  // prompt is built: a missing key is reported even if building the prompt would also fail.
  const ai = getGeminiClient();

  const { systemInstruction, prompt } = buildPedagogyPrompt({ ...request, languageName });

  // Query Gemini 3.5 Flash server-side
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      systemInstruction,
      temperature: 0.2, // low temperature for robust, structured, non-hallucinated pedagogical content
    }
  });

  const aiTextOutput = response.text;
  if (!aiTextOutput) {
    throw new Error("Received an empty response from Gemini model.");
  }

  // Formulate a clean title based on generation configuration
  const titleLanguageMap: Record<string, string> = {
    pt: `${format === 'lesson_plan' ? 'Plano de Aula' : format === 'activity' ? 'Atividade' : 'Sequência Didática'} - ${pointName}`,
    en: `${format === 'lesson_plan' ? 'Lesson Plan' : format === 'activity' ? 'Activity Sheet' : 'Didactic Sequence'} - ${pointName}`,
    fr: `${format === 'lesson_plan' ? 'Fiche de Cours' : format === 'activity' ? 'Feuille d\'activités' : 'Séquence Didactique'} - ${pointName}`,
    es: `${format === 'lesson_plan' ? 'Plan de Clase' : format === 'activity' ? 'Ficha de Actividades' : 'Secuencia Didáctica'} - ${pointName}`
  };

  const parsedTitle = titleLanguageMap[language] || `${format} - ${pointName}`;

  return {
    title: parsedTitle,
    text: aiTextOutput,
    htmlContent: aiTextOutput // keep compatible to display markdown in frontend
  };
}
