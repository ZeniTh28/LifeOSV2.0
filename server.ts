import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('etag', false);
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));
app.use((req, res, next) => {
  const isApi = req.path.startsWith('/api/');
  const isHtml = (req.method === 'GET' || req.method === 'HEAD') && !isApi && (req.path === '/' || req.path.endsWith('.html') || !path.extname(req.path));
  if (isApi || isHtml) {
    const origSetHeader = res.setHeader.bind(res);
    res.setHeader = ((name: string, value: number | string | readonly string[]) => {
      const low = String(name).toLowerCase();
      if (low === 'etag') return res;
      if (low === 'cache-control') {
        return origSetHeader(name, 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      }
      return origSetHeader(name, value);
    }) as typeof res.setHeader;
    origSetHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    origSetHeader('Pragma', 'no-cache');
    origSetHeader('Expires', '0');
  }
  next();
});

function getGeminiClient(overrideKey?: string): GoogleGenAI {
  const apiKey = (overrideKey && overrideKey.trim()) || process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Clé GEMINI_API_KEY manquante dans les Secrets ou dans les paramètres IA.');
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

interface MealDuelBody {
  prompt?: string;
  systemInstruction?: string;
  photoA?: string | null;
  photoB?: string | null;
  customApiKey?: string;
}

app.post('/api/meals/duel', async (req, res) => {
  try {
    const body = (req.body || {}) as MealDuelBody;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt && !body.photoA && !body.photoB) {
      res.status(400).json({ error: 'Deux plats (texte, fiche ou photo) requis.' });
      return;
    }
    const ai = getGeminiClient(typeof body.customApiKey === 'string' ? body.customApiKey : undefined);
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (prompt) parts.push({ text: prompt });
    if (typeof body.photoA === 'string' && body.photoA.length > 20) {
      parts.push({ text: 'Image du PLAT A :' });
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: body.photoA } });
    }
    if (typeof body.photoB === 'string' && body.photoB.length > 20) {
      parts.push({ text: 'Image du PLAT B :' });
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: body.photoB } });
    }

    let text = '';
    let lastErr: unknown = null;
    for (const mdl of ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen']) {
      try {
        const cfg: Record<string, unknown> = {
          responseMimeType: 'application/json',
          ...(body.systemInstruction ? { systemInstruction: body.systemInstruction } : {}),
        };
        if (mdl === 'gemini-4-hydrogen') cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        const response = await ai.models.generateContent({
          model: mdl,
          contents: [{ role: 'user', parts }],
          config: cfg,
        });
        text = (response.text ?? '').trim();
        if (text) break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!text) {
      if (lastErr) throw lastErr;
      res.status(502).json({ error: 'Réponse vide du comparateur IA.' });
      return;
    }
    res.json({ text });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur comparateur IA';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: message });
  }
});

interface MealFridgeBody {
  ingredients?: string;
  photoB64?: string | null;
  remaining?: { kcal?: number; prot?: number; carb?: number; fat?: number };
  customApiKey?: string;
}

app.post('/api/meals/fridge', async (req, res) => {
  try {
    const body = (req.body || {}) as MealFridgeBody;
    const ingredients = typeof body.ingredients === 'string' ? body.ingredients.trim() : '';
    const photoB64 = typeof body.photoB64 === 'string' && body.photoB64.length > 20 ? body.photoB64 : null;
    if (!ingredients && !photoB64) {
      res.status(400).json({ error: 'Indique au moins un ingrédient ou prends une photo du frigo.' });
      return;
    }
    const ai = getGeminiClient(typeof body.customApiKey === 'string' ? body.customApiKey : undefined);
    const rem = body.remaining || {};
    const promptText = `Tu es un chef nutritionniste français pratique et anti-gaspi.
Ingrédients disponibles : ${ingredients || '(voir photo du frigo)'}.
Macros restantes aujourd'hui : ${Math.round(Number(rem.kcal ?? 700))} kcal, ${Math.round(Number(rem.prot ?? 50))} g protéines, ${Math.round(Number(rem.carb ?? 80))} g glucides, ${Math.round(Number(rem.fat ?? 25))} g lipides.
Propose exactement 3 recettes réalistes, rapides et savoureuses utilisant prioritairement ces ingrédients (tu peux tolérer sel/poivre/épices/huile basique) et calibrées au mieux sur les macros restantes.
Réponds UNIQUEMENT en JSON valide : {"recipes":[{"title":"...","timeMin":15,"kcal":520,"prot":42,"carb":48,"fat":14,"ingredients":[{"name":"Poulet","grams":160}],"steps":["Étape 1","Étape 2","Étape 3"]}]}`;

    let text = '';
    let lastErr: unknown = null;
    if (!photoB64) {
      try {
        const inter = await Promise.race([
          ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: promptText,
            response_format: { type: 'text', mime_type: 'application/json' },
            store: false,
          }),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 18000)),
        ]);
        text = (inter.output_text ?? '').trim();
      } catch (e) {
        lastErr = e;
      }
    }
    if (!text) {
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [{ text: promptText }];
      if (photoB64) parts.push({ inlineData: { mimeType: 'image/jpeg', data: photoB64 } });
      for (const mdl of ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen']) {
        try {
          const cfg: Record<string, unknown> = { responseMimeType: 'application/json' };
          if (mdl === 'gemini-4-hydrogen') cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
          const r = await ai.models.generateContent({ model: mdl, contents: [{ role: 'user', parts }], config: cfg });
          text = (r.text ?? '').trim();
          if (text) break;
        } catch (e) {
          lastErr = e;
        }
      }
    }
    if (!text) {
      if (lastErr) throw lastErr;
      res.status(502).json({ error: 'Réponse vide du mode Frigo IA.' });
      return;
    }
    res.json({ text });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur Frigo IA';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: message });
  }
});

interface AnimeAiBody {
  prompt?: string;
  systemInstruction?: string;
  jsonMode?: boolean;
  schema?: Record<string, unknown>;
  customApiKey?: string;
}

