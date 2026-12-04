import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Clé GEMINI_API_KEY manquante dans les Secrets de l’application.');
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

interface AiGenerateBody {
  prompt?: string;
  imageBase64?: string | null;
  imageMimeType?: string;
  jsonMode?: boolean;
  systemInstruction?: string;
  useSearch?: boolean;
}

app.post('/api/ai/generate', async (req, res) => {
  try {
    const body = (req.body || {}) as AiGenerateBody;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const imageBase64 = typeof body.imageBase64 === 'string' && body.imageBase64.length > 0 ? body.imageBase64 : null;
    const imageMimeType = typeof body.imageMimeType === 'string' && body.imageMimeType.startsWith('image/')
      ? body.imageMimeType
      : 'image/jpeg';

    if (!prompt && !imageBase64) {
      res.status(400).json({ error: 'Une description ou une image est requise.' });
      return;
    }

    const ai = getGeminiClient();
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (prompt) {
      parts.push({ text: prompt });
    }
    if (imageBase64) {
      parts.push({
        inlineData: {
          mimeType: imageMimeType,
          data: imageBase64,
        },
      });
    }

    const runCall = async (withSearch: boolean) => {
      const config: Record<string, unknown> = {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      };
      if (body.systemInstruction) {
        config.systemInstruction = body.systemInstruction;
      }
      if (withSearch) {
        config.tools = [{ googleSearch: {} }];
      } else if (body.jsonMode) {
        config.responseMimeType = 'application/json';
      }

      return ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts }],
        config,
      });
    };

    let response;
    if (body.useSearch) {
      try {
        response = await runCall(true);
      } catch {
        response = await runCall(false);
      }
    } else {
      response = await runCall(false);
    }

    const text = (response.text ?? '').trim();
    if (!text) {
      res.status(502).json({ error: 'Réponse vide du modèle Gemini.' });
      return;
    }

    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const sources = groundingChunks
      .map((c) => c.web)
      .filter((w): w is { uri?: string; title?: string } => Boolean(w?.uri))
      .map((w) => ({ uri: w.uri as string, title: w.title || w.uri || 'Source' }));

    res.json({ text, sources });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur serveur IA';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LifeOS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
