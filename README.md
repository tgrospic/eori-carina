# EORI zahtjev

Popunjava službeni zahtjev Carinske uprave za EORI broj ([izvor](https://carina.gov.hr/e-carina/eori/2486)) za hrvatsku tvrtku i otvara ga kao PDF. PDF nastaje u pregledniku, a svi podaci ostaju u lokalnoj pohrani preglednika.

## Korištenje

1. Upiši ili zalijepi OIB u bilo kojem obliku: `69435151530`, `HR 694 351 515 30`, `OIB: HR-694-351-515-30`. Kontrolna znamenka provjerava se dok tipkaš.
2. Uz ispravan OIB naziv, skraćeni naziv, ulica i mjesto popune se iz Sudskog registra.
3. Popuni ostalo, odaberi carinski ured i pritisni **Spremi**. Obrazac se sprema kao novi zapis u popisu ispod polja OIB, a obrazac se isprazni.
4. Pritisni **PDF** uz taj zapis. Popunjen obrazac otvara se u novoj kartici; ispiši ga, potpiši i predaj.
5. Ili spremi PDF i pritisni **E-pošta** uz zapis: e-pošta odabranom carinskom uredu otvori se s popunjenim predmetom i tekstom. Priloži PDF i pošalji. Zahtjev ide samo uredu nadležnom za sjedište tvrtke.

Dok tipkaš, obrazac se čuva kao jedini nacrt, prvi u popisu. Klik na spremljeni zapis učitava ga u obrazac; sam zapis se nikad ne mijenja, a prva izmjena od njega stvara nacrt. Spremanje obrasca jednakog nekom spremljenom zapisu ne dodaje ništa. **Očisti** prazni obrazac i briše nacrt; **×** briše zapis.

## Razvoj

Sve radi u Dockeru; na računalo se ništa ne instalira.

```sh
docker compose up --build dev # reloads on change
```

Stranica je na <http://localhost:5173>.

Zaustavi s `Ctrl+C` ili `docker compose down`.

U VS Codeu otvori mapu i odaberi **Reopen in Container** (proširenje Dev Containers). VS Code tada radi u istom razvojnom kontejneru, pa provjera TypeScripta koristi iste pakete kao build, a stranica je na <http://localhost:5173>.

Kontejner radi kao korisnik koji ga je pokrenuo, pa datoteke koje zapiše ostaju tvoje. VS Code to postavlja sam (upisuje `HOST_UID` i `HOST_GID` u `.env`); u terminalu pokreni `HOST_UID=$(id -u) HOST_GID=$(id -g) docker compose up --build dev` ako tvoj korisnički broj nije 1000.

## Objava

CI objavljuje `dist/` na GitHub Pages kad se pushne tag `v*` (npr. `v1.0.0`). U postavkama repozitorija, pod Pages, izvor treba biti GitHub Actions, a u okruženju `github-pages` tagovi `v*` moraju biti dopušteni.

CI se pokreće i svake nedjelje u podne i tada usporedi adrese carinskih ureda sa stranicom Carinske uprave (`node tooling/check-offices.mjs`).

Stranica je statična. Build provjerava tipove, pokreće testove i sprema gotovu stranicu u `dist/`, koja se može postaviti na bilo koji poslužitelj:

```sh
docker build -f tooling/Dockerfile --target dist -o dist . # type check, test and build into dist/
```

Za provjeru prije objave, produkcijska slika poslužuje istu stranicu preko nginxa:

```sh
docker compose up --build site # production start
```

Stranica je na <http://localhost:8080>.

CI gradi isto pri svakoj promjeni i prilaže `dist/` kao artefakt; samu objavu ovaj repozitorij ne radi.

## Dohvat po OIB-u

Preglednik čita javnu stranicu tvrtke u Sudskom registru, `https://sudreg.pravosudje.hr/ords/r/esudreg/public/podaci-o-poslovnom-subjektu?p28_oib=<OIB>`, koja dopušta zahtjeve s drugih domena. Popunjava naziv, skraćeni naziv, ulicu i mjesto. Registar nema poštanski broj, pa se on upisuje ručno. Kad registar nije dostupan, obrazac kaže da se podaci upišu ručno.

## Datoteke

- `src/` je aplikacija: `oib.ts` čita i provjerava OIB, `sudreg.ts` čita stranicu registra, `fill.ts` piše po obrascu, `storage.ts` čuva nacrt i spremljene zapise, `App.tsx` je stranica.
- `tooling/` sadrži postavke za build (npm, TypeScript, Vite, Dockerfile) i statične datoteke:
  - `public/obrazac.pdf` je prva stranica službenog `template.doc` pretvorena u PDF.
  - `public/font.ttf` je DejaVu Sans (`public/DejaVu-LICENSE.txt`), za hrvatske znakove u PDF-u.
