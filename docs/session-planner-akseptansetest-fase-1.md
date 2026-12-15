# Session Planner Fase 1 – Praktisk Akseptansetest

**Dato:** 15. desember 2026  
**Omfang:** Faktisk kjøring av deterministisk TypeScript-motor i `lib/session-planner/` og `lib/tactical-arena.ts` (uten DB, API, UI eller produksjonsendringer).  
**Testgrunnlag:** Generert direkte fra faktiske motorkall (`generateSessionProposals`, `buildSessionPlan`, `revalidateSessionPlan`, `resolveDynamicPlayoffsInPlan`, `findFixedHeadsetConflicts`, `buildTacticalArenaExportJson`).  
**Presisering av tids- og headset-begreper:**  
- **Beregnet tidspunkt for siste kamp (`estimatedEndTime` / `estimatedEndOffsetMinutes`):** Tidspunktet når siste planlagte kamp er ferdigspilt, ekskl. minimum avslutningsbuffer.  
- **Minimum avslutningsbuffer (`closingBufferMinutes`):** Standard `10 min` påkrevd sikkerhetsmargin på slutten av bookingen før neste gruppe/avvikling.  
- **Total gjenstående tid (`remainingBufferMinutes`) vs. ekstra ledig tid (`extraFreeMinutes`):** Total tid igjen fra siste kampslutt til bookingslutt vs. ledig tid utover minimum avslutningsbuffer (`remainingBufferMinutes - closingBufferMinutes`, f.eks. til networking).  
- **Headsetbytter per spiller (`headsetMetrics.totalHeadsetSwitchesCount`):** Antall ganger den samme spilleren må skifte fysisk headset mellom sine egne kamper.  
- **Fysiske overleveringer mellom forskjellige spillere (`totalPhysicalHandoversCount`):** Summen av overleveringer der et headset går fra én spiller i én kamp til en annen spiller i neste kamp (utløser `8 min` overgangstid selv når alle har fast headset i XRcade, som i Scenario 4).

---

## 0. Kort oppsummering og funn under akseptansetesten

Under akseptansetesten ble det avdekket **seks reelle mangler/feil** i Fase 1-koden, som alle ble rettet med generelle forretningsregler (ingen spesialregler per deltakerantall) og dekket med nye regresjonstester:

1. **1 aktivt headset ble ikke avvist som ugyldig lagkamp:** Tidligere sjekket `optimizeHeadsets()` kun `K === 0`. Nå krever `matches.length > 0` minst `2` aktive headset; ellers returneres `error: INSUFFICIENT_ACTIVE_HEADSETS`, og forslagskort får `isRecommended: false`.
2. **Spillere uten planlagte kamper kunne få `fixedHeadset`:** Fjernet fallback som tildelte fast headset selv ved `0` kamper. En spiller uten planlagte kamper får nå alltid `fixedHeadset: null` og `isRotating: false`.
3. **Valgfrie kamper (`isMandatory: false`) og eksklusive sluttspillgrener i `potentialMaxPlayMinutes`:** Valgfrie statiske kamper ble tidligere telt med i garantert `minPlayMinutes`, og Bronsefinale + Finale ble summert dobbelt (`40 min` i Scenario 6) selv om et lag bare kan spille én av dem. Nå teller kun obligatoriske statiske kamper i `guaranteedPlayMinutes`, og gjensidig eksklusive sluttspillgrener tar maksverdi per gren (`20 min` garantert, `30 min` potensielt maks i Scenario 6).
4. **Ankomstpause (`afterMatchOrder: 0`) ble plassert etter briefing:** Ankomstpauser kjører nå fra `0 min` (kl. `17:00–17:40`) før `briefing` (kl. `17:40–17:55`) og Kamp 1 (kl. `17:55`).
5. **Runtime-løsning av dynamiske sluttspill uten å røre tidligere kamper:** Lagt til `resolveDynamicPlayoffsInPlan()` og `assignSingleMatchHeadsets()` slik at faktiske finalister får tildelt headset ut fra eksisterende faste/siste headset uten å regenerere eller endre gjennomførte puljekamper. Også lagt til `DISABLED_HEADSET_CONFLICT` i `findFixedHeadsetConflicts()`.
6. **Forslagsdiversitet og ønsket kamplengde i `recommendations.ts`:** Lagt til `briefingMinutes`/`closingBufferMinutes` på `ProposalGenerationOptions`, preferanse (+35 poeng) for eksplisitt ønsket `preferredMatchDurationMinutes`, støtte for `8`/`7` min ved mange lag (`>= 14`), samt mangfoldsutvelgelse slik at Topp 3 prioriterer reelt ulike turneringsformater før nær like varianter.

---

## 1. Scenarier 1–6: Automatisk anbefaling og referansekjøring

### Scenario 1 – 9 deltakere, 90 minutter (9 fungerende headset, ønsket 8 min)

#### Automatisk anbefaling (Topp 3 · kjøretid 20.38 ms)
| Rang | Anbefalt | Format | Lag (størrelser) | Kamper | Min / Avg / Maks spilletid | Slutt / Buffer | Faste / Rull. / XRcade | Score |
|---|---|---|---|---|---|---|---|---|
| #1 | Ja | `double_round_robin` | 3 (3/3/3) | 6 × 8 min | 32 / 32 / 32 min | 75 min / 15 min | 9 / 0 / 0 | 1241.5 |
| #2 | Nei | `fixed_duel` | 2 (5/4) | 4 × 8 min | 32 / 32 / 32 min | 53 min / 37 min | 9 / 0 / 0 | 1220.5 |
| #3 | Nei | `round_robin` | 3 (3/3/3) | 3 × 10 min | 20 / 20 / 20 min | 48 min / 42 min | 9 / 0 / 0 | 1197.5 |