async function handleStructuredAi(req: express.Request, res: express.Response) {
  try {
    const body = (req.body || {}) as AnimeAiBody;
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'Prompt requis.' });
      return;
    }

    const customKey = typeof body.customApiKey === 'string' ? body.customApiKey.trim() : '';
    const ai = getGeminiClient(customKey || undefined);

    const runInteraction = async (model: string, timeoutMs: number, withThinking: boolean) => {
      const call = ai.interactions.create({
        model,
        input: prompt,
        ...(body.systemInstruction ? { system_instruction: body.systemInstruction } : {}),
        ...(withThinking ? { generation_config: { thinking_level: 'low' } } : {}),
        ...(body.jsonMode
          ? {
              response_format: body.schema
                ? { type: 'text', mime_type: 'application/json', schema: body.schema }
                : { type: 'text', mime_type: 'application/json' },
            }
          : {}),
        store: false,
      });
      return Promise.race([
        call,
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`Timeout ${model} (${timeoutMs}ms)`)), timeoutMs)),
      ]);
    };

    let interaction;
    try {
      interaction = await runInteraction('gemini-3.5-flash-lite', 25000, false);
    } catch {
      interaction = await runInteraction('gemini-4-hydrogen', 25000, true);
    }

    const text = (interaction.output_text ?? '').trim();
    if (!text) {
      res.status(502).json({ error: 'Réponse vide du modèle Gemini.' });
      return;
    }
    res.json({ text });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur IA';
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: message });
  }
}

app.post('/api/anime/ai', handleStructuredAi);
app.post('/api/games/ai', handleStructuredAi);

/* === INTERNAL SERIESGRAPH / IMDB / ANILIST / JIKAN AGGREGATOR === */
interface EpisodePoint {
  ep: number;
  title: string;
  rating: number | null;
  votes: number | null;
}
interface SeasonBlock {
  season: number;
  episodes: EpisodePoint[];
}
interface SimilarAnime {
  title: string;
  anilistId: number | null;
  malId: number | null;
  cover: string | null;
  score: number | null;
  genres: string[];
}
interface SeriesGraphPayload {
  query: string;
  title: string;
  titleEn: string | null;
  cover: string | null;
  banner: string | null;
  synopsis: string | null;
  genres: string[];
  studio: string | null;
  year: number | null;
  episodesCount: number | null;
  sgScore: number | null;
  sgScoreExact: number | null;
  sgVotes: number | null;
  ratingSource: 'seriesgraph' | 'public' | 'tvmaze';
  imdbId: string | null;
  imdbScore: number | null;
  imdbVotes: number | null;
  malId: number | null;
  malScore: number | null;
  anilistId: number | null;
  anilistScore: number | null;
  tmdbId: number | null;
  imdbUrl: string | null;
  seriesGraphUrl: string | null;
  sourceLabel: string;
  seasons: SeasonBlock[];
  sgSeasons: SeasonBlock[];
  publicSeasons: SeasonBlock[];
  similar: SimilarAnime[];
  fetchedAt: number;
}

const sgCache = new Map<string, { ts: number; data: SeriesGraphPayload }>();
const SG_TTL_MS = 30 * 60 * 1000;

async function fetchJsonTimeout(url: string, opts: RequestInit = {}, timeoutMs = 8000): Promise<unknown> {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!r.ok) return null;
    return await r.json().catch(() => null);
  } catch {
    return null;
  } finally {
    clearTimeout(tid);
  }
}

async function fetchTextTimeout(url: string, opts: RequestInit = {}, timeoutMs = 8500): Promise<string | null> {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { ...opts, signal: ctrl.signal });
    if (!r.ok) return null;
    return await r.text().catch(() => null);
  } catch {
    return null;
  } finally {
    clearTimeout(tid);
  }
}

const ANIME_SEARCH_ALIASES: Record<string, string> = {
  'attaque des titans': 'Attack on Titan',
  "l'attaque des titans": 'Attack on Titan',
  'shingeki no kyojin': 'Attack on Titan',
  'evangelion': 'Neon Genesis Evangelion',
  'jujitsu kaisen': 'Jujutsu Kaisen',
  'jujutsu kaisen': 'Jujutsu Kaisen',
  'jjk': 'Jujutsu Kaisen',
  "jojo's bizarre adventures": "JoJo's Bizarre Adventure",
  'jojo': "JoJo's Bizarre Adventure",
  'valkyrie apocalypse': 'Record of Ragnarok',
  'seraph of the end': 'Seraph of the End',
  'seven deadly sins': 'The Seven Deadly Sins',
  'the eminence in shadow': 'The Eminence in Shadow',
  'fullmetal alchemist brotherhood': 'Fullmetal Alchemist: Brotherhood',
  'fullmetal alchemist 2003': 'Fullmetal Alchemist',
  'hxh 1999': 'Hunter x Hunter',
  'hunter x hunter': 'Hunter x Hunter',
  'demon slayer': 'Demon Slayer: Kimetsu no Yaiba',
  're:zero': 'Re:Zero - Starting Life in Another World',
  'rezero': 'Re:Zero - Starting Life in Another World',
  'my hero academia': 'My Hero Academia',
  'mha': 'My Hero Academia',
  'aot': 'Attack on Titan',
  'snk': 'Attack on Titan',
  'fmab': 'Fullmetal Alchemist: Brotherhood',
  "les carnets de l'apothicaire": 'The Apothecary Diaries',
  'carnets de lapothicaire': 'The Apothecary Diaries',
  'moi quand je me reincarne en slime': 'That Time I Got Reincarnated as a Slime',
  'slime': 'That Time I Got Reincarnated as a Slime',
  'oshi no ko': 'Oshi no Ko',
  'frieren': 'Frieren: Beyond Journey\'s End',
  'violet evergarden': 'Violet Evergarden',
  'kaguya sama': 'Kaguya-sama: Love Is War',
  'cyberpunk edgerunners': 'Cyberpunk: Edgerunners',
};

function cleanQueryTitle(raw: string): string {
  const lower = raw.trim().replace(/[’‘]/g, "'").toLowerCase();
  if (ANIME_SEARCH_ALIASES[lower]) return ANIME_SEARCH_ALIASES[lower];
  return raw.replace(/[’‘]/g, "'").replace(/\([^)]*\)/g, '').trim();
}

