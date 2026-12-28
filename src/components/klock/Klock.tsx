import { useEffect, useRef, type CSSProperties } from 'react';
import './klock.css';

export type KlockAction =
  | 'ennui'
  | 'dodo'
  | 'reveil'
  | 'etire'
  | 'grogne'
  | 'pret'
  | 'ecoute'
  | 'comprend'
  | 'note'
  | 'surpris'
  | 'question'
  | 'non'
  | 'ordi'
  | 'bricole'
  | 'loupe'
  | 'court'
  | 'cafe'
  | 'fini'
  | 'fier'
  | 'rire'
  | 'supplie'
  | 'sursaut'
  | 'jongle'
  | 'peinture'
  | 'telephone';

export type KlockHumeur = 'bonne' | 'flemme' | 'chafouin' | 'presse' | 'reveur';
export type KlockTheme = 'clair' | 'sombre';

type Props = {
  action: KlockAction;
  humeur?: KlockHumeur;
  theme?: KlockTheme;
  taille?: number;
  /** Le reflet des yeux suit la souris sur toute la page. */
  suitLaSouris?: boolean;
  /** Pendant la frappe : position du curseur dans la ligne, de 0 à 1. Le regard descend vers le texte. */
  regardTexte?: number | null;
  /** Rend Klock cliquable. */
  onClick?: () => void;
  className?: string;
};

/** Le personnage seul. Il ne décide de rien : on lui donne une action, il la joue. */
export function Klock({ action, humeur = 'bonne', theme = 'clair', taille = 300, suitLaSouris = true, regardTexte = null, onClick, className = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const regarde = (x: number, y: number) => {
      el.style.setProperty('--k-ex', x.toFixed(1) + 'px');
      el.style.setProperty('--k-ey', y.toFixed(1) + 'px');
    };
    if (regardTexte !== null) { regarde(regardTexte * 14 - 7, 7); return; }
    if (!suitLaSouris) return;
    const bouge = (e: MouseEvent) => {
      const b = el.getBoundingClientRect();
      const dx = e.clientX - (b.left + b.width / 2);
      const dy = e.clientY - (b.top + b.height * 0.575);
      const d = Math.hypot(dx, dy) || 1;
      const f = Math.min(1, d / (b.width * 0.6));
      regarde((dx / d) * 8 * f, (dy / d) * 8 * f);
    };
    window.addEventListener('mousemove', bouge);
    return () => window.removeEventListener('mousemove', bouge);
  }, [suitLaSouris, regardTexte]);

  const dessin = (
    <svg viewBox="0 0 400 400" width={taille} height={taille} aria-hidden="true">
      <Dessin />
    </svg>
  );

  return (
    <div ref={ref} className={`klock ${className}`} data-action={action} data-humeur={humeur} data-theme={theme} style={{ width: taille, height: taille }}>
      {onClick
        ? <button type="button" aria-label="Klock" onClick={onClick} style={{ display: 'block', padding: 0, border: 0, background: 'transparent', borderRadius: 40, cursor: 'pointer' }}>{dessin}</button>
        : dessin}
    </div>
  );
}