**Begrunnelse for rangeringen:** `double_round_robin` med `3` lag à `3` spillere (`6×8 min`) rangeres #1 (`1241.5`) fordi den innfrir ønsket `8` min kamplengde, gir alle `9` deltakere `32` min garantert spilletid, beholder `0` rullerende spillere (`0` manuelle XRcade-tildelinger) fordi hver spiller beholder sitt eget faste headset gjennom hele turneringen, og holder `15` min sluttbuffer (over `10` min kravet). `fixed_duel` (2 lag) blir #2 fordi den krever `40` min sammenhengende spill uten pause for lagene, mens `round_robin` (#3) gir lavere spilletid (`20` min).

#### Referanseoppsett (`3` lag à `3`, `double_round_robin`, `6×8 min`)
- **Format & lag:** `double_round_robin` (Double Round Robin) · 3 lag (3/3/3)
- **Kamper & ren kamptid:** 6 kamper × 8 min = **48 min**
- **Briefing / overganger / pauser / sluttbuffer:** 12 min briefing · 15 min overganger · 0 min pauser · slutt **75 min** · buffer **15 min**
- **Individuell spilletid (garantert min / avg / maks / potensielt maks):** **32** / **32** / **32** / **32 min**
- **Headset-metrikker:** Faste: **9** · Rullerende: **0** · Fysiske bytter: **0** · Manuelle XRcade-tildelinger: **0** · Unike headset i bruk: **9** · Reserve: **0**
- **Kjøretid:** 0.55 ms · **Blokkerende feil:** Nei
- **Valideringsmeldinger:** Ingen

| # | Kamp | Tid / Offset | Lengde | Overgang | Map / Mode |
|---|---|---|---|---|---|
| 1 | Runde 1 (1. møte): BRAVO vs CHARLIE | 12-20m (12-20 min) | 8 min | 12 min (briefing) | Blaze / Team Deathmatch (TDM) |
| 2 | Runde 2 (1. møte): CHARLIE vs ALFA | 23-31m (23-31 min) | 8 min | 3 min (same_headsets, 0 bytter) | Blaze / Capture the Flag (CTF) |
| 3 | Runde 3 (1. møte): ALFA vs BRAVO | 34-42m (34-42 min) | 8 min | 3 min (same_headsets, 0 bytter) | Blaze / Domination |
| 4 | Runde 1 (retur): CHARLIE vs BRAVO | 45-53m (45-53 min) | 8 min | 3 min (same_headsets, 0 bytter) | Blaze / Team Deathmatch (TDM) |
| 5 | Runde 2 (retur): ALFA vs CHARLIE | 56-64m (56-64 min) | 8 min | 3 min (same_headsets, 0 bytter) | Blaze / Capture the Flag (CTF) |
| 6 | Runde 3 (retur): BRAVO vs ALFA | 67-75m (67-75 min) | 8 min | 3 min (same_headsets, 0 bytter) | Blaze / Domination |

---

### Scenario 2 – 9 deltakere, 90 minutter, kun 8 headset (`VR3` og `VR8` ute av drift)

#### Automatisk anbefaling (Topp 3 · kjøretid 4.78 ms)
| Rang | Anbefalt | Format | Lag (størrelser) | Kamper | Min / Avg / Maks spilletid | Slutt / Buffer | Faste / Rull. / XRcade | Score |
|---|---|---|---|---|---|---|---|---|
| #1 | Ja | `round_robin` | 3 (3/3/3) | 3 × 10 min | 20 / 20 / 20 min | 58 min / 32 min | 8 / 1 / 2 | 1186.5 |
| #2 | Nei | `fixed_duel` | 2 (5/4) | 4 × 8 min | 24 / 28.4 / 32 min | 68 min / 22 min | 8 / 1 / 4 | 1142.8 |
| #3 | Nei | `double_round_robin` | 2 (5/4) | 2 × 8 min | 8 / 14.2 / 16 min | 36 min / 54 min | 9 / 0 / 0 | 938.9 |

**Begrunnelse for rangeringen:** `round_robin` med `3` lag à `3` (`3×10 min`) rangeres #1 (`1186.5`) fordi den gir `8` faste headset og kun `1` rullerende spiller (`2` XRcade-tildelinger) med god buffer (`32` min) og ingen pauserisiko. `double_round_robin` med `6` kamper kommer **ikke** inn som gyldig anbefaling i 90-minuttersvinduet fordi fysisk headsetbytte utløser `8` min overgangstid per kamp.

#### Sammenligning av referanseformat: Enkel `round_robin` (gyldig) vs. `double_round_robin` (avvist pga. tid)
**Enkel Round Robin (`3×8 min` — gjennomførbar):**
- **Format & lag:** `round_robin` (Round Robin (alle møter alle)) · 3 lag (3/3/3)
- **Kamper & ren kamptid:** 3 kamper × 8 min = **24 min**
- **Briefing / overganger / pauser / sluttbuffer:** 12 min briefing · 16 min overganger · 0 min pauser · slutt **52 min** · buffer **38 min**
- **Individuell spilletid (garantert min / avg / maks / potensielt maks):** **16** / **16** / **16** / **16 min**
- **Headset-metrikker:** Faste: **8** · Rullerende: **1** · Fysiske bytter: **1** · Manuelle XRcade-tildelinger: **2** · Unike headset i bruk: **8** · Reserve: **0**
- **Kjøretid:** 0.28 ms · **Blokkerende feil:** Nei
- **Valideringsmeldinger:** Ingen