async function fetchAniListData(searchName: string) {
  const gql = `query ($search: String) {
    Media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
      id idMal
      title { romaji english native }
      coverImage { extraLarge large }
      bannerImage
      description(asHtml: false)
      genres
      averageScore
      episodes
      seasonYear
      studios(isMain: true) { nodes { name } }
      externalLinks { site url }
      recommendations(perPage: 8, sort: RATING_DESC) {
        nodes {
          mediaRecommendation {
            id idMal
            title { romaji english }
            coverImage { medium large }
            averageScore
            genres
          }
        }
      }
    }
  }`;
  const res = (await fetchJsonTimeout('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query: gql, variables: { search: searchName } }),
  }, 4500)) as { data?: { Media?: Record<string, unknown> } } | null;
  return res?.data?.Media ?? null;
}

async function fetchArmIds(source: 'anilist' | 'myanimelist', id: number): Promise<{ imdb?: string; themoviedb?: number; myanimelist?: number } | null> {
  const d = (await fetchJsonTimeout(`https://arm.haglund.dev/api/v2/ids?source=${source}&id=${id}`, {}, 3500)) as Record<string, unknown> | null;
  if (!d) return null;
  return {
    imdb: typeof d.imdb === 'string' && /^tt\d+$/i.test(d.imdb) ? d.imdb : undefined,
    themoviedb: typeof d.themoviedb === 'number' ? d.themoviedb : (typeof d.themoviedb === 'string' ? parseInt(d.themoviedb, 10) || undefined : undefined),
    myanimelist: typeof d.myanimelist === 'number' ? d.myanimelist : undefined,
  };
}

interface SgSearchResult {
  id?: number;
  name?: string;
  original_name?: string;
  original_language?: string;
  genre_ids?: number[];
  vote_count?: number;
  vote_average?: number;
  first_air_date?: string;
  poster_path?: string;
  backdrop_path?: string;
  overview?: string;
}

async function searchSeriesGraphShow(queries: string[]): Promise<SgSearchResult | null> {
  const seen = new Set<string>();
  for (const q of queries.map((x) => x.trim()).filter(Boolean)) {
    const key = q.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const data = (await fetchJsonTimeout(
      `https://seriesgraph.com/api/shows/search?searchTerm=${encodeURIComponent(q)}`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } },
      4000,
    )) as { results?: SgSearchResult[] } | null;
    const list = Array.isArray(data?.results) ? data.results : [];
    if (!list.length) continue;
    // Prefer Japanese animated series, then any animated show, else highest vote_count
    const jpAnime = list.find((s) => s.original_language === 'ja' && (s.genre_ids || []).includes(16));
    if (jpAnime) return jpAnime;
    const anyAnime = list.find((s) => (s.genre_ids || []).includes(16));
    if (anyAnime) return anyAnime;
    return list[0];
  }
  return null;
}

function parseSgSeasonBlocks(raw: unknown, mode: 'community' | 'public'): SeasonBlock[] {
  const bySeason = new Map<number, EpisodePoint[]>();
  if (!Array.isArray(raw)) return [];
  for (const sb of raw as Array<{
    season_number?: number;
    episodes?: Array<{
      episode_number?: number;
      season_number?: number;
      name?: string;
      vote_average?: number | null;
      num_votes?: number | null;
      imdb_rating?: number | null;
      imdb_votes?: number | null;
      community_avg?: number | null;
      community_count?: number | null;
    }>;
  }>) {
    const blockSeason = typeof sb.season_number === 'number' ? sb.season_number : null;
    for (const ep of sb.episodes || []) {
      const sNum = typeof ep.season_number === 'number' && ep.season_number > 0
        ? ep.season_number
        : (blockSeason ?? 1);
      if (sNum <= 0) continue; // skip Specials S0
      const epNum = typeof ep.episode_number === 'number' ? ep.episode_number : 0;
      if (!epNum) continue;

      let rawRating: number | null = null;
      let votes: number | null = null;
      if (mode === 'community') {
        rawRating = typeof ep.community_avg === 'number' && ep.community_avg > 0
          ? ep.community_avg
          : (typeof ep.vote_average === 'number' && ep.vote_average > 0 ? ep.vote_average : null);
        votes = typeof ep.community_count === 'number'
          ? ep.community_count
          : (typeof ep.num_votes === 'number' ? ep.num_votes : null);
      } else {
        rawRating = typeof ep.imdb_rating === 'number' && ep.imdb_rating > 0
          ? ep.imdb_rating
          : (typeof ep.vote_average === 'number' && ep.vote_average > 0 ? ep.vote_average : null);
        votes = typeof ep.imdb_votes === 'number'
          ? ep.imdb_votes
          : (typeof ep.num_votes === 'number' ? ep.num_votes : null);
      }

      if (!bySeason.has(sNum)) bySeason.set(sNum, []);
      bySeason.get(sNum)!.push({
        ep: epNum,
        title: ep.name || `Épisode ${epNum}`,
        rating: rawRating !== null ? +rawRating.toFixed(1) : null,
        votes,
      });
    }
  }
  const seasons: SeasonBlock[] = [];
  for (const [season, eps] of [...bySeason.entries()].sort((a, b) => a[0] - b[0])) {
    eps.sort((a, b) => a.ep - b.ep);
    if (eps.some((e) => e.rating !== null)) {
      seasons.push({ season, episodes: eps });
    }
  }
  return seasons;
}

