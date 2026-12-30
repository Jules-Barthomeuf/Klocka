// La vie du local (server/vie-du-local.js) : les annonces du BODACC à l'adresse, triées entre la boutique et les bureaux
// des étages, et la phrase calculée.

import test from 'node:test';
import assert from 'node:assert/strict';
import { classerActivite, evenementsDuLocal, phraseVieDuLocal, ventesDesMurs } from './vie-du-local.js';

const adresse = (numero, nomVoie = "d'Amsterdam") => ({ numeroVoie: numero, typeVoie: 'rue', nomVoie, codePostal: '75008', ville: 'Paris' });
const annonce = ({ id, date, famille, qui, siren, activite = null, numero = '51', vendeur = null, sirenVendeur = null, origine = '', nature = null, etab = true }) => ({
  id, dateparution: date, familleavis: famille, commercant: [qui, vendeur].filter(Boolean).join(', '),
  listepersonnes: JSON.stringify({ personne: { denomination: qui, numeroImmatriculation: { numeroIdentification: siren }, adresseSiegeSocial: adresse(numero) } }),
  ...(etab ? { listeetablissements: JSON.stringify({ etablissement: { activite, origineFonds: origine, adresse: adresse(numero) } }) } : {}),
  ...(vendeur ? { listeprecedentproprietaire: JSON.stringify({ personne: { denomination: vendeur, numeroImmatriculation: { numeroIdentification: sirenVendeur } } }) } : {}),
  ...(nature ? { jugement: JSON.stringify({ nature }) } : {}),
  url_complete: `https://www.bodacc.fr/${id}`,
});

// Le 51 rue d'Amsterdam tel que le BODACC le rend (30 déc. 2026) : une optique, et les bureaux des étages.
const ANNONCES = [
  annonce({ id: 'A1', date: '2012-01-25', famille: 'immatriculation', qui: 'LIMAY VISION', siren: '508 821 246', activite: 'Optique photographie accessoires' }),
  annonce({ id: 'A2', date: '2014-06-26', famille: 'vente', qui: 'ABS VISION', siren: '802 418 509', vendeur: 'LIMAY VISION', sirenVendeur: '508 821 246', activite: "Le fonds de commerce d'optique lunetterie et accessoires.", origine: 'Fonds acquis par achat au prix stipulé de 100000,00 euros.' }),
  annonce({ id: 'A3', date: '2014-02-27', famille: 'creation', qui: 'IDE&CO', siren: '111 111 111', activite: 'Conseil en stratégie et ressources humaines' }),
  annonce({ id: 'A4', date: '2020-03-12', famille: 'creation', qui: 'Horizon', siren: '222 222 222', activite: "L'édition de logiciels généraux" }),
  annonce({ id: 'A5', date: '2016-06-16', famille: 'collective', qui: 'AIR ET EAU', siren: '333 333 333', etab: false, nature: 'Jugement de clôture pour insuffisance d\'actif' }),
  annonce({ id: 'A6', date: '2015-01-01', famille: 'creation', qui: 'VOISIN', siren: '444 444 444', activite: 'Boulangerie', numero: '53' }),
];

test("classerActivite : la vitrine, le bureau, et ce qu'on ne sait pas", () => {
  assert.equal(classerActivite('Optique photographie accessoires'), 'commerce');
  assert.equal(classerActivite('Restauration traditionnelle'), 'commerce');
  assert.equal(classerActivite('Conseil en stratégie et ressources humaines'), 'bureau');
  assert.equal(classerActivite("L'acquisition, la détention et la gestion de participations"), 'bureau');
  assert.equal(classerActivite('Vente de lunettes et conseil'), 'commerce');
  assert.equal(classerActivite(''), null);
  // Les micro-entreprises domiciliées à l'adresse (Marseille, 30 déc. 2026) ne sont pas la boutique.
  assert.equal(classerActivite('livreur de repas à domicile à vélo (non motorisé)'), 'bureau');
  assert.equal(classerActivite('coursier à vélo'), 'bureau');
  assert.equal(classerActivite('la vente et le commerce en ligne de bijoux fantaisie'), 'bureau');
  assert.equal(classerActivite('bar débit de boissons (sans vente d\'alcool)'), 'commerce');
});

