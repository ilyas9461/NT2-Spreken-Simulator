import {
  GoogleGenerativeAI,
  SchemaType,
  type GenerationConfig,
  type ResponseSchema,
} from '@google/generative-ai';
import { BeoordelingResultaat, Opdracht } from '../src/types';
import { afrondenBeoordeling } from '../src/services/beoordelingModel';

const MODEL_REQUEST_TIMEOUT_MS = 45_000;

function withRequestTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      setTimeout(() => reject(new Error(`Gemini-reactietijdlimiet bereikt (${timeoutMs / 1000} seconden).`)), timeoutMs);
    }),
  ]);
}

// Onthoud tijdens de sessie welke modellen 404 teruggeven, zodat we niet telkens tijd verliezen aan een falende eerste poging.
const UNAVAILABLE_MODELS = new Set<string>();

export class GeminiQuotaError extends Error {
  retryDelaySeconds?: number;

  constructor(message: string, retryDelaySeconds?: number) {
    super(message);
    this.name = 'GeminiQuotaError';
    this.retryDelaySeconds = retryDelaySeconds;
  }
}

export function isGeminiQuotaError(error: unknown): error is GeminiQuotaError {
  return error instanceof GeminiQuotaError;
}

function getQuotaRetryDelay(message: string): number | undefined {
  const delayMatch = message.match(/retryDelay["':\s]*(\d+)s/i);
  if (delayMatch) return Number(delayMatch[1]);

  const retryMatch = message.match(/retry in ([0-9]+h)?([0-9]+m)?([0-9]+(?:\.[0-9]+)?s)/i);
  if (!retryMatch) return undefined;
  const hours = Number(retryMatch[1]?.replace('h', '') || 0);
  const minutes = Number(retryMatch[2]?.replace('m', '') || 0);
  const seconds = Number(retryMatch[3]?.replace('s', '') || 0);
  return Math.round(hours * 3600 + minutes * 60 + seconds);
}

const SCORE_BLOK_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    score: { type: SchemaType.NUMBER },
    toelichting: { type: SchemaType.STRING },
  },
  required: ['score', 'toelichting'],
};

const BASE_SCHEMA_PROPERTIES: Record<string, ResponseSchema> = {
  transcriptie: { type: SchemaType.STRING },
  preconditie: { type: SchemaType.NUMBER },
  preconditieToelichting: { type: SchemaType.STRING },
  aantalZinnen: { type: SchemaType.NUMBER },
  categorie1Fouten: {
    type: SchemaType.ARRAY,
    items: { type: SchemaType.STRING },
  },
  categorie2Fouten: {
    type: SchemaType.ARRAY,
    items: { type: SchemaType.STRING },
  },
  samenvatting: { type: SchemaType.STRING },
  inhoud: SCORE_BLOK_SCHEMA,
  woordEnZinsvorming: SCORE_BLOK_SCHEMA,
  uitspraak: SCORE_BLOK_SCHEMA,
  sterkePunten: {
    type: SchemaType.ARRAY,
    items: { type: SchemaType.STRING },
  },
  verbeterpunten: {
    type: SchemaType.ARRAY,
    items: { type: SchemaType.STRING },
  },
  verbeterdAntwoordB1: { type: SchemaType.STRING },
};

const DEEL1_RESPONSE_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    ...BASE_SCHEMA_PROPERTIES,
    woordkeus: SCORE_BLOK_SCHEMA,
  },
  required: [
    'transcriptie',
    'preconditie',
    'aantalZinnen',
    'categorie1Fouten',
    'categorie2Fouten',
    'samenvatting',
    'inhoud',
    'woordEnZinsvorming',
    'woordkeus',
    'uitspraak',
    'sterkePunten',
    'verbeterpunten',
    'verbeterdAntwoordB1',
  ],
};

