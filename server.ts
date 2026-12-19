import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  CATEGORY_TABS,
  VERIFIED_YUPOO_SELLERS,
  buildQcUrl,
  extractJsonFromModelOutput,
  formatPlatformLabel,
  getCategoryMeta,
  getTopBrands,
  hydrateCompactCatalog,
  normalizeCategoryFromLabel,
  parseMarketplaceLink,
  preValidateSuggestionInput,
} from './src/utils/catalog.ts';
import {
  executeCatalogSearchTool,
  executeCatalogStatsTool,
  executeCompareSellersTool,
  executeOutfitHaulTool,
} from './src/utils/aiCatalogTools.ts';
import { cleanProductTitleAndBrand } from './src/utils/productTitle.ts';
import type {
  CategoryTabId,
  CompactCatalogRow,
  HaulSummary,
  ParsedMarketplaceLink,
  ProductItem,
  SuggestionReviewResult,
  WebCitation,
} from './src/types/catalog.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SUGGESTIONS_DATA_DIR = path.resolve(__dirname, 'data');
const SUGGESTIONS_FILE_PATH = path.resolve(SUGGESTIONS_DATA_DIR, 'community-suggestions.json');
const FALLBACK_SUGGESTIONS_FILE_PATH = path.join(os.tmpdir(), 'usfans-community-suggestions.json');

let cachedBaseProducts: ProductItem[] | null = null;
function loadBaseCatalogProducts(): ProductItem[] {
  if (cachedBaseProducts) return cachedBaseProducts;
  const candidatePaths = [
    path.resolve(__dirname, 'public/usfans-catalog.json'),
    path.resolve(__dirname, 'dist/usfans-catalog.json'),
  ];
  for (const filePath of candidatePaths) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CompactCatalogRow[];
        cachedBaseProducts = hydrateCompactCatalog(raw);
        return cachedBaseProducts;
      }
    } catch (err) {
      console.warn(`Could not preload server catalog index from ${filePath}:`, err);
    }
  }
  return [];
}

let memorySuggestionsCache: ProductItem[] | null = null;

function loadCommunitySuggestions(): ProductItem[] {
  for (const filePath of [SUGGESTIONS_FILE_PATH, FALLBACK_SUGGESTIONS_FILE_PATH]) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        if (Array.isArray(raw)) {
          memorySuggestionsCache = raw as ProductItem[];
          return memorySuggestionsCache;
        }
      }
    } catch (err) {
      console.warn(`Could not load community suggestions from ${filePath}:`, err);
    }
  }
  return memorySuggestionsCache ?? [];
}

