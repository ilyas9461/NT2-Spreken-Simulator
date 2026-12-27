import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';
import { GoogleGenAI, Type } from '@google/genai';

// --- CONFIGURATIE ---
const API_KEY = process.env.GEMINI_API_KEY;
if (!API_KEY) {
  throw new Error('GEMINI_API_KEY is required. Set it in your environment before running this script.');
}
const PDF_DIR = fs.existsSync('./pdfs') ? './pdfs' : './src/pdfs';
const IMAGES_DIR = './public/images';
const OUTPUT_JSON = './src/data/opdrachten.json';
const TEMP_PAGES_DIR = './.tmp_pdf_pages';
const OCR_CACHE_FILE = './.ocr_cache.json';
const GEMINI_BATCH_CACHE = './.gemini_batch_cache.json';

// Modellen om te gebruiken voor de tekst-structureringsbatches (met automatische rotatie bij 429)
const GEMINI_MODELS = [
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-4-hydrogen',
  'gemma-4-26b-a4b-it',
  'gemini-3.8-flash',
  'gemini-2.5-flash',
];

fs.mkdirSync(IMAGES_DIR, { recursive: true });
fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
fs.mkdirSync(TEMP_PAGES_DIR, { recursive: true });

const ai = new GoogleGenAI({ apiKey: API_KEY });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Stap 1: Render alle PDF-pagina's naar PNG en haal voor elke opdracht de exacte
 * tekst + illustratie-crop op via een hulpscript in Python (PyMuPDF + OpenCV + OCR-cache).
 */
