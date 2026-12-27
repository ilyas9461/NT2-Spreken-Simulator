import { BeoordelingResultaat, Opdracht } from '../types';
import { blobToBase64 } from './blobEncoding';
import { afrondenBeoordeling } from './beoordelingModel';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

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

export async function evaluateSpeakingAudio(params: {
  modelName?: string;
  opdracht: Opdracht;
  audioBlob: Blob;
}): Promise<BeoordelingResultaat> {
  const { modelName, opdracht, audioBlob } = params;
  const audioBase64 = await blobToBase64(audioBlob);
  const mimeType = audioBlob.type ? audioBlob.type.split(';')[0] : 'audio/webm';

  const response = await fetch('/api/gemini/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ modelName, opdracht, audioBase64, mimeType }),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error('De Gemini-backend gaf een ongeldig antwoord terug.');
  }

  if (!isRecord(payload)) {
    throw new Error('De Gemini-backend gaf een ongeldig antwoord terug.');
  }

  if (!response.ok) {
    const message = typeof payload.error === 'string'
      ? payload.error
      : 'Gemini kon de opname niet beoordelen.';
    if (response.status === 429) {
      throw new GeminiQuotaError(
        message,
        typeof payload.retryDelaySeconds === 'number' ? payload.retryDelaySeconds : undefined
      );
    }
    throw new Error(message);
  }

  if (!isRecord(payload.beoordeling)) {
    throw new Error('De Gemini-backend gaf geen beoordeling terug.');
  }

  return afrondenBeoordeling(payload.beoordeling, opdracht);
}