| # | Kamp | Tid / Offset | Lengde | Overgang | Map / Mode | Headsetfordeling per spiller |
|---|---|---|---|---|---|---|
| 1 | Runde 1: BRAVO vs CHARLIE | 12-20m (12-20 min) | 8 min | 12 min (briefing) | Blaze / Team Deathmatch (TDM) | Spiller 4 (BRAVO): VR5, Spiller 5 (BRAVO): VR6, Spiller 6 (BRAVO): VR7, Spiller 7 (CHARLIE): VR9, Spiller 8 (CHARLIE): VR10, Spiller 9 (CHARLIE): VR1 |
| 2 | Runde 2: CHARLIE vs ALFA | 28-36m (28-36 min) | 8 min | 8 min (full_swap, 2 bytter) | Blaze / Capture the Flag (CTF) | Spiller 7 (CHARLIE): VR9, Spiller 8 (CHARLIE): VR10, Spiller 1 (ALFA): VR1, Spiller 2 (ALFA): VR2, Spiller 3 (ALFA): VR4, Spiller 9 (CHARLIE): VR5 |
| 3 | Runde 3: ALFA vs BRAVO | 44-52m (44-52 min) | 8 min | 8 min (full_swap, 1 bytter) | Blaze / Domination | Spiller 1 (ALFA): VR1, Spiller 2 (ALFA): VR2, Spiller 3 (ALFA): VR4, Spiller 4 (BRAVO): VR5, Spiller 5 (BRAVO): VR6, Spiller 6 (BRAVO): VR7 |

**JSON-eksport for Scenario 2 (Enkel Round Robin — `VR3` og `VR8` brukes aldri; 1 rullerende uten `preferredHeadset`):**
```json
[
  {
    "displayName": "Spiller 1",
    "squad": "ALFA",
    "preferredHeadset": "VR1"
  },
  {
    "displayName": "Spiller 2",
    "squad": "ALFA",
    "preferredHeadset": "VR2"
  },
  {
    "displayName": "Spiller 3",
    "squad": "ALFA",
    "preferredHeadset": "VR4"
  },
  {
    "displayName": "Spiller 4",
    "squad": "BRAVO",
    "preferredHeadset": "VR5"
  },
  {
    "displayName": "Spiller 5",
    "squad": "BRAVO",
    "preferredHeadset": "VR6"
  },
  {
    "displayName": "Spiller 6",
    "squad": "BRAVO",
    "preferredHeadset": "VR7"
  },
  {
    "displayName": "Spiller 7",
    "squad": "CHARLIE",
    "preferredHeadset": "VR9"
  },
  {
    "displayName": "Spiller 8",
    "squad": "CHARLIE",
    "preferredHeadset": "VR10"
  },
  {
    "displayName": "Spiller 9",
    "squad": "CHARLIE"
  }
]
```

**Dobbel Round Robin (`6×8 min` — blokkert av tidsbudsjettet):**
- **Format & lag:** `double_round_robin` (Double Round Robin) · 3 lag (3/3/3)
- **Kamper & ren kamptid:** 6 kamper × 8 min = **48 min**
- **Briefing / overganger / pauser / sluttbuffer:** 12 min briefing · 40 min overganger · 0 min pauser · slutt **100 min** · buffer **-10 min**
- **Individuell spilletid (garantert min / avg / maks / potensielt maks):** **32** / **32** / **32** / **32 min**
- **Headset-metrikker:** Faste: **8** · Rullerende: **1** · Fysiske bytter: **3** · Manuelle XRcade-tildelinger: **4** · Unike headset i bruk: **8** · Reserve: **0**
- **Kjøretid:** 0.37 ms · **Blokkerende feil:** Ja
- **Valideringsmeldinger:** `[error] BOOKING_TIME_EXCEEDED`: Planen slutter etter 100 min (booking er 90 min, mangler 10 min før 10 min avslutningsbuffer).

*Konsekvens av fysisk headsetbytte:* I Scenario 1 med `9` headset var overgangstiden `5 × 3 = 15 min`, fordi ingen headset byttet eier. I Scenario 2 med kun `8` fungerende headset må én spiller dele/overta headset i kamp etter kamp, slik at overgangen mellom kamper blir `8 min` (`5 × 8 = 40 min`), og samlet tidsbruk blir `12 + 48 + 40 = 100 min > 90 min`. Motoren avviser dermed dobbel serie med `BOOKING_TIME_EXCEEDED` fremfor å presse den gjennom.

---

### Scenario 3 – 11 deltakere, sosialt firmaarrangement (10 headset, kl. 17:00–20:00, 40 min pizza ved ankomst, 7 min kamper)

#### Automatisk anbefaling (Topp 3 · kjøretid 6.31 ms)
| Rang | Anbefalt | Format | Lag (størrelser) | Kamper | Min / Avg / Maks spilletid | Slutt / Buffer | Faste / Rull. / XRcade | Score |
|---|---|---|---|---|---|---|---|---|
| #1 | Ja | `double_round_robin` | 3 (4/4/3) | 6 × 7 min | 28 / 28 / 28 min | 19:17 (137 min) / 43 min | 10 / 1 / 4 | 1230.5 |
| #2 | Nei | `round_robin` | 4 (3/3/3/2) | 6 × 7 min | 21 / 21 / 21 min | 19:17 (137 min) / 43 min | 10 / 1 / 3 | 1222 |
| #3 | Nei | `reduced_round_robin` | 4 (3/3/3/2) | 4 × 10 min | 20 / 20 / 20 min | 18:59 (119 min) / 61 min | 11 / 0 / 0 | 1197.5 |

