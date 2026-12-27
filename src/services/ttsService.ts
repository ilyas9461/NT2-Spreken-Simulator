// Web Speech API (TTS) en Web Audio API (Examen-pieptoon)

let activeSpeechId = 0;
// Voorkom dat de browser de SpeechSynthesisUtterance voortijdig opruimt (garbage collection bug in Chrome/Edge)
let currentUtteranceRef: SpeechSynthesisUtterance | null = null;
let notificationAudioContext: AudioContext | null = null;

export function getDutchVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  const voices = window.speechSynthesis.getVoices();
  const nlVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('nl'));
  return nlVoices.length > 0 ? nlVoices : voices;
}

export function speakDutchText(
  text: string,
  options?: {
    voiceURI?: string;
    rate?: number;
    onEnd?: () => void;
    onError?: (err: unknown) => void;
  }
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options?.onEnd?.();
    return;
  }

  const speechId = ++activeSpeechId;
  window.speechSynthesis.cancel();

  let finished = false;
  const finishOnce = () => {
    if (finished || speechId !== activeSpeechId) return;
    finished = true;
    currentUtteranceRef = null;
    options?.onEnd?.();
  };

  // Kleine vertraging na cancel() zodat de geannuleerde utterance geen valse onerror/onend op de nieuwe utterance triggert
  window.setTimeout(() => {
    if (speechId !== activeSpeechId) return;

    const utterance = new SpeechSynthesisUtterance(text);
    currentUtteranceRef = utterance;
    utterance.lang = 'nl-NL';
    utterance.rate = options?.rate ?? 0.95;

    const voices = window.speechSynthesis.getVoices();
    if (options?.voiceURI) {
      const selected = voices.find((v) => v.voiceURI === options.voiceURI);
      if (selected) utterance.voice = selected;
    } else {
      const nlVoice =
        voices.find((v) => v.lang.toLowerCase() === 'nl-nl' && v.name.toLowerCase().includes('natural')) ||
        voices.find((v) => v.lang.toLowerCase() === 'nl-nl' && v.name.toLowerCase().includes('google')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('nl'));
      if (nlVoice) utterance.voice = nlVoice;
    }

    utterance.onend = () => {
      finishOnce();
    };

    utterance.onerror = (e) => {
      // Negeer 'canceled' of 'interrupted' events van speechSynthesis.cancel()
      const errType = (e as SpeechSynthesisErrorEvent)?.error;
      if (errType === 'canceled' || errType === 'interrupted') {
        return;
      }
      options?.onError?.(e);
      finishOnce();
    };

    window.speechSynthesis.speak(utterance);
  }, 60);
}

export function stopSpeaking(): void {
  activeSpeechId++;
  currentUtteranceRef = null;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

function getNotificationAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (notificationAudioContext && notificationAudioContext.state !== 'closed') {
    return notificationAudioContext;
  }

  const AudioContextConstructor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextConstructor) return null;

  notificationAudioContext = new AudioContextConstructor();
  return notificationAudioContext;
}

export function prepareAudioNotifications(): void {
  try {
    const ctx = getNotificationAudioContext();
    if (ctx?.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // Audio notifications are optional; they must not interrupt recording or evaluation.
  }
}

async function playBeepPattern(
  frequency: number,
  beepDurationsMs: number[],
  gapMs: number,
): Promise<void> {
  try {
    const ctx = getNotificationAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') await ctx.resume();

    let startTime = ctx.currentTime + 0.02;
    for (const beepDurationMs of beepDurationsMs) {
      const duration = Math.max(beepDurationMs, 40) / 1000;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(frequency, startTime);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(0.04, startTime + 0.008);
      gain.gain.setValueAtTime(0.04, startTime + duration * 0.75);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(startTime);
      oscillator.stop(startTime + duration);
      startTime += duration + gapMs / 1000;
    }

    const totalDurationMs =
      beepDurationsMs.reduce((total, duration) => total + Math.max(duration, 40), 0) +
      gapMs * Math.max(beepDurationsMs.length - 1, 0);
    await new Promise<void>((resolve) => window.setTimeout(resolve, totalDurationMs));
  } catch {
    // Audio notifications are optional; they must not interrupt recording or evaluation.
  }
}

/**
 * Speelt een korte, vaste pieptoon af voordat de opname start.
 */
export function playExamBeep(frequency = 880, durationMs = 230): Promise<void> {
  return playBeepPattern(frequency, [durationMs], 0);
}

/**
 * Speelt dezelfde pieptoon twee keer af wanneer de AI-beoordeling klaar is.
 */
export function playResultReadyChime(): Promise<void> {
  return playBeepPattern(880, [130, 130], 90);
}
