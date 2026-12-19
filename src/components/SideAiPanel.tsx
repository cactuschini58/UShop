import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowUpRight,
  Bot,
  Brain,
  CheckCircle2,
  FolderOpen,
  Globe,
  ImagePlus,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type {
  CatalogChatMessage,
  CategoryTabId,
  ProductItem,
  SuggestionReviewResult,
  WebCitation,
} from '../types/catalog';
import {
  CATEGORY_TABS,
  buildQcUrl,
  formatCurrency,
  formatPlatformLabel,
  getCategoryMeta,
  normalizeCategoryFromLabel,
  parseMarketplaceLink,
  preValidateSuggestionInput,
} from '../utils/catalog';
import {
  executeCatalogSearchTool,
  executeCompareSellersTool,
  executeOutfitHaulTool,
} from '../utils/aiCatalogTools';
import { cleanProductTitleAndBrand } from '../utils/productTitle';
import { ProductThumbnail } from './ProductThumbnail';

export type SideAiTab = 'chat' | 'suggest';

interface SideAiPanelProps {
  activeTab: SideAiTab;
  onTabChange: (tab: SideAiTab) => void;
  products: ProductItem[];
  totalCatalogCount: number;
  communitySuggestions: ProductItem[];
  prefillSuggestName?: string;
  prefillSuggestCategory?: CategoryTabId | 'auto';
  queuedChatPrompt?: { id: number; text: string } | null;
  onSuggestionApproved: (product: ProductItem) => void;
  onSelectCategoryTab: (tabId: CategoryTabId) => void;
  onOpenGlobalSearch: (query: string) => void;
  onOpenQcVault: (item: ProductItem) => void;
  onCloseMobile?: () => void;
}

const SAMPLE_PROMPTS = [
  {
    label: 'Outfit Builder',
    prompt: 'Build a $180 streetwear outfit with sneakers, denim, and a hoodie',
  },
  {
    label: 'Seller & Batch Compare',
    prompt: 'Compare the best verified Yupoo sellers for Maison Margiela GAT and Jordan 4',
  },
  {
    label: 'Budget Hunt',
    prompt: "Best Levi's 501 jeans and Ralph Lauren knits under $45",
  },
  {
    label: 'Català · Outfit',
    prompt: 'Fes-me un outfit complet per menys de 160$ amb sabates i texans',
  },
];

const TOOL_LABELS: Record<string, string> = {
  search_catalog: 'Archive Search',
  build_outfit_haul: 'Outfit Builder',
  compare_sellers_and_batches: 'Seller Compare',
  get_catalog_stats: 'Archive Analytics',
  google_search: 'Web Grounding',
};

