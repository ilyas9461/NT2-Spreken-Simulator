import { AfgelegdExamen, BeoordelingResultaat, OefenPoging, Opdracht } from '../types';
import { blobToBase64 } from './blobEncoding';

export async function fetchGeminiStatus(): Promise<boolean> {
  const res = await fetch('/api/gemini/status');
  if (!res.ok) {
    throw new Error('Kon Gemini-configuratie niet bij de backend ophalen.');
  }
  const data: unknown = await res.json();
  if (
    !data ||
    typeof data !== 'object' ||
    !('configured' in data) ||
    typeof data.configured !== 'boolean'
  ) {
    throw new Error('De backend gaf een ongeldige Gemini-configuratie terug.');
  }
  return data.configured;
}

export async function fetchAllProgress(): Promise<OefenPoging[]> {
  try {
    const res = await fetch('/api/progress');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.resultaten) ? data.resultaten : [];
  } catch {
    return [];
  }
}

export async function saveRecordingToBackend(params: {
  pogingId?: string;
  opdracht: Opdracht;
  categorie: string;
  audioBlob: Blob;
  beoordeling?: BeoordelingResultaat | null;
}): Promise<OefenPoging | null> {
  try {
    const audioBase64 = await blobToBase64(params.audioBlob);
    const mimeType = params.audioBlob.type
      ? params.audioBlob.type.split(';')[0]
      : 'audio/webm';

    const res = await fetch('/api/recordings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pogingId: params.pogingId,
        opdrachtId: params.opdracht.id,
        opdrachtTitel: params.opdracht.titel,
        categorie: params.categorie,
        deel: params.opdracht.deel,
        datum: new Date().toLocaleString('nl-NL'),
        audioBase64,
        mimeType,
        beoordeling: params.beoordeling ?? null,
      }),
    });

    if (!res.ok) return null;
    const data = await res.json();
    return data.poging || null;
  } catch {
    return null;
  }
}

export async function updateEvaluationOnBackend(params: {
  pogingId: string;
  opdracht: Opdracht;
  categorie: string;
  audioPad?: string;
  beoordeling: BeoordelingResultaat;
}): Promise<OefenPoging | null> {
  try {
    const res = await fetch(`/api/progress/${encodeURIComponent(params.pogingId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        opdrachtId: params.opdracht.id,
        opdrachtTitel: params.opdracht.titel,
        categorie: params.categorie,
        deel: params.opdracht.deel,
        audioPad: params.audioPad,
        beoordeling: params.beoordeling,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.poging || null;
  } catch {
    return null;
  }
}

export async function deleteAttemptFromBackend(pogingId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/progress/${encodeURIComponent(pogingId)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function saveOpdrachtenToBackend(opdrachten: Opdracht[]): Promise<void> {
  try {
    await fetch('/api/opdrachten', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ opdrachten }),
    });
  } catch {
    // ignore if offline
  }
}

export async function fetchAllExams(): Promise<AfgelegdExamen[]> {
  try {
    const res = await fetch('/api/exams');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.examens) ? data.examens : [];
  } catch {
    return [];
  }
}

export async function saveExamToBackend(examen: AfgelegdExamen): Promise<AfgelegdExamen | null> {
  try {
    const res = await fetch('/api/exams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ examen }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.examen || null;
  } catch {
    return null;
  }
}

export async function deleteExamFromBackend(examenId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/exams/${encodeURIComponent(examenId)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}
