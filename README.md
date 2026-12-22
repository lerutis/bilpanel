# Bilpanel

En instrumentpanel för surfplatta eller mobil som pratar direkt med en S3XY Commander över Bluetooth. Ingen server och ingen inloggning. Bilens värden stannar i enheten.

Inofficiellt hobbyprojekt utan koppling till Tesla eller Enhauto.

## Krav
Chrome på Android, Windows eller Mac. Safari och iPad saknar Bluetooth i webbläsaren.

## Första gången
1. Parkera och stäng S3XY-appen helt. Boxen tar bara emot en Bluetooth-klient i taget.
2. Öppna sidan, tryck **Anslut** och välj boxen.
3. När panelen ber om det: dubbeltryck på höger rattknapp.

## Bygga vidare
Ändra i `funktioner.js`. Där ligger knappar och regler. Fler signaler läggs till i `SIGNALER` i `protokoll.js`.

Alla knappar är spärrade om bilen inte står i P. Behåll den spärren.

## Osäkert tills det är provat i bilen
Fart, döda vinkeln och vad varje knapps argument gör är inte bekräftade av källprojektet.

## Test
`node test/test.mjs` kör panelen i Chromium mot en simulerad box (kräver Playwright).

## Ursprung
Protokollet är porterat från [niklaswa/S3XYCommander](https://github.com/niklaswa/S3XYCommander) (MIT).
