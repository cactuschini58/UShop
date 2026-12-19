/**
 * Pure product title & brand sanitizer for USHop project.
 * Strips Yupoo batch tags, seller handles, sizing ranges, prices, Chinese text,
 * disguised censorship stars, and random alphanumeric SKU codes while preserving
 * authentic model numbers (e.g. Gel-Nimbus 27, Air Jordan 4, 1906R, Levi's 501).
 */

export interface CleanedTitleResult {
  name: string;
  brand: string;
}

// Verified SKU-to-Product mappings resolved via Google Search
const VERIFIED_SKU_MAP: Array<{ pattern: RegExp; name: string; brand: string }> = [
  { pattern: /\bKK2273\b/i, name: 'Adidas Samba OG', brand: 'Adidas' },
  { pattern: /\bLB4070\b/i, name: 'Adidas Samba OG', brand: 'Adidas' },
  { pattern: /\bHP5054\b/i, name: 'Adidas Samba OG Mule', brand: 'Adidas' },
  { pattern: /\bIU4902(?:-900)?\b/i, name: 'Nike Kobe 11 EM Protro', brand: 'Nike' },
  { pattern: /\bFZ4044(?:-001)?\b/i, name: 'Supreme x Nike Air Max Dn', brand: 'Nike' },
  { pattern: /\bDV3337(?:-\d{3})?\b/i, name: 'Nike Air Max Dn', brand: 'Nike' },
  { pattern: /\b(?:JQ9519|IH5489|KJ3969)\b/i, name: 'Adidas Japan', brand: 'Adidas' },
  { pattern: /\b(?:KH5856|KH5858)\b/i, name: 'Adidas Hyperboost', brand: 'Adidas' },
  { pattern: /\bSPP0501\b/i, name: 'Bottega Veneta Orbit Sneaker', brand: 'Bottega Veneta' },
  { pattern: /\b(?:JP8276|JP8286)\b/i, name: 'Adidas Superstar II', brand: 'Adidas' },
  { pattern: /\b(?:LA4500|LC4222)\b/i, name: 'Adidas Superstar', brand: 'Adidas' },
  { pattern: /\b(?:G19615|G19528)\b/i, name: 'Adidas Jeremy Scott Forum Wings 2.0', brand: 'Adidas' },
  { pattern: /\bGY1593\b/i, name: 'Adidas Samba', brand: 'Adidas' },
  { pattern: /\bBV1310(?:-105)?\b/i, name: 'Nike Dunk Low', brand: 'Nike' },
  { pattern: /\bIM0697(?:-010-063)?\b/i, name: 'Nike Tech Fleece Open-Hem Pants', brand: 'Nike' },
  { pattern: /\b(?:FB7921|FB8002|HV0949|HV0959|CU4489|CU4495|IH4302|IH4303)\b/i, name: 'Nike Tech Fleece Tracksuit', brand: 'Nike' },
];