function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-950">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedAiText({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let bulletBuffer: string[] = [];

  const flushBullets = (keyPrefix: number) => {
    if (bulletBuffer.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyPrefix}`} className="list-disc pl-4 space-y-1 my-1.5">
        {bulletBuffer.map((b, idx) => (
          <li key={idx} className="leading-relaxed">
            {renderInlineBold(b)}
          </li>
        ))}
      </ul>
    );
    bulletBuffer = [];
  };

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) {
      flushBullets(index);
      return;
    }
    const bulletMatch = line.match(/^[-*•]\s+(.*)$/);
    if (bulletMatch) {
      bulletBuffer.push(bulletMatch[1]);
      return;
    }
    flushBullets(index);
    blocks.push(
      <p key={`p-${index}`} className="leading-relaxed mb-1.5 last:mb-0">
        {renderInlineBold(line)}
      </p>
    );
  });
  flushBullets(lines.length);

  return <div className="space-y-0.5">{blocks}</div>;
}

async function compressImageToDataUrl(file: File): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
}> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  // Resize large images client-side so visual search stays fast & crisp
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const MAX_EDGE = 1024;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > MAX_EDGE || height > MAX_EDGE) {
        const scale = MAX_EDGE / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const mime = file.type.startsWith('image/') ? file.type : 'image/jpeg';
        resolve({
          dataUrl: rawDataUrl,
          base64: rawDataUrl.replace(/^data:[^;]+;base64,/, ''),
          mimeType: mime,
        });
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const jpegUrl = canvas.toDataURL('image/jpeg', 0.84);
      resolve({
        dataUrl: jpegUrl,
        base64: jpegUrl.replace(/^data:[^;]+;base64,/, ''),
        mimeType: 'image/jpeg',
      });
    };
    img.onerror = () => {
      const mime = file.type.startsWith('image/') ? file.type : 'image/jpeg';
      resolve({
        dataUrl: rawDataUrl,
        base64: rawDataUrl.replace(/^data:[^;]+;base64,/, ''),
        mimeType: mime,
      });
    };
    img.src = rawDataUrl;
  });
}

function formatCitationHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url.slice(0, 28);
  }
}

export const SideAiPanel: React.FC<SideAiPanelProps> = ({
  activeTab,
  onTabChange,
  products,
  totalCatalogCount,
  communitySuggestions,
  prefillSuggestName = '',
  prefillSuggestCategory = 'auto',
  queuedChatPrompt,
  onSuggestionApproved,
  onSelectCategoryTab,
  onOpenGlobalSearch,
  onOpenQcVault,
  onCloseMobile,
}) => {
  // Chat state
  const [messages, setMessages] = useState<CatalogChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [attachedImage, setAttachedImage] = useState<{
    dataUrl: string;
    base64: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [deepReasoning, setDeepReasoning] = useState(false);
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastProcessedPromptId = useRef<number>(0);

  const welcomeMessage: CatalogChatMessage = {
    id: 'welcome',
    role: 'assistant',
    text: `Welcome to **USHop AI**. I can search all ${totalCatalogCount.toLocaleString()} archived pieces, build budget outfits & hauls, compare verified Yupoo sellers, look up live sizing/SKUs on the web, and match items from any clothing or sneaker photo you upload.`,
    timestamp: '',
  };
  const visibleMessages = [welcomeMessage, ...messages];

  // Suggest Clothing form state
  const [suggestName, setSuggestName] = useState(prefillSuggestName);
  const [suggestLink, setSuggestLink] = useState('');
  const [suggestCategory, setSuggestCategory] = useState<CategoryTabId | 'auto'>(
    prefillSuggestCategory
  );
  const [suggestPrice, setSuggestPrice] = useState('');
  const [suggestNotes, setSuggestNotes] = useState('');
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewResult, setReviewResult] = useState<SuggestionReviewResult | null>(null);

  useEffect(() => {
    if (prefillSuggestName) {
      setSuggestName(prefillSuggestName);
      setReviewResult(null);
      setReviewError(null);
    }
  }, [prefillSuggestName]);

  useEffect(() => {
    setSuggestCategory(prefillSuggestCategory);
  }, [prefillSuggestCategory]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, isSendingChat]);

  const handleSelectImageFile = async (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setChatError('Please attach an image file (JPG, PNG, or WebP).');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setChatError('Image is too large (max 12MB).');
      return;
    }
    try {
      setChatError(null);
      const compressed = await compressImageToDataUrl(file);
      setAttachedImage({
        ...compressed,
        name: file.name || 'uploaded-photo.jpg',
      });
    } catch {
      setChatError('Could not load that image. Please try another file.');
    }
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          void handleSelectImageFile(file);
          break;
        }
      }
    }
  };

  const runStaticPagesFallback = (queryText: string): CatalogChatMessage => {
    const lower = queryText.toLowerCase();
    const budgetMatch = lower.match(/(?:\$|usd|€|eur)?\s*(\d{2,4})\s*(?:\$|usd|€|eur)?/);
    const isOutfit = /\b(outfit|haul|fit|look|complet|capsule|conjunt)\b/i.test(lower);
    const isCompare = /\b(compare|compar|best seller|millor venedor|batch|batches|sellers)\b/i.test(lower);

    if (isOutfit) {
      const budget = budgetMatch ? Number(budgetMatch[1]) : 180;
      const haul = executeOutfitHaulTool(products, { budgetUsd: budget, style: queryText });
      return {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: `Built a **${haul.items.length}-piece outfit** totaling **${formatCurrency(haul.haulSummary.totalPriceUsd)}** (under your ${formatCurrency(budget)} budget). Inspect FindQC folders or open USFANS links directly on each piece below.`,
        matchedProducts: haul.items,
        totalMatches: haul.items.length,
        haulSummary: haul.haulSummary,
        toolsUsed: ['build_outfit_haul'],
        timestamp: new Date().toISOString(),
      };
    }

    if (isCompare) {
      const cleanQ = queryText
        .replace(/\b(compare|best|verified|yupoo|sellers|batches|for|the|and)\b/gi, ' ')
        .trim();
      const cmp = executeCompareSellersTool(products, { query: cleanQ || queryText });
      const sellerLine = cmp.compactSummary.sellers
        .slice(0, 3)
        .map((s) => `**${s.seller}** (${s.itemCount} items, avg ${formatCurrency(s.avgPriceUsd)})`)
        .join(' · ');
      return {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text:
          cmp.totalMatches > 0
            ? `Found **${cmp.totalMatches.toLocaleString()}** listings across verified sellers: ${sellerLine}.`
            : `No verified seller matches found for "${queryText}".`,
        matchedProducts: cmp.topItems,
        totalMatches: cmp.totalMatches,
        toolsUsed: ['compare_sellers_and_batches'],
        timestamp: new Date().toISOString(),
      };
    }

    const local = executeCatalogSearchTool(products, { query: queryText, limit: 6 });
    if (local.totalMatches > 0) {
      const highlights = local.items
        .slice(0, 2)
        .map((item) => `**${item.name}** (${formatCurrency(item.price)})`)
        .join(' and ');
      return {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: `Found **${local.totalMatches.toLocaleString()}** matching items in the archive, including ${highlights}. Use FindQC or USFANS on the cards below.`,
        matchedProducts: local.items,
        totalMatches: local.totalMatches,
        toolsUsed: ['search_catalog'],
        timestamp: new Date().toISOString(),
      };
    }

    const isExcludedBrand = /\b(zara|shein|h&m|primark|temu)\b/i.test(queryText);
    return {
      id: `a-${Date.now()}`,
      role: 'assistant',
      text: isExcludedBrand
        ? 'Fast-fashion brands like Zara are excluded from the curated USHop archive.'
        : `No matches found for "${queryText}" right now. Submit a direct product link in the **Suggest Item** tab to add it.`,
      matchedProducts: [],
      totalMatches: 0,
      notFoundQuery: isExcludedBrand ? undefined : queryText,
      toolsUsed: ['search_catalog'],
      timestamp: new Date().toISOString(),
    };
  };

  const sendChatMessage = async (textOverride?: string) => {
    const rawText = (textOverride ?? chatInput).trim();
    const imageToSend = textOverride ? null : attachedImage;
    if ((!rawText && !imageToSend) || isSendingChat) return;

    const displayPrompt =
      rawText || 'Identify this item from the photo and find matching pieces in the USHop archive.';

    const userMsg: CatalogChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: displayPrompt,
      imagePreviewUrl: imageToSend?.dataUrl,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!textOverride) {
      setChatInput('');
      setAttachedImage(null);
    }
    setChatError(null);
    setIsSendingChat(true);

    try {
      const res = await fetch('/api/chat/catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: rawText,
          history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          imageBase64: imageToSend?.base64,
          imageMimeType: imageToSend?.mimeType,
          deepReasoning,
          useWebSearch,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        // Static host fallback (e.g. GitHub Pages where Express API is absent)
        setMessages((prev) => [...prev, runStaticPagesFallback(displayPrompt)]);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setChatError(data.error || 'Could not reach USHop AI. Please try again.');
        return;
      }

      const aiMsg: CatalogChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: data.reply,
        matchedProducts: Array.isArray(data.matchedProducts) ? data.matchedProducts : [],
        totalMatches: typeof data.totalMatches === 'number' ? data.totalMatches : 0,
        notFoundQuery: data.notFoundQuery,
        sources: Array.isArray(data.sources) ? (data.sources as WebCitation[]) : [],
        toolsUsed: Array.isArray(data.toolsUsed) ? (data.toolsUsed as string[]) : [],
        haulSummary: data.haulSummary,
        deepReasoning: Boolean(data.deepReasoning),
        modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : undefined,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch {
      const isStaticHost = window.location.hostname.endsWith('.github.io');
      if (isStaticHost) {
        setMessages((prev) => [...prev, runStaticPagesFallback(displayPrompt)]);
      } else {
        setChatError('Network error reaching USHop AI. Please check your connection and retry.');
      }
    } finally {
      setIsSendingChat(false);
    }
  };

  useEffect(() => {
    if (
      queuedChatPrompt &&
      queuedChatPrompt.id !== lastProcessedPromptId.current &&
      queuedChatPrompt.text.trim()
    ) {
      lastProcessedPromptId.current = queuedChatPrompt.id;
      onTabChange('chat');
      void sendChatMessage(queuedChatPrompt.text);
    }
  }, [queuedChatPrompt]);

  const handleSubmitSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReviewing) return;

    setReviewError(null);
    setReviewResult(null);

    if (!suggestName.trim() || !suggestLink.trim()) {
      setReviewError('Please enter both the clothing item name and a direct product link.');
      return;
    }

    const runLocalSuggestionFallback = (): SuggestionReviewResult => {
      const cleanName = suggestName.trim();
      const cleanLink = suggestLink.trim();
      const cleanNotes = suggestNotes.trim();
      const pre = preValidateSuggestionInput({
        name: cleanName,
        link: cleanLink,
        notes: cleanNotes,
      });
      if (!pre.ok) {
        return {
          approved: false,
          reason: pre.reason || 'Suggestion did not pass link or catalog quality checks.',
          checks: {
            linkValid: pre.linkValid,
            appropriateItem: pre.appropriateItem,
            brandStandardMet: pre.brandStandardMet,
            notDuplicate: true,
          },
        };
      }
      const parsed = parseMarketplaceLink(cleanLink);
      if (!parsed) {
        return {
          approved: false,
          reason:
            'Please paste a direct Weidian, Taobao, 1688, or USFANS product link with a numeric item ID.',
          checks: {
            linkValid: false,
            appropriateItem: true,
            brandStandardMet: true,
            notDuplicate: true,
          },
        };
      }
      const duplicateItem = products.find(
        (p) =>
          (p.itemId && p.itemId === parsed.itemId) ||
          p.usfansUrl.toLowerCase() === parsed.usfansUrl.toLowerCase()
      );
      if (duplicateItem) {
        return {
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
      }

      const finalCategory: CategoryTabId =
        suggestCategory !== 'auto'
          ? suggestCategory
          : normalizeCategoryFromLabel(cleanName);
      const parsedPrice = suggestPrice ? Number.parseFloat(suggestPrice) : NaN;
      const finalPrice =
        Number.isFinite(parsedPrice) && parsedPrice > 0 ? Number(parsedPrice.toFixed(2)) : 45;

      const cleaned = cleanProductTitleAndBrand(cleanName, '');
      const newProduct: ProductItem = {
        id: `community-${parsed.itemId}-${Date.now().toString(36)}`,
        name: cleaned.name,
        brand: cleaned.brand,
        category: finalCategory,
        platform: parsed.platform,
        itemId: parsed.itemId,
        usfansUrl: parsed.usfansUrl,
        referenceUrl: parsed.rawUrl,
        qcUrl: parsed.qcUrl || buildQcUrl(parsed.platform, parsed.itemId),
        imageUrl: '',
        sourceSite: 'Community Suggested (Verified)',
        price: finalPrice,
        rating: 4.8,
        reviewsCount: 1,
        monthlySales: 120,
        trendStatus: 'steady',
        trendDeltaPct: 0,
        notes:
          cleanNotes ||
          `Verified community suggestion · ${formatPlatformLabel(parsed.platform)} #${parsed.itemId}`,
        liveUpdatedAt: new Date().toISOString(),
      };

      return {
        approved: true,
        reason: `Verified direct ${formatPlatformLabel(parsed.platform)} link and added "${newProduct.name}" to ${getCategoryMeta(finalCategory).label}.`,
        checks: {
          linkValid: true,
          appropriateItem: true,
          brandStandardMet: true,
          notDuplicate: true,
        },
        product: newProduct,
      };
    };

    setIsReviewing(true);
    try {
      const res = await fetch('/api/suggestions/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: suggestName.trim(),
          link: suggestLink.trim(),
          category: suggestCategory,
          price: suggestPrice ? Number.parseFloat(suggestPrice) : undefined,
          notes: suggestNotes.trim() || undefined,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        const localResult = runLocalSuggestionFallback();
        setReviewResult(localResult);
        if (localResult.approved && localResult.product) {
          onSuggestionApproved(localResult.product);
          setSuggestName('');
          setSuggestLink('');
          setSuggestPrice('');
          setSuggestNotes('');
        }
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setReviewError(data.error || 'AI review failed. Please try again.');
        return;
      }

      const typed = data as SuggestionReviewResult;
      setReviewResult(typed);
      if (typed.approved && typed.product) {
        onSuggestionApproved(typed.product);
        setSuggestName('');
        setSuggestLink('');
        setSuggestPrice('');
        setSuggestNotes('');
      }
    } catch {
      const isStaticHost = window.location.hostname.endsWith('.github.io');
      if (isStaticHost) {
        const localResult = runLocalSuggestionFallback();
        setReviewResult(localResult);
        if (localResult.approved && localResult.product) {
          onSuggestionApproved(localResult.product);
          setSuggestName('');
          setSuggestLink('');
          setSuggestPrice('');
          setSuggestNotes('');
        }
      } else {
        setReviewError('Could not reach the AI verifier. Please try again.');
      }
    } finally {
      setIsReviewing(false);
    }
  };

  const openSuggestPrefilled = (queryText?: string) => {
    if (queryText) {
      const cleaned = queryText
        .replace(/^(do you have|is there|any|got|find|show me)\s+/i, '')
        .replace(/\?+$/, '')
        .trim();
      setSuggestName(cleaned || queryText);
    }
    setReviewResult(null);
    setReviewError(null);
    onTabChange('suggest');
  };

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Side Panel Header */}
      <div className="px-4 h-16 border-b border-zinc-200/80 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-zinc-950 flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-zinc-950 truncate">
              USHop AI
            </h2>
            <p className="text-[11px] text-zinc-500 truncate">
              Visual search · Outfits · Web &amp; QC
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTab === 'chat' && messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setChatError(null);
                setAttachedImage(null);
              }}
              aria-label="Reset conversation"
              title="New conversation"
              className="p-1.5 text-zinc-400 hover:text-zinc-950 hover:bg-zinc-100 rounded-md transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close AI assistant panel"
              className="p-1.5 text-zinc-500 hover:text-zinc-950 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher Tabs with Gliding Spring Pill */}
      <div
        role="tablist"
        aria-label="AI Assistant modes"
        className="grid grid-cols-2 p-2 gap-1.5 border-b border-zinc-200/80 bg-zinc-50/70 shrink-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'chat'}
          onClick={() => onTabChange('chat')}
          className={`relative inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeTab === 'chat'
              ? 'text-zinc-950'
              : 'text-zinc-600 hover:text-zinc-950'
          }`}
        >
          {activeTab === 'chat' && (
            <motion.span
              layoutId="aiSideTabPill"
              transition={{ type: 'spring', stiffness: 460, damping: 35 }}
              className="absolute inset-0 rounded-lg bg-white border border-zinc-200 shadow-xs"
              aria-hidden="true"
            />
          )}
          <MessageSquare className="relative z-10 w-3.5 h-3.5" aria-hidden="true" />
          <span className="relative z-10">USHop AI</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'suggest'}
          onClick={() => onTabChange('suggest')}
          className={`relative inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeTab === 'suggest'
              ? 'text-white'
              : 'text-zinc-600 hover:text-zinc-950'
          }`}
        >
          {activeTab === 'suggest' && (
            <motion.span
              layoutId="aiSideTabPill"
              transition={{ type: 'spring', stiffness: 460, damping: 35 }}
              className="absolute inset-0 rounded-lg bg-zinc-950 shadow-xs"
              aria-hidden="true"
            />
          )}
          <Sparkles className="relative z-10 w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          <span className="relative z-10">Suggest Item</span>
        </button>
      </div>

      {/* TAB 1: AGENTIC MULTIMODAL USHOP AI */}
      {activeTab === 'chat' && (
        <motion.div
          key="ai-tab-chat"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="flex-1 min-h-0 flex flex-col"
        >
          <div
            ref={chatScrollRef}
            data-testid="ai-chat-messages"
            className="flex-1 overflow-y-auto p-4 space-y-4"
          >
            <AnimatePresence initial={false}>
              {visibleMessages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className={`flex flex-col gap-2 ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  {/* User uploaded photo thumbnail */}
                  {msg.role === 'user' && msg.imagePreviewUrl && (
                    <div className="max-w-[72%] rounded-xl overflow-hidden border border-zinc-200 shadow-xs">
                      <img
                        src={msg.imagePreviewUrl}
                        alt="Uploaded visual search reference"
                        className="w-full max-h-40 object-cover"
                      />
                    </div>
                  )}

                  <div
                    className={`max-w-[94%] rounded-xl px-3.5 py-2.5 text-xs ${
                      msg.role === 'user'
                        ? 'bg-zinc-950 text-white leading-relaxed'
                        : 'bg-zinc-50 border border-zinc-200/80 text-zinc-800'
                    }`}
                  >
                    {msg.role === 'assistant' ? (
                      <FormattedAiText text={msg.text} />
                    ) : (
                      msg.text
                    )}
                  </div>

                  {/* Subtle unboxed tool-trace line */}
                  {msg.role === 'assistant' && msg.toolsUsed && msg.toolsUsed.length > 0 && (
                    <p className="text-[10px] font-mono text-zinc-400 px-1">
                      Used:{' '}
                      {msg.toolsUsed.map((t) => TOOL_LABELS[t] || t).join(' · ')}
                      {msg.deepReasoning ? ' · Deep Reasoning' : ''}
                    </p>
                  )}

                  {/* Outfit / Haul Budget Summary */}
                  {msg.role === 'assistant' && msg.haulSummary && (
                    <div
                      data-testid="ai-haul-summary"
                      className="w-full p-3 bg-[#0B0C0F] text-white rounded-xl border border-zinc-800 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                          <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Curated Outfit Haul</span>
                        </span>
                        <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                          {msg.haulSummary.itemCount} pieces
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-white/10 text-xs">
                        <div>
                          <p className="text-[10px] text-zinc-400">Total Cost</p>
                          <p className="font-mono font-bold text-white tabular-nums">
                            {formatCurrency(msg.haulSummary.totalPriceUsd)}
                          </p>
                        </div>
                        {typeof msg.haulSummary.budgetUsd === 'number' && (
                          <div className="text-right">
                            <p className="text-[10px] text-zinc-400">
                              Budget ({formatCurrency(msg.haulSummary.budgetUsd)})
                            </p>
                            <p className="font-mono font-semibold text-emerald-400 tabular-nums">
                              {formatCurrency(msg.haulSummary.remainingBudgetUsd ?? 0)} left
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Matched Catalog Product Cards */}
                  {msg.role === 'assistant' &&
                    msg.matchedProducts &&
                    msg.matchedProducts.length > 0 && (
                      <div className="w-full space-y-2">
                        {msg.matchedProducts.slice(0, 6).map((item) => (
                          <div
                            key={item.id}
                            className="p-2.5 bg-white border border-zinc-200/80 hover:border-zinc-400 rounded-xl flex items-start gap-2.5 transition-colors"
                          >
                            <ProductThumbnail
                              src={item.imageUrl}
                              alt={item.name}
                              size="sm"
                              onClick={() => onOpenQcVault(item)}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-zinc-950 leading-snug line-clamp-2">
                                {item.name}
                              </p>
                              <p className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1.5 truncate">
                                <span className="font-medium text-zinc-700 truncate">
                                  {item.brand}
                                </span>
                                <span>·</span>
                                <span className="font-mono font-semibold text-zinc-950 shrink-0">
                                  {formatCurrency(item.price)}
                                </span>
                                {item.sourceSite && (
                                  <>
                                    <span>·</span>
                                    <span className="text-emerald-700 truncate">
                                      {item.sourceSite}
                                    </span>
                                  </>
                                )}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-[11px]">
                                <a
                                  href={item.usfansUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 font-semibold text-zinc-800 hover:underline"
                                >
                                  <span>USFANS</span>
                                  <ArrowUpRight className="w-3 h-3 text-zinc-400" aria-hidden="true" />
                                </a>
                                <button
                                  type="button"
                                  onClick={() => onOpenQcVault(item)}
                                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer"
                                >
                                  <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                                  <span>FindQC</span>
                                  <FolderOpen className="w-2.5 h-2.5 opacity-75" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSelectCategoryTab(item.category);
                                    onCloseMobile?.();
                                  }}
                                  className="text-zinc-500 hover:text-zinc-950 hover:underline cursor-pointer"
                                >
                                  {getCategoryMeta(item.category).label}
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}

                        {(msg.totalMatches ?? 0) > 6 && (
                          <button
                            type="button"
                            onClick={() => {
                              const lastUser = visibleMessages
                                .slice(0, visibleMessages.indexOf(msg))
                                .reverse()
                                .find((m) => m.role === 'user');
                              if (lastUser) {
                                onOpenGlobalSearch(lastUser.text);
                                onCloseMobile?.();
                              }
                            }}
                            className="w-full py-1.5 px-3 text-[11px] font-semibold text-zinc-900 bg-zinc-100 hover:bg-zinc-200/80 border border-zinc-200 rounded-lg transition-colors cursor-pointer"
                          >
                            View all {msg.totalMatches?.toLocaleString()} matches in Search
                          </button>
                        )}
                      </div>
                    )}

                  {/* Grounded Web Citations */}
                  {msg.role === 'assistant' && msg.sources && msg.sources.length > 0 && (
                    <div className="w-full pt-1 space-y-1">
                      <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                        Web Sources
                      </p>
                      <div className="flex flex-col gap-1">
                        {msg.sources.map((src) => (
                          <a
                            key={src.url}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 hover:text-zinc-950 hover:underline truncate"
                          >
                            <Globe className="w-3 h-3 text-zinc-400 shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              {src.title || formatCitationHost(src.url)}
                            </span>
                            <ArrowUpRight className="w-2.5 h-2.5 text-zinc-400 shrink-0" aria-hidden="true" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Not-found shortcut to Suggest Clothing */}
                  {msg.role === 'assistant' && msg.notFoundQuery && (
                    <button
                      type="button"
                      onClick={() => openSuggestPrefilled(msg.notFoundQuery)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-950 bg-zinc-100 hover:bg-zinc-200/80 border border-zinc-200 rounded-lg transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      <span>Suggest this item for the sheet</span>
                    </button>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>

            {isSendingChat && (
              <div className="flex items-center gap-2 text-xs text-zinc-500 px-1">
                <Loader2 className="w-3.5 h-3.5 text-emerald-600 animate-spin" aria-hidden="true" />
                <span>
                  {deepReasoning
                    ? 'Deep reasoning across archive & web...'
                    : `Searching ${totalCatalogCount.toLocaleString()} archive pieces...`}
                </span>
              </div>
            )}

            {chatError && (
              <div
                role="alert"
                className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{chatError}</span>
              </div>
            )}

            {/* Power Starter Prompts */}
            {messages.length === 0 && !isSendingChat && (
              <div className="space-y-2 pt-1">
                <p className="text-[11px] font-semibold text-zinc-400">
                  Try USHop AI (or upload a clothing photo below):
                </p>
                <div className="flex flex-col gap-1.5">
                  {SAMPLE_PROMPTS.map((item) => (
                    <button
                      key={item.prompt}
                      type="button"
                      onClick={() => void sendChatMessage(item.prompt)}
                      className="text-left px-3 py-2 text-xs text-zinc-700 bg-white border border-zinc-200/80 hover:border-zinc-400 hover:bg-zinc-50 rounded-lg transition-colors cursor-pointer"
                    >
                      <span className="block text-[10px] font-mono uppercase tracking-wider text-emerald-700 mb-0.5">
                        {item.label}
                      </span>
                      <span className="leading-snug">“{item.prompt}”</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Upgraded Multimodal Chat Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendChatMessage();
            }}
            className="p-3 border-t border-zinc-200/80 bg-zinc-50/70 shrink-0 space-y-2"
          >
            {/* Attached Image Preview */}
            {attachedImage && (
              <div className="flex items-center justify-between gap-2 p-2 bg-white border border-zinc-200 rounded-lg">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={attachedImage.dataUrl}
                    alt="Attached photo preview"
                    className="w-10 h-10 rounded-md object-cover border border-zinc-200 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-zinc-900 truncate">
                      Visual search photo
                    </p>
                    <p className="text-[10px] text-zinc-500 truncate">{attachedImage.name}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  aria-label="Remove attached photo"
                  className="p-1 text-zinc-400 hover:text-zinc-900 rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* AI Capability Toggles (Reasoning Depth + Live Web Search) */}
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={deepReasoning}
                  onClick={() => setDeepReasoning((prev) => !prev)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition-colors cursor-pointer ${
                    deepReasoning
                      ? 'bg-zinc-950 text-white border-zinc-950 font-semibold'
                      : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-300'
                  }`}
                >
                  <Brain
                    className={`w-3 h-3 ${deepReasoning ? 'text-emerald-400' : 'text-zinc-400'}`}
                    aria-hidden="true"
                  />
                  <span>{deepReasoning ? 'Deep Think' : 'Fast Think'}</span>
                </button>

                <button
                  type="button"
                  aria-pressed={useWebSearch}
                  onClick={() => setUseWebSearch((prev) => !prev)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition-colors cursor-pointer ${
                    useWebSearch
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-200 font-semibold'
                      : 'bg-white text-zinc-500 border-zinc-200 hover:border-zinc-300'
                  }`}
                >
                  <Globe
                    className={`w-3 h-3 ${useWebSearch ? 'text-emerald-600' : 'text-zinc-400'}`}
                    aria-hidden="true"
                  />
                  <span>Web Search</span>
                </button>
              </div>

              <span className="font-mono text-[10px] text-zinc-400">Any language</span>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  void handleSelectImageFile(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Attach clothing or sneaker photo for visual search"
                title="Visual search: upload a photo"
                className="p-2 text-zinc-600 hover:text-zinc-950 bg-white border border-zinc-200 hover:border-zinc-300 rounded-lg transition-colors shrink-0 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" aria-hidden="true" />
              </button>

              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onPaste={handleComposerPaste}
                placeholder={
                  attachedImage
                    ? 'Ask about this photo (or hit Send)...'
                    : 'Build an outfit, compare sellers, or paste photo...'
                }
                aria-label="Ask USHop AI anything about the catalog"
                className="flex-1 min-w-0 px-3 py-2 text-xs bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-zinc-950 focus:ring-1 focus:ring-zinc-950"
              />

              <button
                type="submit"
                disabled={isSendingChat || (!chatInput.trim() && !attachedImage)}
                aria-label="Send chat message"
                className="p-2 text-white bg-zinc-950 hover:bg-zinc-800 disabled:opacity-45 rounded-lg transition-colors shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </motion.div>
      )}

      {/* TAB 2: AI-MODERATED CLOTHING SUGGESTION FORM */}
      {activeTab === 'suggest' && (
        <motion.div
          key="ai-tab-suggest"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4"
        >
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
            <p className="text-xs font-semibold text-slate-900">
              Suggest Clothing for the Public Archive
            </p>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Submit any luxury, streetwear, trendy footwear, or home item you want added. Our AI automatically verifies that your link is valid and meets USHop catalog standards (no Zara/fast-fashion or formal dress shoes).
            </p>
          </div>

          <form onSubmit={handleSubmitSuggestion} className="space-y-3">
            <div>
              <label
                htmlFor="suggest-item-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Clothing / Product Name *
              </label>
              <input
                id="suggest-item-name"
                type="text"
                value={suggestName}
                onChange={(e) => setSuggestName(e.target.value)}
                placeholder="e.g. Stone Island Soft Shell Jacket"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                required
              />
            </div>

            <div>
              <label
                htmlFor="suggest-item-link"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Direct Product Link *
              </label>
              <input
                id="suggest-item-link"
                type="url"
                value={suggestLink}
                onChange={(e) => setSuggestLink(e.target.value)}
                placeholder="Weidian, Taobao, 1688, USFANS, or Yupoo album URL"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="suggest-item-category"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Category Tab
                </label>
                <select
                  id="suggest-item-category"
                  value={suggestCategory}
                  onChange={(e) => setSuggestCategory(e.target.value as CategoryTabId | 'auto')}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                >
                  <option value="auto">Auto-detect (AI)</option>
                  {CATEGORY_TABS.map((tab) => (
                    <option key={tab.id} value={tab.id}>
                      {tab.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="suggest-item-price"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Est. Price (USD)
                </label>
                <input
                  id="suggest-item-price"
                  type="number"
                  min="1"
                  step="0.01"
                  value={suggestPrice}
                  onChange={(e) => setSuggestPrice(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="suggest-item-notes"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Batch / Seller Notes (optional)
              </label>
              <textarea
                id="suggest-item-notes"
                rows={2}
                value={suggestNotes}
                onChange={(e) => setSuggestNotes(e.target.value)}
                placeholder="e.g. GX batch, heavy 500gsm cotton, true to size..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600 resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={isReviewing}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {isReviewing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>AI Checking Link &amp; Item...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  <span>Review &amp; Submit with AI</span>
                </>
              )}
            </button>
          </form>

          {reviewError && (
            <div
              role="alert"
              className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{reviewError}</span>
            </div>
          )}

          {/* AI Moderation Verdict Card */}
          {reviewResult && (
            <div
              data-testid="suggestion-review-result"
              role="status"
              className={`p-3.5 rounded-xl border space-y-2.5 text-xs ${
                reviewResult.approved
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                  : 'bg-red-50/70 border-red-200 text-red-950'
              }`}
            >
              <div className="flex items-start gap-2">
                {reviewResult.approved ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="space-y-1">
                  <p className="font-bold">
                    {reviewResult.approved
                      ? 'AI Approved & Added Publicly'
                      : reviewResult.duplicate
                        ? 'Already in Spreadsheet'
                        : 'AI Review: Not Approved'}
                  </p>
                  <p className="leading-relaxed opacity-90">{reviewResult.reason}</p>
                </div>
              </div>

              {/* 4 Verification Check Badges */}
              <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
                {[
                  { label: 'Valid Link', pass: reviewResult.checks.linkValid },
                  { label: 'Appropriate Item', pass: reviewResult.checks.appropriateItem },
                  { label: 'Brand Standard', pass: reviewResult.checks.brandStandardMet },
                  { label: 'Not Duplicate', pass: reviewResult.checks.notDuplicate },
                ].map((c) => (
                  <div
                    key={c.label}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-md bg-white/80 border ${
                      c.pass ? 'border-emerald-200 text-emerald-800' : 'border-red-200 text-red-700'
                    }`}
                  >
                    {c.pass ? (
                      <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                    )}
                    <span className="font-medium">{c.label}</span>
                  </div>
                ))}
              </div>

              {reviewResult.approved && reviewResult.product && (
                <div className="pt-2 border-t border-emerald-200/80 flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">
                    {reviewResult.product.name} ({formatPlatformLabel(reviewResult.product.platform)})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCategoryTab(reviewResult.product!.category);
                      onCloseMobile?.();
                    }}
                    className="shrink-0 font-semibold text-teal-800 hover:underline"
                  >
                    Open Tab →
                  </button>
                </div>
              )}

              {reviewResult.duplicate && reviewResult.existingProduct && (
                <div className="pt-2 border-t border-red-200/80 flex items-center justify-between gap-2">
                  <span className="truncate font-medium">
                    Existing: {reviewResult.existingProduct.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCategoryTab(reviewResult.existingProduct!.category);
                      onCloseMobile?.();
                    }}
                    className="shrink-0 font-semibold text-teal-800 hover:underline"
                  >
                    View Row →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Recently AI-Approved Public Suggestions */}
          {communitySuggestions.length > 0 && (
            <div className="pt-2 border-t border-slate-200 space-y-2">
              <p className="text-[11px] font-semibold text-slate-500">
                Recently Approved Public Suggestions ({communitySuggestions.length})
              </p>
              <div className="space-y-1.5">
                {communitySuggestions.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{item.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {item.brand} · {getCategoryMeta(item.category).label} ·{' '}
                        {formatCurrency(item.price)}
                      </p>
                    </div>
                    <a
                      href={item.usfansUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${item.name} on USFANS`}
                      className="p-1.5 text-teal-700 hover:bg-teal-50 rounded-md shrink-0"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
};
