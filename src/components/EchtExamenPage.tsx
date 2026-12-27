import React, { useState, useCallback } from 'react';
import {
  Award,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Volume2,
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
} from 'lucide-react';
import {
  AfgelegdExamen,
  BeoordelingResultaat,
  ExamenVraagResultaat,
  OefenPoging,
  Opdracht,
} from '../types';
import { FacetExamView } from './FacetExamView';
import {
  evaluateSpeakingAudio,
  isGeminiQuotaError,
  GeminiQuotaError,
} from '../services/geminiService';
import { saveRecordingToBackend, saveExamToBackend } from '../services/backendService';
import { speakDutchText } from '../services/ttsService';
import {
  MAXIMUM_EXAMEN_2025,
  cvteSchaalscore,
  legeBeoordeling,
  lijstScores,
  scoreLabel,
  totaalPuntenVoorExamen,
} from '../services/beoordelingModel';

interface EchtExamenPageProps {
  opdrachten: Opdracht[];
  deriveCategory: (o: Opdracht) => string;
  geminiConfigured: boolean;
  modelName: string;
  voiceURI: string;
  speechRate: number;
  onOpenSettings: () => void;
  onExamSaved: (examen: AfgelegdExamen, newAttempts: OefenPoging[]) => void;
  onOpenDashboard: () => void;
}

function buildRandom16Exam(opdrachten: Opdracht[]): Opdracht[] {
  const deel1 = opdrachten.filter((o) => !o.deel.includes('2'));
  const deel2 = opdrachten.filter((o) => o.deel.includes('2'));

  const shuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const chosen1 = shuffle(deel1).slice(0, 8);
  const chosen2 = shuffle(deel2).slice(0, 8);
  return [...chosen1, ...chosen2];
}

