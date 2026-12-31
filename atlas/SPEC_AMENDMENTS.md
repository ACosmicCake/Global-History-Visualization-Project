# Spec amendments

Changes the project owner made to `spec.md`. Where an amendment and the spec differ, the amendment wins.

## A1 — Outline tier, breadth first (2026-10-22)

**Decision (project owner):** populate the globe with many lightweight records first, then add detail later.

- A record may be published as an **outline**: `tier: "outline"`, which `publish.mjs` turns into `status: "outline"`. An outline carries `id`, `title`, `kind`, `summary` (15–90 words, written fresh), `when` (start, end, precision, display, `as_recorded` with source), `where` (lat, lon, modern and historical name, `uncertainty_km`, ≥ 1 coordinate source), `regions`, `domains`, `scale`, `importance` with justification, `confidence`, `audience_note` where graphic, `reviewer_note`, and ≥ 2 opened sources from 2 publishers (at least one not class `other`). `related` links are optional.
- **The accuracy rules are unchanged.** Every date, place and number still comes from a page the agent opened. Nothing is invented; a gap stays a gap.
- **Viewers show outlines as distinct "outline" pins**, labelled as not yet full records. This relaxes spec 11 ("visitors see only `status: published`") for outlines only.
- Every published outline stays in the queue as an `enrichment` / `upgrade-outline` target. The normal loop later rewrites it to a full record, removing `tier`, passing the full quality gate (spec 10), and republishing under the same id.
- Outlines don't count toward the every-50 progress report or the every-100 audit. The 40% Europe and North America balance rule applies to outlines too: the outline queue is filled from under-covered regions first.

## A2 — A measured definition of importance (2026-11-04)

**Decision (project owner):** importance has a rigorous definition, and everything is ranked by it.

- `atlas/IMPORTANCE.md` defines the score: four ratings (reach, depth, time, leverage) add up to a total that sets the 1–5 score. Ratings are kept in `atlas/importance.json`, and `atlas/tools/importance.mjs` applies them. This replaces the guidance in spec section 4; a 5 still means visible from space.
- Zoom thinning uses the score alone. It no longer lowers records by Wikipedia coverage.
- Directed sequences made before this amendment stay on their records even where the new score is below 4.

## A3 — A sixth level of importance (2026-12-31)

**Decision (project owner):** importance runs from 1 to 6. Fame never raises or lowers a score.

- Level 6 is for the few entries that everything after them rests on. Separate raters choose the level by comparing with benchmark entries (`atlas/IMPORTANCE.md`, "The six-level method").
- All 865 entries that stood at 4 or 5 were rated again; 233 changed. The 1,802 entries at 1 to 3 were then rated in the same way; 739 changed. A recheck with large and small entries mixed undid 39 of the first changes.
- Directed sequences stay on records that fell below 4 (`atlas/directed-kept.json`).
- Wherever the spec says "importance 5" or "4–5", read "5 or 6" and "4–6".
