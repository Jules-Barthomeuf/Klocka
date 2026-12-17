import jetons from './src/design/jetons.json' with { type: 'json' };

/** @type {import('tailwindcss').Config} */
export default {
    darkMode: ["class"],
    content: ["./index.html", "./src/**/*.{ts,tsx,js,jsx}"],
  theme: {
  	extend: {
  		fontFamily: {
  			// La police choisie dans Personnalisation, sinon Instrument Sans.
  			sans: ['var(--k-police, "Inter")', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
  			// Les pastilles de critères et les étiquettes de source du journal
  			// d'analyse : Montserrat, toujours en capitales.
  			pill: ['Montserrat', 'Instrument Sans', 'system-ui', 'sans-serif'],
  			// La page projet, titres et onglets compris.
  			// La page projet suit la police de l'application (maquettes du 28 septembre).
  			projet: ['var(--k-police, "Inter")', 'Inter', 'system-ui', 'sans-serif'],
  			// Le titre d'apparat : la page Projet et l'accueil d'ALX.
  			// `font-cormorant` demandait une famille qui n'était nulle part ;
  			// onze titres retombaient en silence sur la police par défaut.
  			display: ['Instrument Serif', 'Georgia', 'serif'],
  			// Les titres et les grands chiffres de la refonte « tableau de bord » (4 déc. 2026).
  			titre: ['"DM Sans"', 'var(--k-police, "Inter")', 'system-ui', 'sans-serif'],
  		},
  		// Le motif des cartes à grille (components/ui/card-with-grid-ellipsis-pattern).
  		backgroundImage: {
  			'grid-pattern': `url("data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 800 800%22%3E%3Cg stroke-width=%223.5%22 stroke=%22hsla(0, 0%25, 100%25, 1.00)%22 fill=%22none%22%3E%3Crect width=%22400%22 height=%22400%22 x=%220%22 y=%220%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%220%22 cy=%220%22 fill=%22hsla(0, 0%25, 100%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22400%22 y=%220%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22400%22 cy=%220%22 fill=%22hsla(0, 0%25, 100%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22800%22 y=%220%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22800%22 cy=%220%22 fill=%22hsla(0, 0%25, 100%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%220%22 y=%22400%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%220%22 cy=%22400%22 fill=%22hsla(0, 0%25, 100%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22400%22 y=%22400%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22400%22 cy=%22400%22 fill=%22hsla(0, 0%25, 100%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22800%22 y=%22400%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22800%22 cy=%22400%22 fill=%22hsla(0, 0%25, 100%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%220%22 y=%22800%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%220%22 cy=%22800%22 fill=%22hsla(0, 0%25, 100%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22400%22 y=%22800%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22400%22 cy=%22800%22 fill=%22hsla(0, 0%25, 100%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22800%22 y=%22800%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22800%22 cy=%22800%22 fill=%22hsla(0, 0%25, 100%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3C/g%3E%3C/svg%3E")`,
  			'grid-pattern-light': `url("data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 800 800%22%3E%3Cg stroke-width=%223.5%22 stroke=%22hsla(215, 16%25, 47%25, 1.00)%22 fill=%22none%22%3E%3Crect width=%22400%22 height=%22400%22 x=%220%22 y=%220%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%220%22 cy=%220%22 fill=%22hsla(215, 16%25, 47%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22400%22 y=%220%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22400%22 cy=%220%22 fill=%22hsla(215, 16%25, 47%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22800%22 y=%220%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22800%22 cy=%220%22 fill=%22hsla(215, 16%25, 47%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%220%22 y=%22400%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%220%22 cy=%22400%22 fill=%22hsla(215, 16%25, 47%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22400%22 y=%22400%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22400%22 cy=%22400%22 fill=%22hsla(215, 16%25, 47%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22800%22 y=%22400%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22800%22 cy=%22400%22 fill=%22hsla(215, 16%25, 47%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%220%22 y=%22800%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%220%22 cy=%22800%22 fill=%22hsla(215, 16%25, 47%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22400%22 y=%22800%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22400%22 cy=%22800%22 fill=%22hsla(215, 16%25, 47%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3Crect width=%22400%22 height=%22400%22 x=%22800%22 y=%22800%22 opacity=%220.15%22%3E%3C/rect%3E%3Ccircle r=%2210.85%22 cx=%22800%22 cy=%22800%22 fill=%22hsla(215, 16%25, 47%25, 1.00)%22 stroke=%22none%22%3E%3C/circle%3E%3C/g%3E%3C/svg%3E")`,
  		},
  		// Trois rayons : un champ, un bloc, une pastille. `lg`/`md`/`sm`
  		// restent pour les composants shadcn, calés sur les mêmes valeurs.
  		borderRadius: {
  			champ: jetons.rayons.champ,
  			bloc: jetons.rayons.bloc,
  			carte: jetons.rayons.carte,
  			saisie: jetons.rayons.saisie,
  			interne: jetons.rayons.interne,
  			lg: jetons.rayons.interne,
  			md: jetons.rayons.champ,
  			sm: '6px',
  		},
  		// Sept pas, et rien entre les deux.
  		fontSize: Object.fromEntries(Object.entries(jetons.texte).map(([nom, taille]) => [nom, taille])),
  		colors: {
  			// --- La palette Klocka -------------------------------------------
			// Les valeurs ne sont plus recopiées ici : chaque jeton pointe sur sa
			// variable CSS, définie deux fois dans index.css (sombre par défaut,
			// clair sous [data-theme=clair]). C'est ce qui fait basculer les quelque
			// cinq mille usages de classes sans toucher un seul composant.
			//
			// Un jeton plein passe par son triplet RGB et garde <alpha-value> : sans
			// cela « bg-fond/70 » et « bg-encre/[0.07] » perdraient leur opacité.
			// Un jeton déjà translucide (surface, trait, bord) se donne entier.
			// Les rôles du design system de la refonte (4 déc. 2026) : index.css, « La refonte « tableau de bord » ».
			panel: 'var(--k-panel)',
			'panel-solid': 'rgb(var(--k-surface-pleine-rgb) / <alpha-value>)',
			ctl: 'var(--k-ctl)',
			'seg-on': 'var(--k-seg-on)',
			carte: 'var(--k-carte)',
			'carte-survol': 'var(--k-carte-survol)',
			ligne: 'var(--k-ligne)',
			'ligne-survol': 'var(--k-ligne-survol)',
			divider: 'var(--k-divider)',
			'card-border': 'var(--k-bord-doux)',
			inverse: 'rgb(var(--k-encre-rgb) / <alpha-value>)',
			'on-inverse': 'var(--k-on-inverse)',
			pos: 'rgb(var(--k-pos-rgb) / <alpha-value>)',
			neg: 'rgb(var(--k-neg-rgb) / <alpha-value>)',
			badge: 'rgb(var(--k-badge-rgb) / <alpha-value>)',
			fond: 'rgb(var(--k-fond-rgb) / <alpha-value>)',
			'fond-halo': 'rgb(var(--k-fond-halo-rgb) / <alpha-value>)',
			surface: 'var(--k-surface)',
			'surface-pleine': 'rgb(var(--k-surface-pleine-rgb) / <alpha-value>)',
			'carte-grille': 'rgb(var(--k-carte-grille-rgb) / <alpha-value>)',
			relief: 'var(--k-relief)',
			encre: 'rgb(var(--k-encre-rgb) / <alpha-value>)',
			craie: 'rgb(var(--k-craie-rgb) / <alpha-value>)',
			ardoise: 'rgb(var(--k-ardoise-rgb) / <alpha-value>)',
			brume: 'rgb(var(--k-brume-rgb) / <alpha-value>)',
			menthe: 'rgb(var(--k-menthe-rgb) / <alpha-value>)',
			'menthe-clair': 'rgb(var(--k-menthe-clair-rgb) / <alpha-value>)',
			'menthe-survol': 'rgb(var(--k-menthe-survol-rgb) / <alpha-value>)',
			'menthe-fonce': 'rgb(var(--k-menthe-fonce-rgb) / <alpha-value>)',
			'menthe-texte': 'rgb(var(--k-menthe-texte-rgb) / <alpha-value>)',
			'sur-menthe': 'rgb(var(--k-sur-menthe-rgb) / <alpha-value>)',
			'menthe-pale': 'rgb(var(--k-menthe-pale-rgb) / <alpha-value>)',
			'sur-menthe-pale': 'rgb(var(--k-sur-menthe-pale-rgb) / <alpha-value>)',
			rail: 'rgb(var(--k-rail-rgb) / <alpha-value>)',
			'rail-actif': 'var(--k-rail-actif)',
			barre: 'rgb(var(--k-barre-rgb) / <alpha-value>)',
			'barre-relief': 'rgb(var(--k-barre-relief-rgb) / <alpha-value>)',
			trait: 'var(--k-trait)',
			bord: 'var(--k-bord)',
			'bord-doux': 'var(--k-bord-doux)',
			'bord-vif': 'var(--k-bord-vif)',
			alerte: 'rgb(var(--k-alerte-rgb) / <alpha-value>)',
			ambre: 'rgb(var(--k-ambre-rgb) / <alpha-value>)',
			'statut-lavande': 'rgb(var(--k-statut-lavande-rgb) / <alpha-value>)',
			'statut-lavande-fond': 'rgb(var(--k-statut-lavande-fond-rgb) / <alpha-value>)',
			'statut-bleu': 'rgb(var(--k-statut-bleu-rgb) / <alpha-value>)',
			'statut-bleu-fond': 'rgb(var(--k-statut-bleu-fond-rgb) / <alpha-value>)',
			'statut-menthe': 'rgb(var(--k-statut-menthe-rgb) / <alpha-value>)',
			'statut-menthe-fond': 'rgb(var(--k-statut-menthe-fond-rgb) / <alpha-value>)',
			'statut-ambre': 'rgb(var(--k-statut-ambre-rgb) / <alpha-value>)',
			'statut-ambre-fond': 'rgb(var(--k-statut-ambre-fond-rgb) / <alpha-value>)',
			'statut-corail': 'rgb(var(--k-statut-corail-rgb) / <alpha-value>)',
			'statut-corail-fond': 'rgb(var(--k-statut-corail-fond-rgb) / <alpha-value>)',
			'statut-turquoise': 'rgb(var(--k-statut-turquoise-rgb) / <alpha-value>)',
			'statut-turquoise-fond': 'rgb(var(--k-statut-turquoise-fond-rgb) / <alpha-value>)',
			'statut-orchidee': 'rgb(var(--k-statut-orchidee-rgb) / <alpha-value>)',
			'statut-orchidee-fond': 'rgb(var(--k-statut-orchidee-fond-rgb) / <alpha-value>)',
			'statut-gris': 'rgb(var(--k-statut-gris-rgb) / <alpha-value>)',
			'statut-gris-fond': 'rgb(var(--k-statut-gris-fond-rgb) / <alpha-value>)',
			vert: 'rgb(var(--k-vert-rgb) / <alpha-value>)',
			jaune: 'rgb(var(--k-jaune-rgb) / <alpha-value>)',
			or: 'rgb(var(--k-or-rgb) / <alpha-value>)',
			'lu-ia': 'rgb(var(--k-lu-ia-rgb) / <alpha-value>)',
			bleu: 'rgb(var(--k-bleu-rgb) / <alpha-value>)',
			pervenche: 'rgb(var(--k-pervenche-rgb) / <alpha-value>)',
			'sur-pervenche': 'rgb(var(--k-sur-pervenche-rgb) / <alpha-value>)',
			'crm-tableau': 'var(--k-crm-tableau)',
			appel: 'rgb(var(--k-appel-rgb) / <alpha-value>)',
			ecrire: 'rgb(var(--k-ecrire-rgb) / <alpha-value>)',
			surveiller: 'rgb(var(--k-surveiller-rgb) / <alpha-value>)',
			'emplacement-1': 'rgb(var(--k-emplacement-1-rgb) / <alpha-value>)',
			'emplacement-1bis': 'rgb(var(--k-emplacement-1bis-rgb) / <alpha-value>)',
			'emplacement-2': 'rgb(var(--k-emplacement-2-rgb) / <alpha-value>)',
  			background: 'hsl(var(--background))',
  			foreground: 'hsl(var(--foreground))',
  			card: {
  				DEFAULT: 'hsl(var(--card))',
  				foreground: 'hsl(var(--card-foreground))'
  			},
  			popover: {
  				DEFAULT: 'hsl(var(--popover))',
  				foreground: 'hsl(var(--popover-foreground))'
  			},
  			primary: {
  				DEFAULT: 'hsl(var(--primary))',
  				foreground: 'hsl(var(--primary-foreground))'
  			},
  			secondary: {
  				DEFAULT: 'hsl(var(--secondary))',
  				foreground: 'hsl(var(--secondary-foreground))'
  			},
  			muted: {
  				DEFAULT: 'hsl(var(--muted))',
  				foreground: 'hsl(var(--muted-foreground))'
  			},
  			accent: {
  				DEFAULT: 'hsl(var(--accent))',
  				foreground: 'hsl(var(--accent-foreground))'
  			},
  			destructive: {
  				DEFAULT: 'hsl(var(--destructive))',
  				foreground: 'hsl(var(--destructive-foreground))'
  			},
  			border: 'hsl(var(--border))',
  			input: 'hsl(var(--input))',
  			ring: 'hsl(var(--ring))',
  			chart: {
  				'1': 'hsl(var(--chart-1))',
  				'2': 'hsl(var(--chart-2))',
  				'3': 'hsl(var(--chart-3))',
  				'4': 'hsl(var(--chart-4))',
  				'5': 'hsl(var(--chart-5))'
  			},
  			sidebar: {
  				DEFAULT: 'hsl(var(--sidebar-background))',
  				foreground: 'hsl(var(--sidebar-foreground))',
  				primary: 'hsl(var(--sidebar-primary))',
  				'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
  				accent: 'hsl(var(--sidebar-accent))',
  				'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
  				border: 'hsl(var(--sidebar-border))',
  				ring: 'hsl(var(--sidebar-ring))'
  			}
  		},
  		keyframes: {
  			'accordion-down': {
  				from: {
  					height: '0'
  				},
  				to: {
  					height: 'var(--radix-accordion-content-height)'
  				}
  			},
  			'accordion-up': {
  				from: {
  					height: 'var(--radix-accordion-content-height)'
  				},
  				to: {
  					height: '0'
  				}
  			}
  		},
  		animation: {
  			'accordion-down': 'accordion-down 0.2s ease-out',
  			'accordion-up': 'accordion-up 0.2s ease-out'
  		}
  	}
  },
  plugins: [require("tailwindcss-animate")],
}