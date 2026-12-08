import { GEMINI_MODEL, getGeminiClient } from './gemini.service';
import { buildQuizPrompt, quizResponseSchema, type QuizPromptInput } from '../prompts/quiz.prompt';
import { languageNameFor } from '../utils/language';

export type QuizRequest = Omit<QuizPromptInput, 'languageName'>;

// Server-side quiz generation using a JSON response schema.
// Expects a request already validated by the route (language code and required fields).
// The parsed model output is returned as-is (its shape is not validated, as in PRE).
export async function generateQuiz(request: QuizRequest): Promise<{ questions: unknown }> {
  const languageName = languageNameFor(request.language);

  // Initialized before the prompt is built, as in the PRE server.
  const ai = getGeminiClient();

  const { systemInstruction, prompt } = buildQuizPrompt({ ...request, languageName });

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      systemInstruction,
      temperature: 0.3,
      responseMimeType: "application/json",
      responseSchema: quizResponseSchema()
    }
  });

  const aiTextOutput = response.text;
  if (!aiTextOutput) {
    throw new Error("Received empty response from Gemini.");
  }

  const questions = JSON.parse(aiTextOutput);
  return { questions };
}
