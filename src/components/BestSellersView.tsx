import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import type { CategoryTabId, ProductItem } from '../types/catalog';
import {
  VERIFIED_YUPOO_SELLERS,
  computeBestSellers,
  computeCatalogKpis,
  formatCurrency,
  formatPlatformLabel,
  formatShortUrl,
  getCategoryMeta,
} from '../utils/catalog';
import { ProductThumbnail } from './ProductThumbnail';
import { ResolvedImage } from './ResolvedImage';

interface BestSellersViewProps {
  products: ProductItem[];
  onSelectCategoryTab: (tabId: CategoryTabId) => void;
  onOpenDictionary: () => void;
  onSuggestClothing: () => void;
  onAskAiAboutItem: (item: ProductItem) => void;
  onOpenQcVault: (item: ProductItem) => void;
}

export const BestSellersView: React.FC<BestSellersViewProps> = ({
  products,
  onSelectCategoryTab,
  onOpenDictionary,
  onSuggestClothing,
  onAskAiAboutItem,
  onOpenQcVault,
}) => {
  const [showAllSellers, setShowAllSellers] = useState(false);

  const kpis = computeCatalogKpis(products);
  const yupooQcCount = products.filter((p) => Boolean(p.yupooUrl)).length;
  const yupooSharePct =
    kpis.totalProducts > 0 ? Math.round((yupooQcCount / kpis.totalProducts) * 100) : 0;
  const bestSellers = computeBestSellers(products, 20);
  const featuredDrops = bestSellers.slice(0, 4);
  const visibleSellers = showAllSellers
    ? VERIFIED_YUPOO_SELLERS
    : VERIFIED_YUPOO_SELLERS.slice(0, 8);

  const EDITORIAL_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

  return (
    <div className="space-y-7">
      {/* Editorial Obsidian Masthead + Tabular Metrics */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: EDITORIAL_EASE }}
        aria-label="Catalog summary metrics"
        className="relative overflow-hidden rounded-2xl bg-[#0B0C0F] text-white border border-zinc-800/90"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-emerald-500/12 blur-3xl"
        />

        <div className="relative z-10 p-5 sm:p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-medium text-emerald-400 tracking-wide">
                USHop project · Verified Yupoo &amp; Luxury Archive
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-white leading-snug">
                Curated luxury, streetwear &amp; direct FindQC vault.
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                Direct USFANS, Weidian/Taobao/1688 links and interactive QC photo folders—zero fast fashion, zero dead links.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenDictionary}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-950 bg-white hover:bg-zinc-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>A–Z Dictionary</span>
              </button>
              <button
                type="button"
                onClick={onSuggestClothing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-100 bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Suggest Item</span>
              </button>
            </div>
          </div>

          {/* 3 Clean Hairline-Separated Tabular Metrics */}
          <div className="grid grid-cols-3 gap-4 sm:gap-6 pt-4 border-t border-white/10">
            <div>
              <p className="text-xs text-zinc-400">Public Catalog</p>
              <p
                data-testid="kpi-total-products"
                className="mt-1 font-mono text-2xl font-semibold text-white tabular-nums"
              >
                {kpis.totalProducts.toLocaleString()}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {kpis.uniqueBrands.toLocaleString()} brands · {kpis.furnitureCount} home
              </p>
            </div>

            <div className="border-l border-white/10 pl-4 sm:pl-6">
              <p className="text-xs text-zinc-400">Verified Yupoo</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
                {yupooQcCount.toLocaleString()}
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-400 font-mono tabular-nums">
                {yupooSharePct}% Yupoo · 100% QC
              </p>
            </div>

            <div className="border-l border-white/10 pl-4 sm:pl-6">
              <p className="text-xs text-zinc-400">Avg Rating &amp; Price</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-white tabular-nums">
                {kpis.avgRating.toFixed(2)}
                <span className="text-xs font-normal text-zinc-500"> /5</span>
              </p>
              <p className="mt-0.5 text-[11px] text-zinc-400 font-mono tabular-nums">
                Avg {formatCurrency(kpis.avgPrice)}
              </p>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Featured Visual Drops (4 High-Craft Editorial Cards) */}
      <section aria-labelledby="featured-drops-heading" className="space-y-3.5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2
              id="featured-drops-heading"
              className="font-display text-lg font-bold text-zinc-950 tracking-tight"
            >
              Most-Inspected Archive Picks
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Click FindQC on any piece to open its blurred QC folders and inspect unblurred shots.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {featuredDrops.map((item, idx) => (
            <motion.article
              key={`feat-${item.id}`}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.055, duration: 0.3, ease: EDITORIAL_EASE }}
              whileHover={{ y: -4 }}
              className="group bg-white border border-zinc-200/90 hover:border-zinc-300 rounded-xl overflow-hidden transition-shadow duration-200 hover:shadow-lg flex flex-col"
            >
              <button
                type="button"
                onClick={() => onOpenQcVault(item)}
                className="relative aspect-[4/3] w-full bg-zinc-100 overflow-hidden text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                aria-label={`Open FindQC folders for ${item.name}`}
              >
                {item.imageUrl ? (
                  <ResolvedImage
                    src={item.imageUrl}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    fallback={
                      <div className="w-full h-full flex items-center justify-center text-zinc-400 text-xs">
                        No photo
                      </div>
                    }
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-zinc-400 text-xs">
                    No photo
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/65 via-black/20 to-transparent" />
                <span className="absolute bottom-2.5 left-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-white">
                  <FolderOpen className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                  <span>Inspect FindQC Folders</span>
                </span>
              </button>

              <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-[11px] text-zinc-500 truncate">
                    <span className="font-semibold text-zinc-800">{item.brand}</span>
                    {item.sourceSite && (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span>{item.sourceSite}</span>
                      </>
                    )}
                  </p>
                  <h3 className="font-display text-sm font-semibold text-zinc-950 leading-snug line-clamp-2">
                    {item.name}
                  </h3>
                </div>

                <div className="pt-2.5 border-t border-zinc-100 flex items-center justify-between gap-1.5">
                  <span className="font-mono text-xs font-semibold text-zinc-950 tabular-nums shrink-0">
                    {formatCurrency(item.price)}
                  </span>
                  <div className="flex items-center gap-2 text-[11px] shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenQcVault(item)}
                      data-testid="open-qc-vault-btn"
                      className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>FindQC</span>
                    </button>
                    <a
                      href={item.usfansUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 font-semibold text-zinc-700 hover:text-zinc-950 hover:underline whitespace-nowrap"
                    >
                      <span>Buy</span>
                      <ArrowUpRight className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </div>
            </motion.article>
          ))}
        </div>
      </section>

      {/* Verified Yupoo QC Seller Directory (Balanced 2x4 Grid + Expandable Toggle) */}
      <section aria-labelledby="yupoo-sellers-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2
              id="yupoo-sellers-heading"
              className="font-display text-base font-bold text-zinc-950 tracking-tight"
            >
              Verified Yupoo QC Sellers
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {VERIFIED_YUPOO_SELLERS.length} direct luxury clothing and trendy footwear Yupoo albums indexed across the catalog.
            </p>
          </div>
          {VERIFIED_YUPOO_SELLERS.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllSellers((prev) => !prev)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>
                {showAllSellers
                  ? 'Show top 8'
                  : `View all ${VERIFIED_YUPOO_SELLERS.length} sellers`}
              </span>
              {showAllSellers ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        <motion.div layout className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <AnimatePresence initial={false}>
            {visibleSellers.map((seller, idx) => (
              <motion.a
                key={seller.id}
                layout
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ delay: idx >= 8 ? (idx - 8) * 0.04 : 0, duration: 0.22, ease: EDITORIAL_EASE }}
                whileHover={{ y: -2 }}
                href={seller.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group p-3.5 rounded-xl bg-white border border-zinc-200/90 hover:border-zinc-400 hover:shadow-sm transition-colors duration-150 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-bold text-zinc-950 group-hover:text-emerald-700 transition-colors truncate">
                    {seller.name}
                  </span>
                  <ArrowUpRight
                    className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-900 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden="true"
                  />
                </div>
                <p className="text-[11px] text-zinc-500 line-clamp-2 leading-relaxed">
                  {seller.highlights}
                </p>
                <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1 border-t border-zinc-100">
                  <span>{seller.specialty}</span>
                  {seller.password && (
                    <span className="font-mono font-semibold text-emerald-700">
                      pw: {seller.password}
                    </span>
                  )}
                </div>
              </motion.a>
            ))}
          </AnimatePresence>
        </motion.div>
      </section>

      {/* Best-Selling Products Ranked Spreadsheet Table */}
      <section aria-labelledby="bestsellers-heading" className="space-y-3">
        <div>
          <h2
            id="bestsellers-heading"
            className="font-display text-lg font-bold text-zinc-950 tracking-tight"
          >
            Best-Selling Branded Products Across All Tabs
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Top luxury clothing, trendy footwear, accessories, and home finds ranked by monthly demand with instant FindQC folders.
          </p>
        </div>

        <div className="bg-white border border-zinc-200/90 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[960px]">
              <thead>
                <tr className="bg-zinc-50/90 border-b border-zinc-200 text-xs font-semibold text-zinc-500">
                  <th scope="col" className="py-3 pl-4 pr-2 w-12 font-mono">
                    Rank
                  </th>
                  <th scope="col" className="py-3 px-2.5">
                    Brand &amp; Product
                  </th>
                  <th scope="col" className="py-3 px-2 text-center w-16">
                    Photo
                  </th>
                  <th scope="col" className="py-3 px-2.5">
                    USFANS Product Link
                  </th>
                  <th scope="col" className="py-3 px-2.5">
                    Weidian / 1688 / Taobao
                  </th>
                  <th scope="col" className="py-3 px-2.5">
                    QC Photos
                  </th>
                  <th scope="col" className="py-3 px-2.5 text-right">
                    Price
                  </th>
                  <th scope="col" className="py-3 px-2.5 text-right">
                    Rating
                  </th>
                  <th scope="col" className="py-3 px-2.5 text-right">
                    Sales/mo
                  </th>
                  <th scope="col" className="py-3 pl-2 pr-4 text-right w-14">
                    AI
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/80 text-sm">
                {bestSellers.map((item, idx) => {
                  const cat = getCategoryMeta(item.category);
                  return (
                    <tr
                      key={item.id}
                      className="bg-white transition-colors hover:bg-zinc-50/90"
                    >
                      <td className="py-2.5 pl-4 pr-2 font-mono text-xs font-semibold text-zinc-400 tabular-nums">
                        #{idx + 1}
                      </td>
                      <td className="py-2.5 px-2.5">
                        <div className="font-medium text-zinc-950 leading-snug">
                          {item.name}
                        </div>
                        <div className="text-xs text-zinc-500 flex items-center gap-1.5 mt-0.5">
                          <button
                            type="button"
                            onClick={() => onSelectCategoryTab(item.category)}
                            className="hover:text-zinc-950 underline-offset-2 hover:underline"
                          >
                            {cat.label}
                          </button>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-zinc-700">{item.brand}</span>
                          {item.yupooUrl && item.sourceSite && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-emerald-700 font-medium">{item.sourceSite}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-2 text-center">
                        <div className="flex justify-center">
                          <ProductThumbnail
                            src={item.imageUrl}
                            alt={item.name}
                            size="sm"
                            onClick={() => onOpenQcVault(item)}
                          />
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 font-mono text-xs">
                        <a
                          href={item.usfansUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-zinc-800 hover:text-zinc-950 hover:underline max-w-[170px] truncate"
                          title={item.usfansUrl}
                        >
                          <span className="truncate">{formatShortUrl(item.usfansUrl)}</span>
                          <ArrowUpRight className="w-3 h-3 shrink-0 text-zinc-400" aria-hidden="true" />
                        </a>
                      </td>
                      <td className="py-2.5 px-2.5 font-mono text-xs">
                        {item.referenceUrl ? (
                          <a
                            href={item.referenceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-zinc-600 hover:text-zinc-950 hover:underline max-w-[150px] truncate"
                            title={item.referenceUrl}
                          >
                            <span className="font-sans font-semibold text-zinc-500">
                              {formatPlatformLabel(item.platform)}
                            </span>
                            <span className="truncate">
                              {item.itemId ? `#${item.itemId.slice(-6)}` : formatShortUrl(item.referenceUrl)}
                            </span>
                            <ArrowUpRight className="w-3 h-3 shrink-0 text-zinc-400" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 text-xs whitespace-nowrap">
                        <div className="flex flex-col items-start gap-0.5">
                          <button
                            type="button"
                            onClick={() => onOpenQcVault(item)}
                            className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer"
                            title={`Open FindQC folders for ${item.name}`}
                          >
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>FindQC</span>
                            <FolderOpen className="w-3 h-3 shrink-0 opacity-75" aria-hidden="true" />
                          </button>
                          {item.yupooUrl && (
                            <a
                              href={item.yupooUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-900 hover:underline"
                            >
                              <span>
                                {item.sourceSite === 'AAAAJersey'
                                  ? 'Yupoo (pw: aaaajersey)'
                                  : 'Yupoo QC'}
                              </span>
                              <ArrowUpRight className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-sm font-medium text-zinc-950 tabular-nums">
                        {formatCurrency(item.price)}
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-xs text-zinc-700 tabular-nums">
                        <span className="inline-flex items-center justify-end gap-1 font-medium">
                          <Star
                            className="w-3.5 h-3.5 text-amber-500 fill-amber-500"
                            aria-hidden="true"
                          />
                          {item.rating.toFixed(1)}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-sm font-semibold text-zinc-950 tabular-nums">
                        {item.monthlySales.toLocaleString()}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right">
                        <button
                          type="button"
                          onClick={() => onAskAiAboutItem(item)}
                          title="Analyze sellers, sizing & alternatives with USHop AI"
                          aria-label={`Ask AI about ${item.name}`}
                          className="p-1.5 text-emerald-700 hover:text-emerald-950 hover:bg-emerald-50 rounded-md transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
