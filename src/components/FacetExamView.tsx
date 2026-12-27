import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  Volume2,
  HelpCircle,
  Play,
  Square,
  RotateCcw,
  Sparkles,
  Shuffle,
  CheckCircle2,
  Loader2,
  AlertCircle,
  X,
} from 'lucide-react';
import { BeoordelingResultaat, ExamStep, Opdracht } from '../types';
import { speakDutchText, stopSpeaking, playExamBeep } from '../services/ttsService';
import {
  createEnhancedVoiceRecordingSession,
  createHighQualityMediaRecorder,
  EnhancedAudioSession,
} from '../services/audioRecorderService';
import { BeoordelingModal } from './BeoordelingModal';
import { AfbeeldingModal } from './AfbeeldingModal';
import { vereisteCriteriaVoorDeel } from '../services/beoordelingModel';

export interface FacetNavSlot {
  type: 'info' | 'question';
  key: string;
  label?: string;
  questionIndex?: number; // 0-based index into questions array
  infoTitle?: string;
  infoContent?: React.ReactNode;
}

interface FacetExamViewProps {
  mode: 'echt-examen' | 'facet-oefenen';
  headerTitle: string;
  questions: Opdracht[];
  currentQuestionIndex: number;
  onSelectQuestionIndex: (idx: number) => void;
  completedQuestionIndices: Set<number>;
  voiceURI: string;
  speechRate: number;
  // Callbacks when an audio recording finishes on a question
  onQuestionRecorded: (questionIndex: number, blob: Blob, audioUrl: string) => void;
  // For /echt-examen: finish exam and evaluate all 16
  onFinishFullExam?: () => void;
  isEvaluatingFullExam?: boolean;
  evaluationProgressText?: string;
  recordedBlobsByIndex?: Record<number, { blob: Blob; url: string; audioPad?: string }>;
  // For /facet-oefenen: immediate AI evaluation & next random button
  onEvaluateSingle?: (blob: Blob) => void;
  singleEvaluationResult?: BeoordelingResultaat | null;
  isEvaluatingSingle?: boolean;
  onNextRandomQuestion?: () => void;
  onChooseAgain?: () => void;
  errorMsg?: string | null;
}

