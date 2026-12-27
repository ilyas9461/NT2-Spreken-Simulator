import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Mic,
  Square,
  Volume2,
  Clock,
  Play,
  Settings,
  Edit3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  Plus,
  Eye,
  EyeOff,
  History,
  Headphones,
  Loader2,
  Image as ImageIcon,
  GraduationCap,
  Shuffle,
  Search,
  X,
  Moon,
  Sun,
  HelpCircle,
} from "lucide-react";
import initialOpdrachtenData from "./data/opdrachten.json";
import { AfgelegdExamen, BeoordelingResultaat, ExamStep, OefenPoging, Opdracht } from "./types";
import { speakDutchText, stopSpeaking, playExamBeep, playResultReadyChime, prepareAudioNotifications } from "./services/ttsService";
import { createEnhancedVoiceRecordingSession, createHighQualityMediaRecorder } from "./services/audioRecorderService";
import { evaluateSpeakingAudio, isGeminiQuotaError } from "./services/geminiService";
import { fetchAllProgress, fetchAllExams, fetchGeminiStatus, saveRecordingToBackend, deleteAttemptFromBackend, deleteExamFromBackend, saveOpdrachtenToBackend } from "./services/backendService";
import { SettingsModal } from "./components/SettingsModal";
import { HelpModal } from "./components/HelpModal";
import { EditOpdrachtModal } from "./components/EditOpdrachtModal";
import { BeoordelingModal } from "./components/BeoordelingModal";
import { ProgressDashboard } from "./components/ProgressDashboard";
import { EchtExamenPage } from "./components/EchtExamenPage";
import { FacetRandomPage } from "./components/FacetRandomPage";
import { FacetRandomGroupModal, FacetRandomGroupOption } from "./components/FacetRandomGroupModal";
import { AfbeeldingModal } from "./components/AfbeeldingModal";
import { GebruikerMenu } from "./components/GebruikerMenu";
import { puntenAandeel, scoreLabel, vereisteCriteriaVoorDeel } from "./services/beoordelingModel";

const STORAGE_KEYS = {
  MODEL_NAME: "nt2_gemini_model",
  VOICE_URI: "nt2_tts_voice_uri",
  SPEECH_RATE: "nt2_tts_rate",
  OPDRACHTEN: "nt2_custom_opdrachten_v2",
  HISTORY: "nt2_oefen_historie_v1",
  EXAMS: "nt2_afgelegde_examens_v1",
  DARK_THEME: "nt2_oefen_dark_theme",
  FACET_RANDOM_GROUPS: "nt2_facet_random_groups_v1",
};

type RoutePage = "standaard" | "echt-examen" | "facet-oefenen";

function getPageFromPathname(pathname: string): RoutePage {
  if (pathname.startsWith("/echt-examen")) return "echt-examen";
  if (pathname.startsWith("/facet-oefenen")) return "facet-oefenen";
  return "standaard";
}

function deriveCategory(o: Opdracht): string {
  if (o.categorie && o.categorie.trim()) {
    return o.categorie.trim();
  }
  const bron = o.bron || "";
  if (bron.includes("2023 Spreken")) return "Staatsexamen 2023";
  if (bron.includes("2024 Spreken")) return "Staatsexamen 2024";
  if (bron.includes("2025 Spreken")) return "Staatsexamen 2025";
  if (bron.toLowerCase().includes("ad appel")) return "Ad appel-opdracht 1/1";
  if (bron.toLowerCase().includes("ofenen spreken")) return "Oefenen B1";
  return bron.split(" (p.")[0].trim() || "Eigen Opdrachten";
}

function deriveSetGroup(o: Opdracht): string {
  const cat = deriveCategory(o);
  const adMatch = cat.match(/^Ad appel-opdracht\s+(\d+)\/\d+/i);
  if (adMatch) {
    return `Ad appel - Set ${adMatch[1]}`;
  }
  const stMatch = cat.match(/^(Staatsexamen\s+\d{4})/i);
  if (stMatch) {
    return stMatch[1];
  }
  if (cat.toLowerCase().startsWith("oefenen b1")) {
    return "Oefenen Spreken B1";
  }
  return cat;
}

function parseSetAndOpdrachtOrder(o: Opdracht): [number, number] {
  const cat = deriveCategory(o);
  const m = cat.match(/(\d+)\/(\d+)/);
  if (m) {
    return [parseInt(m[1], 10), parseInt(m[2], 10)];
  }
  return [999, o.id];
}

function normalizeOpdrachtTiming(o: Opdracht): Opdracht {
  const txt = `${o.situatie || ""} ${o.vraag || ""}`.toLowerCase();
  const isDeel2ByText =
    o.deel?.includes("2") ||
    txt.includes("voor te bereiden") ||
    txt.includes("twee redenen") ||
    txt.includes("twee argumenten") ||
    txt.includes("alle plaatjes") ||
    txt.includes("beide plaatjes") ||
    txt.includes("naar de plaatjes") ||
    txt.includes("twee dingen") ||
    txt.includes("drie dingen") ||
    txt.includes("drie adviezen");

  const deel = isDeel2ByText ? "Deel 2 (Lang)" : "Deel 1 (Kort)";
  return {
    ...o,
    categorie: deriveCategory(o),
    deel,
    voorbereidingstijd_sec: deel === "Deel 2 (Lang)" ? 15 : 5,
    spreektijd_sec: deel === "Deel 2 (Lang)" ? 30 : 20,
  };
}

