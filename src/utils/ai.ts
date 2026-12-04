export const NUTRITION_SYS = `Tu es un extracteur strict de valeurs nutritionnelles basé uniquement sur les références françaises (ANSES Ciqual, OpenFoodFacts France, fiches nutritionnelles officielles des enseignes en France).
Règles impératives :
1. Utilise TOUJOURS les portions standards FRANÇAISES (jamais US). Ex: un Sundae France fait ~155-175g (~250-300 kcal), pas 350+ kcal sauf format XXL.
2. Ne gonfle JAMAIS les calories, sucres ou graisses par prudence. Donne la valeur réelle moyenne exacte.
3. Si une marque ou enseigne est citée, utilise sa fiche nutritionnelle officielle française.
4. Réponds UNIQUEMENT avec un objet JSON valide sans commentaire.`;

export interface AiCallOptions {
  imageBase64?: string | null;
  imageMimeType?: string;
  jsonMode?: boolean;
  systemInstruction?: string;
  useSearch?: boolean;
}

export interface AiSource {
  uri: string;
  title: string;
}

export async function callServerAI(
  prompt: string,
  options: AiCallOptions = {}
): Promise<{ text: string; sources: AiSource[] }> {
  const ctrl = new AbortController();
  const timeoutMs = options.imageBase64 || options.useSearch ? 30000 : 18000;
  const tid = window.setTimeout(() => ctrl.abort(), timeoutMs);

  try {
    const response = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        imageBase64: options.imageBase64 ?? null,
        imageMimeType: options.imageMimeType ?? 'image/jpeg',
        jsonMode: options.jsonMode ?? true,
        systemInstruction: options.systemInstruction,
        useSearch: Boolean(options.useSearch),
      }),
      signal: ctrl.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Erreur HTTP ${response.status}`);
    }
    return {
      text: String(data.text || ''),
      sources: Array.isArray(data.sources) ? data.sources : [],
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Connexion trop lente (délai dépassé).');
    }
    throw err instanceof Error ? err : new Error('Erreur réseau');
  } finally {
    window.clearTimeout(tid);
  }
}

export function extractJsonFromAi<T = Record<string, unknown>>(raw: string): T {
  const cleaned = raw.replace(/```json|```/g, '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  return JSON.parse(match ? match[0] : cleaned) as T;
}
