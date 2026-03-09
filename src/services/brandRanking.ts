import type { Region } from './locationService';

// ─── Regional Brand Popularity Engine ────────────────────────────────────────
//
// Maps food categories to popular brands per region. Brands are scored 1-10
// (10 = extremely popular locally). When a branded search result matches a
// high-scoring regional brand, it gets boosted to the top of results.
//
// This gives users relevant, locally-popular brands instead of random API
// sort order. Someone in India sees Amul and Haldiram's first, while someone
// in the US Midwest sees Meijer and Hy-Vee.

// ─── Types ───────────────────────────────────────────────────────────────────

interface BrandScore {
  /** Brand name (case-insensitive matching) */
  brand: string;
  /** Popularity score 1-10 (10 = most popular) */
  score: number;
}

// ─── Global Brands ───────────────────────────────────────────────────────────
// Brands that are popular everywhere — used as baseline for all regions.

const GLOBAL_BRANDS: BrandScore[] = [
  // Fast food / restaurants
  { brand: "mcdonald's", score: 8 },
  { brand: 'subway', score: 7 },
  { brand: 'starbucks', score: 7 },
  { brand: 'kfc', score: 6 },
  { brand: 'pizza hut', score: 6 },
  { brand: "domino's", score: 6 },
  { brand: 'burger king', score: 6 },
  // Packaged / grocery
  { brand: 'nestle', score: 6 },
  { brand: 'kellogg', score: 5 },
  { brand: 'coca-cola', score: 5 },
  { brand: 'pepsi', score: 5 },
  { brand: 'oreo', score: 5 },
  { brand: 'nutella', score: 5 },
  // Supplements (globally popular)
  { brand: 'optimum nutrition', score: 6 },
  { brand: 'quest', score: 5 },
  { brand: 'myprotein', score: 5 },
];

// ─── Regional Brand Data ─────────────────────────────────────────────────────