export function App() {
  // Opdrachten state
  const [opdrachten, setOpdrachten] = useState<Opdracht[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.OPDRACHTEN);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((o: Opdracht) => normalizeOpdrachtTiming(o));
        }
      }
    } catch {
      // ignore
    }
    return (initialOpdrachtenData as Opdracht[]).map((o) => normalizeOpdrachtTiming(o));
  });

  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>("ALL");
  const [selectedDeelFilter, setSelectedDeelFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [currentId, setCurrentId] = useState<number>(() => opdrachten[0]?.id ?? 1);

  // Settings state
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [geminiStatusError, setGeminiStatusError] = useState<string | null>(null);
  const [modelName, setModelName] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.MODEL_NAME);
    if (!saved || saved === "gemini-2.5-flash" || saved === "gemini-2.0-flash" || saved === "gemini-2.5-pro" || saved === "gemini-3.8-pro" || saved === "gemini-3.8-flash") {
      return "gemini-3.6-flash";
    }
    return saved;
  });
  const [voiceURI, setVoiceURI] = useState<string>(() => localStorage.getItem(STORAGE_KEYS.VOICE_URI) || "");
  const [speechRate, setSpeechRate] = useState<number>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.SPEECH_RATE);
    return saved ? parseFloat(saved) : 0.95;
  });

  // Modals & UI toggles
  const [activePage, setActivePage] = useState<RoutePage>(() => (typeof window !== "undefined" ? getPageFromPathname(window.location.pathname) : "standaard"));
  const [isFacetRandomGroupModalOpen, setIsFacetRandomGroupModalOpen] = useState<boolean>(
    () =>
      typeof window !== "undefined" &&
      getPageFromPathname(window.location.pathname) === "facet-oefenen" &&
      (localStorage.getItem(STORAGE_KEYS.FACET_RANDOM_GROUPS) || "").length === 0,
  );
  const [selectedFacetRandomGroups, setSelectedFacetRandomGroups] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.FACET_RANDOM_GROUPS);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [facetRandomSessionId, setFacetRandomSessionId] = useState(0);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isLevelMenuOpen, setIsLevelMenuOpen] = useState(false);
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() => localStorage.getItem(STORAGE_KEYS.DARK_THEME) === "true");
  const toggleDarkTheme = useCallback(() => {
    setIsDarkTheme((dark) => {
      const next = !dark;
      localStorage.setItem(STORAGE_KEYS.DARK_THEME, String(next));
      return next;
    });
  }, []);
  const [isNavigationCollapsed, setIsNavigationCollapsed] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isBeoordelingOpen, setIsBeoordelingOpen] = useState(false);
  const [vergroteAfbeelding, setVergroteAfbeelding] = useState<string | null>(null);
  const [showSampleAnswer, setShowSampleAnswer] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [autoEvaluate, setAutoEvaluate] = useState(true);
  const levelMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isLevelMenuOpen) return;

    const closeOnPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !levelMenuRef.current?.contains(event.target)) {
        setIsLevelMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsLevelMenuOpen(false);
    };

    document.addEventListener("pointerdown", closeOnPointerDown);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnPointerDown);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isLevelMenuOpen]);

  const navigateToPage = useCallback((page: RoutePage) => {
    stopSpeaking();
    setShowHistory(false);
    setActivePage(page);
    if (typeof window !== "undefined") {
      const targetUrl = page === "echt-examen" ? "/echt-examen" : page === "facet-oefenen" ? "/facet-oefenen" : "/";
      if (window.location.pathname !== targetUrl) {
        window.history.pushState({}, "", targetUrl);
      }
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const page = getPageFromPathname(window.location.pathname);
      setActivePage(page);
      setIsFacetRandomGroupModalOpen(page === "facet-oefenen" && (localStorage.getItem(STORAGE_KEYS.FACET_RANDOM_GROUPS) || "").length === 0);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Exam simulation & recording state
  const [examStep, setExamStep] = useState<ExamStep>("idle");
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [savedAudioPath, setSavedAudioPath] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [beoordeling, setBeoordeling] = useState<BeoordelingResultaat | null>(null);

  // History of attempts (alleen de laatste beoordeelde opname per opdracht)
  const [history, setHistory] = useState<OefenPoging[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.HISTORY);
      if (!saved) return [];
      const parsed: OefenPoging[] = JSON.parse(saved);
      const seen = new Set<number>();
      return parsed.filter((p) => {
        if (!p?.beoordeling || seen.has(p.opdrachtId)) return false;
        seen.add(p.opdrachtId);
        return true;
      });
    } catch {
      return [];
    }
  });

  const [exams, setExams] = useState<AfgelegdExamen[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.EXAMS);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    fetchAllProgress().then((serverList) => {
      setHistory(serverList);
      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(serverList));
    });
    fetchAllExams().then((serverExams) => {
      if (serverExams.length > 0) {
        setExams(serverExams);
        localStorage.setItem(STORAGE_KEYS.EXAMS, JSON.stringify(serverExams));
      }
    });
  }, []);

  useEffect(() => {
    let active = true;
    localStorage.removeItem("nt2_gemini_api_key");
    fetchGeminiStatus()
      .then((configured) => {
        if (active) {
          setGeminiConfigured(configured);
          setGeminiStatusError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setGeminiConfigured(false);
          setGeminiStatusError(
            err instanceof Error ? err.message : 'Gemini-configuratie kon niet worden opgehaald.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // Refs for timers & MediaRecorder
  const timerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);

  const setGroups = Array.from(new Set(opdrachten.map((o) => deriveSetGroup(o))));

  const randomPracticeGroupOptions = useMemo(() => {
    const counts = new Map<string, FacetRandomGroupOption>();
    for (const opdracht of opdrachten) {
      const name = deriveSetGroup(opdracht);
      const group = counts.get(name) || { name, shortCount: 0, longCount: 0 };
      if (opdracht.deel?.includes("2")) {
        group.longCount += 1;
      } else {
        group.shortCount += 1;
      }
      counts.set(name, group);
    }
    return Array.from(counts.values());
  }, [opdrachten]);

  const categories = Array.from(new Set([...setGroups, ...opdrachten.map((o) => deriveCategory(o))]));

  const filteredOpdrachten = opdrachten
    .filter((o) => {
      if (selectedCategoryFilter === "ALL") return true;
      return deriveSetGroup(o) === selectedCategoryFilter || deriveCategory(o) === selectedCategoryFilter;
    })
    .filter((o) => (selectedDeelFilter === "ALL" ? true : o.deel === selectedDeelFilter))
    .filter((o) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      const cat = deriveCategory(o).toLowerCase();
      const group = deriveSetGroup(o).toLowerCase();
      const titel = (o.titel || "").toLowerCase();
      const bron = (o.bron || "").toLowerCase();
      return titel.includes(q) || cat.includes(q) || group.includes(q) || bron.includes(q) || `#${o.id}` === q || String(o.id) === q;
    })
    .sort((a, b) => {
      const grpA = deriveSetGroup(a);
      const grpB = deriveSetGroup(b);
      if (grpA !== grpB) {
        return setGroups.indexOf(grpA) - setGroups.indexOf(grpB);
      }
      const [setA, opdrA] = parseSetAndOpdrachtOrder(a);
      const [setB, opdrB] = parseSetAndOpdrachtOrder(b);
      if (setA !== setB) return setA - setB;
      if (opdrA !== opdrB) return opdrA - opdrB;
      return a.id - b.id;
    });

  const currentOpdracht = filteredOpdrachten.find((o) => o.id === currentId) || filteredOpdrachten[0] || opdrachten[0];
  const currentOpdrachtSpraakTekst = [currentOpdracht?.situatie, currentOpdracht?.vraag, currentOpdracht?.gesprekspartner_vraag].filter(Boolean).join(". ");

  const currentIndex = filteredOpdrachten.findIndex((o) => o.id === currentOpdracht?.id);

  // Cleanup helpers
  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopMicStream = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const resetAttemptState = useCallback(() => {
    clearTimer();
    stopSpeaking();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    stopMicStream();
    setExamStep("idle");
    setTimeLeft(0);
    setAudioBlob(null);
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    setAudioUrl(null);
    setSavedAudioPath(null);
    setErrorMsg(null);
    setBeoordeling(null);
    setIsBeoordelingOpen(false);
    setIsBeoordelingOpen(false);
    setShowSampleAnswer(false);
  }, [audioUrl, clearTimer, stopMicStream]);

  // Reset when changing assignment
  useEffect(() => {
    resetAttemptState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentOpdracht?.id]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimer();
      stopSpeaking();
      stopMicStream();
    };
  }, [clearTimer, stopMicStream]);

  // Save settings helpers
  const handleSaveModelName = (model: string) => {
    setModelName(model);
    localStorage.setItem(STORAGE_KEYS.MODEL_NAME, model);
  };

  const handleSaveVoiceURI = (uri: string) => {
    setVoiceURI(uri);
    localStorage.setItem(STORAGE_KEYS.VOICE_URI, uri);
  };

  const handleSaveSpeechRate = (rate: number) => {
    setSpeechRate(rate);
    localStorage.setItem(STORAGE_KEYS.SPEECH_RATE, String(rate));
  };

  const handleImportOpdrachten = (newList: Opdracht[]) => {
    const normalized = newList.map((opdracht) => normalizeOpdrachtTiming(opdracht));
    setOpdrachten(normalized);
    localStorage.setItem(STORAGE_KEYS.OPDRACHTEN, JSON.stringify(normalized));
    void saveOpdrachtenToBackend(normalized);
    setSelectedCategoryFilter("ALL");
    setSelectedDeelFilter("ALL");
    setSearchQuery("");
    setCurrentId(normalized[0].id);
  };

  const handleResetOpdrachten = () => {
    const defaults = (initialOpdrachtenData as Opdracht[]).map((opdracht) =>
      normalizeOpdrachtTiming(opdracht),
    );
    setOpdrachten(defaults);
    localStorage.removeItem(STORAGE_KEYS.OPDRACHTEN);
    void saveOpdrachtenToBackend(defaults);
    setSelectedCategoryFilter("ALL");
    setSelectedDeelFilter("ALL");
    setSearchQuery("");
    setCurrentId(defaults[0].id);
  };

  const handleUpdateOpdracht = (updated: Opdracht) => {
    setOpdrachten((prev) => {
      const exists = prev.some((o) => o.id === updated.id);
      const next = exists ? prev.map((o) => (o.id === updated.id ? updated : o)) : [...prev, updated];
      localStorage.setItem(STORAGE_KEYS.OPDRACHTEN, JSON.stringify(next));
      saveOpdrachtenToBackend(next);
      return next;
    });
    setCurrentId(updated.id);
  };

  const handleDeleteOpdracht = (opdrachtId: number): boolean => {
    const next = opdrachten.filter((opdracht) => opdracht.id !== opdrachtId);
    if (next.length === 0 || next.length === opdrachten.length) {
      window.alert("Er moet minimaal één opdracht overblijven.");
      return false;
    }

    setOpdrachten(next);
    localStorage.setItem(STORAGE_KEYS.OPDRACHTEN, JSON.stringify(next));
    void saveOpdrachtenToBackend(next);
    if (currentId === opdrachtId) {
      const nextCurrent = filteredOpdrachten.find((opdracht) => opdracht.id !== opdrachtId);
      setCurrentId(nextCurrent?.id ?? next[0].id);
    }
    return true;
  };

  const handleCreateNewOpdracht = () => {
    const nextId = opdrachten.reduce((max, o) => Math.max(max, o.id), 0) + 1;
    const defaultCat = selectedCategoryFilter !== "ALL" ? selectedCategoryFilter : "Eigen Opdrachten";
    const newOpdracht: Opdracht = {
      id: nextId,
      categorie: defaultCat,
      bron: `${defaultCat} #${nextId}`,
      titel: "Nieuwe spreekopdracht",
      deel: "Deel 1 (Kort)",
      situatie: "Beschrijf hier de situatie voor de kandidaat...",
      gesprekspartner_vraag: "Wat vindt u daarvan?",
      vraag: "Geef antwoord op de vraag van uw gesprekspartner.",
      voorbereidingstijd_sec: 5,
      spreektijd_sec: 20,
      afbeeldingen: [],
      voorbeeldantwoord: "Schrijf hier een B1-voorbeeldantwoord.",
    };
    handleUpdateOpdracht(newOpdracht);
    if (selectedCategoryFilter !== "ALL" && selectedCategoryFilter !== defaultCat) {
      setSelectedCategoryFilter(defaultCat);
    }
    setIsEditOpen(true);
  };

  // Evaluate audio with Gemini & sla opname pas NA de AI-beoordeling op (alleen de laatste opname per opdracht)
  const handleEvaluateAudio = useCallback(
    async (blobToEvaluate?: Blob) => {
      const targetBlob = blobToEvaluate || audioBlob;
      if (!targetBlob || !currentOpdracht) return;

      if (!geminiConfigured) {
        setErrorMsg('Configureer GEMINI_API_KEY in het serverbestand .env.local en herstart de app.');
        setIsSettingsOpen(true);
        return;
      }

      setExamStep("evaluating");
      setErrorMsg(null);
      prepareAudioNotifications();

      try {
        const result = await evaluateSpeakingAudio({
          modelName,
          opdracht: currentOpdracht,
          audioBlob: targetBlob,
        });
        void playResultReadyChime();
        setBeoordeling(result);
        setIsBeoordelingOpen(true);
        setExamStep("finished");

        const pogingId = `${Date.now()}`;
        const cat = deriveCategory(currentOpdracht);

        // Sla de audio + AI-beoordeling nu pas op in de backend (overschrijft eerdere opname van deze opdracht)
        const savedPoging = await saveRecordingToBackend({
          pogingId,
          opdracht: currentOpdracht,
          categorie: cat,
          audioBlob: targetBlob,
          beoordeling: result,
        });

        const serverAudioPath = savedPoging?.audioPad || undefined;
        if (serverAudioPath) {
          setSavedAudioPath(serverAudioPath);
        }

        const finalAttempt: OefenPoging = savedPoging || {
          id: pogingId,
          opdrachtId: currentOpdracht.id,
          opdrachtTitel: currentOpdracht.titel,
          categorie: cat,
          deel: currentOpdracht.deel,
          datum: new Date().toLocaleString("nl-NL"),
          audioPad: serverAudioPath,
          beoordeling: result,
        };

        setHistory((prev) => {
          // Bewaar alleen de allerlaatste beoordeelde opname per opdrachtId
          const updated = [finalAttempt, ...prev.filter((p) => p.opdrachtId !== currentOpdracht.id && p.beoordeling)];
          localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(updated));
          return updated;
        });
      } catch (err) {
        setExamStep("recorded");
        setErrorMsg(
          isGeminiQuotaError(err)
            ? "Het dagelijkse Gemini-quotalimiet is bereikt. Kies een betaald Gemini-plan of probeer het later opnieuw."
            : err instanceof Error
              ? err.message
              : "Er is een fout opgetreden bij het aanroepen van de Gemini API.",
        );
      }
    },
    [geminiConfigured, audioBlob, currentOpdracht, modelName],
  );

  // Start microphone recording (met professionele spraakfilters: ruisonderdrukking, 85Hz high-pass, 2.8kHz presence boost & compressor)
  const startRecording = useCallback(async () => {
    if (!currentOpdracht) return;
    clearTimer();
    setErrorMsg(null);
    setBeoordeling(null);

    try {
      const session = await createEnhancedVoiceRecordingSession();
      mediaStreamRef.current = session.rawStream;
      audioContextRef.current = session.audioContext;

      const analyser = session.analyser;
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const updateMeter = () => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        setMicLevel(Math.min(100, Math.round((avg / 110) * 100)));
        animFrameRef.current = requestAnimationFrame(updateMeter);
      };
      updateMeter();

      const recorder = createHighQualityMediaRecorder(session.processedStream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        session.cleanup();
        stopMicStream();
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        const url = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioUrl(url);
        setSavedAudioPath(null);
        setExamStep("recorded");

        if (autoEvaluate && geminiConfigured) {
          handleEvaluateAudio(blob);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setExamStep("recording");
      const totalDurationMs = (currentOpdracht.spreektijd_sec || 20) * 1000;
      const endTimeMs = performance.now() + totalDurationMs;
      setTimeLeft(currentOpdracht.spreektijd_sec || 20);

      timerRef.current = window.setInterval(() => {
        const remainingMs = endTimeMs - performance.now();
        if (remainingMs <= 0) {
          clearTimer();
          setTimeLeft(0);
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
            mediaRecorderRef.current.stop();
          }
        } else {
          setTimeLeft(Math.ceil(remainingMs / 1000));
        }
      }, 200);
    } catch {
      setExamStep("idle");
      setErrorMsg("Kon geen toegang krijgen tot uw microfoon. Controleer of u microfoontoestemming heeft gegeven in uw browser.");
    }
  }, [autoEvaluate, clearTimer, currentOpdracht, geminiConfigured, handleEvaluateAudio, stopMicStream]);

  const stopRecording = useCallback(() => {
    clearTimer();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  }, [clearTimer]);

  // Official Exam Simulation Flow:
  // 1. Speak the full assignment -> 2. Preparation countdown -> 3. Beep -> 4. Start Recording
  const startFullExamSimulation = useCallback(() => {
    if (!currentOpdracht) return;
    resetAttemptState();
    setExamStep("speaking_prompt");

    speakDutchText(currentOpdrachtSpraakTekst, {
      voiceURI,
      rate: speechRate,
      onEnd: () => {
        clearTimer();
        setExamStep("preparing");
        const prepDurationMs = (currentOpdracht.voorbereidingstijd_sec || 5) * 1000;
        const prepEndTimeMs = performance.now() + prepDurationMs;
        setTimeLeft(currentOpdracht.voorbereidingstijd_sec || 5);

        timerRef.current = window.setInterval(() => {
          const remainingMs = prepEndTimeMs - performance.now();
          if (remainingMs <= 0) {
            clearTimer();
            setTimeLeft(0);
            playExamBeep().then(() => {
              startRecording();
            });
          } else {
            setTimeLeft(Math.ceil(remainingMs / 1000));
          }
        }, 200);
      },
    });
  }, [clearTimer, currentOpdracht, currentOpdrachtSpraakTekst, resetAttemptState, speechRate, startRecording, voiceURI]);

  // Check if assignment was already passed in history
  const getBestAttemptForOpdracht = (opdrachtId: number): OefenPoging | undefined => {
    const attempts = history.filter((h) => h.opdrachtId === opdrachtId && h.beoordeling);
    if (attempts.length === 0) return undefined;
    return attempts.reduce((best, curr) => (puntenAandeel(curr.beoordeling!) > puntenAandeel(best.beoordeling!) ? curr : best));
  };

  const handleDeleteAttempt = async (pogingId: string) => {
    const deleted = await deleteAttemptFromBackend(pogingId);
    if (!deleted) return;
    setHistory((prev) => {
      const updated = prev.filter((h) => h.id !== pogingId);
      localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(updated));
      return updated;
    });
  };

  const handleDeleteAttempts = async (pogingIds: string[]) => {
    const results = await Promise.all(
      pogingIds.map(async (pogingId) => ({
        pogingId,
        deleted: await deleteAttemptFromBackend(pogingId),
      })),
    );
    const deletedIds = new Set(results.filter((result) => result.deleted).map((result) => result.pogingId));

    if (deletedIds.size > 0) {
      setHistory((prev) => {
        const updated = prev.filter((attempt) => !deletedIds.has(attempt.id));
        localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(updated));
        return updated;
      });
    }

    return {
      deletedCount: deletedIds.size,
      failedCount: results.length - deletedIds.size,
    };
  };

  const handleDeleteExam = async (examenId: string) => {
    const deleted = await deleteExamFromBackend(examenId);
    if (!deleted) return;
    setExams((prev) => {
      const updated = prev.filter((e) => e.id !== examenId);
      localStorage.setItem(STORAGE_KEYS.EXAMS, JSON.stringify(updated));
      return updated;
    });
  };

  const isNavigationDark = isDarkTheme;
  const navigationSidebarColors = isNavigationDark ? "bg-slate-900 border-slate-700 text-slate-100" : "bg-white border-slate-200 text-slate-800";
  const navigationItemColors = isNavigationDark ? "text-slate-300 hover:bg-slate-700" : "text-slate-700 hover:bg-slate-100";
  const navigationActiveColors = isNavigationDark ? "bg-sky-900 text-sky-100" : "bg-duo-lightBlue text-duo-darkBlue";
  const navigationButtonLayout = isNavigationCollapsed ? "w-10 justify-center px-2" : "w-full justify-start px-3";
  const closeNavigationOnMobile = () => {
    if (window.matchMedia("(max-width: 767px)").matches) {
      setIsNavigationCollapsed(true);
    }
  };

  return (
    <div className={`min-h-screen flex flex-col ${isDarkTheme && activePage === "standaard" ? "practice-dark-page" : "bg-slate-100 text-slate-900"}`}>
      {/* Official DUO-inspired Top Header */}
      <header className="bg-duo-darkBlue text-white shadow-md border-b-4 border-duo-orange sticky top-0 z-50">
        <div className="mx-auto flex min-h-16 w-full max-w-full items-center justify-center gap-2 py-2 sm:gap-3 sm:px-4">
          <div className="flex items-center gap-3">
            <div className="relative" ref={levelMenuRef}>
              <button
                type="button"
                onClick={() => setIsLevelMenuOpen((open) => !open)}
                aria-label="Kies NT2-niveau"
                aria-haspopup="menu"
                aria-expanded={isLevelMenuOpen}
                aria-controls="nt2-level-menu"
                className="h-10 shrink-0 rounded-lg bg-white/10 border border-white/20 px-2 flex items-center justify-center gap-1 font-extrabold text-lg tracking-tight hover:bg-white/20 transition-colors"
              >
                NT2
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isLevelMenuOpen ? "rotate-180" : ""}`} />
              </button>
              {isLevelMenuOpen && (
                <div
                  id="nt2-level-menu"
                  role="menu"
                  aria-label="Kies NT2-niveau"
                  className="absolute left-0 top-full z-50 mt-2 w-64 rounded-xl border border-white/20 bg-duo-darkBlue p-2 text-white shadow-xl"
                >
                  <p className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-blue-200">Kies niveau</p>
                  <button
                    type="button"
                    role="menuitem"
                    disabled
                    title="A2-opdrachten en beoordelingscriteria zijn nog niet beschikbaar"
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-blue-200/50 cursor-not-allowed"
                  >
                    <span>NT2 A2</span>
                    <span className="text-[11px] font-semibold">Binnenkort</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    aria-current="true"
                    onClick={() => setIsLevelMenuOpen(false)}
                    className="flex w-full items-center justify-between rounded-lg bg-white/15 px-3 py-2 text-left text-sm font-semibold text-white"
                  >
                    <span>Programma I (B1)</span>
                    <CheckCircle2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled
                    title="B2-opdrachten en beoordelingscriteria zijn nog niet beschikbaar"
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-blue-200/50 cursor-not-allowed"
                  >
                    <span>Programma II (B2)</span>
                    <span className="text-[11px] font-semibold">Binnenkort</span>
                  </button>
                </div>
              )}
            </div>
            <div>
              <h5 className="font-bold text-base sm:text-lg leading-tight">Programma I (B1)</h5>
            </div>
            <div>
              <p className="text-xs text-blue-200 hidden sm:block">
                <a href="https://github.com/ilyas9461" target="_blank" rel="noreferrer" className="hover:underline">
                  Spreken – Examen Simulator met AI
                </a>
              </p>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <GebruikerMenu naam="Gebruiker" />
            <button
              type="button"
              aria-label="Hulp"
              title="Help openen"
              onClick={() => setIsHelpOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/20 bg-duo-darkBlue text-white transition-colors hover:bg-white/10"
            >
              <HelpCircle className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {!isNavigationCollapsed && (
          <button
            type="button"
            onClick={() => setIsNavigationCollapsed(true)}
            className="fixed inset-x-0 bottom-0 top-16 z-30 bg-slate-900/30 md:hidden"
            aria-label="Navigatiemenu sluiten"
          />
        )}
        <aside
          className={`z-40 flex shrink-0 flex-col border-r transition-[width] duration-200 ${navigationSidebarColors} ${
            isNavigationCollapsed
              ? "relative w-14 md:sticky md:top-16 md:h-[calc(100vh-4rem)]"
              : "fixed left-0 top-16 bottom-0 w-64 shadow-xl md:sticky md:top-16 md:h-[calc(100vh-4rem)] md:w-60 md:shadow-none"
          }`}
        >
          <div className={`flex items-center ${isNavigationCollapsed ? "justify-center p-2" : "justify-between p-3"}`}>
            {!isNavigationCollapsed && <span className="text-xs font-bold uppercase tracking-wider">Menu</span>}
            <button
              type="button"
              onClick={() => setIsNavigationCollapsed((collapsed) => !collapsed)}
              aria-label={isNavigationCollapsed ? "Zijmenu uitklappen" : "Zijmenu inklappen"}
              aria-expanded={!isNavigationCollapsed}
              title={isNavigationCollapsed ? "Zijmenu uitklappen" : "Zijmenu inklappen"}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${navigationItemColors}`}
            >
              {isNavigationCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          </div>

          <nav aria-label="Hoofdnavigatie" className={`flex flex-col gap-1 pb-3 ${isNavigationCollapsed ? "items-center px-1" : "px-2"}`}>
            <button
              type="button"
              onClick={() => {
                navigateToPage("standaard");
                closeNavigationOnMobile();
              }}
              aria-label="Oefenpagina"
              aria-current={activePage === "standaard" && !showHistory ? "page" : undefined}
              title="Oefenpagina"
              className={`flex items-center gap-3 rounded-lg py-2 text-left text-sm font-semibold transition-colors ${navigationButtonLayout} ${activePage === "standaard" && !showHistory ? navigationActiveColors : navigationItemColors}`}
            >
              <BookOpen className="h-4 w-4 shrink-0" />
              {!isNavigationCollapsed && <span>Oefenpagina</span>}
            </button>
            <button
              type="button"
              onClick={() => {
                navigateToPage("echt-examen");
                closeNavigationOnMobile();
              }}
              aria-label="Echt Examen (16 vragen)"
              aria-current={activePage === "echt-examen" && !showHistory ? "page" : undefined}
              title="/echt-examen – Volledig examen van 16 opdrachten in Facet-UI"
              className={`flex items-center gap-3 rounded-lg py-2 text-left text-sm font-semibold transition-colors ${navigationButtonLayout} ${activePage === "echt-examen" && !showHistory ? navigationActiveColors : navigationItemColors}`}
            >
              <GraduationCap className="h-4 w-4 shrink-0" />
              {!isNavigationCollapsed && <span>Echt Examen (16 vragen)</span>}
            </button>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                setIsFacetRandomGroupModalOpen(true);
                closeNavigationOnMobile();
              }}
              aria-label="Facet Oefenen (Random)"
              aria-current={activePage === "facet-oefenen" && !showHistory ? "page" : undefined}
              title="/facet-oefenen – Willekeurige opdrachten oefenen in Facet-UI"
              className={`flex items-center gap-3 rounded-lg py-2 text-left text-sm font-semibold transition-colors ${navigationButtonLayout} ${activePage === "facet-oefenen" && !showHistory ? navigationActiveColors : navigationItemColors}`}
            >
              <Shuffle className="h-4 w-4 shrink-0" />
              {!isNavigationCollapsed && <span>Facet Oefenen (Random)</span>}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowHistory((prev) => !prev);
                closeNavigationOnMobile();
              }}
              aria-label={`Dashboard (${history.length})`}
              aria-pressed={showHistory}
              title={`Dashboard (${history.length})`}
              className={`flex items-center gap-3 rounded-lg py-2 text-left text-sm font-semibold transition-colors ${navigationButtonLayout} ${showHistory ? navigationActiveColors : navigationItemColors}`}
            >
              <History className="h-4 w-4 shrink-0" />
              {!isNavigationCollapsed && <span>Dashboard ({history.length})</span>}
            </button>
            {activePage === "standaard" && (
              <button
                type="button"
                onClick={() => {
                  setIsEditOpen(true);
                  closeNavigationOnMobile();
                }}
                aria-label="Huidige opdracht bewerken"
                title="Huidige opdracht bewerken"
                className={`flex items-center gap-3 rounded-lg py-2 text-left text-sm font-semibold transition-colors ${navigationButtonLayout} ${navigationItemColors}`}
              >
                <Edit3 className="h-4 w-4 shrink-0" />
                {!isNavigationCollapsed && <span>Bewerken</span>}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsSettingsOpen(true);
                closeNavigationOnMobile();
              }}
              aria-label={!geminiConfigured ? "Gemini instellen" : "Instellingen"}
              title={!geminiConfigured ? "Gemini instellen" : "Instellingen"}
              className={`flex items-center gap-3 rounded-lg py-2 text-left text-sm font-semibold transition-colors ${navigationButtonLayout} ${
                !geminiConfigured ? "bg-amber-400 text-slate-950 hover:bg-amber-300" : navigationItemColors
              }`}
            >
              <Settings className="h-4 w-4 shrink-0" />
              {!isNavigationCollapsed && <span>{!geminiConfigured ? "Gemini instellen" : "Instellingen"}</span>}
            </button>
          </nav>
        </aside>

        <div className="min-w-0 flex-1">
          {isFacetRandomGroupModalOpen && (
            <FacetRandomGroupModal
              groups={randomPracticeGroupOptions}
              initialSelectedGroups={selectedFacetRandomGroups}
              onCancel={() => {
                setIsFacetRandomGroupModalOpen(false);
                if (activePage === "facet-oefenen" && selectedFacetRandomGroups.length === 0) {
                  navigateToPage("standaard");
                }
              }}
              onConfirm={(selectedGroups) => {
                setSelectedFacetRandomGroups(selectedGroups);
                localStorage.setItem(STORAGE_KEYS.FACET_RANDOM_GROUPS, JSON.stringify(selectedGroups));
                sessionStorage.removeItem("nt2_facet_random_session_v2");
                setFacetRandomSessionId((sessionId) => sessionId + 1);
                setIsFacetRandomGroupModalOpen(false);
                navigateToPage("facet-oefenen");
              }}
            />
          )}

          {/* Als Dashboard geopend is vanaf een Facet-pagina, toon het Dashboard */}
          {showHistory && activePage !== "standaard" ? (
            <div className="max-w-7xl w-full mx-auto flex-1 p-4 sm:p-6">
              <ProgressDashboard
                opdrachten={opdrachten}
                history={history}
                exams={exams}
                deriveCategory={deriveSetGroup}
                onSelectOpdracht={(opdrachtId) => {
                  setCurrentId(opdrachtId);
                  setShowHistory(false);
                  navigateToPage("standaard");
                }}
                onDeleteAttempt={handleDeleteAttempt}
                onDeleteAttempts={handleDeleteAttempts}
                onDeleteExam={handleDeleteExam}
                onClose={() => setShowHistory(false)}
              />
            </div>
          ) : activePage === "echt-examen" ? (
            /* Scenario 1: Echt Examen (/echt-examen) in officiële Facet-UI */
            <EchtExamenPage
              opdrachten={opdrachten}
              deriveCategory={deriveCategory}
              geminiConfigured={geminiConfigured}
              modelName={modelName}
              voiceURI={voiceURI}
              speechRate={speechRate}
              onOpenSettings={() => setIsSettingsOpen(true)}
              onExamSaved={(newExam, newAttempts) => {
                setExams((prev) => {
                  const updated = [newExam, ...prev];
                  localStorage.setItem(STORAGE_KEYS.EXAMS, JSON.stringify(updated));
                  return updated;
                });
                if (newAttempts.length > 0) {
                  setHistory((prev) => {
                    const newIds = new Set(newAttempts.map((a) => a.opdrachtId));
                    const updated = [...newAttempts, ...prev.filter((p) => !newIds.has(p.opdrachtId) && p.beoordeling)];
                    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(updated));
                    return updated;
                  });
                }
              }}
              onOpenDashboard={() => setShowHistory(true)}
            />
          ) : activePage === "facet-oefenen" ? (
            /* Scenario 2: Oefenen met Random Opdrachten in officiële Facet-UI (/facet-oefenen) */
            selectedFacetRandomGroups.length > 0 ? (
              <FacetRandomPage
                key={facetRandomSessionId}
                opdrachten={opdrachten}
                deriveCategory={deriveCategory}
                deriveGroup={deriveSetGroup}
                selectedGroups={selectedFacetRandomGroups}
                history={history}
                geminiConfigured={geminiConfigured}
                modelName={modelName}
                voiceURI={voiceURI}
                speechRate={speechRate}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onAttemptSaved={(attempt) => {
                  if (!attempt.beoordeling) return;
                  setHistory((prev) => {
                    const updated = [attempt, ...prev.filter((p) => p.opdrachtId !== attempt.opdrachtId && p.beoordeling)];
                    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(updated));
                    return updated;
                  });
                }}
              />
            ) : null
          ) : (
            /* Bestaande Oefenpagina (volledig intact gelaten!) */
            <div className={`max-w-7xl w-full mx-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-4 sm:p-6 ${isDarkTheme ? "practice-dark-content" : ""}`}>
              {/* Right Sidebar: Assignment Navigator */}
              <aside className={isSidebarCollapsed ? "hidden" : "order-2 min-w-0 flex flex-col gap-4 lg:col-span-4 xl:col-span-3"}>
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <BookOpen className="w-4 h-4 text-duo-blue" />
                      Examenopdrachten ({filteredOpdrachten.length})
                    </h2>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={toggleDarkTheme}
                        aria-label={isDarkTheme ? "Licht thema inschakelen" : "Donker thema inschakelen"}
                        aria-pressed={isDarkTheme}
                        title={isDarkTheme ? "Licht thema inschakelen" : "Donker thema inschakelen"}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        {isDarkTheme ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                        <span>{isDarkTheme ? "Licht thema" : "Donker thema"}</span>
                      </button>
                      <button type="button" onClick={handleCreateNewOpdracht} className="inline-flex items-center gap-1 text-xs font-semibold text-duo-blue hover:underline">
                        <Plus className="w-3.5 h-3.5" /> Nieuw
                      </button>
                    </div>
                  </div>

                  {/* Zoekfunctie op Titel of Opdrachtnaam (bijv. 9/12) */}
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Zoek op Titel of Opdracht (bijv. 9/12)</label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSearchQuery(val);
                        }}
                        placeholder="Typ titel of bijv. Ad appel-opdracht 9/12..."
                        className="w-full rounded-lg border border-slate-300 bg-slate-50 pl-9 pr-8 py-2 text-xs font-medium text-slate-800 focus:bg-white focus:border-duo-blue focus:ring-2 focus:ring-duo-blue/15 outline-none"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                          title="Zoekopdracht wissen"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Categorie / Bestand / Set Filter */}
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Filter op Set / Bestand</label>
                    <select
                      value={selectedCategoryFilter}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedCategoryFilter(val);
                        const matching = opdrachten.filter(
                          (o) => (val === "ALL" || deriveSetGroup(o) === val || deriveCategory(o) === val) && (selectedDeelFilter === "ALL" || o.deel === selectedDeelFilter),
                        );
                        if (matching.length > 0) {
                          setCurrentId(matching[0].id);
                        }
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-duo-blue outline-none"
                    >
                      <option value="ALL">Alle sets & bestanden ({opdrachten.length})</option>
                      {setGroups.map((grp) => {
                        const count = opdrachten.filter((o) => deriveSetGroup(o) === grp).length;
                        return (
                          <option key={grp} value={grp}>
                            {grp} ({count})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* Filter Tabs */}
                  <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-lg text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setSelectedDeelFilter("ALL")}
                      className={`py-1.5 rounded-md transition-colors ${selectedDeelFilter === "ALL" ? "bg-white text-duo-darkBlue shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                    >
                      Alle ({filteredOpdrachten.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedDeelFilter("Deel 1 (Kort)")}
                      className={`py-1.5 rounded-md transition-colors ${
                        selectedDeelFilter === "Deel 1 (Kort)" ? "bg-white text-duo-darkBlue shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Deel 1
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedDeelFilter("Deel 2 (Lang)")}
                      className={`py-1.5 rounded-md transition-colors ${
                        selectedDeelFilter === "Deel 2 (Lang)" ? "bg-white text-duo-darkBlue shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Deel 2
                    </button>
                  </div>

                  {/* Task List grouped by Set / category */}
                  <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
                    {filteredOpdrachten.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500 space-y-2">
                        <p>Geen opdrachten gevonden voor &ldquo;{searchQuery}&rdquo;.</p>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery("");
                            setSelectedCategoryFilter("ALL");
                            setSelectedDeelFilter("ALL");
                          }}
                          className="text-duo-blue font-semibold hover:underline"
                        >
                          Filters wissen
                        </button>
                      </div>
                    ) : (
                      filteredOpdrachten.map((item, idx) => {
                        const isSelected = item.id === currentOpdracht?.id;
                        const bestAttempt = getBestAttemptForOpdracht(item.id);
                        const itemCat = deriveCategory(item);
                        const itemGroup = deriveSetGroup(item);
                        const prevGroup = idx > 0 ? deriveSetGroup(filteredOpdrachten[idx - 1]) : null;
                        const showGroupHeader = itemGroup !== prevGroup;

                        return (
                          <React.Fragment key={item.id}>
                            {showGroupHeader && (
                              <div className="pt-2 pb-1 px-1 sticky top-0 bg-white/95 backdrop-blur-sm z-10 border-b border-slate-100">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-duo-darkBlue">📁 {itemGroup}</span>
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setCurrentId(item.id);
                                setShowHistory(false);
                              }}
                              className={`w-full text-left p-3 rounded-xl border transition-all flex items-start justify-between gap-2 ${
                                isSelected ? "bg-duo-lightBlue border-duo-blue ring-1 ring-duo-blue/30" : "bg-white hover:bg-slate-50 border-slate-200"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${isSelected ? "bg-duo-blue text-white" : "bg-slate-100 text-slate-800"}`}>
                                    {itemCat}
                                  </span>
                                  <span className="text-[11px] font-medium text-slate-500 truncate">{item.deel}</span>
                                </div>
                                <p className="text-sm font-semibold text-slate-900 mt-1 truncate">{item.titel}</p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  #{item.id} • {item.bron}
                                </p>
                              </div>

                              {bestAttempt?.beoordeling && (
                                <span
                                  className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${
                                    bestAttempt.beoordeling.geslaagd ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                                  }`}
                                >
                                  {scoreLabel(bestAttempt.beoordeling)}
                                </span>
                              )}
                            </button>
                          </React.Fragment>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Exam Instructions Box */}
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2 text-xs text-slate-600">
                  <h3 className="font-bold text-slate-800 uppercase tracking-wider">Zo werkt het Staatsexamen B1</h3>
                  <ul className="list-disc list-inside space-y-1.5 leading-relaxed">
                    <li>
                      <strong>Deel 1 (Kort):</strong> Bij sommige opdrachten moet u een kort antwoord geven: één of twee zinnen is genoeg. De spreektijd bij deze opdrachten is
                      steeds <strong>twintig seconden (20 sec)</strong> en de voorbereidingstijd is <strong>vijf seconden (5 sec)</strong>.
                    </li>
                    <li>
                      <strong>Deel 2 (Lang):</strong> Bij andere opdrachten moet u een langer antwoord geven. De spreektijd bij deze opdrachten is steeds{" "}
                      <strong>dertig seconden (30 sec)</strong>. In dit deel krijgt u per opdracht <strong>vijftien seconden (15 sec)</strong> de tijd om uw antwoord voor te
                      bereiden.
                    </li>
                    <li>
                      Na de voorbereidingstijd hoort u een <strong>pieptoon</strong> en start de opname automatisch.
                    </li>
                  </ul>
                </div>
              </aside>

              {/* Main Content Area */}
              <main className={`order-1 min-w-0 space-y-6 ${isSidebarCollapsed ? "lg:col-span-12 xl:col-span-12" : "lg:col-span-8 xl:col-span-9"}`}>
                {showHistory ? (
                  <ProgressDashboard
                    opdrachten={opdrachten}
                    history={history}
                    exams={exams}
                    deriveCategory={deriveSetGroup}
                    onSelectOpdracht={(opdrachtId) => {
                      setCurrentId(opdrachtId);
                      setShowHistory(false);
                    }}
                    onDeleteAttempt={handleDeleteAttempt}
                    onDeleteAttempts={handleDeleteAttempts}
                    onDeleteExam={handleDeleteExam}
                    onClose={() => setShowHistory(false)}
                  />
                ) : currentOpdracht ? (
                  <>
                    {/* Top Assignment Navigation Bar */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-200 text-slate-800">📁 {deriveCategory(currentOpdracht)}</span>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-duo-lightBlue text-duo-darkBlue">{currentOpdracht.deel}</span>
                          <span className="text-xs font-medium text-slate-500">{currentOpdracht.bron}</span>
                        </div>
                        <h2 className="text-xl font-bold text-slate-900 mt-1">
                          Opdracht {currentOpdracht.id}: {currentOpdracht.titel}
                        </h2>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={currentIndex <= 0}
                          onClick={() => currentIndex > 0 && setCurrentId(filteredOpdrachten[currentIndex - 1].id)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700"
                        >
                          <ChevronLeft className="w-4 h-4" /> Vorige
                        </button>
                        <button
                          type="button"
                          disabled={currentIndex >= filteredOpdrachten.length - 1}
                          onClick={() => currentIndex < filteredOpdrachten.length - 1 && setCurrentId(filteredOpdrachten[currentIndex + 1].id)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700"
                        >
                          Volgende <ChevronRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsSidebarCollapsed((collapsed) => !collapsed)}
                          aria-label={isSidebarCollapsed ? "Zijbalk openen" : "Zijbalk inklappen"}
                          aria-expanded={!isSidebarCollapsed}
                          title={isSidebarCollapsed ? "Zijbalk openen" : "Zijbalk inklappen"}
                          className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white p-2 text-slate-700 transition-colors hover:bg-slate-50"
                        >
                          {isSidebarCollapsed ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Exam Task Sheet (DUO / CvTE Style) */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                      {/* Timer Metadata Bar */}
                      <div className="bg-slate-50 border-b border-slate-200 px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold text-slate-600">
                        <div className="flex items-center gap-4">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-4 h-4 text-duo-blue" />
                            Voorbereidingstijd: <strong>{currentOpdracht.voorbereidingstijd_sec} sec</strong>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Mic className="w-4 h-4 text-duo-orange" />
                            Spreektijd: <strong>{currentOpdracht.spreektijd_sec} sec</strong>
                          </span>
                        </div>

                        <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs">
                          <input type="checkbox" checked={autoEvaluate} onChange={(e) => setAutoEvaluate(e.target.checked)} className="rounded text-duo-blue focus:ring-duo-blue" />
                          <span>Direct na opname laten beoordelen door Gemini</span>
                        </label>
                      </div>

                      <div className="p-6 space-y-6">
                        {/* 1. Situatie */}
                        <div className="space-y-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-duo-darkBlue">1. Situatie</span>
                          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-800 text-base leading-relaxed">{currentOpdracht.situatie}</div>
                        </div>

                        {/* Afbeelding(en) bij de opdracht */}
                        {(currentOpdracht.afbeeldingen.length > 0 || currentOpdracht.vraag.toLowerCase().includes("plaatje")) && (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold uppercase tracking-wider text-duo-darkBlue flex items-center gap-1.5">
                                <ImageIcon className="w-4 h-4" />
                                Bijbehorend plaatje
                              </span>
                              <button type="button" onClick={() => setIsEditOpen(true)} className="text-xs text-duo-blue hover:underline font-medium">
                                + Eigen plaatje toevoegen/wijzigen
                              </button>
                            </div>

                            {currentOpdracht.afbeeldingen.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {currentOpdracht.afbeeldingen.map((imgSrc, idx) => (
                                  <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-center">
                                    <button
                                      type="button"
                                      onClick={() => setVergroteAfbeelding(imgSrc)}
                                      className="max-h-64 rounded-lg focus:outline-none focus:ring-2 focus:ring-duo-blue"
                                      title="Afbeelding vergroten"
                                    >
                                      <img src={imgSrc} alt={`Opdracht ${currentOpdracht.id} afbeelding ${idx + 1}`} className="max-h-64 rounded-lg object-contain" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 flex flex-col sm:flex-row items-center gap-4">
                                <div className="w-20 h-20 rounded-xl bg-duo-lightBlue text-duo-blue flex items-center justify-center shrink-0">
                                  <ImageIcon className="w-10 h-10" />
                                </div>
                                <div className="space-y-1 text-center sm:text-left">
                                  <p className="text-sm font-semibold text-slate-800">Visuele hint bij deze opdracht ({currentOpdracht.titel})</p>
                                  <p className="text-xs text-slate-600">
                                    In het voorbeeldantwoord wordt gesuggereerd: <span className="font-medium text-slate-800">"{currentOpdracht.voorbeeldantwoord}"</span>. U kunt
                                    via <strong>Bewerken</strong> een geëxtraheerde afbeelding toevoegen.
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* 2. Gesprekspartner */}
                        <div className="space-y-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-duo-darkBlue">2. Gesprekspartner zegt / vraagt</span>
                          <div
                            className={`p-4 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                              examStep === "speaking_prompt" ? "bg-duo-lightBlue border-duo-blue ring-2 ring-duo-blue/30" : "bg-blue-50/50 border-blue-200"
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`p-2.5 rounded-lg shrink-0 ${
                                  examStep === "speaking_prompt" ? "bg-duo-blue text-white animate-pulse" : "bg-duo-lightBlue text-duo-darkBlue"
                                }`}
                              >
                                <Headphones className="w-5 h-5" />
                              </div>
                              <div>
                                <p className="text-xs font-semibold text-duo-darkBlue uppercase tracking-wide">Luistertekst</p>
                                <p className="text-base font-semibold text-slate-900 mt-0.5">"{currentOpdracht.gesprekspartner_vraag}"</p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                speakDutchText(currentOpdrachtSpraakTekst, {
                                  voiceURI,
                                  rate: speechRate,
                                })
                              }
                              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-blue-50 text-duo-darkBlue border border-blue-200 text-xs font-semibold shrink-0 transition-colors shadow-sm"
                            >
                              <Volume2 className="w-4 h-4 text-duo-blue" />
                              Volledige opdracht voorlezen
                            </button>
                          </div>
                        </div>

                        {/* 3. Opdracht aan de kandidaat */}
                        <div className="space-y-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-duo-orange">3. Uw Opdracht (Spreek na de pieptoon)</span>
                          <div className="p-4 rounded-xl bg-amber-50/70 border-2 border-amber-300 text-slate-900 font-semibold text-base leading-relaxed">
                            {currentOpdracht.vraag}
                          </div>
                        </div>

                        {/* 4. Vereiste CvTE-Beoordelingscriteria voor deze opdracht (Zodat de gebruiker altijd vooraf weet waar op gelet wordt) */}
                        {(() => {
                          const vereist = vereisteCriteriaVoorDeel(currentOpdracht.deel);
                          return (
                            <details open className="group p-4 rounded-xl bg-blue-50/60 border border-blue-200">
                              <summary className="flex flex-wrap cursor-pointer list-none items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5">
                                  <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                                  <span className="text-xs font-bold uppercase tracking-wider text-duo-darkBlue">4. Vereiste Beoordelingscriteria ({vereist.deelTitel})</span>
                                </span>
                                <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-duo-blue text-white">
                                  Voldoende vanaf {vereist.cesuurPunten} / {vereist.maximumPunten} pt
                                </span>
                              </summary>
                              <div className="space-y-2.5 pt-2.5">
                                <p className="text-xs text-slate-700 font-medium">{vereist.korteSamenvatting}</p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                  {vereist.criteria.map((c, idx) => (
                                    <div
                                      key={idx}
                                      className={`p-2.5 rounded-lg border text-xs ${
                                        c.teltMee ? "bg-white border-blue-200/80 text-slate-800" : "bg-slate-50 border-slate-200 text-slate-600"
                                      }`}
                                    >
                                      <div className="flex items-center justify-between font-bold">
                                        <span>{c.naam}</span>
                                        <span className={c.teltMee ? "text-duo-blue" : "text-slate-500"}>
                                          {c.teltMee ? `0 – ${c.maximum} pt` : `0 – ${c.maximum} (informatief)`}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{c.beschrijving}</p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </details>
                          );
                        })()}

                        {/* Interactive Exam Control & Recording Console */}
                        <div className="pt-2">
                          <div className="rounded-2xl bg-slate-900 text-white p-6 space-y-5 shadow-lg">
                            {/* Status & Countdown Display */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  {/* {examStep === "idle" && (
                                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">Klaar om te starten</span>
                              )} */}
                                  {examStep === "speaking_prompt" && (
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-sky-400">
                                      <Volume2 className="w-4 h-4 animate-bounce" />
                                      Gesprekspartner spreekt...
                                    </span>
                                  )}
                                  {examStep === "preparing" && (
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-400">
                                      <Clock className="w-4 h-4 animate-spin" />
                                      Voorbereidingstijd loopt... (Bereid uw antwoord voor)
                                    </span>
                                  )}
                                  {examStep === "recording" && (
                                    <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-400">
                                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
                                      OPNAME LOOPT – Spreek nu duidelijk in de microfoon
                                    </span>
                                  )}
                                  {examStep === "recorded" && (
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                                      <CheckCircle2 className="w-4 h-4" />
                                      Opname voltooid
                                    </span>
                                  )}
                                  {examStep === "evaluating" && (
                                    <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-400">
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                      AI Examinator beoordeelt uw spreekvaardigheid...
                                    </span>
                                  )}
                                  {examStep === "finished" && (
                                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                                      <Sparkles className="w-4 h-4" />
                                      Beoordeling gereed (zie rapport hieronder)
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-slate-400">
                                  {/* {examStep === "idle" && 'Klik op "Start Examenopdracht" voor de volledige DUO-simulatie of neem direct op.'} */}
                                  {examStep === "preparing" && "Na het aftellen hoort u een pieptoon en start de microfoon automatisch."}
                                  {examStep === "recording" && 'Klik op "Stop Opname" zodra u klaar bent met spreken.'}
                                  {(examStep === "recorded" || examStep === "finished") && "U kunt uw opname hieronder terugluisteren of opnieuw proberen."}
                                </p>
                              </div>

                              {/* Timer Widget */}
                              {(examStep === "preparing" || examStep === "recording") && (
                                <div
                                  className={`px-5 py-2.5 rounded-xl font-mono text-2xl font-extrabold flex items-center gap-2 shrink-0 ${
                                    examStep === "recording" ? "bg-rose-600/30 border border-rose-500 text-rose-200" : "bg-amber-500/20 border border-amber-400 text-amber-200"
                                  }`}
                                >
                                  <Clock className="w-5 h-5" />
                                  <span>00:{String(timeLeft).padStart(2, "0")}</span>
                                </div>
                              )}
                            </div>

                            {/* Live Microphone Audio Level Meter */}
                            {examStep === "recording" && (
                              <div className="space-y-1.5">
                                <div className="flex justify-between text-[11px] text-slate-400">
                                  <span>Microfoonniveau</span>
                                  <span>{micLevel}%</span>
                                </div>
                                <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-gradient-to-r from-emerald-400 via-sky-400 to-rose-500 transition-all duration-75"
                                    style={{ width: `${Math.max(6, micLevel)}%` }}
                                  />
                                </div>
                              </div>
                            )}

                            {/* Action Buttons */}
                            <div className="flex flex-wrap items-center gap-3 pt-1">
                              {examStep === "idle" || examStep === "recorded" || examStep === "finished" ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={startFullExamSimulation}
                                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-duo-orange hover:bg-amber-600 text-white font-bold text-sm shadow-md transition-colors"
                                  >
                                    <Play className="w-4 h-4 fill-current" />
                                    {examStep === "idle" ? "Start Examenopdracht (Simulatie)" : "Opnieuw Oefenen (Simulatie)"}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={startRecording}
                                    className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm border border-slate-700 transition-colors"
                                  >
                                    <Mic className="w-4 h-4 text-rose-400" />
                                    Direct Opnemen (Zonder wachttijd)
                                  </button>
                                </>
                              ) : null}

                              {(examStep === "speaking_prompt" || examStep === "preparing") && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      clearTimer();
                                      stopSpeaking();
                                      playExamBeep().then(() => startRecording());
                                    }}
                                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors"
                                  >
                                    <Mic className="w-4 h-4" />
                                    Nu direct spreken
                                  </button>
                                  <button
                                    type="button"
                                    onClick={resetAttemptState}
                                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-medium"
                                  >
                                    <RotateCcw className="w-4 h-4" />
                                    Annuleren
                                  </button>
                                </>
                              )}

                              {examStep === "recording" && (
                                <button
                                  type="button"
                                  onClick={stopRecording}
                                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm shadow-lg transition-colors"
                                >
                                  <Square className="w-4 h-4 fill-current" />
                                  Stop Opname & Verstuur
                                </button>
                              )}

                              {examStep === "recorded" && audioBlob && (
                                <button
                                  type="button"
                                  onClick={() => handleEvaluateAudio()}
                                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-md transition-colors"
                                >
                                  <Sparkles className="w-4 h-4" />
                                  Beoordeel met Gemini AI Examinator
                                </button>
                              )}
                            </div>

                            {/* Audio Playback Bar once recorded */}
                            {audioUrl && (
                              <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="space-y-0.5">
                                  <span className="text-xs font-medium text-slate-300 block">Uw opgenomen antwoord terugluisteren:</span>
                                  {savedAudioPath && <span className="text-[11px] font-mono text-emerald-400 block">✓ Opgeslagen in backend: {savedAudioPath}</span>}
                                </div>
                                <audio controls src={savedAudioPath || audioUrl} className="h-9 w-full sm:w-80 rounded-lg" />
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Error Banner */}
                        {errorMsg && (
                          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-3 text-sm">
                            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                            <div className="flex-1">
                              <p className="font-semibold">Melding</p>
                              <p className="text-xs mt-0.5">{errorMsg}</p>
                            </div>
                          </div>
                        )}

                        {/* Toggleable Sample Answer (Before or without AI evaluation) */}
                        <div className="pt-2 border-t border-slate-200 flex items-center justify-between flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setShowSampleAnswer((prev) => !prev)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-duo-blue transition-colors"
                          >
                            {showSampleAnswer ? (
                              <>
                                <EyeOff className="w-4 h-4" /> Verberg voorbeeldantwoord
                              </>
                            ) : (
                              <>
                                <Eye className="w-4 h-4" /> Bekijk voorbeeldantwoord uit dataset
                              </>
                            )}
                          </button>

                          {showSampleAnswer && (
                            <div className="w-full mt-2 p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
                              <p className="text-sm text-slate-800 italic">"{currentOpdracht.voorbeeldantwoord}"</p>
                              <button
                                type="button"
                                onClick={() =>
                                  speakDutchText(currentOpdracht.voorbeeldantwoord, {
                                    voiceURI,
                                    rate: speechRate,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700 shrink-0"
                              >
                                <Volume2 className="w-3.5 h-3.5 text-duo-blue" /> Luister
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Eerdere opgeslagen opnames & resultaten bij DEZE specifieke opdracht */}
                    {history.filter((h) => h.opdrachtId === currentOpdracht.id).length > 0 && (
                      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                            <History className="w-4 h-4 text-duo-blue" />
                            Opgeslagen opnames & resultaten voor Opdracht #{currentOpdracht.id} ({history.filter((h) => h.opdrachtId === currentOpdracht.id).length})
                          </h3>
                          <button type="button" onClick={() => setShowHistory(true)} className="text-xs font-semibold text-duo-blue hover:underline">
                            Open volledig Voortgang Dashboard →
                          </button>
                        </div>

                        <div className="space-y-2.5">
                          {history
                            .filter((h) => h.opdrachtId === currentOpdracht.id)
                            .map((attempt) => (
                              <div key={attempt.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-2">
                                <div className="flex items-center justify-between flex-wrap gap-2">
                                  <div className="space-y-0.5">
                                    <span className="text-xs font-semibold text-slate-600">{attempt.datum}</span>
                                    {attempt.audioPad && <p className="text-[11px] font-mono text-slate-500">Pad: {attempt.audioPad}</p>}
                                  </div>

                                  {attempt.beoordeling ? (
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                                          attempt.beoordeling.geslaagd ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                                        }`}
                                      >
                                        {attempt.beoordeling.niveauOordeel}
                                      </span>
                                      <span className="text-xs font-extrabold bg-duo-lightBlue text-duo-darkBlue px-2.5 py-1 rounded-lg">{scoreLabel(attempt.beoordeling)}</span>
                                    </div>
                                  ) : (
                                    <span className="text-xs text-slate-500 italic">Audio opgeslagen (niet beoordeeld)</span>
                                  )}
                                </div>

                                {attempt.audioPad && <audio controls src={attempt.audioPad} className="h-8 w-full sm:max-w-md" />}

                                {attempt.beoordeling && (
                                  <p className="text-xs text-slate-700 italic">
                                    "{attempt.beoordeling.transcriptie}" — <span className="not-italic text-slate-600">{attempt.beoordeling.samenvatting}</span>
                                  </p>
                                )}
                              </div>
                            ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : null}
              </main>
            </div>
          )}

          <BeoordelingModal
            isOpen={isBeoordelingOpen}
            onClose={() => setIsBeoordelingOpen(false)}
            resultaat={beoordeling}
            voorbeeldantwoord={currentOpdracht?.voorbeeldantwoord || ""}
            voiceURI={voiceURI}
            speechRate={speechRate}
            opnameURI={savedAudioPath || audioUrl || undefined}
          />

          <AfbeeldingModal src={vergroteAfbeelding} alt={currentOpdracht?.titel || "Afbeelding"} onClose={() => setVergroteAfbeelding(null)} />

          {/* Settings & Dataset Modal */}
          <SettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            isDarkTheme={isDarkTheme}
            onToggleDarkTheme={toggleDarkTheme}
            geminiConfigured={geminiConfigured}
            geminiStatusError={geminiStatusError}
            modelName={modelName}
            onSaveModelName={handleSaveModelName}
            selectedVoiceURI={voiceURI}
            onSaveVoiceURI={handleSaveVoiceURI}
            speechRate={speechRate}
            onSaveSpeechRate={handleSaveSpeechRate}
            opdrachten={opdrachten}
            onImportOpdrachten={handleImportOpdrachten}
            onResetOpdrachten={handleResetOpdrachten}
          />

          {isHelpOpen && (
            <HelpModal
              isDarkTheme={isDarkTheme}
              onClose={() => setIsHelpOpen(false)}
              onOpenSettings={() => setIsSettingsOpen(true)}
            />
          )}

          {/* Edit Current Opdracht Modal */}
          <EditOpdrachtModal
            isOpen={isEditOpen}
            onClose={() => setIsEditOpen(false)}
            opdracht={currentOpdracht}
            categories={categories}
            onSave={(updated) => {
              const withCat = { ...updated, categorie: deriveCategory(updated) };
              handleUpdateOpdracht(withCat);
              if (selectedCategoryFilter !== "ALL" && selectedCategoryFilter !== withCat.categorie) {
                setSelectedCategoryFilter(withCat.categorie);
              }
            }}
            onDelete={handleDeleteOpdracht}
          />
        </div>
      </div>
    </div>
  );
}
export default App;
