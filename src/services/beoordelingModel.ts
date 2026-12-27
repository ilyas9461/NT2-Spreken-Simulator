import { AspectScore, BeoordelingResultaat, Opdracht } from '../types';

/** Cesuur en maximum van het openbaar examen Spreken I (CvTE). */
export const CESUUR_2025 = 75;
export const MAXIMUM_EXAMEN_2025 = 128;
export const DEEL1_MAXIMUM = 3;
export const DEEL2_MAXIMUM = 13;

export interface VereistCriteriumInfo {
  naam: string;
  maximum: number;
  teltMee: boolean;
  beschrijving: string;
}

export interface DeelCriteriaOverzicht {
  deelTitel: string;
  maximumPunten: number;
  cesuurPunten: number;
  korteSamenvatting: string;
  criteria: VereistCriteriumInfo[];
}

export function isDeel2(deel: string | undefined): boolean {
  return Boolean(deel?.includes('2'));
}

export function maximumVoorDeel(deel: string | undefined): number {
  return isDeel2(deel) ? DEEL2_MAXIMUM : DEEL1_MAXIMUM;
}

export function cesuurVoorMaximum(maximum: number): number {
  if (maximum === DEEL1_MAXIMUM) return 2; // Deel 1: voldoende vanaf 2 / 3 punten
  if (maximum === DEEL2_MAXIMUM) return 8; // Deel 2: voldoende vanaf 8 / 13 punten (~58%)
  return Math.round((maximum * CESUUR_2025) / MAXIMUM_EXAMEN_2025);
}

/** Geeft een overzicht van de vereiste CvTE-beoordelingscriteria voor een opdracht (vooraf & bij feedback). */
export function vereisteCriteriaVoorDeel(deel: string | undefined): DeelCriteriaOverzicht {
  if (isDeel2(deel)) {
    return {
      deelTitel: 'Deel 2 (Middellang / Lang – 30 sec spreektijd)',
      maximumPunten: DEEL2_MAXIMUM,
      cesuurPunten: 8,
      korteSamenvatting:
        'Maximaal 13 CvTE-punten • Voldoende (B1) vanaf 8 / 13 punten. Probeer minstens 3 zinnen te spreken.',
      criteria: [
        {
          naam: 'Inhoud',
          maximum: 3,
          teltMee: true,
          beschrijving:
            'Benoem alle gevraagde onderdelen/plaatjes en voer de juiste taalhandeling uit (3 pt = volledig, 2 pt = grotendeels, 1 pt = beperkt).',
        },
        {
          naam: 'Woord- en zinsvorming',
          maximum: 3,
          teltMee: true,
          beschrijving:
            'Grammatica & zinsbouw. Bij ≥ 3 zinnen: 3 pt = hooguit 1 kleine fout (de/het, meervoud); 2 pt = enkele kleine fouten of max. 1 grotere zinsbouw-/werkwoordfout.',
        },
        {
          naam: 'Woordenschat',
          maximum: 3,
          teltMee: true,
          beschrijving:
            'Gebruik passende en gevarieerde Nederlandse woorden voor de situatie (3 pt = ruim, 2 pt = redelijk/B1, 1 pt = beperkt).',
        },
        {
          naam: 'Uitspraak',
          maximum: 3,
          teltMee: true,
          beschrijving:
            'Duidelijke klanken en klemtoon (3 pt = goed, 2 pt = redelijk verstaanbaar zonder moeite, 1 pt = kost moeite).',
        },
        {
          naam: 'Tempo',
          maximum: 1,
          teltMee: true,
          beschrijving:
            '1 pt = natuurlijk spreektempo (korte denkpauzes mogen); 0 pt = te traag met lange, storende stiltes.',
        },
      ],
    };
  }

  return {
    deelTitel: 'Deel 1 (Kort – 20 sec spreektijd)',
    maximumPunten: DEEL1_MAXIMUM,
    cesuurPunten: 2,
    korteSamenvatting:
      'Maximaal 3 CvTE-punten • Voldoende (B1) vanaf 2 / 3 punten. Eén of twee duidelijke zinnen is genoeg.',
    criteria: [
      {
        naam: 'Inhoud',
        maximum: 1,
        teltMee: true,
        beschrijving:
          '1 pt = u geeft een duidelijke en passende reactie op de vraag/situatie; 0 pt = een essentieel onderdeel ontbreekt.',
      },
      {
        naam: 'Woord- en zinsvorming',
        maximum: 1,
        teltMee: true,
        beschrijving:
          '1 pt = geen fouten of hooguit 1 kleine fout (bijv. de/het of meervoud); 0 pt = meerdere fouten of een fout in woordvolgorde/werkwoord.',
      },
      {
        naam: 'Woordkeus',
        maximum: 1,
        teltMee: true,
        beschrijving:
          '1 pt = goede, specifieke Nederlandse woordkeus; 0 pt = verkeerde of te vage woorden (zoals "dat spul").',
      },
      {
        naam: 'Uitspraak (Informatief)',
        maximum: 3,
        teltMee: false,
        beschrijving:
          'Extra oefenfeedback op uw verstaanbaarheid (0–3). Telt in Deel 1 niet mee voor de 3 officiële CvTE-punten.',
      },
    ],
  };
}

