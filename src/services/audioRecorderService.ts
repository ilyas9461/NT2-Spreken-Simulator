/**
 * Professionele Web Audio API spraak-voorversterker & filterketen voor NT2 Spreken opnames.
 *
 * Wat deze keten doet om de opname kristalhelder te maken:
 * 1. Browser constraints: echoCancellation, no noiseSuppression/autoGainControl, 48kHz sampleRate.
 * 2. High-pass filter (85 Hz): Verwijdert lage brom, pop-geluiden en achtergrondgerommel.
 * 3. Low-pass filter (8500 Hz): Verwijdert hoge digitale sis/ruis boven het menselijke spraakspectrum.
 * 4. Presence / Clarity EQ (+3.5 dB rond 2800 Hz): Maakt Nederlandse medeklinkers (s, t, k, p, g, sch)
 *    extra scherp en duidelijk verstaanbaar voor zowel jezelf als de Gemini AI-examinator.
 * 5. DynamicsCompressor + Make-up Gain: Versterkt de stem na compressie zonder browser-AGC.
 */

export interface EnhancedAudioSession {
  rawStream: MediaStream;
  processedStream: MediaStream;
  audioContext: AudioContext;
  analyser: AnalyserNode;
  cleanup: () => void;
}

export async function createEnhancedVoiceRecordingSession(): Promise<EnhancedAudioSession> {
  const rawStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
      sampleRate: 48000,
    },
  });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioContext = new AudioCtx({ sampleRate: 48000 });

  if (audioContext.state === 'suspended') {
    await audioContext.resume().catch(() => {});
  }

  const source = audioContext.createMediaStreamSource(rawStream);

  // 1. High-pass filter: filtert doffe brom en tafel-/adem-plopjes onder 85 Hz weg
  const highPass = audioContext.createBiquadFilter();
  highPass.type = 'highpass';
  highPass.frequency.setValueAtTime(85, audioContext.currentTime);
  highPass.Q.setValueAtTime(0.707, audioContext.currentTime);

  // 2. Presence boost (peaking EQ op 2800 Hz): verbetert spraakverstaanbaarheid en articulatie
  const presenceBoost = audioContext.createBiquadFilter();
  presenceBoost.type = 'peaking';
  presenceBoost.frequency.setValueAtTime(2800, audioContext.currentTime);
  presenceBoost.Q.setValueAtTime(1.0, audioContext.currentTime);
  presenceBoost.gain.setValueAtTime(3.5, audioContext.currentTime);

  // 3. Low-pass filter: haalt hoge ruis boven 8500 Hz weg
  const lowPass = audioContext.createBiquadFilter();
  lowPass.type = 'lowpass';
  lowPass.frequency.setValueAtTime(8500, audioContext.currentTime);
  lowPass.Q.setValueAtTime(0.707, audioContext.currentTime);

  // 4. Dynamics Compressor: trekt zachte stem omhoog en voorkomt vervorming bij harde klanken
  const compressor = audioContext.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-26, audioContext.currentTime);
  compressor.knee.setValueAtTime(18, audioContext.currentTime);
  compressor.ratio.setValueAtTime(3.5, audioContext.currentTime);
  compressor.attack.setValueAtTime(0.004, audioContext.currentTime);
  compressor.release.setValueAtTime(0.18, audioContext.currentTime);

  // 5. Make-up Gain: compenseert het lagere invoerniveau zonder browsermatige AGC
  const makeupGain = audioContext.createGain();
  makeupGain.gain.setValueAtTime(2.5, audioContext.currentTime);

  // 6. Analyser voor live volumemeter & Destination voor de MediaRecorder
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = 256;

  const destination = audioContext.createMediaStreamDestination();

  // Verbind de volledige audioketen:
  // Microfoon -> HighPass -> Presence EQ -> LowPass -> Compressor -> Gain -> Analyser & Recorder
  source.connect(highPass);
  highPass.connect(presenceBoost);
  presenceBoost.connect(lowPass);
  lowPass.connect(compressor);
  compressor.connect(makeupGain);
  makeupGain.connect(analyser);
  makeupGain.connect(destination);

  const cleanup = () => {
    try {
      rawStream.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    try {
      destination.stream.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    audioContext.close().catch(() => {});
  };

  return {
    rawStream,
    processedStream: destination.stream,
    audioContext,
    analyser,
    cleanup,
  };
}

export function createHighQualityMediaRecorder(stream: MediaStream): MediaRecorder {
  const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : MediaRecorder.isTypeSupported('audio/mp4')
    ? 'audio/mp4'
    : '';

  const recorderOptions: MediaRecorderOptions = {
    // 64 kbps is voldoende voor duidelijke Nederlandse spraak en verkort upload en verwerking
    audioBitsPerSecond: 64000,
  };
  if (preferredMime) {
    recorderOptions.mimeType = preferredMime;
  }

  return new MediaRecorder(stream, recorderOptions);
}
