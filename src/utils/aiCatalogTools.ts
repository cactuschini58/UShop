import type {
  CategoryTabId,
  HaulSummary,
  ProductItem,
  SourcePlatform,
} from '../types/catalog';
import {
  CATEGORY_TABS,
  VERIFIED_YUPOO_SELLERS,
  formatPlatformLabel,
  getCategoryMeta,
  getTopBrands,
  searchCatalogProducts,
} from './catalog';

export interface CatalogSearchToolArgs {
  query?: string;
  category?: CategoryTabId | 'all';
  brand?: string;
  seller?: string;
  platform?: SourcePlatform | 'all';
  minPrice?: number;
  maxPrice?: number;
  yupooOnly?: boolean;
  sortBy?: 'relevance' | 'price_asc' | 'price_desc' | 'sales' | 'rating';
  limit?: number;
}

export interface OutfitHaulToolArgs {
  budgetUsd?: number;
  style?: string;
  brands?: string[];
  slots?: CategoryTabId[];
  yupooOnly?: boolean;
}

export interface CompareSellersToolArgs {
  query?: string;
  brand?: string;
  category?: CategoryTabId | 'all';
  limit?: number;
}

export interface CatalogStatsToolArgs {
  brand?: string;
  seller?: string;
  category?: CategoryTabId | 'all';
}

const VALID_CATEGORIES = new Set<CategoryTabId>(CATEGORY_TABS.map((t) => t.id));

// Multilingual fashion term expansion (Catalan / Spanish / French -> English archive terms)
const MULTILINGUAL_ALIASES: Array<[RegExp, string, CategoryTabId?]> = [
  [/\b(sabates|sabatilles|vambes|zapatillas|calçat|calzado|bambas|chaussures)\b/gi, 'sneakers', 'footwear'],
  [/\b(botes|botas)\b/gi, 'boots', 'footwear'],
  [/\b(texans|vaqueros|pantalons|pantalones|jeans)\b/gi, 'denim jeans', 'bottoms-denim'],
  [/\b(curts|shorts|bermudes)\b/gi, 'shorts', 'bottoms-denim'],
  [/\b(jaqueta|chaqueta|abric|abrigo|cazadora|plumifer|plumifero|parka)\b/gi, 'jacket', 'outerwear'],
  [/\b(dessuadora|sudadera|jersei|jersey|sueter)\b/gi, 'hoodie knit', 'tops-hoodies'],
  [/\b(samarreta|camiseta|polo|camisa)\b/gi, 'tee shirt', 'tops-hoodies'],
  [/\b(gorra|barret|cinturo|cinturon|bossa|bolso|motxilla|mochila|ulleres|gafas|cartera|joies|joyas)\b/gi, 'bag belt cap glasses', 'accessories'],
  [/\b(mobles|muebles|decoracio|decoracion|catifa|alfombra|llums|lampara)\b/gi, 'rug lamp decor', 'furniture'],
];

export function normalizeMultilingualQuery(raw: string): {
  normalizedQuery: string;
  inferredCategory?: CategoryTabId;
} {
  let text = raw.trim();
  let inferredCategory: CategoryTabId | undefined;

  for (const [pattern, replacement, cat] of MULTILINGUAL_ALIASES) {
    if (pattern.test(text)) {
      if (!inferredCategory && cat) inferredCategory = cat;
      text = text.replace(pattern, replacement);
    }
  }
  return {
    normalizedQuery: text.replace(/\s+/g, ' ').trim(),
    inferredCategory,
  };
}

function toCompactProduct(p: ProductItem) {
  return {
    id: p.id,
    name: p.name,
    brand: p.brand,
    category: p.category,
    categoryLabel: getCategoryMeta(p.category).label,
    priceUsd: p.price,
    rating: p.rating,
    monthlySales: p.monthlySales,
    platform: formatPlatformLabel(p.platform),
    seller: p.sourceSite || 'Verified Sheet',
    hasYupooQc: Boolean(p.yupooUrl),
  };
}

function normalizeCategoryArg(raw?: string): CategoryTabId | undefined {
  if (!raw || raw === 'all') return undefined;
  const lower = raw.toLowerCase().trim() as CategoryTabId;
  if (VALID_CATEGORIES.has(lower)) return lower;
  return undefined;
}