async function fetchSeriesGraphShowAndSeasons(tmdbId: number): Promise<{
  show: { name?: string; vote_average?: number; vote_count?: number; poster_path?: string; backdrop_path?: string; first_air_date?: string; overview?: string } | null;
  sgScore: number | null;
  sgScoreExact: number | null;
  sgVotes: number | null;
  malScore: number | null;
  malIdFromSg: number | null;
  sgSeasons: SeasonBlock[];
  publicSeasons: SeasonBlock[];
}> {
  const sgHeaders = { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' } };
  const [communityRaw, communitySeasonsRaw, showRaw, publicSeasonsRaw, pageHtml] = await Promise.all([
    fetchJsonTimeout(`https://seriesgraph.com/api/community-ratings/${tmdbId}`, sgHeaders, 4500),
    fetchJsonTimeout(`https://seriesgraph.com/api/community-ratings/${tmdbId}/season-ratings`, sgHeaders, 4500),
    fetchJsonTimeout(`https://seriesgraph.com/api/shows/${tmdbId}`, sgHeaders, 4000),
    fetchJsonTimeout(`https://seriesgraph.com/api/shows/${tmdbId}/season-ratings`, sgHeaders, 4500),
    fetchTextTimeout(`https://seriesgraph.com/show/${tmdbId}`, { headers: { 'User-Agent': 'Mozilla/5.0' } }, 3500),
  ]);

  let malScore: number | null = null;
  let malIdFromSg: number | null = null;
  if (pageHtml) {
    const cleanHtml = pageHtml.replace(/\\"/g, '"');
    const mm = cleanHtml.match(/"malInfo":\s*\{([^}]+)\}/);
    if (mm) {
      const scM = mm[1].match(/"score":\s*([0-9.]+)/);
      const idM = mm[1].match(/"malId":\s*(\d+)/);
      if (scM) malScore = +parseFloat(scM[1]).toFixed(2);
      if (idM) malIdFromSg = parseInt(idM[1], 10);
    }
  }

  const comm = (communityRaw && typeof communityRaw === 'object' ? communityRaw : null) as {
    overallAvg?: number | string | null;
    totalRaters?: number | null;
  } | null;
  const rawSgAvg = comm?.overallAvg !== undefined && comm?.overallAvg !== null ? parseFloat(String(comm.overallAvg)) : NaN;
  const sgScoreExact = !isNaN(rawSgAvg) && rawSgAvg > 0 ? +rawSgAvg.toFixed(2) : null;
  const sgScore = sgScoreExact !== null ? +sgScoreExact.toFixed(1) : null;
  const sgVotes = typeof comm?.totalRaters === 'number' && comm.totalRaters > 0 ? comm.totalRaters : null;

  const show = (showRaw && typeof showRaw === 'object' ? showRaw : null) as {
    name?: string;
    vote_average?: number;
    vote_count?: number;
    poster_path?: string;
    backdrop_path?: string;
    first_air_date?: string;
    overview?: string;
  } | null;

  let sgSeasons = parseSgSeasonBlocks(communitySeasonsRaw, 'community');
  const publicSeasons = parseSgSeasonBlocks(publicSeasonsRaw, 'public');
  const sgFromPublicLayout = parseSgSeasonBlocks(publicSeasonsRaw, 'community');
  if (sgFromPublicLayout.length > sgSeasons.length) {
    sgSeasons = sgFromPublicLayout;
  }

  return { show, sgScore, sgScoreExact, sgVotes, malScore, malIdFromSg, sgSeasons, publicSeasons };
}

async function resolveImdbIdFallback(titleCandidates: string[], externalLinks: Array<{ url?: string }> = []): Promise<string | null> {
  for (const l of externalLinks) {
    const m = typeof l?.url === 'string' ? l.url.match(/imdb\.com\/title\/(tt\d+)/i) : null;
    if (m) return m[1];
  }
  for (const q of titleCandidates.filter(Boolean).slice(0, 2)) {
    const slug = q.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!slug) continue;
    const first = slug[0] || 'a';
    const url = `https://v3.sg.media-imdb.com/suggestion/${first}/${encodeURIComponent(q)}.json`;
    const data = (await fetchJsonTimeout(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    }, 3500)) as { d?: Array<{ id?: string; qid?: string; l?: string }> } | null;
    const list = Array.isArray(data?.d) ? data.d : [];
    const tvHit = list.find((x) => x.id?.startsWith('tt') && /tvSeries|tvMiniSeries/i.test(x.qid || ''));
    if (tvHit?.id) return tvHit.id;
    const anyHit = list.find((x) => x.id?.startsWith('tt'));
    if (anyHit?.id) return anyHit.id;
  }
  return null;
}

type TvMazeShow = { id?: number; rating?: { average?: number }; externals?: { imdb?: string } } | null;