function saveCommunitySuggestion(item: ProductItem): ProductItem[] {
  const existing = loadCommunitySuggestions();
  const updated = [item, ...existing.filter((p) => p.id !== item.id)];
  memorySuggestionsCache = updated;
  try {
    if (!fs.existsSync(SUGGESTIONS_DATA_DIR)) {
      fs.mkdirSync(SUGGESTIONS_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(SUGGESTIONS_FILE_PATH, JSON.stringify(updated, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not write to data/ directory, falling back to tmpdir:', err);
    try {
      fs.writeFileSync(FALLBACK_SUGGESTIONS_FILE_PATH, JSON.stringify(updated, null, 2), 'utf8');
    } catch (tmpErr) {
      console.error('Could not persist community suggestion to tmpdir:', tmpErr);
    }
  }
  return updated;
}

function getAllPublicProducts(): ProductItem[] {
  const community = loadCommunitySuggestions();
  const base = loadBaseCatalogProducts();
  if (community.length === 0) return base;
  const communityIds = new Set(community.map((p) => p.id));
  return [...community, ...base.filter((p) => !communityIds.has(p.id))];
}

function isSafeExternalImageUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host === '::1' ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check or select an API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatGeminiError(err: unknown): {
  status: number;
  message: string;
} {
  const msg = err instanceof Error ? err.message : String(err);
  const statusMatch = msg.match(/\b(400|401|403|404|429|500|503)\b/);
  const status = statusMatch ? Number(statusMatch[1]) : 500;

  if (status === 403 || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message:
        'Gemini API access was denied or the key is invalid. Please check your API key in Settings > Secrets.',
    };
  }
  if (status === 429 || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota')) {
    return {
      status: 429,
      message:
        'AI request rate limit reached. Please wait a moment and try again.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: msg || 'Unexpected AI service error.',
  };
}

/**
 * Resolves k.youshop10.com Weidian shortlinks and scrapes embedded Weidian/Taobao/1688 links
 * + cover image from allowlisted *.yupoo.com album URLs.
 */
async function resolveSubmittedShoppingLink(rawLink: string): Promise<{
  parsed: ParsedMarketplaceLink | null;
  yupooUrl?: string;
  imageUrl?: string;
  pageTitle?: string;
  reachable: boolean;
}> {
  const direct = parseMarketplaceLink(rawLink);
  if (direct) {
    return { parsed: direct, reachable: true };
  }

  let u: URL;
  try {
    u = new URL(rawLink);
  } catch {
    return { parsed: null, reachable: false };
  }

  const host = u.hostname.toLowerCase();

  // 1. Weidian shortener (k.youshop10.com)
  if (host === 'k.youshop10.com') {
    try {
      const resp = await fetch(u.toString(), {
        redirect: 'manual',
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(7000),
      });
      const loc = resp.headers.get('location') || '';
      const parsedLoc = parseMarketplaceLink(loc);
      if (parsedLoc) {
        return { parsed: parsedLoc, reachable: true };
      }
      if (resp.ok) {
        const html = await resp.text();
        const itemIdM = html.match(/itemID=(\d{6,})/i);
        if (itemIdM) {
          return {
            parsed: parseMarketplaceLink(`https://weidian.com/item.html?itemID=${itemIdM[1]}`),
            reachable: true,
          };
        }
      }
    } catch {
      return { parsed: null, reachable: false };
    }
  }

  // 2. Yupoo album (*.yupoo.com/albums/<id>)
  if (host.endsWith('.yupoo.com') && /\/albums\/\d+/.test(u.pathname)) {
    try {
      const resp = await fetch(u.toString(), {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        return { parsed: null, yupooUrl: u.toString(), reachable: resp.status === 403 || resp.status === 567 };
      }
      const html = await resp.text();
      const titleM = html.match(/<title>([^<]+)<\/title>/i);
      const pageTitle = titleM ? titleM[1].replace(/\|.*$/, '').trim() : undefined;

      const imgM =
        html.match(/https?:\/\/photo\.yupoo\.com\/[^"'\s)]+\.(?:jpg|jpeg|png|webp)/i) ||
        html.match(/\/\/photo\.yupoo\.com\/[^"'\s)]+\.(?:jpg|jpeg|png|webp)/i);
      let imageUrl = '';
      if (imgM) {
        const absImg = imgM[0].startsWith('http') ? imgM[0] : `https:${imgM[0]}`;
        imageUrl = `/api/img-proxy?url=${encodeURIComponent(absImg)}`;
      }

      // Look for direct Weidian/Taobao/1688 links embedded inside the album description
      const directUrlMatch = html.match(
        /https?:\/\/(?:weidian\.com\/item\.html\?[^"'\s<]*itemID=\d{6,}|item\.taobao\.com\/item\.htm\?[^"'\s<]*id=\d{6,}|detail\.1688\.com\/offer\/\d{6,}\.html|www\.usfans\.com\/product\/[123]\/\d{6,})/i
      );
      if (directUrlMatch) {
        const parsed = parseMarketplaceLink(directUrlMatch[0]);
        if (parsed) {
          return { parsed, yupooUrl: u.toString(), imageUrl, pageTitle, reachable: true };
        }
      }

      // Check for k.youshop10.com inside the Yupoo album
      const shortMatch = html.match(/https?:\/\/k\.youshop10\.com\/[A-Za-z0-9_-]+/);
      if (shortMatch) {
        const shortResp = await fetch(shortMatch[0], {
          redirect: 'manual',
          headers: { 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(6000),
        });
        const loc = shortResp.headers.get('location') || '';
        const parsedLoc = parseMarketplaceLink(loc);
        if (parsedLoc) {
          return { parsed: parsedLoc, yupooUrl: u.toString(), imageUrl, pageTitle, reachable: true };
        }
      }

      return { parsed: null, yupooUrl: u.toString(), imageUrl, pageTitle, reachable: true };
    } catch {
      return { parsed: null, yupooUrl: u.toString(), reachable: false };
    }
  }

  return { parsed: null, reachable: false };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    const all = getAllPublicProducts();
    res.json({
      ok: true,
      catalogCount: all.length,
      communitySuggestionsCount: loadCommunitySuggestions().length,
    });
  });

  // Public community suggestions list (shared across all visitors)
  app.get('/api/suggestions', (_req, res) => {
    res.json({
      items: loadCommunitySuggestions(),
    });
  });

  // Safe image proxy strictly allowlisted to photo.yupoo.com
  app.get('/api/img-proxy', async (req, res) => {
    try {
      const rawUrl = String(req.query.url ?? '').trim();
      if (!rawUrl) return res.status(400).end();
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        return res.status(400).end();
      }
      if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'photo.yupoo.com') {
        return res.status(403).end();
      }
      const upstream = await fetch(parsed.toString(), {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
          Referer: 'https://x.yupoo.com/',
        },
        signal: AbortSignal.timeout(10000),
      });
      if (!upstream.ok) {
        return res.status(upstream.status).end();
      }
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.toLowerCase().startsWith('image/')) {
        return res.status(415).end();
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } catch {
      res.status(502).end();
    }
  });

  // Safe Yupoo album photo extractor for the interactive FindQC Folder Vault
  const qcPhotosCache = new Map<string, { photos: string[]; expiresAt: number }>();
  app.get('/api/qc-photos', async (req, res) => {
    try {
      const yupooUrl = String(req.query.yupooUrl ?? '').trim();
      if (!yupooUrl) return res.json({ photos: [] });

      let parsed: URL;
      try {
        parsed = new URL(yupooUrl);
      } catch {
        return res.json({ photos: [] });
      }

      const host = parsed.hostname.toLowerCase();
      if (
        parsed.protocol !== 'https:' ||
        !/^[a-z0-9-]+\.x\.yupoo\.com$/.test(host) ||
        !/^\/albums\/\d+/.test(parsed.pathname)
      ) {
        return res.json({ photos: [] });
      }

      const cacheKey = `${host}${parsed.pathname}`;
      const cached = qcPhotosCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return res.json({ photos: cached.photos });
      }

      const upstream = await fetch(`https://${host}${parsed.pathname}?uid=1`, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
          Referer: 'https://x.yupoo.com/',
        },
        signal: AbortSignal.timeout(7000),
      });

      if (!upstream.ok) {
        return res.json({ photos: [] });
      }

      const html = await upstream.text();
      const rawMatches = [
        ...html.matchAll(
          /(?:data-origin-src|data-src)="((?:https?:)?\/\/photo\.yupoo\.com\/[^"'\s<>]+\.(?:jpg|jpeg|png|webp))"/gi
        ),
      ];

      const uniqueUrls: string[] = [];
      const seenKeys = new Set<string>();
      for (const m of rawMatches) {
        let img = m[1];
        if (img.startsWith('//')) img = `https:${img}`;
        if (!img.startsWith('https://photo.yupoo.com/')) continue;
        // Skip tiny square avatars
        if (img.includes('/square.') || img.includes('/small.')) continue;
        // Deduplicate big.jpg vs medium.jpg of the exact same Yupoo photo ID
        const photoKey = img.replace(/\/[^/]+$/, '').toLowerCase();
        if (seenKeys.has(photoKey)) continue;
        seenKeys.add(photoKey);
        // Normalize to medium.jpg for fast, crisp gallery loading
        const normalizedImg = img.replace(/\/big\.(jpg|jpeg|png|webp)$/i, '/medium.$1');
        uniqueUrls.push(`/api/img-proxy?url=${encodeURIComponent(normalizedImg)}`);
        if (uniqueUrls.length >= 12) break;
      }

      qcPhotosCache.set(cacheKey, {
        photos: uniqueUrls,
        expiresAt: Date.now() + 15 * 60 * 1000,
      });

      return res.json({ photos: uniqueUrls });
    } catch {
      return res.json({ photos: [] });
    }
  });

  // 1. Powerful Multi-Tool, Multimodal & Grounded USHop AI Assistant (gemini-helium)
  app.post('/api/chat/catalog', async (req, res) => {
    try {
      const ai = getAiClient();
      const rawMessage = String(req.body?.message ?? '').trim();
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
      const rawImageBase64 =
        typeof req.body?.imageBase64 === 'string'
          ? req.body.imageBase64.replace(/^data:[^;]+;base64,/, '').trim()
          : '';
      const rawImageMime =
        typeof req.body?.imageMimeType === 'string' && req.body.imageMimeType.startsWith('image/')
          ? req.body.imageMimeType.split(';')[0]
          : 'image/jpeg';
      const deepReasoning = Boolean(req.body?.deepReasoning);
      const useWebSearch = req.body?.useWebSearch === true;

      if (!rawMessage && !rawImageBase64) {
        return res
          .status(400)
          .json({ error: 'Please type a question or attach a clothing/sneaker photo.' });
      }

      const message =
        rawMessage ||
        'Identify the exact brand, model, and style in this photo, then search the USHop archive for the closest matching items.';

      const allProducts = getAllPublicProducts();
      const categorySummary = CATEGORY_TABS.map((tab) => {
        const count = allProducts.filter((p) => p.category === tab.id).length;
        return `${tab.id} (${tab.label}): ${count}`;
      }).join(', ');

      const topBrandsList = getTopBrands(allProducts, 16)
        .map((b) => `${b.brand} (${b.count})`)
        .join(', ');

      const sellerDirectory = VERIFIED_YUPOO_SELLERS.map(
        (s) => `${s.name}${s.password ? ` [pw: ${s.password}]` : ''} (${s.specialty})`
      ).join('; ');

      const historyText = history
        .map((h: { role?: string; text?: string }) =>
          `${h.role === 'assistant' ? 'Assistant' : 'User'}: ${String(h.text ?? '').slice(0, 320)}`
        )
        .join('\n');

      const systemInstruction = `You are USHop AI, an expert luxury fashion, streetwear, sneaker, and Yupoo archive stylist & researcher attached to the USHop project catalog (${allProducts.length.toLocaleString()} real verified items with direct USFANS, Weidian/Taobao/1688, and FindQC folder links).

LIVE ARCHIVE OVERVIEW:
- Categories: ${categorySummary}
- Top brands: ${topBrandsList}
- Verified Yupoo sellers: ${sellerDirectory}

YOUR CAPABILITIES & TOOLS:
1. ALWAYS use your catalog tools whenever the user asks to find products, check availability, filter by budget/brand/seller, build an outfit/haul, compare sellers/batches, or get archive stats:
   - Use \`search_catalog\` for searching items, brands, styles, sellers, price caps, or translating requests (including Catalan/Spanish/French fashion terms) into English archive searches.
   - Use \`build_outfit_haul\` whenever the user asks for a complete outfit, haul, capsule, or multi-piece look under a USD budget.
   - Use \`compare_sellers_and_batches\` whenever the user asks who has the best seller/batch, price comparison across Yupoo sellers, or asks to analyze an existing product row.
   - Use \`get_catalog_stats\` for inventory counts, top brands, or seller catalog stats.
2. VISUAL SEARCH: If the user attaches a photo, first carefully inspect the garment/sneaker/accessory (silhouette, logos, stitching, colorway, era, brand), briefly state what you identified, AND immediately call \`search_catalog\` with the real brand & model keywords to find the closest real matches in our ${allProducts.length.toLocaleString()}-item archive!
3. LIVE WEB KNOWLEDGE: When Google Search is available, use it for real-world sizing advice (TTS vs size up/down), retail colorway/SKU info, batch reputation, or styling context — while keeping all catalog prices and product recommendations 100% grounded in your catalog tool outputs.
4. STRICT HONESTY: Never invent catalog products, prices, or links that were not returned by your tools. If \`search_catalog\` returns 0 matches, state clearly that it is not currently in the archive (note that Zara/fast-fashion and formal non-trendy dress shoes are excluded), and invite them to submit a link in the "Suggest Item" tab.
5. LANGUAGE & FORMAT: Always respond in the SAME language the user wrote in (Catalan, Spanish, English, French, etc.). Be sharp, helpful, well-structured (short paragraphs or crisp bullet points), and concise — never dump raw JSON or invent URLs, because matched product cards with USFANS + FindQC buttons are automatically displayed right beneath your message.`;

      const catalogTools = [
        ...(useWebSearch ? [{ type: 'google_search' as const }] : []),
        {
          type: 'function' as const,
          name: 'search_catalog',
          description:
            'Search and filter the live 8,738-item USHop archive by English product/brand keywords, category, brand, Yupoo seller, marketplace platform, price range, and sort order.',
          parameters: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description:
                  'English search keywords (e.g. "Maison Margiela GAT", "Jordan 4", "Levi 501 denim", "Ralph Lauren quarter zip", "Moncler puffer").',
              },
              category: {
                type: 'string',
                description:
                  'Optional category ID: tops-hoodies | bottoms-denim | outerwear | footwear | accessories | furniture | all',
              },
              brand: {
                type: 'string',
                description: 'Optional exact or partial brand name filter (e.g. "Nike", "Stüssy", "Levi\'s").',
              },
              seller: {
                type: 'string',
                description: 'Optional verified Yupoo seller name (e.g. "Koala", "WWTOP", "3MadMan", "PengReps", "HuskyReps").',
              },
              platform: {
                type: 'string',
                description: 'Optional marketplace: weidian | taobao | 1688 | all',
              },
              minPrice: { type: 'number', description: 'Optional minimum price in USD.' },
              maxPrice: { type: 'number', description: 'Optional maximum price in USD.' },
              yupooOnly: {
                type: 'boolean',
                description: 'Set true to restrict strictly to items with verified Yupoo QC albums.',
              },
              sortBy: {
                type: 'string',
                description: 'Sort order: relevance | price_asc | price_desc | sales | rating',
              },
              limit: {
                type: 'integer',
                description: 'Number of products to return (1 to 10, default 6).',
              },
            },
          },
        },
        {
          type: 'function' as const,
          name: 'build_outfit_haul',
          description:
            'Build a cohesive multi-piece outfit or haul strictly from real in-stock USHop archive items that stay within a target USD budget.',
          parameters: {
            type: 'object',
            properties: {
              budgetUsd: {
                type: 'number',
                description: 'Total maximum budget in USD (e.g. 150, 200, 300).',
              },
              style: {
                type: 'string',
                description:
                  'Desired aesthetic or vibe (e.g. "streetwear", "quiet luxury", "vintage denim", "gorpcore", "dark opium", "winter").',
              },
              brands: {
                type: 'array',
                items: { type: 'string' },
                description: 'Optional preferred brands to prioritize.',
              },
              slots: {
                type: 'array',
                items: { type: 'string' },
                description:
                  'Optional category slots to include from: tops-hoodies, bottoms-denim, outerwear, footwear, accessories, furniture.',
              },
              yupooOnly: {
                type: 'boolean',
                description: 'If true, only include items with verified Yupoo QC albums.',
              },
            },
            required: ['budgetUsd'],
          },
        },
        {
          type: 'function' as const,
          name: 'compare_sellers_and_batches',
          description:
            'Compare verified Yupoo sellers and price/rating/sales ranges in the USHop archive for a specific product or brand.',
          parameters: {
            type: 'object',
            properties: {
              query: {
                type: 'string',
                description: 'Product or model name to compare across sellers (e.g. "Maison Margiela GAT", "Jordan 4", "Moncler Maya").',
              },
              brand: {
                type: 'string',
                description: 'Optional brand filter.',
              },
              category: {
                type: 'string',
                description: 'Optional category ID.',
              },
              limit: {
                type: 'integer',
                description: 'Max number of sellers to compare (default 6).',
              },
            },
            required: ['query'],
          },
        },
        {
          type: 'function' as const,
          name: 'get_catalog_stats',
          description:
            'Retrieve exact live inventory statistics, counts, average prices, top brands, and top verified Yupoo sellers for the whole archive or a specific brand/seller/category.',
          parameters: {
            type: 'object',
            properties: {
              brand: { type: 'string', description: 'Optional brand name to inspect.' },
              seller: { type: 'string', description: 'Optional seller name to inspect.' },
              category: { type: 'string', description: 'Optional category ID.' },
            },
          },
        },
      ];

      const userPromptText = `${historyText ? `Recent conversation context:\n${historyText}\n\n` : ''}Current user request: ${message}`;
      const userContentBlocks: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];

      if (rawImageBase64) {
        userContentBlocks.push({
          type: 'image',
          mime_type: rawImageMime,
          data: rawImageBase64,
        });
      }
      userContentBlocks.push({
        type: 'text',
        text: userPromptText,
      });

      // Stateless multi-turn tool-calling loop (up to 3 tool rounds)
      const collectedProductsMap = new Map<string, ProductItem>();
      let highestTotalMatches = 0;
      let latestHaulSummary: HaulSummary | undefined;
      let searchedCatalogWithZeroResults = false;
      let lastSearchQueryText = '';
      const toolsUsedSet = new Set<string>();
      const sourcesByUrl = new Map<string, WebCitation>();

      const extractCitationsFromSteps = (steps: unknown[] | undefined) => {
        if (!Array.isArray(steps)) return;
        for (const step of steps as Array<Record<string, unknown>>) {
          if (step?.type === 'google_search_call' || step?.type === 'google_search_result') {
            toolsUsedSet.add('google_search');
          }
          if (step?.type === 'model_output' && Array.isArray(step.content)) {
            for (const block of step.content as Array<Record<string, unknown>>) {
              if (block?.type === 'text' && Array.isArray(block.annotations)) {
                for (const ann of block.annotations as Array<Record<string, unknown>>) {
                  if (ann?.type === 'url_citation' && typeof ann.url === 'string' && ann.url) {
                    toolsUsedSet.add('google_search');
                    if (!sourcesByUrl.has(ann.url)) {
                      sourcesByUrl.set(ann.url, {
                        url: ann.url,
                        title: typeof ann.title === 'string' ? ann.title : undefined,
                      });
                    }
                  }
                }
              }
            }
          }
        }
      };

      const thinkingLevel = deepReasoning ? 'high' : 'low';
      let activeTools = catalogTools;
      let webSearchDisabledDueToQuota = false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let turnStepsHistory: any[] = [
        {
          type: 'user_input',
          content: userContentBlocks,
        },
      ];

      let finalReply = '';
      const MAX_TOOL_ROUNDS = 3;

      for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
        let interaction;
        try {
          interaction = await ai.interactions.create({
            model: 'gemini-helium',
            system_instruction: systemInstruction,
            input: round === 0 ? userContentBlocks : turnStepsHistory,
            tools: activeTools,
            generation_config: {
              thinking_level: thinkingLevel,
            },
            store: false,
          });
        } catch (roundErr) {
          const errMsg = roundErr instanceof Error ? roundErr.message : String(roundErr);
          const isQuotaErr = errMsg.includes('429') || errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('quota');
          if (
            isQuotaErr &&
            !webSearchDisabledDueToQuota &&
            activeTools.some((t) => t.type === 'google_search')
          ) {
            // Free-tier keys may lack Google Search grounding quota; retry seamlessly with Gemini Helium + all 4 archive tools
            webSearchDisabledDueToQuota = true;
            activeTools = activeTools.filter((t) => t.type !== 'google_search');
            interaction = await ai.interactions.create({
              model: 'gemini-helium',
              system_instruction: systemInstruction,
              input: round === 0 ? userContentBlocks : turnStepsHistory,
              tools: activeTools,
              generation_config: {
                thinking_level: thinkingLevel,
              },
              store: false,
            });
          } else {
            throw roundErr;
          }
        }

        const steps = interaction.steps ?? [];
        extractCitationsFromSteps(steps);

        const functionCalls = steps.filter(
          (step): step is Extract<typeof step, { type: 'function_call' }> =>
            step.type === 'function_call'
        );

        if (functionCalls.length === 0 || round === MAX_TOOL_ROUNDS) {
          finalReply = (interaction.output_text || '').trim();
          break;
        }

        const resultSteps = functionCalls.map((call) => {
          const args = (call.arguments && typeof call.arguments === 'object'
            ? call.arguments
            : {}) as Record<string, unknown>;
          toolsUsedSet.add(call.name);

          let outputPayload: unknown;
          if (call.name === 'search_catalog') {
            const result = executeCatalogSearchTool(allProducts, {
              query: typeof args.query === 'string' ? args.query : undefined,
              category: typeof args.category === 'string' ? (args.category as CategoryTabId | 'all') : undefined,
              brand: typeof args.brand === 'string' ? args.brand : undefined,
              seller: typeof args.seller === 'string' ? args.seller : undefined,
              platform: typeof args.platform === 'string' ? (args.platform as 'weidian' | 'taobao' | '1688' | 'all') : undefined,
              minPrice: typeof args.minPrice === 'number' ? args.minPrice : undefined,
              maxPrice: typeof args.maxPrice === 'number' ? args.maxPrice : undefined,
              yupooOnly: typeof args.yupooOnly === 'boolean' ? args.yupooOnly : undefined,
              sortBy: typeof args.sortBy === 'string'
                ? (args.sortBy as 'relevance' | 'price_asc' | 'price_desc' | 'sales' | 'rating')
                : undefined,
              limit: typeof args.limit === 'number' ? args.limit : 6,
            });
            highestTotalMatches = Math.max(highestTotalMatches, result.totalMatches);
            lastSearchQueryText = String(args.query || args.brand || message).trim();
            if (result.totalMatches === 0) {
              searchedCatalogWithZeroResults = true;
            } else {
              searchedCatalogWithZeroResults = false;
              for (const item of result.items) {
                collectedProductsMap.set(item.id, item);
              }
            }
            outputPayload = result.compactSummary;
          } else if (call.name === 'build_outfit_haul') {
            const result = executeOutfitHaulTool(allProducts, {
              budgetUsd: typeof args.budgetUsd === 'number' ? args.budgetUsd : 180,
              style: typeof args.style === 'string' ? args.style : undefined,
              brands: Array.isArray(args.brands)
                ? args.brands.filter((b): b is string => typeof b === 'string')
                : undefined,
              slots: Array.isArray(args.slots)
                ? (args.slots.filter((s): s is CategoryTabId => typeof s === 'string') as CategoryTabId[])
                : undefined,
              yupooOnly: typeof args.yupooOnly === 'boolean' ? args.yupooOnly : undefined,
            });
            latestHaulSummary = result.haulSummary;
            highestTotalMatches = Math.max(highestTotalMatches, result.items.length);
            for (const item of result.items) {
              collectedProductsMap.set(item.id, item);
            }
            outputPayload = result.compactSummary;
          } else if (call.name === 'compare_sellers_and_batches') {
            const result = executeCompareSellersTool(allProducts, {
              query: typeof args.query === 'string' ? args.query : undefined,
              brand: typeof args.brand === 'string' ? args.brand : undefined,
              category: typeof args.category === 'string' ? (args.category as CategoryTabId | 'all') : undefined,
              limit: typeof args.limit === 'number' ? args.limit : 6,
            });
            highestTotalMatches = Math.max(highestTotalMatches, result.totalMatches);
            lastSearchQueryText = String(args.query || args.brand || message).trim();
            if (result.totalMatches === 0) {
              searchedCatalogWithZeroResults = true;
            } else {
              searchedCatalogWithZeroResults = false;
              for (const item of result.topItems) {
                collectedProductsMap.set(item.id, item);
              }
            }
            outputPayload = result.compactSummary;
          } else if (call.name === 'get_catalog_stats') {
            const result = executeCatalogStatsTool(allProducts, {
              brand: typeof args.brand === 'string' ? args.brand : undefined,
              seller: typeof args.seller === 'string' ? args.seller : undefined,
              category: typeof args.category === 'string' ? (args.category as CategoryTabId | 'all') : undefined,
            });
            if (args.brand || args.seller) {
              for (const item of result.sampleItems) {
                collectedProductsMap.set(item.id, item);
              }
            }
            outputPayload = result.compactSummary;
          } else {
            outputPayload = { error: `Unknown tool: ${call.name}` };
          }

          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(outputPayload),
          };
        });

        turnStepsHistory = [...turnStepsHistory, ...steps, ...resultSteps];
      }

      if (!finalReply) {
        return res
          .status(502)
          .json({ error: 'USHop AI returned an empty response. Please try again.' });
      }

      const matchedProducts = Array.from(collectedProductsMap.values()).slice(0, 6);
      const sources = Array.from(sourcesByUrl.values()).slice(0, 5);
      const isExcludedBrand = /\b(zara|shein|h&m|primark|temu)\b/i.test(lastSearchQueryText || message);

      res.json({
        reply: finalReply,
        matchedProducts,
        totalMatches: Math.max(highestTotalMatches, matchedProducts.length),
        notFoundQuery:
          searchedCatalogWithZeroResults && matchedProducts.length === 0 && !isExcludedBrand
            ? lastSearchQueryText || rawMessage
            : undefined,
        sources,
        toolsUsed: Array.from(toolsUsedSet),
        haulSummary: latestHaulSummary,
        deepReasoning,
        modelUsed: 'gemini-helium',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. AI Clothing Suggestion Reviewer — validates the link, checks appropriateness & brand standards, and adds approved items publicly
  app.post('/api/suggestions/review', async (req, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const link = String(req.body?.link ?? '').trim();
      const rawCategory = String(req.body?.category ?? 'auto').trim();
      const rawPrice = req.body?.price !== undefined && req.body?.price !== '' ? Number(req.body.price) : undefined;
      const notes = String(req.body?.notes ?? '').trim();
      const rawImageUrl = String(req.body?.imageUrl ?? '').trim();

      // Step 1: Deterministic pre-check on link format, banned fast-fashion, non-trendy shoes, and inappropriate content
      const pre = preValidateSuggestionInput({ name, link, notes });
      if (!pre.ok) {
        const rejected: SuggestionReviewResult = {
          approved: false,
          reason: pre.reason || 'Suggestion did not pass link or catalog quality checks.',
          checks: {
            linkValid: pre.linkValid,
            appropriateItem: pre.appropriateItem,
            brandStandardMet: pre.brandStandardMet,
            notDuplicate: true,
          },
        };
        return res.json(rejected);
      }

      // Step 2: Resolve direct marketplace link (handles Weidian/Taobao/1688/USFANS, k.youshop10.com, and Yupoo albums)
      const resolved = await resolveSubmittedShoppingLink(link);
      if (!resolved.parsed) {
        const rejected: SuggestionReviewResult = {
          approved: false,
          reason: pre.isYupooAlbum
            ? 'We inspected that Yupoo album, but could not find a direct Weidian, Taobao, or 1688 purchase link inside it. Please paste the direct Weidian, Taobao, 1688, or USFANS product link instead.'
            : 'Could not extract a valid Weidian, Taobao, 1688, or USFANS product ID from that link. Please double-check the URL and paste a direct product page link.',
          checks: {
            linkValid: false,
            appropriateItem: true,
            brandStandardMet: true,
            notDuplicate: true,
          },
        };
        return res.json(rejected);
      }

      // Step 3: Duplicate check across the entire 5,175+ catalog + community suggestions
      const allProducts = getAllPublicProducts();
      const duplicateItem = allProducts.find(
        (p) =>
          (p.itemId && p.itemId === resolved.parsed!.itemId) ||
          p.usfansUrl.toLowerCase() === resolved.parsed!.usfansUrl.toLowerCase() ||
          (p.referenceUrl && p.referenceUrl.toLowerCase() === resolved.parsed!.rawUrl.toLowerCase())
      );

      if (duplicateItem) {
        const dupRes: SuggestionReviewResult = {
          approved: false,
          duplicate: true,
          reason: `This product is already in the spreadsheet as "${duplicateItem.name}" under ${getCategoryMeta(duplicateItem.category).label}.`,
          checks: {
            linkValid: true,
            appropriateItem: true,
            brandStandardMet: true,
            notDuplicate: false,
          },
          existingProduct: duplicateItem,
        };
        return res.json(dupRes);
      }

      // Step 4: Gemini Helium AI Review with structured JSON schema
      const ai = getAiClient();
      const validCats = CATEGORY_TABS.map((t) => `${t.id} (${t.label})`).join(', ');

      const reviewSystemInstruction = `You are the strict AI Moderator & Curator for the USHop project public luxury & streetwear catalog.
Your job is to review community clothing suggestions before they are published publicly to everyone.

REVIEW CRITERIA (ALL MUST PASS to set approved = true):
1. linkValid: Confirm the submitted URL and parsed marketplace platform/ID look like a genuine direct product link (not spam, unrelated website, or gibberish).
2. appropriateItem: Must be genuine clothing, trendy footwear, fashion accessories, or home/room furniture/decor. REJECT spam, gibberish ("asdfg", "test 123"), offensive/NSFW/illegal items, electronics (phones, cables), toys, or non-fashion junk.
3. brandStandardMet:
   - MUST fit curated luxury, designer, streetwear, sportswear, or hype home-decor standards (e.g., Ralph Lauren, Stüssy, Nike, Jordan, Maison Margiela, Chrome Hearts, Moncler, The North Face, Arc'teryx, Stone Island, Balenciaga, ASICS, New Balance, Adidas Samba/Campus, Rick Owens, Dior, Louis Vuitton, Prada, Supreme, KAWS, Off-White, Corteiz, Denim Tears, Acne Studios, Carhartt WIP, Levi's, etc.).
   - REJECT Zara and fast-fashion brands (Shein, H&M, Primark, Temu, Bershka).
   - For footwear: ONLY accept genuinely trendy/hype sneakers or boots (Jordan, Nike, Margiela GAT, New Balance, ASICS, Adidas Samba/Campus, Balenciaga 3XL/Track, Rick Owens, Dior B30/B22, LV Skate/Trainer, Salomon, Timberland, UGG). REJECT formal dress shoes, loafers, heels, or random non-trendy luxury shoes.
4. Clean & Decode: If the seller title is disguised (e.g. "pufer america style"), normalize cleanProductName to the real brand + model name (e.g. "Moncler Puffer Jacket") and set identifiedBrand accurately.
5. Keep reviewReason clear, friendly, and 1-2 sentences explaining why it was approved or rejected.`;

      const reviewPrompt = `Review this community spreadsheet suggestion:
- Submitted Name: "${name}"
- Submitted Link: "${link}"
- Parsed Platform: "${resolved.parsed.platform}" (Item ID: ${resolved.parsed.itemId})
- Canonical USFANS Link: "${resolved.parsed.usfansUrl}"
${resolved.yupooUrl ? `- Source Yupoo Album: "${resolved.yupooUrl}"${resolved.pageTitle ? ` (Album title: "${resolved.pageTitle}")` : ''}` : ''}
- User Selected Category: "${rawCategory}"
- User Estimated Price USD: ${rawPrice && Number.isFinite(rawPrice) ? `$${rawPrice}` : 'not provided'}
- User Notes: "${notes || '(none)'}"

Valid categories: ${validCats}.`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: reviewSystemInstruction,
        input: reviewPrompt,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              approved: { type: 'boolean' },
              linkValid: { type: 'boolean' },
              appropriateItem: { type: 'boolean' },
              brandStandardMet: { type: 'boolean' },
              identifiedBrand: { type: 'string' },
              cleanProductName: { type: 'string' },
              category: { type: 'string' },
              estimatedPriceUsd: { type: 'number' },
              reviewReason: { type: 'string' },
            },
            required: [
              'approved',
              'linkValid',
              'appropriateItem',
              'brandStandardMet',
              'identifiedBrand',
              'cleanProductName',
              'category',
              'reviewReason',
            ],
          },
        },
        store: false,
      });

      const rawOutput = (interaction.output_text || '').trim();
      const review = extractJsonFromModelOutput<{
        approved?: boolean;
        linkValid?: boolean;
        appropriateItem?: boolean;
        brandStandardMet?: boolean;
        identifiedBrand?: string;
        cleanProductName?: string;
        category?: string;
        estimatedPriceUsd?: number;
        reviewReason?: string;
      }>(rawOutput);

      if (!review) {
        return res.status(502).json({
          error: 'AI reviewer returned an unreadable verdict. Please try submitting again.',
        });
      }

      const passedAll = Boolean(
        review.approved && review.linkValid && review.appropriateItem && review.brandStandardMet
      );

      if (!passedAll) {
        const rejected: SuggestionReviewResult = {
          approved: false,
          reason:
            review.reviewReason ||
            'The AI reviewer determined this item or link does not meet catalog guidelines.',
          checks: {
            linkValid: Boolean(review.linkValid),
            appropriateItem: Boolean(review.appropriateItem),
            brandStandardMet: Boolean(review.brandStandardMet),
            notDuplicate: true,
          },
        };
        return res.json(rejected);
      }

      const finalCategory: CategoryTabId =
        rawCategory !== 'auto' && CATEGORY_TABS.some((t) => t.id === rawCategory)
          ? (rawCategory as CategoryTabId)
          : normalizeCategoryFromLabel(review.category || review.cleanProductName || name);

      const finalPrice =
        rawPrice && Number.isFinite(rawPrice) && rawPrice > 0
          ? Number(rawPrice.toFixed(2))
          : Number(Math.max(8, Math.min(450, Number(review.estimatedPriceUsd) || 45)).toFixed(2));

      const finalImageUrl =
        rawImageUrl && (rawImageUrl.startsWith('/api/img-proxy?') || isSafeExternalImageUrl(rawImageUrl))
          ? rawImageUrl
          : resolved.imageUrl || '';

      const cleanedTitle = cleanProductTitleAndBrand(
        String(review.cleanProductName || name).trim(),
        String(review.identifiedBrand || name.split(/\s+/)[0] || 'Designer').trim()
      );

      const newProduct: ProductItem = {
        id: `community-${resolved.parsed.itemId}-${Date.now().toString(36)}`,
        name: cleanedTitle.name,
        brand: cleanedTitle.brand,
        category: finalCategory,
        platform: resolved.parsed.platform,
        itemId: resolved.parsed.itemId,
        usfansUrl: resolved.parsed.usfansUrl,
        referenceUrl: resolved.parsed.rawUrl,
        qcUrl: resolved.parsed.qcUrl || buildQcUrl(resolved.parsed.platform, resolved.parsed.itemId),
        yupooUrl: resolved.yupooUrl,
        imageUrl: finalImageUrl,
        sourceSite: 'Community Suggested (AI Verified)',
        price: finalPrice,
        rating: 4.8,
        reviewsCount: 1,
        monthlySales: 120,
        trendStatus: 'steady',
        trendDeltaPct: 0,
        notes:
          notes ||
          `AI-verified community suggestion · ${formatPlatformLabel(resolved.parsed.platform)} #${resolved.parsed.itemId}`,
        liveUpdatedAt: new Date().toISOString(),
      };

      saveCommunitySuggestion(newProduct);

      const approvedResult: SuggestionReviewResult = {
        approved: true,
        reason:
          review.reviewReason ||
          `Verified direct ${formatPlatformLabel(newProduct.platform)} link and added "${newProduct.name}" to ${getCategoryMeta(finalCategory).label}.`,
        checks: {
          linkValid: true,
          appropriateItem: true,
          brandStandardMet: true,
          notDuplicate: true,
        },
        product: newProduct,
      };

      res.json(approvedResult);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Multimodal AI Brand & Product Image Decoder (used when inspecting/decoding disguised row titles)
  app.post('/api/catalog/identify-brand', async (req, res) => {
    try {
      const ai = getAiClient();
      const {
        rawTitle = '',
        imageUrl = '',
        imageBase64 = '',
        imageMimeType = 'image/jpeg',
        productUrl = '',
      } = req.body ?? {};

      if (!rawTitle && !imageUrl && !imageBase64) {
        return res.status(400).json({
          error: 'Provide a listing title, product image URL, or uploaded product photo to identify the brand.',
        });
      }

      const parsedLink = productUrl ? parseMarketplaceLink(String(productUrl)) : null;

      let resolvedBase64 =
        typeof imageBase64 === 'string' ? imageBase64.replace(/^data:[^;]+;base64,/, '') : '';
      let resolvedMime =
        typeof imageMimeType === 'string' && imageMimeType.startsWith('image/')
          ? imageMimeType
          : 'image/jpeg';

      if (!resolvedBase64 && imageUrl && isSafeExternalImageUrl(String(imageUrl))) {
        try {
          const imgRes = await fetch(String(imageUrl), {
            headers: { 'User-Agent': 'Mozilla/5.0', Referer: '' },
            signal: AbortSignal.timeout(8000),
          });
          if (imgRes.ok) {
            const contentType = imgRes.headers.get('content-type') || 'image/jpeg';
            if (contentType.startsWith('image/')) {
              const arrayBuf = await imgRes.arrayBuffer();
              if (arrayBuf.byteLength > 0 && arrayBuf.byteLength <= 4 * 1024 * 1024) {
                resolvedBase64 = Buffer.from(arrayBuf).toString('base64');
                resolvedMime = contentType.split(';')[0];
              }
            }
          }
        } catch (imgErr) {
          console.warn('Could not fetch remote product image for visual decode:', imgErr);
        }
      }

      const instruction = `You are a luxury fashion, streetwear, sneaker, and home-design product identifier for USHop archives (Weidian, Taobao, and 1688 listings).
Sellers frequently disguise brand names using vague titles like "pufer america style", "outdoor mountain 1996 coat", or "classic horse polo knit".
Examine the product photo (if provided) AND the raw listing title to identify the REAL brand and clean canonical product name.`;

      const inputParts: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];

      if (resolvedBase64) {
        inputParts.push({
          type: 'image',
          mime_type: resolvedMime,
          data: resolvedBase64,
        });
      }

      inputParts.push({
        type: 'text',
        text: `Raw listing title: "${rawTitle || '(none)'}"\nProduct URL: "${productUrl || '(none)'}"\nIdentify the real brand and clean spreadsheet product name now.`,
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: instruction,
        input: inputParts,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              identifiedBrand: { type: 'string' },
              cleanProductName: { type: 'string' },
              category: { type: 'string' },
              confidence: { type: 'string' },
              visualClues: { type: 'string' },
              estimatedPriceUsd: { type: 'number' },
            },
            required: ['identifiedBrand', 'cleanProductName', 'category', 'confidence', 'visualClues'],
          },
        },
        store: false,
      });

      const rawOutput = interaction.output_text || '';
      const parsed = extractJsonFromModelOutput<{
        identifiedBrand?: string;
        cleanProductName?: string;
        category?: string;
        confidence?: 'high' | 'medium' | 'low';
        visualClues?: string;
        estimatedPriceUsd?: number;
      }>(rawOutput);

      if (!parsed || !parsed.cleanProductName) {
        return res.status(502).json({
          error: 'Could not parse brand identification from Gemini response.',
        });
      }

      res.json({
        identifiedBrand: String(parsed.identifiedBrand || 'Designer').trim(),
        cleanProductName: String(parsed.cleanProductName).trim(),
        originalTitle: String(rawTitle || '').trim(),
        category: normalizeCategoryFromLabel(String(parsed.category || parsed.cleanProductName)),
        confidence:
          parsed.confidence === 'high' || parsed.confidence === 'low' ? parsed.confidence : 'medium',
        visualClues: String(parsed.visualClues || 'Matched brand signature and silhouette.').trim(),
        estimatedPriceUsd: Number(parsed.estimatedPriceUsd) || 55,
        usfansUrl: parsedLink?.usfansUrl || '',
        referenceUrl: parsedLink?.rawUrl || '',
        platform: parsedLink?.platform || 'weidian',
        imageUrl: imageUrl || '',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const distPath = path.resolve(__dirname, 'dist');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(path.join(distPath, 'index.html')));

  if (!isProd) {
    const hmrEnabled = process.env.DISABLE_HMR !== 'true';
    const viteReady = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: {
          middlewareMode: true,
          hmr: hmrEnabled,
          watch: hmrEnabled ? { ignored: ['**/docs/**', '**/dist/**'] } : null,
        },
        appType: 'spa',
      })
    );
    app.use((req, res, next) => {
      viteReady
        .then((vite) => vite.middlewares(req, res, next))
        .catch(next);
    });
  } else {
    app.use(express.static(distPath));
    app.use((req, res, next) => {
      if (req.method === 'GET' && !req.path.startsWith('/api/')) {
        return res.sendFile(path.join(distPath, 'index.html'));
      }
      next();
    });
  }

  const cliPortIdx = process.argv.findIndex((a) => a === '--port' || a === '-p');
  const cliPortArg =
    cliPortIdx !== -1 && process.argv[cliPortIdx + 1]
      ? process.argv[cliPortIdx + 1]
      : process.argv.find((a) => a.startsWith('--port='))?.split('=')[1];
  const port = Number(cliPortArg) || Number(process.env.PORT) || 3000;

  const cliHostIdx = process.argv.findIndex((a) => a === '--host');
  const cliHostArg =
    cliHostIdx !== -1 && process.argv[cliHostIdx + 1]
      ? process.argv[cliHostIdx + 1]
      : process.argv.find((a) => a.startsWith('--host='))?.split('=')[1];
  const host = cliHostArg || '0.0.0.0';

  app.listen(port, host, () => {
    console.log(`USFANS Sheet Studio server listening on http://${host}:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