export function executeCatalogSearchTool(
  products: ProductItem[],
  args: CatalogSearchToolArgs
): {
  totalMatches: number;
  items: ProductItem[];
  compactSummary: {
    totalMatches: number;
    appliedFilters: Record<string, unknown>;
    items: ReturnType<typeof toCompactProduct>[];
  };
} {
  const limit = Math.max(1, Math.min(10, Math.round(Number(args.limit) || 6)));
  const explicitCategory = normalizeCategoryArg(args.category);
  const rawQuery = String(args.query ?? '').trim();
  const { normalizedQuery, inferredCategory } = normalizeMultilingualQuery(rawQuery);
  const category = explicitCategory ?? (rawQuery && !args.brand ? undefined : inferredCategory);

  let pool = products;

  if (category) {
    pool = pool.filter((p) => p.category === category);
  }
  if (args.brand && args.brand.trim() && args.brand.toLowerCase() !== 'all') {
    const bNeedle = args.brand.toLowerCase().trim();
    pool = pool.filter(
      (p) =>
        p.brand.toLowerCase().includes(bNeedle) ||
        p.name.toLowerCase().includes(bNeedle)
    );
  }
  if (args.seller && args.seller.trim() && args.seller.toLowerCase() !== 'all') {
    const sNeedle = args.seller.toLowerCase().trim();
    pool = pool.filter(
      (p) =>
        (p.sourceSite || '').toLowerCase().includes(sNeedle) ||
        (p.yupooUrl || '').toLowerCase().includes(sNeedle)
    );
  }
  if (args.platform && args.platform !== 'all') {
    const pNeedle = args.platform.toLowerCase();
    pool = pool.filter((p) => p.platform === pNeedle);
  }
  if (args.yupooOnly) {
    pool = pool.filter((p) => Boolean(p.yupooUrl));
  }
  if (typeof args.minPrice === 'number' && Number.isFinite(args.minPrice) && args.minPrice > 0) {
    pool = pool.filter((p) => p.price >= args.minPrice!);
  }
  if (typeof args.maxPrice === 'number' && Number.isFinite(args.maxPrice) && args.maxPrice > 0) {
    pool = pool.filter((p) => p.price <= args.maxPrice!);
  }

  let matched: ProductItem[];
  let totalMatches: number;

  if (normalizedQuery) {
    // Run relevance search on the filtered pool
    const searchRes = searchCatalogProducts(pool, normalizedQuery, { limit: Math.max(limit * 4, 40) });
    matched = searchRes.matches;
    totalMatches = searchRes.totalMatches;

    // If translated query returned nothing, retry with inferredCategory on pool when available
    if (matched.length === 0 && inferredCategory && !explicitCategory) {
      const catPool = pool.filter((p) => p.category === inferredCategory);
      matched = [...catPool].sort((a, b) => b.monthlySales - a.monthlySales);
      totalMatches = matched.length;
    }
  } else {
    matched = [...pool];
    totalMatches = matched.length;
  }

  const sortBy = args.sortBy || (normalizedQuery ? 'relevance' : 'sales');
  if (sortBy === 'price_asc') {
    matched = [...matched].sort((a, b) => a.price - b.price || b.rating - a.rating);
  } else if (sortBy === 'price_desc') {
    matched = [...matched].sort((a, b) => b.price - a.price || b.monthlySales - a.monthlySales);
  } else if (sortBy === 'rating') {
    matched = [...matched].sort((a, b) => b.rating - a.rating || b.monthlySales - a.monthlySales);
  } else if (sortBy === 'sales') {
    matched = [...matched].sort((a, b) => b.monthlySales - a.monthlySales || b.rating - a.rating);
  }

  const sliced = matched.slice(0, limit);

  return {
    totalMatches,
    items: sliced,
    compactSummary: {
      totalMatches,
      appliedFilters: {
        query: rawQuery || undefined,
        category: category || undefined,
        brand: args.brand || undefined,
        seller: args.seller || undefined,
        platform: args.platform || undefined,
        minPrice: args.minPrice,
        maxPrice: args.maxPrice,
        yupooOnly: args.yupooOnly || undefined,
        sortBy,
      },
      items: sliced.map(toCompactProduct),
    },
  };
}

