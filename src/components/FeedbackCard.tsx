import React from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Volume2,
  Sparkles,
  MessageSquareQuote,
  Award,
  Lightbulb,
  BookOpenCheck,
  Info,
} from 'lucide-react';
import { BeoordelingResultaat } from '../types';
import { speakDutchText } from '../services/ttsService';
import {
  cesuurVoorMaximum,
  isNieuwModel,
  lijstScores,
  scoreLabel,
} from '../services/beoordelingModel';

interface FeedbackCardProps {
  resultaat: BeoordelingResultaat;
  voorbeeldantwoord: string;
  voiceURI?: string;
  speechRate?: number;
  opnameURI?: string;
}

export const FeedbackCard: React.FC<FeedbackCardProps> = ({
  resultaat,
  voorbeeldantwoord,
  voiceURI,
  speechRate,
  opnameURI,
}) => {
  const isVoldoende =
    resultaat.geslaagd ||
    (resultaat.niveauOordeel.toLowerCase().includes('voldoende') &&
      !resultaat.niveauOordeel.toLowerCase().includes('onvoldoende'));
  const isTwijfel = resultaat.niveauOordeel.toLowerCase().includes('twijfel');

  const badgeColors = isVoldoende
    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
    : isTwijfel
    ? 'bg-amber-50 border-amber-300 text-amber-900'
    : 'bg-rose-50 border-rose-300 text-rose-900';

  const criteriaList = lijstScores(resultaat);
  const nieuwCvTE = isNieuwModel(resultaat);
  const maxPunten = resultaat.maximumPunten ?? 10;
  const vereisteCesuur =
    resultaat.cesuurPunten ?? (nieuwCvTE ? cesuurVoorMaximum(maxPunten) : 6);

  const cat1Fouten = resultaat.categorie1Fouten || [];
  const cat2Fouten = resultaat.categorie2Fouten || [];
  const heeftGrammaticaAnalyse =
    typeof resultaat.aantalZinnen === 'number' ||
    cat1Fouten.length > 0 ||
    cat2Fouten.length > 0;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden space-y-6 p-6">
      {/* Header met eindoordeel en CvTE-punten vs. vereiste cesuur */}
      <div
        className={`p-5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${badgeColors}`}
      >
        <div className="flex items-start gap-3.5">
          {isVoldoende ? (
            <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0 mt-0.5" />
          ) : isTwijfel ? (
            <AlertTriangle className="w-8 h-8 text-amber-600 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="w-8 h-8 text-rose-600 shrink-0 mt-0.5" />
          )}
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/80">
                Officiële CvTE B1-Beoordeling
              </span>
              <h3 className="text-lg font-bold">{resultaat.niveauOordeel}</h3>
            </div>
            <p className="text-sm mt-1 opacity-90 leading-relaxed">{resultaat.samenvatting}</p>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center bg-white/95 px-5 py-3 rounded-xl border border-black/10 shrink-0 min-w-[150px]">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Uw CvTE-Score
          </span>
          <span className="text-2xl font-extrabold text-duo-darkBlue">
            {scoreLabel(resultaat)}
          </span>
          {nieuwCvTE && (
            <span
              className={`text-[11px] font-semibold mt-0.5 px-2 py-0.5 rounded-full ${
                resultaat.totaalScore >= vereisteCesuur && resultaat.preconditie !== 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              Vereist voor B1: ≥ {vereisteCesuur} / {maxPunten} pt
            </span>
          )}
        </div>
      </div>

      {/* Oefenvriendelijke melding als preconditie = 0 (wel diagnostische feedback op taalaspecten) */}
      {resultaat.preconditie === 0 && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1">
          <div className="font-bold flex items-center gap-1.5 text-amber-900">
            <Info className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Let op bij Preconditie / Opdrachtuitvoering:</span>
          </div>
          <p className="leading-relaxed">
            {resultaat.preconditieToelichting ||
              'Uw antwoord sloot inhoudelijk nog niet genoeg aan op de gevraagde situatie of was lastig te verstaan (Inhoud = 0 pt).'}{' '}
            <strong>Oefenmodus:</strong> Hieronder ziet u wél gewoon uw score en feedback op{' '}
            <em>Woord- en zinsvorming</em>, <em>Woordkeus/Woordenschat</em> en{' '}
            <em>Uitspraak</em> zodat u gericht kunt oefenen!
          </p>
        </div>
      )}

      {/* Transcriptie van wat de kandidaat zei */}
      <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-1.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <MessageSquareQuote className="w-4 h-4 text-duo-blue" />
            Wat de examinator heeft gehoord (Transcriptie)
          </div>
          {typeof resultaat.aantalZinnen === 'number' && (
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
              Aantal herkende zinnen: <strong>{resultaat.aantalZinnen}</strong>
              {maxPunten === 13 && (
                <span className="text-slate-500">
                  {' '}
                  ({resultaat.aantalZinnen >= 3 ? '≥ 3 zinnen: coulante tabel' : '≤ 2 zinnen: korte tabel'})
                </span>
              )}
            </span>
          )}
        </div>
        <p className="text-slate-900 font-medium italic">
          "{resultaat.transcriptie || 'Geen spraak gedetecteerd.'}"
        </p>
        {opnameURI && (
          <div className="mt-3 space-y-1.5">
            <span className="block text-xs font-semibold text-slate-600">
              Luister naar uw eigen opname
            </span>
            <audio controls src={opnameURI} className="h-9 w-full rounded-lg" />
          </div>
        )}
      </div>

      {/* Scores per vereist CvTE-criterium */}
      <div>
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <h4 className="text-sm font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
            <Award className="w-4 h-4 text-duo-blue" />
            Uw Score per Vereist CvTE-Criterium ({maxPunten === 3 ? 'Deel 1: max. 3 pt' : 'Deel 2: max. 13 pt'})
          </h4>
          {nieuwCvTE && (
            <span className="text-xs text-slate-500">
              Behaald: <strong>{resultaat.totaalScore}</strong> van de{' '}
              <strong>{maxPunten}</strong> meegetelde punten (voldoende vanaf {vereisteCesuur} pt)
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {criteriaList.map((crit, idx) => {
            const pct = crit.maximum > 0 ? (crit.score / crit.maximum) * 100 : 0;
            const barColor = !crit.teltMee
              ? 'bg-sky-500'
              : crit.score / crit.maximum >= 0.75
              ? 'bg-emerald-500'
              : crit.score / crit.maximum >= 0.5
              ? 'bg-amber-500'
              : 'bg-rose-500';
            return (
              <div
                key={idx}
                className={`p-4 rounded-xl border flex flex-col justify-between space-y-2 ${
                  crit.teltMee
                    ? 'border-slate-200 bg-white'
                    : 'border-sky-200 bg-sky-50/40'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-800">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span>{crit.naam}</span>
                      {!crit.teltMee && (
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                          Informatief (telt niet mee in 3 pt)
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-xs font-extrabold px-2.5 py-0.5 rounded shrink-0 ${
                        !crit.teltMee
                          ? 'bg-sky-100 text-sky-900'
                          : crit.score === crit.maximum
                          ? 'bg-emerald-100 text-emerald-800'
                          : crit.score > 0
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {crit.score} / {crit.maximum} pt
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden my-2">
                    <div
                      className={`h-full ${barColor} transition-all`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{crit.toelichting}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Officiële CvTE Foutenanalyse voor Woord- en zinsvorming (Categorie 1 vs. Categorie 2) */}
      {heeftGrammaticaAnalyse && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Categorie-1-fouten (Kleine foutjes – wegen licht)
              </h5>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-800">
                {cat1Fouten.length}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Lidwoordkeuze (<em>de/het</em>), bijv.nw.-buiging (<em>mooie huis</em>), meervoud of verkleinwoord. Eén kleine fout kost géén punten.
            </p>
            {cat1Fouten.length === 0 ? (
              <p className="text-xs font-semibold text-emerald-700">
                ✓ Geen Categorie-1-fouten gevonden.
              </p>
            ) : (
              <ul className="space-y-1 text-xs text-slate-800 list-disc list-inside">
                {cat1Fouten.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Categorie-2-fouten (Zinsbouw & werkwoorden)
              </h5>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-800">
                {cat2Fouten.length}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Woordvolgorde (inversie/bijzin), werkwoordvervoeging/-tijd, voltooid deelwoord. Bij ≥ 3 zinnen in Deel 2 krijgt u met 1 Categorie-2-fout nog steeds 2/3 pt!
            </p>
            {cat2Fouten.length === 0 ? (
              <p className="text-xs font-semibold text-emerald-700">
                ✓ Geen Categorie-2-fouten gevonden.
              </p>
            ) : (
              <ul className="space-y-1 text-xs text-slate-800 list-disc list-inside">
                {cat2Fouten.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Sterke punten & Verbeterpunten */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200">
          <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-800 mb-2 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Wat ging er goed
          </h4>
          <ul className="space-y-1.5 text-sm text-emerald-950 list-disc list-inside">
            {resultaat.sterkePunten.map((punt, i) => (
              <li key={i} className="leading-snug">
                {punt}
              </li>
            ))}
          </ul>
        </div>

        <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200">
          <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900 mb-2 flex items-center gap-1.5">
            <Lightbulb className="w-4 h-4 text-amber-600" />
            Tips voor verbetering
          </h4>
          <ul className="space-y-1.5 text-sm text-amber-950 list-disc list-inside">
            {resultaat.verbeterpunten.map((punt, i) => (
              <li key={i} className="leading-snug">
                {punt}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Verbeterd antwoord & Voorbeeldantwoord uit het correctievoorschrift */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-duo-lightBlue/60 border border-blue-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-duo-darkBlue flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-duo-blue" />
                Uw antwoord verbeterd naar B1-niveau
              </span>
              <button
                type="button"
                onClick={() =>
                  speakDutchText(resultaat.verbeterdAntwoordB1, { voiceURI, rate: speechRate })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-blue-50 text-duo-blue text-xs font-semibold border border-blue-200 transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5" /> Beluister
              </button>
            </div>
            <p className="text-sm text-slate-800 leading-relaxed font-medium">
              "{resultaat.verbeterdAntwoordB1}"
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <BookOpenCheck className="w-4 h-4 text-slate-600" />
                Voorbeeldantwoord (Dataset)
              </span>
              <button
                type="button"
                onClick={() => speakDutchText(voorbeeldantwoord, { voiceURI, rate: speechRate })}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200 transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5" /> Beluister
              </button>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed">"{voorbeeldantwoord}"</p>
          </div>
        </div>
      </div>
    </div>
  );
};
