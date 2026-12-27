import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import type { Opdracht } from '../src/types';
import { evaluateSpeakingAudio, isGeminiQuotaError } from './geminiEvaluator';

const PROJECT_ROOT = path.resolve(process.env.NT2_APP_ROOT || process.cwd());
const RECORDINGS_DIR = path.resolve(
  process.env.NT2_RECORDINGS_DIR || path.join(PROJECT_ROOT, 'server', 'recordings')
);
const DATA_DIR = path.resolve(
  process.env.NT2_DATA_DIR || path.join(PROJECT_ROOT, 'server', 'data')
);
const RESULTATEN_FILE = path.join(DATA_DIR, 'resultaten.json');
const EXAMENS_FILE = path.join(DATA_DIR, 'examens.json');
const DEFAULT_OPDRACHTEN_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'opdrachten.json');
const OPDRACHTEN_FILE = path.resolve(
  process.env.NT2_OPDRACHTEN_FILE || DEFAULT_OPDRACHTEN_FILE
);
const MAX_GEMINI_AUDIO_BASE64_LENGTH = 10 * 1024 * 1024;

fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.dirname(OPDRACHTEN_FILE), { recursive: true });
if (!fs.existsSync(RESULTATEN_FILE)) {
  fs.writeFileSync(RESULTATEN_FILE, '[]', 'utf-8');
}
if (!fs.existsSync(EXAMENS_FILE)) {
  fs.writeFileSync(EXAMENS_FILE, '[]', 'utf-8');
}
if (!fs.existsSync(OPDRACHTEN_FILE)) {
  if (!fs.existsSync(DEFAULT_OPDRACHTEN_FILE)) {
    throw new Error(`Opdrachtenbestand ontbreekt: ${DEFAULT_OPDRACHTEN_FILE}`);
  }
  fs.copyFileSync(DEFAULT_OPDRACHTEN_FILE, OPDRACHTEN_FILE);
}

