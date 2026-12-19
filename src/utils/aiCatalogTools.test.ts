import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProductItem } from '../types/catalog';
import {
  executeCatalogSearchTool,
  executeCatalogStatsTool,
  executeCompareSellersTool,
  executeOutfitHaulTool,
  normalizeMultilingualQuery,
} from './aiCatalogTools';

const SAMPLE_PRODUCTS: ProductItem[] = [
  {
    id: 'p1',
    name: 'Maison Margiela GAT Replica Low',
    brand: 'Maison Margiela',
    category: 'footwear',
    platform: 'weidian',
    itemId: '100001',
    usfansUrl: 'https://www.usfans.com/product/3/100001',
    referenceUrl: 'https://weidian.com/item.html?itemID=100001',
    yupooUrl: 'https://2335499519.x.yupoo.com/albums/100001',
    imageUrl: '/yupoo-thumbs/p1.jpg',
    sourceSite: 'Koala',
    price: 58,
    rating: 4.9,
    reviewsCount: 410,
    monthlySales: 1450,
    trendStatus: 'top-trending',
    trendDeltaPct: 24,
    notes: 'Best leather batch',
  },
  {
    id: 'p2',
    name: 'Maison Margiela GAT Grey Suede',
    brand: 'Maison Margiela',
    category: 'footwear',
    platform: 'weidian',
    itemId: '100002',
    usfansUrl: 'https://www.usfans.com/product/3/100002',
    referenceUrl: 'https://weidian.com/item.html?itemID=100002',
    yupooUrl: 'https://wwfake100.x.yupoo.com/albums/100002',
    imageUrl: '/yupoo-thumbs/p2.jpg',
    sourceSite: 'WWTOP',
    price: 49,
    rating: 4.8,
    reviewsCount: 280,
    monthlySales: 980,
    trendStatus: 'rising',
    trendDeltaPct: 14,
    notes: 'Solid mid-tier batch',
  },
  {
    id: 'p3',
    name: 'Stüssy Heavyweight Fleece Hoodie',
    brand: 'Stüssy',
    category: 'tops-hoodies',
    platform: 'taobao',
    itemId: '200001',
    usfansUrl: 'https://www.usfans.com/product/2/200001',
    referenceUrl: 'https://item.taobao.com/item.htm?id=200001',
    yupooUrl: 'https://3madman.x.yupoo.com/albums/200001',
    imageUrl: '/yupoo-thumbs/p3.jpg',
    sourceSite: '3MadMan',
    price: 36,
    rating: 4.8,
    reviewsCount: 310,
    monthlySales: 1200,
    trendStatus: 'top-trending',
    trendDeltaPct: 19,
    notes: '500gsm fleece',
  },
  {
    id: 'p4',
    name: "Levi's 501 Vintage Selvedge Denim Jeans",
    brand: "Levi's",
    category: 'bottoms-denim',
    platform: 'taobao',
    itemId: '300001',
    usfansUrl: 'https://www.usfans.com/product/2/300001',
    referenceUrl: 'https://item.taobao.com/item.htm?id=300001',
    yupooUrl: 'https://pengreps.x.yupoo.com/albums/300001',
    imageUrl: '/yupoo-thumbs/p4.jpg',
    sourceSite: 'PengReps',
    price: 42,
    rating: 4.7,
    reviewsCount: 195,
    monthlySales: 860,
    trendStatus: 'steady',
    trendDeltaPct: 6,
    notes: 'Washed indigo selvedge',
  },
  {
    id: 'p5',
    name: 'Chrome Hearts Forever Ring Silver',
    brand: 'Chrome Hearts',
    category: 'accessories',
    platform: 'weidian',
    itemId: '400001',
    usfansUrl: 'https://www.usfans.com/product/3/400001',
    referenceUrl: 'https://weidian.com/item.html?itemID=400001',
    yupooUrl: 'https://eliterep.x.yupoo.com/albums/400001',
    imageUrl: '/yupoo-thumbs/p5.jpg',
    sourceSite: 'EliteRep',
    price: 22,
    rating: 4.9,
    reviewsCount: 250,
    monthlySales: 720,
    trendStatus: 'rising',
    trendDeltaPct: 11,
    notes: '925 silver',
  },
  {
    id: 'p6',
    name: 'Moncler Maya Down Puffer Jacket',
    brand: 'Moncler',
    category: 'outerwear',
    platform: 'weidian',
    itemId: '500001',
    usfansUrl: 'https://www.usfans.com/product/3/500001',
    referenceUrl: 'https://weidian.com/item.html?itemID=500001',
    yupooUrl: 'https://richbro.x.yupoo.com/albums/500001',
    imageUrl: '/yupoo-thumbs/p6.jpg',
    sourceSite: 'RichBro',
    price: 92,
    rating: 4.9,
    reviewsCount: 520,
    monthlySales: 1680,
    trendStatus: 'top-trending',
    trendDeltaPct: 30,
    notes: 'NFC badge',
  },
];

test('normalizeMultilingualQuery maps Catalan and Spanish terms to English catalog keywords', () => {
  const catShoes = normalizeMultilingualQuery('vull sabates margiela');
  assert.match(catShoes.normalizedQuery.toLowerCase(), /sneakers/);
  assert.equal(catShoes.inferredCategory, 'footwear');

  const catJeans = normalizeMultilingualQuery('texans levis barats');
  assert.match(catJeans.normalizedQuery.toLowerCase(), /denim jeans/);
  assert.equal(catJeans.inferredCategory, 'bottoms-denim');
});

test('executeCatalogSearchTool filters by brand, price cap, and sort order', () => {
  const res = executeCatalogSearchTool(SAMPLE_PRODUCTS, {
    brand: 'Maison Margiela',
    maxPrice: 55,
    sortBy: 'price_asc',
  });
  assert.equal(res.totalMatches, 1);
  assert.equal(res.items[0].id, 'p2');
  assert.equal(res.items[0].price, 49);
});

test('executeOutfitHaulTool builds a multi-piece outfit strictly under budget', () => {
  const res = executeOutfitHaulTool(SAMPLE_PRODUCTS, {
    budgetUsd: 165,
    style: 'streetwear',
    slots: ['tops-hoodies', 'bottoms-denim', 'footwear', 'accessories'],
  });
  assert.equal(res.items.length, 4);
  assert.ok(
    res.haulSummary.totalPriceUsd <= 165,
    `Expected total ${res.haulSummary.totalPriceUsd} <= 165`
  );
  assert.equal(
    res.haulSummary.remainingBudgetUsd,
    Number((165 - res.haulSummary.totalPriceUsd).toFixed(2))
  );
});

test('executeCompareSellersTool aggregates multiple sellers for the same product line', () => {
  const res = executeCompareSellersTool(SAMPLE_PRODUCTS, {
    query: 'Maison Margiela GAT',
  });
  assert.equal(res.totalMatches, 2);
  assert.equal(res.compactSummary.sellers.length, 2);
  const sellerNames = res.compactSummary.sellers.map((s) => s.seller);
  assert.ok(sellerNames.includes('Koala'));
  assert.ok(sellerNames.includes('WWTOP'));
});

test('executeCatalogStatsTool returns accurate counts and price stats', () => {
  const res = executeCatalogStatsTool(SAMPLE_PRODUCTS, {});
  assert.equal(res.compactSummary.totalProducts, 6);
  assert.equal(res.compactSummary.verifiedYupooCount, 6);
  assert.equal(res.compactSummary.yupooSharePct, 100);
  assert.equal(res.compactSummary.minPriceUsd, 22);
  assert.equal(res.compactSummary.maxPriceUsd, 92);
});
