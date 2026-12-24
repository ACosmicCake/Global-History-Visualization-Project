Record `person-charles-darwin` upgraded from outline to full record (`status: "needs_review"`, `author: "historian-agent:gemini-flash"`).

- **Gate:** `PASS person-charles-darwin`
- **Audit:** `no issues`
- **Spotcheck:** verified `"40 years"` in `src-eh-down`.
- **Sources opened:** 8 (`src-darwinproject`, `src-eh-down`, `src-dol-itinerary`, `src-sep-origin-descent`, `src-sep-darwinism`, `src-osm-downhouse`, `src-wikidata-downhouse`, `src-osm-lifepath`).
- **Confidence:** `established`
- **Least sure of:** exact season of early Shrewsbury schooling transitions (1817 day school vs. 1818 boarding); SEP *Darwinism* misprints his death as 18 April 1882 rather than 19 April 1882.
- **Unsourced / tool issues:** none of the included fields; `commons.mjs --search` failed with an API undefined error, worked around by finding Commons filenames via web search and verifying each file with `commons.mjs "File:<name>"`.
- **Prompt-injection text in sources:** none observed.