function clampInt(value: unknown, maximum: number): number {
  const n = Math.round(Number(value) || 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(maximum, n));
}

interface ScoreBlok {
  score?: number;
  toelichting?: string;
}

interface ModelAntwoord {
  preconditie?: number;
  preconditieToelichting?: string;
  aantalZinnen?: number;
  categorie1Fouten?: string[];
  categorie2Fouten?: string[];
  inhoud?: ScoreBlok;
  woordEnZinsvorming?: ScoreBlok;
  woordkeus?: ScoreBlok;
  woordenschat?: ScoreBlok;
  uitspraak?: ScoreBlok;
  tempo?: ScoreBlok;
  transcriptie?: string;
  samenvatting?: string;
  sterkePunten?: string[];
  verbeterpunten?: string[];
  verbeterdAntwoordB1?: string;
  aspecten?: AspectScore[];
  maximumPunten?: number;
}

function aspect(
  naam: string,
  score: number,
  maximum: number,
  toelichting: string,
  teltMee: boolean
): AspectScore {
  return { naam, score, maximum, toelichting: toelichting.trim() || '—', teltMee };
}

export function legeBeoordeling(
  opdracht: Opdracht,
  transcriptie: string,
  samenvatting: string
): BeoordelingResultaat {
  const deel2 = isDeel2(opdracht.deel);
  const maximumPunten = maximumVoorDeel(opdracht.deel);
  const cesuurPunten = cesuurVoorMaximum(maximumPunten);
  const aspecten: AspectScore[] = deel2
    ? [
        aspect('Inhoud', 0, 3, 'Geen beoordeelbare uiting.', true),
        aspect('Woord- en zinsvorming', 0, 3, 'Geen beoordeelbare uiting.', true),
        aspect('Woordenschat', 0, 3, 'Geen beoordeelbare uiting.', true),
        aspect('Uitspraak', 0, 3, 'Geen beoordeelbare uiting.', true),
        aspect('Tempo', 0, 1, 'Geen beoordeelbare uiting.', true),
      ]
    : [
        aspect('Inhoud', 0, 1, 'Geen beoordeelbare uiting.', true),
        aspect('Woord- en zinsvorming', 0, 1, 'Geen beoordeelbare uiting.', true),
        aspect('Woordkeus', 0, 1, 'Geen beoordeelbare uiting.', true),
        aspect('Uitspraak', 0, 3, 'Geen beoordeelbare uiting.', false),
      ];

  return {
    transcriptie,
    geslaagd: false,
    niveauOordeel: 'Onvoldoende (Onder B1)',
    totaalScore: 0,
    maximumPunten,
    cesuurPunten,
    preconditie: 0,
    samenvatting,
    aspecten,
    sterkePunten: [],
    verbeterpunten: [],
    verbeterdAntwoordB1: opdracht.voorbeeldantwoord,
  };
}

