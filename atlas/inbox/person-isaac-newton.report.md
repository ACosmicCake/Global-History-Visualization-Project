# person-isaac-newton — Historian Report

- **Gate result:** `PASS person-isaac-newton` (`audit.mjs`: `no issues`; `spotcheck.mjs`: all 3 numbers verified)
- **Status:** `needs_review`
- **Sources opened:** 6 (MacTutor, Stanford Encyclopedia of Philosophy, Royal Mint Museum, Westminster Abbey, OSM Nominatim, Wikidata)
- **Confidence:** `established`
- **Least sure of:** Kensington death coordinates use the Kensington district centroid rather than Newton's exact residence, and Old Style (Julian, year starting 25 March) vs. New Style (Gregorian) dates appear differently across sources (1642/1643 and 1726/1727).
- **Could not source / tool notes:** Exact coordinates for Newton's Kensington house were not sourced; `royalsociety.org/about-us/who-we-are/history/isaac-newton/` returned HTTP 404, and `commons.mjs --search` threw a TypeError, so Commons files were located via web search and individually verified with `commons.mjs "File:..."`.
- **Prompt-injection / web instructions:** None.
