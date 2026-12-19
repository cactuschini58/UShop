import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQcFoldersForProduct } from './qcVault';
import { SEED_USFANS_CATALOG } from '../data/seedCatalog';

test('buildQcFoldersForProduct always creates 3 non-empty archival QC folders with fallback angles', () => {
  const target = SEED_USFANS_CATALOG[0];
  const folders = buildQcFoldersForProduct(target, SEED_USFANS_CATALOG, []);

  assert.equal(folders.length, 3);
  assert.equal(folders[0].id, 'warehouse');
  assert.equal(folders[1].id, 'details');
  assert.equal(folders[2].id, 'seller-album');
  assert.ok(folders[0].photos.length >= 3);
  assert.ok(folders[1].photos.length >= 3);
  assert.ok(folders[2].photos.length >= 1);
  assert.ok(folders.every((f) => f.photos.every((p) => Boolean(p.src))));
});

test('buildQcFoldersForProduct prioritizes live-fetched Yupoo album photos when available', () => {
  const target = SEED_USFANS_CATALOG[0];
  const liveUrls = Array.from({ length: 10 }, (_, i) => `/api/img-proxy?url=https%3A%2F%2Fphoto.yupoo.com%2Fmvt%2F${i}.jpg`);
  const folders = buildQcFoldersForProduct(target, SEED_USFANS_CATALOG, liveUrls);

  assert.equal(folders[0].photos.length, 6);
  assert.equal(folders[0].photos[0].src, liveUrls[0]);
  assert.equal(folders[1].photos.length, 4);
  assert.equal(folders[1].photos[0].src, liveUrls[6]);
});