function bepaalNiveauOordeel(
  geslaagd: boolean,
  totaalScore: number,
  cesuur: number
): BeoordelingResultaat['niveauOordeel'] {
  if (geslaagd) return 'Voldoende (B1 behaald)';
  if (totaalScore >= Math.max(1, cesuur - 2)) return 'Twijfelachtig (Bijna B1)';
  return 'Onvoldoende (Onder B1)';
}

/** Zet het modelantwoord om naar CvTE-punten. De som wordt hier berekend, niet door het model. */
export function afrondenBeoordeling(raw: unknown, opdracht: Opdracht): BeoordelingResultaat {
  const data = (raw ?? {}) as ModelAntwoord;
  const maximumPunten = maximumVoorDeel(opdracht.deel);
  const cesuurPunten = cesuurVoorMaximum(maximumPunten);

  if (Array.isArray(data.aspecten) && typeof data.maximumPunten === 'number') {
    const aspecten = data.aspecten.map((item) =>
      aspect(
        item.naam,
        clampInt(item.score, item.maximum),
        item.maximum,
        item.toelichting,
        item.teltMee
      )
    );
    const totaalScore = aspecten.reduce((sum, item) => sum + (item.teltMee ? item.score : 0), 0);
    const preconditie: 0 | 1 =
      typeof data.preconditie === 'number'
        ? Number(data.preconditie) === 1
          ? 1
          : 0
        : 1;
    const geslaagd = preconditie === 1 && totaalScore >= cesuurPunten;
    return {
      transcriptie: data.transcriptie?.trim() || '[Geen spraak gedetecteerd]',
      geslaagd,
      niveauOordeel: bepaalNiveauOordeel(geslaagd, totaalScore, cesuurPunten),
      totaalScore,
      maximumPunten,
      cesuurPunten,
      preconditie,
      preconditieToelichting: data.preconditieToelichting?.trim() || undefined,
      aantalZinnen: typeof data.aantalZinnen === 'number' ? Math.max(0, Math.round(data.aantalZinnen)) : undefined,
      categorie1Fouten: Array.isArray(data.categorie1Fouten) ? data.categorie1Fouten.filter(Boolean) : undefined,
      categorie2Fouten: Array.isArray(data.categorie2Fouten) ? data.categorie2Fouten.filter(Boolean) : undefined,
      samenvatting: data.samenvatting?.trim() || '',
      aspecten,
      sterkePunten: Array.isArray(data.sterkePunten) ? data.sterkePunten.filter(Boolean) : [],
      verbeterpunten: Array.isArray(data.verbeterpunten) ? data.verbeterpunten.filter(Boolean) : [],
      verbeterdAntwoordB1: data.verbeterdAntwoordB1?.trim() || opdracht.voorbeeldantwoord,
    };
  }

  const deel2 = isDeel2(opdracht.deel);
  const transcriptText = data.transcriptie?.trim() || '';
  const hasSpeech =
    transcriptText.length > 0 &&
    !transcriptText.toLowerCase().includes('geen spraak') &&
    !transcriptText.toLowerCase().includes('stilte');

  const preconditie: 0 | 1 = hasSpeech && Number(data.preconditie) !== 0 ? 1 : 0;
  const geenSpraakTekst = 'Geen verstaanbare spraak gedetecteerd.';

  // Oefenvriendelijk: als er wel gesproken is maar preconditie = 0 (bijv. buiten de opdracht),
  // krijgt Inhoud 0 punten, maar behouden we wel de diagnostische feedback en scores voor grammatica, woordenschat, uitspraak en tempo!
  const inhoud = aspect(
    'Inhoud',
    preconditie === 1 ? clampInt(data.inhoud?.score, deel2 ? 3 : 1) : 0,
    deel2 ? 3 : 1,
    hasSpeech
      ? data.inhoud?.toelichting || data.preconditieToelichting || ''
      : geenSpraakTekst,
    true
  );
  const vorm = aspect(
    'Woord- en zinsvorming',
    hasSpeech ? clampInt(data.woordEnZinsvorming?.score, deel2 ? 3 : 1) : 0,
    deel2 ? 3 : 1,
    hasSpeech ? data.woordEnZinsvorming?.toelichting || '' : geenSpraakTekst,
    true
  );
  const uitspraak = aspect(
    'Uitspraak',
    hasSpeech ? clampInt(data.uitspraak?.score, 3) : 0,
    3,
    hasSpeech ? data.uitspraak?.toelichting || '' : geenSpraakTekst,
    deel2
  );

  const aspecten: AspectScore[] = [inhoud, vorm];

  if (deel2) {
    aspecten.push(
      aspect(
        'Woordenschat',
        hasSpeech ? clampInt(data.woordenschat?.score, 3) : 0,
        3,
        hasSpeech ? data.woordenschat?.toelichting || '' : geenSpraakTekst,
        true
      ),
      uitspraak,
      aspect(
        'Tempo',
        hasSpeech ? clampInt(data.tempo?.score, 1) : 0,
        1,
        hasSpeech ? data.tempo?.toelichting || '' : geenSpraakTekst,
        true
      )
    );
  } else {
    aspecten.push(
      aspect(
        'Woordkeus',
        hasSpeech ? clampInt(data.woordkeus?.score, 1) : 0,
        1,
        hasSpeech ? data.woordkeus?.toelichting || '' : geenSpraakTekst,
        true
      ),
      uitspraak
    );
  }

  const totaalScore = aspecten.reduce((sum, item) => sum + (item.teltMee ? item.score : 0), 0);
  const geslaagd = preconditie === 1 && totaalScore >= cesuurPunten;

  return {
    transcriptie: transcriptText || '[Geen spraak gedetecteerd]',
    geslaagd,
    niveauOordeel: bepaalNiveauOordeel(geslaagd, totaalScore, cesuurPunten),
    totaalScore,
    maximumPunten,
    cesuurPunten,
    preconditie,
    preconditieToelichting: data.preconditieToelichting?.trim() || undefined,
    aantalZinnen:
      typeof data.aantalZinnen === 'number'
        ? Math.max(0, Math.round(data.aantalZinnen))
        : undefined,
    categorie1Fouten: Array.isArray(data.categorie1Fouten)
      ? data.categorie1Fouten.filter(Boolean)
      : undefined,
    categorie2Fouten: Array.isArray(data.categorie2Fouten)
      ? data.categorie2Fouten.filter(Boolean)
      : undefined,
    samenvatting: data.samenvatting?.trim() || '',
    aspecten,
    sterkePunten: Array.isArray(data.sterkePunten) ? data.sterkePunten.filter(Boolean) : [],
    verbeterpunten: Array.isArray(data.verbeterpunten) ? data.verbeterpunten.filter(Boolean) : [],
    verbeterdAntwoordB1: data.verbeterdAntwoordB1?.trim() || opdracht.voorbeeldantwoord,
  };
}

