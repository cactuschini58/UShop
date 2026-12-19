import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanProductTitleAndBrand } from './productTitle';

test('cleanProductTitleAndBrand strips batch prefixes, sizes, and random SKU codes', () => {
  assert.deepEqual(
    cleanProductTitleAndBrand('(ot batch ASic gel-nimbus 2748b92h2)', 'ASICS'),
    { name: 'ASICS Gel-Nimbus', brand: 'ASICS' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('【BD Batch】ASICS Novablast 6 36-45 1011C243-250', 'ASICS'),
    { name: 'ASICS Novablast 6', brand: 'ASICS' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('【XY Batch】Adidas Originals Campus 00s JR3736 36-45', 'Adidas'),
    { name: 'Adidas Originals Campus 00s', brand: 'Adidas' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('GX BATCH Air Jordan 4', 'Jordan'),
    { name: 'Air Jordan 4', brand: 'Jordan' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('Arc\'teryx (TZ Batch) ALPHA SV 7 XS-XXL', 'Arc\'teryx'),
    { name: "Arc'teryx Alpha SV 7", brand: "Arc'teryx" }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('Salomon 【PK性价 Batch】XT-6 36-47 414552', 'Salomon'),
    { name: 'Salomon XT-6', brand: 'Salomon' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('Maison Margiela 【GOAT Batch】MM6 40-47 H6851 白灰 (浅灰麂皮)', 'Maison Margiela'),
    { name: 'Maison Margiela MM6', brand: 'Maison Margiela' }
  );
});

test('cleanProductTitleAndBrand resolves pure-SKU Yupoo codes using verified Google Search matches', () => {
  assert.deepEqual(
    cleanProductTitleAndBrand('【XY Batch】KK2273 35-46', 'YOLO66 Batch'),
    { name: 'Adidas Samba OG', brand: 'Adidas' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('【GX Batch】IU4902-900 40-48.5', 'YOLO66 Batch'),
    { name: 'Nike Kobe 11 EM Protro', brand: 'Nike' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('Nike LW DV3337-008', 'Nike'),
    { name: 'Nike Air Max Dn', brand: 'Nike' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('Nike LW FZ4044-001 SUP', 'Nike'),
    { name: 'Supreme x Nike Air Max Dn', brand: 'Nike' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('【XY Batch】HP5054 35-42', 'YOLO66 Batch'),
    { name: 'Adidas Samba OG Mule', brand: 'Adidas' }
  );
});

test('cleanProductTitleAndBrand decodes disguised Yupoo titles and strips seller/price clutter', () => {
  assert.deepEqual(
    cleanProductTitleAndBrand('P⭐A⭐A⭐TROUSERS', 'Designer'),
    { name: 'Prada Trousers', brand: 'Prada' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('1:1 ￥~ 469 RAPHAUEN DOWN JACKET', 'Designer'),
    { name: 'Ralph Lauren Down Jacket', brand: 'Ralph Lauren' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('￥~85 BRBRRY SCARF (长183*宽35CM)', 'Designer'),
    { name: 'Burberry Scarf', brand: 'Burberry' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('North Face 1996 Nupste Puffer Jacket [WWTOP Batch]', 'The North Face'),
    { name: 'The North Face 1996 Nuptse Puffer Jacket', brand: 'The North Face' }
  );

  assert.deepEqual(
    cleanProductTitleAndBrand('M BATCH new balence 1906', 'New Balance'),
    { name: 'New Balance 1906', brand: 'New Balance' }
  );
});