async function fetchTvMazeFallback(imdbId: string | null, query: string): Promise<{ score: number | null; imdbId: string | null; seasons: SeasonBlock[] }> {
  let show: TvMazeShow = null;
  if (imdbId) {
    show = (await fetchJsonTimeout(`https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(imdbId)}`, {}, 3500)) as TvMazeShow;
  }
  if (!show?.id && query) {
    show = (await fetchJsonTimeout(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(query)}`, {}, 3500)) as TvMazeShow;
  }
  if (!show?.id) return { score: null, imdbId: null, seasons: [] };

  const eps = (await fetchJsonTimeout(`https://api.tvmaze.com/shows/${show.id}/episodes`, {}, 4000)) as Array<{
    season?: number;
    number?: number;
    name?: string;
    rating?: { average?: number | null };
  }> | null;
  const resolvedImdb = show.externals?.imdb || null;
  if (!Array.isArray(eps) || !eps.length) {
    return { score: show.rating?.average ?? null, imdbId: resolvedImdb, seasons: [] };
  }

  const map = new Map<number, EpisodePoint[]>();
  for (const ep of eps) {
    const sNum = ep.season || 1;
    const eNum = ep.number || 0;
    if (!eNum) continue;
    if (!map.has(sNum)) map.set(sNum, []);
    map.get(sNum)!.push({
      ep: eNum,
      title: ep.name || `Épisode ${eNum}`,
      rating: typeof ep.rating?.average === 'number' ? +ep.rating.average.toFixed(1) : null,
      votes: null,
    });
  }
  const seasons: SeasonBlock[] = [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([season, episodes]) => ({ season, episodes: episodes.sort((a, b) => a.ep - b.ep) }))
    .filter((s) => s.episodes.some((e) => e.rating !== null));

  return { score: typeof show.rating?.average === 'number' ? +show.rating.average.toFixed(1) : null, imdbId: resolvedImdb, seasons };
}

app.get('/api/anime/seriesgraph', async (req, res) => {
  try {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const reqImdb = typeof req.query.imdbId === 'string' && /^tt\d+$/i.test(req.query.imdbId.trim()) ? req.query.imdbId.trim() : null;
    const reqMalId = Number(req.query.malId) || null;
    const reqTmdbId = Number(req.query.tmdbId) || null;
    const force = req.query.force === '1' || req.query.force === 'true';

    if (!rawQ && !reqImdb && !reqTmdbId) {
      res.status(400).json({ error: 'Nom d’animé requis (?q=...)' });
      return;
    }

    const cacheKey = `${rawQ.toLowerCase()}__${reqImdb || ''}__${reqTmdbId || ''}`;
    const cached = !force ? sgCache.get(cacheKey) : undefined;
    if (cached && Date.now() - cached.ts < SG_TTL_MS) {
      res.json(cached.data);
      return;
    }

    const searchTitle = cleanQueryTitle(rawQ);

    // Phase 1: Run AniList + SeriesGraph Search + optional ARM lookup in parallel (~250ms)
    const [al, sgHitInitial, armFromMal] = await Promise.all([
      searchTitle ? fetchAniListData(searchTitle) : Promise.resolve(null),
      !reqTmdbId && searchTitle ? searchSeriesGraphShow([searchTitle, rawQ]) : Promise.resolve(null),
      reqMalId ? fetchArmIds('myanimelist', reqMalId) : Promise.resolve(null),
    ]);

    const alTitle = (al?.title as { romaji?: string; english?: string } | undefined) || {};
    const malId = (typeof al?.idMal === 'number' ? al.idMal : null) || reqMalId || armFromMal?.myanimelist || null;
    const extLinks = (Array.isArray(al?.externalLinks) ? al.externalLinks : []) as Array<{ site?: string; url?: string }>;

    let tmdbId: number | null = reqTmdbId || armFromMal?.themoviedb || null;
    for (const l of extLinks) {
      if (tmdbId) break;
      const tm = typeof l?.url === 'string' ? l.url.match(/themoviedb\.org\/tv\/(\d+)/i) : null;
      if (tm) tmdbId = parseInt(tm[1], 10);
    }

    // ARM by AniList ID maps AniList -> exact TMDB + IMDb + MAL in ~80ms
    const armFromAl = !tmdbId && typeof al?.id === 'number'
      ? await fetchArmIds('anilist', al.id)
      : (!reqImdb && !armFromMal?.imdb && typeof al?.id === 'number' ? await fetchArmIds('anilist', al.id) : null);

    if (!tmdbId && armFromAl?.themoviedb) tmdbId = armFromAl.themoviedb;
    if (!tmdbId && sgHitInitial?.id) tmdbId = sgHitInitial.id;

    // If SeriesGraph search on raw/alias didn't hit but AniList gave an English/Romaji title, retry SeriesGraph search once
    let sgHitSecond: SgSearchResult | null = null;
    if (!tmdbId && (alTitle.english || alTitle.romaji)) {
      sgHitSecond = await searchSeriesGraphShow([alTitle.english || '', alTitle.romaji || '']);
      if (sgHitSecond?.id) tmdbId = sgHitSecond.id;
    }

    let imdbId: string | null = reqImdb || armFromMal?.imdb || armFromAl?.imdb || null;

    // Phase 2: Fetch SeriesGraph Community Rating + Public IMDb + MAL (+ IMDb fallback ID if needed) in parallel (~180ms)
    const [sgBundle, fallbackImdb] = await Promise.all([
      tmdbId
        ? fetchSeriesGraphShowAndSeasons(tmdbId)
        : Promise.resolve({
            show: null,
            sgScore: null,
            sgScoreExact: null,
            sgVotes: null,
            malScore: null,
            malIdFromSg: null,
            sgSeasons: [] as SeasonBlock[],
            publicSeasons: [] as SeasonBlock[],
          }),
      !imdbId ? resolveImdbIdFallback([alTitle.english || '', searchTitle], extLinks) : Promise.resolve(null),
    ]);

    if (!imdbId && fallbackImdb) imdbId = fallbackImdb;

    let jikanData: Record<string, unknown> | null = null;
    const jikanRecs: Array<{ entry?: { mal_id?: number; title?: string; images?: { jpg?: { image_url?: string } } } }> = [];
    // Only try Jikan with a tight 1.5s timeout if neither AniList nor SeriesGraph had data
    if (!al && !sgBundle.show && !sgBundle.sgScore && searchTitle) {
      const js = (await fetchJsonTimeout(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(searchTitle)}&limit=1`, {}, 1500)) as {
        data?: Array<Record<string, unknown>>;
      } | null;
      if (js?.data?.[0]) jikanData = js.data[0];
    }

    const sgShow = sgBundle.show;
    let imdbScore: number | null = typeof sgShow?.vote_average === 'number' && sgShow.vote_average > 0
      ? +sgShow.vote_average.toFixed(1)
      : null;
    let imdbVotes: number | null = typeof sgShow?.vote_count === 'number' && sgShow.vote_count > 0
      ? sgShow.vote_count
      : null;

    const sgSeasons = sgBundle.sgSeasons;
    const publicSeasons = sgBundle.publicSeasons;
    let sgScore = sgBundle.sgScore;
    let sgScoreExact = sgBundle.sgScoreExact;
    const sgVotes = sgBundle.sgVotes;

    // If community episode ratings exist without an overallAvg, derive average from episodes
    if (sgScore === null && sgSeasons.length) {
      const rated = sgSeasons.flatMap((s) => s.episodes).map((e) => e.rating).filter((r): r is number => typeof r === 'number');
      if (rated.length) {
        sgScoreExact = +(rated.reduce((a, b) => a + b, 0) / rated.length).toFixed(2);
        sgScore = +sgScoreExact.toFixed(1);
      }
    }

    let seasons: SeasonBlock[] = sgSeasons.length ? sgSeasons : publicSeasons;
    let ratingSource: 'seriesgraph' | 'public' | 'tvmaze' = sgSeasons.length ? 'seriesgraph' : 'public';
    let sourceLabel = (sgScore !== null || sgSeasons.length)
      ? 'SeriesGraph Rating'
      : (publicSeasons.length ? 'Public / IMDb' : 'AniList + MyAnimeList');

    // Phase 3: Only hit TVMaze if SeriesGraph returned no episode ratings at all
    if (!seasons.length) {
      const tvm = await fetchTvMazeFallback(imdbId, alTitle.english || sgShow?.name || searchTitle || rawQ);
      if (!imdbId && tvm.imdbId) imdbId = tvm.imdbId;
      if (!imdbScore && tvm.score) imdbScore = tvm.score;
      if (tvm.seasons.length) {
        seasons = tvm.seasons;
        ratingSource = 'tvmaze';
        sourceLabel = sgScore !== null ? 'SeriesGraph + TVMaze' : 'TVMaze + AniList';
      }
    }

    const sgPoster = sgShow?.poster_path || sgHitInitial?.poster_path || sgHitSecond?.poster_path;
    const sgBackdrop = sgShow?.backdrop_path || sgHitInitial?.backdrop_path || sgHitSecond?.backdrop_path;
    const cleanDesc = typeof al?.description === 'string'
      ? al.description.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      : (typeof jikanData?.synopsis === 'string' ? jikanData.synopsis : (sgShow?.overview || sgHitInitial?.overview || null));

    const similarMap = new Map<string, SimilarAnime>();
    const alRecNodes = ((al?.recommendations as { nodes?: Array<{ mediaRecommendation?: Record<string, unknown> }> } | undefined)?.nodes) || [];
    for (const node of alRecNodes) {
      const mr = node.mediaRecommendation;
      if (!mr) continue;
      const tObj = (mr.title as { english?: string; romaji?: string } | undefined) || {};
      const title = tObj.english || tObj.romaji || '';
      if (!title || similarMap.has(title.toLowerCase())) continue;
      const cov = (mr.coverImage as { large?: string; medium?: string } | undefined) || {};
      similarMap.set(title.toLowerCase(), {
        title,
        anilistId: typeof mr.id === 'number' ? mr.id : null,
        malId: typeof mr.idMal === 'number' ? mr.idMal : null,
        cover: cov.large || cov.medium || null,
        score: typeof mr.averageScore === 'number' ? mr.averageScore : null,
        genres: Array.isArray(mr.genres) ? (mr.genres as string[]).slice(0, 3) : [],
      });
    }
    for (const rec of jikanRecs.slice(0, 6)) {
      const title = rec.entry?.title || '';
      if (!title || similarMap.has(title.toLowerCase())) continue;
      similarMap.set(title.toLowerCase(), {
        title,
        anilistId: null,
        malId: rec.entry?.mal_id ?? null,
        cover: rec.entry?.images?.jpg?.image_url || null,
        score: null,
        genres: [],
      });
    }

    const coverObj = (al?.coverImage as { extraLarge?: string; large?: string } | undefined) || {};
    const jikanImg = ((jikanData?.images as { jpg?: { large_image_url?: string; image_url?: string } } | undefined)?.jpg) || {};
    const studioNodes = ((al?.studios as { nodes?: Array<{ name?: string }> } | undefined)?.nodes) || [];
    const jikanStudios = Array.isArray(jikanData?.studios) ? (jikanData?.studios as Array<{ name?: string }>) : [];
    const totalEpsFromSeasons = seasons.reduce((sum, s) => sum + s.episodes.length, 0);

    const payload: SeriesGraphPayload = {
      query: rawQ,
      title: alTitle.romaji || alTitle.english || sgShow?.name || String(jikanData?.title || rawQ),
      titleEn: alTitle.english || sgShow?.name || (typeof jikanData?.title_english === 'string' ? jikanData.title_english : null),
      cover: coverObj.extraLarge || coverObj.large || jikanImg.large_image_url || jikanImg.image_url || (sgPoster ? `https://image.tmdb.org/t/p/w500${sgPoster}` : null),
      banner: typeof al?.bannerImage === 'string' ? al.bannerImage : (sgBackdrop ? `https://image.tmdb.org/t/p/w780${sgBackdrop}` : null),
      synopsis: cleanDesc,
      genres: Array.isArray(al?.genres)
        ? (al.genres as string[])
        : (Array.isArray(jikanData?.genres) ? (jikanData.genres as Array<{ name?: string }>).map((g) => g.name || '').filter(Boolean) : []),
      studio: studioNodes[0]?.name || jikanStudios[0]?.name || null,
      year: typeof al?.seasonYear === 'number'
        ? al.seasonYear
        : (typeof jikanData?.year === 'number' ? jikanData.year : (sgShow?.first_air_date ? parseInt(sgShow.first_air_date.slice(0, 4), 10) || null : null)),
      episodesCount: typeof al?.episodes === 'number'
        ? al.episodes
        : (typeof jikanData?.episodes === 'number' ? jikanData.episodes : (totalEpsFromSeasons || null)),
      sgScore,
      sgScoreExact,
      sgVotes,
      ratingSource,
      imdbId,
      imdbScore,
      imdbVotes,
      malId: malId || sgBundle.malIdFromSg || (typeof jikanData?.mal_id === 'number' ? jikanData.mal_id : null),
      malScore: sgBundle.malScore ?? (typeof jikanData?.score === 'number' ? +jikanData.score.toFixed(2) : null),
      anilistId: typeof al?.id === 'number' ? al.id : null,
      anilistScore: typeof al?.averageScore === 'number' ? al.averageScore : null,
      tmdbId,
      imdbUrl: imdbId ? `https://www.imdb.com/title/${imdbId}/` : null,
      seriesGraphUrl: tmdbId ? `https://seriesgraph.com/show/${tmdbId}` : (imdbId ? `https://www.imdb.com/title/${imdbId}/episodes/` : null),
      sourceLabel,
      seasons,
      sgSeasons,
      publicSeasons,
      similar: [...similarMap.values()].slice(0, 10),
      fetchedAt: Date.now(),
    };

    sgCache.set(cacheKey, { ts: Date.now(), data: payload });
    res.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur récupération SeriesGraph';
    res.status(500).json({ error: message });
  }
});

/* === STEAM STORE & PC SPECS LOOKUP FOR JEUX VIDÉO === */
interface GameLookupPayload {
  query: string;
  appId: number;
  name: string;
  headerImage: string | null;
  background: string | null;
  shortDescription: string | null;
  developers: string[];
  publishers: string[];
  releaseDate: string | null;
  genres: string[];
  categories: string[];
  modes: string[];
  controllerSupport: string | null;
  metacritic: number | null;
  priceText: string | null;
  isFree: boolean;
  pcMin: string | null;
  pcRec: string | null;
  storageGb: number | null;
  ramRecGb: number | null;
  specVerdict: string;
  screenshots: string[];
  steamUrl: string;
  isConsoleExclusive?: boolean;
  wikiUrl?: string | null;
  hltb?: { main: string; extra: string; completionist: string; source: string } | null;
  fetchedAt: number;
}

const gameCache = new Map<string, { ts: number; data: GameLookupPayload }>();
const hltbCache = new Map<string, { main: string; extra: string; completionist: string; source: string }>();
const GAME_TTL_MS = 1000 * 60 * 30;

async function resolveHltbTimes(title: string): Promise<{ main: string; extra: string; completionist: string; source: string } | null> {
  const key = title.trim().toLowerCase();
  if (!key) return null;
  if (hltbCache.has(key)) return hltbCache.get(key) || null;
  try {
    const ai = getGeminiClient();
    const call = ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: `Donne les durées moyennes HowLongToBeat (Histoire principale, Histoire + Quêtes, 100%) pour le jeu vidéo "${title}". Format court en heures type "12h", "25h", "60h" (ou "Multi / Infini" si jeu service pur). JSON strict uniquement: {"main":"...","extra":"...","completionist":"..."}`,
      response_format: { type: 'text', mime_type: 'application/json' },
      store: false,
    });
    const res = await Promise.race([
      call,
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('hltb_timeout')), 5500)),
    ]);
    const m = (res.output_text || '').match(/\{[\s\S]*\}/);
    if (m) {
      const p = JSON.parse(m[0]) as { main?: string; extra?: string; completionist?: string };
      if (p.main) {
        const val = {
          main: String(p.main).trim(),
          extra: String(p.extra || p.main).trim(),
          completionist: String(p.completionist || p.extra || p.main).trim(),
          source: 'ai',
        };
        hltbCache.set(key, val);
        return val;
      }
    }
  } catch {
    // Graceful fallback when key/network unavailable
  }
  return null;
}