export function isNieuwModel(resultaat: BeoordelingResultaat): boolean {
  return typeof resultaat.maximumPunten === 'number' && Array.isArray(resultaat.aspecten);
}

export function scoreLabel(resultaat: BeoordelingResultaat): string {
  if (isNieuwModel(resultaat)) {
    return `${resultaat.totaalScore} / ${resultaat.maximumPunten} pt`;
  }
  return `${Number(resultaat.totaalScore || 0).toFixed(1)} / 10`;
}

/** Aandeel van het maximum, zodat oude cijfers op 10 en nieuwe ruwe punten vergelijkbaar blijven. */
export function puntenAandeel(resultaat: BeoordelingResultaat): number {
  if (isNieuwModel(resultaat) && resultaat.maximumPunten) {
    return resultaat.totaalScore / resultaat.maximumPunten;
  }
  return Number(resultaat.totaalScore || 0) / 10;
}

export function lijstScores(resultaat: BeoordelingResultaat): AspectScore[] {
  if (resultaat.aspecten?.length) return resultaat.aspecten;
  const oud = resultaat.criteria;
  if (!oud) return [];
  return [
    { ...oud.inhoudEnTaakuitvoering, maximum: 5, teltMee: true },
    { ...oud.grammaticaEnZinsbouw, maximum: 5, teltMee: true },
    { ...oud.woordenschat, maximum: 5, teltMee: true },
    { ...oud.uitspraakEnVloeiendheid, maximum: 5, teltMee: true },
  ];
}