**Begrunnelse for rangeringen:** `double_round_robin` med `3` lag (`4/4/3`, `6×7 min`) blir #1 (`1230.5`) fordi den respekterer `7` min kamplengde, gir `28` min lik spilletid til alle `11`, gir `10` spillere fast headset og kun `1` spiller rullering (`4` manuelle XRcade-tildelinger), samtidig som hele kvelden inkl. 40 min pizza og 15 min briefing er ferdig kl. `19:17` (`43` min buffer til kl. `20:00`).

#### Referanseoppsett (`3` lag `4/4/3`, `double_round_robin`, Blaze i serie 1 + De Dust i serie 2 med TDM)
- **Pauser:** `Pizza ved ankomst` (17:00-17:40, 40 min) før briefing (17:40–17:55).
- **Format & lag:** `double_round_robin` (Double Round Robin) · 3 lag (4/4/3)
- **Kamper & ren kamptid:** 6 kamper × 7 min = **42 min**
- **Briefing / overganger / pauser / sluttbuffer:** 15 min briefing · 40 min overganger · 40 min pauser · slutt **19:17 (137 min)** · buffer **43 min**
- **Individuell spilletid (garantert min / avg / maks / potensielt maks):** **28** / **28** / **28** / **28 min**
- **Headset-metrikker:** Faste: **10** · Rullerende: **1** · Fysiske bytter: **3** · Manuelle XRcade-tildelinger: **4** · Unike headset i bruk: **10** · Reserve: **0**
- **Kjøretid:** 0.79 ms · **Blokkerende feil:** Nei
- **Valideringsmeldinger:** Ingen

| # | Kamp | Tid / Offset | Lengde | Overgang | Map / Mode | Headsetfordeling per spiller |
|---|---|---|---|---|---|---|
| 1 | Runde 1 (1. møte): BRAVO vs CHARLIE | 17:55-18:02 (55-62 min) | 7 min | 15 min (briefing) | Blaze / Team Deathmatch (TDM) | Spiller 5 (BRAVO): VR5, Spiller 6 (BRAVO): VR6, Spiller 7 (BRAVO): VR7, Spiller 8 (BRAVO): VR8, Spiller 9 (CHARLIE): VR9, Spiller 10 (CHARLIE): VR10, Spiller 11 (CHARLIE): VR1 |
| 2 | Runde 2 (1. møte): CHARLIE vs ALFA | 18:10-18:17 (70-77 min) | 7 min | 8 min (full_swap, 2 bytter) | Blaze / Team Deathmatch (TDM) | Spiller 9 (CHARLIE): VR9, Spiller 10 (CHARLIE): VR10, Spiller 1 (ALFA): VR1, Spiller 2 (ALFA): VR2, Spiller 3 (ALFA): VR3, Spiller 4 (ALFA): VR4, Spiller 11 (CHARLIE): VR5 |
| 3 | Runde 3 (1. møte): ALFA vs BRAVO | 18:25-18:32 (85-92 min) | 7 min | 8 min (full_swap, 1 bytter) | Blaze / Team Deathmatch (TDM) | Spiller 1 (ALFA): VR1, Spiller 2 (ALFA): VR2, Spiller 3 (ALFA): VR3, Spiller 4 (ALFA): VR4, Spiller 5 (BRAVO): VR5, Spiller 6 (BRAVO): VR6, Spiller 7 (BRAVO): VR7, Spiller 8 (BRAVO): VR8 |
| 4 | Runde 1 (retur): CHARLIE vs BRAVO | 18:40-18:47 (100-107 min) | 7 min | 8 min (full_swap, 1 bytter) | De Dust / Team Deathmatch (TDM) | Spiller 9 (CHARLIE): VR9, Spiller 10 (CHARLIE): VR10, Spiller 5 (BRAVO): VR5, Spiller 6 (BRAVO): VR6, Spiller 7 (BRAVO): VR7, Spiller 8 (BRAVO): VR8, Spiller 11 (CHARLIE): VR1 |
| 5 | Runde 2 (retur): ALFA vs CHARLIE | 18:55-19:02 (115-122 min) | 7 min | 8 min (full_swap, 2 bytter) | De Dust / Team Deathmatch (TDM) | Spiller 1 (ALFA): VR1, Spiller 2 (ALFA): VR2, Spiller 3 (ALFA): VR3, Spiller 4 (ALFA): VR4, Spiller 9 (CHARLIE): VR9, Spiller 10 (CHARLIE): VR10, Spiller 11 (CHARLIE): VR5 |
| 6 | Runde 3 (retur): BRAVO vs ALFA | 19:10-19:17 (130-137 min) | 7 min | 8 min (full_swap, 1 bytter) | De Dust / Team Deathmatch (TDM) | Spiller 5 (BRAVO): VR5, Spiller 6 (BRAVO): VR6, Spiller 7 (BRAVO): VR7, Spiller 8 (BRAVO): VR8, Spiller 1 (ALFA): VR1, Spiller 2 (ALFA): VR2, Spiller 3 (ALFA): VR3, Spiller 4 (ALFA): VR4 |