function readResultaten(): any[] {
  try {
    if (!fs.existsSync(RESULTATEN_FILE)) return [];
    const raw = fs.readFileSync(RESULTATEN_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeResultaten(list: any[]): void {
  fs.writeFileSync(RESULTATEN_FILE, JSON.stringify(list, null, 2), 'utf-8');
}

function readExamens(): any[] {
  try {
    if (!fs.existsSync(EXAMENS_FILE)) return [];
    const raw = fs.readFileSync(EXAMENS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeExamens(list: any[]): void {
  fs.writeFileSync(EXAMENS_FILE, JSON.stringify(list, null, 2), 'utf-8');
}

function formatDateTag(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${yyyy}${mm}${dd}_${hh}${min}${ss}`;
}

function readJsonBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const bodyStr = Buffer.concat(chunks).toString('utf-8');
        resolve(bodyStr ? JSON.parse(bodyStr) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, statusCode: number, data: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function isOpdracht(value: unknown): value is Opdracht {
  if (!value || typeof value !== 'object') return false;
  const opdracht = value as Record<string, unknown>;
  return (
    typeof opdracht.id === 'number' &&
    typeof opdracht.titel === 'string' &&
    typeof opdracht.deel === 'string' &&
    typeof opdracht.situatie === 'string' &&
    typeof opdracht.gesprekspartner_vraag === 'string' &&
    typeof opdracht.vraag === 'string' &&
    typeof opdracht.voorbeeldantwoord === 'string'
  );
}

export async function handleBackendRequest(
  req: IncomingMessage,
  res: ServerResponse,
  next?: () => void,
  geminiApiKey?: string
): Promise<boolean> {
  const url = req.url || '';
  const pathname = url.split('?')[0];

  if (req.method === 'GET' && pathname === '/api/gemini/status') {
    sendJson(res, 200, { configured: Boolean(geminiApiKey?.trim()) });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/gemini/evaluate') {
    if (!geminiApiKey?.trim()) {
      sendJson(res, 503, {
        error: 'Gemini is niet geconfigureerd. Stel GEMINI_API_KEY in op de server en herstart de app.',
      });
      return true;
    }

    try {
      const body = await readJsonBody(req);
      if (
        typeof body.audioBase64 !== 'string' ||
        body.audioBase64.length === 0 ||
        body.audioBase64.length > MAX_GEMINI_AUDIO_BASE64_LENGTH ||
        typeof body.mimeType !== 'string' ||
        !body.mimeType.startsWith('audio/') ||
        !isOpdracht(body.opdracht)
      ) {
        sendJson(res, 400, { error: 'Ongeldige audio- of opdrachtgegevens.' });
        return true;
      }

      const beoordeling = await evaluateSpeakingAudio({
        apiKey: geminiApiKey,
        modelName: typeof body.modelName === 'string' ? body.modelName : undefined,
        opdracht: body.opdracht,
        audioBase64: body.audioBase64,
        mimeType: body.mimeType,
      });
      sendJson(res, 200, { beoordeling });
    } catch (err) {
      if (isGeminiQuotaError(err)) {
        sendJson(res, 429, {
          error: err.message,
          retryDelaySeconds: err.retryDelaySeconds,
        });
        return true;
      }
      console.error('Gemini-evaluatie mislukt:', err);
      sendJson(res, 502, { error: 'Gemini kon de opname niet beoordelen. Controleer de sleutel en serverlog.' });
    }
    return true;
  }

  // 1. Serveer audiobestanden uit server/recordings/ via /recordings/<bestandsnaam>
  if (req.method === 'GET' && pathname.startsWith('/recordings/')) {
    const fileName = path.basename(decodeURIComponent(pathname.replace('/recordings/', '')));
    const filePath = path.join(RECORDINGS_DIR, fileName);

    if (!fs.existsSync(filePath)) {
      res.statusCode = 404;
      res.end('Audio recording not found');
      return true;
    }

    const ext = path.extname(fileName).toLowerCase();
    const mimeType =
      ext === '.mp3'
        ? 'audio/mpeg'
        : ext === '.mp4' || ext === '.m4a'
        ? 'audio/mp4'
        : ext === '.wav'
        ? 'audio/wav'
        : 'audio/webm';

    const stat = fs.statSync(filePath);
    res.writeHead(200, {
      'Content-Type': mimeType,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000',
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
  }

  // 2. GET /api/progress -> haal alleen de laatste beoordeelde opname per opdracht op
  if (req.method === 'GET' && pathname === '/api/progress') {
    const rawResultaten = readResultaten();
    const seenOpdrachten = new Set<number>();
    const uniekeBeoordeelde: any[] = [];
    for (const r of rawResultaten) {
      if (!r || !r.beoordeling) continue;
      const opdrId = Number(r.opdrachtId);
      if (seenOpdrachten.has(opdrId)) continue;
      seenOpdrachten.add(opdrId);
      if (r.beoordeling.criteria) {
        const c = r.beoordeling.criteria;
        const sum20 =
          Number(c.inhoudEnTaakuitvoering?.score || 0) +
          Number(c.grammaticaEnZinsbouw?.score || 0) +
          Number(c.woordenschat?.score || 0) +
          Number(c.uitspraakEnVloeiendheid?.score || 0);
        if (sum20 > 0) {
          r.beoordeling.totaalScore = Math.round((sum20 / 2) * 10) / 10;
        }
      }
      uniekeBeoordeelde.push(r);
    }
    if (uniekeBeoordeelde.length !== rawResultaten.length) {
      writeResultaten(uniekeBeoordeelde);
    }
    sendJson(res, 200, { resultaten: uniekeBeoordeelde });
    return true;
  }

  // 3. POST /api/recordings -> sla audio-opname pas NA AI-beoordeling op in server/recordings/ en bewaar alleen de laatste poging per opdracht
  if (req.method === 'POST' && pathname === '/api/recordings') {
    try {
      const body = await readJsonBody(req);
      const {
        pogingId,
        opdrachtId,
        opdrachtTitel,
        categorie,
        deel,
        datum,
        audioBase64,
        mimeType = 'audio/webm',
        beoordeling = null,
      } = body;

      if (!opdrachtId) {
        sendJson(res, 400, { error: 'opdrachtId is verplicht' });
        return true;
      }

      if (!beoordeling) {
        sendJson(res, 400, {
          error: 'Opname wordt alleen opgeslagen nadat de AI-beoordeling gereed is.',
        });
        return true;
      }

      const id = pogingId || `${Date.now()}`;
      const numOpdrachtId = Number(opdrachtId);
      const resultaten = readResultaten();

      // Verwijder eventuele eerdere opname(s) van dezelfde opdracht zodat alleen de laatste bewaard blijft
      const oudeItems = resultaten.filter((r) => Number(r.opdrachtId) === numOpdrachtId);
      for (const oud of oudeItems) {
        if (oud?.audioPad) {
          const oldFileName = path.basename(oud.audioPad);
          const oldFilePath = path.join(RECORDINGS_DIR, oldFileName);
          if (fs.existsSync(oldFilePath)) {
            try {
              fs.unlinkSync(oldFilePath);
            } catch {
              // ignore
            }
          }
        }
      }

      const overigeResultaten = resultaten.filter(
        (r) => Number(r.opdrachtId) !== numOpdrachtId && r.beoordeling
      );

      let audioPad: string | undefined;

      if (audioBase64 && typeof audioBase64 === 'string') {
        const cleanBase64 = audioBase64.includes(',')
          ? audioBase64.split(',')[1]
          : audioBase64;
        const ext = mimeType.includes('mp3') || mimeType.includes('mpeg')
          ? 'mp3'
          : mimeType.includes('mp4')
          ? 'mp4'
          : 'webm';
        const fileName = `opdracht_${numOpdrachtId}_${formatDateTag()}.${ext}`;
        const filePath = path.join(RECORDINGS_DIR, fileName);
        fs.writeFileSync(filePath, Buffer.from(cleanBase64, 'base64'));
        audioPad = `/recordings/${fileName}`;
      }

      const record = {
        id,
        opdrachtId: numOpdrachtId,
        opdrachtTitel: opdrachtTitel || `Opdracht #${numOpdrachtId}`,
        categorie: categorie || '',
        deel: deel || '',
        datum: datum || new Date().toLocaleString('nl-NL'),
        audioPad,
        beoordeling,
      };

      overigeResultaten.unshift(record);
      writeResultaten(overigeResultaten);
      sendJson(res, 200, { poging: record });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Fout bij opslaan van opname',
      });
    }
    return true;
  }

  // 4. PUT /api/progress/:id -> update het AI-beoordelingsresultaat van een bestaande opname
  if (req.method === 'PUT' && pathname.startsWith('/api/progress/')) {
    try {
      const id = decodeURIComponent(pathname.replace('/api/progress/', ''));
      const body = await readJsonBody(req);
      const resultaten = readResultaten();
      const idx = resultaten.findIndex((r) => r.id === id);

      if (idx === -1) {
        const newRecord = {
          id,
          opdrachtId: Number(body.opdrachtId || 1),
          opdrachtTitel: body.opdrachtTitel || '',
          categorie: body.categorie || '',
          deel: body.deel || '',
          datum: body.datum || new Date().toLocaleString('nl-NL'),
          audioPad: body.audioPad,
          beoordeling: body.beoordeling ?? null,
        };
        resultaten.unshift(newRecord);
        writeResultaten(resultaten);
        sendJson(res, 200, { poging: newRecord });
        return true;
      }

      resultaten[idx] = {
        ...resultaten[idx],
        ...body,
        id,
      };
      writeResultaten(resultaten);
      sendJson(res, 200, { poging: resultaten[idx] });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Fout bij bijwerken van resultaat',
      });
    }
    return true;
  }

  // 5. DELETE /api/progress/:id -> verwijder een poging + bijbehorend audiobestand
  if (req.method === 'DELETE' && pathname.startsWith('/api/progress/')) {
    try {
      const id = decodeURIComponent(pathname.replace('/api/progress/', ''));
      const resultaten = readResultaten();
      const target = resultaten.find((r) => r.id === id);

      if (target?.audioPad) {
        const fileName = path.basename(target.audioPad);
        const filePath = path.join(RECORDINGS_DIR, fileName);
        if (fs.existsSync(filePath)) {
          try {
            fs.unlinkSync(filePath);
          } catch {
            // ignore
          }
        }
      }

      const filtered = resultaten.filter((r) => r.id !== id);
      writeResultaten(filtered);
      sendJson(res, 200, { ok: true });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Fout bij verwijderen',
      });
    }
    return true;
  }

  // 6. POST /api/opdrachten -> sla aangepaste/nieuwe opdrachten direct op in src/data/opdrachten.json
  if (req.method === 'POST' && pathname === '/api/opdrachten') {
    try {
      const body = await readJsonBody(req);
      if (Array.isArray(body.opdrachten)) {
        fs.writeFileSync(OPDRACHTEN_FILE, JSON.stringify(body.opdrachten, null, 2), 'utf-8');
        sendJson(res, 200, { ok: true, count: body.opdrachten.length });
      } else {
        sendJson(res, 400, { error: 'opdrachten lijst ontbreekt' });
      }
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Kon opdrachten.json niet opslaan',
      });
    }
    return true;
  }

  // 7. GET /api/exams -> haal alle afgelegde examens op
  if (req.method === 'GET' && pathname === '/api/exams') {
    const examens = readExamens();
    sendJson(res, 200, { examens });
    return true;
  }

  // 8. POST /api/exams -> sla een volledig afgelegd examen van 16 vragen op
  if (req.method === 'POST' && pathname === '/api/exams') {
    try {
      const body = await readJsonBody(req);
      const { examen } = body;
      if (!examen || !examen.id) {
        sendJson(res, 400, { error: 'Ongeldig examen-object' });
        return true;
      }
      const examens = readExamens();
      const idx = examens.findIndex((e) => e.id === examen.id);
      if (idx >= 0) {
        examens[idx] = examen;
      } else {
        examens.unshift(examen);
      }
      writeExamens(examens);
      sendJson(res, 200, { examen });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Kon examen niet opslaan',
      });
    }
    return true;
  }

  // 9. DELETE /api/exams/:id -> verwijder een afgelegd examen
  if (req.method === 'DELETE' && pathname.startsWith('/api/exams/')) {
    try {
      const id = decodeURIComponent(pathname.replace('/api/exams/', ''));
      const examens = readExamens();
      const filtered = examens.filter((e) => e.id !== id);
      writeExamens(filtered);
      sendJson(res, 200, { ok: true });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Fout bij verwijderen van examen',
      });
    }
    return true;
  }

  if (next) next();
  return false;
}

export function nt2BackendPlugin(geminiApiKey?: string): Plugin {
  return {
    name: 'nt2-local-backend',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        handleBackendRequest(req, res, next, geminiApiKey);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        handleBackendRequest(req, res, next, geminiApiKey);
      });
    },
  };
}