function extractRawBlocksAndCropBoxes() {
  const pyScriptPath = path.join(TEMP_PAGES_DIR, 'extract_blocks.py');
  const pyCode = `
import os, sys, json, re, pymupdf, cv2, numpy as np

pdf_dir = sys.argv[1]
temp_pages_dir = sys.argv[2]
ocr_cache_file = sys.argv[3]

ocr_cache = {}
if os.path.exists(ocr_cache_file):
    with open(ocr_cache_file, 'r', encoding='utf-8-sig') as f:
        ocr_cache = json.load(f)

TASK_STARTS = (
    'vertel', 'geef', 'leg', 'overtuig', 'wat ', 'hoe ', 'welke', 'waarom',
    'luister', 'u hoort', 'u krijgt', 'gebruik', 'noem', 'kies', 'vraag',
    'bedenk', 'beschrijf', 'reageer', 'maak', 'zeg', 'doe '
)

raw_items = []

for file_name in sorted(os.listdir(pdf_dir)):
    if not file_name.lower().endswith('.pdf'):
        continue
    pdf_path = os.path.join(pdf_dir, file_name)
    short_name = re.sub(r'[^a-zA-Z0-9]+', '_', os.path.splitext(file_name)[0]).strip('_')[:20]
    out_dir = os.path.join(temp_pages_dir, short_name)
    os.makedirs(out_dir, exist_ok=True)

    doc = pymupdf.open(pdf_path)

    # Render pagina's indien nog niet gedaan
    for i in range(len(doc)):
        out_png = os.path.join(out_dir, f"page_{i+1}.png")
        if not os.path.exists(out_png):
            doc[i].get_pixmap(dpi=150).save(out_png)

    # Geval A: Digitale DUO / CvTE Examenboekjes (2023, 2024, 2025)
    if 'openbaar examen' in file_name.lower():
        current_deel = 'Deel 1 (Kort)'
        for pno in range(len(doc)):
            page = doc[pno]
            page_png = os.path.join(out_dir, f"page_{pno+1}.png")
            full_text = page.get_text()
            if 'Deel 2' in full_text and 'Instructie' in full_text:
                current_deel = 'Deel 2 (Lang)'
            if pno < 2 or 'Instructie' in full_text or 'Voorbeeld' in full_text:
                continue

            blocks = page.get_text('blocks')
            # Filter voettekst
            blocks = [b for b in blocks if b[1] < 775 and '©' not in b[4] and 'Dit was het examen' not in b[4]]
            blocks.sort(key=lambda b: b[1])

            # Splits pagina in opgaven op basis van 'Opgave X' of 'Track X'
            opgave_starts = []
            for b in blocks:
                txt = b[4].strip()
                if re.search(r'\\b(Track|Opgave)\\s+\\d+', txt):
                    # Check of dit vlak bij de vorige start ligt
                    if not opgave_starts or abs(b[1] - opgave_starts[-1]) > 60:
                        opgave_starts.append(b[1] - 5)

            if not opgave_starts:
                continue

            for idx_op, y_start in enumerate(opgave_starts):
                y_end = opgave_starts[idx_op + 1] if idx_op + 1 < len(opgave_starts) else 775
                op_blocks = [b for b in blocks if y_start <= b[1] < y_end]
                lines = []
                for b in op_blocks:
                    for l in b[4].splitlines():
                        l_str = l.strip()
                        if l_str and not re.match(r'^(Track|Opgave)\\s+\\d+$', l_str):
                            lines.append(l_str)
                if not lines:
                    continue

                # Zoek embedded afbeeldingen op deze pagina binnen y_start..y_end
                img_rects = []
                for img_info in page.get_images(full=True):
                    for r in page.get_image_rects(img_info[0]):
                        if y_start - 10 <= r.y0 <= y_end + 10:
                            img_rects.append(r)

                crop_box = None
                if img_rects:
                    scale = 150.0 / 72.0
                    xmin = max(0, int(min(r.x0 for r in img_rects) * scale) - 4)
                    ymin = max(0, int(min(r.y0 for r in img_rects) * scale) - 4)
                    xmax = int(max(r.x1 for r in img_rects) * scale) + 4
                    ymax = int(max(r.y1 for r in img_rects) * scale) + 4
                    crop_box = [xmin, ymin, xmax, ymax]

                raw_items.append({
                    'fileName': file_name,
                    'shortName': short_name,
                    'pageNumber': pno + 1,
                    'imagePath': page_png,
                    'defaultDeel': current_deel,
                    'leftLines': lines,
                    'greenCapsLines': [],
                    'greenNormalLines': [],
                    'cropBox': crop_box
                })

    # Geval B: Ad Appel 2x2 overzichtspagina's
    elif 'ad appel' in file_name.lower():
        for pno in range(len(doc)):
            rel_key = f"{short_name}/page_{pno+1}.png"
            page_png = os.path.join(out_dir, f"page_{pno+1}.png")
            if rel_key not in ocr_cache:
                continue
            lines = ocr_cache[rel_key]['lines']
            img = cv2.imread(page_png)
            if img is None:
                continue

            quadrants = [
                (0, 0, 1000, 562),
                (1030, 0, 970, 562),
                (0, 562, 1000, 563),
                (1030, 562, 970, 563)
            ]
            for qx, qy, qw, qh in quadrants:
                row = img[min(img.shape[0]-1, qy+100), qx:qx+qw]
                green_xs = np.where(
                    (row[:,1].astype(int) - row[:,2].astype(int) > 30) &
                    (row[:,1].astype(int) - row[:,0].astype(int) > 30) &
                    (np.arange(len(row)) > 200)
                )[0]
                split_x = qx + int(green_xs[0]) if len(green_xs) > 0 else qx + 500

                w_lines = [
                    l for l in lines
                    if qx + 15 <= l['x'] < split_x - 15 and qy + 42 <= l['y'] <= qy + 505
                ]
                w_lines.sort(key=lambda l: (l['y'] // 10, l['x']))
                if len(w_lines) < 3:
                    continue

                g_lines = [
                    l for l in lines
                    if split_x + 10 <= l['x'] < qx + qw - 20 and qy + 60 <= l['y'] <= qy + 445
                    and 'ad appel' not in l['text'].lower()
                    and 'taaltraining' not in l['text'].lower()
                ]
                g_lines.sort(key=lambda l: (l['y'] // 10, l['x']))

                g_caps = []
                g_norm = []
                for gl in g_lines:
                    t = gl['text'].strip()
                    alpha = [c for c in t if c.isalpha()]
                    if alpha and sum(1 for c in alpha if c.isupper()) / len(alpha) > 0.65:
                        g_caps.append(t)
                    else:
                        g_norm.append(t)

                w_texts = [l['text'].strip() for l in w_lines]
                has_plaatje = any('plaatje' in t.lower() for t in w_texts)
                crop_box = None
                if has_plaatje:
                    kijk_lines = [l for l in w_lines if 'kijk naar' in l['text'].lower() or 'plaatje' in l['text'].lower()]
                    top_bound = kijk_lines[0]['y'] + kijk_lines[0]['h'] + 6 if kijk_lines else qy + 180
                    after_lines = [
                        l for l in w_lines
                        if l['y'] > top_bound + 65 and l['text'].lower().strip().startswith(TASK_STARTS)
                    ]
                    bot_bound = after_lines[0]['y'] - 6 if after_lines else qy + 500
                    left_bound = max(qx + 10, min(l['x'] for l in w_lines) - 4)
                    right_bound = split_x - 12
                    if bot_bound > top_bound + 40 and right_bound > left_bound + 40:
                        roi = img[top_bound:bot_bound, left_bound:right_bound]
                        gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
                        non_white = np.where(gray < 235)
                        if len(non_white[0]) > 100:
                            ymin = int(non_white[0].min()) + top_bound
                            ymax = int(non_white[0].max()) + top_bound
                            xmin = int(non_white[1].min()) + left_bound
                            xmax = int(non_white[1].max()) + left_bound
                            if xmax - xmin > 40 and ymax - ymin > 40:
                                crop_box = [xmin, ymin, xmax, ymax]

                raw_items.append({
                    'fileName': file_name,
                    'shortName': short_name,
                    'pageNumber': pno + 1,
                    'imagePath': page_png,
                    'defaultDeel': None,
                    'leftLines': w_texts,
                    'greenCapsLines': g_caps,
                    'greenNormalLines': g_norm,
                    'cropBox': crop_box
                })

    # Geval C: Oefenen spreken_final-B1.pdf (1 opdracht per pagina)
    else:
        for pno in range(len(doc)):
            rel_key = f"{short_name}/page_{pno+1}.png"
            page_png = os.path.join(out_dir, f"page_{pno+1}.png")
            if rel_key not in ocr_cache:
                continue
            lines = ocr_cache[rel_key]['lines']
            img = cv2.imread(page_png)
            if img is None:
                continue

            # Filter tijdsbalk 00:00 / 00:42
            clean_lines = [
                l for l in lines
                if not re.search(r'\\d\\d:\\d\\d', l['text'])
                and len(l['text'].strip()) > 1
            ]
            w_lines = [l for l in clean_lines if l['x'] < 220 and l['y'] > 380]
            w_lines.sort(key=lambda l: (l['y'] // 10, l['x']))
            if len(w_lines) < 3:
                continue

            # Voorbeeldantwoord staat rechts (x >= 350) of onderaan met aanhalingstekens
            r_lines = [
                l for l in clean_lines
                if (l['x'] >= 350 and len(l['text'].strip()) > 18)
                or (l['y'] > w_lines[-1]['y'] + 40 and len(l['text'].strip()) > 15)
            ]
            r_lines.sort(key=lambda l: (l['y'] // 10, l['x']))

            w_texts = [l['text'].strip() for l in w_lines]
            r_texts = [l['text'].strip().strip('"') for l in r_lines]

            has_plaatje = any('plaatje' in t.lower() for t in w_texts)
            crop_box = None
            if has_plaatje:
                kijk_lines = [l for l in w_lines if 'kijk naar' in l['text'].lower() or 'plaatje' in l['text'].lower()]
                top_bound = kijk_lines[0]['y'] + kijk_lines[0]['h'] + 8 if kijk_lines else 680
                after_lines = [
                    l for l in w_lines
                    if l['y'] > top_bound + 120 and l['text'].lower().strip().startswith(TASK_STARTS)
                ]
                bot_bound = after_lines[0]['y'] - 8 if after_lines else 1350
                left_bound = max(10, min(l['x'] for l in w_lines) - 4)
                ans_in_band = [
                    l for l in clean_lines
                    if l['x'] > 500 and top_bound <= l['y'] <= bot_bound and len(l['text'].strip()) > 25
                ]
                right_bound = min(l['x'] for l in ans_in_band) - 15 if ans_in_band else 1200
                if bot_bound > top_bound + 40 and right_bound > left_bound + 40:
                    roi = img[top_bound:bot_bound, left_bound:right_bound]
                    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
                    non_white = np.where(gray < 235)
                    if len(non_white[0]) > 100:
                        ymin = int(non_white[0].min()) + top_bound
                        ymax = int(non_white[0].max()) + top_bound
                        xmin = int(non_white[1].min()) + left_bound
                        xmax = int(non_white[1].max()) + left_bound
                        if xmax - xmin > 40 and ymax - ymin > 40:
                            crop_box = [xmin, ymin, xmax, ymax]

            raw_items.append({
                'fileName': file_name,
                'shortName': short_name,
                'pageNumber': pno + 1,
                'imagePath': page_png,
                'defaultDeel': None,
                'leftLines': w_texts,
                'greenCapsLines': [],
                'greenNormalLines': r_texts,
                'cropBox': crop_box
            })

out_json_path = os.path.join(temp_pages_dir, 'raw_extracted_items.json')
with open(out_json_path, 'w', encoding='utf-8') as f:
    json.dump(raw_items, f, ensure_ascii=False, indent=2)
print(len(raw_items))
`;
  fs.writeFileSync(pyScriptPath, pyCode, 'utf-8');
  execFileSync('python', [pyScriptPath, PDF_DIR, TEMP_PAGES_DIR, OCR_CACHE_FILE], {
    stdio: 'inherit',
  });
  const outJsonPath = path.join(TEMP_PAGES_DIR, 'raw_extracted_items.json');
  return JSON.parse(fs.readFileSync(outJsonPath, 'utf-8'));
}

