import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isThumbPackRef, parseThumbPackRef } from './thumbPackLoader';
import type { CompactCatalogRow } from '../types/catalog';

test('parseThumbPackRef parses valid tp:pack:offset:len refs and rejects invalid strings', () => {
  assert.deepEqual(parseThumbPackRef('tp:0:128:4096'), {
    pack: 0,
    offset: 128,
    length: 4096,
  });
  assert.equal(isThumbPackRef('tp:9:0:512'), true);
  assert.equal(parseThumbPackRef('https://si.geilicdn.com/foo.jpg'), null);
  assert.equal(parseThumbPackRef('./yupoo-thumbs/abc.jpg'), null);
  assert.equal(parseThumbPackRef('tp:1:10:0'), null);
  assert.equal(parseThumbPackRef(''), null);
});

test('every packed thumbnail reference in public/usfans-catalog.json resolves to valid WebP bytes', () => {
  const catalogPath = path.resolve(process.cwd(), 'public/usfans-catalog.json');
  const packsDir = path.resolve(process.cwd(), 'public/thumb-packs');
  const rows = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as CompactCatalogRow[];

  const legacyYupoo = rows.filter((r) => typeof r.i === 'string' && r.i.includes('yupoo-thumbs'));
  assert.equal(
    legacyYupoo.length,
    0,
    `Expected zero legacy ./yupoo-thumbs/ refs, found ${legacyYupoo.length}`
  );

  const packCache = new Map<number, Buffer>();
  let verifiedCount = 0;

  for (const row of rows) {
    if (!row.i || !row.i.startsWith('tp:')) continue;
    const parsed = parseThumbPackRef(row.i);
    assert.ok(parsed, `Invalid tp: ref format: ${row.i}`);

    let buf = packCache.get(parsed.pack);
    if (!buf) {
      const packPath = path.join(packsDir, `p${parsed.pack}.bin`);
      assert.ok(fs.existsSync(packPath), `Missing thumb pack file ${packPath}`);
      buf = fs.readFileSync(packPath);
      packCache.set(parsed.pack, buf);
    }

    assert.ok(
      parsed.offset + parsed.length <= buf.length,
      `Slice out of bounds for ${row.i}`
    );
    const headerRiff = buf.toString('ascii', parsed.offset, parsed.offset + 4);
    const headerWebp = buf.toString('ascii', parsed.offset + 8, parsed.offset + 12);
    assert.equal(headerRiff, 'RIFF', `Expected RIFF header for ${row.i}`);
    assert.equal(headerWebp, 'WEBP', `Expected WEBP header for ${row.i}`);
    verifiedCount++;
  }

  assert.ok(verifiedCount >= 4000, `Expected >=4000 packed WebP thumbnails, got ${verifiedCount}`);
});
