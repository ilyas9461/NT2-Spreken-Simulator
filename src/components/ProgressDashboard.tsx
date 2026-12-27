import React, { useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Mic,
  Award,
  FolderOpen,
  Trash2,
  ExternalLink,
  Volume2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  XCircle,
} from 'lucide-react';
import { AfgelegdExamen, OefenPoging, Opdracht } from '../types';
import { lijstScores, puntenAandeel, scoreLabel } from '../services/beoordelingModel';

interface ProgressDashboardProps {
  opdrachten: Opdracht[];
  history: OefenPoging[];
  exams?: AfgelegdExamen[];
  deriveCategory: (o: Opdracht) => string;
  onSelectOpdracht: (opdrachtId: number) => void;
  onDeleteAttempt: (pogingId: string) => void;
  onDeleteAttempts: (pogingIds: string[]) => Promise<{ deletedCount: number; failedCount: number }>;
  onDeleteExam?: (examenId: string) => void;
  onClose: () => void;
}

export const ProgressDashboard: React.FC<ProgressDashboardProps> = ({
  opdrachten,
  history,
  exams = [],
  deriveCategory,
  onSelectOpdracht,
  onDeleteAttempt,
  onDeleteAttempts,
  onDeleteExam,
  onClose,
}) => {
  const [filterCat, setFilterCat] = useState<string>('ALL');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isDeletingCategoryAttempts, setIsDeletingCategoryAttempts] = useState(false);
  const [deleteCategoryError, setDeleteCategoryError] = useState<string | null>(null);
  const [expandedExamId, setExpandedExamId] = useState<string | null>(
    () => exams[0]?.id || null
  );

  const totalOpdrachten = opdrachten.length;
  const completedOpdrachtIds = new Set(history.map((h) => h.opdrachtId));
  const passedOpdrachtIds = new Set(
    history.filter((h) => h.beoordeling?.geslaagd).map((h) => h.opdrachtId)
  );

  const evaluatedAttempts = history.filter((h) => h.beoordeling);
  const avgScore =
    evaluatedAttempts.length > 0
      ? evaluatedAttempts.reduce((sum, h) => sum + puntenAandeel(h.beoordeling!), 0) /
        evaluatedAttempts.length
      : 0;

  const progressPct =
    totalOpdrachten > 0
      ? Math.round((completedOpdrachtIds.size / totalOpdrachten) * 100)
      : 0;

  // Categorieën overzicht
  const categories = Array.from(new Set(opdrachten.map((o) => deriveCategory(o))));
  const categoryStats = categories.map((cat) => {
    const catOpdrachten = opdrachten.filter((o) => deriveCategory(o) === cat);
    const catIds = new Set(catOpdrachten.map((o) => o.id));
    const catDone = Array.from(completedOpdrachtIds).filter((id) => catIds.has(id)).length;
    const catPassed = Array.from(passedOpdrachtIds).filter((id) => catIds.has(id)).length;
    const pct = catOpdrachten.length > 0 ? Math.round((catDone / catOpdrachten.length) * 100) : 0;
    return {
      cat,
      total: catOpdrachten.length,
      done: catDone,
      passed: catPassed,
      pct,
    };
  });

  const filteredHistory = history.filter((item) => {
    if (filterCat === 'ALL') return true;
    const opdr = opdrachten.find((o) => o.id === item.opdrachtId);
    const cat = opdr ? deriveCategory(opdr) : item.categorie || '';
    return cat === filterCat;
  });

  const handleDeleteCategoryAttempts = async () => {
    if (filterCat === 'ALL' || filteredHistory.length === 0 || isDeletingCategoryAttempts) return;
    const confirmed = window.confirm(
      `Weet u zeker dat u alle ${filteredHistory.length} opgeslagen opname(s) en beoordeling(en) van "${filterCat}" wilt verwijderen? Dit kan niet ongedaan worden gemaakt.`
    );
    if (!confirmed) return;

    setIsDeletingCategoryAttempts(true);
    setDeleteCategoryError(null);
    try {
      const result = await onDeleteAttempts(filteredHistory.map((attempt) => attempt.id));
      if (result.failedCount > 0) {
        setDeleteCategoryError(
          `${result.deletedCount} verwijderd; ${result.failedCount} konden niet worden verwijderd. Probeer het opnieuw.`
        );
      }
    } catch {
      setDeleteCategoryError('Verwijderen is mislukt. Probeer het opnieuw.');
    } finally {
      setIsDeletingCategoryAttempts(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-duo-blue" />
            Voortgang Dashboard & Opgeslagen Opnames
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Alle audio-opnames worden lokaal opgeslagen in{' '}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
              server/recordings/
            </code>{' '}
            en gekoppeld aan de bijbehorende opdracht in{' '}
            <code className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
              server/data/resultaten.json
            </code>
            .
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg bg-duo-blue hover:bg-duo-darkBlue text-white text-xs sm:text-sm font-semibold transition-colors"
        >
          Terug naar Examenopdracht
        </button>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Geoefende Opdrachten</span>
            <CheckCircle2 className="w-4 h-4 text-duo-blue" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900">
              {completedOpdrachtIds.size}
            </span>
            <span className="text-xs text-slate-500">/ {totalOpdrachten} ({progressPct}%)</span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-duo-blue rounded-full transition-all"
              style={{ width: `${Math.min(100, progressPct)}%` }}
            />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>B1 Behaald (Voldoende)</span>
            <Award className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-emerald-700">
              {passedOpdrachtIds.size}
            </span>
            <span className="text-xs text-slate-500">opdrachten geslaagd</span>
          </div>
          <p className="text-[11px] text-slate-500">
            Op basis van de hoogste poging per opdracht
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Gemiddelde Score</span>
            <BarChart3 className="w-4 h-4 text-duo-orange" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900">
              {evaluatedAttempts.length > 0 ? `${Math.round(avgScore * 100)}%` : '-'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Over {evaluatedAttempts.length} beoordeelde opnames
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
            <span>Opgeslagen Audio</span>
            <Mic className="w-4 h-4 text-duo-blue" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900">{history.length}</span>
            <span className="text-xs text-slate-500">opnames in server/recordings/</span>
          </div>
          <p className="text-[11px] text-slate-500">Direct terug te luisteren</p>
        </div>
      </div>

      {/* Sectie: Afgelegde Examens (16 vragen per volledig examen) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-[#3b1d5e]" />
              Afgelegde Examens ({exams.length})
            </h3>
            <p className="text-xs text-slate-500">
              Volledige examens van 16 opdrachten (8× Deel 1 + 8× Deel 2) met CvTE-schaalscore (cesuur = 500) en alle audio-opnames per vraag.
            </p>
          </div>
        </div>

        {exams.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
            U heeft nog geen volledig examen van 16 vragen afgelegd. Klik bovenin het menu op{' '}
            <strong>Echt Examen (16 vragen)</strong> om een officieel oefenexamen te starten!
          </div>
        ) : (
          <div className="space-y-4">
            {exams.map((ex) => {
              const isExOpen = expandedExamId === ex.id;
              return (
                <div
                  key={ex.id}
                  className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50/70"
                >
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3 bg-white">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-extrabold px-2.5 py-0.5 rounded-full ${
                            ex.geslaagd
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {ex.geslaagd ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" /> GESLAAGD (Score: {ex.examenScore})
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3.5 h-3.5" /> NIET GESLAAGD (Score: {ex.examenScore})
                            </>
                          )}
                        </span>
                        <span className="text-xs text-slate-500">{ex.datum}</span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900">{ex.titel}</h4>
                      <p className="text-xs text-slate-500">
                        CvTE Schaalscore: <strong>{ex.examenScore}</strong> (cesuur 500)
                        {typeof ex.behaaldePuntenTotaal === 'number' && (
                          <>
                            {' '}
                            • Punten: <strong>{ex.behaaldePuntenTotaal} / {ex.maxPuntenTotaal ?? 128} pt</strong> (vereist ≥ 73 pt)
                          </>
                        )}{' '}
                        • Gemiddeld cijfer: <strong>{ex.gemiddeldCijfer.toFixed(1)} / 10</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedExamId(isExOpen ? null : ex.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#3b1d5e] hover:bg-[#4e287a] text-white text-xs font-semibold transition-colors"
                      >
                        {isExOpen ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" /> Verberg 16 vragen
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" /> Bekijk alle 16 vragen & audio
                          </>
                        )}
                      </button>

                      {onDeleteExam && (
                        <button
                          type="button"
                          onClick={() => onDeleteExam(ex.id)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
                          title="Verwijder dit examen"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isExOpen && (
                    <div className="p-4 border-t border-slate-200 space-y-3">
                      {ex.vragen.map((vr) => (
                        <div
                          key={vr.vraagNummer}
                          className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded bg-[#3b1d5e] text-white font-bold flex items-center justify-center">
                                {vr.vraagNummer}
                              </span>
                              <span className="font-bold text-slate-900">
                                {vr.opdrachtTitel}
                              </span>
                              <span className="text-slate-500">({vr.deel})</span>
                            </div>

                            {vr.beoordeling && (
                              <div className="flex items-center gap-2">
                                <span
                                  className={`font-bold px-2 py-0.5 rounded-full ${
                                    vr.beoordeling.geslaagd
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {vr.beoordeling.niveauOordeel}
                                </span>
                                <span className="font-extrabold text-duo-darkBlue bg-duo-lightBlue px-2 py-0.5 rounded">
                                  {scoreLabel(vr.beoordeling)}
                                </span>
                              </div>
                            )}
                          </div>

                          {vr.audioPad && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <span className="text-slate-600 font-medium">
                                Audio ({vr.audioPad}):
                              </span>
                              <audio controls src={vr.audioPad} className="h-8 w-64" />
                            </div>
                          )}

                          {vr.beoordeling && (
                            <div className="space-y-1 text-slate-700 pt-1">
                              <p className="italic">
                                <strong>Transcriptie:</strong> "{vr.beoordeling.transcriptie}"
                              </p>
                              <p className="text-slate-600">{vr.beoordeling.samenvatting}</p>
                              {vr.beoordeling.verbeterdAntwoordB1 && (
                                <p className="text-emerald-800 bg-emerald-50 px-2.5 py-1.5 rounded border border-emerald-200">
                                  <strong>Verbeterd B1-antwoord:</strong> "
                                  {vr.beoordeling.verbeterdAntwoordB1}"
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Voortgang per Bestand / Categorie */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
          <FolderOpen className="w-4 h-4 text-duo-blue" />
          Voortgang per Bestand / Categorie
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {categoryStats.map((st) => (
            <button
              key={st.cat}
              type="button"
              onClick={() => setFilterCat(filterCat === st.cat ? 'ALL' : st.cat)}
              className={`text-left p-3.5 rounded-xl border transition-all space-y-2 ${
                filterCat === st.cat
                  ? 'border-duo-blue bg-duo-lightBlue/60 ring-1 ring-duo-blue/30'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 truncate">📁 {st.cat}</span>
                <span className="text-xs font-semibold text-slate-600 shrink-0">
                  {st.done} / {st.total} geoefend ({st.pct}%)
                </span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{ width: `${Math.min(100, st.pct)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>✅ {st.passed} geslaagd op B1</span>
                <span>Klik om opnames te filteren</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Lijst van opgeslagen opnames & resultaten */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Opgeslagen Opnames & Beoordelingen ({filteredHistory.length})
            </h3>
            <p className="text-xs text-slate-500">
              Elke opname heeft een eigen audiobestandspad en het volledige beoordelingsresultaat
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterCat}
              onChange={(e) => {
                setFilterCat(e.target.value);
                setDeleteCategoryError(null);
              }}
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="ALL">Alle categorieën ({history.length})</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {filterCat !== 'ALL' && (
              <button
                type="button"
                onClick={handleDeleteCategoryAttempts}
                disabled={isDeletingCategoryAttempts || filteredHistory.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isDeletingCategoryAttempts
                  ? 'Bezig met verwijderen...'
                  : `Wis setresultaten (${filteredHistory.length})`}
              </button>
            )}
          </div>
        </div>

        {deleteCategoryError && (
          <p className="text-sm text-rose-700" role="alert">
            {deleteCategoryError}
          </p>
        )}

        {filteredHistory.length === 0 ? (
          <div className="py-10 text-center space-y-2 text-slate-500 text-sm">
            <Mic className="w-8 h-8 mx-auto text-slate-400" />
            <p>Er zijn nog geen opnames opgeslagen voor deze selectie.</p>
            <p className="text-xs">
              Spreek een antwoord in bij een opdracht; de audio wordt dan direct opgeslagen in{' '}
              <code>server/recordings/</code>!
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredHistory.map((item) => {
              const opdr = opdrachten.find((o) => o.id === item.opdrachtId);
              const cat = opdr ? deriveCategory(opdr) : item.categorie || '';
              const isExpanded = expandedId === item.id;

              return (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                >
                  <div className="flex items-start justify-between flex-wrap gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-duo-blue text-white">
                          Opdracht #{item.opdrachtId}
                        </span>
                        {cat && (
                          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                            📁 {cat}
                          </span>
                        )}
                        <span className="text-xs text-slate-500">{item.datum}</span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900">{item.opdrachtTitel}</h4>
                      {item.audioPad && (
                        <p className="text-[11px] font-mono text-slate-500">
                          Bestandspad: <span className="text-slate-700">{item.audioPad}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {item.beoordeling ? (
                        <>
                          <span
                            className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                              item.beoordeling.geslaagd
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {item.beoordeling.niveauOordeel}
                          </span>
                          <span className="text-sm font-extrabold text-duo-darkBlue bg-duo-lightBlue px-3 py-1 rounded-lg">
                            {scoreLabel(item.beoordeling)}
                          </span>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-200 text-slate-700">
                          <AlertCircle className="w-3.5 h-3.5" /> Alleen audio opgeslagen (nog niet beoordeeld)
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => onSelectOpdracht(item.opdrachtId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-duo-darkBlue"
                        title="Ga naar deze opdracht"
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open opdracht
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteAttempt(item.id)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors"
                        title="Verwijder opname en resultaat"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Audio Player */}
                  {item.audioPad && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 shrink-0">
                        <Volume2 className="w-4 h-4 text-duo-blue" />
                        Opname beluisteren:
                      </span>
                      <audio controls src={item.audioPad} className="h-8 w-full sm:max-w-md" />
                    </div>
                  )}

                  {/* Beoordeling samenvatting & uitklapbare details */}
                  {item.beoordeling && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs italic text-slate-700 bg-white p-2.5 rounded-lg border border-slate-200">
                        <strong>Transcriptie:</strong> "{item.beoordeling.transcriptie}"
                      </p>
                      <p className="text-xs text-slate-600">{item.beoordeling.samenvatting}</p>

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : item.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-duo-blue hover:underline"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" /> Verberg uitgebreide B1-criteria
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" /> Toon alle scores & verbeterd B1-antwoord
                          </>
                        )}
                      </button>

                      {isExpanded && (
                        <div className="mt-2 p-3.5 rounded-xl bg-white border border-slate-200 space-y-3 text-xs">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {lijstScores(item.beoordeling).map((crit, idx) => (
                              <div
                                key={idx}
                                className="p-2.5 rounded-lg bg-slate-50 border border-slate-200"
                              >
                                <div className="flex items-center justify-between font-bold text-slate-800">
                                  <span>{crit.naam}</span>
                                  <span className="text-duo-blue">{crit.score} / {crit.maximum}</span>
                                </div>
                                <p className="text-slate-600 mt-1">{crit.toelichting}</p>
                              </div>
                            ))}
                          </div>
                          {item.beoordeling.verbeterdAntwoordB1 && (
                            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950">
                              <strong>Verbeterd B1-antwoord:</strong> "{item.beoordeling.verbeterdAntwoordB1}"
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
