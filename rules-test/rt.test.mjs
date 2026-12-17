// Emulator-tests voor firestore.rules. Starten: zie README.md
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app'; import 'firebase/compat/firestore';
import fs from 'fs';
const ADMIN = 'Lpr7AGsPjrQ6RTO6badDHuswa1y1';
const rulesPath = new URL('../firestore.rules', import.meta.url);
const pairs = JSON.parse(fs.readFileSync(new URL('players.json', import.meta.url), 'utf8'));
const env = await initializeTestEnvironment({ projectId: 'demo-test', firestore: { rules: fs.readFileSync(rulesPath, 'utf8'), host: '127.0.0.1', port: 8085 } });
const TS = () => firebase.firestore.FieldValue.serverTimestamp();
const id = name => name.toLowerCase().replace(/ /g, '%20');
// Consistente voorspelling: altijd de eerste speler van elke wedstrijd wint (kiest = 0) of de tweede (kiest = 1)
function picksOf(kies = 0) {
  const p = { 1: pairs.map(m => m[kies]) };
  for (let r = 2; r <= 7; r++) p[r] = Array.from({ length: p[r - 1].length / 2 }, (_, i) => p[r - 1][2 * i + kies]);
  return p;
}
const mutate = (fn, kies = 0) => { const p = picksOf(kies); fn(p); return p; };
const full = (o = {}) => ({ name: 'Anna', complete: true, updatedAt: TS(), picks: picksOf(), ...o });
let res = [], fails = 0;
const t = async (n, p) => { try { await p; res.push('PASS ' + n); } catch (e) { fails++; res.push('FAIL ' + n + ' :: ' + String(e.message).slice(0, 160)); } };
const reset = async lock => { await env.clearFirestore(); await env.withSecurityRulesDisabled(async c => { const d = c.firestore(); await d.doc('picks/piet').set({ name: 'Piet', complete: true, picks: {} }); if (lock) await d.doc('settings/lock').set({ locked: true }); await d.doc('settings/points').set({ points: [1, 2, 4, 8, 16, 32, 64] }); await d.doc('bracket/current').set({ scores: {} }); }); };
const anon = () => env.unauthenticatedContext().firestore();
const other = () => env.authenticatedContext('someone').firestore();
const admin = () => env.authenticatedContext(ADMIN).firestore();
const mk = (name, d) => anon().doc('picks/' + id(name)).set(d);

await reset(false);
await t('open: anon create volledige pick = toegestaan', assertSucceeds(mk('Anna', full())));
await t('open: anon create met andere (tweede) keuzes = toegestaan', assertSucceeds(mk('Bert', full({ name: 'Bert', picks: picksOf(1) }))));
await t('open: anon create naam met spatie en koppelteken = toegestaan', assertSucceeds(mk('Jan-Willem de Boer', full({ name: 'Jan-Willem de Boer' }))));
await t('open: anon create niet-volledig (null) = geweigerd', assertFails(mk('B1', full({ name: 'B1', picks: mutate(p => { p[1][63] = null; }) }))));
await t('open: anon create verkeerde lengte = geweigerd', assertFails(mk('B2', full({ name: 'B2', picks: mutate(p => { p[1].pop(); }) }))));
await t('open: anon create complete=false = geweigerd', assertFails(mk('B3', full({ name: 'B3', complete: false }))));
await t('open: anon create extra veld = geweigerd', assertFails(mk('B4', full({ name: 'B4', ownerUid: 'x' }))));
await t('open: anon create zonder servertimestamp = geweigerd', assertFails(mk('B5', full({ name: 'B5', updatedAt: new Date() }))));
await t('open: anon create naam 41 tekens = geweigerd', assertFails(mk('x'.repeat(41), full({ name: 'x'.repeat(41) }))));
await t('open: anon overschrijft bestaande (update) = geweigerd', assertFails(mk('Anna', full({ name: 'Anna' }))));
await t('open: anon delete = geweigerd', assertFails(anon().doc('picks/anna').delete()));
await t('open: anon lezen picks = geweigerd', assertFails(anon().doc('picks/piet').get()));
await t('open: anon lijst picks = geweigerd', assertFails(anon().collection('picks').get()));
await t('open: ingelogde niet-admin lezen picks = geweigerd', assertFails(other().doc('picks/piet').get()));
await t('open: anon schrijft bracket = geweigerd', assertFails(anon().doc('bracket/current').set({ scores: {} })));
await t('open: anon schrijft settings/points = geweigerd', assertFails(anon().doc('settings/points').set({ points: [9, 9, 9, 9, 9, 9, 9] })));
await t('open: anon schrijft settings/lock = geweigerd', assertFails(anon().doc('settings/lock').set({ locked: false })));
await t('open: anon leest bracket', assertSucceeds(anon().doc('bracket/current').get()));
await t('open: anon leest settings', assertSucceeds(anon().doc('settings/points').get()));
await t('open: admin leest lijst picks', assertSucceeds(admin().collection('picks').get()));
await t('open: admin update pick', assertSucceeds(admin().doc('picks/piet').set({ name: 'Piet', complete: false, picks: {} })));
await t('open: admin delete pick', assertSucceeds(admin().doc('picks/piet').delete()));
await t('open: admin schrijft bracket', assertSucceeds(admin().doc('bracket/current').set({ scores: {} })));
await t('open: admin zet slot', assertSucceeds(admin().doc('settings/lock').set({ locked: true })));

