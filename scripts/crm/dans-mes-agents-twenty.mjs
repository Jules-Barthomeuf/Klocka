// « Envoyer dans Mes agents » depuis la Prospection (2 déc. 2026, Jules : « on doit pouvoir facilement depuis l'onglet
// prospection envoyer dans Mes agents ») : la case « Dans Mes agents » (oui / non) sur Agent immobilier. Cochée, l'agent
// est dans Mes agents même sans fiche reçue (server/crm/ecran.js, A_ENVOYE et SANS_FICHE). Rejouable.
//   node scripts/crm/dans-mes-agents-twenty.mjs
import 'dotenv/config';
import { twentyConfigure, objetsTwenty, creerChamp } from '../../server/twenty.js';

if (!twentyConfigure()) {
  console.error('TWENTY_URL / TWENTY_API_KEY manquants');
  process.exit(1);
}
const agents = (await objetsTwenty()).find((x) => x.nameSingular === 'agentImmobilier');
if (!agents) throw new Error('Objet « Agent immobilier » introuvable.');
if ((agents.fields || []).some((f) => f.name === 'dansMesAgents')) console.log('= Agent immobilier · Dans Mes agents déjà là');
else {
  await creerChamp({ objectMetadataId: agents.id, name: 'dansMesAgents', label: 'Dans Mes agents', type: 'BOOLEAN', icon: 'IconUserCheck', defaultValue: false, description: 'Envoyé dans Mes agents depuis la Prospection, sans fiche reçue (Klocka)' });
  console.log('+ Agent immobilier · Dans Mes agents');
}
process.exit(0);