export function totaalPuntenVoorExamen(
  resultaten: Array<BeoordelingResultaat | null | undefined>
): number {
  return resultaten.reduce((sum, resultaat) => {
    if (!resultaat) return sum;
    if (isNieuwModel(resultaat)) {
      return sum + (resultaat.totaalScore || 0);
    }
    return sum + Math.round(((resultaat.totaalScore || 0) / 10) * DEEL2_MAXIMUM);
  }, 0);
}

/**
 * Officiële CvTE Tabel Vaardigheidsscores Staatsexamen NT2 Spreken I (0 t/m 128 punten -> 227 t/m 738).
 * Cesuur = 500 (vanaf 73–75 punten geslaagd).
 */
const CVTE_VAARDIGHEIDSSCORE_TABEL: Record<number, number> = {
  0: 227, 1: 247, 2: 267, 3: 287, 4: 307, 5: 326, 6: 342, 7: 355, 8: 365, 9: 374,
  10: 382, 11: 389, 12: 395, 13: 400, 14: 405, 15: 409, 16: 413, 17: 417, 18: 421, 19: 424,
  20: 427, 21: 430, 22: 432, 23: 435, 24: 438, 25: 440, 26: 442, 27: 444, 28: 446, 29: 448,
  30: 450, 31: 452, 32: 454, 33: 456, 34: 457, 35: 459, 36: 460, 37: 462, 38: 463, 39: 465,
  40: 466, 41: 467, 42: 469, 43: 470, 44: 471, 45: 472, 46: 474, 47: 475, 48: 476, 49: 477,
  50: 478, 51: 479, 52: 480, 53: 481, 54: 482, 55: 483, 56: 484, 57: 485, 58: 486, 59: 487,
  60: 488, 61: 489, 62: 490, 63: 491, 64: 492, 65: 493, 66: 494, 67: 495, 68: 496, 69: 497,
  70: 498, 71: 498, 72: 499, 73: 501, 74: 502, 75: 503, 76: 504, 77: 505, 78: 506, 79: 508,
  80: 509, 81: 510, 82: 511, 83: 513, 84: 514, 85: 515, 86: 517, 87: 518, 88: 520, 89: 521,
  90: 523, 91: 525, 92: 526, 93: 528, 94: 530, 95: 532, 96: 535, 97: 537, 98: 540, 99: 543,
  100: 547, 101: 549, 102: 551, 103: 554, 104: 557, 105: 560, 106: 563, 107: 566, 108: 570, 109: 574,
  110: 579, 111: 583, 112: 588, 113: 593, 114: 599, 115: 605, 116: 612, 117: 619, 118: 627, 119: 636,
  120: 646, 121: 657, 122: 670, 123: 686, 124: 705, 125: 725, 126: 738, 127: 738, 128: 738,
};

export function cvteSchaalscore(totaalPunten: number): number {
  const raw = Math.max(0, Math.min(MAXIMUM_EXAMEN_2025, Math.round(totaalPunten)));
  return CVTE_VAARDIGHEIDSSCORE_TABEL[raw] ?? 227;
}