// Nieuw: inhoud van de picks (punt 2)
await reset(false);
await t('inhoud: getallen in plaats van namen = geweigerd', assertFails(mk('C1', full({ name: 'C1', picks: mutate(p => { for (let r = 1; r <= 7; r++) p[r] = p[r].map((_, i) => i); }) }))));
await t('inhoud: lege strings = geweigerd', assertFails(mk('C2', full({ name: 'C2', picks: mutate(p => { for (let r = 1; r <= 7; r++) p[r] = p[r].map(() => ''); }) }))));
await t('inhoud: lange strings (5000 tekens) = geweigerd', assertFails(mk('C3', full({ name: 'C3', picks: mutate(p => { for (let r = 1; r <= 7; r++) p[r] = p[r].map(() => 'x'.repeat(5000)); }) }))));
await t('inhoud: map in lijst = geweigerd', assertFails(mk('C4', full({ name: 'C4', picks: mutate(p => { p[1][0] = { a: 1 }; }) }))));
await t('inhoud: onbekende speler in ronde 1 = geweigerd', assertFails(mk('C5', full({ name: 'C5', picks: mutate(p => { p[1][5] = 'Iemand Anders'; }) }))));
await t('inhoud: dubbele speler in ronde 1 = geweigerd', assertFails(mk('C6', full({ name: 'C6', picks: mutate(p => { p[1][0] = pairs[1][0]; }) }))));
await t('inhoud: finalewinnaar die niet in de halve finale zat = geweigerd', assertFails(mk('C7', full({ name: 'C7', picks: mutate(p => { p[7][0] = pairs[0][1]; }) }))));
await t('inhoud: ronde 3 winnaar niet uit de twee winnaars van ronde 2 = geweigerd', assertFails(mk('C8', full({ name: 'C8', picks: mutate(p => { p[3][0] = p[2][5]; }) }))));
await t('inhoud: dezelfde speler in twee plekken van ronde 2 = geweigerd', assertFails(mk('C9', full({ name: 'C9', picks: mutate(p => { p[2][1] = p[2][0]; }) }))));
await t('inhoud: onbekende key in picks = geweigerd', assertFails(mk('C10', full({ name: 'C10', picks: { ...picksOf(), 8: ['x'] } }))));

// Nieuw: naam en document-ID (punt 3)
await reset(false);
await t('id: ID niet gelijk aan naam = geweigerd', assertFails(anon().doc('picks/willekeurig').set(full({ name: 'Anna' }))));
await t('id: hoofdletters in ID = geweigerd', assertFails(anon().doc('picks/Anna').set(full({ name: 'Anna' }))));
await t('id: naam met spaties aan de randen = geweigerd', assertFails(anon().doc('picks/%20anna').set(full({ name: ' Anna' }))));
await t('id: naam met dubbele spatie = geweigerd', assertFails(anon().doc('picks/an%20%20a').set(full({ name: 'An  a' }))));
await t('id: naam alleen spaties = geweigerd', assertFails(anon().doc('picks/%20%20').set(full({ name: '  ' }))));
await t('id: naam met speciaal teken (accent) = geweigerd', assertFails(anon().doc('picks/ren%C3%A9e').set(full({ name: 'Renée' }))));
await t('id: naam met slash = geweigerd', assertFails(anon().doc('picks/a%2Fb').set(full({ name: 'a/b' }))));
await t('id: tweede ANNA met andere schrijfwijze = geweigerd (zelfde ID, bestaat al)', (async () => { await mk('Anna', full()); await assertFails(mk('ANNA', full({ name: 'ANNA' }))); })());
await t('id: admin mag elke naam/ID (papieren pool, accenten)', assertSucceeds(admin().doc('picks/ren%C3%A9e').set({ name: 'Renée', complete: false, picks: {} })));

await reset(true);
await t('dicht: anon create = geweigerd', assertFails(mk('Laat', full({ name: 'Laat' }))));
await t('dicht: anon lezen pick = toegestaan', assertSucceeds(anon().doc('picks/piet').get()));
await t('dicht: anon lijst picks = toegestaan', assertSucceeds(anon().collection('picks').get()));
await t('dicht: anon update = geweigerd', assertFails(mk('Piet', full())));
await t('dicht: anon delete = geweigerd', assertFails(anon().doc('picks/piet').delete()));
await t('dicht: admin create', assertSucceeds(admin().doc('picks/x').set({ name: 'X', complete: false, picks: {} })));
console.log(res.join('\n'));
console.log(`\n${res.length - fails}/${res.length} geslaagd`);
await env.cleanup(); process.exit(fails ? 1 : 0);
