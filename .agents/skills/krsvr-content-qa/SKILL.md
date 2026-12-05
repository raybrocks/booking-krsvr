---
name: krsvr-content-qa
description: >-
  Use this skill before publishing copy, pricing, FAQ, multilingual routes,
  JSON-LD, or llms.txt updates on krsvr.no to verify compliance with Krs VR
  Arena content quality, schema policy, and SEO consistency rules.
---

# Krs VR Arena Content & SEO QA

Kjør denne kontrollisten før større tekst-, pris-, språk- eller skjemarunder publiseres.

## Steps

1. **Kontroller kode for forbudte SEO-/skjemamønstre:**
   Søk i `app/`, `components/` og `public/` etter:
   - `keywords` i `<meta name="keywords">`, JSON-LD eller nye seksjoner i `public/llms-full.txt`
   - `aggregateRating`, `Fornøyd Kunde`, og falske eller tredjepartsbaserte `Review`-blokker
   - Ufiltrert `test-vipps-game` / `VIPPS Test Game` utenfor `?include_test=true` / `lib/experiences.ts`
   - `new Date()` brukt som statisk «Sist oppdatert»-dato på juridiske sider (som `/personvern`)
   - Interne notater/kommentarer i `app/robots.ts`

2. **Verifiser strukturert data (JSON-LD):**
   - Bekreft at `EntertainmentBusiness` kun sendes én gang per side (ikke duplisert mellom `app/layout.tsx` og forsider).
   - Bekreft at `sameAs` bare peker til offisielle profiler (presseoppslag hører hjemme i kort `subjectOf` uten lange søkeord-`abstract`s).
   - Bekreft at `ItemList` på opplevelses- og kategorisider samsvarer 1:1 med spillene som faktisk vises på siden.

3. **Verifiser fakta på tvers av CMS, språk og `llms`-filer:**
   - Sammenlign priser, kapasitet, `maxPlayers`, aldersgrenser, spillspråk, oppmøtetekst og areal mellom Supabase (`Experience` og `Setting.general.termsContent`), NO/EN/DE/NL-sider og `public/llms.txt` + `public/llms-full.txt`.
   - Kontroller at `<html lang>` samsvarer med rutens språk, at canonical/sitemap bruker `https://www.krsvr.no/...`, og at eventuelle `hreflang`-koblinger er gjensidige og peker direkte til `200`-sider.

4. **Kontroller Tone of Voice og påstander:**
   - Luk ut AI-klisjeer (*«som begeistrer»*, *«alle snakker om»*, *«genuint digger»*, *«sent glemmer»*, gjentatt salgstekst i samme sideflyt).
   - Luk ut absolutte/medisinske løfter (*«eliminerer bevegelsessyke»*, *«garantert god stemning»*, *«ingen opplever dødtid»*, *«absolutt alle»*, *«100 % autonomt»*) og udokumenterte superlativer (*«største»*, *«eneste»*, *«mest populære»*, *«toppmoderne»*).

5. **Etterkontroll:**
   - Ved endringer i priser, kapasiteter, åpningstider, servering eller opplevelser: oppdater `public/llms.txt` og `public/llms-full.txt` i samme runde.
   - Verifiser berørte ruter lokalt (og `npm run lint` / `npm run build` når oppgaven er klar) før publisering.
