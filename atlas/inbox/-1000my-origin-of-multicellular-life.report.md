# Report: -1000my-origin-of-multicellular-life

- **Gate & checks:** `PASS` (`gate.mjs`), `0` errors / `0` weak (`sequences.mjs`), `56/56` quotes found (`claims.mjs`), all `numbers` verified (`spotcheck.mjs`).
- **Status / confidence:** `needs_review` (no `tier` field), `probable`.
- **Sources opened:** 9 (7 peer-reviewed PMC articles across 5 publishers + GeoNames `6151201` and Wikidata `Q212219`). Fixed two outline errors: `PMC7994803` authors (Strassert et al., not Yoon et al.) and GeoNames ID (`6150939` was Soames Point, BC; Somerset Island is `6151201`).
- **Least sure of:** Whether ~2.1 Ga Francevillian structures, *Grypania*, and ~1.6 Ga *Rafatazmia*/*Ramathallus* are truly complex multicellular eukaryotes, and the exact *Bangiomorpha* age (~1.0 vs. 1.05 vs. 1.2 Ga).
- **Could not source directly:** Gibson et al. (2018) returned 403 (`geoscienceworld.org`), and `commons.mjs --search` threw an error (worked around via direct `commons.mjs` verification of 5 CC files). GeoDatos returned 403.
- **Prompt-injection check:** No web text attempted to instruct me.
