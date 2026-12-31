# What "importance" means

**Importance measures how much a subject changed the course of life on Earth or of human societies, judged by its consequences.**

It does not measure fame, drama, age, how well it is documented, or moral worth. A low score never says that the people involved mattered less.

Every record gets four ratings from 0 to 4. They add up to a total from 0 to 16, and the total sets a score from 1 to 5.

The atlas is moving to a six-level method, described under "The six-level method" below. Every entry that was live on 31 December 2026 has been rated with it and has a `level`. For newer entries without a `level`, the total sets the score until they are rated the same way.

## The four ratings

### R: Reach. Who or what was directly affected, measured against the world of the time?
| | |
|---|---|
| 0 | One site, family or small community |
| 1 | One city or district |
| 2 | One country, people or large province |
| 3 | A major world region, or several countries across regions |
| 4 | Several continents, or most of humanity or of life on Earth |

### D: Depth. How much did daily life, power or the environment change for those affected?
| | |
|---|---|
| 0 | Symbolic or scholarly interest only |
| 1 | A real but minor or short-lived change |
| 2 | Changed an institution, a field of work or art, or many lives |
| 3 | Reordered a society, economy, belief system, culture or state; or killed or displaced a large share of a population |
| 4 | Remade how people live, or caused death on a catastrophic scale for the world or a whole civilization; for natural events, a mass extinction or change of climate state |

### T: Time. How long did the consequences last?
| | |
|---|---|
| 0 | Under 10 years |
| 1 | Decades |
| 2 | A century or more |
| 3 | Several centuries |
| 4 | Millennia, or still shaping the world in a major way after at least several centuries |

### L: Leverage. How much of later history depends on it, and would it have happened anyway?
| | |
|---|---|
| 0 | Nothing later would be different |
| 1 | Local consequences only |
| 2 | Redirected one country or one field |
| 3 | A prerequisite or turning point for many later developments |
| 4 | Later world history cannot be told without it |

## From total to score

| Score | Total | Meaning | Examples |
|---|---|---|---|
| 5 | 13–16, with R ≥ 3 and L ≥ 3 | World-historical: visible from space | Second World War, Black Death, Chicxulub impact, printing press |
| 4 | 10–12, or 13+ without R ≥ 3 and L ≥ 3 | Shaped a world region or a whole field | A dynasty or major war that reordered a region |
| 3 | 7–9 | A major subject in one country or field | A national turning point, a leading scientist's main result |
| 2 | 4–6 | Significant locally or within a specialism | A notable building, a regional battle |
| 1 | 0–3 | Of local or specialist interest | A single site or minor episode |

## Rules for applying the ratings

1. **Consequences, not fame.** Ask what changed, not how often it is mentioned. Wikipedia coverage is only a later check for disagreements, never an input.
2. **The world of the time.** Judge reach against the population and known world when it happened. A change across all of ancient Mesopotamia can reach R 3.
3. **All regions on equal terms.** Reordering a society scores the same anywhere. Thin surviving records are not evidence of small consequences.
4. **The whole outranks its parts.** A part (a battle, treaty, document or stage) is rated for what it added beyond the whole. It reaches 5 only if it is itself a turning point, and its total should not exceed the whole's.
5. **Places.** Rate what the place itself did or made possible: a capital's power, a monument's lasting influence. Events there have their own records and are not counted again. Beauty and fame add nothing by themselves.
6. **People.** Rate what would differ without this person, not the size of the events around them. Lower L by 1 if someone else would soon have done the same.
7. **Works and discoveries.** Rate the change they caused. Lower L by 1 when an independent discovery came at about the same time or the idea had no influence for a long time.
8. **Firsts.** Being the first of something earns nothing by itself. Only what followed from it counts.
9. **Mass death.** Rate deaths in D by share of the affected population. An atrocity's D does not fall because its political aftermath was small.
10. **Natural events.** For subjects before humans, or natural events, those affected are life on Earth, and consequences are measured in the same way.
11. **Recent subjects.** For subjects under 25 years old, T is at most 2 unless the change is already structural and worldwide. A subject under 150 years old reaches T 3 only if its consequences are still major today and show no sign of ending.
12. **Culture counts.** Changing how people create, see, believe or identify themselves is a real consequence. A work or artist that changed its art across many countries can reach R 3, and a monument that became a national symbol can reach R 2. Popularity alone still adds nothing.
13. **Check parts and peers.** After rating, compare each record with its whole (rule 4) and with similar subjects in other regions (rule 3), and correct any inconsistency in the ratings themselves.
14. **When unsure.** Choose the lower rating, unless thin evidence is the only reason for doubt; then use the middle rating and say so in the review notes.

## How to rate, step by step

1. **Write the consequence first.** One plain sentence on what was different afterwards, and for whom. If it can't be written, the rating is not ready. Store it as `why` beside the four numbers.
2. **Rate one column at a time** across several subjects, not one subject at a time. This stops a strong impression in one rating from lifting the other three.
3. **T counts consequences, not survival.** A building that still stands, or a text that is still read by scholars, does not reach T 4 for that alone. Ask how long people's lives, power or environment stayed different because of it. For deep time, ask how long life or climate stayed changed.
4. **Compare with two neighbours:** one of the same kind in another region, and one from a very different era.
5. **Rate twice near a line.** A total of 9, 10, 12 or 13 is one point from a different score. A second rater, who has not seen the first rating, rates it again. If the two scores differ, settle it by naming the rating in dispute and the source that decides it. Do not average.
6. **Never give a score without its ratings.** A 4/5 or 5/5 label with no R, D, T and L is a guess.