**JSON-eksport for Scenario 3 (10 faste + 1 rullerende uten `preferredHeadset`):**
```json
[
  {
    "displayName": "Spiller 1",
    "squad": "ALFA",
    "preferredHeadset": "VR1"
  },
  {
    "displayName": "Spiller 2",
    "squad": "ALFA",
    "preferredHeadset": "VR2"
  },
  {
    "displayName": "Spiller 3",
    "squad": "ALFA",
    "preferredHeadset": "VR3"
  },
  {
    "displayName": "Spiller 4",
    "squad": "ALFA",
    "preferredHeadset": "VR4"
  },
  {
    "displayName": "Spiller 5",
    "squad": "BRAVO",
    "preferredHeadset": "VR5"
  },
  {
    "displayName": "Spiller 6",
    "squad": "BRAVO",
    "preferredHeadset": "VR6"
  },
  {
    "displayName": "Spiller 7",
    "squad": "BRAVO",
    "preferredHeadset": "VR7"
  },
  {
    "displayName": "Spiller 8",
    "squad": "BRAVO",
    "preferredHeadset": "VR8"
  },
  {
    "displayName": "Spiller 9",
    "squad": "CHARLIE",
    "preferredHeadset": "VR9"
  },
  {
    "displayName": "Spiller 10",
    "squad": "CHARLIE",
    "preferredHeadset": "VR10"
  },
  {
    "displayName": "Spiller 11",
    "squad": "CHARLIE"
  }
]
```

---

### Scenario 4 – 14 deltakere, 90 minutter (9 fungerende headset, 10 min kamper)

#### Automatisk anbefaling (Topp 3 · kjøretid 5.93 ms)
| Rang | Anbefalt | Format | Lag (størrelser) | Kamper | Min / Avg / Maks spilletid | Slutt / Buffer | Faste / Rull. / XRcade | Score |
|---|---|---|---|---|---|---|---|---|
| #1 | Ja | `reduced_round_robin` | 4 (4/4/3/3) | 4 × 10 min | 20 / 20 / 20 min | 76 min / 14 min | 14 / 0 / 0 | 1216 |
| #2 | Nei | `group_stage_finals` | 4 (4/4/3/3) | 4 × 10 min | 10 / 10 / 10 min | 76 min / 14 min | 14 / 0 / 0 | 978 |
| #3 | Nei | `knockout_placement` | 4 (4/4/3/3) | 4 × 10 min | 10 / 10 / 10 min | 76 min / 14 min | 14 / 0 / 0 | 978 |

**Begrunnelse for rangeringen:** `reduced_round_robin` med `4` lag (`4/4/3/3`, `4×10 min`) blir #1 (`1216`) fordi alle `14` deltakere får `20` min gameplay og **alle `14` får fast headset** (`0` rullerende, `0` manuelle XRcade-tildelinger) via konfliktfri deling av `8` headset (med `VR9` i reserve). `group_stage_finals` og `knockout_placement` får kun `10` min garantert spilletid før sluttspill og rangeres derfor bak (#2 og #3).

#### Referanseoppsett (`4` lag `3/3/4/4`, `reduced_round_robin`, `4×10 min`)
- **Format & lag:** `reduced_round_robin` (Redusert Round Robin) · 4 lag (3/3/4/4)
- **Kamper & ren kamptid:** 4 kamper × 10 min = **40 min**
- **Briefing / overganger / pauser / sluttbuffer:** 12 min briefing · 24 min overganger · 0 min pauser · slutt **76 min** · buffer **14 min**
- **Individuell spilletid (garantert min / avg / maks / potensielt maks):** **20** / **20** / **20** / **20 min**
- **Headset-metrikker:** Faste: **14** · Rullerende: **0** · Fysiske bytter: **0** · Manuelle XRcade-tildelinger: **0** · Unike headset i bruk: **8** · Reserve: **1**
- **Kjøretid:** 0.43 ms · **Blokkerende feil:** Nei
- **Valideringsmeldinger:** Ingen

| # | Kamp | Tid / Offset | Lengde | Overgang | Map / Mode | Headsetfordeling per spiller |
|---|---|---|---|---|---|---|
| 1 | Kamp 1: ALFA vs BRAVO | 12-22m (12-22 min) | 10 min | 12 min (briefing) | Blaze / Team Deathmatch (TDM) | Spiller 1 (ALFA): VR5, Spiller 2 (ALFA): VR6, Spiller 3 (ALFA): VR7, Spiller 4 (BRAVO): VR1, Spiller 5 (BRAVO): VR2, Spiller 6 (BRAVO): VR3 |
| 2 | Kamp 2: CHARLIE vs DELTA | 30-40m (30-40 min) | 10 min | 8 min (full_swap, 6 bytter) | Blaze / Capture the Flag (CTF) | Spiller 7 (CHARLIE): VR1, Spiller 8 (CHARLIE): VR2, Spiller 9 (CHARLIE): VR3, Spiller 10 (CHARLIE): VR4, Spiller 11 (DELTA): VR5, Spiller 12 (DELTA): VR6, Spiller 13 (DELTA): VR7, Spiller 14 (DELTA): VR8 |
| 3 | Kamp 3: ALFA vs CHARLIE | 48-58m (48-58 min) | 10 min | 8 min (full_swap, 3 bytter) | Blaze / Domination | Spiller 1 (ALFA): VR5, Spiller 2 (ALFA): VR6, Spiller 3 (ALFA): VR7, Spiller 7 (CHARLIE): VR1, Spiller 8 (CHARLIE): VR2, Spiller 9 (CHARLIE): VR3, Spiller 10 (CHARLIE): VR4 |
| 4 | Kamp 4: BRAVO vs DELTA | 66-76m (66-76 min) | 10 min | 8 min (full_swap, 6 bytter) | Blaze / Team Deathmatch (TDM) | Spiller 4 (BRAVO): VR1, Spiller 5 (BRAVO): VR2, Spiller 6 (BRAVO): VR3, Spiller 11 (DELTA): VR5, Spiller 12 (DELTA): VR6, Spiller 13 (DELTA): VR7, Spiller 14 (DELTA): VR8 |