async function fetchWikiGameSummary(query: string, wikiSlug = ''): Promise<{
  title: string;
  image: string | null;
  extract: string | null;
  wikiUrl: string | null;
} | null> {
  const trySummary = async (lang: 'fr' | 'en', title: string) => {
    const clean = title.trim().replace(/\s+/g, '_');
    if (!clean) return null;
    const j = (await fetchJsonTimeout(
      `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(clean)}`,
      {},
      4500,
    )) as {
      type?: string;
      title?: string;
      extract?: string;
      originalimage?: { source?: string };
      thumbnail?: { source?: string };
      content_urls?: { desktop?: { page?: string } };
    } | null;
    if (!j || j.type === 'disambiguation' || !j.extract) return null;
    return {
      title: j.title || title,
      image: j.originalimage?.source || j.thumbnail?.source || null,
      extract: j.extract || null,
      wikiUrl: j.content_urls?.desktop?.page || null,
    };
  };

  if (wikiSlug) {
    const directEn = await trySummary('en', wikiSlug);
    const directFr = await trySummary('fr', wikiSlug);
    if (directFr || directEn) {
      return {
        title: directFr?.title || directEn?.title || wikiSlug,
        image: directEn?.image || directFr?.image || null,
        extract: directFr?.extract || directEn?.extract || null,
        wikiUrl: directFr?.wikiUrl || directEn?.wikiUrl || null,
      };
    }
  }

  for (const lang of ['fr', 'en'] as const) {
    const search = (await fetchJsonTimeout(
      `https://${lang}.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query + (lang === 'en' ? ' video game' : ''))}&limit=5&namespace=0&format=json`,
      {},
      4000,
    )) as [string, string[]] | null;
    const titles = Array.isArray(search?.[1]) ? search[1] : [];
    for (const t of titles.slice(0, 3)) {
      const hit = await trySummary(lang, t);
      if (hit && hit.image) return hit;
    }
    if (titles[0]) {
      const hit = await trySummary(lang, titles[0]);
      if (hit) return hit;
    }
  }
  return null;
}

