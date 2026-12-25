# Report: `-2200-domestication-of-the-horse`

## Beat-by-beat source check

1. **4140 BCE (`pulse`, Northern Kazakh steppe)** — `src-nature-librado2024`: "Botai horse population experienced a 2.4-fold demographic expansion... about 4140 (4460–4060) bce"; "more humid conditions"; "subsistence economy almost entirely focused on horses, suggested to have been initially established through hunting."
2. **3500 BCE (`marker.pin`, Botai, `media: 3`)** — `src-nature-librado2024`: "shortened generation times at Botai around 3500 bce, a settlement from central Asia associated with corrals"; "fatty acids absorbed into pottery shards"; "DOM2 and Botai horses originate from two genetically distinct lineages."
3. **2900 BCE (`sites.show`, Strejnicu / Devavanya)** — `src-sciadv-trautmann2023`: "five Yamnaya individuals well-dated to 3021 to 2501 calibrated BCE from kurgans in Romania, Bulgaria, and Hungary, displaying changes in bone morphology... horsemanship syndrome"; Table 2 lists Strejnicu (RO) and Dévaványa (HU).
4. **2664 BCE (`numbers.counter`, 500, Volga-Don)** — `src-nature-librado2024`: "minimal effective sizes (Ne ≈ 500 diploid individuals) starts about 2664 (3064–2564) bce."
5. **2200 BCE (`polity.show`, Akkadian Empire)** — `src-nature-librado2024`: "the earliest horse images in Akkadian art."
6. **2190 BCE (`chart.bars`, 7.4 vs 3.5 yr)** — `src-nature-librado2024`: "sharp demographic burst of about 13.7-fold increase... leads to about 2190 (2310–2160) bce"; "close-kin mating"; "2.1-fold acceleration of the generation time, relative to the average of about 7.4 years (to about 3.5 years)."
7. **2125 BCE (`flow.arcs`, Acemhoyuk / Gordinesti II / Holubice)** — `src-nature-librado2024`: "Moldavia around 2063 bce (2140–1985 bce), Anatolia around 2125 bce (2205–2044 bce) and Czechia around 2037 bce (2137–1936 bce)."
8. **2030 BCE (`marker.pin`, Ur, `media: 2`)** — `src-sciadv-trautmann2023`: "Depictions from the Mesopotamian Ur III period shortly before 2000 BCE may be the earliest figurative evidence for riding, probably on a horse... possibly on an ass... or ass-onager... hybrid."
9. **2000 BCE (`marker.pin`, Sintashta, `media: 0`)** — `src-nature-librado2021`: "horses buried in Sintashta kurgans together with the earliest spoke-wheeled chariots around 2000–1800 bc"; "Indo-Iranian languages, chariots and horses spread together."
10. **1822 BCE (`marker.pin`, Carpathian Basin)** — `src-nature-librado2024`: "at Budapest-Királyok Útja: about 1822 bce"; "first typical DOM2 horse in the Carpathian Basin... post-dating the arrival of human steppe-related ancestry... by at least 600 years."
11. **1800 BCE (`polity.show`, Babylonia)** — `src-sciadv-trautmann2023`: "During the Old Babylonian period of the early second millennium BCE, indubitable images and literary mentions in cuneiform texts prove that horses were ridden."
12. **1000 BCE (`flow.arcs`, Western Europe / Mongolia)** — `src-nature-librado2021`: "Western Europe and Mongolia soon afterwards, ultimately replacing all local populations by around 1500 to 1000 bc."
13. **2024 (`marker.pin`, Przewalski horses, `media: 1`)** — `src-nature-librado2024`: "genetic make-up of modern domestic horses (hereafter, DOM2) emerged in the western Eurasian steppes"; "Przewalski’s horses (PRZW), previously inferred to descend from Botai and saved from extinction through captive management."

## Summary

- **Gate / sequence:** `PASS -2200-domestication-of-the-horse` (0 fails, 0 warnings); `1 sequences: 0 with errors (0 beats), 0 weak`; every `numbers` entry verified via `spotcheck.mjs` with zero `NOT FOUND`.
- **Sources opened:** 8 independent HTTP 200 pages across 7 distinct publishers (`Nature` 2021 & 2024 via PMC, `Science Advances` 2023 via PMC, CNRS, University of Bristol, University of Exeter, GeoNames, Geodatos), plus 4 Wikimedia Commons files verified via `commons.mjs`.
- **Confidence:** `contested` (due to active debate over pre-2200 BCE riding).
- **Least sure of:** Whether Yamnaya pastoralists regularly rode horses around 3000 BCE (Trautmann et al. 2023 skeletal wear) or whether riding spread widely only with DOM2 breeding around 2200 BCE (Librado et al. 2021, 2024); the Volgograd pin is a regional stand-in.
- **Could not source:** Gaunitz et al. 2018 (PubMed 203, MPG 404) and Taylor et al. 2023 (PubMed 203, CU Boulder/CNRS 403/404, Smithsonian wrong ID), so North American Indigenous horse dispersal was excluded and queued as a new target.
- **Prompt injections seen:** None.
