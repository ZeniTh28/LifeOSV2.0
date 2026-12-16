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
  'attaque des titans': 'Shingeki no Kyojin Attack on Titan',
  'jujitsu kaisen': 'Jujutsu Kaisen',
  'jojo\'s bizarre adventures': 'JoJo no Kimyou na Bouken',
  'valkyrie apocalypse': 'Record of Ragnarok',
  'seraph of the end': 'Owari no Seraph',
  'seven deadly sins': 'Nanatsu no Taizai',
  'the eminence in shadow': 'Kage no Jitsuryokusha ni Naritakute',
  'fullmetal alchemist brotherhood': 'Fullmetal Alchemist: Brotherhood',
  'fullmetal alchemist 2003': 'Fullmetal Alchemist',
  'hxh 1999': 'Hunter x Hunter 1999',
  'hunter x hunter': 'Hunter x Hunter 2011',
  'demon slayer': 'Kimetsu no Yaiba Demon Slayer',
  're:zero': 'Re:Zero kara Hajimeru Isekai Seikatsu',
};

function cleanQueryTitle(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (ANIME_SEARCH_ALIASES[lower]) return ANIME_SEARCH_ALIASES[lower];
  return raw.replace(/\([^)]*\)/g, '').trim();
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
  })) as { data?: { Media?: Record<string, unknown> } } | null;
  return res?.data?.Media ?? null;
}

async function resolveImdbId(titleCandidates: string[], externalLinks: Array<{ url?: string }> = []): Promise<string | null> {
  for (const l of externalLinks) {
    const m = typeof l?.url === 'string' ? l.url.match(/imdb\.com\/title\/(tt\d+)/i) : null;
    if (m) return m[1];
  }
  for (const q of titleCandidates.filter(Boolean)) {
    const slug = q.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!slug) continue;
    const first = slug[0] || 'a';
    const url = `https://v3.sg.media-imdb.com/suggestion/${first}/${encodeURIComponent(q)}.json`;
    const data = (await fetchJsonTimeout(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    }, 6000)) as { d?: Array<{ id?: string; qid?: string; l?: string }> } | null;
    const list = Array.isArray(data?.d) ? data.d : [];
    const tvHit = list.find((x) => x.id?.startsWith('tt') && /tvSeries|tvMiniSeries/i.test(x.qid || ''));
    if (tvHit?.id) return tvHit.id;
    const anyHit = list.find((x) => x.id?.startsWith('tt'));
    if (anyHit?.id) return anyHit.id;
  }
  return null;
}

