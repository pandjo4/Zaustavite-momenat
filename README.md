# Zaustavite momenat na tren!

Multiplayer i solo HTML igra u kojoj igrači traže predmet iz stvarnog svijeta koji odgovara zadanoj boji.

## Pokretanje lokalno

1. Instaliraj Node.js 18 ili noviji.
2. U folderu projekta pokreni:
   ```bash
   npm install
   npm start
   ```
3. Otvori `http://localhost:3000`.

Za testiranje kamere na telefonu koristi HTTPS adresu. Kamera u mobilnim preglednicima uglavnom ne radi preko običnog HTTP-a, osim na localhostu.

## GitHub + Render

1. Napravi GitHub repository i dodaj sve fajlove iz ovog foldera.
2. Na Renderu izaberi **New > Web Service** i poveži repository.
3. Runtime: Node.
4. Build Command: `npm install`
5. Start Command: `npm start`
6. Deploy.

Render dodjeljuje port kroz `process.env.PORT`, što server već koristi.

## Kako se igra

1. Dobiješ boju (ime + hex kod) i kreće tajmer (u multiplayeru prvo 3-2-1 odbrojavanje).
2. Pronađi predmet te boje, slikaj ga tako da ispuni okvir i potvrdi fotografiju.
3. Igra daje rezultat 0–100%.

### Kako se računa rezultat
Analizira se samo područje unutar okvira (središnjih 60% kvadratnog kadra). Boje piksela se grupišu (CIE Lab), a najveća grupa je „dominantna boja“.

- 50% rezultata: koliko je dominantna boja blizu tražene.
- 50% rezultata: koliki dio područja je blizu tražene boje.

Boje se **ne uprosječuju**: pola slike svjetlina 25% i pola 75% ne daje „50%“, nego nizak rezultat, jer nijedan dio nije blizu tražene boje. Svjetlina se računa blaže (težina 0.6) od nijanse, pa sjene na pravom predmetu ne škode mnogo. Logika je u `public/scoring.js`, a testovi se pokreću sa `npm test`.

### Bodovi u multiplayeru
Svaka runda donosi bodove jednake rezultatu plus bonus: +20 / +10 / +5 za prva tri mjesta. Domaćin na kraju može pokrenuti „Novu igru“ u istoj sobi.

## Šta je uključeno

- Solo izazov sa 60 sekundi.
- Lokalni top 5 rezultata sa fotografijama i opcijom brisanja.
- Multiplayer sobe sa kodom, do 12 igrača.
- Podesivo trajanje runde i broj rundi.
- Kamera sa preferencijom zadnje kamere na telefonu.
- Centralni okvir za fotografisanje predmeta.
- Analiza uzoraka boje u fotografiji i procjena sličnosti.
- Rezultati runde i konačni poredak.

## Važne napomene

- Solo rezultati se čuvaju u `localStorage` preglednika. Ako korisnik obriše podatke preglednika, brišu se i rezultati. Nisu sinhronizovani između uređaja.
- Multiplayer sobe i njihovi rezultati postoje u memoriji servera. Nestaju kada se server restartuje ili uspava. Za trajne sobe, istoriju i globalni leaderboard kasnije je potrebna baza podataka.
- Fotografije u multiplayeru šalju se serveru samo radi prikaza rezultata u sobi. Server ih ne pohranjuje trajno.
- Rezultat je procjena zasnovana na CIE Lab razlici boja i uzorkovanju centralnog dijela fotografije. Rasvjeta, balans bijele, sjene i ekran mogu uticati na rezultat. Za fer takmičenje preporučuje se fotografisanje u sličnim svjetlosnim uslovima.
- Trenutni multiplayer koristi jednu instancu Node servera. Za više Render instanci potrebni su Socket.IO adapter i zajedničko spremište stanja.

## Sigurnost i privatnost

Kamera se uključuje tek nakon što igrač pritisne dugme. Fotografija se obrađuje u pregledniku. U solo modu fotografija ostaje na uređaju. U multiplayer modu fotografija se šalje ostalim članovima sobe kroz server kako bi se prikazala u rezultatima.