function stripSteamHtml(html?: string | null): string | null {
  if (!html) return null;
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function estimatePcVerdict(minTxt: string | null, recTxt: string | null): { storageGb: number | null; ramRecGb: number | null; specVerdict: string } {
  const combined = `${recTxt || ''}\n${minTxt || ''}`;
  const ramMatches = [...combined.matchAll(/(\d{1,3})\s*(?:Go|GB)\s*(?:de\s*)?(?:RAM|mémoire)/gi)].map((m) => parseInt(m[1], 10));
  const ramRecGb = ramMatches.length ? Math.max(...ramMatches) : null;
  const storMatches = [...combined.matchAll(/(\d{1,4})\s*(?:Go|GB)\s*(?:d['’ ]espace|available|disk|SSD|HD)/gi)].map((m) => parseInt(m[1], 10));
  const storageGb = storMatches.length ? Math.max(...storMatches) : null;
  const heavyGpu = /4080|4090|7900\s*xtx|5080|5090/i.test(recTxt || '');
  const midGpu = /3070|3080|4070|6800|7800/i.test(recTxt || '');
  let specVerdict = 'Tourne très large en 1080p/1440p Élevé-Ultra (60–120+ FPS) sur R7 5600X + RTX 3060 12Go + 32Go.';
  if (heavyGpu) {
    specVerdict = 'Jeu très gourmand : viser 1080p/1440p Moyen-Élevé + DLSS Équilibré/Qualité (~60 FPS) sur RTX 3060 12Go.';
  } else if (midGpu) {
    specVerdict = 'Tourne très bien en 1080p Ultra ou 1440p Élevé + DLSS Qualité (60+ FPS, 12 Go VRAM confortables).';
  }
  return { storageGb, ramRecGb, specVerdict };
}

app.get('/api/games/lookup', async (req, res) => {
  try {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const rawWiki = typeof req.query.wiki === 'string' ? req.query.wiki.trim() : '';
    const rawAppId = typeof req.query.appId === 'string' ? parseInt(req.query.appId, 10) : 0;
    const isConsoleOnly = req.query.consoleOnly === '1';
    if (!rawQ && !rawAppId && !rawWiki) {
      res.status(400).json({ error: 'Nom ou appId Steam requis (?q=...)' });
      return;
    }

    const cacheKey = rawAppId ? `id_${rawAppId}` : (rawWiki ? `wiki_${rawWiki.toLowerCase()}` : rawQ.toLowerCase());
    const cached = gameCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < GAME_TTL_MS) {
      res.json(cached.data);
      return;
    }

    let appId = isConsoleOnly ? 0 : rawAppId || 0;
    if (!appId && !isConsoleOnly && rawQ) {
      const sr = (await fetchJsonTimeout(
        `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(rawQ)}&l=french&cc=FR`,
        {},
        7000,
      )) as { items?: Array<{ id?: number; name?: string }> } | null;
      appId = sr?.items?.[0]?.id || 0;
    }

    if (!appId) {
      const wikiHit = await fetchWikiGameSummary(rawQ || rawWiki, rawWiki);
      if (!wikiHit) {
        res.status(404).json({ error: `Aucun jeu Steam/Console trouvé pour « ${rawQ || rawWiki} ».` });
        return;
      }
      const hltb = await resolveHltbTimes(rawQ || wikiHit.title);
      const consolePayload: GameLookupPayload = {
        query: rawQ || wikiHit.title,
        appId: 0,
        name: rawQ || wikiHit.title,
        headerImage: wikiHit.image,
        background: wikiHit.image,
        shortDescription: wikiHit.extract,
        developers: [],
        publishers: [],
        releaseDate: null,
        genres: [],
        categories: ['Console'],
        modes: ['Solo'],
        controllerSupport: 'full',
        metacritic: null,
        priceText: 'Exclusivité Console',
        isFree: false,
        pcMin: null,
        pcRec: null,
        storageGb: null,
        ramRecGb: null,
        specVerdict: 'Jeu console (ou émulation PC) — manette complète.',
        screenshots: wikiHit.image ? [wikiHit.image] : [],
        steamUrl: '',
        isConsoleExclusive: true,
        wikiUrl: wikiHit.wikiUrl,
        hltb,
        fetchedAt: Date.now(),
      };
      gameCache.set(cacheKey, { ts: Date.now(), data: consolePayload });
      res.json(consolePayload);
      return;
    }

    const detRaw = (await fetchJsonTimeout(
      `https://store.steampowered.com/api/appdetails?appids=${appId}&l=french&cc=FR`,
      {},
      8000,
    )) as Record<string, { success?: boolean; data?: Record<string, unknown> }> | null;

    const entry = detRaw?.[String(appId)];
    const g = entry?.success ? entry.data : null;
    if (!g) {
      res.status(404).json({ error: 'Fiche Steam indisponible pour ce jeu.' });
      return;
    }

    const cats = Array.isArray(g.categories)
      ? (g.categories as Array<{ description?: string }>).map((c) => c.description || '').filter(Boolean)
      : [];
    const genres = Array.isArray(g.genres)
      ? (g.genres as Array<{ description?: string }>).map((x) => x.description || '').filter(Boolean)
      : [];
    const modes: string[] = [];
    if (cats.some((c) => /solo|single-player/i.test(c))) modes.push('Solo');
    if (cats.some((c) => /coop|co-op/i.test(c))) modes.push('Duo / Coop');
    if (cats.some((c) => /jcj|pvp|multijoueur|multi-player/i.test(c))) modes.push('PvP / Multi');
    if (!modes.length) modes.push('Solo');

    const pcReq = (g.pc_requirements as { minimum?: string; recommended?: string } | undefined) || {};
    const pcMin = stripSteamHtml(pcReq.minimum);
    const pcRec = stripSteamHtml(pcReq.recommended);
    const { storageGb, ramRecGb, specVerdict } = estimatePcVerdict(pcMin, pcRec);
    const priceOverview = g.price_overview as { final_formatted?: string } | undefined;
    const relDate = (g.release_date as { date?: string } | undefined)?.date || null;
    const mc = (g.metacritic as { score?: number } | undefined)?.score ?? null;
    const shots = Array.isArray(g.screenshots)
      ? (g.screenshots as Array<{ path_thumbnail?: string; path_full?: string }>)
          .map((s) => s.path_thumbnail || s.path_full || '')
          .filter(Boolean)
          .slice(0, 4)
      : [];

    const hltb = await resolveHltbTimes(String(g.name || rawQ));
    const payload: GameLookupPayload = {
      query: rawQ || String(g.name || ''),
      appId,
      name: String(g.name || rawQ),
      headerImage: typeof g.header_image === 'string' ? g.header_image : null,
      background: typeof g.background_raw === 'string' ? g.background_raw : (typeof g.background === 'string' ? g.background : null),
      shortDescription: stripSteamHtml(typeof g.short_description === 'string' ? g.short_description : null),
      developers: Array.isArray(g.developers) ? (g.developers as string[]) : [],
      publishers: Array.isArray(g.publishers) ? (g.publishers as string[]) : [],
      releaseDate: relDate,
      genres,
      categories: cats,
      modes,
      controllerSupport: typeof g.controller_support === 'string' ? g.controller_support : (cats.some((c) => /contrôleur|manette|controller/i.test(c)) ? 'partial' : null),
      metacritic: mc,
      priceText: g.is_free ? 'Gratuit' : (priceOverview?.final_formatted || null),
      isFree: Boolean(g.is_free),
      pcMin,
      pcRec,
      storageGb,
      ramRecGb,
      specVerdict,
      screenshots: shots,
      steamUrl: `https://store.steampowered.com/app/${appId}/`,
      hltb,
      fetchedAt: Date.now(),
    };

    gameCache.set(cacheKey, { ts: Date.now(), data: payload });
    gameCache.set(`id_${appId}`, { ts: Date.now(), data: payload });
    res.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur recherche Steam';
    res.status(500).json({ error: message });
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
    app.use(express.static(distDir, {
      etag: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
        }
      },
    }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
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