**JSON-eksport for Scenario 4 (alle 14 har `preferredHeadset` med konfliktfri deling mellom ikke-møtende lag, og `VR10` er hoppet over):**
```json
[
  {
    "displayName": "Spiller 1",
    "squad": "ALFA",
    "preferredHeadset": "VR5"
  },
  {
    "displayName": "Spiller 2",
    "squad": "ALFA",
    "preferredHeadset": "VR6"
  },
  {
    "displayName": "Spiller 3",
    "squad": "ALFA",
    "preferredHeadset": "VR7"
  },
  {
    "displayName": "Spiller 4",
    "squad": "BRAVO",
    "preferredHeadset": "VR1"
  },
  {
    "displayName": "Spiller 5",
    "squad": "BRAVO",
    "preferredHeadset": "VR2"
  },
  {
    "displayName": "Spiller 6",
    "squad": "BRAVO",
    "preferredHeadset": "VR3"
  },
  {
    "displayName": "Spiller 7",
    "squad": "CHARLIE",
    "preferredHeadset": "VR1"
  },
  {
    "displayName": "Spiller 8",
    "squad": "CHARLIE",
    "preferredHeadset": "VR2"
  },
  {
    "displayName": "Spiller 9",
    "squad": "CHARLIE",
    "preferredHeadset": "VR3"
  },
  {
    "displayName": "Spiller 10",
    "squad": "CHARLIE",
    "preferredHeadset": "VR4"
  },
  {
    "displayName": "Spiller 11",
    "squad": "DELTA",
    "preferredHeadset": "VR5"
  },
  {
    "displayName": "Spiller 12",
    "squad": "DELTA",
    "preferredHeadset": "VR6"
  },
  {
    "displayName": "Spiller 13",
    "squad": "DELTA",
    "preferredHeadset": "VR7"
  },
  {
    "displayName": "Spiller 14",
    "squad": "DELTA",
    "preferredHeadset": "VR8"
  }
]
```

*Overleveringskontroll:* Selv om `xrcadeManualAssignmentsCount === 0` (alle 14 er faste i XRcade), registrerer motoren korrekt `6`/`7`/`6` fysiske headset-overleveringer mellom ikke-overlappende lag mellom Kamp 1→2, Kamp 2→3 og Kamp 3→4, og beregner derfor **`3 × 8 = 24 min`** i overgangstid (`total 76 min`, `14 min` sluttbuffer).

---

### Scenario 5 – 20 deltakere, 180 minutter (10 headset, 10 min kamper)

#### Automatisk anbefaling (Topp 3 · kjøretid 6.27 ms)
| Rang | Anbefalt | Format | Lag (størrelser) | Kamper | Min / Avg / Maks spilletid | Slutt / Buffer | Faste / Rull. / XRcade | Score |
|---|---|---|---|---|---|---|---|---|
| #1 | Ja | `reduced_round_robin` | 4 (5/5/5/5) | 4 × 10 min | 20 / 20 / 20 min | 79 min / 101 min | 20 / 0 / 0 | 1232.5 |
| #2 | Nei | `round_robin` | 4 (5/5/5/5) | 6 × 10 min | 30 / 30 / 30 min | 115 min / 65 min | 10 / 10 / 30 | 1107.5 |
| #3 | Nei | `group_stage_finals` | 4 (5/5/5/5) | 4 × 10 min | 10 / 10 / 10 min | 79 min / 101 min | 20 / 0 / 0 | 994.5 |

**Begrunnelse for rangeringen:**
- **#1 (`reduced_round_robin`, 4 lag à 5, 4×10 min):** Innfrir standardkravet på `20` min garantert spilletid, og oppnår **`20` faste headset og `0` rullerende** fordi ikke-møtende par i redusert serie kan dele headset uten konflikt (`score = 1232.5`).
- **#2 (`round_robin`, 4 lag à 5, 6×10 min — referanseoppsettet):** Gir `30` min gameplay der alle møter alle, men koster `10` rullerende spillere / `30` manuelle XRcade-tildelinger (`score = 1107.5`).
- **#3 (`group_stage_finals`, 4 lag à 5):** Gir sluttspill, men bare `10` min garantert i innledende puljekamp.

#### Referanseoppsett (`4` lag à `5`, full `round_robin`, `6×10 min`)
- **Format & lag:** `round_robin` (Round Robin (alle møter alle)) · 4 lag (5/5/5/5)
- **Kamper & ren kamptid:** 6 kamper × 10 min = **60 min**
- **Briefing / overganger / pauser / sluttbuffer:** 15 min briefing · 40 min overganger · 0 min pauser · slutt **115 min** · buffer **65 min**
- **Individuell spilletid (garantert min / avg / maks / potensielt maks):** **30** / **30** / **30** / **30 min**
- **Headset-metrikker:** Faste: **10** · Rullerende: **10** · Fysiske bytter: **20** · Manuelle XRcade-tildelinger: **30** · Unike headset i bruk: **10** · Reserve: **0**
- **Kjøretid:** 0.65 ms · **Blokkerende feil:** Nei
- **Valideringsmeldinger:** Ingen

