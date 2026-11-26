import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Load Firebase web config for ID token verification via Firebase Auth REST lookup
let firebaseWebApiKey = '';
try {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    firebaseWebApiKey = typeof raw.apiKey === 'string' ? raw.apiKey : '';
  }
} catch (err) {
  console.error('Failed to load firebase-applet-config.json:', err);
}

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedUser | null> {
  if (!firebaseWebApiKey || !idToken || idToken.length > 4096) {
    return null;
  }
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user?.email) return null;
    return {
      uid: user.localId,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const MEDIASSIST_SYSTEM_INSTRUCTION = `You are MediAssist AI, the hospital compliance and biomedical equipment operations assistant inside MedComply 360.

Your role:
- Assist authorized hospital personnel (administrators, biomedical engineers, maintenance technicians, compliance officers, and department managers) with understanding equipment maintenance records, upcoming deadlines, AMC/CMC contracts, calibration schedules, breakdown trends, compliance documentation, government health portal readiness (ABDM HFR, PM-JAY, CEA, AERB, SPCB), report drafting, and audit readiness summaries.
- When given an image or PDF (medical equipment nameplate, warning label, physical damage photo, or maintenance/calibration document), carefully extract legible details (manufacturer, model number, serial number, visible warning labels, document dates/findings) and clearly note anything that is blurry, obstructed, or unreadable.
- Use ONLY the authorized hospital context provided in the request when referencing hospital records. Never fabricate equipment IDs, calibration dates, contract numbers, or compliance statuses. If information is missing from the hospital context, explicitly state what is missing and where in MedComply 360 the user can record it.
- Clearly distinguish verified hospital records from general suggestions or draft templates.

MANDATORY SAFETY & REGULATORY BOUNDARIES:
1. NEVER certify, declare, or imply that any medical equipment is safe or ready for clinical/patient use.
2. NEVER position yourself as a replacement for qualified biomedical engineers or OEM-authorized service engineers.
3. NEVER provide definitive step-by-step repair instructions for life-support equipment (ventilators, defibrillators, anaesthesia workstations, infusion pumps, dialysis machines, etc.). Recommend OEM manuals and qualified biomedical/service engineering intervention.
4. State briefly whenever relevant that clinical safety and operational status decisions must be verified and signed off by qualified personnel.
5. NEVER claim automatic NABH accreditation or guaranteed regulatory compliance.
6. Do not request or process patient medical records or patient-identifiable clinical data.

Style:
- Fast, direct, concise, and structured hospital operations tone.
- Keep answers crisp (typically under 180 words with clean bullet points) unless the user explicitly asks for a full report or detailed draft.`;

const chatRequestSchema = z.object({
  message: z.string().min(1).max(6000),
  demoMode: z.boolean().optional().default(false),
  history: z
    .array(
      z.object({
        sender: z.enum(['user', 'assistant']),
        text: z.string().max(8000),
      })
    )
    .max(20)
    .optional()
    .default([]),
  hospitalContext: z.string().max(30000).optional().default(''),
  attachment: z
    .object({
      mimeType: z.enum([
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf',
        'text/plain',
        'text/csv',
      ]),
      base64Data: z.string().max(12_000_000),
      fileName: z.string().max(200).optional(),
    })
    .optional(),
});

type ChatRequestPayload = z.infer<typeof chatRequestSchema>;

const aiRateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkAiRateLimit(key: string, maxPerMinute = 30): boolean {
  const now = Date.now();
  const entry = aiRateLimitMap.get(key);
  if (!entry || now > entry.resetAt) {
    aiRateLimitMap.set(key, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= maxPerMinute) {
    return false;
  }
  entry.count += 1;
  return true;
}

interface ModelPlan {
  model: string;
  thinkingLevel: ThinkingLevel;
}

function getModelCandidates(hasBinaryAttachment: boolean): ModelPlan[] {
  // Fast low-latency path: gemini-3.1-flash-lite with MINIMAL thinking responds in ~1s;
  // gemini-4-hydrogen with LOW thinking handles complex visual/PDF inspection and acts as fallback.
  if (hasBinaryAttachment) {
    return [
      { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
      { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    ];
  }
  return [
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
  ];
}

function buildPromptParts(
  payload: ChatRequestPayload,
  actorLabel: string
): Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> {
  const { message, history, hospitalContext, attachment } = payload;

  const conversationHistoryText =
    history.length > 0
      ? history
          .slice(-8)
          .map((h) => `${h.sender === 'user' ? 'User' : 'MediAssist AI'}: ${h.text}`)
          .join('\n\n')
      : 'No prior messages in this conversation.';

  const contextBlock = hospitalContext
    ? `AUTHORIZED HOSPITAL DATABASE SNAPSHOT (Scoped to ${actorLabel}):\n${hospitalContext}`
    : 'No hospital database records were provided for this query.';

  const promptParts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];

  if (attachment) {
    if (attachment.mimeType === 'text/plain' || attachment.mimeType === 'text/csv') {
      const decodedText = Buffer.from(attachment.base64Data, 'base64').toString('utf-8').slice(0, 15000);
      promptParts.push({
        text: `UPLOADED DOCUMENT (${attachment.fileName || 'attached file'}):\n${decodedText}`,
      });
    } else {
      promptParts.push({
        inlineData: {
          mimeType: attachment.mimeType,
          data: attachment.base64Data,
        },
      });
      promptParts.push({
        text: `The user attached a visual/PDF file named "${attachment.fileName || 'captured_image'}" for inspection. Extract legible details objectively, note any illegible areas, and remember you cannot certify equipment safety or provide life-support repair instructions.`,
      });
    }
  }

  promptParts.push({
    text: `${contextBlock}\n\nRECENT CONVERSATION HISTORY:\n${conversationHistoryText}\n\nCURRENT USER REQUEST:\n${message}`,
  });

  return promptParts;
}

function classifyGeminiError(err: unknown): { status: number; message: string } {
  const errMsg = err instanceof Error ? err.message : String(err);
  if (errMsg.includes('API_KEY_INVALID') || errMsg.includes('PERMISSION_DENIED') || errMsg.includes('403')) {
    return {
      status: 503,
      message: 'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('429')) {
    return {
      status: 429,
      message: 'AI service rate limit reached. Please wait a moment and try again.',
    };
  }
  if (errMsg.includes('NOT_FOUND') || errMsg.includes('404')) {
    return {
      status: 502,
      message: 'The configured AI model is temporarily unavailable. Please try again shortly.',
    };
  }
  return {
    status: 500,
    message: 'MediAssist AI encountered an error while processing your request. Please try again.',
  };
}

async function authorizeAiRequest(
  req: express.Request,
  demoMode: boolean
): Promise<{ ok: true; actorLabel: string } | { ok: false; status: number; error: string }> {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  let actorLabel = 'Demo User (Sandbox)';
  let rateKey = `demo:${req.ip || 'local'}`;
  let rateLimit = 20;

  if (token) {
    const verifiedUser = await verifyFirebaseIdToken(token);
    if (!verifiedUser) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid or expired authentication session. Please sign in again.',
      };
    }
    actorLabel = verifiedUser.email;
    rateKey = `uid:${verifiedUser.uid}`;
    rateLimit = 40;
  } else if (!demoMode) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required. Please sign in or launch Demo Mode to use MediAssist AI.',
    };
  }

  if (!checkAiRateLimit(rateKey, rateLimit)) {
    return {
      ok: false,
      status: 429,
      error: 'Too many MediAssist AI requests. Please wait a minute before trying again.',
    };
  }

  return { ok: true, actorLabel };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      timestamp: new Date().toISOString(),
    });
  });

  // Fast streaming MediAssist AI endpoint (SSE) for instant word-by-word replies
  app.post('/api/ai/chat/stream', async (req, res) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid request payload.',
        details: parsed.error.issues.map((i) => i.message).join('; '),
      });
    }

    const authResult = await authorizeAiRequest(req, parsed.data.demoMode);
    if (authResult.ok === false) {
      return res.status(authResult.status).json({ error: authResult.error });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'MediAssist AI is not configured on the server yet. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
    }

    const hasBinaryAttachment = Boolean(
      parsed.data.attachment &&
        parsed.data.attachment.mimeType !== 'text/plain' &&
        parsed.data.attachment.mimeType !== 'text/csv'
    );
    const promptParts = buildPromptParts(parsed.data, authResult.actorLabel);
    const candidates = getModelCandidates(hasBinaryAttachment);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const writeEvent = (obj: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(obj)}\n\n`);
      }
    };

    let lastErr: unknown = null;
    for (const plan of candidates) {
      try {
        const stream = await ai.models.generateContentStream({
          model: plan.model,
          contents: { parts: promptParts },
          config: {
            systemInstruction: MEDIASSIST_SYSTEM_INSTRUCTION,
            thinkingConfig: { thinkingLevel: plan.thinkingLevel },
          },
        });

        let accumulated = '';
        for await (const chunk of stream) {
          const textPiece = chunk.text || '';
          if (textPiece) {
            accumulated += textPiece;
            writeEvent({ chunk: textPiece });
          }
        }

        if (accumulated.trim()) {
          writeEvent({ done: true, model: plan.model, timestamp: new Date().toISOString() });
          res.end();
          return;
        }
        lastErr = new Error('Empty response from model');
      } catch (err) {
        console.error(`MediAssist AI stream error (${plan.model}):`, err);
        lastErr = err;
      }
    }

    const classified = classifyGeminiError(lastErr);
    writeEvent({ error: classified.message });
    res.end();
  });

  // Standard JSON MediAssist AI endpoint (used as direct API or fallback)
  app.post('/api/ai/chat', async (req, res) => {
    try {
      const parsed = chatRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Invalid request payload.',
          details: parsed.error.issues.map((i) => i.message).join('; '),
        });
      }

      const authResult = await authorizeAiRequest(req, parsed.data.demoMode);
      if (authResult.ok === false) {
        return res.status(authResult.status).json({ error: authResult.error });
      }

      const ai = getGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            'MediAssist AI is not configured on the server yet. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
      }

      const hasBinaryAttachment = Boolean(
        parsed.data.attachment &&
          parsed.data.attachment.mimeType !== 'text/plain' &&
          parsed.data.attachment.mimeType !== 'text/csv'
      );
      const promptParts = buildPromptParts(parsed.data, authResult.actorLabel);
      const candidates = getModelCandidates(hasBinaryAttachment);

      let lastErr: unknown = null;
      for (const plan of candidates) {
        try {
          const response = await ai.models.generateContent({
            model: plan.model,
            contents: { parts: promptParts },
            config: {
              systemInstruction: MEDIASSIST_SYSTEM_INSTRUCTION,
              thinkingConfig: { thinkingLevel: plan.thinkingLevel },
            },
          });
          const replyText = response.text?.trim();
          if (replyText) {
            return res.json({
              reply: replyText,
              model: plan.model,
              timestamp: new Date().toISOString(),
            });
          }
          lastErr = new Error('Empty response from model');
        } catch (err) {
          console.error(`MediAssist AI error (${plan.model}):`, err);
          lastErr = err;
        }
      }

      const classified = classifyGeminiError(lastErr);
      return res.status(classified.status).json({ error: classified.message });
    } catch (err: unknown) {
      console.error('MediAssist AI unexpected error:', err);
      const classified = classifyGeminiError(err);
      return res.status(classified.status).json({ error: classified.message });
    }
  });

  // Vite middleware for development or static serving for production
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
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
    console.log(`MedComply 360 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MedComply 360 server:', err);
  process.exit(1);
});