/**
 * Lokale fallback-parser mocht een tekstblok niet door een batch komen
 */
function parseItemLocally(item) {
  const lines = item.leftLines.map((l) =>
    l
      .replace(/^1\.1\s+/, 'U ')
      .replace(/^IJ\s+/, 'U ')
      .replace(/^li\s+/, 'U ')
      .replace(/\b0f\b/g, 'of')
      .replace(/\blk\b/g, 'Ik')
      .replace(/BEDRUF/g, 'BEDRIJF')
      .replace(/LUKT ME/g, 'LIJKT ME')
  );
  const titel = lines[0] || 'Spreekopdracht';
  const bodyLines = lines.slice(1);

  const taskLineRegex =
    /^(Vertel|Geef|Leg|Overtuig|Wat |Hoe |Welke|Waarom|Luister|U hoort|U krijgt|Gebruik|Noem|Kies|Vraag|Bedenk|Beschrijf|Reageer|Maak|Zeg|Doe |U praat)/i;

  const situatieLines = [];
  const vraagLines = [];
  let inVraag = false;

  for (const line of bodyLines) {
    if (line.toLowerCase().startsWith('kijk naar')) {
      situatieLines.push(line);
      continue;
    }
    if (!inVraag && taskLineRegex.test(line)) {
      inVraag = true;
    }
    if (inVraag) {
      vraagLines.push(line);
    } else {
      situatieLines.push(line);
    }
  }

  const fullText = lines.join(' ');
  const isDeel2 =
    item.defaultDeel === 'Deel 2 (Lang)' ||
    fullText.toLowerCase().includes('voor te bereiden') ||
    fullText.toLowerCase().includes('twee redenen') ||
    fullText.toLowerCase().includes('alle plaatjes');

  const deel = isDeel2 ? 'Deel 2 (Lang)' : 'Deel 1 (Kort)';
  const gesprekspartner =
    item.greenCapsLines
      .join(' ')
      .replace(/BEDRUF/g, 'BEDRIJF')
      .replace(/MUN/g, 'MIJN')
      .replace(/LUKT ME/g, 'LIJKT ME')
      .trim() || 'Kunt u daar iets meer over vertellen?';
  const voorbeeld =
    item.greenNormalLines
      .join(' ')
      .replace(/\blk\b/g, 'Ik')
      .trim() || '';

  return {
    titel,
    deel,
    situatie: situatieLines.join(' ') || fullText,
    gesprekspartner_vraag: gesprekspartner,
    vraag: vraagLines.join(' ') || bodyLines[bodyLines.length - 1] || '',
    voorbereidingstijd_sec: isDeel2 ? 15 : 5,
    spreektijd_sec: isDeel2 ? 30 : 20,
    voorbeeldantwoord: voorbeeld,
  };
}