const DEEL2_RESPONSE_SCHEMA: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    ...BASE_SCHEMA_PROPERTIES,
    woordenschat: SCORE_BLOK_SCHEMA,
    tempo: SCORE_BLOK_SCHEMA,
  },
  required: [
    'transcriptie',
    'preconditie',
    'aantalZinnen',
    'categorie1Fouten',
    'categorie2Fouten',
    'samenvatting',
    'inhoud',
    'woordEnZinsvorming',
    'woordenschat',
    'uitspraak',
    'tempo',
    'sterkePunten',
    'verbeterpunten',
    'verbeterdAntwoordB1',
  ],
};

function sanitizeAndParseJson(rawText: string, opdracht: Opdracht): BeoordelingResultaat {
  try {
    return afrondenBeoordeling(JSON.parse(rawText), opdracht);
  } catch {
    // Ga verder met opschonen
  }

  const firstBrace = rawText.indexOf('{');
  const lastBrace = rawText.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Geen geldig JSON-object gevonden in antwoord');
  }

  let cleaned = rawText.slice(firstBrace, lastBrace + 1);
  cleaned = cleaned
    .replace(/[\u201C\u201D\u201E\u201F\u2033\u2036]/g, '"')
    .replace(/:\s*\)\s*"/g, ': "')
    .replace(/,\s*\}/g, '}')
    .replace(/,\s*\]/g, ']');

  return afrondenBeoordeling(JSON.parse(cleaned), opdracht);
}