export const EchtExamenPage: React.FC<EchtExamenPageProps> = ({
  opdrachten,
  deriveCategory,
  geminiConfigured,
  modelName,
  voiceURI,
  speechRate,
  onOpenSettings,
  onExamSaved,
  onOpenDashboard,
}) => {
  const [examQuestions, setExamQuestions] = useState<Opdracht[]>(() =>
    buildRandom16Exam(opdrachten)
  );
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [recordedMap, setRecordedMap] = useState<
    Record<number, { blob: Blob; url: string; audioPad?: string }>
  >({});
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [evalProgressText, setEvalProgressText] = useState<string>('');
  const [finishedExam, setFinishedExam] = useState<AfgelegdExamen | null>(null);
  const [expandedVraagNr, setExpandedVraagNr] = useState<number | null>(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleStartNewExam = () => {
    setExamQuestions(buildRandom16Exam(opdrachten));
    setCurrentIdx(0);
    setRecordedMap({});
    setFinishedExam(null);
    setErrorMsg(null);
  };

  const handleQuestionRecorded = useCallback(
    (questionIndex: number, blob: Blob, audioUrl: string) => {
      const opdr = examQuestions[questionIndex];
      if (!opdr) return;

      // Bewaar opname in geheugen tijdens het examen; pas bij inleveren & AI-beoordeling opslaan in server/recordings/
      setRecordedMap((prev) => ({
        ...prev,
        [questionIndex]: {
          blob,
          url: audioUrl,
        },
      }));
    },
    [examQuestions]
  );

  const handleFinishAndEvaluateExam = async () => {
    if (!geminiConfigured) {
      setErrorMsg(
        'Configureer GEMINI_API_KEY in het serverbestand .env.local en herstart de app.'
      );
      onOpenSettings();
      return;
    }

    setIsEvaluating(true);
    setErrorMsg(null);

    const vraagResultaten: ExamenVraagResultaat[] = [];
    const savedAttempts: OefenPoging[] = [];

    try {
      for (let i = 0; i < examQuestions.length; i++) {
        const q = examQuestions[i];
        const rec = recordedMap[i];
        setEvalProgressText(`Vraag ${i + 1} van ${examQuestions.length} beoordelen...`);

        let beoordeling: BeoordelingResultaat | null = null;
        let savedAudioPad: string | undefined = rec?.audioPad || rec?.url;

        if (rec?.blob) {
          try {
            beoordeling = await evaluateSpeakingAudio({
              modelName,
              opdracht: q,
              audioBlob: rec.blob,
            });
          } catch (err) {
            if (isGeminiQuotaError(err)) throw err;
            beoordeling = legeBeoordeling(
              q,
              '[Kon deze opname niet beoordelen]',
              'Er trad een fout op bij het beoordelen van deze vraag.'
            );
          }

          const savedWithEval = await saveRecordingToBackend({
            pogingId: `exam_${Date.now()}_q${i + 1}`,
            opdracht: q,
            categorie: deriveCategory(q),
            audioBlob: rec.blob,
            beoordeling,
          });
          if (savedWithEval) {
            savedAudioPad = savedWithEval.audioPad || savedAudioPad;
            savedAttempts.push(savedWithEval);
          }
        } else {
          beoordeling = legeBeoordeling(
            q,
            '[Geen antwoord ingesproken]',
            'U heeft bij deze vraag geen antwoord opgenomen.'
          );
          beoordeling.verbeterpunten = ['Spreek altijd een kort antwoord in binnen de spreektijd.'];
        }

        vraagResultaten.push({
          vraagNummer: i + 1,
          opdrachtId: q.id,
          opdrachtTitel: q.titel,
          deel: q.deel,
          situatie: q.situatie,
          gesprekspartner_vraag: q.gesprekspartner_vraag,
          vraag: q.vraag,
          voorbeeldantwoord: q.voorbeeldantwoord,
          afbeeldingen: q.afbeeldingen,
          audioPad: savedAudioPad,
          beoordeling,
        });
      }
    } catch (err) {
      setIsEvaluating(false);
      setEvalProgressText('');
      if (err instanceof GeminiQuotaError) {
        const waitText = err.retryDelaySeconds
          ? ` Probeer over ongeveer ${Math.ceil(err.retryDelaySeconds / 60)} minuten opnieuw.`
          : '';
        setErrorMsg(
          `Het dagelijkse Gemini-quotalimiet is bereikt. Kies een betaald Gemini-plan of probeer het later opnieuw.${waitText}`
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Het examen kon niet worden beoordeeld.');
      }
      return;
    }

    const rawExamenTotaal = totaalPuntenVoorExamen(vraagResultaten.map((v) => v.beoordeling));
    const examenScore = cvteSchaalscore(rawExamenTotaal);
    const answeredItems = vraagResultaten.filter(
      (v) => v.beoordeling && v.beoordeling.transcriptie !== '[Geen antwoord ingesproken]'
    );
    const gemiddeldCijfer = Math.max(1, Math.min(10, 1 + (rawExamenTotaal / MAXIMUM_EXAMEN_2025) * 9));
    const geslaagd = examenScore >= 500;

    const examenRecord: AfgelegdExamen = {
      id: `examen_${Date.now()}`,
      titel: `Staatsexamen NT2 Spreken I (${answeredItems.length}/16 beantwoord)`,
      datum: new Date().toLocaleString('nl-NL'),
      examenScore,
      gemiddeldCijfer: Number(gemiddeldCijfer.toFixed(1)),
      geslaagd,
      behaaldePuntenTotaal: rawExamenTotaal,
      maxPuntenTotaal: MAXIMUM_EXAMEN_2025,
      vragen: vraagResultaten,
    };

    await saveExamToBackend(examenRecord);
    onExamSaved(examenRecord, savedAttempts);
    setFinishedExam(examenRecord);
    setIsEvaluating(false);
    setEvalProgressText('');
  };

  // Als het examen is afgerond, toon het officiële CvTE Examenrapport
  if (finishedExam) {
    return (
      <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Samenvattingskaart (Cesuur = 500) */}
        <div
          className={`rounded-2xl border-2 p-6 shadow-md ${
            finishedExam.geslaagd
              ? 'bg-emerald-50/90 border-emerald-400'
              : 'bg-rose-50/90 border-rose-300'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-white shadow-sm">
                {finishedExam.geslaagd ? (
                  <span className="text-emerald-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> GESLAAGD (B1-Niveau Behaald)
                  </span>
                ) : (
                  <span className="text-rose-700 flex items-center gap-1.5">
                    <XCircle className="w-4 h-4" /> NIET GESLAAGD (Onder Cesuur 500)
                  </span>
                )}
              </div>
              <h2 className="text-2xl font-extrabold text-slate-900 pt-1">
                Officieel Examenrapport – Staatsexamen NT2 Spreken I
              </h2>
              <p className="text-xs text-slate-600">
                Afgelegd op {finishedExam.datum} • Opgeslagen onder &ldquo;Afgelegde Examens&rdquo; op uw Dashboard
              </p>
            </div>

            <div className="flex items-center gap-4 bg-white px-5 py-3 rounded-xl border border-slate-200 shadow-sm">
              <div className="text-center">
                <span className="text-[11px] font-bold uppercase text-slate-500 block">
                  CvTE Schaalscore
                </span>
                <span
                  className={`text-3xl font-extrabold ${
                    finishedExam.geslaagd ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {finishedExam.examenScore}
                </span>
                <span className="text-[11px] text-slate-500 block">Cesuur: 500</span>
              </div>
              <div className="h-10 w-px bg-slate-200" />
              <div className="text-center">
                <span className="text-[11px] font-bold uppercase text-slate-500 block">
                  Behaalde Punten
                </span>
                <span className="text-2xl font-extrabold text-slate-900">
                  {finishedExam.behaaldePuntenTotaal ?? 0} / {finishedExam.maxPuntenTotaal ?? 128}
                </span>
                <span className="text-[11px] text-slate-500 block">Vereist: ≥ 73 pt</span>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onOpenDashboard}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#3b1d5e] hover:bg-[#4e287a] text-white text-xs font-bold shadow-sm transition-colors"
            >
              <LayoutDashboard className="w-4 h-4" />
              Bekijk in Dashboard (Afgelegde Examens)
            </button>

            <button
              type="button"
              onClick={handleStartNewExam}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-bold transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Nieuw Examen van 16 Vragen Starten
            </button>
          </div>
        </div>

        {/* Gedetailleerde uitwerking per vraag (1 t/m 16) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Award className="w-5 h-5 text-[#3b1d5e]" />
              Resultaten & Audio per Examenvraag (1 t/m 16)
            </h3>
            <span className="text-xs text-slate-500">
              Klik op een vraag om uw opname, transcriptie en B1-feedback te openen
            </span>
          </div>

          <div className="space-y-3">
            {finishedExam.vragen.map((vr) => {
              const isExpanded = expandedVraagNr === vr.vraagNummer;
              const score = vr.beoordeling ? scoreLabel(vr.beoordeling) : '0';
              const passed = vr.beoordeling?.geslaagd;

              return (
                <div
                  key={vr.vraagNummer}
                  className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50/60"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedVraagNr(isExpanded ? null : vr.vraagNummer)
                    }
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-100/80 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-[#3b1d5e] text-white font-bold text-xs flex items-center justify-center shrink-0">
                        {vr.vraagNummer}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {vr.opdrachtTitel}
                        </p>
                        <p className="text-xs text-slate-500">
                          {vr.deel} • Opdracht #{vr.opdrachtId}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                          passed
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {vr.beoordeling?.niveauOordeel || 'Onvoldoende'}
                      </span>
                      <span className="text-sm font-extrabold px-2.5 py-1 rounded bg-white border border-slate-200 text-slate-900">
                        {score}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-slate-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-slate-500" />
                      )}
                    </div>
                  </button>

                  {isExpanded && vr.beoordeling && (
                    <div className="p-4 bg-white border-t border-slate-200 space-y-4 text-xs">
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                        <p className="text-slate-700">
                          <strong>Situatie:</strong> {vr.situatie}
                        </p>
                        <p className="text-slate-700">
                          <strong>Opdracht:</strong> {vr.vraag}
                        </p>
                      </div>

                      {vr.audioPad && (
                        <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-lg bg-purple-50/60 border border-purple-200">
                          <span className="font-semibold text-[#3b1d5e]">
                            Uw opname ({vr.audioPad}):
                          </span>
                          <audio controls src={vr.audioPad} className="h-8 w-64" />
                        </div>
                      )}

                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <strong>Transcriptie van uw antwoord:</strong>{' '}
                        <span className="italic">"{vr.beoordeling.transcriptie}"</span>
                        <p className="mt-1 text-slate-600">{vr.beoordeling.samenvatting}</p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {lijstScores(vr.beoordeling).map((crit, idx) => (
                          <div
                            key={idx}
                            className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/50"
                          >
                            <div className="flex justify-between font-bold text-slate-800">
                              <span>{crit.naam}</span>
                              <span className="text-[#3b1d5e]">{crit.score} / {crit.maximum}</span>
                            </div>
                            <p className="text-slate-600 mt-1">{crit.toelichting}</p>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1">
                          <div className="flex items-center justify-between">
                            <strong className="text-emerald-900">
                              Verbeterd B1-antwoord (AI):
                            </strong>
                            <button
                              type="button"
                              onClick={() =>
                                speakDutchText(vr.beoordeling!.verbeterdAntwoordB1, {
                                  voiceURI,
                                  rate: speechRate,
                                })
                              }
                              className="inline-flex items-center gap-1 text-emerald-800 hover:underline font-semibold"
                            >
                              <Volume2 className="w-3.5 h-3.5" /> Luister
                            </button>
                          </div>
                          <p className="italic text-emerald-950">
                            "{vr.beoordeling.verbeterdAntwoordB1}"
                          </p>
                        </div>

                        <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 space-y-1">
                          <div className="flex items-center justify-between">
                            <strong className="text-blue-900">
                              Voorbeeldantwoord (Correctievoorschrift):
                            </strong>
                            <button
                              type="button"
                              onClick={() =>
                                speakDutchText(vr.voorbeeldantwoord, {
                                  voiceURI,
                                  rate: speechRate,
                                })
                              }
                              className="inline-flex items-center gap-1 text-blue-800 hover:underline font-semibold"
                            >
                              <Volume2 className="w-3.5 h-3.5" /> Luister
                            </button>
                          </div>
                          <p className="italic text-blue-950">"{vr.voorbeeldantwoord}"</p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  const completedSet = new Set(Object.keys(recordedMap).map(Number));

  return (
    <FacetExamView
      mode="echt-examen"
      headerTitle="Staatsexamen Nt2: Oefenexamen Spreken I"
      questions={examQuestions}
      currentQuestionIndex={currentIdx}
      onSelectQuestionIndex={setCurrentIdx}
      completedQuestionIndices={completedSet}
      voiceURI={voiceURI}
      speechRate={speechRate}
      onQuestionRecorded={handleQuestionRecorded}
      onFinishFullExam={handleFinishAndEvaluateExam}
      isEvaluatingFullExam={isEvaluating}
      evaluationProgressText={evalProgressText}
      recordedBlobsByIndex={recordedMap}
      errorMsg={errorMsg}
    />
  );
};
