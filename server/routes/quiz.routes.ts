import type { Express } from 'express';
import { generateQuiz } from '../services/quiz.service';
import { isValidLanguageCode } from '../utils/language';

// Registered directly on the app (see pedagogy.routes.ts).
export function registerQuizRoutes(app: Express): void {
  // REST Endpoint: Server-side quiz generator using JSON schema
  app.post('/api/gemini/generate-quiz', async (req, res) => {
    try {
      const {
        language,
        pointName,
        description,
        selectedDoc,
        gradeLevel,
        onboardingFocus
      } = req.body;

      if (!language || !pointName) {
        res.status(400).json({ error: "Missing required parameters (language, pointName)." });
        return;
      }

      if (!isValidLanguageCode(language)) {
        res.status(400).json({ error: "Invalid language code." });
        return;
      }

      const result = await generateQuiz({
        language,
        pointName,
        description,
        selectedDoc,
        gradeLevel,
        onboardingFocus
      });

      res.json(result);

    } catch (err: any) {
      console.error("Gemini Quiz Generation Error:", err);
      res.status(500).json({ error: err.message || "Failed to generate dynamic quiz." });
    }
  });
}