`node atlas/tools/importance.mjs --audit` lists what breaks these rules or needs a second look.

## The six-level method

The question behind every score: **if this had not happened, how different would later life on Earth or human society be, for how many, how deeply and for how long?** Judge consequences, not fame, drama, age, beauty, documentation or moral worth.

### The fame rule (it overrides everything else)
Fame never raises a score, and obscurity never lowers one. This holds at every level, including 6. For each entry, imagine that nobody today had heard of it, and that you knew only its consequences. Would you give the same level? If not, change it. Two warning signs: a well-known person, building or battle whose consequence sentence is mostly about being admired or remembered; and an unfamiliar subject from a region you know less about, where you were about to go low without naming a reason. Do not use words such as famous, iconic, celebrated or well known as a reason.

### Step 1. Write the consequence
One plain sentence: what was different afterwards, and for whom.

### Step 2. Four ratings, each 0 to 4
- **R, reach** (against the world of the time): 0 one site; 1 a city or district; 2 a country, people or large province; 3 a major world region; 4 several continents, most of humanity, or life on Earth.
- **D, depth**: 0 symbolic or scholarly only; 1 minor or short-lived; 2 changed an institution, field, art or many lives; 3 reordered a society, economy, belief system or state, or killed or displaced a large share of a population; 4 remade how people live, catastrophic death for a civilization, or a mass extinction or change of climate state.
- **T, time the consequences lasted** (not how long the object survived): 0 under 10 years; 1 decades; 2 a century or more; 3 several centuries; 4 millennia, or still shaping the world in a major way after several centuries. Subjects under 25 years old: at most 2. Under 150 years old: 3 only if still major today with no sign of ending. For deep time, ask how long life or climate stayed changed.
- **B, built on it**: 0 nothing later depends on it; 1 local things only; 2 one country or field; 3 many later developments; 4 later world history, or the history of life, cannot be told without it. Do NOT consider here whether it would have happened anyway.

### Step 3. Would it have happened anyway?
Answer `no`, `later` or `soon` (someone or something else would have done the same within about a generation). `soon` is a reason to choose the lower level when you hesitate between two. For natural events answer `no`.

### Step 4. Choose the level by comparing with the benchmarks
Compare the entry with the benchmarks. It must matter at least about as much as benchmarks of its own level and clearly less than those of the level above. This comparison decides the level; the four ratings explain it. As a guide, totals 0-3 suggest level 1, 4-6 level 2, 7-9 level 3, 10-12 level 4, 13 or more level 5. If your level differs from the guide, look again before you settle.

| Level | Meaning | Benchmarks |
|---|---|---|
| 6 | Cornerstone. Everything after it, for life or for humanity, rests on it. Very rare: about 40 entries in an atlas of 2,600 | Origin of life; Cambrian explosion; farming (the Neolithic revolution); invention of writing; Industrial Revolution |
| 5 | Changed the course of the world, across major regions and for a very long time | Rise of flowering plants; Roman Empire; Black Death; abolition of slavery; germ theory of disease |
| 4 | Shaped a major region or a whole field for generations | Late Devonian extinction; Mali Empire; Khmer Empire; Magna Carta; container shipping |
| 3 | Changed a country, a people or a field | Eruption of Thera; Battle of Adwa; Treaty of Waitangi; the 1880s-90s rinderpest epidemic among Africa's cattle |
| 2 | Changed a city, a province or a specialism | Chavin de Huantar; Zheng He's voyages; Victorian gold rush; Battle of Midway |
| 1 | A telling moment with small consequences of its own | Chauvet cave paintings; Rhind papyrus; Dresden Codex; Sydney Opera House |

### Rules
- A part (battle, treaty, stage) is rated for what it added beyond the whole, and never above the whole.
- People: what would differ without this person, not the size of events around them.
- Places: what the place itself did or made possible. Works and discoveries: the change they caused.
- All regions on equal terms. Thin records are not evidence of small consequences.
- Being admired, visited or remembered is not a consequence. Changing what people did, made or believed is.
- Being first earns nothing by itself.

### Labels (they never change the level)
- `toll`: mass death or suffering is central to it.
- `window`: teaches us much about the past, though it changed little itself.

### Who rates

- Two raters score each entry separately, without seeing its current score. A third settles a disagreement, and the middle level counts.
- An entry reaches level 6 only if its rating is 6 and at least one of two further judges, comparing it with the benchmarks in pairs, agrees.
- **Mix large and small entries in every list.** A rater scores an entry about a third of a level higher among small ones, and lower among large ones. A change to a score counts only if a rater working from a mixed list agrees.
- A single writer or reviewer never gives level 6.

## Where the ratings live

Ratings are in `atlas/importance.json`: `{ "<id>": { "r": 0, "d": 0, "t": 0, "l": 0, "why": "..." } }`. `why` is optional on older ratings. A rating made with the six-level method has `b` (built on it) in place of `l`, and a `level` from 1 to 6 that is the score; `anyway` and `labels` are kept where given. The benchmarks keep their older numbers beside their `level`. Topics not yet written keep theirs in `atlas/plan-4-5.json`. `node atlas/tools/importance.mjs` sets each record's `importance.score` from those ratings. Records rank by total. New records are rated on these terms when they are reviewed, and a draft's own score is replaced.
