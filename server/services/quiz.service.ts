import { GEMINI_MODEL, callModel, getGeminiClient } from './gemini.service';
import { resolveContext } from './context.service';
import type { GenerationRequestContext, GenerationRuntime } from './pedagogy.service';
import { buildQuizPrompt, quizResponseSchema } from '../prompts/quiz.prompt';
import { buildDataBlock } from '../prompts/context';
import { languageNameFor } from '../utils/language';
import { runGeneration } from '../http/guards';
import { parseQuizOutput, type QuizQuestion } from '../validation/quiz-response';
import type { QuizRequest } from '../validation/requests';

// Server-side quiz generation using a JSON response schema, for a validated request.
// The model output is validated against the quiz contract before it reaches the client.
export async function generateQuiz(request: QuizRequest, runtime: GenerationRuntime, context: GenerationRequestContext = {}): Promise<{ questions: QuizQuestion[] }> {
  const selection = resolveContext(request);
  const languageName = languageNameFor(request.language);

  const { systemInstruction, prompt } = buildQuizPrompt({
    languageName,
    gradeLevel: request.gradeLevel,
    dataBlock: buildDataBlock(selection)
  });

  const ai = getGeminiClient();

  // callModel accepts only a complete generation (finishReason STOP): a quiz cut at the
  // token ceiling is rejected even when its JSON happens to parse.
  const aiTextOutput = await runGeneration(
    { gate: runtime.gate, budget: runtime.budget, timeoutMs: runtime.limits.generationTimeoutMs, clientSignal: context.clientSignal },
    (abortSignal) =>
      callModel(ai, {
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          temperature: 0.3,
          maxOutputTokens: runtime.limits.quizMaxOutputTokens,
          responseMimeType: "application/json",
          responseSchema: quizResponseSchema(),
          abortSignal
        }
      })
  );

  return { questions: parseQuizOutput(aiTextOutput) };
}