export const FacetExamView: React.FC<FacetExamViewProps> = ({
  mode,
  headerTitle,
  questions,
  currentQuestionIndex,
  onSelectQuestionIndex,
  completedQuestionIndices,
  voiceURI,
  speechRate,
  onQuestionRecorded,
  onFinishFullExam,
  isEvaluatingFullExam = false,
  evaluationProgressText = '',
  recordedBlobsByIndex = {},
  onEvaluateSingle,
  singleEvaluationResult,
  isEvaluatingSingle = false,
  onNextRandomQuestion,
  onChooseAgain,
  errorMsg,
}) => {
  const [activeInfoSlot, setActiveInfoSlot] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [showHelpModal, setShowHelpModal] = useState<boolean>(false);
  const [showBeoordelingModal, setShowBeoordelingModal] = useState<boolean>(false);
  const [vergroteAfbeelding, setVergroteAfbeelding] = useState<string | null>(null);

  useEffect(() => {
    setShowBeoordelingModal(Boolean(singleEvaluationResult));
  }, [singleEvaluationResult, currentQuestionIndex]);

  // Audio prompt bar state (top bar inside white card)
  const [examStep, setExamStep] = useState<ExamStep>('idle');
  const [promptElapsedSec, setPromptElapsedSec] = useState<number>(0);
  const [promptTotalSec, setPromptTotalSec] = useState<number>(18);
  const [prepLeftSec, setPrepLeftSec] = useState<number>(0);
  const [recordElapsedSec, setRecordElapsedSec] = useState<number>(0);
  const [localAudioBlob, setLocalAudioBlob] = useState<Blob | null>(null);
  const [localAudioUrl, setLocalAudioUrl] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);

  const promptTimerRef = useRef<number | null>(null);
  const prepTimerRef = useRef<number | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioSessionRef = useRef<EnhancedAudioSession | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);

  const currentOpdracht = questions[currentQuestionIndex] || questions[0];
  const totalQuestions = questions.length;
  const spreektijdSec = currentOpdracht?.spreektijd_sec || 20;

  const clearAllTimers = useCallback(() => {
    if (promptTimerRef.current !== null) {
      window.clearInterval(promptTimerRef.current);
      promptTimerRef.current = null;
    }
    if (prepTimerRef.current !== null) {
      window.clearInterval(prepTimerRef.current);
      prepTimerRef.current = null;
    }
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  }, []);

  const stopMic = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (audioSessionRef.current) {
      audioSessionRef.current.cleanup();
      audioSessionRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  // Estimate prompt audio duration based on word count
  useEffect(() => {
    if (!currentOpdracht) return;
    const fullSpokenText = `${currentOpdracht.situatie} ${currentOpdracht.vraag} ${currentOpdracht.gesprekspartner_vraag}`;
    const words = fullSpokenText.trim().split(/\s+/).length;
    const estimated = Math.max(8, Math.min(35, Math.round((words / 2.4) / speechRate)));
    setPromptTotalSec(estimated);
  }, [currentOpdracht, speechRate]);

  // Reset state when switching questions or info slots
  useEffect(() => {
    clearAllTimers();
    stopSpeaking();
    stopMic();
    setMicError(null);

    const existingRec = recordedBlobsByIndex[currentQuestionIndex];
    if (existingRec) {
      setLocalAudioBlob(existingRec.blob);
      setLocalAudioUrl(existingRec.url);
      setExamStep('recorded');
      setRecordElapsedSec(spreektijdSec);
      setPromptElapsedSec(promptTotalSec);
    } else {
      setLocalAudioBlob(null);
      setLocalAudioUrl(null);
      setExamStep('idle');
      setPromptElapsedSec(0);
      setPrepLeftSec(0);
      setRecordElapsedSec(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentQuestionIndex, activeInfoSlot, currentOpdracht?.id]);

  useEffect(() => {
    return () => {
      clearAllTimers();
      stopSpeaking();
      stopMic();
    };
  }, [clearAllTimers, stopMic]);

  const formatTime = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  // Start recording into the Facet bottom bar
  const startRecording = useCallback(async () => {
    if (!currentOpdracht) return;
    clearAllTimers();
    setMicError(null);
    setRecordElapsedSec(0);

    try {
      const session = await createEnhancedVoiceRecordingSession();
      audioSessionRef.current = session;
      mediaStreamRef.current = session.rawStream;

      const recorder = createHighQualityMediaRecorder(session.processedStream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        session.cleanup();
        audioSessionRef.current = null;
        mediaStreamRef.current = null;
        clearAllTimers();
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const url = URL.createObjectURL(blob);
        setLocalAudioBlob(blob);
        setLocalAudioUrl(url);
        setExamStep('recorded');
        onQuestionRecorded(currentQuestionIndex, blob, url);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setExamStep('recording');

      const maxSec = currentOpdracht.spreektijd_sec || 20;
      const startTimeMs = performance.now();
      recordTimerRef.current = window.setInterval(() => {
        const elapsedSec = (performance.now() - startTimeMs) / 1000;
        if (elapsedSec >= maxSec) {
          if (recordTimerRef.current !== null) {
            window.clearInterval(recordTimerRef.current);
            recordTimerRef.current = null;
          }
          setRecordElapsedSec(maxSec);
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
          }
        } else {
          setRecordElapsedSec(Math.floor(elapsedSec));
        }
      }, 200);
    } catch {
      setExamStep('idle');
      setMicError(
        'Geen toegang tot de microfoon. Controleer uw browser-toestemming voor de microfoon.'
      );
    }
  }, [clearAllTimers, currentOpdracht, currentQuestionIndex, onQuestionRecorded]);

  const stopRecordingEarly = useCallback(() => {
    clearAllTimers();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  }, [clearAllTimers]);

  // Official Facet sequence:
  // 1. Top purple bar plays situation + task + gesprekspartner_vraag while slider advances
  // 2. Short preparation countdown (5s Deel 1 / 15s Deel 2)
  // 3. Exam beep -> Bottom purple recording bar starts automatically
  const startFacetQuestionFlow = useCallback(() => {
    if (!currentOpdracht) return;
    clearAllTimers();
    stopSpeaking();
    stopMic();
    setMicError(null);
    setExamStep('speaking_prompt');
    setPromptElapsedSec(0);
    setRecordElapsedSec(0);

    const promptStartMs = performance.now();
    promptTimerRef.current = window.setInterval(() => {
      const elapsed = Math.floor((performance.now() - promptStartMs) / 1000);
      setPromptElapsedSec(Math.min(promptTotalSec, elapsed));
    }, 250);

    const textToRead = `${currentOpdracht.situatie}. ${currentOpdracht.vraag}. ${currentOpdracht.gesprekspartner_vraag}`;

    speakDutchText(textToRead, {
      voiceURI,
      rate: speechRate,
      onEnd: () => {
        if (promptTimerRef.current !== null) {
          window.clearInterval(promptTimerRef.current);
          promptTimerRef.current = null;
        }
        if (prepTimerRef.current !== null) {
          window.clearInterval(prepTimerRef.current);
          prepTimerRef.current = null;
        }
        setPromptElapsedSec(promptTotalSec);
        setExamStep('preparing');
        const prepSec = currentOpdracht.voorbereidingstijd_sec || 5;
        const prepEndMs = performance.now() + prepSec * 1000;
        setPrepLeftSec(prepSec);

        prepTimerRef.current = window.setInterval(() => {
          const remMs = prepEndMs - performance.now();
          if (remMs <= 0) {
            if (prepTimerRef.current !== null) {
              window.clearInterval(prepTimerRef.current);
              prepTimerRef.current = null;
            }
            setPrepLeftSec(0);
            playExamBeep().then(() => {
              startRecording();
            });
          } else {
            setPrepLeftSec(Math.ceil(remMs / 1000));
          }
        }, 200);
      },
    });
  }, [
    clearAllTimers,
    currentOpdracht,
    promptTotalSec,
    speechRate,
    startRecording,
    stopMic,
    voiceURI,
  ]);

  // Build bottom navigation slots matching the screenshot:
  // [i] [i] [1..8] [i] [9..16] for 16-question exam, or simple [i] [1] for random mode
  const navSlots: FacetNavSlot[] = [];
  if (mode === 'echt-examen') {
    navSlots.push({
      type: 'info',
      key: 'info-algemeen',
      infoTitle: 'Algemene Instructie – Staatsexamen NT2 Spreken I (B1)',
      infoContent: (
        <div className="space-y-3 text-sm text-slate-800 leading-relaxed">
          <p>
            Welkom bij het <strong>Staatsexamen NT2 Programma I – Onderdeel Spreken</strong>.
          </p>
          <ul className="list-disc list-inside space-y-2">
            <li>
              Bij sommige opdrachten moet u een kort antwoord geven: één of twee zinnen is genoeg. De spreektijd bij deze opdrachten is steeds <strong>twintig seconden</strong>.
            </li>
            <li>
              Bij andere opdrachten moet u een langer antwoord geven. De spreektijd bij deze opdrachten is steeds <strong>dertig seconden</strong>. In dit deel krijgt u per opdracht <strong>vijftien seconden</strong> de tijd om uw antwoord voor te bereiden.
            </li>
            <li>
              Na het voorlezen van de opdracht en de voorbereidingstijd hoort u een <strong>pieptoon</strong>. Daarna loopt de onderste opnamebalk direct.
            </li>
          </ul>
        </div>
      ),
    });
    navSlots.push({
      type: 'info',
      key: 'info-deel1',
      infoTitle: 'Deel 1 – Instructie (Korte opdrachten 1 t/m 8)',
      infoContent: (
        <div className="space-y-3 text-sm text-slate-800 leading-relaxed">
          <p>
            <strong>Deel 1 – Instructie</strong>
          </p>
          <ul className="list-disc list-inside space-y-2">
            <li>
              Bij de opdrachten in dit deel moet u een kort antwoord geven: één of twee zinnen is genoeg. De spreektijd bij deze opdrachten is steeds <strong>twintig seconden</strong>.
            </li>
            <li>
              Voor het bekijken van een plaatje of extra informatie krijgt u steeds <strong>vijf seconden</strong> de tijd.
            </li>
          </ul>
        </div>
      ),
    });
    for (let i = 0; i < Math.min(8, totalQuestions); i++) {
      navSlots.push({
        type: 'question',
        key: `q-${i + 1}`,
        label: String(i + 1),
        questionIndex: i,
      });
    }
    if (totalQuestions > 8) {
      navSlots.push({
        type: 'info',
        key: 'info-deel2',
        infoTitle: 'Deel 2 – Instructie (Lange opdrachten 9 t/m 16)',
        infoContent: (
          <div className="space-y-3 text-sm text-slate-800 leading-relaxed">
            <p>
              <strong>Deel 2 – Instructie</strong>
            </p>
            <ul className="list-disc list-inside space-y-2">
              <li>
                Bij de opdrachten in dit deel moet u een langer antwoord geven. De spreektijd bij deze opdrachten is steeds <strong>dertig seconden</strong>.
              </li>
              <li>
                In dit deel krijgt u per opdracht <strong>vijftien seconden</strong> de tijd om uw antwoord voor te bereiden.
              </li>
            </ul>
          </div>
        ),
      });
      for (let i = 8; i < totalQuestions; i++) {
        navSlots.push({
          type: 'question',
          key: `q-${i + 1}`,
          label: String(i + 1),
          questionIndex: i,
        });
      }
    }
  } else {
    navSlots.push({
      type: 'info',
      key: 'info-random',
      infoTitle: 'Facet Oefenmodus – Instructie Spreektijd & Voorbereidingstijd',
      infoContent: (
        <div className="space-y-3 text-sm text-slate-800 leading-relaxed">
          <p>
            In deze modus oefent u losse willekeurige opdrachten in de officiële <strong>Facet-examenomgeving</strong>:
          </p>
          <ul className="list-disc list-inside space-y-2">
            <li>
              Bij sommige opdrachten (<strong>Deel 1 – Kort</strong>) moet u een kort antwoord geven: één of twee zinnen is genoeg. De spreektijd bij deze opdrachten is steeds <strong>twintig seconden</strong> (met 5 seconden voorbereidingstijd).
            </li>
            <li>
              Bij andere opdrachten (<strong>Deel 2 – Lang</strong>) moet u een langer antwoord geven. De spreektijd bij deze opdrachten is steeds <strong>dertig seconden</strong>. In dit deel krijgt u per opdracht <strong>vijftien seconden</strong> de tijd om uw antwoord voor te bereiden.
            </li>
          </ul>
        </div>
      ),
    });
    for (let i = 0; i < totalQuestions; i++) {
      navSlots.push({
        type: 'question',
        key: `q-${i + 1}`,
        label: String(i + 1),
        questionIndex: i,
      });
    }
  }

  const promptProgressPct =
    promptTotalSec > 0 ? Math.min(100, Math.round((promptElapsedSec / promptTotalSec) * 100)) : 0;
  const recordProgressPct =
    spreektijdSec > 0 ? Math.min(100, Math.round((recordElapsedSec / spreektijdSec) * 100)) : 0;

  const activeInfoObj = navSlots.find((s) => s.key === activeInfoSlot);

  // Split situatie sentences by line so it looks clean like the Facet screenshot
  const situatieLines = (currentOpdracht?.situatie || '')
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);
  const vraagLines = (currentOpdracht?.vraag || '')
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

  return (
    <div className="flex flex-col min-h-[calc(100vh-3.25rem)] bg-[#f2f2f2] select-none">
      {/* 1. Officiële Facet Bovenbalk (Donkerpaars #3b1d5e) */}
      <div className="bg-[#3b1d5e] text-white h-12 px-4 sm:px-6 flex items-center justify-between shadow-md z-20">
        <div className="text-xs sm:text-sm font-normal tracking-wide truncate max-w-[40%]">
          {headerTitle}
        </div>

        <div className="text-sm sm:text-base font-normal tracking-wide">
          {activeInfoObj
            ? 'Instructie'
            : mode === 'echt-examen'
            ? `Vraag ${currentQuestionIndex + 1} van ${totalQuestions}`
            : `Oefenvraag #${currentOpdracht?.id || 1} (${currentOpdracht?.deel || ''})`}
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => setZoomScale((prev) => (prev === 1 ? 1.12 : 1))}
            className="p-1 hover:bg-white/10 rounded transition-colors"
            title="Tekstgrootte / Zoomen"
          >
            <Search className="w-5 h-5 text-white stroke-[2.2]" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (examStep === 'speaking_prompt') {
                stopSpeaking();
                clearAllTimers();
                setExamStep('idle');
              } else if (currentOpdracht) {
                speakDutchText(currentOpdracht.gesprekspartner_vraag, {
                  voiceURI,
                  rate: speechRate,
                });
              }
            }}
            className="p-1 hover:bg-white/10 rounded transition-colors"
            title="Geluid / Herhaal vraag van gesprekspartner"
          >
            <Volume2 className="w-5 h-5 text-white stroke-[2.2]" />
          </button>
          <button
            type="button"
            onClick={() => setShowHelpModal(true)}
            className="p-1 hover:bg-white/10 rounded transition-colors"
            title="Uitleg over de Facet-omgeving"
          >
            <HelpCircle className="w-5 h-5 text-white stroke-[2.2]" />
          </button>
        </div>
      </div>

      {/* 2. Centraal Grijs Vlak met Witte Opdrachtenkaart */}
      <div className="flex-1 overflow-y-auto py-4 px-3 sm:px-6 flex flex-col items-center">
        <div
          style={{ transform: `scale(${zoomScale})`, transformOrigin: 'top center' }}
          className="bg-white w-full max-w-[960px] min-h-[640px] rounded-[3px] shadow-[0_1px_6px_rgba(0,0,0,0.18)] border border-slate-300/80 px-6 sm:px-10 py-6 flex flex-col justify-between transition-transform"
        >
          {activeInfoObj ? (
            <div className="space-y-6 max-w-2xl">
              <h2 className="text-lg font-bold text-slate-900 border-b border-slate-200 pb-3">
                {activeInfoObj.infoTitle}
              </h2>
              {activeInfoObj.infoContent}
              <div className="pt-4">
                <button
                  type="button"
                  onClick={() => setActiveInfoSlot(null)}
                  className="px-5 py-2.5 rounded bg-[#3b1d5e] hover:bg-[#4c2678] text-white text-xs sm:text-sm font-semibold transition-colors"
                >
                  Ga naar Vraag {currentQuestionIndex + 1} →
                </button>
              </div>
            </div>
          ) : currentOpdracht ? (
            <div className="space-y-4 max-w-[540px]">
              {/* Bovenste Donkerpaarse Audio-Afspeelbalk (zoals in Facet screenshot) */}
              <div className="bg-[#3b1d5e] h-8 px-3 flex items-center gap-3 rounded-[1px] shadow-sm">
                <button
                  type="button"
                  onClick={startFacetQuestionFlow}
                  disabled={examStep === 'recording'}
                  className="text-white hover:text-purple-200 disabled:opacity-50 flex items-center justify-center shrink-0"
                  title="Speel vraag af en start opname-flow"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                </button>

                {/* Voortgangslijn met rond wit bolletje */}
                <div
                  onClick={() => {
                    if (examStep === 'idle' || examStep === 'recorded') {
                      startFacetQuestionFlow();
                    }
                  }}
                  className="relative flex-1 h-1.5 bg-[#766092] rounded-full cursor-pointer flex items-center"
                >
                  <div
                    className="h-full bg-white/90 rounded-full transition-all duration-300"
                    style={{ width: `${promptProgressPct}%` }}
                  />
                  <div
                    className="w-3.5 h-3.5 rounded-full bg-white shadow border border-slate-300 absolute -translate-x-1/2 transition-all duration-300"
                    style={{ left: `${promptProgressPct}%` }}
                  />
                </div>

                {/* Tijdsaanduiding 00:10 / 00:22 */}
                <span className="text-white font-mono text-xs tracking-tight shrink-0">
                  {formatTime(promptElapsedSec)} / {formatTime(promptTotalSec)}
                </span>
              </div>

              {/* Status-banner voor voorbereidingstijd of actieknoppen */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {examStep === 'idle' && (
                  <button
                    type="button"
                    onClick={startFacetQuestionFlow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#3b1d5e] hover:bg-[#4e287a] text-white font-semibold shadow-sm transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Start Opdracht (Lees voor & neem op)
                  </button>
                )}

                {examStep === 'idle' || examStep === 'recorded' ? (
                  <button
                    type="button"
                    onClick={startRecording}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium border border-slate-300 transition-colors"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" />
                    Direct Opnemen
                  </button>
                ) : null}

                {examStep === 'speaking_prompt' && (
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-purple-50 border border-purple-200 text-[#3b1d5e] font-semibold">
                    <Volume2 className="w-3.5 h-3.5 animate-bounce" />
                    <span>Opdracht & gesprekspartner worden voorgelezen...</span>
                    <button
                      type="button"
                      onClick={() => {
                        stopSpeaking();
                        clearAllTimers();
                        playExamBeep().then(() => startRecording());
                      }}
                      className="ml-2 underline text-xs"
                    >
                      Direct spreken
                    </button>
                  </div>
                )}

                {examStep === 'preparing' && (
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-amber-50 border border-amber-300 text-amber-900 font-bold">
                    <span>Voorbereidingstijd: {prepLeftSec} sec (pieptoon volgt...)</span>
                  </div>
                )}

                {examStep === 'recording' && (
                  <div className="inline-flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-red-50 border border-red-200 text-red-700 font-bold">
                      <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
                      Opname loopt ({spreektijdSec - recordElapsedSec}s resterend)
                    </span>
                    <button
                      type="button"
                      onClick={stopRecordingEarly}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                    >
                      <Square className="w-3 h-3 fill-current" /> Klaar met spreken
                    </button>
                  </div>
                )}

                {examStep === 'recorded' && (
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                    <CheckCircle2 className="w-4 h-4" /> Antwoord opgenomen
                  </span>
                )}
              </div>

              {/* Opdracht Titel (Exact zoals in Facet: 13px/14px bold) */}
              <h1 className="text-[14px] font-bold text-slate-950 pt-1">
                {currentOpdracht.titel}
              </h1>

              {/* Situatie-zinnen */}
              <div className="text-[13px] text-slate-900 leading-[1.45] space-y-0.5">
                {situatieLines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>

              {/* Afbeelding(en) bij de opdracht */}
              {currentOpdracht.afbeeldingen && currentOpdracht.afbeeldingen.length > 0 && (
                <div className="py-2 flex flex-wrap gap-3">
                  {currentOpdracht.afbeeldingen.map((imgSrc, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setVergroteAfbeelding(imgSrc)}
                      className="rounded-lg focus:outline-none focus:ring-2 focus:ring-[#766092]"
                      title="Afbeelding vergroten"
                    >
                      <img
                        src={imgSrc}
                        alt={`${currentOpdracht.titel} - afbeelding ${i + 1}`}
                        className="max-h-[300px] w-auto object-contain"
                      />
                    </button>
                  ))}
                </div>
              )}

              {/* Vraag / Taak aan de kandidaat */}
              <div className="text-[13px] text-slate-900 leading-[1.45] space-y-0.5 pt-1">
                {vraagLines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>

              {/* Vereiste CvTE-Beoordelingscriteria voor deze vraag */}
              {(() => {
                const vereist = vereisteCriteriaVoorDeel(currentOpdracht.deel);
                return (
                  <div className="mt-2 p-3 rounded border border-purple-200 bg-purple-50/50 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#3b1d5e]">
                        Vereiste CvTE-criteria ({currentOpdracht.deel})
                      </span>
                      <span className="font-extrabold px-2 py-0.5 rounded bg-[#3b1d5e] text-white text-[11px]">
                        Voldoende vanaf {vereist.cesuurPunten} / {vereist.maximumPunten} pt
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {vereist.criteria.map((c, idx) => (
                        <span
                          key={idx}
                          title={c.beschrijving}
                          className={`px-2 py-0.5 rounded border text-[11px] font-medium ${
                            c.teltMee
                              ? 'bg-white border-purple-200 text-slate-800'
                              : 'bg-slate-100 border-slate-200 text-slate-600'
                          }`}
                        >
                          <strong>{c.naam}:</strong>{' '}
                          {c.teltMee ? `0–${c.maximum} pt` : `0–${c.maximum} (info)`}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Onderste Donkerpaarse Facet Opnamebalk (met rode stip en witte voortgangsbalk) */}
              <div className="pt-2">
                <div className="bg-[#3b1d5e] p-2 rounded-[1px] shadow-sm space-y-1.5 max-w-[360px]">
                  <div className="flex items-center gap-2.5">
                    {/* Rode opname-indicator stip */}
                    <button
                      type="button"
                      onClick={() => {
                        if (examStep === 'recording') {
                          stopRecordingEarly();
                        } else {
                          startRecording();
                        }
                      }}
                      title={
                        examStep === 'recording' ? 'Stop opname' : 'Start opname'
                      }
                      className="w-4 h-4 flex items-center justify-center shrink-0"
                    >
                      <span
                        className={`w-3 h-3 rounded-full bg-[#e52421] inline-block ${
                          examStep === 'recording' ? 'animate-pulse ring-2 ring-red-400/60' : ''
                        }`}
                      />
                    </button>

                    {/* Witte spreektijd-balk */}
                    <div className="flex-1 h-4 bg-white rounded-[1px] overflow-hidden relative border border-slate-300">
                      <div
                        className="h-full bg-[#766092] transition-all duration-300"
                        style={{ width: `${recordProgressPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Onderste dunne statuslijn in het paarse blokje (exact zoals in het screenshot) */}
                  <div className="h-1.5 bg-[#766092]/70 w-full rounded-[1px] overflow-hidden">
                    <div
                      className="h-full bg-white/80 transition-all duration-300"
                      style={{ width: `${recordProgressPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Terugluister-speler zodra opgenomen */}
              {localAudioUrl && (
                <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-2">
                  <audio controls src={localAudioUrl} className="h-8 w-64" />
                  <button
                    type="button"
                    onClick={startRecording}
                    className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 underline"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Opnieuw inspreken
                  </button>
                </div>
              )}

              {(micError || errorMsg) && (
                <div className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{micError || errorMsg}</span>
                </div>
              )}
            </div>
          ) : null}

          {/* Extra actiebalk onderin de witte kaart afhankelijk van het scenario */}
          <div className="mt-8 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            {mode === 'echt-examen' ? (
              <>
                <div className="text-xs text-slate-600">
                  Ingesproken vragen:{' '}
                  <strong>
                    {completedQuestionIndices.size} van {totalQuestions}
                  </strong>
                </div>

                <div className="flex items-center gap-2">
                  {currentQuestionIndex < totalQuestions - 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveInfoSlot(null);
                        onSelectQuestionIndex(currentQuestionIndex + 1);
                      }}
                      className="px-4 py-2 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold border border-slate-300 transition-colors"
                    >
                      Volgende vraag ({currentQuestionIndex + 2}) →
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isEvaluatingFullExam || completedQuestionIndices.size === 0}
                    onClick={onFinishFullExam}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold shadow-sm transition-colors"
                  >
                    {isEvaluatingFullExam ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{evaluationProgressText || 'Examen beoordelen...'}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>
                          Examen Inleveren & AI-Beoordeling ({completedQuestionIndices.size}/
                          {totalQuestions})
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </>
            ) : (
              /* Scenario 2: Facet Random Oefenen */
              <div className="w-full flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {localAudioBlob && onEvaluateSingle && (
                    <button
                      type="button"
                      disabled={isEvaluatingSingle}
                      onClick={() => onEvaluateSingle(localAudioBlob)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors"
                    >
                      {isEvaluatingSingle ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Bezig met AI-beoordeling...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          <span>Beoordeel met Gemini AI</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {onNextRandomQuestion && (
                    <button
                      type="button"
                      onClick={onNextRandomQuestion}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold border border-slate-300 transition-colors"
                    >
                      Volgende Opdracht →
                    </button>
                  )}
                  {onChooseAgain && (
                    <button
                      type="button"
                      onClick={onChooseAgain}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#3b1d5e] hover:bg-[#4e287a] text-white text-xs font-semibold shadow-sm transition-colors"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      Opnieuw kiezen
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

      </div>

      {/* 3. Officiële Facet Onderbalk (Donkerpaars #3b1d5e met genummerde blokjes en 'i' icoontjes) */}
      <div className="bg-[#3b1d5e] h-14 px-2 sm:px-6 flex items-center justify-center shadow-inner z-20 overflow-x-auto">
        <div className="flex items-center gap-1">
          {navSlots.map((slot) => {
            if (slot.type === 'info') {
              const isActive = activeInfoSlot === slot.key;
              return (
                <button
                  key={slot.key}
                  type="button"
                  onClick={() => setActiveInfoSlot(slot.key)}
                  className={`w-9 h-10 sm:w-10 sm:h-11 rounded-[2px] flex items-center justify-center transition-colors ${
                    isActive
                      ? 'bg-white text-[#3b1d5e]'
                      : 'bg-[#9b86b3] hover:bg-[#b09cc7] text-[#3b1d5e]'
                  }`}
                  title={slot.infoTitle}
                >
                  <span className="w-5 h-5 rounded-full bg-[#3b1d5e] text-white text-xs font-serif font-bold italic flex items-center justify-center">
                    i
                  </span>
                </button>
              );
            }

            const qIdx = slot.questionIndex ?? 0;
            const isCurrent = activeInfoSlot === null && currentQuestionIndex === qIdx;
            const isCompleted = completedQuestionIndices.has(qIdx);

            return (
              <button
                key={slot.key}
                type="button"
                onClick={() => {
                  setActiveInfoSlot(null);
                  onSelectQuestionIndex(qIdx);
                }}
                className={`w-9 h-10 sm:w-10 sm:h-11 rounded-[2px] text-sm font-medium flex items-center justify-center transition-colors ${
                  isCurrent
                    ? 'bg-white text-slate-900 font-bold shadow-sm'
                    : isCompleted
                    ? 'bg-[#9b86b3] text-[#231138] hover:bg-[#b09cc7]'
                    : 'bg-[#4a2b6e] text-purple-200/80 hover:bg-[#5b3785]'
                }`}
              >
                {slot.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Help Modal (?) */}
      {showHelpModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="font-bold text-slate-900 text-base">
                Hulp bij de Facet Examenomgeving
              </h3>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="p-1 rounded hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="text-xs text-slate-700 space-y-2 list-disc list-inside leading-relaxed">
              <li>
                <strong>Bovenste paarse balk in het witte scherm:</strong> Speelt de gesproken instructie en de stem van uw gesprekspartner af.
              </li>
              <li>
                <strong>Onderste paarse balk met rode stip (●):</strong> Geeft aan hoeveel spreektijd u heeft en neemt uw stem op.
              </li>
              <li>
                <strong>Blokjes onderaan (1 t/m 16):</strong> Lichtpaarse blokjes zijn al door u ingesproken; het witte blokje is de huidige vraag.
              </li>
            </ul>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="px-4 py-1.5 rounded bg-[#3b1d5e] text-white text-xs font-semibold"
              >
                Sluiten
              </button>
            </div>
          </div>
        </div>
      )}

      <BeoordelingModal
        isOpen={mode === 'facet-oefenen' && showBeoordelingModal}
        onClose={() => setShowBeoordelingModal(false)}
        resultaat={singleEvaluationResult || null}
        voorbeeldantwoord={currentOpdracht?.voorbeeldantwoord || ''}
        voiceURI={voiceURI}
        speechRate={speechRate}
        opnameURI={
          recordedBlobsByIndex[currentQuestionIndex]?.audioPad ||
          localAudioUrl ||
          recordedBlobsByIndex[currentQuestionIndex]?.url ||
          undefined
        }
      />
      <AfbeeldingModal
        src={vergroteAfbeelding}
        alt={currentOpdracht?.titel || 'Afbeelding'}
        onClose={() => setVergroteAfbeelding(null)}
      />
    </div>
  );
};