const STYLE_KEYWORDS: Record<string, string[]> = {
  streetwear: ['stussy', 'supreme', 'corteiz', 'nike', 'jordan', 'carhartt', 'denim tears', 'bape', 'essentials', 'sp5der'],
  luxury: ['maison margiela', 'dior', 'prada', 'louis vuitton', 'balenciaga', 'acne studios', 'bottega', 'moncler', 'gucci', 'celine'],
  'quiet luxury': ['ralph lauren', 'maison margiela', 'acne studios', 'loro piana', 'ami', 'cos', 'stone island', 'prada', 'celine'],
  gorpcore: ['arc\'teryx', 'arcteryx', 'salomon', 'the north face', 'stone island', 'oakley', 'patagonia', 'nike acg'],
  vintage: ['levi', 'carhartt', 'stussy', 'ralph lauren', 'true religion', 'evisu', 'new balance', 'asics'],
  opium: ['rick owens', 'balenciaga', 'vetements', 'chrome hearts', 'enfants riches', 'erd', 'playboi'],
  dark: ['rick owens', 'balenciaga', 'vetements', 'chrome hearts', 'alyx', 'acne studios'],
  winter: ['moncler', 'the north face', 'canada goose', 'arc\'teryx', 'stone island', 'timberland', 'ugg'],
  denim: ['levi', 'acne studios', 'evisu', 'carhartt', 'balenciaga', 'chrome hearts', 'amiri', 'diesel'],
};

const SLOT_WEIGHTS: Record<CategoryTabId, number> = {
  footwear: 0.34,
  outerwear: 0.3,
  'bottoms-denim': 0.24,
  'tops-hoodies': 0.22,
  accessories: 0.14,
  furniture: 0.25,
};

export function executeOutfitHaulTool(
  products: ProductItem[],
  args: OutfitHaulToolArgs
): {
  items: ProductItem[];
  haulSummary: HaulSummary;
  compactSummary: {
    budgetUsd: number;
    totalPriceUsd: number;
    remainingBudgetUsd: number;
    style: string;
    items: ReturnType<typeof toCompactProduct>[];
  };
} {
  const budgetUsd = Math.max(40, Math.min(2500, Number(args.budgetUsd) || 180));
  const styleRaw = String(args.style || 'streetwear').trim();
  const styleLower = styleRaw.toLowerCase();

  const requestedSlots = Array.isArray(args.slots)
    ? args.slots.filter((s): s is CategoryTabId => VALID_CATEGORIES.has(s))
    : [];

  let slots: CategoryTabId[] =
    requestedSlots.length > 0
      ? requestedSlots
      : budgetUsd >= 220
        ? ['outerwear', 'tops-hoodies', 'bottoms-denim', 'footwear', 'accessories']
        : budgetUsd >= 150
          ? ['tops-hoodies', 'bottoms-denim', 'footwear', 'accessories']
          : ['tops-hoodies', 'bottoms-denim', 'footwear'];

  // Deduplicate slots preserving order
  slots = Array.from(new Set(slots));

  // Build affinity keywords from style + explicit brands
  const affinityTokens: string[] = [];
  for (const [key, kwList] of Object.entries(STYLE_KEYWORDS)) {
    if (styleLower.includes(key)) {
      affinityTokens.push(...kwList);
    }
  }
  if (Array.isArray(args.brands)) {
    for (const b of args.brands) {
      if (b && b.trim()) affinityTokens.push(b.toLowerCase().trim());
    }
  }
  if (affinityTokens.length === 0 && styleLower) {
    affinityTokens.push(
      ...styleLower
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 3)
    );
  }

  const basePool = args.yupooOnly ? products.filter((p) => Boolean(p.yupooUrl)) : products;
  const totalWeight = slots.reduce((sum, s) => sum + (SLOT_WEIGHTS[s] || 0.25), 0);

  const chosen: ProductItem[] = [];
  const usedIds = new Set<string>();
  let remainingBudget = budgetUsd;

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const remainingSlots = slots.slice(i);
    const remainingWeight = remainingSlots.reduce((sum, s) => sum + (SLOT_WEIGHTS[s] || 0.25), 0);
    const slotWeight = SLOT_WEIGHTS[slot] || 0.25;
    // Leave at least $18 per subsequent slot so we don't starve the rest of the outfit
    const minReserveForOthers = (slots.length - 1 - i) * 18;
    const maxForThisSlot = Math.max(
      15,
      Math.min(
        remainingBudget - minReserveForOthers,
        Math.max(remainingBudget * (slotWeight / Math.max(remainingWeight, 0.01)) * 1.25, budgetUsd * (slotWeight / totalWeight))
      )
    );

    const candidates = basePool.filter(
      (p) =>
        p.category === slot &&
        !usedIds.has(p.id) &&
        p.price > 0 &&
        p.price <= Math.max(maxForThisSlot, 12)
    );

    // Fallback to cheapest items in that category if strict budget cap yielded none
    const fallbackPool =
      candidates.length > 0
        ? candidates
        : basePool
            .filter((p) => p.category === slot && !usedIds.has(p.id) && p.price <= remainingBudget)
            .sort((a, b) => a.price - b.price)
            .slice(0, 20);

    if (fallbackPool.length === 0) continue;

    // Score candidates by style/brand match, Yupoo QC presence, rating, sales, and value
    const scored = fallbackPool
      .map((item) => {
        const hay = `${item.brand} ${item.name} ${item.sourceSite || ''}`.toLowerCase();
        let score = 0;
        for (const token of affinityTokens) {
          if (hay.includes(token)) {
            score += 45;
          }
        }
        if (item.yupooUrl) score += 14;
        if (item.imageUrl) score += 8;
        score += item.rating * 6;
        score += Math.min(25, Math.log10(Math.max(10, item.monthlySales)) * 7);
        // Prefer items close to sweet-spot of slot budget (not suspiciously tiny or over-tight)
        const targetPrice = budgetUsd * (slotWeight / totalWeight);
        const priceDiffRatio = Math.abs(item.price - targetPrice) / Math.max(targetPrice, 15);
        score -= Math.min(12, priceDiffRatio * 8);
        return { item, score };
      })
      .sort((a, b) => b.score - a.score || b.item.monthlySales - a.item.monthlySales);

    const pick = scored[0]?.item;
    if (pick && pick.price <= remainingBudget + 0.01) {
      chosen.push(pick);
      usedIds.add(pick.id);
      remainingBudget = Number(Math.max(0, remainingBudget - pick.price).toFixed(2));
    }
  }

  const totalPriceUsd = Number(chosen.reduce((acc, p) => acc + p.price, 0).toFixed(2));
  const remainingBudgetUsd = Number(Math.max(0, budgetUsd - totalPriceUsd).toFixed(2));

  const haulSummary: HaulSummary = {
    totalPriceUsd,
    budgetUsd,
    remainingBudgetUsd,
    itemCount: chosen.length,
    style: styleRaw,
  };

  return {
    items: chosen,
    haulSummary,
    compactSummary: {
      budgetUsd,
      totalPriceUsd,
      remainingBudgetUsd,
      style: styleRaw,
      items: chosen.map(toCompactProduct),
    },
  };
}

