import type { Express } from 'express';
import { generatePedagogy } from '../services/pedagogy.service';
import { isValidLanguageCode } from '../utils/language';

// Registered directly on the app (not through a sub-router) so the routing table, and
// therefore 404/OPTIONS/fallback behaviour, stays exactly as in the PRE server.
export function registerPedagogyRoutes(app: Express): void {
  // REST Endpoint: Server-side grounded Gemini generator
  app.post('/api/gemini/generate-pedagogy', async (req, res) => {
    try {
      const {
        language,
        pointName,
        eraLabel,
        regionLabel,
        period,
        description,
        format,
        duration,
        gradeLevel,
        curriculum,
        selectedDoc,
        selectedBib,
        onboardingFocus
      } = req.body;

      if (!language || !pointName || !format) {
        res.status(400).json({ error: "Missing required parameters (language, pointName, format)." });
        return;
      }

      if (!isValidLanguageCode(language)) {
        res.status(400).json({ error: "Invalid language code." });
        return;
      }

      const result = await generatePedagogy({
        language,
        pointName,
        eraLabel,
        regionLabel,
        period,
        description,
        format,
        duration,
        gradeLevel,
        curriculum,
        selectedDoc,
        selectedBib,
        onboardingFocus
      });

      res.json(result);

    } catch (err: any) {
      console.error("Gemini Generation Error:", err);
      res.status(500).json({ error: err.message || "Internal server error occurred while prompting model." });
    }
  });
}