// Disguised Yupoo seller abbreviations & star-censored brand names
const DISGUISED_REPLACEMENTS: Array<[RegExp, string]> = [
  [/P[⭐★*]+A[⭐★*]+A[⭐★*]*/gi, 'Prada '],
  [/B[⭐★*]+R[⭐★*]+E[⭐★*]+RY/gi, 'Burberry '],
  [/G[⭐★*]+C[⭐★*]+I/gi, 'Gucci '],
  [/N[⭐★*]+W\s*BAL[⭐★*]+CE/gi, 'New Balance '],
  [/N[⭐★*]+K[⭐★*]*/gi, 'Nike '],
  [/A[⭐★*]+I[⭐★*]+AS/gi, 'Adidas '],
  [/D[⭐★*]+LC[⭐★*]+\s*GA[⭐★*]+A[⭐★*]+A/gi, 'Dolce & Gabbana '],
  [/D[⭐★*]+O[⭐★*]*/gi, 'Dior '],
  [/C[⭐★*]+ome\s*He[⭐★*]+ts/gi, 'Chrome Hearts '],
  [/S[⭐★*]+R[⭐★*]+E/gi, 'Supreme '],
  [/UM[⭐★*]+RO/gi, 'Umbro '],
  [/A[⭐★*]+w[⭐★*]+ys/gi, 'Always Do What You Should Do '],
  [/D[⭐★*]+S[⭐★*]+E[⭐★*]+T[⭐★*]*/gi, 'Descente '],
  [/L[⭐★*]+(?=\s*(?:TROUSERS|T-?Shirt|HOODIE|LONG\s*SLEEVED|SWEATER|JACKET|BAG|CAP|JEANS|PANTS))/gi, 'Louis Vuitton '],
  [/\bO\*N\b/gi, 'On Running Cloud'],
  [/\bk\*wo\b/gi, 'KAWS'],
  [/\bDi\*sel\b/gi, 'Diesel'],
  [/\bSup\*MM6\b/gi, 'Supreme x Maison Margiela MM6'],
  [/\bRAPHAUEN\b/gi, 'Ralph Lauren'],
  [/\bBRBRRY\b/gi, 'Burberry'],
  [/\bTHM\s*BWE\b/gi, 'Thom Browne'],
  [/\bCRHRTT\b/gi, 'Carhartt'],
  [/\bPTAGNA\b/gi, 'Patagonia'],
  [/\bLCST\b/gi, 'Lacoste'],
  [/\bSPEE\b/gi, 'Supreme'],
  [/\bHG\s*BS\b/gi, 'Hugo Boss'],
  [/\bBLCG\b/gi, 'Balenciaga'],
  [/\bBLIAA\b/gi, 'Balenciaga'],
  [/\bLO\s*PAA\b/gi, 'Loro Piana'],
  [/\bSTSY\b/gi, 'Stüssy'],
  [/\bMU\s*MU\b/gi, 'Miu Miu'],
  [/\bZGA\b/gi, 'Ermenegildo Zegna'],
  [/\bE\.R\.D\b/gi, 'Enfants Riches Déprimés'],
  [/\bPAA(?=\s+(?:JEANS|TROUSERS|JACKET|HOODIE|BAG|CAP|SHIRT|PANTS))/gi, 'Prada'],
  [/\bGuc\b/gi, 'Gucci'],
  [/\bFDJEANS\b/gi, 'Fendi Jeans'],
  [/\bLSWEATER\b/gi, 'Louis Vuitton Sweater'],
  [/\bNKSOCKS\b/gi, 'Nike Socks'],
  [/\bNKCAP\b/gi, 'Nike Cap'],
  [/\bNKGLOVE\b/gi, 'Nike Gloves'],
  [/\bNKSHORTS\b/gi, 'Nike Shorts'],
  [/\bDOCAP\b/gi, 'Dior Cap'],
  [/\bDO(?=\s+(?:SWEATER|HOODIE|JACKET|T-?SHIRT|CAP|BAG|JEANS))/gi, 'Dior'],
  [/\bNK(?=\s+(?:JACKET|SOCKS|HOODIE|SHORTS|CAP|PANTS|GLOVE|&))/gi, 'Nike'],
  [/\bNCA\b/gi, 'Nike NOCTA'],
  [/\bGY(?=\s+(?:SWEATER|HOODIE|JACKET|T-?SHIRT|CAP|BAG))/gi, 'Givenchy'],
  [/\bCAE(?=\s+(?:CAP|BAG|JACKET|HOODIE|SWEATER))/gi, 'Celine'],
  [/\bLE\s+IS(?=\s+JEANS)/gi, "Levi's"],
  [/\bLE(?=\s+(?:JACKET|COAT|HOODIE|SWEATER|BAG))/gi, 'Loewe'],
  [/\bLCAP(?=\s+SCARF)/gi, 'Louis Vuitton'],
  [/\bL(?=\s+CAP\b)/gi, 'Louis Vuitton'],
  [/\bDEEHEADGEAR\b/gi, 'Dior Headgear'],
  [/\bTF\s+(?:202\d\s+)?(?:TOP\s+)?pants\b/gi, 'Nike Tech Fleece Pants'],
  [/\b(?:202\d\s+)?TF\s+Shorts\b/gi, 'Nike Tech Fleece Shorts'],
  [/\bTF\s+(?:202\d\s+)?(?:zip-up\s+coat|hoodie|jacket)\b/gi, 'Nike Tech Fleece Zip-Up'],
  [/\bnew\s+balence\b/gi, 'New Balance'],
  [/\bNupste\b/gi, 'Nuptse'],
  [/\bASic\b/gi, 'ASICS'],
  [/\bAiscs\b/gi, 'ASICS'],
  [/\bAsics\b/gi, 'ASICS'],
  [/\bRICK\s+OWENS\s+RO\b/gi, 'Rick Owens Ramones'],
  [/\bOFF\s+White\s+OW\b/gi, 'Off-White Out Of Office'],
  [/\bUgg's\b/gi, 'UGG'],
  [/\bGOOSE\b/gi, 'Golden Goose Super-Star'],
  [/\bNorth\s+Face\b/gi, 'The North Face'],
  [/\bThe\s+The\s+North\s+Face\b/gi, 'The North Face'],
  [/\bNew\s+Balance\s+NB(\d{3,4})\b/gi, 'New Balance $1'],
  [/\bNew\s+Balance\s+U(\d{3,4})\b/gi, 'New Balance $1'],
  [/\bLONG\s+SLEEVED\b/gi, 'Long Sleeve'],
  [/\bHoodi\b/gi, 'Hoodie'],
  [/\bHigth\s+Top\b/gi, 'High Top'],
  [/\bEmbroiled\b/gi, 'Embroidered'],
  [/&#x27;|&#39;|&amp;#x27;|&amp;#39;/gi, "'"],
  [/&\s*x27\b/gi, "'"],
  [/\bN\s+K(?=\s+(?:NOCTA|Tech|Air|Dunk|Hoodie|Tee|Pants|Shorts|Jacket))/gi, 'Nike'],
  [/\bSupre\*e\b/gi, 'Supreme'],
  [/\bSu×\b|\bSup(?=\s+[A-Za-z0-9])/gi, 'Supreme'],
  [/\bB\*P\b/gi, 'BAPE'],
  [/\bADW(?=\s+(?:JEANS|HOODIE|TEE|T-?SHIRT|PANTS|SHORTS|JACKET|BEANIE|CAP))/gi, 'Always Do What You Should Do'],
  [/\bCDG(?=\s+(?:PLAY|TEE|HOODIE|SHIRT|SWEATER|JACKET|LONG|CARDIGAN|T-?SHIRT))/gi, 'Comme des Garçons'],
  [/\bMM6\b/gi, 'Maison Margiela MM6'],
  [/\bMM(?=\s+09ss|\s+GAT|\s+High\s+Top|\s+Low)/gi, 'Maison Margiela'],
  [/\bPd(?=\s+(?:Solid|Half|Linea|Zip|Jacket|Down|Hoodie|Sweatshirt|Tee|Shirt|Pants|Bag|Cap))/gi, 'Prada'],
  [/\bEV(?=\s+(?:Bleached|Distressed|Daicock|Jeans|Denim|Hoodie|Tee|Jacket))/gi, 'Evisu'],
  [/\bRL(?=\s+(?:Waffle|Cable|Knit|Polo|Hoodie|Zip|Jacket|Sweater|Shirt|Tee|Cap|Beanie))/gi, 'Ralph Lauren'],
  [/\bYL(?=\s+(?:Color|Long|Tee|Shirt|Hoodie|Jacket|Sweater))/gi, 'Saint Laurent'],
  [/\bPOLO\s+BIG\s+PONY\b/gi, 'Ralph Lauren Big Pony'],
  [/\bN\*u\*de\s+Pr\*ject\b/gi, 'Nude Project'],
  [/\bNo\*neo\*fus\b/gi, 'NoneOfUs'],
  [/\bsh\*inz\*o\b/gi, 'Shinzo'],
  [/\bD10r[■*]?/gi, 'Dior'],
  [/\bLOUIS\s+VUITTO[■*]+/gi, 'Louis Vuitton'],
  [/\bMaison\s+Margiel[■*]+/gi, 'Maison Margiela'],
  [/\bPRAD[■*]+/gi, 'Prada'],
  [/\bGUCC[■*]+/gi, 'Gucci'],
  [/\bBalencig[■*]+/gi, 'Balenciaga'],
  [/\bRICK\s+OWEN[■*]+/gi, 'Rick Owens'],
  [/\bMoncle[■*]+/gi, 'Moncler'],
  [/\bCANADA\s+GOOS[■*]+/gi, 'Canada Goose'],
  [/\bGolden\s+Goos[■*]+/gi, 'Golden Goose'],
  [/\bAmir[■*]+/gi, 'Amiri'],
  [/\bValentin[■*]+/gi, 'Valentino'],
  [/\bLOEW[■*]+/gi, 'Loewe'],
  [/\bLanvi[■*]+/gi, 'Lanvin'],
  [/\bFend[■*]+/gi, 'Fendi'],
  [/\bBottega\s+Venet[■*]+/gi, 'Bottega Veneta'],
  [/\bALEXANDER[■*]+/gi, 'Alexander McQueen'],
  [/\bVersac[■*]+/gi, 'Versace'],
  [/\bARCTEY[■*]+/gi, "Arc'teryx"],
  [/\bNew\s+Balanc[■*]+/gi, 'New Balance'],
  [/\bCHANE[■*]+/gi, 'Chanel'],
  [/\bLoubouti[■*]+/gi, 'Christian Louboutin'],
  [/\bRIMOW[■*]+A?/gi, 'Rimowa'],
];

const KNOWN_BRAND_RULES: Array<[RegExp, string]> = [
  [/\bMaison\s+Margiela\b/i, 'Maison Margiela'],
  [/\bRalph\s+Lauren\b/i, 'Ralph Lauren'],
  [/\bThe\s+North\s+Face\b/i, 'The North Face'],
  [/\bChrome\s+Hearts\b/i, 'Chrome Hearts'],
  [/\bNew\s+Balance\b/i, 'New Balance'],
  [/\bGolden\s+Goose\b/i, 'Golden Goose'],
  [/\bBottega\s+Veneta\b/i, 'Bottega Veneta'],
  [/\bLouis\s+Vuitton\b/i, 'Louis Vuitton'],
  [/\bStone\s+Island\b/i, 'Stone Island'],
  [/\bAcne\s+Studios\b/i, 'Acne Studios'],
  [/\bRick\s+Owens\b/i, 'Rick Owens'],
  [/\bCanada\s+Goose\b/i, 'Canada Goose'],
  [/\bDenim\s+Tears\b/i, 'Denim Tears'],
  [/\bGallery\s+Dept\b/i, 'Gallery Dept'],
  [/\bPurple\s+Brand\b/i, 'Purple Brand'],
  [/\bThom\s+Browne\b/i, 'Thom Browne'],
  [/\bDolce\s*&\s*Gabbana\b/i, 'Dolce & Gabbana'],
  [/\bEnfants\s+Riches\s+Déprimés\b/i, 'Enfants Riches Déprimés'],
  [/\bErmenegildo\s+Zegna\b/i, 'Ermenegildo Zegna'],
  [/\bLoro\s+Piana\b/i, 'Loro Piana'],
  [/\bTommy\s+Hilfiger\b/i, 'Tommy Hilfiger'],
  [/\bHugo\s+Boss\b/i, 'Hugo Boss'],
  [/\bOn\s+Running\b/i, 'On Running'],
  [/\bMiu\s+Miu\b/i, 'Miu Miu'],
  [/\bOff-White\b/i, 'Off-White'],
  [/\bArc'?teryx\b/i, "Arc'teryx"],
  [/\bBalenciaga\b/i, 'Balenciaga'],
  [/\bMoncler\b/i, 'Moncler'],
  [/\bBurberry\b/i, 'Burberry'],
  [/\bCarhartt\b/i, 'Carhartt'],
  [/\bPatagonia\b/i, 'Patagonia'],
  [/\bLacoste\b/i, 'Lacoste'],
  [/\bSupreme\b/i, 'Supreme'],
  [/\bStüssy\b|\bStussy\b/i, 'Stüssy'],
  [/\bSalomon\b/i, 'Salomon'],
  [/\bAdidas\b/i, 'Adidas'],
  [/\bASICS\b/i, 'ASICS'],
  [/\bJordan\b/i, 'Jordan'],
  [/\bNike\b/i, 'Nike'],
  [/\bYeezy\b/i, 'Yeezy'],
  [/\bPrada\b/i, 'Prada'],
  [/\bGucci\b/i, 'Gucci'],
  [/\bDior\b/i, 'Dior'],
  [/\bFendi\b/i, 'Fendi'],
  [/\bGivenchy\b/i, 'Givenchy'],
  [/\bCeline\b/i, 'Celine'],
  [/\bLoewe\b/i, 'Loewe'],
  [/\bDiesel\b/i, 'Diesel'],
  [/\bLevi'?s\b/i, "Levi's"],
  [/\bCorteiz\b/i, 'Corteiz'],
  [/\bEssentials\b/i, 'Essentials'],
  [/\bSp5der\b/i, 'Sp5der'],
  [/\bCrocs\b/i, 'Crocs'],
  [/\bUGG\b/i, 'UGG'],
  [/\bTimberland\b/i, 'Timberland'],
  [/\bDescente\b/i, 'Descente'],
  [/\bUmbro\b/i, 'Umbro'],
  [/\bKAWS\b/i, 'KAWS'],
  [/\bMertra\b/i, 'Mertra'],
  [/\bDerschutze\b/i, 'Derschutze'],
  [/\bNude\s+Project\b/i, 'Nude Project'],
  [/\bNoneOfUs\b/i, 'NoneOfUs'],
  [/\bProtect\s+London\b/i, 'Protect London'],
  [/\bUVU\s+Club\b|\bUVU\b/i, 'UVU Club'],
  [/\bEtheria\b/i, 'Etheria'],
  [/\bComme\s+des\s+Garçons\b/i, 'Comme des Garçons'],
  [/\bSaint\s+Laurent\b/i, 'Saint Laurent'],
  [/\bVetements\b/i, 'Vetements'],
  [/\bEvisu\b/i, 'Evisu'],
  [/\bAmiri\b/i, 'Amiri'],
  [/\bBAPE\b/i, 'BAPE'],
  [/\bLanvin\b/i, 'Lanvin'],
  [/\bValentino\b/i, 'Valentino'],
  [/\bAlexander\s+McQueen\b/i, 'Alexander McQueen'],
  [/\bChristian\s+Louboutin\b/i, 'Christian Louboutin'],
  [/\bChanel\b/i, 'Chanel'],
  [/\bVersace\b/i, 'Versace'],
  [/\bRimowa\b/i, 'Rimowa'],
  [/\bPalace\b/i, 'Palace'],
  [/\bAlways\s+Do\s+What\s+You\s+Should\s+Do\b/i, 'ADWYSD'],
];

const EXACT_CASING_TOKENS: Record<string, string> = {
  asics: 'ASICS',
  nike: 'Nike',
  adidas: 'Adidas',
  ugg: 'UGG',
  lv: 'LV',
  kaws: 'KAWS',
  gat: 'GAT',
  mm6: 'MM6',
  'xt-6': 'XT-6',
  '3xl': '3XL',
  '10xl': '10XL',
  b22: 'B22',
  b25: 'B25',
  b30: 'B30',
  af1: 'AF1',
  aj4: 'AJ4',
  aj1: 'AJ1',
  aj11: 'AJ11',
  nocta: 'NOCTA',
  wip: 'WIP',
  sv: 'SV',
  og: 'OG',
  sp: 'SP',
  em: 'EM',
  dn: 'Dn',
  ii: 'II',
  iii: 'III',
  iv: 'IV',
  v2: 'V2',
  v6: 'V6',
  '1906r': '1906R',
  '1906ad': '1906AD',
  '2002r': '2002R',
  '990v6': '990V6',
  '610t': '610T',
  '1981m': '1981M',
  '2021m': '2021M',
  '2023m': '2023M',
  '00s': '00s',
  't-shirt': 'T-Shirt',
  'zip-up': 'Zip-Up',
  'quarter-zip': 'Quarter-Zip',
  'cable-knit': 'Cable-Knit',
  'off-white': 'Off-White',
  'super-star': 'Super-Star',
  'gel-nimbus': 'Gel-Nimbus',
  'gel-kayano': 'Gel-Kayano',
  'gel-1130': 'Gel-1130',
  'gel-nyc': 'Gel-NYC',
  'gel-quantum': 'Gel-Quantum',
  '8-ball': '8-Ball',
  '3d': '3D',
  stussy: 'Stüssy',
  'stüssy': 'Stüssy',
  "arc'teryx": "Arc'teryx",
  "levi's": "Levi's",
  sp5der: 'Sp5der',
  bape: 'BAPE',
  ctt: 'CTT',
  lego: 'LEGO',
  kith: 'Kith',
  psg: 'PSG',
  nba: 'NBA',
  nfl: 'NFL',
  usa: 'USA',
  uvu: 'UVU',
  cdg: 'CDG',
  fw15: 'FW15',
  ss09: 'SS09',
  ss26: 'SS26',
  tn: 'TN',
  des: 'des',
  x: 'x',
  and: 'and',
  of: 'of',
  the: 'the',
};

function isRandomSkuToken(token: string): boolean {
  const clean = token.replace(/^[-#(]+|[-#)]+$/g, '');
  if (!clean) return false;

  // Keep real known model codes & hyphenated product names
  if (
    /^(?:1906R?|1906AD|2002R?|9060|990V?\d?|991|992|993|550|530|327|740|1000|1130|2000|2010|610T|471|204|501|505|511|568|578|1981M?|2021M?|2023M?|1996|1992|2025|2026|3XL|10XL|6XL|XT-?6|XT-?4|MM6|B22|B25|B30|AF1|AJ1|AJ4|AJ11|312|350|500|700|860|1881|00s|V2|V3|V4|V6|2\.0|3\.1|3D|8-Ball|R34|R2-D2|Gel-\d+|Gel-NYC|Gel-Nimbus|Gel-Kayano|Gel-Quantum|Air-Max|GT-R|M-65|MA-1)$/i.test(
      clean
    )
  ) {
    return false;
  }

  // Price codes like 160Y, 240Y, C190, C160
  if (/^(?:C\d{2,4}|\d{2,4}Y)$/i.test(clean)) return true;

  // Long pure numbers (5+ digits) like 414552, 32110507192, 15522, 90100
  if (/^\d{5,}$/.test(clean)) return true;

  // Mixed alphanumeric style/factory codes like 2748b92h2, 1011C243-250, JR3736, H6851, T8013, D6822, L49215000, BV1310-105
  // Exclude real English/model hyphenated words starting with >=3 lowercase-capable letters like Gel-1130 or Off-White
  if (
    /^(?:[A-Z]{1,3}\d{3,}[A-Z0-9-]*|\d{3,}[A-Z]+[A-Z0-9-]*|[A-Z]{1,3}\d{3,}-\d{2,}[A-Z0-9-]*|\d{3,}[A-Z0-9]*-\d{2,}[A-Z0-9-]*)$/i.test(
      clean
    )
  ) {
    return true;
  }

  // 4-digit random numeric color/factory codes (except years 1960-2029 and real model numbers already whitelisted above)
  if (/^\d{4}$/.test(clean)) {
    const num = Number(clean);
    if (num >= 1960 && num <= 2029) return false;
    return true;
  }

  return false;
}

function smartTitleCase(text: string): string {
  const words = text.split(/\s+/).filter(Boolean);
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (EXACT_CASING_TOKENS[lower]) {
        if (index === 0 && (lower === 'the' || lower === 'of' || lower === 'and')) {
          return lower.charAt(0).toUpperCase() + lower.slice(1);
        }
        return EXACT_CASING_TOKENS[lower];
      }
      // Preserve hyphenated words nicely
      if (word.includes('-') && !word.startsWith('-')) {
        return word
          .split('-')
          .map((part) => {
            const pl = part.toLowerCase();
            if (EXACT_CASING_TOKENS[pl]) return EXACT_CASING_TOKENS[pl];
            if (/^\d+[a-z]*$/i.test(part)) return part.toUpperCase();
            return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
          })
          .join('-');
      }
      // Keep mixed-case brand words like AirMax or iPhone or Stüssy intact if already well-cased
      if (/[a-z]/.test(word) && /[A-Z]/.test(word.slice(1)) && word.length <= 14) {
        return word;
      }
      // All-caps words longer than 2 chars get Title-Cased
      if (word === word.toUpperCase() && word.length >= 2 && /[A-Z]/.test(word)) {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      }
      if (index === 0 || word === word.toLowerCase()) {
        return word.charAt(0).toUpperCase() + word.slice(1);
      }
      return word;
    })
    .join(' ');
}

function isGenericOrYupooBrand(brand: string): boolean {
  const b = brand.trim().toLowerCase();
  return (
    !b ||
    b === 'designer' ||
    b.includes('batch') ||
    b.includes('yupoo') ||
    b.includes('yolo66') ||
    b.includes('wwtop') ||
    b.includes('firerep') ||
    b.includes('dragonrep') ||
    b.includes('selvedge studio')
  );
}

/**
 * Cleans any raw product name (Yupoo album name, batch-prefixed title, SKU-only code, etc.)
 * into a clean, concise product-only title and accurate brand.
 */
export function cleanProductTitleAndBrand(
  rawName: string,
  rawBrand = ''
): CleanedTitleResult {
  const input = String(rawName || '').trim();
  const origBrand = String(rawBrand || '').trim();

  if (!input) {
    return { name: origBrand || 'Archive Piece', brand: origBrand || 'Designer' };
  }

  // 1. Check verified Google-Search SKU mappings first
  for (const entry of VERIFIED_SKU_MAP) {
    if (entry.pattern.test(input)) {
      return { name: entry.name, brand: entry.brand };
    }
  }

  // 2. Special Acne Studios / Balenciaga / UGG minimalist Yupoo album titles
  if (/^\s*(?:1981M?|2021M(?:id)?|2023M?)\b/i.test(input) && !/Acne/i.test(input)) {
    const modelM = input.match(/\b(1981M?|2021M|2023M?)/i);
    const model = modelM ? modelM[1].toUpperCase() : '2021M';
    return { name: `Acne Studios ${model} Jeans`, brand: 'Acne Studios' };
  }
  if (/^\s*Lost\s+tape\b/i.test(input)) {
    return { name: 'Balenciaga Lost Tape Jeans', brand: 'Balenciaga' };
  }
  if (/^\s*Swing\s+parka\b/i.test(input)) {
    return { name: 'Balenciaga Swing Parka', brand: 'Balenciaga' };
  }
  if (/^\s*Corteiz\s+T\s*$/i.test(input)) {
    return { name: 'Corteiz T-Shirt', brand: 'Corteiz' };
  }
  if (/^\s*Purple\s*$/i.test(input)) {
    return { name: 'Purple Brand Jeans', brand: 'Purple Brand' };
  }
  if (/^\s*Ugg'?s\s*$/i.test(input)) {
    return { name: 'UGG Classic Boots', brand: 'UGG' };
  }
  if (/^\s*BALENCIAGA\s*$/i.test(input)) {
    return { name: 'Balenciaga Track Sneaker', brand: 'Balenciaga' };
  }
  if (/^\s*Sp5der\s+(?:1:1|1:1\s+PINK|TC\s+BLUE\s+1:1)\s*$/i.test(input)) {
    return { name: 'Sp5der Web Hoodie', brand: 'Sp5der' };
  }
  if (/CUTLERY/i.test(input) && /stainless\s+steel/i.test(input)) {
    return { name: 'Designer Stainless Steel Cutlery Set', brand: 'Designer' };
  }

  let s = input;

  // 3. Remove Yupoo model sizing disclaimers ("im 170cm 60kg i wear size 3XL...")
  s = s.replace(/\bi'?m\s+\d{2,3}\s*cm\b.*$/i, ' ');
  s = s.replace(/\bi\s+wear\s+size\b.*$/i, ' ');

  // 4. Decode disguised Yupoo brand names BEFORE stripping symbols
  for (const [pattern, replacement] of DISGUISED_REPLACEMENTS) {
    s = s.replace(pattern, replacement);
  }

  // 5. Strip bracketed batch/quality/seller metadata: 【...】 and [...], but unwrap genuine product titles (e.g., Lego 【Mona Lisa】)
  s = s.replace(/【([^】]*)】/g, (_full, inner: string) => {
    const trimmed = inner.trim();
    if (
      /batch|version|quality|1:1|wwtop|yolo|mvt|husky|taurus|logan|dragon|tmf|shark|[\u4e00-\u9fff]|top|best|pk|gx|ot|bd|xy|ljr|og|kz|lw|vt|tz|ke|zc|jj|goat|￥|¥/i.test(
        trimmed
      )
    ) {
      return ' ';
    }
    return ` ${trimmed} `;
  });
  s = s.replace(/\[([^\]]*)\]/g, (_full, inner: string) => {
    const trimmed = inner.trim();
    if (
      /batch|version|quality|1:1|wwtop|yolo|mvt|husky|taurus|logan|dragon|tmf|shark|[\u4e00-\u9fff]|top|best|pk|gx|ot|bd|xy|ljr|og|kz|lw|vt|tz|ke|zc|jj|goat|￥|¥|cny|rmb|limit\s+stock|clearance/i.test(
        trimmed
      )
    ) {
      return ' ';
    }
    return ` ${trimmed} `;
  });

  // 6. If the entire title is wrapped in outer parentheses, unwrap them first
  if (/^\([^()]+\)$/.test(s.trim())) {
    s = s.trim().slice(1, -1).trim();
  }

  // Strip parenthesized noise asides: batches, sizes, dimensions, style numbers, variant counts, colorways, Chinese notes
  s = s.replace(/\(([^)]*)\)/g, (_full, inner: string) => {
    const trimmedInner = inner.trim();
    if (
      /batch|style\s*#|variant|colorway|colour|cm|mm|长|宽|高|[\u4e00-\u9fff]|3\d-4\d|xs-x|s-x|1:1|top|best|quality|grey|gray|black|white|blue|red|pink|green|wine|elephant|paint|japan\s+denim|food-grade|open-hem/i.test(
        trimmedInner
      )
    ) {
      return ' ';
    }
    return ` ${trimmedInner} `;
  });

  // 7. Strip emojis, Chinese characters, arrows, dimensions (33CM* 16CM* 42CM), prices (￥~469, 150¥, ¥～179, ￥ TOP 169, 99CNY), stars, stray symbols
  s = s.replace(/\p{Extended_Pictographic}/gu, ' ');
  s = s.replace(/[\u4e00-\u9fff]+/g, ' ');
  s = s.replace(/\b\d+\s*cm\s*[*x×]\s*\d+\s*cm(?:\s*[*x×]\s*\d+\s*cm)?\b/gi, ' ');
  s = s.replace(/[~～]?\s*[￥¥$]\s*(?:TOP\s*)?[~～]?\s*\d*(?:\.\d+)?/gi, ' ');
  s = s.replace(/\b\d+(?:\.\d+)?\s*(?:[￥¥]|CNY|RMB)\b/gi, ' ');
  s = s.replace(/[⮕→←★☆⭐•·“”"~～*■□◆◇●○]/g, ' ');
  s = s.replace(/(?:^|\s)'+|'+(?:\s|$)/g, ' ');
  s = s.replace(/\s+#\d+\b/g, ' ');
  s = s.replace(/\.\.\.+$/g, ' ');

  // 8. Strip sizing ranges: 36-45, 35.5-47.5, XS-XXL, M3-M10, S-2XL
  s = s.replace(/\b(?:EU|US)?\s*(?:3[4-9]|4[0-7])(?:\.\d)?\s*[-~\/]\s*(?:4[0-9]|50)(?:\.\d)?\b/gi, ' ');
  s = s.replace(/\b(?:XXS|XS|S|M|L|XL)\s*[-~\/]\s*(?:M|L|XL|XXL|XXXL|2XL|3XL|4XL)\b/gi, ' ');
  s = s.replace(/\bM\d{1,2}\s*[-~\/]\s*M\d{1,2}\b/gi, ' ');

  // 9. Strip standalone batch codes, seller handles, class B notes, and quality buzzwords
  s = s.replace(/\b[A-Z0-9]{1,4}\s+batch\b/gi, ' ');
  s = s.replace(/\bbatch\b/gi, ' ');
  s = s.replace(/\bclass\s+b(?:\s+products?)?\b/gi, ' ');
  s = s.replace(
    /\b(?:wwtop|yolo66|mvt-?shop01|mvt|huskyreps|husky|toppolox|taurus|deateath|loganhere|logan|aaaajersey|tmf001|tmf|fyredwrld|firerep|dragonrep|chaosmade|3madman|eliterep|eaglerep|richbro|pengreps|koala|yupoo|1:1|top\s+version|best\s+version|top\s+quality|best\s+quality|direct\s+link|original\s+version|new\s+drops\s+available\s+now|black\s+friday|clearance\s+sale|in-?stock)\b/gi,
    ' '
  );
  s = s.replace(/^\s*discount\s+(?=[A-Za-z])/i, '');
  s = s.replace(/\bComme\s+des\s+Garçons\s+CDG\b/gi, 'Comme des Garçons');
  s = s.replace(/\bCDG\s+CDG\b/gi, 'CDG');
  // Leading single/double-letter batch prefixes like "GX Nike Air Force 1", "M New Balance 1906", "K Air Jordan 1", "TOP Trousers"
  s = s.replace(/^(?:GX|OT|BD|XY|GZ|XA|OG|LJR|PK|KZ|LW|VT|TZ|S2|Y3|DT|HP|FK|H12|PL|ZC|JJ|KE|M|H|K|TOP)\s+(?=[A-Za-z])/i, '');
  // Inline leftover price/batch numbers like "169 Pants 119 Broken Planet"
  s = s.replace(/^(?:TOP\s+)?\d{2,3}\s+Pants\s+\d{2,3}\s+/i, '');
  // Trailing standalone "Top" (e.g., "Dior B22 Top", "Jordan 6 Top")
  s = s.replace(/\s+\b(?:Top|Version|Batch|TS|V2)\s*$/i, '');
  // Stray "from " fragments (e.g. "Ripped faded jeans from Diesel Relaxed Jeans")
  s = s.replace(/^.*?\bfrom\s+(?=[A-Z])/i, '');
  // Stray "GX GTA" -> remove "GTA" when next to Nike
  s = s.replace(/\bGTA\s+(?=Nike\b)/i, '');
  // Stray "FOG" next to Essentials
  s = s.replace(/\bEssentials\b.*\bFOG\b/i, 'Essentials');
  // Stray "TC" next to Sp5der
  s = s.replace(/\bSp5der\s+TC\b/i, 'Sp5der');
  // ASICS shorthand models from Yupoo (TB K14 -> Gel-Kayano 14, ASICS NYC -> ASICS Gel-NYC)
  s = s.replace(/\b(?:ASICS\s+)?TB\s+K14\b/gi, 'Gel-Kayano 14');
  s = s.replace(/\bASICS\s+NYC\b/gi, 'ASICS Gel-NYC');

  // 10. Remove random alphanumeric SKU tokens while keeping real model numbers
  const rawTokens = s
    .replace(/[,;:|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  const filteredTokens = rawTokens.filter((tok) => !isRandomSkuToken(tok));
  s = filteredTokens.join(' ');

  // 11. Remove trailing stray dashes, slashes, lone single letters
  s = s
    .replace(/\s+[-/]+\s+/g, ' ')
    .replace(/^[-/.,:\s]+|[-/.,:\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip leading "K " or "M " left behind after removing SKU tokens (e.g., "160Y K DV1309-100 Air Jordan 1")
  s = s.replace(/^(?:K|M|H|J|Z)\s+(?=(?:Air|Nike|Adidas|ASICS|New|Jordan|Balenciaga|Rick|Salomon)\b)/i, '');

  // 12. Smart Title Case & fix duplicate adjacent words (e.g. "Balenciaga Balenciaga 3XL", "Air Jordan Air Jordan 1")
  s = smartTitleCase(s);
  s = s.replace(/\b([A-Za-zÀ-ÿ0-9'-]+)(?:\s+\1\b)+/gi, '$1');
  // Deduplicate repeated multi-word brand prefixes
  s = s.replace(
    /^(Air Jordan|Maison Margiela|Ralph Lauren|New Balance|The North Face|Chrome Hearts|Acne Studios|Stone Island|Golden Goose|Louis Vuitton|Bottega Veneta)\s+\1\b/i,
    '$1'
  );
  // Deduplicate repeated brand later in string (e.g., "ASICS Gel ASICS" or "Stüssy ... Stüssy")
  s = s.replace(/\b(ASICS|Stüssy|Nike|Adidas|Balenciaga)\b(\s+.*?)\b\1\b/gi, '$1$2').replace(/\s+/g, ' ').trim();
  // Clean "Trousers Corteiz Jacket Trousers" -> "Corteiz Jacket & Trousers"
  s = s.replace(/^Trousers\s+(.+\s+Trousers)$/i, '$1');

  // 13. Clean "Nike Air Force 1" / "ASICS Gel-Nimbus" / "Adidas Originals Campus 00s" / "Balenciaga 3XL" niceties
  s = s.replace(/\bAsics\b/g, 'ASICS');
  s = s.replace(/\bGel\s+Nimbus\b/gi, 'Gel-Nimbus');
  s = s.replace(/\bGel\s+Kayano\b/gi, 'Gel-Kayano');
  s = s.replace(/\bGel\s+1130\b/gi, 'Gel-1130');
  s = s.replace(/\bGel\s+Nyc\b/gi, 'Gel-NYC');
  s = s.replace(/\bBalenciaga\s+3xl\b/gi, 'Balenciaga 3XL');
  s = s.replace(/\bGolden Goose Super-Star\s+Super-Star\b/gi, 'Golden Goose Super-Star');
  s = s.replace(/\bJapan\s+M\b/gi, 'Adidas Japan');
  s = s.replace(/\bSupreme\s+Sup\b/gi, 'Supreme');
  s = s.replace(/^BLack\s+White\s+Derschutze\b/i, 'Derschutze');
  s = s.replace(/^Lego$/i, 'LEGO Collectible Set');

  // 14. Resolve clean brand name
  let cleanBrand = origBrand;
  for (const [regex, brandName] of KNOWN_BRAND_RULES) {
    if (regex.test(s)) {
      cleanBrand = brandName;
      break;
    }
  }
  if (isGenericOrYupooBrand(cleanBrand)) {
    for (const [regex, brandName] of KNOWN_BRAND_RULES) {
      if (regex.test(input)) {
        cleanBrand = brandName;
        break;
      }
    }
  }
  if (isGenericOrYupooBrand(cleanBrand)) {
    cleanBrand = 'Designer';
  }

  // Fallback if everything was stripped
  if (s.length < 3) {
    s = cleanBrand !== 'Designer' ? `${cleanBrand} Archive Piece` : 'Designer Archive Piece';
  }

  return { name: s, brand: cleanBrand };
}
