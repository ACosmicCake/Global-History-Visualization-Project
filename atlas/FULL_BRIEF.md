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

## Before you finish

Read the entry once more against each open page: every date, number, name and place. Then write in the report, for each beat, the source id and the few words on that page that support it. The coordinator checks every line, and an entry with a claim that isn't on its page is sent back.