const BATCH_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          index: { type: Type.INTEGER },
          titel: { type: Type.STRING },
          deel: { type: Type.STRING },
          situatie: { type: Type.STRING },
          gesprekspartner_vraag: { type: Type.STRING },
          vraag: { type: Type.STRING },
          voorbereidingstijd_sec: { type: Type.INTEGER },
          spreektijd_sec: { type: Type.INTEGER },
          voorbeeldantwoord: { type: Type.STRING },
        },
        required: [
          'index',
          'titel',
          'deel',
          'situatie',
          'gesprekspartner_vraag',
          'vraag',
          'voorbereidingstijd_sec',
          'spreektijd_sec',
          'voorbeeldantwoord',
        ],
      },
    },
  },
  required: ['items'],
};

let currentModelIdx = 0;

async function structureBatchWithGemini(batchItems) {
  const payload = batchItems.map((it, idx) => ({
    index: idx,
    defaultDeel: it.defaultDeel,
    leftLines: it.leftLines,
    greenCapsLines: it.greenCapsLines,
    greenNormalLines: it.greenNormalLines,
  }));

  const prompt = `Je krijgt een JSON-lijst van ruwe geëxtraheerde NT2 Staatsexamen Spreken B1 opdrachten.
Corrigeer eventuele kleine OCR-typfoutjes (zoals '0f' -> 'of', 'lk' -> 'Ik', 'IJ' -> 'U', 'BEDRUF' -> 'BEDRIJF', 'MUN' -> 'MIJN', 'LUKT ME' -> 'LIJKT ME') en zet elk item om naar het gestructureerde formaat:
- index: de originele index uit de input.
- titel: De korte titel van de opdracht (meestal de eerste regel van leftLines, gecorrigeerd op spelfouten).
- deel: 'Deel 1 (Kort)' of 'Deel 2 (Lang)' (Deel 2 als defaultDeel 'Deel 2 (Lang)' is, of als 'voor te bereiden', 'twee redenen' of 3-stappen plaatjes worden genoemd, anders 'Deel 1 (Kort)').
- situatie: De context/situatie-zinnen voor de kandidaat (inclusief 'Kijk naar het plaatje/de plaatjes.' indien aanwezig).
- gesprekspartner_vraag: De vraag uit greenCapsLines (in normale Nederlandse hoofd-/kleine letters). Als greenCapsLines leeg is, bedenk een passende, natuurlijke korte vraag die de gesprekspartner op het examen stelt bij deze situatie.
- vraag: De eigenlijke opdracht/taak voor de kandidaat (bijv. 'Vertel uw collega... U hoort eerst uw collega.').
- voorbereidingstijd_sec: 5 voor Deel 1, 15 voor Deel 2.
- spreektijd_sec: 20 voor Deel 1, 30 voor Deel 2.
- voorbeeldantwoord: Het voorbeeldantwoord uit greenNormalLines. Als greenNormalLines leeg is, schrijf zelf een kort, natuurlijk B1-voorbeeldantwoord dat past bij de opdracht.

Input JSON:
${JSON.stringify(payload)}`;

  for (let tries = 0; tries < GEMINI_MODELS.length; tries++) {
    const modelName = GEMINI_MODELS[currentModelIdx % GEMINI_MODELS.length];
    currentModelIdx++;
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: BATCH_SCHEMA,
          temperature: 0.1,
        },
      });
      const parsed = JSON.parse(response.text);
      if (parsed && Array.isArray(parsed.items)) {
        return { modelName, items: parsed.items };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`  [Model ${modelName} overgeslagen]: ${msg.slice(0, 90)}...`);
      await sleep(800);
    }
  }
  return null;
}

