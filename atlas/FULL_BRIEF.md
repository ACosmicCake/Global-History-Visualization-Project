# Full-entry brief: turning an outline into a finished entry

Use this with `AGENT_BRIEF.md` (procedure) and `schema/RECORD_SCHEMA.md` (shape). Where they differ on style, this file wins. University classes will use these entries, so a wrong fact is worse than a missing one.

Read two finished entries first and match their style: `atlas/records/1950-human-caused-biodiversity-loss.json` and `atlas/records/person-mao-zedong.json`.

## Writing

- Plain words and short sentences. A curious 15-year-old should understand every line. Explain a technical word the moment you use it, or leave it out.
- Tell what happened, to whom, and where. Don't write about "the record", "scholars note that" or "a pivotal moment".
- `title`: the plain name. Keep the `id` as it is. Keep `importance` as it is.
- `summary` at most 45 words. `card` 25 to 120 words. `what` 150 to 400 words. `how` 100 to 350 words. `why_it_matters` 100 to 300 words, ending with a short "What if ... had not ...?" passage that stays careful about what nobody can know.
- Every fact in the prose, captions, numbers and roles must be stated on a page you opened. No background knowledge, however well known. If you can't find it, leave it out.
- Quotes are exact and at most 15 words.
- At least two perspectives that really differ, each with the page it comes from. Say plainly where experts disagree.

## Sources

- At least 4 pages from at least 3 publishers, and at least one of them a primary or scholarly source. Never Wikipedia. GeoNames, Wikidata and OpenStreetMap only count for coordinates.
- `supports` is always a list. Every source is cited somewhere in the record.
- `numbers`: always both `low` and `high` (the same value twice for a single figure), with `unit`, `source` and `note`.
- At least one picture whose own page you opened and whose licence is public domain, CC0, CC BY or CC BY-SA. Nothing "non-commercial" and nothing "in copyright".

## The sequence

Template `directed`, 10 to 14 beats, `duration_s` 120 to 170. It must tell the story by itself, from the cause to what followed.

- **One step per beat, in date order.** `span` is the date of that step, as a year or date (`"-0332"` is not used; write `"0332 BCE"`, `"0632"`, `"1519-03"`, `"1945-08-06"`, `"13800 BCE"`). Never a relative time such as `+5s`, and no months with BCE.
- **Each beat is somewhere.** Put it at the real place where that step happened, with coordinates. Don't repeat the same spot beat after beat, don't cover the whole globe with a fill, and don't use `path.trace`.
- **Show the thing itself.** An army or voyage is `route.draw`, trade or spread is `flow.arcs`, several places are `sites.show`, a state is `polity.show` (only names in the border file for that year), an amount is `numbers.counter` or `chart.bars`, one place is `marker.pin` or `pulse`. Use at least four different verbs.
- Labels are at most four words. Don't use apostrophes in labels. Places less than about 300 km apart need separate beats.
- **Captions** are at most 30 words, in the present tense, and say who does what. They must say what the picture shows. The page named in `source` must contain every name and number in the caption.
- At least three beats have `"consequence": true`. The last beat shows what is left of it today or how far it reached.
- If you have a good picture, show it on one beat with `"media": <index>`.

Run `node atlas/tools/sequences.mjs <id>` as well as the gate, and fix what it reports.

- Let the pictures carry facts. Don't show a counter for a figure that isn't the point of the step, and don't end on a pulse called "legacy": show a real place or thing that exists now.
- A `numbers.counter` draws nothing on the map by itself. Put it where an earlier beat has already marked something, or use another verb.
- When two places lie far apart, the camera may stand between them and show neither. Add `alt` inside the braces to raise it: about 0.4 for 1,000 km, 0.55 for 1,500 km, 1.2 across an ocean. Look at the picture.
- When a caption names a place, the drawing shows that place, not a country around it.

## Not too crowded

Leave out names a reader won't need again (minor relatives, editors, every translator). One idea per sentence. If a paragraph lists more than three names, cut it.

## Evidence file

Write `atlas/inbox/<id>.claims.json`: a JSON array of `{ "at", "source", "quote" }`. `quote` is copied exactly from the page (at most 25 words; `...` may join two pieces) and is the evidence for that place in the entry. `at` is `"beat 3"`, `"what"`, `"how"`, `"why"`, `"card"`, `"number 2"`, `"who 1"` or `"perspective 1"`. Give one or more for every beat (from the beat's own source), every number and every perspective, and one for every date, figure, name and causal claim in `what`, `how`, `why_it_matters` and `card`: usually 35 to 60 in all.

Then run `node atlas/tools/claims.mjs <id>`. It opens each page and looks for each quote. Correct every quote it doesn't find. If the page doesn't say it, take the claim out of the entry. If a page can't be opened by the tool, use another source for that claim where you can.

The report file is then short: at most 150 words, with what you are least sure of. No list of beats.
