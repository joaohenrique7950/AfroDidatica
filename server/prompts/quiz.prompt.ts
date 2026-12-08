import { Type } from '@google/genai';

// Prompt construction for the quiz generator.
// The texts below are the PRE-refactor (6a2be3d) prompts moved verbatim: wording,
// interpolations, order and spacing are part of the AI contract and are pinned by
// tests/gemini-characterization.test.ts. Do not edit them as part of a refactor.

// Request fields arrive from req.body without schema validation (see pedagogy.prompt.ts).
export interface QuizPromptInput {
  language: string;
  languageName: string;
  pointName: any;
  description: any;
  selectedDoc: any;
  gradeLevel: any;
  onboardingFocus: any;
}

export function buildQuizPrompt(input: QuizPromptInput): { systemInstruction: string; prompt: string } {
  const { language, languageName, pointName, description, selectedDoc, gradeLevel, onboardingFocus } = input;

  let contextBlock = `
Civilization / Site Name: ${pointName}
Description: ${description}
`;

  if (selectedDoc) {
    contextBlock += `
Primary Document transcript to ground questions:
"${selectedDoc.content?.[language] || selectedDoc.content?.pt || ''}"
`;
  }

  if (onboardingFocus && onboardingFocus.length > 0) {
    contextBlock += `
Educational focus areas: ${onboardingFocus.join(', ')}
`;
  }

  const systemInstruction = `
You are an expert historian of Ancient African History and a university test-maker.
Your task is to generate exactly 3 interactive, extremely high-quality multiple-choice questions to test comprehension and logical reasoning about the civilization '${pointName}'.
The questions and answers MUST be highly accurate, educational, and free from Eurocentric biases, highlighting African achievements (like advanced iron smelting, written scripts, architecture, queens, or complex trade).
Ground the questions on the provided context.
Generate the response strictly in ${languageName}.
You must return a valid JSON array matching the requested schema. Do not output anything else.
`;

  const prompt = `
Generate exactly 3 multiple choice questions for grade level context: '${gradeLevel}'.
Language of outputs: ${languageName}.

Historical Context to base questions on:
${contextBlock}
`;

  return { systemInstruction, prompt };
}

// Structured-output schema sent with every quiz request. Its descriptions are instructions
// to the model. Built fresh per request, as in the PRE server.
export function quizResponseSchema() {
  return {
    type: Type.ARRAY,
    items: {
      type: Type.OBJECT,
      properties: {
        question: {
          type: Type.STRING,
          description: "The question text, clear, academic yet engaging."
        },
        options: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "Four mutually exclusive option strings, designated A, B, C, D (do not prefix options with option letters, just write the options themselves)."
        },
        answerIndex: {
          type: Type.INTEGER,
          description: "The 0-based index of the correct answer (from 0 to 3)."
        },
        explanation: {
          type: Type.STRING,
          description: "Pedagogically rich explanation details describing the correct historical answer and direct consensus citation."
        }
      },
      required: ["question", "options", "answerIndex", "explanation"]
    }
  };
}