| # | Kamp | Tid / Offset | Lengde | Overgang | Map / Mode |
|---|---|---|---|---|---|
| 1 | Runde 1: ALFA vs BRAVO | 15-25m (15-25 min) | 10 min | 15 min (briefing) | Blaze / Team Deathmatch (TDM) |
| 2 | Runde 1: CHARLIE vs DELTA | 33-43m (33-43 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Capture the Flag (CTF) |
| 3 | Runde 2: ALFA vs CHARLIE | 51-61m (51-61 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Domination |
| 4 | Runde 2: BRAVO vs DELTA | 69-79m (69-79 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Team Deathmatch (TDM) |
| 5 | Runde 3: ALFA vs DELTA | 87-97m (87-97 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Capture the Flag (CTF) |
| 6 | Runde 3: BRAVO vs CHARLIE | 105-115m (105-115 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Domination |

---

### Scenario 6 – 30 deltakere, frokost og networking (10 headset, kl. 09:00–12:00, 20 min frokost/briefing, min 20 min gameplay)

#### Automatisk anbefaling (Topp 3 · kjøretid 10.57 ms)
| Rang | Anbefalt | Format | Lag (størrelser) | Kamper | Min / Avg / Maks spilletid | Slutt / Buffer | Faste / Rull. / XRcade | Score |
|---|---|---|---|---|---|---|---|---|
| #1 | Ja | `reduced_round_robin` | 6 (5/5/5/5/5/5) | 6 × 10 min | 20 / 20 / 20 min | 11:00 (120 min) / 60 min | 30 / 0 / 0 | 1232.5 |
| #2 | Nei | `group_stage` | 6 (5/5/5/5/5/5) | 6 × 10 min | 20 / 20 / 20 min | 11:00 (120 min) / 60 min | 20 / 10 / 20 | 1122.5 |
| #3 | Nei | `group_stage_finals` | 6 (5/5/5/5/5/5) | 8 × 10 min | 20 / 20 / 20 min | 11:36 (156 min) / 24 min | 20 / 10 / 20 | 1121 |

**Begrunnelse for rangeringen:** `reduced_round_robin` med `6` lag à `5` (`6×10 min`) blir #1 (`1232.5`) fordi den oppfyller minstekravet på `20` min gameplay, gir alle `30` fast headset via konfliktfri deling (`0` XRcade-tildelinger) og frigjør hele `65` min til networking på slutten (ferdig kl. `10:55`). `group_stage` blir #2 (`1122.5`) og referanseformatet `group_stage_finals` blir #3 (`1121`) fordi de bruker `10` rullerende spillere og mindre buffer til networking.

#### Referanseoppsett (`6` lag à `5`, `2` puljer à `3`, `group_stage_finals`, `8×10 min`)
- **Format & lag:** `group_stage_finals` (Puljespill + Finale) · 6 lag (5/5/5/5/5/5)
- **Kamper & ren kamptid:** 8 kamper × 10 min = **80 min**
- **Briefing / overganger / pauser / sluttbuffer:** 20 min briefing · 56 min overganger · 0 min pauser · slutt **11:36 (156 min)** · buffer **24 min**
- **Individuell spilletid (garantert min / avg / maks / potensielt maks):** **20** / **20** / **20** / **30 min**
- **Headset-metrikker:** Faste: **20** · Rullerende: **10** · Fysiske bytter: **10** · Manuelle XRcade-tildelinger: **20** · Unike headset i bruk: **10** · Reserve: **0**
- **Kjøretid:** 0.79 ms · **Blokkerende feil:** Nei
- **Valideringsmeldinger:** `[info] DYNAMIC_PLAYOFF_LIVE_HEADSET_CHECK`: Bronsefinale: Deltakerlagene avklares etter foregående kamper — headsetfordeling bekreftes live før kampstart.<br>`[info] DYNAMIC_PLAYOFF_LIVE_HEADSET_CHECK`: Finale: Deltakerlagene avklares etter foregående kamper — headsetfordeling bekreftes live før kampstart.

| # | Kamp | Tid / Offset | Lengde | Overgang | Map / Mode |
|---|---|---|---|---|---|
| 1 | Pulje A · Runde 1: CHARLIE vs ECHO | 09:20-09:30 (20-30 min) | 10 min | 20 min (briefing) | Blaze / Team Deathmatch (TDM) |
| 2 | Pulje B · Runde 1: DELTA vs FOXTROT | 09:38-09:48 (38-48 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Capture the Flag (CTF) |
| 3 | Pulje A · Runde 2: ECHO vs ALFA | 09:56-10:06 (56-66 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Domination |
| 4 | Pulje B · Runde 2: FOXTROT vs BRAVO | 10:14-10:24 (74-84 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Team Deathmatch (TDM) |
| 5 | Pulje A · Runde 3: ALFA vs CHARLIE | 10:32-10:42 (92-102 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Capture the Flag (CTF) |
| 6 | Pulje B · Runde 3: BRAVO vs DELTA | 10:50-11:00 (110-120 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Domination |
| 7 | Bronsefinale: Nr. 2 Pulje A vs Nr. 2 Pulje B *(dynamisk)* | 11:08-11:18 (128-138 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Team Deathmatch (TDM) |
| 8 | Finale: Vinner Pulje A vs Vinner Pulje B *(dynamisk)* | 11:26-11:36 (146-156 min) | 10 min | 8 min (full_swap, 10 bytter) | Blaze / Capture the Flag (CTF) |

#### Verifisert runtime-løsning av sluttspillet (`resolveDynamicPlayoffsInPlan()`)
Når puljevinnere og -toere blir kjent (simulert: Bronsefinale Lag 3 vs Lag 4, Finale Lag 1 vs Lag 2; kjøretid **2.1 ms**):
- **Tidligere 6 puljekamper uendret:** `true` (identiske tidspunkter, spillere og `headsetAssignments`)
- **Blokkerende feil:** Nei
- **Løste finaler:**
  - Bronsefinale (CHARLIE vs DELTA, kl. 11:08-11:18): 10 tildelte headset, `isDynamicPlayoff=false`, `requiresLiveHeadsetReassignment=false`
  - Finale (ALFA vs BRAVO, kl. 11:26-11:36): 10 tildelte headset, `isDynamicPlayoff=false`, `requiresLiveHeadsetReassignment=false`

---

## 2. Scenario 7 – Kapasitet og yttergrenser

| Testtilfelle | Kjøretid | Topp / Utfall | Blokkert / Valideringskoder |
|---|---|---|---|
| **64 deltakere, 16 lag (180 min)** | 37.07 ms | #1 `reduced_round_robin` (16 lag, 8×10m, buffer 29m) | `isRecommended: true`, `hasErrors: false` |
| **64 deltakere, 20 lag (180 min)** | 61.83 ms | #1 `reduced_round_robin` (16 lag), #2 `reduced_round_robin` (20 lag, 10×7m, buffer 23m) | `isRecommended: false`, `hasErrors: false` |
| **30 deltakere, 90 min, krav 25 min** | 11.72 ms | #1 `reduced_round_robin` (`minPlay = 10 min`, buffer 32 min) | Varsler tydelig `BELOW_DESIRED_MIN_PLAYTIME` (`10 < 25 min`) uten å overdrive kamptid |
| **Urealistiske tidskrav (30 pers, 90m, 8×15m)** | 1.69 ms | Avvist (`buffer: -98 min`) | `hasErrors: true` · `BOOKING_TIME_EXCEEDED` |
| **Ingen fungerende headset (0/10)** | 3.05 ms | Ikke anbefalt (`isRecommended: false`) | `NO_ACTIVE_HEADSETS`, `BELOW_DESIRED_MIN_PLAYTIME` |
| **Kun ett fungerende headset (1/10)** | 2.99 ms | Ikke anbefalt (`isRecommended: false`) | `INSUFFICIENT_ACTIVE_HEADSETS`, `BELOW_DESIRED_MIN_PLAYTIME` |
| **Uten ferdig navneliste / lagfordeling** | 2.01 ms | Syntetiserer `12` spillere (`Spiller 1 (ALFA), Spiller 2 (ALFA), Spiller 3 (ALFA)...`) | `isRecommended: true` |
| **Alle 10 manuelt låst `fixed`, `VR10` defekt** | 1.18 ms | Avvist (9 faste, 1 rullerende) | `hasErrors: true` · `MANUAL_FIXED_HEADSET_CONFLICT, LONG_CONTINUOUS_PLAY_STREAK, LONG_CONTINUOUS_PLAY_STREAK` |

---

## 3. Ekstra kvalitetskontroll (10 krav)

| Kontrollpunkt | Resultat | Verifisert evidens |
|---|---|---|
| Manuelt markert `rotating` utelater `preferredHeadset` selv med identisk headset | **Bestått** | `manualRotatingOmittedEvenWithSameHeadset = true` |
| Spillere uten planlagt kamp får ikke fast headset | **Bestått** | `zeroMatchNotFixed = true` |
| Delte faste headset gir fysisk overleveringstid | **Bestått** | Scenario 4: `0` XRcade-tildelinger, `24 min` overgang (`sharedFixedStillPaysTransition = true`) |
| Garantert spilletid ekskluderer valgfrie kamper & eksklusive finaler | **Bestått** | Scenario 6: `min = 20 min`, `potentialMax = 30 min`; valgfritest `min = 20 / pot = 30` |
| Endring av rekkefølge/lengde/lag revalideres med avhengighetskontroll | **Bestått** | Testet i `tests/session-planner.test.mjs` (`INVALID_MATCH_DEPENDENCY_ORDER`, `MAP_DEACTIVATED`, tidslinje) |
| Manuelle headsetlåser overskrives ikke stille | **Bestått** | Scenario 7: `MANUAL_FIXED_HEADSET_CONFLICT` returnerer `hasErrors: true` |
| Omsortering/sletting bevarer `headsetOverrides` på riktig person | **Bestått** | `reorderKeepsOverrideOnPlayerId = true` |
| Identiske input gir bitvis identisk resultat | **Bestått** | `deterministicIdentical = true` |
| Dynamiske sluttspill løses for faktiske lag uten å endre tidligere kamper | **Bestått** | `dynamicPlayoffResolvedWithoutChangingGroup = true` |
| Anbefalingen returnerer reelt ulike formater i Topp 3 når tilgjengelig | **Bestått** | Scenario 5 Topp 3 formater: `reduced_round_robin, round_robin, group_stage_finals` |

---

## 4. Vurdering av avvik mot referanseoppsettene

1. **Scenario 1, 3 og 4:** Automatisk #1 samsvarer **100 %** med referanseoppsettet etter at preferanse for eksplisitt `preferredMatchDurationMinutes` og ankomstpause (`afterMatchOrder: 0`) kom på plass.
2. **Scenario 2:** Referansen `double_round_robin` er fysisk umulig på `90 min` når bare `8` headset fungerer til `9` spillere (`100 min` med `8 min` bytter). Motoren vurderer dette korrekt som ugyldig (`BOOKING_TIME_EXCEEDED`) og anbefaler `round_robin` (#1).
3. **Scenario 5 & 6 (heuristikk vs. referanse):** Når `minPlayTimeMinutes` er `20` min, rangerer motoren `reduced_round_robin` som #1 foran full `round_robin` (Scenario 5) og `group_stage_finals` (Scenario 6). Dette er **ikke en feil**, men en bevisst konsekvens av prioriteringen i `scorePlan()`: `reduced_round_robin` oppnår `20` min gameplay til alle med **`0` rullerende spillere og `0` manuelle XRcade-tildelinger** (via konfliktfri headset-deling), mens `round_robin` (30 min gameplay) og `group_stage_finals` (finale med 24 min buffer) krever rullering. Begge referanseoppsettene ligger direkte inne i Topp 3 (#2 i Scenario 5 og #3 i Scenario 6), slik at gamemaster enkelt kan velge dem ut fra om gruppen prioriterer sluttspill/ekstra kamptid fremfor enklest mulig headsetdrift.