export async function evaluateSpeakingAudio(params: {
  apiKey: string;
  modelName?: string;
  opdracht: Opdracht;
  audioBase64: string;
  mimeType: string;
}): Promise<BeoordelingResultaat> {
  const { apiKey, modelName = 'gemini-3.6-flash', opdracht, audioBase64, mimeType } = params;

  if (!apiKey.trim()) {
    throw new Error(
      'Geen Gemini API-sleutel ingesteld. Klik rechtsboven op "Instellingen" om uw API-sleutel in te voeren.'
    );
  }

  const normalizedModel =
    modelName === 'gemini-2.5-flash' ||
    modelName === 'gemini-2.0-flash' ||
    modelName === 'gemini-3.8-pro' ||
    modelName === 'gemini-2.5-pro'
      ? 'gemini-3.6-flash'
      : modelName;

  const genAI = new GoogleGenerativeAI(apiKey.trim());

  const isDeel2Opdracht = opdracht.deel.includes('2');

  const systemPrompt = `Examinator Staatsexamen NT2 Spreken I (B1 - CvTE).
1. Transcribeer letterlijk wat de kandidaat zegt in "transcriptie".
2. "preconditie": 1 bij een verstaanbare Nederlandse poging binnen de opdrachtcontext (wees coulant). 0 alleen bij stilte, niet-Nederlands of compleet buiten de opdracht (licht toe in "preconditieToelichting"). OOK bij preconditie=0 MOET je de overige taalaspecten wel gewoon inhoudelijk beoordelen voor oefenfeedback.
3. Tel "aantalZinnen" en noteer grammaticale fouten kort ("'fout' -> 'goed'"):
   - "categorie1Fouten" (klein, weegt licht): lidwoord (de/het), bijv.nw.-buiging (mooie huis), meervoud, verkleinwoord.
   - "categorie2Fouten" (groot, weegt zwaarder): woordvolgorde/inversie/bijzin, werkwoordvervoeging/-tijd, voltooid deelwoord, weglaten onderwerp/voornaamwoord.
${
  isDeel2Opdracht
    ? `4. DEEL 2 SCORES (integers, max 13 pt, voldoende vanaf 8 pt):
   - "inhoud" (0-3): alle gevraagde onderdelen/plaatjes & taalhandeling. Andere plaatjes-interpretatie of geldigheid argument NIET fout rekenen. Alleen voorlezen = max 1.
   - "woordEnZinsvorming" (0-3):
     * Bij aantalZinnen >= 3: 3 pt = max 1 cat1-fout (0 cat2); 2 pt = enkele cat1 en/of max 1 cat2-fout; 1 pt = veel cat1 of >=2 cat2-fouten; 0 pt = onbegrijpelijk.
     * Bij aantalZinnen <= 2: 3 pt = max 1 cat1 (0 cat2); 2 pt = enkele cat1 (0 cat2); 1 pt = veel cat1 of >=1 cat2; 0 pt = erg veel fouten.
   - "woordenschat" (0-3): 3=ruim, 2=passend B1, 1=beperkt/zoekend, 0=nauwelijks.
   - "uitspraak" (0-3): 3=goed, 2=redelijk (accent mag, kost geen moeite), 1=kost moeite, 0=slecht.
   - "tempo" (0-1): 1=voldoende (korte denkpauzes mogen), 0=te traag/lange stiltes.`
    : `4. DEEL 1 SCORES (integers, max 3 pt, voldoende vanaf 2 pt):
   - "inhoud" (0-1): 1=gevraagde reactie gegeven (1-2 zinnen genoeg), 0=essentieel deel mist of alleen voorgelezen.
   - "woordEnZinsvorming" (0-1): 1=hooguit 1 kleine cat1-fout (0 cat2), 0=meer fouten of een cat2-fout.
   - "woordkeus" (0-1): 1=passende woorden, 0=verkeerd/te vaag ("dat spul").
   - "uitspraak" (0-3, informatief): verstaanbaarheid en klemtoon.`
}

OPDRACHT:
- Titel: ${opdracht.titel} (${opdracht.deel})
- Situatie: ${opdracht.situatie}
- Gesprekspartner: "${opdracht.gesprekspartner_vraag}"
- Taak: "${opdracht.vraag}"
- Voorbeeldantwoord: "${opdracht.voorbeeldantwoord}"

Houd elke toelichting kort (1 zin met voorbeeld uit de spraak), geef max 2 sterkePunten, max 2 verbeterpunten en een natuurlijk verbeterdAntwoordB1.`;

  const liteFallback =
    normalizedModel === 'gemini-3.5-flash-lite'
      ? 'gemini-3.6-flash'
      : 'gemini-3.5-flash-lite';

  const allCandidates = Array.from(
    new Set([normalizedModel, liteFallback])
  );
  const candidateModels = allCandidates
    .filter((m) => !UNAVAILABLE_MODELS.has(m))
    .slice(0, 2);
  if (candidateModels.length === 0) {
    candidateModels.push('gemini-3.6-flash');
  }

  const activeSchema = isDeel2Opdracht ? DEEL2_RESPONSE_SCHEMA : DEEL1_RESPONSE_SCHEMA;

  const baseGenConfig: GenerationConfig = {
    responseMimeType: 'application/json',
    responseSchema: activeSchema,
    temperature: 0.1,
  };

  let lastError: unknown;

  for (const [modelIndex, candidate] of candidateModels.entries()) {
    const attempts = 1;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const candidateModel = genAI.getGenerativeModel({
          model: candidate,
          generationConfig: baseGenConfig,
        });
        const result = await withRequestTimeout(
          candidateModel.generateContent([
            { text: systemPrompt },
            { inlineData: { mimeType, data: audioBase64 } },
          ]),
          MODEL_REQUEST_TIMEOUT_MS
        );
        return sanitizeAndParseJson(result.response.text(), opdracht);
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);

        if (msg.includes('429') || msg.toLowerCase().includes('quota exceeded')) {
          const retryDelaySeconds = getQuotaRetryDelay(msg);
          throw new GeminiQuotaError(
            'Het dagelijkse Gemini-quotalimiet is bereikt.',
            retryDelaySeconds
          );
        }
        if (msg.includes('404')) {
          UNAVAILABLE_MODELS.add(candidate);
          break;
        }
        if (
          msg.includes('400') ||
          msg.includes('JSON') ||
          err instanceof SyntaxError
        ) {
          // Als het gekozen model 400 geeft en er nog een fallback-model is, probeer het volgende model
          if (modelIndex < candidateModels.length - 1) {
            break;
          }
          throw err;
        }
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Gemini kon de opname niet beoordelen.');
}
