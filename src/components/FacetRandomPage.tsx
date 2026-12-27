import React, { useState, useEffect, useCallback } from 'react';
import { BeoordelingResultaat, OefenPoging, Opdracht } from '../types';
import { FacetExamView } from './FacetExamView';
import { evaluateSpeakingAudio, isGeminiQuotaError } from '../services/geminiService';
import { saveRecordingToBackend } from '../services/backendService';
import { playResultReadyChime, prepareAudioNotifications } from '../services/ttsService';

interface FacetRandomPageProps {
  opdrachten: Opdracht[];
  deriveCategory: (o: Opdracht) => string;
  deriveGroup: (o: Opdracht) => string;
  selectedGroups: string[];
  history: OefenPoging[];
  geminiConfigured: boolean;
  modelName: string;
  voiceURI: string;
  speechRate: number;
  onOpenSettings: () => void;
  onAttemptSaved: (attempt: OefenPoging) => void;
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const RANDOM_SESSION_STORAGE_KEY = 'nt2_facet_random_session_v2';

function readCompletedAssignmentIds(history: OefenPoging[]): Set<number> {
  return new Set<number>(
    history
      .filter((attempt) => attempt.beoordeling)
      .map((attempt) => attempt.opdrachtId)
  );
}

function pickRandomSet(
  opdrachten: Opdracht[],
  selectedGroups: string[],
  deriveGroup: (o: Opdracht) => string,
  usedAssignmentIds: Set<number> = new Set()
): Opdracht[] {
  const selectedGroupSet = new Set(selectedGroups);
  const selectedAssignments = opdrachten.filter(
    (opdracht) => selectedGroupSet.has(deriveGroup(opdracht)) && !usedAssignmentIds.has(opdracht.id)
  );
  if (selectedAssignments.length === 0) {
    return [];
  }

  const shortAssignments = shuffle(
    selectedAssignments.filter((opdracht) => !opdracht.deel?.includes('2'))
  );
  const longAssignments = shuffle(
    selectedAssignments.filter((opdracht) => opdracht.deel?.includes('2'))
  );
  const selectedShort = shortAssignments.slice(0, 8);
  const selectedLong = longAssignments.slice(0, 8);
  let batch = shuffle([...selectedShort, ...selectedLong]);

  // If 8 short and 8 long are not both available, use all remaining
  // selected assignments instead of stopping or throwing an error.
  if (batch.length < 16 && selectedAssignments.length > batch.length) {
    const remaining = selectedAssignments.filter(
      (opdracht) => !batch.some((selected) => selected.id === opdracht.id)
    );
    batch = shuffle([...batch, ...remaining]);
  }

  return shuffle(batch);
}

export const FacetRandomPage: React.FC<FacetRandomPageProps> = ({
  opdrachten,
  deriveCategory,
  deriveGroup,
  selectedGroups,
  history,
  geminiConfigured,
  modelName,
  voiceURI,
  speechRate,
  onOpenSettings,
  onAttemptSaved,
}) => {
  const [randomList, setRandomList] = useState<Opdracht[]>(() => {
    const completedIds = readCompletedAssignmentIds(history);
    try {
      const saved = JSON.parse(sessionStorage.getItem(RANDOM_SESSION_STORAGE_KEY) || '{}');
      if (Array.isArray(saved.randomList) && saved.randomList.length > 0) {
        const availableSavedList = saved.randomList.filter(
          (opdracht: Opdracht) => !completedIds.has(opdracht.id)
        );
        if (availableSavedList.length > 0) {
          return availableSavedList;
        }
      }
    } catch {
      // ignore
    }
    return pickRandomSet(opdrachten, selectedGroups, deriveGroup, completedIds);
  });
  const [usedAssignmentIds, setUsedAssignmentIds] = useState<Set<number>>(() => {
    return readCompletedAssignmentIds(history);
  });
  const [currentIdx, setCurrentIdx] = useState<number>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(RANDOM_SESSION_STORAGE_KEY) || '{}');
      return Number.isInteger(saved.currentIdx) ? saved.currentIdx : 0;
    } catch {
      return 0;
    }
  });
  const [recordedMap, setRecordedMap] = useState<
    Record<number, { blob: Blob; url: string; pogingId?: string; audioPad?: string }>
  >({});
  const [evalByIndex, setEvalByIndex] = useState<Record<number, BeoordelingResultaat>>({});
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    sessionStorage.setItem(
      RANDOM_SESSION_STORAGE_KEY,
      JSON.stringify({
        randomList,
        currentIdx,
      })
    );
  }, [randomList, usedAssignmentIds, currentIdx]);

  useEffect(() => {
    setUsedAssignmentIds(readCompletedAssignmentIds(history));
  }, [history]);

  const currentOpdracht = randomList[currentIdx] || randomList[0];

  const handleQuestionRecorded = useCallback(
    (questionIndex: number, blob: Blob, audioUrl: string) => {
      const opdr = randomList[questionIndex];
      if (!opdr) return;

      // Bewaar opname lokaal; pas opslaan op server/dashboard NA AI-beoordeling
      setRecordedMap((prev) => ({
        ...prev,
        [questionIndex]: {
          blob,
          url: audioUrl,
        },
      }));
    },
    [randomList]
  );

  const handleEvaluateSingle = async (blob: Blob) => {
    if (!currentOpdracht) return;
    if (!geminiConfigured) {
      setErrorMsg(
        'Configureer GEMINI_API_KEY in het serverbestand .env.local en herstart de app.'
      );
      onOpenSettings();
      return;
    }

    setIsEvaluating(true);
    setErrorMsg(null);
    prepareAudioNotifications();

    try {
      const result = await evaluateSpeakingAudio({
        modelName,
        opdracht: currentOpdracht,
        audioBlob: blob,
      });

      void playResultReadyChime();
      setEvalByIndex((prev) => ({ ...prev, [currentIdx]: result }));

      const pogingId = `facet_rand_${Date.now()}`;
      const saved = await saveRecordingToBackend({
        pogingId,
        opdracht: currentOpdracht,
        categorie: deriveCategory(currentOpdracht),
        audioBlob: blob,
        beoordeling: result,
      });

      if (saved) {
        setRecordedMap((prev) => ({
          ...prev,
          [currentIdx]: {
            blob,
            url: saved.audioPad || prev[currentIdx]?.url || '',
            pogingId,
            audioPad: saved.audioPad,
          },
        }));
        setUsedAssignmentIds((prev) => {
          const updated = new Set(prev);
          updated.add(currentOpdracht.id);
          return updated;
        });
        onAttemptSaved(saved);
      }
    } catch (err) {
      setErrorMsg(
        isGeminiQuotaError(err)
          ? 'Het dagelijkse Gemini-quotalimiet is bereikt. Kies een betaald plan of probeer het later opnieuw.'
          : err instanceof Error
            ? err.message
            : 'Er is een fout opgetreden bij de AI-beoordeling.'
      );
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleNextRandomQuestion = () => {
    setErrorMsg(null);
    if (currentIdx + 1 < randomList.length) {
      setCurrentIdx(currentIdx + 1);
    } else {
      handleChooseAgain();
    }
  };

  const handleChooseAgain = () => {
    setErrorMsg(null);
    const nextList = pickRandomSet(
      opdrachten,
      selectedGroups,
      deriveGroup,
      usedAssignmentIds
    );
    if (nextList.length === 0) {
      setErrorMsg('Alle geselecteerde opdrachten zijn voltooid.');
      return;
    }
    setRandomList(nextList);
    setCurrentIdx(0);
    setRecordedMap({});
    setEvalByIndex({});
  };

  const completedSet = new Set(Object.keys(recordedMap).map(Number));

  return (
    <FacetExamView
      mode="facet-oefenen"
      headerTitle="Staatsexamen Nt2: Openbaar examen Spreken I (Random Oefenen)"
      questions={randomList}
      currentQuestionIndex={currentIdx}
      onSelectQuestionIndex={(idx) => {
        setErrorMsg(null);
        setCurrentIdx(idx);
      }}
      completedQuestionIndices={completedSet}
      voiceURI={voiceURI}
      speechRate={speechRate}
      onQuestionRecorded={handleQuestionRecorded}
      recordedBlobsByIndex={recordedMap}
      onEvaluateSingle={handleEvaluateSingle}
      singleEvaluationResult={evalByIndex[currentIdx] || null}
      isEvaluatingSingle={isEvaluating}
      onNextRandomQuestion={handleNextRandomQuestion}
      onChooseAgain={handleChooseAgain}
      errorMsg={errorMsg}
    />
  );
};