test("seule la boutique de l'adresse reste, les bureaux des étages et le voisin sont écartés", () => {
  const { evenements, exploitants, ecartees } = evenementsDuLocal(ANNONCES, { numero: '51', rue: "Rue d'Amsterdam" });
  assert.deepEqual(evenements.map((e) => e.date), ['2012-01-25', '2014-06-26']);
  assert.equal(ecartees, 3, 'conseil, logiciel, et la procédure d\'une société de bureau');
  assert.deepEqual(exploitants.map((x) => x.nom).sort(), ['ABS VISION', 'LIMAY VISION']);
  const reprise = evenements[1];
  assert.equal(reprise.titre, 'ABS VISION reprend le fonds de LIMAY VISION');
  assert.equal(reprise.detail.replace(/\s/g, ' '), 'optique lunetterie et accessoires · fonds vendu 100 000 €');
  assert.equal(reprise.source, 'BODACC');
});

test("la liquidation d'un commerce de l'adresse se rattache par son SIREN, même sans établissement", () => {
  const avecFin = [...ANNONCES, annonce({ id: 'A7', date: '2019-05-02', famille: 'collective', qui: 'ABS VISION', siren: '802 418 509', etab: false, nature: 'Jugement d\'ouverture de liquidation judiciaire' })];
  const { evenements, exploitants } = evenementsDuLocal(avecFin, { numero: '51', rue: "rue d'Amsterdam" });
  const fin = evenements.find((e) => e.date === '2019-05-02');
  assert.equal(fin.ton, 'alerte');
  assert.ok(exploitants.find((x) => x.nom === 'ABS VISION').ferme);
  assert.equal(phraseVieDuLocal({ evenements, exploitants }), '2 exploitants connus depuis 2012 (optique lunetterie et accessoires), un fonds repris en 2014, une fermeture en 2019.');
});

test('le locataire du projet est reconnu par son SIREN, même si son activité ne se lit pas', () => {
  const sans = [annonce({ id: 'B1', date: '2021-09-01', famille: 'creation', qui: 'OPTIC PARIS', siren: '555 555 555', activite: null })];
  assert.equal(evenementsDuLocal(sans, { numero: '51', rue: "rue d'Amsterdam" }).evenements.length, 0);
  assert.equal(evenementsDuLocal(sans, { numero: '51', rue: "rue d'Amsterdam", sirenLocataire: '555555555' }).evenements.length, 1);
});

test('la phrase : aucune liquidation quand il n\'y en a pas, et rien sans rien lu', () => {
  const { evenements, exploitants } = evenementsDuLocal(ANNONCES, { numero: '51', rue: "rue d'Amsterdam" });
  assert.equal(phraseVieDuLocal({ evenements, exploitants }), '2 exploitants connus depuis 2012 (optique lunetterie et accessoires), un fonds repris en 2014, aucune liquidation.');
  assert.equal(phraseVieDuLocal({ evenements: [], exploitants: [] }), null);
});

test('DVF : seules les ventes qui portent un local commercial sont les murs', () => {
  const murs = ventesDesMurs([
    { id: 'm1', date: '2023-06-29', types: ['Appartement', 'Dépendance'], lots: 3, prix: 1739850 },
    { id: 'm2', date: '2022-02-01', types: ['Local industriel. commercial ou assimilé'], lots: 1, prix: 420000, commercial_pur: true, surface_commerciale: 60 },
  ]);
  assert.equal(murs.length, 1);
  assert.equal(murs[0].titre, 'Les murs commerciaux sont vendus');
  assert.equal(murs[0].detail.replace(/\s/g, ' '), '420 000 € · 60 m² commerciaux');
  const phrase = phraseVieDuLocal({ evenements: murs, exploitants: [] });
  assert.equal(phrase, 'Les murs vendus en 2022.');
});

test("la radiation d'un vendeur après la cession n'est pas une fermeture du local", () => {
  const annonces = [
    annonce({ id: 'C1', date: '2008-05-29', famille: 'vente', qui: 'NOUVELLE TRANSDIC', siren: '666 666 666', vendeur: 'TRANSIT MABROUK', sirenVendeur: '777 777 777', activite: 'cession droit au bail', numero: '23', }),
    annonce({ id: 'C2', date: '2015-05-28', famille: 'radiation', qui: 'TRANSIT MABROUK', siren: '777 777 777', etab: false, numero: '23' }),
  ];
  const { evenements, exploitants } = evenementsDuLocal(annonces, { numero: '23', rue: "rue d'Amsterdam" });
  assert.deepEqual(evenements.map((e) => e.date), ['2008-05-29']);
  assert.match(phraseVieDuLocal({ evenements, exploitants }), /aucune liquidation\.$/);
});

