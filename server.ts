import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const SCHEDULE_FIXER_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Kort, tydelig dansk opsummering af vagtplanens tilstand og de vigtigste fund.',
    },
    healthScore: {
      type: 'integer',
      description: 'Samlet sundhedsscore fra 0 til 100 for vagtplanen.',
    },
    issues: {
      type: 'array',
      description: 'Liste over fundne fejl, uoverensstemmelser eller ønskede rettelser i vagtplanen.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Unikt kort ID fx issue-1' },
          severity: {
            type: 'string',
            enum: ['critical', 'warning', 'info'],
            description: 'Alvorlighedsgrad: critical for reelle fejl/overbooking/tidskonflikt, warning for mangler/ubalance, info for oprydning/forbedring.',
          },
          category: {
            type: 'string',
            enum: ['capacity', 'timing', 'duplicate', 'youth', 'tasks', 'waitlist', 'event', 'contact'],
          },
          title: { type: 'string', description: 'Kort dansk overskrift på fejlen eller rettelsen.' },
          description: { type: 'string', description: 'Konkret forklaring på dansk om hvad problemet er og hvorfor det bør rettes.' },
          canAutoFix: { type: 'boolean', description: 'Om der medfølger en sikker, automatisk rettelse.' },
          fix: {
            type: 'object',
            description: 'Kun udfyldt når canAutoFix er true. Indeholder den præcise rettelse.',
            properties: {
              actionType: {
                type: 'string',
                enum: [
                  'update_shift',
                  'update_task',
                  'update_event',
                  'remove_duplicate_assignee',
                  'promote_waitlist',
                  'create_default_task',
                  'delete_empty_day',
                  'delete_empty_shift',
                ],
              },
              targetId: {
                type: 'string',
                description: 'Det eksakte Firestore ID (shiftId, taskId, dayId eller eventId) fra input-dataene.',
              },
              preview: {
                type: 'string',
                description: 'Kort, letlæselig dansk beskrivelse af præcis hvad der ændres (før -> efter).',
              },
              shiftName: { type: 'string' },
              startTime: { type: 'string' },
              endTime: { type: 'string' },
              maxHelpers: { type: 'integer' },
              maxYouth: { type: 'integer' },
              disableSelfSignup: { type: 'boolean' },
              handoverNote: { type: 'string' },
              taskTitle: { type: 'string' },
              taskDescription: { type: 'string' },
              taskOrder: { type: 'integer' },
              meetingPoint: { type: 'string' },
              coordinatorPhone: { type: 'string' },
              reminderExtraNote: { type: 'string' },
              volunteerName: { type: 'string' },
              waitlistEntryId: { type: 'string' },
            },
            required: ['actionType', 'targetId', 'preview'],
          },
        },
        required: ['id', 'severity', 'category', 'title', 'description', 'canAutoFix'],
      },
    },
  },
  required: ['summary', 'healthScore', 'issues'],
};