/** La bulle. `key` change avec le texte pour rejouer la petite apparition. */
export function KlockBulle({ mot, theme = 'clair', petite = false }: { mot: string | null; theme?: KlockTheme; petite?: boolean }) {
  return (
    <div aria-live="polite" style={{ height: petite ? 'auto' : 60, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      {mot && (
        <p key={mot} className={petite ? 'klock-bulle klock-bulle--petite' : 'klock-bulle'} data-theme={theme}>
          {mot}
          <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden="true"><path d="M0 0 H26 L11 14 Q9 6 0 0 Z" /></svg>
        </p>
      )}
    </div>
  );
}

/* Le dessin. L'ordre compte : les aiguilles sont les dernières du corps, donc toujours devant le visage et les objets.
   Chaque élément .k-v-<action> n'est visible que pendant cette action. */
function Dessin() {
  return (
    <>
      <ellipse className="k-sol" cx="200" cy="350" rx="92" ry="9" fill="var(--k-sol)" />
      <g className="k-v k-v-court">
        <rect x="92" y="346" width="216" height="12" rx="6" fill="var(--k-objet)" />
        <path className="k-tapis" d="M104 352 H296" stroke="var(--k-tour)" strokeWidth="4" strokeDasharray="16 14" fill="none" />
        <path className="k-vite" d="M30 190 H84 M14 232 H74 M34 274 H86" fill="none" stroke="var(--k-tour)" strokeWidth="8" strokeLinecap="round" />
      </g>
      <g className="k-v k-v-ordi">
        <g className="k-papier k-p1">
          <rect x="84" y="236" width="34" height="42" rx="6" fill="#FFFFFF" stroke="var(--k-tour)" strokeWidth="4" />
          <path d="M93 250 H109 M93 260 H104" stroke="var(--k-tour)" strokeWidth="4" strokeLinecap="round" />
        </g>
      </g>
      <g className="k-v k-v-ordi">
        <g className="k-papier k-p2">
          <rect x="282" y="236" width="34" height="42" rx="6" fill="#FFFFFF" stroke="var(--k-tour)" strokeWidth="4" />
          <path d="M291 250 H307 M291 260 H302" stroke="var(--k-tour)" strokeWidth="4" strokeLinecap="round" />
        </g>
      </g>
      <g className="k-v k-v-ordi">
        <g className="k-papier k-p3">
          <rect x="268" y="236" width="34" height="42" rx="6" fill="#FFFFFF" stroke="var(--k-tour)" strokeWidth="4" />
          <path d="M277 250 H293 M277 260 H288" stroke="var(--k-tour)" strokeWidth="4" strokeLinecap="round" />
        </g>
      </g>
      <g className="k-corps">
        <g className="k-pied k-pg">
          <rect x="146" y="316" width="34" height="32" rx="13" style={{ fill: 'var(--k-membre)' }} />
        </g>
        <g className="k-pied k-pd">
          <rect x="220" y="316" width="34" height="32" rx="13" style={{ fill: 'var(--k-membre)' }} />
        </g>
        <g className="k-tete">
          <circle cx="200" cy="238" r="98" fill="var(--k-tour)" />
          <circle cx="200" cy="238" r="80" fill="var(--k-cadran)" />
          <line x1="200.0" y1="168.0" x2="200.0" y2="180.0" stroke="var(--k-encre)" strokeWidth="5" strokeLinecap="round" />
          <line x1="235.0" y1="177.4" x2="231.5" y2="183.4" stroke="var(--k-grad)" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="260.6" y1="203.0" x2="254.6" y2="206.5" stroke="var(--k-grad)" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="270.0" y1="238.0" x2="258.0" y2="238.0" stroke="var(--k-encre)" strokeWidth="5" strokeLinecap="round" />
          <line x1="260.6" y1="273.0" x2="254.6" y2="269.5" stroke="var(--k-grad)" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="235.0" y1="298.6" x2="231.5" y2="292.6" stroke="var(--k-grad)" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="200.0" y1="308.0" x2="200.0" y2="296.0" stroke="var(--k-encre)" strokeWidth="5" strokeLinecap="round" />
          <line x1="165.0" y1="298.6" x2="168.5" y2="292.6" stroke="var(--k-grad)" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="139.4" y1="273.0" x2="145.4" y2="269.5" stroke="var(--k-grad)" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="130.0" y1="238.0" x2="142.0" y2="238.0" stroke="var(--k-encre)" strokeWidth="5" strokeLinecap="round" />
          <line x1="139.4" y1="203.0" x2="145.4" y2="206.5" stroke="var(--k-grad)" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="165.0" y1="177.4" x2="168.5" y2="183.4" stroke="var(--k-grad)" strokeWidth="3.5" strokeLinecap="round" />
          <g className="k-v k-v-ennui k-v-reveil k-v-grogne k-v-pret k-v-ecoute k-v-comprend k-v-note k-v-surpris k-v-question k-v-non k-v-ordi k-v-bricole k-v-loupe k-v-court k-v-supplie k-v-sursaut k-v-jongle k-v-peinture k-v-telephone">
            <g className="k-regard">
              <g className="k-oeil" style={{ transformOrigin: '176px 230px' }}>
                <circle cx="176" cy="230" r="14" fill="var(--k-encre)" />
                <circle className="k-pup" cx="176" cy="230" r="4.8" fill="var(--k-reflet)" />
              </g>
              <g className="k-oeil" style={{ transformOrigin: '224px 230px' }}>
                <circle cx="224" cy="230" r="14" fill="var(--k-encre)" />
                <circle className="k-pup" cx="224" cy="230" r="4.8" fill="var(--k-reflet)" />
              </g>
            </g>
          </g>
          <g className="k-v k-v-fier">
            <g className="k-oeil" style={{ transformOrigin: '176px 230px' }}>
              <circle cx="176" cy="230" r="14" fill="var(--k-encre)" />
              <circle className="k-pup" cx="176" cy="230" r="4.8" fill="var(--k-reflet)" />
            </g>
          </g>
          <path className="k-v k-v-fier" d="M211 234 Q224 218 237 234" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="8" />
          <g className="k-v k-v-ennui">
            <g className="k-paupiere">
              <rect x="156" y="198" width="88" height="31" fill="var(--k-cadran)" />
              <path d="M161 229 H191 M209 229 H239" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" />
            </g>
          </g>
          <path className="k-v k-v-dodo k-v-cafe" d="M163 230 Q176 242 189 230 M211 230 Q224 242 237 230" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6.5" />
          <path className="k-v k-v-fini k-v-rire" d="M163 236 Q176 217 189 236 M211 236 Q224 217 237 236" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="8" />
          <path className="k-v k-v-etire" d="M164 221 L187 230 L164 239 M236 221 L213 230 L236 239" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="7" />
          <path className="k-fache" d="M158 205 L190 215 M242 205 L210 215" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="7" />
          <path className="k-v k-v-question" d="M208 207 Q224 197 240 206" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" />
          <path className="k-v k-v-supplie" d="M158 213 L188 202 M242 213 L212 202" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" />
          <path className="k-v k-v-surpris k-v-sursaut" d="M162 203 Q176 194 190 203 M210 203 Q224 194 238 203" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" />
          <g className="k-v k-v-ennui">
            <path className="k-plate" d="M189 263 H211" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" />
            <ellipse className="k-baille" cx="200" cy="266" rx="13" ry="16" fill="var(--k-encre)" />
          </g>
          <ellipse className="k-v k-v-dodo k-ronfle" cx="200" cy="262" rx="6" ry="7" fill="var(--k-encre)" />
          <ellipse className="k-v k-v-etire k-grand" cx="200" cy="268" rx="14" ry="17" fill="var(--k-encre)" />
          <path className="k-v k-v-pret k-v-comprend k-v-note k-v-cafe k-v-jongle k-v-peinture k-sourire" d="M187 259 Q200 270 213 259" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" />
          <path className="k-moue" d="M186 267 Q200 255 214 267" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" />
          <ellipse className="k-v k-v-ecoute" cx="200" cy="263" rx="6.5" ry="8" fill="var(--k-encre)" />
          <ellipse className="k-v k-v-surpris k-v-sursaut" cx="200" cy="266" rx="10" ry="12" fill="var(--k-encre)" />
          <ellipse className="k-v k-v-telephone k-parle" cx="196" cy="263" rx="11" ry="10" fill="var(--k-encre)" />
          <path className="k-v k-v-non k-v-supplie" d="M184 264 Q190 256 196 263 T208 263 T217 262" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" />
          <path className="k-v k-v-question" d="M189 263 Q202 256 212 265" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" />
          <path className="k-v k-v-fier" d="M186 260 Q206 274 217 256" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6.5" />
          <path className="k-v k-v-loupe" d="M184 264 H204" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="6" />
          <g className="k-v k-v-ordi k-v-bricole">
            <path d="M190 258 H210" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5.5" />
            <path d="M202 259 V262 A6 6 0 0 0 214 262 V258 Z" fill="#F08BA6" />
          </g>
          <path className="k-v k-v-reveil k-v-fini k-v-rire k-v-court" d="M182 254 H218 A18 18 0 0 1 182 254 Z" fill="var(--k-encre)" stroke="var(--k-encre)" strokeWidth="3" strokeLinejoin="round" />
          <g className="k-v k-v-ordi">
            <g fill="rgba(166,171,242,.16)" stroke="var(--k-encre)" strokeWidth="5">
              <circle cx="175" cy="231" r="22" />
              <circle cx="225" cy="231" r="22" />
            </g>
            <path d="M197 228 Q200 225 203 228" fill="none" stroke="var(--k-encre)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5" />
          </g>
        </g>
        <g className="k-v k-v-ordi">
          <rect x="138" y="274" width="124" height="70" rx="10" fill="var(--k-objet)" />
          <rect x="122" y="338" width="156" height="11" rx="5.5" fill="#5A60B8" />
          <g transform="translate(180 289) scale(.064)" fill="var(--k-tour)">
            <rect x="104" y="69" width="82" height="487" />
            <polygon points="481,69 520,69 256,300 220,300" />
            <path d="M209 318 H320 C342 318 353 327 361 335 L520 556 H425 L282 355 C276 346 268 336 255 336 H209 Z" />
          </g>
          <circle className="k-patte k-pa" cx="126" cy="326" r="13" style={{ fill: 'var(--k-membre)' }} />
          <circle className="k-patte k-pb" cx="274" cy="326" r="13" style={{ fill: 'var(--k-membre)' }} />
        </g>
        <g className="k-v k-v-bricole">
          <path d="M340 318 L357 328 V345 L340 350 L323 345 V328 Z" fill="var(--k-tour)" stroke="var(--k-moyen)" strokeWidth="5" strokeLinejoin="round" />
          <circle cx="340" cy="335" r="6" fill="var(--k-moyen)" />
          <path className="k-etinc" d="M318 296 L306 280 M342 290 V270 M364 300 L378 286" fill="none" stroke="#F2B04B" strokeWidth="7" strokeLinecap="round" />
          <g className="k-marteau">
            <rect x="264" y="214" width="12" height="80" rx="6" fill="#B9803A" />
            <rect x="246" y="200" width="48" height="27" rx="8" fill="#5C5C66" />
            <circle className="" cx="270" cy="292" r="13" style={{ fill: 'var(--k-membre)' }} />
          </g>
          <circle className="" cx="112" cy="292" r="13" style={{ fill: 'var(--k-membre)' }} />
        </g>
        <g className="k-v k-v-loupe">
          <g className="k-lentille">
            <path d="M251 258 L284 292" fill="none" stroke="#B9803A" strokeWidth="13" strokeLinecap="round" />
            <circle cx="224" cy="230" r="38" fill="var(--k-cadran)" stroke="var(--k-moyen)" strokeWidth="9" />
            <g className="k-oeil" style={{ transformOrigin: '224px 230px' }}>
              <circle cx="224" cy="230" r="25" fill="var(--k-encre)" />
              <circle className="k-pup" cx="224" cy="230" r="8.5" fill="var(--k-reflet)" />
            </g>
            <circle className="" cx="288" cy="297" r="13" style={{ fill: 'var(--k-membre)' }} />
          </g>
        </g>
        <g className="k-v k-v-court">
          <circle className="k-bras k-b1" cx="116" cy="268" r="13" style={{ fill: 'var(--k-membre)' }} />
          <circle className="k-bras k-b2" cx="284" cy="268" r="13" style={{ fill: 'var(--k-membre)' }} />
          <path className="k-goutte" d="M112 168 C119 178 120 187 112 187 C104 187 105 178 112 168 Z" fill="#7FB6F5" />
        </g>
        <g className="k-v k-v-cafe">
          <path className="k-vapeur" d="M246 250 Q238 240 246 230 T246 210 M266 250 Q258 240 266 230 T266 210" fill="none" stroke="#9A9DB8" strokeWidth="5" strokeLinecap="round" />
          <g className="k-tasse">
            <path d="M278 276 H288 A11 11 0 0 1 288 298 H276" fill="none" stroke="var(--k-moyen)" strokeWidth="7" />
            <path d="M232 264 H280 V294 A12 12 0 0 1 268 306 H244 A12 12 0 0 1 232 294 Z" fill="var(--k-moyen)" />
            <circle className="" cx="234" cy="290" r="13" style={{ fill: 'var(--k-membre)' }} />
          </g>
        </g>
        <g className="k-v k-v-note">
          <g transform="rotate(5 250 306)">
            <rect x="216" y="268" width="66" height="78" rx="8" fill="#FFFFFF" stroke="var(--k-moyen)" strokeWidth="5" />
            <path className="k-lignes" d="M229 288 H268 M229 304 H268 M229 320 H254" fill="none" stroke="var(--k-tour)" strokeWidth="5" strokeLinecap="round" />
          </g>
          <g className="k-crayon">
            <path d="M256 316 L290 272" stroke="#F2B04B" strokeWidth="10" strokeLinecap="round" />
            <circle cx="256" cy="316" r="4" fill="#0b0c16" />
            <circle className="" cx="288" cy="276" r="13" style={{ fill: 'var(--k-membre)' }} />
          </g>
        </g>
        <g className="k-v k-v-question">
          <circle className="" cx="232" cy="296" r="13" style={{ fill: 'var(--k-membre)' }} />
        </g>
        <g className="k-v k-v-reveil k-v-fini">
          <circle className="k-main k-mg" cx="86" cy="206" r="13" style={{ fill: 'var(--k-membre)' }} />
          <circle className="k-main k-md" cx="314" cy="206" r="13" style={{ fill: 'var(--k-membre)' }} />
        </g>
        <g className="k-v k-v-etire">
          <circle className="k-haut k-h1" cx="104" cy="128" r="13" style={{ fill: 'var(--k-membre)' }} />
          <circle className="k-haut k-h2" cx="296" cy="128" r="13" style={{ fill: 'var(--k-membre)' }} />
        </g>
        <g className="k-v k-v-supplie">
          <g className="k-priere">
            <circle className="" cx="188" cy="300" r="13" style={{ fill: 'var(--k-membre)' }} />
            <circle className="" cx="212" cy="300" r="13" style={{ fill: 'var(--k-membre)' }} />
          </g>
        </g>
        <g className="k-v k-v-jongle">
          <circle className="k-jm" cx="104" cy="296" r="13" style={{ fill: 'var(--k-membre)' }} />
          <circle className="k-jm k-j2" cx="296" cy="296" r="13" style={{ fill: 'var(--k-membre)' }} />
          <circle className="k-balle" r="13" fill="#F2B04B" />
          <circle className="k-balle k-bb" r="13" fill="var(--k-moyen)" />
          <circle className="k-balle k-bc" r="13" fill="#5BC98F" />
        </g>
        <g className="k-v k-v-peinture">
          <rect x="306" y="136" width="72" height="212" rx="6" fill="#FFFFFF" stroke="var(--k-moyen)" strokeWidth="5" />
          <rect className="k-couche" x="311" y="141" width="62" height="202" rx="3" fill="var(--k-tour)" />
          <g className="k-rouleau">
            <path d="M268 290 L300 262 V232 H318" fill="none" stroke="#5C5C66" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            <rect x="312" y="219" width="60" height="26" rx="10" fill="var(--k-moyen)" />
            <circle className="" cx="268" cy="290" r="13" style={{ fill: 'var(--k-membre)' }} />
          </g>
          <g fill="var(--k-tour)">
            <circle cx="150" cy="262" r="6" />
            <circle cx="163" cy="273" r="3.500" />
          </g>
        </g>
        <g className="k-v k-v-telephone">
          <g className="k-combine">
            <rect x="279" y="186" width="30" height="74" rx="11" fill="var(--k-objet)" transform="rotate(10 294 223)" />
            <rect x="286" y="198" width="16" height="4" rx="2" fill="var(--k-tour)" transform="rotate(10 294 223)" />
            <circle className="" cx="296" cy="248" r="13" style={{ fill: 'var(--k-membre)' }} />
          </g>
          <path className="k-onde" d="M326 196 Q338 214 330 236 M344 184 Q362 212 350 246" fill="none" stroke="#F2B04B" strokeWidth="7" strokeLinecap="round" />
        </g>
        <g className="k-tete">
          <g className="k-g k-m">
            <g className="k-tic">
              <rect x="194" y="54" width="12" height="94" rx="6" style={{ fill: 'var(--k-membre)' }} />
            </g>
          </g>
          <g className="k-g k-h">
            <g className="k-tac">
              <rect x="191" y="78" width="18" height="70" rx="9" style={{ fill: 'var(--k-membre)' }} />
            </g>
          </g>
          <circle cx="200" cy="142" r="12" style={{ fill: 'var(--k-membre)' }} />
        </g>
      </g>
      <g className="k-v k-v-grogne" fill="#B9BCCB">
        <g className="k-pouf">
          <circle cx="78" cy="196" r="12" />
          <circle cx="60" cy="184" r="8" />
        </g>
        <g className="k-pouf k-pf2">
          <circle cx="322" cy="196" r="12" />
          <circle cx="340" cy="184" r="8" />
        </g>
      </g>
      <g className="k-v k-v-dodo" style={{ fill: 'none', stroke: 'var(--k-z)', strokeWidth: '7', strokeLinecap: 'round', strokeLinejoin: 'round' }}>
        <path className="k-zz" d="M286 150 H304 L286 170 H304" />
        <path className="k-zz k-z2" d="M306 112 H330 L306 138 H330" />
        <path className="k-zz k-z3" d="M330 64 H360 L330 98 H360" />
      </g>
      <path className="k-v k-v-reveil k-v-sursaut k-eclat" d="M96 112 L78 94 M76 152 L52 144 M304 112 L322 94 M324 152 L348 144" fill="none" stroke="#F2B04B" strokeWidth="8" strokeLinecap="round" />
      <g className="k-v k-v-comprend">
        <g className="k-ampoule">
          <path d="M304 92 A25 25 0 1 1 336 92 Q331 97 331 104 H309 Q309 97 304 92 Z" fill="#F2B04B" />
          <path d="M311 113 H329" strokeWidth="7" strokeLinecap="round" style={{ stroke: 'var(--k-socle)' }} />
        </g>
      </g>
      <g className="k-v k-v-question">
        <g className="k-ampoule">
          <path d="M304 88 A18 18 0 1 1 330 104 Q322 109 322 118" fill="none" stroke="#F2B04B" strokeWidth="10" strokeLinecap="round" />
          <circle cx="322" cy="137" r="6.500" fill="#F2B04B" />
        </g>
      </g>
      <g className="k-v k-v-surpris">
        <g className="k-ampoule">
          <path d="M322 72 V106" fill="none" stroke="#F2B04B" strokeWidth="11" strokeLinecap="round" />
          <circle cx="322" cy="126" r="6.5" fill="#F2B04B" />
        </g>
      </g>
      <g className="k-v k-v-fini">
        <rect className="k-conf" style={{ '--k-a': '0deg', animationDelay: '0.00s' } as CSSProperties} x="192" y="90" width="16" height="10" rx="3" fill="var(--k-tour)" />
        <rect className="k-conf" style={{ '--k-a': '36deg', animationDelay: '-0.12s' } as CSSProperties} x="192" y="90" width="16" height="10" rx="3" fill="#F2B04B" />
        <rect className="k-conf" style={{ '--k-a': '72deg', animationDelay: '-0.24s' } as CSSProperties} x="192" y="90" width="16" height="10" rx="3" fill="#5BC98F" />
        <rect className="k-conf" style={{ '--k-a': '108deg', animationDelay: '0.00s' } as CSSProperties} x="192" y="90" width="16" height="10" rx="3" fill="var(--k-tour)" />
        <rect className="k-conf" style={{ '--k-a': '144deg', animationDelay: '-0.12s' } as CSSProperties} x="192" y="90" width="16" height="10" rx="3" fill="#F2B04B" />
        <rect className="k-conf" style={{ '--k-a': '180deg', animationDelay: '-0.24s' } as CSSProperties} x="192" y="90" width="16" height="10" rx="3" fill="#5BC98F" />
        <rect className="k-conf" style={{ '--k-a': '216deg', animationDelay: '0.00s' } as CSSProperties} x="192" y="90" width="16" height="10" rx="3" fill="var(--k-tour)" />
        <rect className="k-conf" style={{ '--k-a': '252deg', animationDelay: '-0.12s' } as CSSProperties} x="192" y="90" width="16" height="10" rx="3" fill="#F2B04B" />
        <rect className="k-conf" style={{ '--k-a': '288deg', animationDelay: '-0.24s' } as CSSProperties} x="192" y="90" width="16" height="10" rx="3" fill="#5BC98F" />
        <rect className="k-conf" style={{ '--k-a': '324deg', animationDelay: '0.00s' } as CSSProperties} x="192" y="90" width="16" height="10" rx="3" fill="var(--k-tour)" />
      </g>
      <g className="k-v k-v-fini k-v-fier">
        <g className="k-coche">
          <circle cx="292" cy="312" r="30" fill="#2E9E68" stroke="#FFFFFF" strokeWidth="6" />
          <path d="M279 313 L289 323 L306 303" fill="none" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </g>
    </>
  );
}
