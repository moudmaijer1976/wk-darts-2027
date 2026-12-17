# Firestore-regels testen

`firestore.rules` wordt gegenereerd uit de spelerslijst in `index.html`:

    node rules-test/gen-rules.mjs      # schrijft firestore.rules en rules-test/players.json

Tests (Java en de Firestore-emulator nodig):

    cd rules-test
    npm i firebase-tools @firebase/rules-unit-testing firebase@10 --legacy-peer-deps
    npx firebase emulators:exec --only firestore --project demo-test "node rt.test.mjs"

Daarna de inhoud van `firestore.rules` plakken in Firebase-console > Firestore > Regels > Publiceren.

## Wat de regels wel en niet controleren
- Ronde 1: alleen de 128 spelers uit de loting, geen dubbelen. Elke volgende ronde: alleen namen uit de vorige ronde, geen dubbelen.
- Niet gecontroleerd: dat de winnaar van wedstrijd *i* ook echt uit die wedstrijd komt. Dat kost meer dan de 1000 expressies die Firestore per verzoek toestaat. De score telt per positie, dus een verkeerd geplaatste keuze levert geen punten op.
- Naam via het openbare formulier: ASCII-letters, cijfers, spaties en koppeltekens. Het document-ID moet de naam in kleine letters zijn (spatie als `%20`). De beheerder mag elke naam.
