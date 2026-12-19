import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpDown,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { ResolvedImage } from './ResolvedImage';
import type {
  CategoryTabId,
  ProductItem,
  SortDirection,
  SortField,
  SourcePlatform,
} from '../types/catalog';
import {
  CATEGORY_TABS,
  VERIFIED_YUPOO_SELLERS,
  buildCsvContent,
  filterAndSortProducts,
  formatCurrency,
  formatPlatformLabel,
  formatShortUrl,
  getCategoryMeta,
  getTopBrands,
  paginateItems,
} from '../utils/catalog';
import { ProductThumbnail } from './ProductThumbnail';

interface SpreadsheetViewProps {
  activeCategory: CategoryTabId;
  products: ProductItem[];
  onSelectCategory: (tabId: CategoryTabId) => void;
  onSuggestClothing: (defaultCategory: CategoryTabId) => void;
  onAskAiAboutItem: (item: ProductItem) => void;
  onOpenQcVault: (item: ProductItem) => void;
}

const PAGE_SIZE = 50;

export const SpreadsheetView: React.FC<SpreadsheetViewProps> = ({
  activeCategory,
  products,
  onSelectCategory,
  onSuggestClothing,
  onAskAiAboutItem,
  onOpenQcVault,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<SourcePlatform | 'all'>('all');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [sellerFilter, setSellerFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('monthlySales');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [page, setPage] = useState(1);
  const [previewItem, setPreviewItem] = useState<ProductItem | null>(null);

  const categoryMeta = getCategoryMeta(activeCategory);

  useEffect(() => {
    setPage(1);
    setBrandFilter('all');
  }, [activeCategory]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, platformFilter, brandFilter, sellerFilter, sortField, sortDirection]);

  const tabCounts = useMemo(() => {
    const map: Record<CategoryTabId, number> = {
      'tops-hoodies': 0,
      'bottoms-denim': 0,
      outerwear: 0,
      footwear: 0,
      accessories: 0,
      furniture: 0,
    };
    for (const p of products) {
      map[p.category] += 1;
    }
    return map;
  }, [products]);

  const tabProducts = useMemo(
    () => products.filter((p) => p.category === activeCategory),
    [products, activeCategory]
  );

  const topBrandsInTab = useMemo(() => getTopBrands(tabProducts, 50), [tabProducts]);

  const rows = useMemo(
    () =>
      filterAndSortProducts(tabProducts, {
        searchQuery,
        platform: platformFilter,
        brand: brandFilter,
        yupooOnly: sellerFilter === 'yupoo-all',
        seller: sellerFilter !== 'all' && sellerFilter !== 'yupoo-all' ? sellerFilter : undefined,
        sortField,
        sortDirection,
      }),
    [tabProducts, searchQuery, platformFilter, brandFilter, sellerFilter, sortField, sortDirection]
  );

  const paginated = useMemo(
    () => paginateItems(rows, page, PAGE_SIZE),
    [rows, page]
  );

  const tabAvgPrice =
    rows.length > 0 ? rows.reduce((acc, r) => acc + r.price, 0) / rows.length : 0;
  const tabAvgRating =
    rows.length > 0 ? rows.reduce((acc, r) => acc + r.rating, 0) / rows.length : 0;

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'name' ? 'asc' : 'desc');
    }
  };

  const handleExportCsv = () => {
    const csv = buildCsvContent(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `usfans-${activeCategory}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasActiveFilters =
    Boolean(searchQuery) ||
    platformFilter !== 'all' ||
    brandFilter !== 'all' ||
    sellerFilter !== 'all';

  return (
    <div className="space-y-4">
      {/* Spreadsheet Workbook Tabs Bar */}
      <div
        role="tablist"
        aria-label="Product category tabs"
        className="flex items-center gap-1 overflow-x-auto border-b border-zinc-200 pb-px"
      >
        {CATEGORY_TABS.map((tab) => {
          const isActive = tab.id === activeCategory;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectCategory(tab.id)}
              className={`relative px-3.5 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors flex items-center gap-2 rounded-t-lg cursor-pointer ${
                isActive
                  ? 'text-zinc-950 font-semibold bg-white'
                  : 'text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100/70'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono text-xs text-zinc-400 tabular-nums">
                {tabCounts[tab.id].toLocaleString()}
              </span>
              {isActive && (
                <motion.span
                  layoutId="sheetActiveTabUnderline"
                  transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-zinc-950 rounded-full"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Sheet Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-zinc-950 tracking-tight">
              {categoryMeta.label}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {categoryMeta.description} ·{' '}
              <span className="font-mono tabular-nums text-zinc-700">
                {rows.length.toLocaleString()}
              </span>{' '}
              items · Avg{' '}
              <span className="font-mono tabular-nums text-zinc-700">
                {formatCurrency(tabAvgPrice)}
              </span>{' '}
              ·{' '}
              <span className="font-mono tabular-nums text-zinc-700">
                {tabAvgRating.toFixed(2)}
              </span>{' '}
              avg rating
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={() => onSuggestClothing(activeCategory)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Suggest Clothing</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search
              className="w-4 h-4 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search brand, item, ID..."
              aria-label={`Filter ${categoryMeta.label}`}
              className="w-full pl-8 pr-2.5 py-1.5 text-sm bg-white border border-zinc-200 rounded-lg text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
            />
          </div>

          <select
            aria-label="Filter by brand"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="px-2.5 py-2 text-xs font-medium bg-white border border-zinc-200 rounded-lg text-zinc-700 focus:outline-none focus:border-zinc-950 max-w-[170px]"
          >
            <option value="all">All Brands ({topBrandsInTab.length}+)</option>
            {topBrandsInTab.map((entry) => (
              <option key={entry.brand} value={entry.brand}>
                {entry.brand} ({entry.count})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by seller or Yupoo QC"
            value={sellerFilter}
            onChange={(e) => setSellerFilter(e.target.value)}
            className="px-2.5 py-2 text-xs font-medium bg-white border border-zinc-200 rounded-lg text-zinc-700 focus:outline-none focus:border-zinc-950 max-w-[175px]"
          >
            <option value="all">All Sellers</option>
            <option value="yupoo-all">Verified Yupoo QC</option>
            {VERIFIED_YUPOO_SELLERS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by marketplace"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value as SourcePlatform | 'all')}
            className="px-2.5 py-2 text-xs font-medium bg-white border border-zinc-200 rounded-lg text-zinc-700 focus:outline-none focus:border-zinc-950"
          >
            <option value="all">All Markets</option>
            <option value="weidian">Weidian</option>
            <option value="taobao">Taobao</option>
            <option value="1688">1688</option>
          </select>
        </div>
      </div>

      {/* Spreadsheet Grid */}
      <div className="bg-white border border-zinc-200/80 rounded-2xl overflow-hidden shadow-xs">
        {rows.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <p className="font-display text-base font-semibold text-slate-900">
              No matching products in {categoryMeta.label}
            </p>
            <p className="text-sm text-slate-500 mt-1">
              {hasActiveFilters
                ? 'Try clearing your search, brand, or marketplace filter.'
                : 'Suggest a verified item to add it to this public spreadsheet tab.'}
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setPlatformFilter('all');
                    setBrandFilter('all');
                    setSellerFilter('all');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
                >
                  Clear Filters
                </button>
              )}
              <button
                type="button"
                onClick={() => onSuggestClothing(activeCategory)}
                className="px-4 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 rounded-lg"
              >
                Suggest Clothing
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table
                data-testid="spreadsheet-table"
                className="w-full text-left border-collapse min-w-[1120px]"
              >
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th
                      scope="col"
                      className="py-2.5 pl-3 pr-2 w-10 font-mono border-r border-slate-200/80"
                    >
                      #
                    </th>
                    <th
                      scope="col"
                      className="py-2.5 px-2.5 border-r border-slate-200/80 min-w-[190px]"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort('name')}
                        className="inline-flex items-center gap-1 hover:text-slate-950"
                      >
                        <span>Brand &amp; Product</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" aria-hidden="true" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      className="py-2.5 px-2 border-r border-slate-200/80 w-16 text-center"
                    >
                      Photo
                    </th>
                    <th
                      scope="col"
                      className="py-2.5 px-2.5 border-r border-slate-200/80 w-[155px]"
                    >
                      USFANS Product Link
                    </th>
                    <th
                      scope="col"
                      className="py-2.5 px-2.5 border-r border-slate-200/80 w-[145px]"
                    >
                      Weidian / 1688 / Taobao
                    </th>
                    <th
                      scope="col"
                      className="py-2.5 px-2.5 border-r border-slate-200/80 w-[135px]"
                    >
                      QC Photos
                    </th>
                    <th
                      scope="col"
                      className="py-2.5 px-2.5 text-right border-r border-slate-200/80 w-24"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort('price')}
                        className="inline-flex items-center gap-1 hover:text-slate-950 ml-auto"
                      >
                        <span>Price</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" aria-hidden="true" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      className="py-2.5 px-2.5 text-right border-r border-slate-200/80 w-24"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort('rating')}
                        className="inline-flex items-center gap-1 hover:text-slate-950 ml-auto"
                      >
                        <span>Rating</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" aria-hidden="true" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      className="py-2.5 px-2.5 text-right border-r border-slate-200/80 w-24"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort('monthlySales')}
                        className="inline-flex items-center gap-1 hover:text-slate-950 ml-auto whitespace-nowrap"
                      >
                        <span>Sales/mo</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" aria-hidden="true" />
                      </button>
                    </th>
                    <th scope="col" className="py-2.5 pl-2 pr-3 text-right w-14">
                      AI
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-200 text-sm">
                  {paginated.slice.map((item, idx) => {
                    const rowNumber = paginated.startIndex + idx + 1;

                    return (
                      <tr
                        key={item.id}
                        data-testid="spreadsheet-row"
                        className="bg-white transition-colors hover:bg-slate-50"
                      >
                        <td className="py-2 pl-3 pr-2 font-mono text-xs text-slate-400 tabular-nums border-r border-slate-200/60">
                          {rowNumber}
                        </td>

                        <td className="py-2 px-2.5 border-r border-slate-200/60">
                          <div className="font-medium text-slate-950 leading-snug">
                            {item.name}
                          </div>
                          <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5 truncate max-w-[240px]">
                            <span className="font-semibold text-slate-700">{item.brand}</span>
                            {item.yupooUrl && item.sourceSite && (
                              <span className="text-emerald-700 font-medium truncate">
                                · {item.sourceSite}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Product Image Directly Next to the Links */}
                        <td className="py-1.5 px-2 border-r border-slate-200/60 text-center">
                          <div className="flex justify-center">
                            <ProductThumbnail
                              src={item.imageUrl}
                              alt={item.name}
                              size="sm"
                              onClick={() => setPreviewItem(item)}
                            />
                          </div>
                        </td>

                        {/* Direct USFANS Product Link Column */}
                        <td className="py-2 px-2.5 border-r border-slate-200/60 font-mono text-xs">
                          <a
                            href={item.usfansUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-zinc-800 hover:text-zinc-950 hover:underline truncate max-w-[155px]"
                            title={item.usfansUrl}
                          >
                            <span className="truncate">
                              {formatShortUrl(item.usfansUrl)}
                            </span>
                            <ArrowUpRight className="w-3 h-3 shrink-0 text-zinc-400" aria-hidden="true" />
                          </a>
                        </td>

                        {/* Direct Weidian / 1688 / Taobao Link Column */}
                        <td className="py-2 px-2.5 border-r border-slate-200/60 font-mono text-xs">
                          {item.referenceUrl ? (
                            <a
                              href={item.referenceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 hover:underline truncate max-w-[145px]"
                              title={item.referenceUrl}
                            >
                              <span className="font-sans font-semibold text-slate-500">
                                {formatPlatformLabel(item.platform)}
                              </span>
                              <span className="truncate text-slate-600">
                                {item.itemId ? `#${item.itemId.slice(-6)}` : formatShortUrl(item.referenceUrl)}
                              </span>
                              <ArrowUpRight className="w-3 h-3 shrink-0 text-slate-400" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        {/* Quality Check (Interactive FindQC Folder Vault + Seller Yupoo QC Album) */}
                        <td className="py-2 px-2.5 border-r border-slate-200/60 text-xs whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenQcVault(item)}
                              data-testid="open-qc-vault-btn"
                              className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer"
                              title={`Open FindQC photo folders for ${item.name}`}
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
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-950 hover:underline"
                                title={
                                  item.sourceSite === 'AAAAJersey'
                                    ? 'Open AAAAJersey Yupoo QC Album (password: aaaajersey)'
                                    : `Open ${item.sourceSite || 'Seller'} Yupoo QC Album`
                                }
                              >
                                <span>
                                  {item.sourceSite === 'AAAAJersey'
                                    ? 'Yupoo (pw: aaaajersey)'
                                    : 'Yupoo QC Album'}
                                </span>
                                <ArrowUpRight className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </td>

                        {/* Price Column */}
                        <td className="py-2 px-2.5 text-right border-r border-slate-200/60 font-mono text-sm font-medium text-slate-950 tabular-nums">
                          {formatCurrency(item.price)}
                        </td>

                        {/* Rating Column */}
                        <td className="py-2 px-2.5 text-right border-r border-slate-200/60 font-mono text-xs tabular-nums">
                          <span className="inline-flex items-center justify-end gap-1 text-slate-800">
                            <Star
                              className="w-3.5 h-3.5 text-amber-500 fill-amber-500"
                              aria-hidden="true"
                            />
                            <span className="font-medium">{item.rating.toFixed(1)}</span>
                          </span>
                        </td>

                        {/* Monthly Sales Column */}
                        <td className="py-2 px-2.5 text-right border-r border-slate-200/60 font-mono text-sm font-medium text-slate-900 tabular-nums">
                          {item.monthlySales.toLocaleString()}
                        </td>

                        {/* Ask AI */}
                        <td className="py-2 pl-2 pr-3 text-right whitespace-nowrap">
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

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
              <p className="font-mono tabular-nums">
                Showing {(paginated.startIndex + 1).toLocaleString()}–
                {paginated.endIndex.toLocaleString()} of {rows.length.toLocaleString()} products
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={paginated.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 disabled:opacity-45"
                >
                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <span className="font-mono tabular-nums px-2 text-slate-700">
                  Page {paginated.page} / {paginated.totalPages}
                </span>
                <button
                  type="button"
                  disabled={paginated.page >= paginated.totalPages}
                  onClick={() => setPage((p) => Math.min(paginated.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 disabled:opacity-45"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <p className="text-xs text-slate-500">
        Tip: Click any product photo to inspect full size, open FindQC to browse QC folders, or click the sparkle icon on any row to analyze sellers, sizing, and alternatives with USHop AI.
      </p>

      {/* Product Photo Lightbox */}
      <AnimatePresence>
        {previewItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="preview-photo-title"
            onClick={() => setPreviewItem(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3
                  id="preview-photo-title"
                  className="font-display text-sm font-bold text-slate-950 truncate"
                >
                  {previewItem.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {previewItem.brand} · {formatPlatformLabel(previewItem.platform)} ·{' '}
                  {formatCurrency(previewItem.price)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Close photo preview"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-white p-6 flex items-center justify-center max-h-[60vh]">
              {previewItem.imageUrl ? (
                <ResolvedImage
                  src={previewItem.imageUrl}
                  alt={previewItem.name}
                  referrerPolicy="no-referrer"
                  className="max-h-[50vh] w-auto object-contain rounded-lg"
                  fallback={
                    <p className="text-sm text-slate-500 py-10">No product image attached yet.</p>
                  }
                />
              ) : (
                <p className="text-sm text-slate-500 py-10">No product image attached yet.</p>
              )}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={previewItem.usfansUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                >
                  <span>Open on USFANS</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                {previewItem.referenceUrl && (
                  <a
                    href={previewItem.referenceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-950 hover:underline"
                  >
                    <span>Open {formatPlatformLabel(previewItem.platform)}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = previewItem;
                    setPreviewItem(null);
                    onOpenQcVault(target);
                  }}
                  className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open FindQC Folders</span>
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                {previewItem.yupooUrl && (
                  <a
                    href={previewItem.yupooUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-zinc-600 hover:text-zinc-950 hover:underline"
                  >
                    <span>
                      {previewItem.sourceSite === 'AAAAJersey'
                        ? 'Yupoo (pw: aaaajersey)'
                        : 'Yupoo QC Album'}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  const target = previewItem;
                  setPreviewItem(null);
                  onAskAiAboutItem(target);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-zinc-950 hover:bg-zinc-800 rounded-lg cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Analyze with USHop AI</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