const REGIONAL_BRANDS: Record<Region, BrandScore[]> = {
  // ── United States ─────────────────────────────────────────────────────
  US_NORTHEAST: [
    // Grocery stores
    { brand: 'wegmans', score: 9 },
    { brand: 'stop & shop', score: 8 },
    { brand: 'shoprite', score: 8 },
    { brand: 'trader joe', score: 9 },
    { brand: "trader joe's", score: 9 },
    { brand: 'whole foods', score: 8 },
    { brand: '365', score: 7 },
    // Fast food / regional
    { brand: 'wawa', score: 9 },
    { brand: 'dunkin', score: 9 },
    { brand: "dunkin'", score: 9 },
    { brand: 'panera', score: 7 },
    { brand: 'shake shack', score: 8 },
    { brand: 'five guys', score: 7 },
    { brand: 'sweetgreen', score: 7 },
    // Brands / packaged
    { brand: 'chobani', score: 8 },
    { brand: 'fage', score: 7 },
    { brand: 'stonyfield', score: 6 },
    { brand: "annie's", score: 6 },
    { brand: "amy's", score: 6 },
    { brand: 'kind', score: 7 },
    { brand: 'rxbar', score: 6 },
    { brand: 'siggi', score: 7 },
    { brand: "siggi's", score: 7 },
    { brand: 'oikos', score: 7 },
    { brand: 'fairlife', score: 7 },
    { brand: 'cava', score: 7 },
  ],

  US_SOUTHEAST: [
    // Grocery
    { brand: 'publix', score: 10 },
    { brand: 'winn-dixie', score: 8 },
    { brand: 'food lion', score: 7 },
    { brand: 'bi-lo', score: 6 },
    { brand: 'piggly wiggly', score: 6 },
    // Fast food / regional
    { brand: 'chick-fil-a', score: 10 },
    { brand: 'waffle house', score: 9 },
    { brand: "zaxby's", score: 8 },
    { brand: "bojangle's", score: 8 },
    { brand: 'bojangles', score: 8 },
    { brand: 'cookout', score: 8 },
    { brand: "popeye's", score: 8 },
    { brand: 'popeyes', score: 8 },
    { brand: "raising cane's", score: 8 },
    { brand: "captain d's", score: 6 },
    { brand: 'cracker barrel', score: 7 },
    { brand: "hardee's", score: 7 },
    // Brands
    { brand: 'duke', score: 6 },
    { brand: "duke's", score: 6 },
    { brand: 'blue plate', score: 5 },
    { brand: 'golden flake', score: 5 },
    { brand: 'sweet tea', score: 6 },
  ],

  US_MIDWEST: [
    // Grocery
    { brand: 'meijer', score: 9 },
    { brand: 'hy-vee', score: 9 },
    { brand: 'aldi', score: 9 },
    { brand: 'kroger', score: 9 },
    { brand: 'jewel-osco', score: 7 },
    { brand: 'schnucks', score: 6 },
    // Fast food / regional
    { brand: 'culver', score: 9 },
    { brand: "culver's", score: 9 },
    { brand: 'portillo', score: 8 },
    { brand: "portillo's", score: 8 },
    { brand: "steak 'n shake", score: 7 },
    { brand: 'skyline', score: 7 },
    { brand: "casey's", score: 7 },
    { brand: 'qdoba', score: 7 },
    { brand: "arby's", score: 7 },
    { brand: "jimmy john's", score: 7 },
    { brand: 'jimmy johns', score: 7 },
    { brand: 'white castle', score: 7 },
    // Brands
    { brand: 'great value', score: 8 },
    { brand: "dean's", score: 5 },
    { brand: 'prairie farms', score: 6 },
    { brand: 'oberweis', score: 5 },
    { brand: 'bob evans', score: 6 },
  ],

  US_WEST: [
    // Grocery
    { brand: 'trader joe', score: 10 },
    { brand: "trader joe's", score: 10 },
    { brand: 'whole foods', score: 9 },
    { brand: 'safeway', score: 8 },
    { brand: 'vons', score: 7 },
    { brand: 'sprouts', score: 8 },
    { brand: 'ralphs', score: 7 },
    { brand: 'fred meyer', score: 7 },
    // Fast food / regional
    { brand: 'in-n-out', score: 10 },
    { brand: 'in n out', score: 10 },
    { brand: 'jamba', score: 7 },
    { brand: 'el pollo loco', score: 7 },
    { brand: "jack in the box", score: 7 },
    { brand: 'panda express', score: 8 },
    { brand: "carl's jr", score: 7 },
    { brand: 'del taco', score: 6 },
    { brand: 'chipotle', score: 9 },
    { brand: 'sweetgreen', score: 7 },
    { brand: 'pressed juicery', score: 6 },
    // Brands
    { brand: 'clif', score: 7 },
    { brand: 'larabar', score: 7 },
    { brand: 'rxbar', score: 7 },
    { brand: 'siggi', score: 7 },
    { brand: 'oatly', score: 7 },
    { brand: 'beyond meat', score: 7 },
    { brand: 'impossible', score: 7 },
    { brand: 'kirkland', score: 8 },
  ],

  US_SOUTHWEST: [
    // Grocery
    { brand: 'h-e-b', score: 10 },
    { brand: 'heb', score: 10 },
    { brand: 'central market', score: 8 },
    { brand: 'brookshire', score: 6 },
    { brand: 'fiesta', score: 6 },
    // Fast food / regional
    { brand: 'whataburger', score: 10 },
    { brand: 'taco cabana', score: 8 },
    { brand: 'taco bueno', score: 7 },
    { brand: "raising cane's", score: 8 },
    { brand: 'braum', score: 7 },
    { brand: "braum's", score: 7 },
    { brand: 'torchy', score: 7 },
    { brand: "torchy's", score: 7 },
    { brand: 'chipotle', score: 8 },
    { brand: "bush's", score: 6 },
    { brand: 'freebirds', score: 6 },
    // Brands
    { brand: 'hatch', score: 5 },
    { brand: 'ro*tel', score: 5 },
    { brand: 'cholula', score: 6 },
    { brand: 'valentina', score: 5 },
    { brand: 'la preferida', score: 5 },
  ],

  // ── Canada ────────────────────────────────────────────────────────────
  CANADA: [
    // Grocery
    { brand: "president's choice", score: 10 },
    { brand: 'pc', score: 8 },
    { brand: 'no name', score: 9 },
    { brand: 'compliments', score: 8 },
    { brand: 'great value', score: 7 },
    { brand: 'selection', score: 6 },
    // Fast food / restaurant
    { brand: 'tim hortons', score: 10 },
    { brand: 'tim horton', score: 10 },
    { brand: 'a&w', score: 8 },
    { brand: 'harvey', score: 7 },
    { brand: "harvey's", score: 7 },
    { brand: "mary brown's", score: 7 },
    { brand: 'mary brown', score: 7 },
    { brand: "osmow's", score: 7 },
    { brand: 'osmow', score: 7 },
    { brand: 'swiss chalet', score: 7 },
    { brand: "st. hubert", score: 6 },
    { brand: 'booster juice', score: 6 },
    { brand: "mucho burrito", score: 6 },
    { brand: 'pita pit', score: 6 },
    // Brands / packaged
    { brand: 'irresistibles', score: 7 },
    { brand: 'saputo', score: 6 },
    { brand: 'maple leaf', score: 7 },
    { brand: 'oasis', score: 5 },
    { brand: 'danone', score: 6 },
    { brand: 'agropur', score: 5 },
    { brand: 'neilson', score: 5 },
    { brand: "balderson", score: 5 },
    { brand: 'iögo', score: 5 },
    { brand: 'iogo', score: 5 },
  ],

  // ── United Kingdom ────────────────────────────────────────────────────
  UK: [
    // Grocery
    { brand: 'tesco', score: 10 },
    { brand: 'sainsbury', score: 9 },
    { brand: "sainsbury's", score: 9 },
    { brand: 'waitrose', score: 8 },
    { brand: 'asda', score: 8 },
    { brand: 'aldi', score: 9 },
    { brand: 'lidl', score: 8 },
    { brand: 'morrisons', score: 7 },
    { brand: 'marks & spencer', score: 8 },
    { brand: 'm&s', score: 8 },
    { brand: 'iceland', score: 6 },
    { brand: 'co-op', score: 7 },
    // Fast food / restaurants
    { brand: 'greggs', score: 9 },
    { brand: 'nando', score: 9 },
    { brand: "nando's", score: 9 },
    { brand: 'pret', score: 8 },
    { brand: 'pret a manger', score: 8 },
    { brand: 'costa', score: 8 },
    { brand: 'leon', score: 6 },
    { brand: 'wagamama', score: 7 },
    { brand: 'itsu', score: 6 },
    { brand: "frankie & benny's", score: 5 },
    // Brands
    { brand: 'müller', score: 7 },
    { brand: 'muller', score: 7 },
    { brand: 'cadbury', score: 8 },
    { brand: 'walkers', score: 7 },
    { brand: 'ribena', score: 5 },
    { brand: 'lurpak', score: 6 },
    { brand: 'hovis', score: 6 },
    { brand: 'warburtons', score: 6 },
    { brand: 'quorn', score: 7 },
    { brand: 'richmond', score: 5 },
    { brand: 'alpro', score: 7 },
    { brand: 'innocent', score: 6 },
    { brand: 'cathedral city', score: 5 },
  ],

  // ── India — North ─────────────────────────────────────────────────────
  INDIA_NORTH: [
    // Dairy / packaged
    { brand: 'amul', score: 10 },
    { brand: 'mother dairy', score: 9 },
    { brand: 'verka', score: 7 },
    { brand: 'britannia', score: 9 },
    { brand: 'parle', score: 8 },
    { brand: 'haldiram', score: 10 },
    { brand: "haldiram's", score: 10 },
    { brand: 'bikaji', score: 7 },
    { brand: 'bikanervala', score: 7 },
    { brand: 'patanjali', score: 8 },
    { brand: 'dabur', score: 7 },
    { brand: 'mtr', score: 6 },
    { brand: 'mdh', score: 8 },
    { brand: 'catch', score: 5 },
    // Fast food
    { brand: "domino's", score: 8 },
    { brand: 'pizza hut', score: 7 },
    { brand: "mcdonald's", score: 7 },
    { brand: 'burger king', score: 6 },
    // Modern / health brands
    { brand: 'raw pressery', score: 5 },
    { brand: 'epigamia', score: 5 },
    { brand: 'yoga bar', score: 6 },
    { brand: 'muscleblaze', score: 7 },
    { brand: 'oziva', score: 5 },
    { brand: 'saffola', score: 6 },
  ],

  // ── India — South ────────────────────────────────────────────────────
  INDIA_SOUTH: [
    { brand: 'amul', score: 9 },
    { brand: 'nandini', score: 10 },     // KMF — Karnataka's beloved dairy
    { brand: 'aavin', score: 9 },         // TN state dairy
    { brand: 'milma', score: 8 },         // Kerala dairy
    { brand: 'heritage', score: 7 },
    { brand: 'britannia', score: 9 },
    { brand: 'mtr', score: 9 },
    { brand: 'aachi', score: 8 },
    { brand: 'sakthi', score: 7 },
    { brand: 'haldiram', score: 7 },
    { brand: "haldiram's", score: 7 },
    { brand: 'a2b', score: 7 },
    { brand: 'adyar ananda bhavan', score: 7 },
    { brand: 'saravana bhavan', score: 7 },
    // Restaurants
    { brand: "domino's", score: 7 },
    { brand: 'kfc', score: 7 },
    // Health
    { brand: 'yoga bar', score: 6 },
    { brand: 'muscleblaze', score: 6 },
    { brand: 'true elements', score: 5 },
    { brand: 'slurrp farm', score: 5 },
  ],

  // ── India — West ─────────────────────────────────────────────────────
  INDIA_WEST: [
    { brand: 'amul', score: 10 },
    { brand: 'britannia', score: 9 },
    { brand: 'parle', score: 9 },
    { brand: 'haldiram', score: 9 },
    { brand: "haldiram's", score: 9 },
    { brand: 'chitale', score: 8 },          // Maharashtra dairy
    { brand: 'gokul', score: 7 },
    { brand: 'balaji', score: 8 },           // Huge wafer/snack brand in Gujarat
    { brand: 'bikano', score: 6 },
    { brand: 'patanjali', score: 7 },
    { brand: 'saffola', score: 7 },
    { brand: 'mtr', score: 7 },
    { brand: 'deep', score: 6 },
    // Restaurants
    { brand: "domino's", score: 7 },
    { brand: "mcdonald's", score: 7 },
    { brand: 'subway', score: 6 },
    // Health
    { brand: 'yoga bar', score: 6 },
    { brand: 'muscleblaze', score: 7 },
    { brand: 'epigamia', score: 6 },
    { brand: 'raw pressery', score: 6 },
  ],

  // ── India — East ─────────────────────────────────────────────────────
  INDIA_EAST: [
    { brand: 'amul', score: 9 },
    { brand: 'britannia', score: 9 },
    { brand: 'mother dairy', score: 8 },
    { brand: 'sudha', score: 8 },            // Bihar state dairy
    { brand: 'parle', score: 8 },
    { brand: 'haldiram', score: 8 },
    { brand: "haldiram's", score: 8 },
    { brand: 'balaram', score: 6 },
    { brand: 'banglar', score: 5 },
    // Restaurants
    { brand: 'kfc', score: 6 },
    { brand: "domino's", score: 6 },
    // Health
    { brand: 'muscleblaze', score: 6 },
    { brand: 'yoga bar', score: 5 },
  ],

  // ── Australia ─────────────────────────────────────────────────────────
  AUSTRALIA: [
    // Grocery
    { brand: 'woolworths', score: 10 },
    { brand: 'coles', score: 10 },
    { brand: 'aldi', score: 8 },
    // Fast food / restaurant
    { brand: 'hungry jack', score: 8 },
    { brand: 'grill\'d', score: 7 },
    { brand: 'nando', score: 8 },
    { brand: "nando's", score: 8 },
    { brand: 'boost juice', score: 7 },
    { brand: 'guzman y gomez', score: 7 },
    { brand: 'oporto', score: 6 },
    { brand: 'red rooster', score: 7 },
    { brand: 'mad mex', score: 5 },
    // Brands
    { brand: 'sanitarium', score: 7 },
    { brand: 'weet-bix', score: 8 },
    { brand: 'vegemite', score: 7 },
    { brand: 'bega', score: 6 },
    { brand: 'arnott', score: 7 },
    { brand: "arnott's", score: 7 },
    { brand: 'chobani', score: 6 },
    { brand: 'bulla', score: 6 },
    { brand: 'yoplait', score: 5 },
  ],

  // ── Germany / DACH ────────────────────────────────────────────────────
  GERMANY: [
    // Grocery
    { brand: 'aldi', score: 10 },
    { brand: 'lidl', score: 10 },
    { brand: 'edeka', score: 9 },
    { brand: 'rewe', score: 9 },
    { brand: 'dm', score: 7 },
    // Brands
    { brand: 'haribo', score: 7 },
    { brand: 'ritter sport', score: 7 },
    { brand: 'milka', score: 8 },
    { brand: 'dr. oetker', score: 7 },
    { brand: 'barilla', score: 6 },
    { brand: 'alpro', score: 6 },
    { brand: 'müller', score: 7 },
    { brand: 'muller', score: 7 },
    { brand: 'landliebe', score: 6 },
    { brand: 'knorr', score: 6 },
    { brand: 'maggi', score: 7 },
    // Fast food
    { brand: 'nordsee', score: 6 },
    { brand: 'hans im glück', score: 5 },
    { brand: 'vapiano', score: 5 },
  ],

  // ── France ────────────────────────────────────────────────────────────
  FRANCE: [
    // Grocery
    { brand: 'carrefour', score: 10 },
    { brand: 'auchan', score: 8 },
    { brand: 'leclerc', score: 9 },
    { brand: 'intermarché', score: 7 },
    { brand: 'casino', score: 6 },
    { brand: 'monoprix', score: 7 },
    // Brands
    { brand: 'danone', score: 8 },
    { brand: 'président', score: 7 },
    { brand: 'president', score: 7 },
    { brand: 'yoplait', score: 7 },
    { brand: 'bonne maman', score: 7 },
    { brand: 'lu', score: 7 },
    { brand: 'herta', score: 6 },
    { brand: 'fleury michon', score: 6 },
    { brand: 'bjorg', score: 5 },
    // Fast food
    { brand: 'paul', score: 5 },
    { brand: 'flunch', score: 5 },
  ],

  // ── Japan ─────────────────────────────────────────────────────────────
  JAPAN: [
    // Convenience stores (huge for food in Japan)
    { brand: '7-eleven', score: 9 },
    { brand: '7-eleven japan', score: 9 },
    { brand: 'lawson', score: 9 },
    { brand: 'familymart', score: 9 },
    { brand: 'family mart', score: 9 },
    // Brands
    { brand: 'nissin', score: 8 },
    { brand: 'maruchan', score: 7 },
    { brand: 'meiji', score: 8 },
    { brand: 'morinaga', score: 7 },
    { brand: 'glico', score: 7 },
    { brand: 'calbee', score: 7 },
    { brand: 'kikkoman', score: 6 },
    { brand: 'ajinomoto', score: 6 },
    // Restaurant chains
    { brand: 'gyudon', score: 6 },
    { brand: 'yoshinoya', score: 7 },
    { brand: 'sukiya', score: 6 },
    { brand: 'matsuya', score: 6 },
    { brand: 'mos burger', score: 6 },
    { brand: 'saizeria', score: 5 },
    // Health
    { brand: 'dns', score: 5 },
    { brand: 'savas', score: 6 },
  ],

  // ── South Korea ───────────────────────────────────────────────────────
  SOUTH_KOREA: [
    { brand: 'nongshim', score: 9 },
    { brand: 'ottogi', score: 8 },
    { brand: 'samyang', score: 8 },
    { brand: 'cj', score: 7 },
    { brand: 'bibigo', score: 8 },
    { brand: 'lotte', score: 7 },
    { brand: 'orion', score: 7 },
    { brand: 'haitai', score: 6 },
    { brand: 'pulmuone', score: 7 },
    { brand: 'maeil', score: 6 },
    { brand: 'seoul milk', score: 6 },
    // Restaurants
    { brand: 'bbq chicken', score: 6 },
    { brand: 'lotteria', score: 6 },
    { brand: 'paris baguette', score: 7 },
    { brand: 'tous les jours', score: 6 },
  ],

  // ── Mexico ────────────────────────────────────────────────────────────
  MEXICO: [
    { brand: 'bimbo', score: 10 },
    { brand: 'lala', score: 9 },
    { brand: 'alpura', score: 8 },
    { brand: 'herdez', score: 8 },
    { brand: 'la costeña', score: 8 },
    { brand: 'barcel', score: 7 },
    { brand: 'sabritas', score: 8 },
    { brand: 'gamesa', score: 7 },
    { brand: 'grupo modelo', score: 6 },
    { brand: 'oxxo', score: 8 },
    { brand: 'maruchan', score: 7 },
    { brand: 'jumex', score: 7 },
    { brand: 'del valle', score: 6 },
  ],

  // ── Brazil ────────────────────────────────────────────────────────────
  BRAZIL: [
    { brand: 'sadia', score: 9 },
    { brand: 'seara', score: 8 },
    { brand: 'perdigão', score: 8 },
    { brand: 'nestlé', score: 8 },
    { brand: 'bauducco', score: 7 },
    { brand: 'panco', score: 6 },
    { brand: 'vigor', score: 7 },
    { brand: 'itambé', score: 7 },
    { brand: 'piracanjuba', score: 6 },
    { brand: 'bob\'s', score: 6 },
    { brand: 'habib\'s', score: 6 },
    { brand: 'giraffas', score: 5 },
    { brand: 'açaí', score: 6 },
  ],

  // ── Middle East ───────────────────────────────────────────────────────
  MIDDLE_EAST: [
    { brand: 'al ain', score: 8 },
    { brand: 'almarai', score: 9 },
    { brand: 'al rawabi', score: 7 },
    { brand: 'nido', score: 7 },
    { brand: 'americana', score: 7 },
    { brand: 'al kabeer', score: 7 },
    { brand: 'al islami', score: 6 },
    { brand: 'nadec', score: 7 },
    { brand: 'indomie', score: 7 },
    { brand: 'al baik', score: 8 },
    { brand: 'shawarmer', score: 6 },
    { brand: 'kudu', score: 6 },
    { brand: 'hardee', score: 6 },
    { brand: "hardee's", score: 6 },
    { brand: "herfy", score: 5 },
  ],

  // ── Southeast Asia ────────────────────────────────────────────────────
  SOUTHEAST_ASIA: [
    { brand: 'indomie', score: 9 },
    { brand: 'mama', score: 8 },
    { brand: 'maggi', score: 8 },
    { brand: 'lucky me', score: 7 },
    { brand: 'jollibee', score: 9 },
    { brand: 'yakult', score: 7 },
    { brand: 'bear brand', score: 6 },
    { brand: 'milo', score: 7 },
    { brand: 'dutch mill', score: 6 },
    { brand: 'cp', score: 6 },
    { brand: 'oishi', score: 6 },
    { brand: 'jack n jill', score: 6 },
    { brand: 'san miguel', score: 6 },
  ],

  // ── China ─────────────────────────────────────────────────────────────
  CHINA: [
    { brand: 'master kong', score: 8 },
    { brand: 'kangshifu', score: 8 },
    { brand: 'yili', score: 8 },
    { brand: 'mengniu', score: 8 },
    { brand: 'nongfu spring', score: 7 },
    { brand: 'want want', score: 7 },
    { brand: 'dicos', score: 6 },
    { brand: 'haidilao', score: 7 },
    { brand: 'wahaha', score: 6 },
    { brand: 'bright dairy', score: 6 },
    { brand: 'haiyou', score: 5 },
  ],

  // ── Pakistan ──────────────────────────────────────────────────────────
  PAKISTAN: [
    { brand: 'olpers', score: 9 },
    { brand: 'tarang', score: 8 },
    { brand: 'engro', score: 7 },
    { brand: 'nurpur', score: 7 },
    { brand: 'haleeb', score: 7 },
    { brand: 'nestle', score: 8 },
    { brand: 'shan', score: 9 },
    { brand: 'national', score: 8 },
    { brand: 'k&n', score: 8 },
    { brand: "k&n's", score: 8 },
    { brand: 'peek freans', score: 7 },
    { brand: 'lays', score: 7 },
    { brand: 'kolson', score: 6 },
    { brand: 'knorr', score: 6 },
  ],

  // ── Bangladesh ────────────────────────────────────────────────────────
  BANGLADESH: [
    { brand: 'aarong', score: 9 },
    { brand: 'pran', score: 9 },
    { brand: 'radhuni', score: 8 },
    { brand: 'olympic', score: 6 },
    { brand: 'fresh', score: 6 },
    { brand: 'igloo', score: 6 },
    { brand: 'nestle', score: 7 },
    { brand: 'danish', score: 6 },
    { brand: 'brac dairy', score: 5 },
    { brand: 'teer', score: 6 },
  ],

  // ── Fallback ──────────────────────────────────────────────────────────
  UNKNOWN: [],
};

