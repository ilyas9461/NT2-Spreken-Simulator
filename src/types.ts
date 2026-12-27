export interface Opdracht {
  id: number;
  categorie?: string;
  bron: string;
  titel: string;
  deel: string;
  situatie: string;
  gesprekspartner_vraag: string;
  vraag: string;
  voorbereidingstijd_sec: number;
  spreektijd_sec: number;
  afbeeldingen: string[];
  voorbeeldantwoord: string;
}

export interface CriteriumScore {
  naam: string;
  score: number; // 1 - 5
  toelichting: string;
}

export interface AspectScore {
  naam: string;
  score: number;
  maximum: number;
  toelichting: string;
  teltMee: boolean;
}

export interface BeoordelingResultaat {
  transcriptie: string;
  geslaagd: boolean;
  niveauOordeel:
    | 'Voldoende (B1 behaald)'
    | 'Twijfelachtig (Bijna B1)'
    | 'Onvoldoende (Onder B1)'
    | 'Voldoende'
    | 'Onvoldoende';
  totaalScore: number;
  maximumPunten?: number;
  cesuurPunten?: number;
  preconditie?: 0 | 1;
  preconditieToelichting?: string;
  aantalZinnen?: number;
  categorie1Fouten?: string[];
  categorie2Fouten?: string[];
  samenvatting: string;
  criteria?: {
    inhoudEnTaakuitvoering: CriteriumScore;
    grammaticaEnZinsbouw: CriteriumScore;
    woordenschat: CriteriumScore;
    uitspraakEnVloeiendheid: CriteriumScore;
  };
  aspecten?: AspectScore[];
  sterkePunten: string[];
  verbeterpunten: string[];
  verbeterdAntwoordB1: string;
}

export type ExamStep =
  | 'idle'           // Opdracht lezen & starten
  | 'speaking_prompt'// Gesprekspartner spreekt de vraag uit
  | 'preparing'      // Voorbereidingstijd telt af
  | 'recording'      // Kandidaat spreekt (opname loopt + spreektijd telt af)
  | 'recorded'       // Opname klaar, kan terugluisteren of opsturen naar Gemini
  | 'evaluating'     // Bezig met AI-beoordeling
  | 'finished';      // Beoordeling binnen

export interface OefenPoging {
  id: string;
  opdrachtId: number;
  opdrachtTitel: string;
  categorie?: string;
  deel?: string;
  datum: string;
  audioPad?: string; // bijv. /recordings/opdracht_12_20261116_151022.webm
  beoordeling?: BeoordelingResultaat | null;
}

export interface ExamenVraagResultaat {
  vraagNummer: number; // 1 t/m 16
  opdrachtId: number;
  opdrachtTitel: string;
  deel: string;
  situatie: string;
  gesprekspartner_vraag: string;
  vraag: string;
  voorbeeldantwoord: string;
  afbeeldingen: string[];
  audioPad?: string;
  beoordeling?: BeoordelingResultaat | null;
}

export interface AfgelegdExamen {
  id: string;
  titel: string;
  datum: string;
  examenScore: number; // Schaal 227 - 738 (Cesuur = 500)
  gemiddeldCijfer: number; // 1 - 10
  geslaagd: boolean; // true als examenScore >= 500
  behaaldePuntenTotaal?: number; // 0 - 128
  maxPuntenTotaal?: number; // 128
  vragen: ExamenVraagResultaat[];
}
