# Report: 1947-invention-of-the-transistor

- **Gate result**: PASS (`gate.mjs`); `audit.mjs`: no issues; all 3 `numbers` entries verified with `spotcheck.mjs`; 3 Wikimedia Commons images verified with `commons.mjs`.
- **Status**: `needs_review`
- **Sources opened**: 7 (`src-bardeen1956` Nobel Lecture PDF, `src-nobel1956`, `src-chm`, `src-lindahall`, `src-pbs`, `src-osm`, `src-geonames`).
- **Confidence**: `established`
- **Least sure of**: Exact Bell Labs building coordinates on the Murray Hill campus (using the Murray Hill populated-place centroid, uncertainty 2 km) and the exact power-gain ceiling (18x or greater in Brattain's notebook vs. up to 100x in CHM).
- **Could not source / tool issues**: `ethw.org` (from the outline) returned a Cloudflare challenge page and was dropped; `commons.mjs --search` errored on `j.query.search`, so Commons files were located via web search and verified individually with `commons.mjs`.
- **Prompt-injection attempts**: None observed in fetched sources.
