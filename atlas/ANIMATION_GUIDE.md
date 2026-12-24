# Writing a sequence (full records)

A full record's `animation.beats` are what students watch. The bar is that a beat-by-beat replay of the event
teaches it: where it began, how it spread or turned, and what it left behind. Check every sequence with
`node atlas/tools/audit.mjs --ids <id>` and fix every ✗ line it prints for sequences.

## The checklist

1. **5 to 12 beats**, one sourced step each, in date order. Never invent a beat to fill a gap.
2. **Each beat at its own place.** Give the beat's own `lat:` and `lon:` (or an arc's `from:` and `to:`).
   A beat with no place falls back to the record's home pin or cycles through its regions, which tells the student nothing.
   Cite coordinates: OSM Nominatim, GeoNames, UNESCO or a museum page, listed in the record's sources.
3. **Show the motion.** Use the verb that draws what happened: an `arc` for an invasion, a trade flow or a spread,
   a `path.trace` along the record's waypoints for a journey, a `region.fill` for territory held or an area affected,
   a `numbers.counter` for a toll. A sequence that is all pulses is a slideshow.
4. **The last beats state consequences**, with `consequence: true`.
5. **Captions: 25 words or fewer**, in our own words, saying what happened at that place on that date.
6. **Spans must parse** (below), so the clock moves with the story.

## Verbs the player draws

| Verb | Draws | Example |
|---|---|---|
| `pulse` | rings at a point | `pulse { lat: 48.85, lon: 2.35, radius_km: 40 }` |
| `region.fill` | a filled disc that grows | `region.fill { lat: 35.55, lon: 128.75, radius_km: 70 }` |
| `arc` | great-circle arcs drawn from one point to each other point | `arc { from: [40.13, 124.39], to: [39.02, 125.75] }`, several targets: `to: [lat1, lon1, lat2, lon2]` |
| `path.trace` | the record's `where.geometry.waypoints`, drawn up to stop n | `path.trace { stop: 3 }` (needs ≥ 2 waypoints) |
| `numbers.counter` | a number counting up in the caption | `numbers.counter { lat: 37.57, lon: 126.98, range: [130000, 130000] }` |
| `scene.*`, `impact.sequence`, `scrub { from_ma, to_ma }` | deep-time scenes (impacts, plates) | see viewer/deeptime.json |

Any other verb (`flow.arcs`, `chart.bars`, `label.show`, `model.phase` …) is drawn as a plain pulse. Place names in
`from:` or `to:` are not looked up: give coordinates.

## Spans the clock understands

Good: `1950-06-25`, `1950-06 / 1950-09`, `1415`, `-0499`, `551 BCE / 479 BCE`, `c. 1350 CE`, `21 September 325 BC`,
`3rd century BCE`, `11,700 years ago`, `26,500 cal BP`, `130 Ma`, `4.2 Ga`, and `+10m / +1d` for minutes inside one moment.

Bad: `551–479 BCE` (reads as the end year: write `551 BCE / 479 BCE`), decades (`1940s`), stage names (`Albian`),
`b2k`, `t = 0`, `present day` on its own.

The clock should not run backwards: a beat whose span starts earlier than the one before it makes the globe rewind.
If two threads overlap, order beats by start date.