export function executeCompareSellersTool(
  products: ProductItem[],
  args: CompareSellersToolArgs
): {
  totalMatches: number;
  topItems: ProductItem[];
  compactSummary: {
    query: string;
    totalMatches: number;
    sellers: Array<{
      seller: string;
      itemCount: number;
      minPriceUsd: number;
      maxPriceUsd: number;
      avgPriceUsd: number;
      avgRating: number;
      totalMonthlySales: number;
      hasYupooQc: boolean;
      password?: string;
      sampleItems: Array<{ name: string; priceUsd: number; rating: number }>;
    }>;
  };
} {
  const rawQuery = String(args.query || args.brand || '').trim();
  const category = normalizeCategoryArg(args.category);
  const { normalizedQuery } = normalizeMultilingualQuery(rawQuery);

  let pool = category ? products.filter((p) => p.category === category) : products;

  if (args.brand && args.brand.trim()) {
    const bNeedle = args.brand.toLowerCase().trim();
    pool = pool.filter(
      (p) => p.brand.toLowerCase().includes(bNeedle) || p.name.toLowerCase().includes(bNeedle)
    );
  }

  let matched: ProductItem[];
  if (normalizedQuery) {
    matched = searchCatalogProducts(pool, normalizedQuery, { limit: 150 }).matches;
  } else {
    matched = pool.filter((p) => Boolean(p.yupooUrl));
  }

  const sellerMap = new Map<string, ProductItem[]>();
  for (const item of matched) {
    const key = item.sourceSite || 'Verified Sheet';
    const list = sellerMap.get(key) ?? [];
    list.push(item);
    sellerMap.set(key, list);
  }

  const passwordBySeller = new Map<string, string>();
  for (const s of VERIFIED_YUPOO_SELLERS) {
    if (s.password) passwordBySeller.set(s.name.toLowerCase(), s.password);
  }

  const sellerStats = Array.from(sellerMap.entries())
    .map(([seller, list]) => {
      const sortedBySales = [...list].sort((a, b) => b.monthlySales - a.monthlySales);
      const prices = list.map((p) => p.price);
      const minPriceUsd = Number(Math.min(...prices).toFixed(2));
      const maxPriceUsd = Number(Math.max(...prices).toFixed(2));
      const avgPriceUsd = Number((prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2));
      const avgRating = Number(
        (list.reduce((a, p) => a + p.rating, 0) / list.length).toFixed(2)
      );
      const totalMonthlySales = list.reduce((a, p) => a + p.monthlySales, 0);
      const hasYupooQc = list.some((p) => Boolean(p.yupooUrl));
      const pw = passwordBySeller.get(seller.toLowerCase());

      return {
        seller,
        itemCount: list.length,
        minPriceUsd,
        maxPriceUsd,
        avgPriceUsd,
        avgRating,
        totalMonthlySales,
        hasYupooQc,
        password: pw,
        sampleItems: sortedBySales.slice(0, 2).map((p) => ({
          name: p.name,
          priceUsd: p.price,
          rating: p.rating,
        })),
        topItem: sortedBySales[0],
      };
    })
    .sort((a, b) => Number(b.hasYupooQc) - Number(a.hasYupooQc) || b.itemCount - a.itemCount || b.avgRating - a.avgRating);

  const maxSellers = Math.max(2, Math.min(8, Number(args.limit) || 6));
  const topSellers = sellerStats.slice(0, maxSellers);
  const topItems = topSellers
    .map((s) => s.topItem)
    .filter((p): p is ProductItem => Boolean(p))
    .slice(0, 6);

  return {
    totalMatches: matched.length,
    topItems,
    compactSummary: {
      query: rawQuery || 'All Verified Yupoo Sellers',
      totalMatches: matched.length,
      sellers: topSellers.map(({ topItem: _unused, ...rest }) => rest),
    },
  };
}

