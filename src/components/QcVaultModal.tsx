import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Folder,
  FolderOpen,
  ImageOff,
  Loader2,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ProductItem } from '../types/catalog';
import {
  formatCurrency,
  formatPlatformLabel,
  getCategoryMeta,
  getProductQcUrl,
} from '../utils/catalog';
import { buildQcFoldersForProduct, type QcFolder, type QcPhotoItem } from '../utils/qcVault';
import { ResolvedImage, useResolvedImageUrl } from './ResolvedImage';

interface QcVaultModalProps {
  item: ProductItem | null;
  allProducts: ProductItem[];
  onClose: () => void;
}

const VAULT_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const VAULT_SPRING = { type: 'spring' as const, stiffness: 360, damping: 30 };

export const QcVaultModal: React.FC<QcVaultModalProps> = ({
  item,
  allProducts,
  onClose,
}) => {
  const [livePhotos, setLivePhotos] = useState<string[]>([]);
  const [isLoadingLive, setIsLoadingLive] = useState(false);
  const [openFolderId, setOpenFolderId] = useState<QcFolder['id'] | null>(null);
  const [hoveredFolderId, setHoveredFolderId] = useState<QcFolder['id'] | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  // Reset state & optionally fetch live Yupoo album QC photos when opened
  useEffect(() => {
    if (!item) return;
    setOpenFolderId(null);
    setHoveredFolderId(null);
    setLightboxIndex(null);
    setZoomed(false);
    setLivePhotos([]);
    setFailedUrls({});

    const isStaticGithubPages =
      typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io');

    if (!item.yupooUrl || !item.yupooUrl.includes('/albums/') || isStaticGithubPages) {
      setIsLoadingLive(false);
      return;
    }

    let cancelled = false;
    setIsLoadingLive(true);
    fetch(`/api/qc-photos?yupooUrl=${encodeURIComponent(item.yupooUrl)}`)
      .then((res) => {
        const ct = res.headers.get('content-type') || '';
        return res.ok && ct.includes('application/json') ? res.json() : null;
      })
      .then((data) => {
        if (cancelled) return;
        if (data && Array.isArray(data.photos) && data.photos.length > 0) {
          setLivePhotos(data.photos as string[]);
        }
      })
      .catch(() => {
        // Gracefully use bundled/fallback QC angles
      })
      .finally(() => {
        if (!cancelled) setIsLoadingLive(false);
      });

    return () => {
      cancelled = true;
    };
  }, [item]);

  const folders = useMemo(() => {
    if (!item) return [];
    const usableLive = livePhotos.filter((u) => !failedUrls[u]);
    return buildQcFoldersForProduct(item, allProducts, usableLive);
  }, [item, allProducts, livePhotos, failedUrls]);

  const activeFolder = folders.find((f) => f.id === openFolderId) ?? null;
  const activePhotos: QcPhotoItem[] = activeFolder ? activeFolder.photos : [];
  const lightboxPhoto =
    lightboxIndex !== null && activePhotos[lightboxIndex]
      ? activePhotos[lightboxIndex]
      : null;
  const { resolvedUrl: resolvedLightboxSrc } = useResolvedImageUrl(lightboxPhoto?.src);

  // Keyboard navigation (Escape / ArrowLeft / ArrowRight)
  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxIndex !== null) {
          setLightboxIndex(null);
          setZoomed(false);
        } else if (openFolderId !== null) {
          setOpenFolderId(null);
        } else {
          onClose();
        }
      } else if (lightboxIndex !== null && activePhotos.length > 1) {
        if (e.key === 'ArrowRight') {
          setLightboxIndex((i) => (i === null ? 0 : (i + 1) % activePhotos.length));
          setZoomed(false);
        } else if (e.key === 'ArrowLeft') {
          setLightboxIndex((i) =>
            i === null ? 0 : (i - 1 + activePhotos.length) % activePhotos.length
          );
          setZoomed(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, lightboxIndex, openFolderId, activePhotos.length, onClose]);

  // Build atmospheric blurred background QC mosaic (6 tiles)
  const backdropTiles = useMemo(() => {
    if (!item) return [] as string[];
    const pool = Array.from(
      new Set(
        [
          item.imageUrl,
          ...livePhotos,
          ...folders.flatMap((f) => f.photos.map((p) => p.src)),
        ].filter((u) => Boolean(u) && !failedUrls[u])
      )
    );
    return Array.from({ length: 6 }, (_, i) => (pool.length > 0 ? pool[i % pool.length] : ''));
  }, [item, livePhotos, folders, failedUrls]);

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          key="qc-vault-backdrop"
          data-testid="qc-vault-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="qc-vault-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: VAULT_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-zinc-950/88 backdrop-blur-md"
          onClick={onClose}
        >
          {/* Main Archival QC Vault Container */}
          <motion.div
            key={`qc-vault-box-${item.id}`}
            initial={{ opacity: 0, scale: 0.94, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={VAULT_SPRING}
            className="relative w-full max-w-5xl max-h-[90vh] rounded-2xl overflow-hidden border border-white/15 bg-zinc-950 text-zinc-100 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Blurred QC Background Mosaic Layer */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden select-none"
            >
              <motion.div
                initial={{ opacity: 0.2, scale: 1.2 }}
                animate={{ opacity: 0.42, scale: 1.12 }}
                transition={{ duration: 0.65, ease: VAULT_EASE }}
                className="grid grid-cols-3 grid-rows-2 w-full h-full gap-2 blur-2xl saturate-125"
              >
                {backdropTiles.map((src, i) =>
                  src ? (
                    <ResolvedImage
                      key={`bg-${i}`}
                      src={src}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      fallback={<div className="w-full h-full bg-zinc-800/80" />}
                    />
                  ) : (
                    <div key={`bg-${i}`} className="w-full h-full bg-zinc-800/80" />
                  )
                )}
              </motion.div>
              <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/82 via-zinc-950/70 to-zinc-950/92" />
            </div>

            {/* Vault Top Header */}
            <header className="relative z-10 px-5 sm:px-6 py-4 border-b border-white/10 bg-zinc-950/65 backdrop-blur-md flex flex-wrap items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-lg overflow-hidden bg-zinc-900 border border-white/15 shrink-0 flex items-center justify-center">
                  {item.imageUrl && !failedUrls[item.imageUrl] ? (
                    <ResolvedImage
                      src={item.imageUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      fallback={<ShieldCheck className="w-5 h-5 text-emerald-400" aria-hidden="true" />}
                    />
                  ) : (
                    <ShieldCheck className="w-5 h-5 text-emerald-400" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>FindQC Inspection Archive</span>
                    {isLoadingLive && (
                      <span className="inline-flex items-center gap-1 text-zinc-400">
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        <span>Syncing album...</span>
                      </span>
                    )}
                  </div>
                  <h2
                    id="qc-vault-title"
                    className="font-display text-base sm:text-lg font-bold text-white truncate mt-0.5"
                  >
                    {item.name}
                  </h2>
                  <p className="text-xs text-zinc-400 flex flex-wrap items-center gap-1.5 mt-0.5">
                    <span className="text-zinc-200 font-medium">{item.brand}</span>
                    <span aria-hidden="true">·</span>
                    <span>{getCategoryMeta(item.category).label}</span>
                    {item.sourceSite && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-300/90">{item.sourceSite}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-zinc-200 tabular-nums">
                      {formatCurrency(item.price)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-zinc-400">
                      {formatPlatformLabel(item.platform)} #{item.itemId?.slice(-6) || 'ID'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={getProductQcUrl(item)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>Open FindQC.com</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                {item.yupooUrl && (
                  <a
                    href={item.yupooUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-100 bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>
                      {item.sourceSite === 'AAAAJersey' ? 'Yupoo (pw: aaaajersey)' : 'Yupoo Album'}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
                <a
                  href={item.usfansUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-100 bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>USFANS</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close FindQC archive"
                  className="p-2 text-zinc-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </header>

            {/* Vault Main Viewport */}
            <div className="relative z-10 flex-1 overflow-y-auto p-5 sm:p-7">
              <AnimatePresence mode="wait">
                {!activeFolder ? (
                  /* STAGE 1: ARCHIVAL QC FOLDERS WITH BLURRED PREVIEWS PEEKING OUT */
                  <motion.div
                    key="stage-folders"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.97, y: -8 }}
                    transition={{ duration: 0.22, ease: VAULT_EASE }}
                    className="space-y-6"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                      <div>
                        <h3 className="font-display text-lg sm:text-xl font-bold text-white">
                          QC Photo Folders
                        </h3>
                        <p className="text-sm text-zinc-300 mt-1">
                          Preview images stay softly blurred inside each folder. Open any folder below to reveal the sharp QC photos.
                        </p>
                      </div>
                      <p className="text-xs font-mono text-zinc-400 tabular-nums shrink-0">
                        {folders.reduce((acc, f) => acc + f.photos.length, 0)} QC captures indexed
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
                      {folders.map((folder, folderIdx) => {
                        const previewShots = folder.photos.slice(0, 3);
                        const isHovered = hoveredFolderId === folder.id;
                        return (
                          <motion.button
                            key={folder.id}
                            type="button"
                            data-testid={`qc-folder-${folder.id}`}
                            initial={{ opacity: 0, y: 18, scale: 0.96 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={{
                              delay: folderIdx * 0.06,
                              duration: 0.3,
                              ease: VAULT_EASE,
                            }}
                            whileHover={{ y: -6 }}
                            whileTap={{ scale: 0.985 }}
                            onHoverStart={() => setHoveredFolderId(folder.id)}
                            onHoverEnd={() => setHoveredFolderId(null)}
                            onClick={() => {
                              setOpenFolderId(folder.id);
                              setLightboxIndex(null);
                            }}
                            className="group relative text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 rounded-2xl pt-5 cursor-pointer"
                          >
                            {/* Folder Top Archival Tab Lip */}
                            <div className="absolute top-0 left-4 w-28 h-6 rounded-t-xl bg-zinc-800/90 border-t border-x border-white/15 flex items-center px-3 transition-colors group-hover:bg-zinc-700/90">
                              <span className="text-[11px] font-mono text-zinc-300 truncate">
                                {folder.badgeText}
                              </span>
                            </div>

                            {/* Folder Backplate + Blurred Peeking QC Photos */}
                            <div className="relative rounded-2xl rounded-tl-none border border-white/15 group-hover:border-emerald-400/50 bg-zinc-900/75 backdrop-blur-md overflow-hidden shadow-xl transition-colors duration-200">
                              {/* Peeking Blurred QC Image Stack with Interactive Fan-Out */}
                              <div className="relative h-44 sm:h-48 px-4 pt-5 pb-3 flex items-end justify-center overflow-hidden bg-gradient-to-b from-zinc-900/40 to-zinc-950/75">
                                <div className="relative w-full h-36 flex items-center justify-center">
                                  {previewShots.map((shot, idx) => {
                                    const baseTransform =
                                      idx === 0
                                        ? { x: -28, y: 8, rotate: -6, scale: 0.96 }
                                        : idx === 1
                                          ? { x: 0, y: 0, rotate: 0, scale: 1 }
                                          : { x: 28, y: 8, rotate: 6, scale: 0.96 };
                                    const hoverTransform =
                                      idx === 0
                                        ? { x: -42, y: -6, rotate: -11, scale: 1 }
                                        : idx === 1
                                          ? { x: 0, y: -14, rotate: 0, scale: 1.04 }
                                          : { x: 42, y: -6, rotate: 11, scale: 1 };
                                    return (
                                      <motion.div
                                        key={shot.id}
                                        animate={isHovered ? hoverTransform : baseTransform}
                                        transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                                        style={{ zIndex: idx === 1 ? 20 : 10 }}
                                        className="absolute w-28 h-32 sm:w-32 sm:h-36 rounded-xl overflow-hidden border border-white/20 bg-zinc-800 shadow-lg"
                                      >
                                        {shot.src && !failedUrls[shot.src] ? (
                                          <ResolvedImage
                                            src={shot.src}
                                            alt=""
                                            referrerPolicy="no-referrer"
                                            onError={() =>
                                              setFailedUrls((prev) => ({
                                                ...prev,
                                                [shot.src]: true,
                                              }))
                                            }
                                            className="w-full h-full object-cover blur-[7px] scale-110 group-hover:blur-[4px] transition-[filter] duration-300"
                                            fallback={
                                              <div className="w-full h-full bg-zinc-800 flex items-center justify-center">
                                                <Folder className="w-6 h-6 text-zinc-500" />
                                              </div>
                                            }
                                          />
                                        ) : (
                                          <div className="w-full h-full bg-zinc-800 flex items-center justify-center">
                                            <Folder className="w-6 h-6 text-zinc-500" />
                                          </div>
                                        )}
                                        <div className="absolute inset-0 bg-zinc-950/20" />
                                      </motion.div>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Translucent Glass Front Folder Pocket */}
                              <div className="relative z-30 -mt-5 mx-1.5 mb-1.5 rounded-xl bg-zinc-900/92 backdrop-blur-xl border border-white/15 p-4 flex flex-col justify-between gap-3">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="font-display text-sm font-bold text-white group-hover:text-emerald-300 transition-colors truncate">
                                      {folder.title}
                                    </p>
                                    <p className="text-xs text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
                                      {folder.subtitle}
                                    </p>
                                  </div>
                                  <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-emerald-400 shrink-0 group-hover:bg-emerald-400 group-hover:text-zinc-950 transition-colors duration-200">
                                    <FolderOpen className="w-4 h-4" aria-hidden="true" />
                                  </div>
                                </div>

                                <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
                                  <span className="font-mono text-zinc-400 tabular-nums">
                                    {folder.photos.length} unblurred inside
                                  </span>
                                  <span className="font-semibold text-emerald-400 inline-flex items-center gap-0.5 transition-transform duration-200 group-hover:translate-x-1">
                                    Open Folder →
                                  </span>
                                </div>
                              </div>
                            </div>
                          </motion.button>
                        );
                      })}
                    </div>

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400 border-t border-white/10">
                      <span>
                        Click any folder above to unblur and inspect full QC images, or launch the full FindQC.com warehouse log.
                      </span>
                      <a
                        href={getProductQcUrl(item)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:text-emerald-300 hover:underline"
                      >
                        <span>Full Warehouse FindQC Page</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </motion.div>
                ) : (
                  /* STAGE 2: OPENED FOLDER WITH SMOOTH UNBLUR REVEAL OF SHARP QC IMAGES */
                  <motion.div
                    key={`stage-open-${activeFolder.id}`}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.22, ease: VAULT_EASE }}
                    className="space-y-5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <motion.button
                          type="button"
                          whileHover={{ x: -2 }}
                          whileTap={{ scale: 0.97 }}
                          data-testid="qc-back-to-folders"
                          onClick={() => {
                            setOpenFolderId(null);
                            setLightboxIndex(null);
                            setZoomed(false);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-100 bg-white/10 hover:bg-white/15 border border-white/15 rounded-lg transition-colors cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>All QC Folders</span>
                        </motion.button>
                        <div>
                          <h3 className="font-display text-base sm:text-lg font-bold text-white">
                            {activeFolder.title}
                          </h3>
                          <p className="text-xs text-zinc-400">{activeFolder.subtitle}</p>
                        </div>
                      </div>

                      {/* Quick Folder Switcher Tabs with Gliding Active Pill */}
                      <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-900/90 border border-white/10 overflow-x-auto">
                        {folders.map((f) => {
                          const selected = f.id === activeFolder.id;
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => {
                                setOpenFolderId(f.id);
                                setLightboxIndex(null);
                                setZoomed(false);
                              }}
                              className={`relative px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                                selected ? 'text-zinc-950' : 'text-zinc-300 hover:text-white'
                              }`}
                            >
                              {selected && (
                                <motion.span
                                  layoutId="qcActiveFolderPill"
                                  transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                                  className="absolute inset-0 rounded-md bg-white"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="relative z-10">{f.title}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Sharp Unblurred QC Image Grid */}
                    <div
                      data-testid="qc-opened-gallery"
                      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
                    >
                      {activePhotos.map((photo, idx) => (
                        <motion.button
                          key={photo.id}
                          type="button"
                          initial={{ opacity: 0, y: 14, scale: 0.96, filter: 'blur(8px)' }}
                          animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
                          transition={{
                            delay: idx * 0.045,
                            duration: 0.34,
                            ease: VAULT_EASE,
                          }}
                          whileHover={{ y: -4 }}
                          whileTap={{ scale: 0.985 }}
                          onClick={() => {
                            setLightboxIndex(idx);
                            setZoomed(false);
                          }}
                          className="group text-left rounded-xl overflow-hidden bg-zinc-900/90 border border-white/15 hover:border-emerald-400/60 transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 cursor-pointer"
                        >
                          <div className="relative aspect-[4/3] bg-zinc-950 overflow-hidden flex items-center justify-center">
                            {photo.src && !failedUrls[photo.src] ? (
                              <ResolvedImage
                                src={photo.src}
                                alt={`${item.name} — ${photo.label}`}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedUrls((prev) => ({ ...prev, [photo.src]: true }))
                                }
                                className={`w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-105 ${photo.cropClass || ''}`}
                                fallback={
                                  <div className="flex flex-col items-center gap-1.5 text-zinc-500">
                                    <ImageOff className="w-6 h-6" aria-hidden="true" />
                                    <span className="text-xs">Preview unavailable</span>
                                  </div>
                                }
                              />
                            ) : (
                              <div className="flex flex-col items-center gap-1.5 text-zinc-500">
                                <ImageOff className="w-6 h-6" aria-hidden="true" />
                                <span className="text-xs">Preview unavailable</span>
                              </div>
                            )}
                            <div className="absolute top-2.5 right-2.5 p-1.5 rounded-lg bg-zinc-950/75 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                            </div>
                          </div>
                          <div className="p-3.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white truncate">
                                {photo.label}
                              </p>
                              <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                                {photo.angleNote}
                              </p>
                            </div>
                            <span className="font-mono text-[11px] text-zinc-500 shrink-0 tabular-nums">
                              #{idx + 1}
                            </span>
                          </div>
                        </motion.button>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>

          {/* Full-Resolution Zoom Lightbox inside QC Vault */}
          <AnimatePresence>
            {lightboxPhoto && lightboxIndex !== null && (
              <motion.div
                key="qc-lightbox"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-[60] bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-4"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIndex(null);
                  setZoomed(false);
                }}
              >
                <div
                  className="w-full max-w-4xl flex items-center justify-between text-zinc-200 mb-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{lightboxPhoto.label}</p>
                    <p className="text-xs text-zinc-400">
                      {lightboxPhoto.angleNote} · Photo {lightboxIndex + 1} of {activePhotos.length}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setZoomed((z) => !z)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors"
                    >
                      {zoomed ? (
                        <>
                          <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Fit</span>
                        </>
                      ) : (
                        <>
                          <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Zoom 1.8x</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLightboxIndex(null);
                        setZoomed(false);
                      }}
                      aria-label="Close zoomed QC photo"
                      className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <motion.div
                  initial={{ scale: 0.94, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.96, opacity: 0 }}
                  transition={VAULT_SPRING}
                  className="relative w-full max-w-4xl max-h-[75vh] flex items-center justify-center overflow-hidden rounded-xl bg-zinc-950 border border-white/15"
                  onClick={(e) => e.stopPropagation()}
                >
                  {activePhotos.length > 1 && (
                    <button
                      type="button"
                      aria-label="Previous QC photo"
                      onClick={() => {
                        setLightboxIndex((i) =>
                          i === null ? 0 : (i - 1 + activePhotos.length) % activePhotos.length
                        );
                        setZoomed(false);
                      }}
                      className="absolute left-3 z-10 p-2 rounded-full bg-zinc-950/80 hover:bg-zinc-800 text-white border border-white/15 transition-colors"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                  )}

                  {resolvedLightboxSrc && (
                    <motion.img
                      key={lightboxPhoto.id}
                      src={resolvedLightboxSrc}
                      alt={`${item.name} — ${lightboxPhoto.label}`}
                      referrerPolicy="no-referrer"
                      initial={{ opacity: 0.4, scale: 0.97 }}
                      animate={{ opacity: 1, scale: zoomed ? 1.75 : 1 }}
                      transition={{ type: 'spring', stiffness: 300, damping: 28 }}
                      className={`max-h-[72vh] w-auto object-contain ${
                        zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
                      }`}
                      onClick={() => setZoomed((z) => !z)}
                    />
                  )}

                  {activePhotos.length > 1 && (
                    <button
                      type="button"
                      aria-label="Next QC photo"
                      onClick={() => {
                        setLightboxIndex((i) => (i === null ? 0 : (i + 1) % activePhotos.length));
                        setZoomed(false);
                      }}
                      className="absolute right-3 z-10 p-2 rounded-full bg-zinc-950/80 hover:bg-zinc-800 text-white border border-white/15 transition-colors"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  )}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
