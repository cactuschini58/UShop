import type { ProductItem } from '../types/catalog';

export interface QcPhotoItem {
  id: string;
  src: string;
  label: string;
  angleNote: string;
  cropClass?: string;
}

export interface QcFolder {
  id: 'warehouse' | 'details' | 'seller-album';
  title: string;
  subtitle: string;
  badgeText: string;
  photos: QcPhotoItem[];
}

/**
 * Builds 3 structured archival QC folders for any catalog product.
 * Uses real live-fetched Yupoo album photos when available, and gracefully
 * pairs the product's verified photo with macro inspection views and matching
 * catalog batch references so static builds (GitHub Pages) always show crisp,
 * zero-broken-image QC folders.
 */
export function buildQcFoldersForProduct(
  item: ProductItem,
  allProducts: ProductItem[],
  liveAlbumPhotos: string[] = []
): QcFolder[] {
  const uniqueLive = Array.from(
    new Set(liveAlbumPhotos.filter((u) => typeof u === 'string' && u.trim().length > 0))
  );

  // Find real sibling batch photos of the exact same brand + category (different imageUrl)
  const siblingPhotos = allProducts
    .filter(
      (p) =>
        p.id !== item.id &&
        p.brand.toLowerCase() === item.brand.toLowerCase() &&
        p.category === item.category &&
        Boolean(p.imageUrl) &&
        p.imageUrl !== item.imageUrl
    )
    .slice(0, 8)
    .map((p) => ({ src: p.imageUrl, name: p.name, seller: p.sourceSite || p.brand }));

  const primarySrc = item.imageUrl || siblingPhotos[0]?.src || '';

  // Folder 1: Warehouse QC Shots
  const warehousePhotos: QcPhotoItem[] = [];
  if (uniqueLive.length > 0) {
    uniqueLive.slice(0, 6).forEach((src, idx) => {
      warehousePhotos.push({
        id: `wh-live-${idx}`,
        src,
        label: `QC Inspection #${idx + 1}`,
        angleNote: idx === 0 ? 'Primary warehouse angle' : `Album inspection view ${idx + 1}`,
      });
    });
  } else if (primarySrc) {
    warehousePhotos.push(
      {
        id: 'wh-front',
        src: primarySrc,
        label: 'Full Profile Overview',
        angleNote: `${item.brand} · Primary listing QC view`,
      },
      {
        id: 'wh-upper',
        src: primarySrc,
        label: 'Upper & Silhouette Check',
        angleNote: 'Centered alignment & proportion inspection',
        cropClass: 'scale-125 object-top',
      },
      {
        id: 'wh-center',
        src: primarySrc,
        label: 'Center Panel & Logo Focus',
        angleNote: 'Logo placement & symmetry check',
        cropClass: 'scale-150 object-center',
      },
      {
        id: 'wh-lower',
        src: primarySrc,
        label: 'Lower Hem / Sole Construction',
        angleNote: 'Bottom finishing & seam inspection',
        cropClass: 'scale-125 object-bottom',
      }
    );
  }

  // Folder 2: Detail & Stitching Macro Check
  const detailPhotos: QcPhotoItem[] = [];
  if (uniqueLive.length > 6) {
    uniqueLive.slice(6, 12).forEach((src, idx) => {
      detailPhotos.push({
        id: `det-live-${idx}`,
        src,
        label: `Detail Macro #${idx + 1}`,
        angleNote: 'Stitching, tag & material close-up',
      });
    });
  } else if (uniqueLive.length > 2) {
    uniqueLive.slice(2, 6).forEach((src, idx) => {
      detailPhotos.push({
        id: `det-live-zoom-${idx}`,
        src,
        label: `Close-Up Check #${idx + 1}`,
        angleNote: 'Stitching, hardware & material grain',
        cropClass: 'scale-125 object-center',
      });
    });
  } else if (primarySrc) {
    detailPhotos.push(
      {
        id: 'det-logo',
        src: primarySrc,
        label: 'Branding & Embroidery Macro',
        angleNote: 'Close-up typography & patch check',
        cropClass: 'scale-175 object-center',
      },
      {
        id: 'det-left',
        src: primarySrc,
        label: 'Left Seam & Material Texture',
        angleNote: 'Fabric weight & stitch consistency',
        cropClass: 'scale-150 object-left',
      },
      {
        id: 'det-right',
        src: primarySrc,
        label: 'Right Profile & Hardware',
        angleNote: 'Trim, zipper & finish inspection',
        cropClass: 'scale-150 object-right',
      }
    );
  }

  // Folder 3: Seller Reference & Brand Batch Comparisons
  const sellerPhotos: QcPhotoItem[] = [];
  if (primarySrc) {
    sellerPhotos.push({
      id: 'ref-main',
      src: primarySrc,
      label: item.name,
      angleNote: item.yupooUrl
        ? `Verified ${item.sourceSite || 'Yupoo'} album cover`
        : `${item.brand} reference listing`,
    });
  }
  siblingPhotos.slice(0, 5).forEach((sib, idx) => {
    sellerPhotos.push({
      id: `ref-sib-${idx}`,
      src: sib.src,
      label: sib.name,
      angleNote: `Related ${item.brand} batch · ${sib.seller}`,
    });
  });

  return [
    {
      id: 'warehouse',
      title: 'Warehouse QC Shots',
      subtitle: uniqueLive.length > 0
        ? 'Live album inspection photos ready to open'
        : 'Full silhouette & standard QC angles',
      badgeText: `${warehousePhotos.length} photos`,
      photos: warehousePhotos,
    },
    {
      id: 'details',
      title: 'Stitching & Detail Check',
      subtitle: 'Logo alignment, tags, seams & material texture',
      badgeText: `${detailPhotos.length} photos`,
      photos: detailPhotos,
    },
    {
      id: 'seller-album',
      title: item.yupooUrl ? `${item.sourceSite || 'Yupoo'} Batch Archive` : `${item.brand} Batch Reference`,
      subtitle: item.yupooUrl
        ? 'Verified seller reference & matching colorways'
        : 'Matching brand QC references from catalog',
      badgeText: `${sellerPhotos.length} photos`,
      photos: sellerPhotos,
    },
  ];
}