async function main() {
  console.log('1. Ruwe opdrachten en illustratie-posities extraheren uit alle PDF-pagina\'s...');
  const rawItems = extractRawBlocksAndCropBoxes();
  console.log(` -> ${rawItems.length} ruwe opdrachten gevonden over alle 5 PDF-bestanden.`);

  // Dedupliceer eerst op voorlopige titel zodat we geen dubbele opdrachten naar Gemini sturen
  const uniqueRawItems = [];
  const seenPrelimTitles = new Set();

  for (const item of rawItems) {
    const firstLine = (item.leftLines[0] || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (!firstLine || firstLine.includes('voorbeeld') || firstLine.length < 3) {
      continue;
    }
    if (seenPrelimTitles.has(firstLine)) {
      continue;
    }
    seenPrelimTitles.add(firstLine);
    uniqueRawItems.push(item);
  }

  console.log(` -> ${uniqueRawItems.length} unieke kandidaat-opdrachten na eerste ontdubbeling.`);

  let batchCache = {};
  if (fs.existsSync(GEMINI_BATCH_CACHE)) {
    try {
      batchCache = JSON.parse(fs.readFileSync(GEMINI_BATCH_CACHE, 'utf-8'));
    } catch {
      batchCache = {};
    }
  }

  const BATCH_SIZE = 20;
  const structuredResults = new Array(uniqueRawItems.length);

  for (let start = 0; start < uniqueRawItems.length; start += BATCH_SIZE) {
    const batch = uniqueRawItems.slice(start, start + BATCH_SIZE);
    const batchKey = `batch_${start}_${start + batch.length}`;

    if (batchCache[batchKey] && batchCache[batchKey].length === batch.length) {
      for (let i = 0; i < batch.length; i++) {
        structuredResults[start + i] = batchCache[batchKey][i];
      }
      console.log(`  Batch ${batchKey} geladen uit cache.`);
      continue;
    }

    console.log(
      `  Analyseren met Gemini: opdrachten ${start + 1} t/m ${start + batch.length} van ${uniqueRawItems.length}...`
    );
    const res = await structureBatchWithGemini(batch);
    const outBatch = [];

    for (let i = 0; i < batch.length; i++) {
      const fromGemini = res?.items?.find((x) => x.index === i);
      const fallback = parseItemLocally(batch[i]);
      outBatch.push(fromGemini || fallback);
      structuredResults[start + i] = fromGemini || fallback;
    }

    if (res) {
      console.log(`   -> Succesvol verwerkt via ${res.modelName}`);
      batchCache[batchKey] = outBatch;
      fs.writeFileSync(GEMINI_BATCH_CACHE, JSON.stringify(batchCache, null, 2), 'utf-8');
    } else {
      console.log(`   -> Verwerkt met lokale OCR-structurering.`);
    }
    await sleep(1200);
  }

  console.log('\n3. Afbeeldingen uitsnijden met sharp en opdrachten.json opbouwen...');

  // Maak public/images schoon voordat we de nieuwe afbeeldingen wegschrijven
  for (const oldFile of fs.readdirSync(IMAGES_DIR)) {
    if (oldFile.endsWith('.png') || oldFile.endsWith('.jpg')) {
      fs.unlinkSync(path.join(IMAGES_DIR, oldFile));
    }
  }

  const alleOpdrachten = [];
  const gezieneTitels = new Set();
  let huidigeId = 1;
  let aantalMetPlaatje = 0;

  for (let i = 0; i < uniqueRawItems.length; i++) {
    const raw = uniqueRawItems[i];
    const struct = structuredResults[i] || parseItemLocally(raw);

    const cleanTitleKey = (struct.titel || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

    if (
      !cleanTitleKey ||
      cleanTitleKey.includes('voorbeeld') ||
      gezieneTitels.has(cleanTitleKey)
    ) {
      continue;
    }
    gezieneTitels.add(cleanTitleKey);

    const afbeeldingenLijst = [];
    if (raw.cropBox && raw.cropBox.length === 4) {
      const [xmin, ymin, xmax, ymax] = raw.cropBox;
      const meta = await sharp(raw.imagePath).metadata();
      const imgW = meta.width || 2000;
      const imgH = meta.height || 2000;

      const left = Math.max(0, Math.min(imgW - 10, xmin));
      const top = Math.max(0, Math.min(imgH - 10, ymin));
      const width = Math.min(imgW - left, xmax - left);
      const height = Math.min(imgH - top, ymax - top);

      if (width > 35 && height > 35) {
        const imgFileName = `${raw.shortName}_p${raw.pageNumber}_id${huidigeId}.png`;
        const outImgPath = path.join(IMAGES_DIR, imgFileName);
        await sharp(raw.imagePath)
          .extract({ left, top, width, height })
          .png()
          .toFile(outImgPath);
        afbeeldingenLijst.push(`/images/${imgFileName}`);
        aantalMetPlaatje++;
      }
    }

    const deelNormalized =
      struct.deel && struct.deel.includes('2') ? 'Deel 2 (Lang)' : 'Deel 1 (Kort)';

    alleOpdrachten.push({
      id: huidigeId,
      bron: `${raw.fileName} (p. ${raw.pageNumber})`,
      titel: struct.titel.trim(),
      deel: deelNormalized,
      situatie: struct.situatie.trim(),
      gesprekspartner_vraag: struct.gesprekspartner_vraag.trim(),
      vraag: struct.vraag.trim(),
      voorbereidingstijd_sec:
        struct.voorbereidingstijd_sec || (deelNormalized === 'Deel 2 (Lang)' ? 15 : 5),
      spreektijd_sec:
        struct.spreektijd_sec || (deelNormalized === 'Deel 2 (Lang)' ? 30 : 20),
      afbeeldingen: afbeeldingenLijst,
      voorbeeldantwoord: struct.voorbeeldantwoord.trim(),
    });
    huidigeId++;
  }

  fs.writeFileSync(OUTPUT_JSON, JSON.stringify(alleOpdrachten, null, 2), 'utf-8');
  console.log(
    `\nKlaar! In totaal ${alleOpdrachten.length} unieke opdrachten (${aantalMetPlaatje} met uitgesneden illustratie) opgeslagen in ${OUTPUT_JSON}.`
  );
}

main().catch((err) => {
  console.error('Fout tijdens uitvoeren:', err);
  process.exit(1);
});