function extractImdbNextData(html: string): Record<string, unknown> | null {
  const m = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/i);
  if (!m) return null;
  try {
    return JSON.parse(m[1]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function fetchImdbEpisodes(imdbId: string): Promise<{ score: number | null; votes: number | null; seasons: SeasonBlock[] }> {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
  };
  let overallScore: number | null = null;
  let overallVotes: number | null = null;
  const seasons: SeasonBlock[] = [];

  const firstHtml = await fetchTextTimeout(`https://www.imdb.com/title/${imdbId}/episodes/?season=1`, { headers }, 8500);
  if (!firstHtml) return { score: null, votes: null, seasons: [] };

  const parseSeasonPage = (html: string, fallbackSeasonNum: number): { seasonNums: number[]; block: SeasonBlock | null; showRating?: number; showVotes?: number } => {
    const nextData = extractImdbNextData(html) as {
      props?: {
        pageProps?: {
          contentData?: {
            entityMetadata?: {
              ratingsSummary?: { aggregateRating?: number; voteCount?: number };
            };
            section?: {
              seasons?: Array<{ value?: string }>;
              episodes?: {
                items?: Array<{
                  episode?: string | number;
                  season?: string | number;
                  titleText?: string;
                  aggregateRating?: number;
                  voteCount?: number;
                }>;
              };
            };
          };
        };
      };
    } | null;

    const cd = nextData?.props?.pageProps?.contentData;
    const showRating = cd?.entityMetadata?.ratingsSummary?.aggregateRating;
    const showVotes = cd?.entityMetadata?.ratingsSummary?.voteCount;
    const seasonNums = (cd?.section?.seasons || [])
      .map((s) => parseInt(String(s.value || ''), 10))
      .filter((n) => !isNaN(n) && n > 0 && n <= 30);

    const items = cd?.section?.episodes?.items || [];
    const episodes: EpisodePoint[] = [];
    for (const it of items) {
      const epNum = parseInt(String(it.episode ?? ''), 10);
      if (isNaN(epNum)) continue;
      episodes.push({
        ep: epNum,
        title: String(it.titleText || `Épisode ${epNum}`),
        rating: typeof it.aggregateRating === 'number' && it.aggregateRating > 0 ? +it.aggregateRating.toFixed(1) : null,
        votes: typeof it.voteCount === 'number' ? it.voteCount : null,
      });
    }
    episodes.sort((a, b) => a.ep - b.ep);
    const hasRatings = episodes.some((e) => e.rating !== null);
    return {
      seasonNums,
      block: episodes.length && hasRatings ? { season: fallbackSeasonNum, episodes } : null,
      showRating,
      showVotes,
    };
  };

  const p1 = parseSeasonPage(firstHtml, 1);
  if (typeof p1.showRating === 'number') overallScore = +p1.showRating.toFixed(1);
  if (typeof p1.showVotes === 'number') overallVotes = p1.showVotes;
  if (p1.block) seasons.push(p1.block);

  const extraSeasons = p1.seasonNums.filter((n) => n > 1).slice(0, 7);
  if (extraSeasons.length) {
    const rest = await Promise.all(
      extraSeasons.map(async (sNum) => {
        const html = await fetchTextTimeout(`https://www.imdb.com/title/${imdbId}/episodes/?season=${sNum}`, { headers }, 8500);
        if (!html) return null;
        return parseSeasonPage(html, sNum).block;
      }),
    );
    for (const blk of rest) {
      if (blk) seasons.push(blk);
    }
  }
  seasons.sort((a, b) => a.season - b.season);
  return { score: overallScore, votes: overallVotes, seasons };
}

type TvMazeShow = { id?: number; rating?: { average?: number } } | null;

async function fetchTvMazeFallback(imdbId: string | null, query: string): Promise<{ score: number | null; seasons: SeasonBlock[] }> {
  let show: TvMazeShow = null;
  if (imdbId) {
    show = (await fetchJsonTimeout(`https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(imdbId)}`)) as TvMazeShow;
  }
  if (!show?.id && query) {
    show = (await fetchJsonTimeout(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(query)}`)) as TvMazeShow;
  }
  if (!show?.id) return { score: null, seasons: [] };

  const eps = (await fetchJsonTimeout(`https://api.tvmaze.com/shows/${show.id}/episodes`)) as Array<{
    season?: number;
    number?: number;
    name?: string;
    rating?: { average?: number | null };
  }> | null;
  if (!Array.isArray(eps) || !eps.length) return { score: show.rating?.average ?? null, seasons: [] };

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

  return { score: typeof show.rating?.average === 'number' ? +show.rating.average.toFixed(1) : null, seasons };
}

app.get('/api/anime/seriesgraph', async (req, res) => {
  try {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const reqImdb = typeof req.query.imdbId === 'string' && /^tt\d+$/i.test(req.query.imdbId.trim()) ? req.query.imdbId.trim() : null;
    if (!rawQ && !reqImdb) {
      res.status(400).json({ error: 'Nom d’animé requis (?q=...)' });
      return;
    }

    const cacheKey = `${rawQ.toLowerCase()}__${reqImdb || ''}`;
    const cached = sgCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < SG_TTL_MS) {
      res.json(cached.data);
      return;
    }

    const searchTitle = cleanQueryTitle(rawQ);
    const al = searchTitle ? await fetchAniListData(searchTitle) : null;
    const alTitle = (al?.title as { romaji?: string; english?: string } | undefined) || {};
    const malId = typeof al?.idMal === 'number' ? al.idMal : (Number(req.query.malId) || null);

    let jikanData: Record<string, unknown> | null = null;
    let jikanRecs: Array<{ entry?: { mal_id?: number; title?: string; images?: { jpg?: { image_url?: string } } } }> = [];
    let jikanEps: EpisodePoint[] = [];

    if (malId) {
      const [jd, jr, je] = await Promise.all([
        fetchJsonTimeout(`https://api.jikan.moe/v4/anime/${malId}`),
        fetchJsonTimeout(`https://api.jikan.moe/v4/anime/${malId}/recommendations`),
        fetchJsonTimeout(`https://api.jikan.moe/v4/anime/${malId}/episodes?page=1`),
      ]);
      jikanData = ((jd as { data?: Record<string, unknown> } | null)?.data) || null;
      jikanRecs = ((jr as { data?: typeof jikanRecs } | null)?.data) || [];
      const epList = ((je as { data?: Array<{ mal_id?: number; title?: string; score?: number | null }> } | null)?.data) || [];
      jikanEps = epList.map((e, i) => ({
        ep: e.mal_id || i + 1,
        title: e.title || `Épisode ${i + 1}`,
        rating: typeof e.score === 'number' ? +(e.score * 2).toFixed(1) : null, // Jikan ep score is /5 -> /10
        votes: null,
      }));
    } else if (searchTitle) {
      const js = (await fetchJsonTimeout(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(searchTitle)}&limit=1`)) as {
        data?: Array<Record<string, unknown>>;
      } | null;
      if (js?.data?.[0]) jikanData = js.data[0];
    }

    const extLinks = (Array.isArray(al?.externalLinks) ? al.externalLinks : []) as Array<{ site?: string; url?: string }>;
    let tmdbId: number | null = null;
    for (const l of extLinks) {
      const tm = typeof l?.url === 'string' ? l.url.match(/themoviedb\.org\/tv\/(\d+)/i) : null;
      if (tm) {
        tmdbId = parseInt(tm[1], 10);
        break;
      }
    }

    const candidates = [alTitle.english || '', alTitle.romaji || '', searchTitle, rawQ];
    const imdbId = reqImdb || (await resolveImdbId(candidates, extLinks));

    let imdbScore: number | null = null;
    let imdbVotes: number | null = null;
    let seasons: SeasonBlock[] = [];
    let sourceLabel = 'AniList + MyAnimeList';

    if (imdbId) {
      const imdbData = await fetchImdbEpisodes(imdbId);
      imdbScore = imdbData.score;
      imdbVotes = imdbData.votes;
      if (imdbData.seasons.length) {
        seasons = imdbData.seasons;
        sourceLabel = 'IMDb Épisodes + AniList + MAL';
      }
    }

    if (!seasons.length) {
      const tvm = await fetchTvMazeFallback(imdbId, alTitle.english || searchTitle || rawQ);
      if (tvm.seasons.length) {
        seasons = tvm.seasons;
        if (!imdbScore && tvm.score) imdbScore = tvm.score;
        sourceLabel = 'TVMaze Épisodes + AniList + MAL';
      } else if (jikanEps.some((e) => e.rating !== null)) {
        seasons = [{ season: 1, episodes: jikanEps }];
        sourceLabel = 'MyAnimeList (Jikan) Épisodes';
      }
    }

    const cleanDesc = typeof al?.description === 'string'
      ? al.description.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
      : (typeof jikanData?.synopsis === 'string' ? jikanData.synopsis : null);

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

    const payload: SeriesGraphPayload = {
      query: rawQ,
      title: alTitle.romaji || alTitle.english || String(jikanData?.title || rawQ),
      titleEn: alTitle.english || (typeof jikanData?.title_english === 'string' ? jikanData.title_english : null),
      cover: coverObj.extraLarge || coverObj.large || jikanImg.large_image_url || jikanImg.image_url || null,
      banner: typeof al?.bannerImage === 'string' ? al.bannerImage : null,
      synopsis: cleanDesc,
      genres: Array.isArray(al?.genres)
        ? (al.genres as string[])
        : (Array.isArray(jikanData?.genres) ? (jikanData.genres as Array<{ name?: string }>).map((g) => g.name || '').filter(Boolean) : []),
      studio: studioNodes[0]?.name || jikanStudios[0]?.name || null,
      year: typeof al?.seasonYear === 'number' ? al.seasonYear : (typeof jikanData?.year === 'number' ? jikanData.year : null),
      episodesCount: typeof al?.episodes === 'number' ? al.episodes : (typeof jikanData?.episodes === 'number' ? jikanData.episodes : null),
      imdbId,
      imdbScore,
      imdbVotes,
      malId: malId || (typeof jikanData?.mal_id === 'number' ? jikanData.mal_id : null),
      malScore: typeof jikanData?.score === 'number' ? +jikanData.score.toFixed(2) : null,
      anilistId: typeof al?.id === 'number' ? al.id : null,
      anilistScore: typeof al?.averageScore === 'number' ? al.averageScore : null,
      tmdbId,
      imdbUrl: imdbId ? `https://www.imdb.com/title/${imdbId}/` : null,
      seriesGraphUrl: tmdbId ? `https://seriesgraph.com/show/${tmdbId}` : (imdbId ? `https://www.imdb.com/title/${imdbId}/episodes/` : null),
      sourceLabel,
      seasons,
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
  fetchedAt: number;
}

const gameCache = new Map<string, { ts: number; data: GameLookupPayload }>();
const GAME_TTL_MS = 1000 * 60 * 30;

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
    const rawAppId = typeof req.query.appId === 'string' ? parseInt(req.query.appId, 10) : 0;
    if (!rawQ && !rawAppId) {
      res.status(400).json({ error: 'Nom ou appId Steam requis (?q=...)' });
      return;
    }

    const cacheKey = rawAppId ? `id_${rawAppId}` : rawQ.toLowerCase();
    const cached = gameCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < GAME_TTL_MS) {
      res.json(cached.data);
      return;
    }

    let appId = rawAppId || 0;
    if (!appId) {
      const sr = (await fetchJsonTimeout(
        `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(rawQ)}&l=french&cc=FR`,
        {},
        7000,
      )) as { items?: Array<{ id?: number; name?: string }> } | null;
      appId = sr?.items?.[0]?.id || 0;
    }
    if (!appId) {
      res.status(404).json({ error: `Aucun jeu Steam trouvé pour « ${rawQ} ».` });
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