const SYSTEM_INSTRUCTION = `Du er en skarp og hjælpsom AI-vagtplanlægger for FC Skanderborgs madbod (ca. 300 frivillige).
Din opgave er at gennemgå den tilsendte vagtplan (JSON) for det valgte arrangement, finde reelle fejl og uhensigtsmæssigheder, og foreslå præcise, sikre rettelser som en admin kan godkende med ét klik.

Kontekst og tommelfingerregler for FC Skanderborg Madbod:
- Der er typisk 3 vagter på en dag á ca. 4 timer (fx formiddag, eftermiddag, aften).
- Der må typisk max være ca. 24 personer på en vagt (maxHelpers: 24).
- Både unge (13-17 år) og voksne kan tilmelde sig, og der bør være et fornuftigt max antal unge per vagt (fx 6-8 ud af 24, så der altid er voksne på vagten).
- Unge (13-17 år) skal have en forælder/værge som nødkontakt.
- Hvis en vagt har ledige pladser og der står personer på ventelisten, bør de rykkes ind (promote_waitlist), forudsat alderskvote overholdes.
- Tjek især for:
  1. Dobbeltbookinger (samme person på samme vagt flere gange eller på overlappende vagter samme dag).
  2. Tidsfejl (sluttid før/lig starttid, manglende eller forkert formateret tidspunkt HH:mm, overlappende vagter).
  3. Dublerede datoer (fx samme dato oprettet to gange - foreslå kun delete_empty_day hvis den dublerede dato har 0 vagter!).
  4. Manglende eller skæve vagtgrænser (maxHelpers / maxYouth mangler eller er overskredet).
  5. Unge uden nødkontakt eller vagter kun med unge uden voksne.
  6. Vagter uden opgaver (create_default_task) eller tomme overflødige vagter (delete_empty_shift kun hvis 0 tilmeldte).
  7. Stavefejl, rodede vagt-/opgavenavne eller ulogisk opgave-rækkefølge (taskOrder).
  8. Manglende mødested eller vagtleder-telefon på arrangementet til 24-timers påmindelser.
  9. Manglende telefon/e-mail på frivillige (canAutoFix: false, så admin ved hvem der mangler data).

SIKKERHEDSREGLER (KRITISK):
- Brug KUN eksakte targetId'er fra de medsendte data. Opfind aldrig ID'er.
- Foreslå ALDRIG sletning af dage med vagter eller vagter med tilmeldte frivillige.
- Hvis admin har skrevet en konkret instruktion (userInstruction), skal du prioritere at generere de præcise rettelser, admin beder om, OG stadig kort nævne eventuelle kritiske fejl du opdager.
- Returnér kun de felter i fix-objektet der faktisk skal ændres for den valgte actionType.
- Svar altid på klart, naturligt og venligt dansk.
- Hvis vagtplanen ser helt fejlfri ud, så sig det tydeligt med høj healthScore (90-100) og tom eller kort issues-liste.`;

async function callGeminiWithRetry(prompt: string, maxRetries = 2) {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: {
          thinking_level: 'medium',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SCHEDULE_FIXER_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new Error('AI returnerede et tomt svar.');
      }
      return JSON.parse(rawText);
    } catch (err: unknown) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const retryable = status === 429 || (typeof status === 'number' && status >= 500);
      if (attempt < maxRetries && retryable) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      break;
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.post('/api/ai/schedule-fixer', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'GEMINI_API_KEY mangler på serveren. Tjek API-nøglen under Settings > Secrets.',
        });
      }

      const { scheduleSnapshot, userInstruction } = req.body || {};
      if (!scheduleSnapshot || typeof scheduleSnapshot !== 'object' || !scheduleSnapshot.event?.id) {
        return res.status(400).json({
          error: 'Ugyldigt vagtplan-data sendt til AI-analysen. Vælg et arrangement først.',
        });
      }

      const cleanInstruction =
        typeof userInstruction === 'string' ? userInstruction.trim().slice(0, 1000) : '';

      const promptParts = [
        cleanInstruction
          ? `ADMIN-INSTRUKTION (prioritér denne ønske/rettelse):\n${cleanInstruction}\n`
          : 'OPGAVE: Lav en grundig fejlfinding og kvalitetstjek af hele denne vagtplan og foreslå konkrete, sikre rettelser.\n',
        'VAGTPLAN-DATA (JSON):',
        JSON.stringify(scheduleSnapshot),
      ];

      const result = await callGeminiWithRetry(promptParts.join('\n'));
      return res.json(result);
    } catch (err: unknown) {
      console.error('AI schedule-fixer fejl:', err);
      const errObj = err as { status?: number; message?: string };
      const status = errObj?.status;
      if (status === 400 || status === 403) {
        return res.status(status).json({
          error:
            'Kunne ikke godkende Gemini API-nøglen. Kontrollér venligst din nøgle i Settings > Secrets.',
        });
      }
      if (status === 429) {
        return res.status(429).json({
          error: 'AI-tjenesten har nået sin midlertidige grænse. Vent et øjeblik og prøv igen.',
        });
      }
      return res.status(500).json({
        error: errObj?.message || 'Der opstod en fejl under AI-analysen af vagtplanen.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
