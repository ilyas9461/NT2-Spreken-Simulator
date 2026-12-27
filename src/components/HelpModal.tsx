import React from "react";
import { ExternalLink, GraduationCap, HelpCircle, KeyRound, Mic, Settings, X } from "lucide-react";

interface HelpModalProps {
  isDarkTheme: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ isDarkTheme, onClose, onOpenSettings }) => (
  <div
    className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 ${isDarkTheme ? "practice-dark-content settings-dark-modal" : ""}`}
    onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}
  >
    <section
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-title"
      className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between rounded-t-xl bg-duo-darkBlue px-5 py-4 text-white">
        <h2 id="help-title" className="flex items-center gap-2 text-lg font-semibold">
          <HelpCircle className="h-5 w-5" />
          Help – NT2 Spreken Simulator
        </h2>
        <button type="button" onClick={onClose} className="rounded-lg p-1 transition-colors hover:bg-white/10" aria-label="Helppagina sluiten">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="space-y-6 p-5 text-sm leading-relaxed text-slate-700 sm:p-7">
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <GraduationCap className="h-5 w-5 text-duo-blue" />
            Zo gebruikt u het programma
          </h3>
          <ol className="list-inside list-decimal space-y-2">
            <li>Kies links een oefenmodus en selecteer een opdracht of set. Op de Oefenpagina kunt u zoeken en filteren op set en deel.</li>
            <li>Lees de situatie en uw opdracht. Klik op <strong>Volledige opdracht voorlezen</strong> om de tekst en gesprekspartner te beluisteren.</li>
            <li>Klik op <strong>Start Examenopdracht (Simulatie)</strong>. Na de instructie krijgt u voorbereidingstijd; na de pieptoon start de opname automatisch. U kunt ook direct opnemen.</li>
            <li>Spreek duidelijk vóór de tijd om is. De opname stopt automatisch aan het einde van de spreektijd; u kunt ook eerder op <strong>Stop Opname</strong> klikken.</li>
            <li>Luister uw opname terug en bekijk de feedback. Zet eventueel <strong>Direct na opname laten beoordelen door Gemini</strong> aan om automatisch feedback te krijgen.</li>
          </ol>
          <p className={`rounded-lg p-3 ${isDarkTheme ? "bg-slate-800 text-slate-200" : "bg-blue-50"}`}>
            <strong>Deel 1 (kort):</strong> meestal 5 seconden voorbereiding en 20 seconden spreektijd. <strong>Deel 2 (lang):</strong> 15 seconden voorbereiding en 30 seconden spreektijd.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li><strong>Echt Examen (16 vragen)</strong> simuleert een volledig examen. <strong>Facet Oefenen (Random)</strong> laat u willekeurige opdrachten uit gekozen sets oefenen.</li>
            <li>In het <strong>Dashboard</strong> vindt u uw voortgang, opgeslagen pogingen en afgelegde examens.</li>
          </ul>
        </section>

        <section className="space-y-3 border-t border-slate-200 pt-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <KeyRound className="h-5 w-5 text-duo-blue" />
            Gemini veilig configureren
          </h3>
          <ol className="list-inside list-decimal space-y-2">
            <li>Maak in de projectmap het bestand <code>.env.local</code> aan.</li>
            <li>Voeg de regel <code>GEMINI_API_KEY=jouw_api_key</code> toe. Gebruik geen <code>VITE_</code>-prefix.</li>
            <li>Herstart de app en controleer de configuratiestatus onder <strong>Instellingen</strong>.</li>
          </ol>
          <p>
            De sleutel wordt alleen door de lokale backend gebruikt en niet in de browser opgeslagen of meegestuurd vanuit de client. Deel het bestand niet; het wordt door Git genegeerd.
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-duo-blue px-4 py-2 font-semibold text-white transition-colors hover:bg-duo-darkBlue"
          >
            <Settings className="h-4 w-4" />
            Open instellingen
          </button>
        </section>

        <section className="space-y-3 border-t border-slate-200 pt-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <ExternalLink className="h-5 w-5 text-duo-blue" />
            Een API-sleutel ophalen bij Google AI Studio
          </h3>
          <ol className="list-inside list-decimal space-y-2">
            <li>Meld u aan met uw Google-account bij Google AI Studio.</li>
            <li>Open <a className="font-semibold text-duo-blue underline" href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">API-sleutels in Google AI Studio</a>.</li>
            <li>Kies <strong>Create API key</strong> (of <strong>API-sleutel maken</strong>) en selecteer of maak een Google Cloud-project als daarom wordt gevraagd.</li>
            <li>Kopieer de nieuwe sleutel naar <code>.env.local</code> in de projectmap. Deel de sleutel met niemand.</li>
          </ol>
          <p className={`rounded-lg p-3 ${isDarkTheme ? "bg-amber-950 text-amber-100" : "bg-amber-50"}`}>
            Google kan quota-, gebruiks- of factureringslimieten toepassen. Controleer de actuele voorwaarden en het gebruik in uw Google AI Studio-account. Trek een sleutel daar in als u denkt dat iemand anders hem heeft gezien.
          </p>
        </section>

        <section className="space-y-3 border-t border-slate-200 pt-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Mic className="h-5 w-5 text-duo-blue" />
            Belangrijke aandachtspunten
          </h3>
          <ul className="list-disc space-y-2 pl-5">
            <li>Geef uw browser toestemming voor de microfoon en controleer of de juiste microfoon is gekozen. Zonder toestemming kan het programma niet opnemen.</li>
            <li>Voor AI-beoordeling is een geldige API-sleutel en internetverbinding nodig. De opname wordt daarvoor naar Google Gemini gestuurd; Google verwerkt het verzoek volgens de voorwaarden van uw account.</li>
            <li>De AI-feedback is bedoeld om mee te oefenen. Dit is een simulator, geen officieel Staatsexamenresultaat en geen garantie voor slagen.</li>
            <li>Een rustige omgeving, een werkende microfoon en duidelijk spreken helpen om een bruikbare opname en beoordeling te krijgen.</li>
            <li>U kunt in <strong>Instellingen</strong> ook de Nederlandse stem en spreeksnelheid aanpassen. De oefenstof is op dit moment gericht op <strong>Programma I (B1)</strong>.</li>
          </ul>
        </section>
      </div>
    </section>
  </div>
);