export function executeCatalogStatsTool(
  products: ProductItem[],
  args: CatalogStatsToolArgs
): {
  sampleItems: ProductItem[];
  compactSummary: Record<string, unknown>;
} {
  let pool = products;
  const category = normalizeCategoryArg(args.category);

  if (category) {
    pool = pool.filter((p) => p.category === category);
  }
  if (args.brand && args.brand.trim()) {
    const b = args.brand.toLowerCase().trim();
    pool = pool.filter(
      (p) => p.brand.toLowerCase().includes(b) || p.name.toLowerCase().includes(b)
    );
  }
  if (args.seller && args.seller.trim()) {
    const s = args.seller.toLowerCase().trim();
    pool = pool.filter(
      (p) =>
        (p.sourceSite || '').toLowerCase().includes(s) ||
        (p.yupooUrl || '').toLowerCase().includes(s)
    );
  }

  const yupooCount = pool.filter((p) => Boolean(p.yupooUrl)).length;
  const prices = pool.map((p) => p.price).filter((n) => Number.isFinite(n) && n > 0);
  const avgPriceUsd =
    prices.length > 0 ? Number((prices.reduce((a, b) => a + b, 0) / prices.length).toFixed(2)) : 0;
  const minPriceUsd = prices.length > 0 ? Number(Math.min(...prices).toFixed(2)) : 0;
  const maxPriceUsd = prices.length > 0 ? Number(Math.max(...prices).toFixed(2)) : 0;

  const categoryBreakdown = CATEGORY_TABS.map((tab) => ({
    id: tab.id,
    label: tab.label,
    count: pool.filter((p) => p.category === tab.id).length,
  }));

  const sellerCounts = new Map<string, number>();
  for (const p of pool) {
    if (p.yupooUrl && p.sourceSite) {
      sellerCounts.set(p.sourceSite, (sellerCounts.get(p.sourceSite) ?? 0) + 1);
    }
  }
  const topVerifiedSellers = Array.from(sellerCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([seller, count]) => ({ seller, count }));

  const sampleItems = [...pool]
    .sort((a, b) => b.monthlySales - a.monthlySales)
    .slice(0, 4);

  return {
    sampleItems,
    compactSummary: {
      scope: {
        brand: args.brand || 'all',
        seller: args.seller || 'all',
        category: category || 'all',
      },
      totalProducts: pool.length,
      verifiedYupooCount: yupooCount,
      yupooSharePct: pool.length > 0 ? Math.round((yupooCount / pool.length) * 100) : 0,
      avgPriceUsd,
      minPriceUsd,
      maxPriceUsd,
      categoryBreakdown,
      topBrands: getTopBrands(pool, 12),
      topVerifiedSellers,
      verifiedYupooDirectoryCount: VERIFIED_YUPOO_SELLERS.length,
    },
  };
}
