// Genereert ../firestore.rules uit de spelerslijst in ../index.html (INITIAL_R1_MATCHES).
// Gebruik: node gen-rules.mjs   (schrijft ../firestore.rules en players.json)
// Opnieuw draaien en de regels opnieuw publiceren als de ronde-1-indeling verandert.
import fs from 'fs';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const block = html.slice(html.indexOf('const INITIAL_R1_MATCHES = ['));
const end = block.indexOf('\n        ];');
const pairs = [...block.slice(0, end).matchAll(/p1:\s*\{\s*name:\s*"([^"]+)"[^}]*\},\s*p2:\s*\{\s*name:\s*"([^"]+)"/g)].map(m => [m[1], m[2]]);
if (pairs.length !== 64) throw new Error('Verwacht 64 wedstrijden in ronde 1, gevonden: ' + pairs.length);
if (new Set(pairs.flat()).size !== 128) throw new Error('Verwacht 128 unieke spelers');
fs.writeFileSync(new URL('players.json', import.meta.url), JSON.stringify(pairs, null, 1) + '\n');
const q = s => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const SIZES = [64, 32, 16, 8, 4, 2, 1];
// Elke ronde: alleen verschillende namen; ronde 1 alleen echte spelers; ronde r alleen namen die in ronde r-1 gekozen zijn.
// (Een strikte controle per wedstrijd kost >1000 expressies en wordt door Firestore geweigerd; de score telt per positie,
// dus een onlogische maar bestaande keuze levert niets op.)
const allPlayers = '[' + pairs.flat().map(q).join(', ') + ']';
const checks = [`d.picks['1'].hasOnly(${allPlayers})`];
for (let r = 2; r <= 7; r++) checks.push(`d.picks['${r}'].hasOnly(d.picks['${r - 1}'])`);
for (let r = 1; r <= 7; r++) checks.push(`d.picks['${r}'].toSet().size() == ${SIZES[r - 1]}`);
const rules = `// Regels voor wk-darts-2027. GEGENEREERD door rules-test/gen-rules.mjs: pas dat script aan, niet dit bestand.
// Getest met de Firestore-emulator (rules-test/rt.test.mjs).
// Alleen de beheerder logt in. Deelnemers dienen anoniem eenmalig een complete voorspelling in.
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function isAdmin() {
      return request.auth != null && request.auth.uid == 'Lpr7AGsPjrQ6RTO6badDHuswa1y1';
    }

    // Invoer gesloten? (document settings/lock met locked: true; ontbreekt het, dan is de invoer open)
    function slotClosed() {
      return exists(/databases/$(database)/documents/settings/lock)
        && get(/databases/$(database)/documents/settings/lock).data.locked == true;
    }

    // Naam van een deelnemer via het openbare formulier: ASCII-letters en cijfers, woorden gescheiden door één spatie of koppelteken.
    // Het document-ID moet de naam in kleine letters zijn (spatie als %20), zoals pickDocId() in index.html dat maakt.
    // Zo kan één naam maar één keer voorkomen en kan een ID niet losstaan van de naam.
    function nameMatchesId(d, docId) {
      return d.name.matches('^[A-Za-z0-9]+([ \\\\-][A-Za-z0-9]+)*$')
        && docId == d.name.lower().replace(' ', '%20');
    }

    // Een nieuwe, complete voorspelling: 7 rondes met 64/32/16/8/4/2/1 winnaars, geen lege plekken
    function shapeOk(d) {
      return d.keys().hasOnly(['name', 'picks', 'complete', 'updatedAt'])
        && d.name is string && d.name.size() >= 1 && d.name.size() <= 40
        && d.complete == true
        && d.updatedAt == request.time
        && d.picks is map
        && d.picks.keys().hasOnly(['1', '2', '3', '4', '5', '6', '7'])
        && d.picks['1'] is list && d.picks['1'].size() == 64
        && d.picks['2'] is list && d.picks['2'].size() == 32
        && d.picks['3'] is list && d.picks['3'].size() == 16
        && d.picks['4'] is list && d.picks['4'].size() == 8
        && d.picks['5'] is list && d.picks['5'].size() == 4
        && d.picks['6'] is list && d.picks['6'].size() == 2
        && d.picks['7'] is list && d.picks['7'].size() == 1;
    }

    // Alleen echte spelers, zonder dubbelen, en elke ronde bouwt voort op de vorige (sluit ook null, getallen, lege en lange strings uit)
    function picksConsistent(d) {
      return ${checks.join('\n        && ')};
    }

    function fullPick(d, docId) {
      return shapeOk(d) && nameMatchesId(d, docId) && picksConsistent(d);
    }

    // Uitslagen en instellingen: iedereen leest, alleen de beheerder schrijft
    match /bracket/{docId} {
      allow read: if true;
      allow write: if isAdmin();
    }
    match /settings/{docId} {
      allow read: if true;
      allow write: if isAdmin();
    }

    // Voorspellingen
    match /picks/{docId} {
      // Anderen zien voorspellingen pas als de invoer gesloten is
      allow read: if isAdmin() || slotClosed();
      // Iedereen mag een NIEUW document aanmaken (bestaat het al, dan weigert Firestore dit als 'update'),
      // zolang de invoer open is en de voorspelling compleet en consistent is
      allow create: if isAdmin() || (!slotClosed() && fullPick(request.resource.data, docId));
      // Wijzigen, resetten, verwijderen: alleen de beheerder
      allow update, delete: if isAdmin();
    }
  }
}
`;
fs.writeFileSync(new URL('../firestore.rules', import.meta.url), rules);
console.log('firestore.rules geschreven,', rules.length, 'tekens');