// ─── Pre-built lookup maps for fast matching ─────────────────────────────────

/**
 * Build a normalized brand → score map for a given region.
 * Merges global brands with regional brands; regional scores override global.
 */
const buildBrandMap = (region: Region): Map<string, number> => {
  const map = new Map<string, number>();

  // Global brands as baseline
  for (const { brand, score } of GLOBAL_BRANDS) {
    map.set(brand.toLowerCase(), score);
  }

  // Regional brands override / supplement
  const regional = REGIONAL_BRANDS[region] ?? [];
  for (const { brand, score } of regional) {
    map.set(brand.toLowerCase(), score);
  }

  return map;
};

// Cache built maps so we don't rebuild every search
const mapCache = new Map<Region, Map<string, number>>();

const getScoreMap = (region: Region): Map<string, number> => {
  if (!mapCache.has(region)) {
    mapCache.set(region, buildBrandMap(region));
  }
  return mapCache.get(region)!;
};

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Score a brand name against regional popularity.
 * Returns 0 if unknown, 1-10 if recognized.
 *
 * Uses fuzzy matching: checks if the brand name contains or is contained
 * in any known regional brand.
 */
export const getRegionalBrandScore = (
  brandName: string,
  region: Region,
): number => {
  if (!brandName) return 0;

  const map = getScoreMap(region);
  const needle = brandName.toLowerCase().trim();

  // Exact match
  if (map.has(needle)) return map.get(needle)!;

  // Fuzzy: check if any known brand is a substring of the item's brand name
  // or vice versa. E.g., "Trader Joe's Organic" should match "trader joe's"
  let bestScore = 0;
  for (const [brand, score] of map) {
    if (needle.includes(brand) || brand.includes(needle)) {
      bestScore = Math.max(bestScore, score);
    }
  }

  return bestScore;
};

/**
 * Sort branded food items by regional popularity.
 * Items with recognized regional brands float to the top.
 * Unrecognized brands maintain their original relative order.
 *
 * @param items   Branded food items to sort
 * @param region  User's detected region
 * @returns       Sorted copy of the array (does not mutate input)
 */
export const sortBrandsByRegion = <T extends { brandName?: string; name: string }>(
  items: T[],
  region: Region,
): T[] => {
  if (region === 'UNKNOWN' || items.length <= 1) return items;

  // Score each item
  const scored = items.map((item, originalIndex) => {
    // Try brandName first, fall back to searching the display name
    const brandScore = getRegionalBrandScore(
      item.brandName ?? item.name,
      region,
    );
    return { item, brandScore, originalIndex };
  });

  // Stable sort: by brand score descending, then original order
  scored.sort((a, b) => {
    if (a.brandScore !== b.brandScore) return b.brandScore - a.brandScore;
    return a.originalIndex - b.originalIndex;
  });

  return scored.map((s) => s.item);
};
