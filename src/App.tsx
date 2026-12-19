import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Armchair,
  BookOpen,
  Bot,
  Flame,
  Loader2,
  Menu,
  Search,
  Shirt,
  Sparkles,
  X,
} from 'lucide-react';
import { SEED_USFANS_CATALOG } from './data/seedCatalog';
import {
  CATEGORY_TABS,
  getCategoryMeta,
  hydrateCompactCatalog,
} from './utils/catalog';
import type {
  CategoryTabId,
  CompactCatalogRow,
  ProductItem,
  WorkspaceViewId,
} from './types/catalog';
import { BestSellersView } from './components/BestSellersView';
import { SpreadsheetView } from './components/SpreadsheetView';
import { DictionaryView } from './components/DictionaryView';
import { GlobalSearchResultsView } from './components/GlobalSearchResultsView';
import { SideAiPanel, type SideAiTab } from './components/SideAiPanel';
import { QcVaultModal } from './components/QcVaultModal';

const SPRING_NAV = { type: 'spring' as const, stiffness: 460, damping: 36 };
const VIEW_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export default function App() {
  // Public catalog: base 8,738+ cleaned real catalog + server-shared AI-approved community suggestions
  const [baseCatalog, setBaseCatalog] = useState<ProductItem[]>(SEED_USFANS_CATALOG);
  const [communitySuggestions, setCommunitySuggestions] = useState<ProductItem[]>([]);
  const [isHydratingCatalog, setIsHydratingCatalog] = useState(true);

  const products = useMemo(() => {
    if (communitySuggestions.length === 0) return baseCatalog;
    const communityIds = new Set(communitySuggestions.map((s) => s.id));
    return [
      ...communitySuggestions,
      ...baseCatalog.filter((baseItem) => !communityIds.has(baseItem.id)),
    ];
  }, [baseCatalog, communitySuggestions]);

  const [activeView, setActiveView] = useState<WorkspaceViewId>('best-sellers');
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Side AI Chatbot & Clothing Suggestion panel state
  const [desktopAiOpen, setDesktopAiOpen] = useState(true);
  const [mobileAiOpen, setMobileAiOpen] = useState(false);
  const [sideAiTab, setSideAiTab] = useState<SideAiTab>('chat');
  const [suggestPrefillName, setSuggestPrefillName] = useState('');
  const [suggestPrefillCategory, setSuggestPrefillCategory] = useState<CategoryTabId | 'auto'>(
    'auto'
  );
  const [queuedChatPrompt, setQueuedChatPrompt] = useState<{ id: number; text: string } | null>(
    null
  );

  const [qcVaultItem, setQcVaultItem] = useState<ProductItem | null>(null);

  // Inline notification banner
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // Hydrate full 8,738+ restocked & cleaned Yupoo-focused catalog bundle + shared public AI-approved community suggestions
  useEffect(() => {
    let cancelled = false;
    const catalogUrl = `${import.meta.env.BASE_URL}usfans-catalog.json?v=8738-restocked`;
    const isStaticGithubPages = window.location.hostname.endsWith('.github.io');
    Promise.all([
      fetch(catalogUrl)
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
      isStaticGithubPages
        ? Promise.resolve(null)
        : fetch('/api/suggestions')
            .then((res) => {
              const ct = res.headers.get('content-type') || '';
              return res.ok && ct.includes('application/json') ? res.json() : null;
            })
            .catch(() => null),
    ])
      .then(([catalogRows, suggestionsData]) => {
        if (cancelled) return;
        if (Array.isArray(catalogRows) && catalogRows.length > 0) {
          setBaseCatalog(hydrateCompactCatalog(catalogRows as CompactCatalogRow[]));
        }
        if (suggestionsData && Array.isArray(suggestionsData.items)) {
          setCommunitySuggestions(suggestionsData.items as ProductItem[]);
        }
      })
      .finally(() => {
        if (!cancelled) setIsHydratingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!bannerMessage) return;
    const t = window.setTimeout(() => setBannerMessage(null), 5000);
    return () => window.clearTimeout(t);
  }, [bannerMessage]);

  const tabCounts = useMemo(() => {
    const counts: Record<CategoryTabId, number> = {
      'tops-hoodies': 0,
      'bottoms-denim': 0,
      outerwear: 0,
      footwear: 0,
      accessories: 0,
      furniture: 0,
    };
    for (const p of products) {
      counts[p.category] += 1;
    }
    return counts;
  }, [products]);

  const handleOpenSuggestPanel = (options?: {
    name?: string;
    category?: CategoryTabId | 'auto';
  }) => {
    setSuggestPrefillName(options?.name ?? '');
    setSuggestPrefillCategory(options?.category ?? 'auto');
    setSideAiTab('suggest');
    if (window.innerWidth >= 1280) {
      setDesktopAiOpen(true);
    } else {
      setMobileAiOpen(true);
    }
  };

  const handleAskAiPrompt = (promptText: string) => {
    setSideAiTab('chat');
    if (window.innerWidth >= 1280) {
      setDesktopAiOpen(true);
    } else {
      setMobileAiOpen(true);
    }
    setQueuedChatPrompt({ id: Date.now(), text: promptText });
  };

  const handleSuggestionApproved = (newItem: ProductItem) => {
    setCommunitySuggestions((prev) => [newItem, ...prev.filter((p) => p.id !== newItem.id)]);
    setBannerMessage(
      `AI approved & added "${newItem.name}" publicly to ${getCategoryMeta(newItem.category).label}.`
    );
  };

  const handleAskAiAboutItem = (item: ProductItem) => {
    const sellerLabel = item.sourceSite ? ` from ${item.sourceSite}` : '';
    handleAskAiPrompt(
      `Analyze "${item.name}" (${item.brand}, $${item.price.toFixed(2)}${sellerLabel}): compare verified sellers/batches in the archive, suggest top alternatives, and give sizing & QC tips.`
    );
  };

  const navigateToView = (view: WorkspaceViewId) => {
    setGlobalSearchQuery('');
    setActiveView(view);
    setMobileMenuOpen(false);
  };

  const isCategoryView = CATEGORY_TABS.some((t) => t.id === activeView);
  const isSearchingGlobally = globalSearchQuery.trim().length > 0;

  const currentBreadcrumb = useMemo(() => {
    if (isSearchingGlobally) return 'Search Results';
    if (activeView === 'best-sellers') return 'Best Sellers';
    if (activeView === 'dictionary') return 'A–Z Dictionary';
    return getCategoryMeta(activeView as CategoryTabId).label;
  }, [activeView, isSearchingGlobally]);

  const clothingTabs = CATEGORY_TABS.filter((t) => t.group === 'Clothing');
  const furnitureTab = CATEGORY_TABS.find((t) => t.id === 'furniture')!;

  const renderNavContent = (navPrefix: 'desktop' | 'mobile') => {
    const activePillId = `sidebarActiveNav-${navPrefix}`;

    const renderNavButton = ({
      id,
      label,
      icon,
      count,
      isActive,
    }: {
      id: WorkspaceViewId;
      label: string;
      icon: React.ReactNode;
      count?: string;
      isActive: boolean;
    }) => (
      <button
        key={id}
        type="button"
        onClick={() => navigateToView(id)}
        className={`relative w-full flex items-center justify-between px-2.5 py-2 text-sm rounded-lg transition-colors ${
          isActive
            ? 'text-zinc-950 font-semibold'
            : 'text-zinc-400 hover:text-white hover:bg-white/[0.06] font-medium'
        }`}
      >
        {isActive && (
          <motion.span
            layoutId={activePillId}
            transition={SPRING_NAV}
            className="absolute inset-0 rounded-lg bg-white shadow-xs"
            aria-hidden="true"
          />
        )}
        <span className="relative z-10 flex items-center gap-2.5 truncate">
          {icon}
          <span className="truncate">{label}</span>
        </span>
        {count && (
          <span
            className={`relative z-10 font-mono text-xs tabular-nums ${
              isActive ? 'text-zinc-500' : 'text-zinc-600'
            }`}
          >
            {count}
          </span>
        )}
      </button>
    );

    return (
      <div className="flex flex-col h-full bg-[#0B0C0F] text-zinc-200">
        <div className="px-5 h-16 flex items-center justify-between border-b border-zinc-800/80 shrink-0">
          <motion.button
            type="button"
            whileHover={{ x: 1 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => navigateToView('best-sellers')}
            className="flex items-center gap-2.5 text-left group min-w-0"
          >
            <span className="w-7 h-7 rounded-lg bg-white text-zinc-950 font-display font-extrabold text-sm flex items-center justify-center shrink-0 tracking-tighter shadow-xs transition-transform duration-200 group-hover:scale-105">
              U
            </span>
            <div className="min-w-0 leading-tight">
              <span className="block font-display text-[15px] font-bold tracking-tight text-white whitespace-nowrap">
                USHop project
              </span>
              <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                QC Archive
              </span>
            </div>
          </motion.button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-zinc-400 hover:text-white rounded-md"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav aria-label="Workbook navigation" className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          <div>
            <p className="px-2.5 text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 mb-2">
              Overview
            </p>
            <div className="space-y-1">
              {renderNavButton({
                id: 'best-sellers',
                label: 'Best Sellers',
                isActive: !isSearchingGlobally && activeView === 'best-sellers',
                icon: (
                  <Flame
                    className={`w-4 h-4 shrink-0 ${
                      !isSearchingGlobally && activeView === 'best-sellers'
                        ? 'text-emerald-600'
                        : 'text-zinc-500'
                    }`}
                    aria-hidden="true"
                  />
                ),
              })}

              {renderNavButton({
                id: 'dictionary',
                label: 'A–Z Dictionary',
                count: 'A–Z',
                isActive: !isSearchingGlobally && activeView === 'dictionary',
                icon: (
                  <BookOpen
                    className={`w-4 h-4 shrink-0 ${
                      !isSearchingGlobally && activeView === 'dictionary'
                        ? 'text-zinc-950'
                        : 'text-zinc-500'
                    }`}
                    aria-hidden="true"
                  />
                ),
              })}
            </div>
          </div>

          <div>
            <p className="px-2.5 text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 mb-2">
              Catalog Sheets
            </p>
            <div className="space-y-1">
              {clothingTabs.map((tab) => {
                const active = !isSearchingGlobally && activeView === tab.id;
                return renderNavButton({
                  id: tab.id,
                  label: tab.label,
                  count: tabCounts[tab.id].toLocaleString(),
                  isActive: active,
                  icon: (
                    <Shirt
                      className={`w-4 h-4 shrink-0 ${active ? 'text-zinc-950' : 'text-zinc-500'}`}
                      aria-hidden="true"
                    />
                  ),
                });
              })}
            </div>
          </div>

          <div>
            <p className="px-2.5 text-[11px] font-mono uppercase tracking-[0.14em] text-zinc-500 mb-2">
              Objects &amp; Living
            </p>
            {renderNavButton({
              id: 'furniture',
              label: furnitureTab.label,
              count: tabCounts.furniture.toLocaleString(),
              isActive: !isSearchingGlobally && activeView === 'furniture',
              icon: (
                <Armchair
                  className={`w-4 h-4 shrink-0 ${
                    !isSearchingGlobally && activeView === 'furniture'
                      ? 'text-zinc-950'
                      : 'text-zinc-500'
                  }`}
                  aria-hidden="true"
                />
              ),
            })}
          </div>
        </nav>

        {/* Public Catalog Footer */}
        <div className="p-4 border-t border-zinc-800/80 bg-zinc-950/60 space-y-3 shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">USHop Public Archive</p>
            <p className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
              {products.length.toLocaleString()} finds · 100% QC Vault
            </p>
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => {
              setMobileMenuOpen(false);
              handleOpenSuggestPanel({
                category: isCategoryView ? (activeView as CategoryTabId) : 'auto',
              });
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Suggest Clothing</span>
          </motion.button>
        </div>
      </div>
    );
  };

  const viewKey = isSearchingGlobally ? 'global-search' : activeView;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F5F6F8] text-zinc-950 flex">
        {/* Desktop Left Navigation Sidebar */}
        <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 bg-[#0B0C0F] border-r border-zinc-800/80 sticky top-0 h-screen">
          {renderNavContent('desktop')}
        </aside>

        {/* Mobile Navigation Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 z-40 lg:hidden flex"
            >
              <div
                className="fixed inset-0 bg-zinc-950/60 backdrop-blur-xs"
                onClick={() => setMobileMenuOpen(false)}
              />
              <motion.aside
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 380, damping: 36 }}
                className="relative z-10 w-72 max-w-[85vw] bg-[#0B0C0F] h-full border-r border-zinc-800 shadow-2xl"
              >
                {renderNavContent('mobile')}
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Center Main Content Area */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top Header with Global Search Bar */}
          <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-zinc-200/80 min-h-16 px-4 sm:px-6 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 shrink-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 -ml-2 text-zinc-600 hover:text-zinc-950 rounded-lg shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="lg:hidden font-display font-bold text-zinc-950 tracking-tight">
                  USHop project
                </span>
                <span className="lg:hidden text-zinc-300" aria-hidden="true">
                  /
                </span>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.h1
                    key={currentBreadcrumb}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.16, ease: VIEW_EASE }}
                    className="font-display font-bold text-zinc-950 truncate tracking-tight"
                  >
                    {currentBreadcrumb}
                  </motion.h1>
                </AnimatePresence>
                {isHydratingCatalog && (
                  <Loader2
                    className="w-3.5 h-3.5 text-emerald-600 animate-spin shrink-0"
                    aria-hidden="true"
                  />
                )}
              </div>
            </div>

            {/* Prominent Global Search Bar */}
            <div className="order-3 sm:order-2 w-full sm:flex-1 sm:max-w-md relative">
              <Search
                className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={globalSearchQuery}
                onChange={(e) => setGlobalSearchQuery(e.target.value)}
                placeholder={`Search ${products.length.toLocaleString()} archive pieces, brands, shoes...`}
                aria-label="Search entire catalog"
                className="w-full pl-9 pr-8 py-2 text-sm bg-zinc-100/80 border border-zinc-200/80 rounded-lg text-zinc-950 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950 transition-all duration-150"
              />
              {globalSearchQuery && (
                <button
                  type="button"
                  onClick={() => setGlobalSearchQuery('')}
                  aria-label="Clear search query"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400 hover:text-zinc-800 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Header Actions: Suggest Clothing + Side AI Chat Toggle */}
            <div className="order-2 sm:order-3 flex items-center gap-2 shrink-0">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() =>
                  handleOpenSuggestPanel({
                    category: isCategoryView ? (activeView as CategoryTabId) : 'auto',
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span className="hidden sm:inline">Suggest Clothing</span>
                <span className="sm:hidden">Suggest</span>
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => {
                  setSideAiTab('chat');
                  if (window.innerWidth >= 1280) {
                    setDesktopAiOpen((prev) => !prev);
                  } else {
                    setMobileAiOpen((prev) => !prev);
                  }
                }}
                aria-label="Toggle AI Catalog Assistant"
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  desktopAiOpen
                    ? 'bg-zinc-100 text-zinc-950 border-zinc-300 hover:bg-zinc-200/70'
                    : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
                }`}
              >
                <Bot className="w-3.5 h-3.5 text-zinc-900" aria-hidden="true" />
                <span className="hidden md:inline">AI Chat</span>
              </motion.button>
            </div>
          </header>

          {/* Workspace Viewport */}
          <main className="flex-1 p-4 sm:p-6 max-w-[1280px] w-full mx-auto space-y-5">
            <AnimatePresence>
              {bannerMessage && (
                <motion.div
                  initial={{ opacity: 0, y: -10, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.98 }}
                  transition={{ duration: 0.2, ease: VIEW_EASE }}
                  role="status"
                  className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-950 rounded-xl text-sm flex items-center justify-between gap-4 shadow-xs"
                >
                  <span>{bannerMessage}</span>
                  <button
                    type="button"
                    onClick={() => setBannerMessage(null)}
                    aria-label="Dismiss notification"
                    className="text-emerald-700 hover:text-emerald-950"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={viewKey}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: VIEW_EASE }}
              >
                {isSearchingGlobally ? (
                  <GlobalSearchResultsView
                    query={globalSearchQuery.trim()}
                    products={products}
                    onClearSearch={() => setGlobalSearchQuery('')}
                    onSelectCategoryTab={(tabId) => navigateToView(tabId)}
                    onAskAiAboutQuery={(q) => handleAskAiPrompt(q)}
                    onSuggestItem={(prefill) => handleOpenSuggestPanel({ name: prefill })}
                    onOpenQcVault={(item) => setQcVaultItem(item)}
                  />
                ) : (
                  <>
                    {activeView === 'best-sellers' && (
                      <BestSellersView
                        products={products}
                        onSelectCategoryTab={(tabId) => navigateToView(tabId)}
                        onOpenDictionary={() => navigateToView('dictionary')}
                        onSuggestClothing={() => handleOpenSuggestPanel()}
                        onAskAiAboutItem={handleAskAiAboutItem}
                        onOpenQcVault={(item) => setQcVaultItem(item)}
                      />
                    )}

                    {activeView === 'dictionary' && (
                      <DictionaryView
                        products={products}
                        onSelectCategoryTab={(tabId) => navigateToView(tabId)}
                        onSuggestClothing={(prefill) => handleOpenSuggestPanel({ name: prefill })}
                        onOpenQcVault={(item) => setQcVaultItem(item)}
                      />
                    )}

                    {isCategoryView && (
                      <SpreadsheetView
                        activeCategory={activeView as CategoryTabId}
                        products={products}
                        onSelectCategory={(tabId) => navigateToView(tabId)}
                        onSuggestClothing={(cat) => handleOpenSuggestPanel({ category: cat })}
                        onAskAiAboutItem={handleAskAiAboutItem}
                        onOpenQcVault={(item) => setQcVaultItem(item)}
                      />
                    )}
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        {/* Desktop Docked Right-Side AI Chatbot & Clothing Suggestion Panel */}
        <AnimatePresence initial={false}>
          {desktopAiOpen && (
            <motion.aside
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.22, ease: VIEW_EASE }}
              aria-label="AI Catalog Chatbot and Clothing Suggestions"
              className="hidden xl:flex xl:flex-col w-[356px] shrink-0 bg-white border-l border-zinc-200/80 sticky top-0 h-screen"
            >
              <SideAiPanel
                activeTab={sideAiTab}
                onTabChange={setSideAiTab}
                products={products}
                totalCatalogCount={products.length}
                communitySuggestions={communitySuggestions}
                prefillSuggestName={suggestPrefillName}
                prefillSuggestCategory={suggestPrefillCategory}
                queuedChatPrompt={queuedChatPrompt}
                onSuggestionApproved={handleSuggestionApproved}
                onSelectCategoryTab={(tabId) => navigateToView(tabId)}
                onOpenGlobalSearch={(q) => setGlobalSearchQuery(q)}
                onOpenQcVault={(item) => setQcVaultItem(item)}
              />
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Mobile / Tablet Slide-Over AI Chatbot & Clothing Suggestion Drawer */}
        <AnimatePresence>
          {mobileAiOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 z-40 xl:hidden flex justify-end"
            >
              <div
                className="fixed inset-0 bg-zinc-950/50 backdrop-blur-xs"
                onClick={() => setMobileAiOpen(false)}
              />
              <motion.aside
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', stiffness: 380, damping: 36 }}
                aria-label="AI Catalog Chatbot and Clothing Suggestions"
                className="relative z-10 w-[356px] max-w-[92vw] bg-white h-full border-l border-zinc-200 shadow-2xl"
              >
                <SideAiPanel
                  activeTab={sideAiTab}
                  onTabChange={setSideAiTab}
                  products={products}
                  totalCatalogCount={products.length}
                  communitySuggestions={communitySuggestions}
                  prefillSuggestName={suggestPrefillName}
                  prefillSuggestCategory={suggestPrefillCategory}
                  queuedChatPrompt={queuedChatPrompt}
                  onSuggestionApproved={handleSuggestionApproved}
                  onSelectCategoryTab={(tabId) => navigateToView(tabId)}
                  onOpenGlobalSearch={(q) => setGlobalSearchQuery(q)}
                  onOpenQcVault={(item) => {
                    setMobileAiOpen(false);
                    setQcVaultItem(item);
                  }}
                  onCloseMobile={() => setMobileAiOpen(false)}
                />
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>

        {/* FindQC Interactive Folder Vault Modal */}
        <QcVaultModal
          item={qcVaultItem}
          allProducts={products}
          onClose={() => setQcVaultItem(null)}
        />
      </div>
    </MotionConfig>
  );
}
