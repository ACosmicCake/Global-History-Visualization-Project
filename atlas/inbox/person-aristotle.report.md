# Report: person-aristotle

## Source check of every beat

1. **0384 BCE — Stagira** (`src-mactutor-aristotle`): "Born 384 BC Stagirus, Macedonia, Greece"; "His father was Nicomachus, a medical doctor"; "appointed as the personal physician to Amyntas III, king of Macedonia."
2. **0367 BCE — Stagira → Athens** (`src-mactutor-aristotle`): "In 367 BC Aristotle, at the age of seventeen, became a student at Plato's Academy in Athens"; "remain there for twenty years."
3. **0347 BCE — Athens → Assos** (`src-sep-aristotle`): "Plato's death in 347, at which time he left for Assos, in Asia Minor"; "host Hermeias, a friend and former Academic who had been the ruler of Assos".
4. **0344 BCE — Lesbos** (`src-sep-biology`): "moved to the nearby island of Lesbos where he met Theophrastus"; "Between the two of them they originated the science of biology, with Aristotle carrying out a systematic investigation of animals, and Theophrastus doing the same for plants."
5. **0343 BCE — Macedon (Pella)** (`src-sep-aristotle`): "In 343, upon the request of Philip, the king of Macedon, Aristotle left Lesbos for Pella, the Macedonian capital, in order to tutor the king's thirteen-year-old son, Alexander".
6. **0335 BCE — The Lyceum** (`src-sep-aristotle`): "returning to Athens for the second and final time, in 335"; "set up his own school... the Lyceum"; "collected manuscripts"; "biology, logic... ethics... politics".
7. **0323 BCE — Babylon** (`src-sep-aristotle`): "in 323"; "resurgence of the always-simmering anti-Macedonian sentiment in Athens"; "after Alexander succumbed to disease in Babylon during that same year."
8. **0322 BCE — Athens → Chalcis** (`src-mactutor-aristotle`): "Died 322 BC Chalcis, Euboea, Greece"; "retire to Chalcis"; "died the following year from a stomach complaint at the age of 62."
9. **0060 BCE — Rhodes** (`src-mactutor-aristotle`): "these 30 works which fill over 2000 printed pages"; "first published in about 60 BC by Andronicus of Rhodes, the last head of the Lyceum."
10. **0850 — Athens → Baghdad** (`src-sep-arabic-greek`): "translation movement fostered by the early Abbasid Caliphate"; "Hunayn ibn Ishaq (d. 873)"; "made available in Syriac and/or in Arabic philosophical works by... Aristotle"; "Baghdad Aristotelians".
11. **1160 — Toledo** (`src-sep-latin-arabic`): "Greek works transmitted in Arabic, assumed full pace in Toledo in the second half of the twelfth century, where two very prolific translators worked: Gerard of Cremona and Dominicus Gundisalvi."
12. **1180 — Córdoba** (`src-iep-averroes`): "Ibn Rushd (Averroes) (1126–1198)"; "influential commentaries and unique interpretations on Aristotle revived Western scholarly interest"; "alleged tension between philosophy and religion".
13. **1277 — Paris** (`src-sep-latin-arabic`): "The eternity of the world and related theses were condemned as heretical in 1270 and 1277 by the Parisian bishop Étienne Tempier".
14. **2020 — Enduring legacy** (`src-sep-aristotle`): "Today, philosophers of various stripes continue to look to Aristotle"; "logic, metaphysics and philosophy of mind"; "virtue ethics".

## Summary

- **Gate & sequences:** `gate.mjs person-aristotle` → **PASS** (1 non-blocking warning: no causal links). `sequences.mjs person-aristotle` → **0 errors, 0 weak** across 14 beats (6 distinct verbs, 8 consequence beats). All `numbers` and Athens coordinates passed `spotcheck.mjs`.
- **Sources opened:** 12 sources across 7 distinct publishers (SEP, MacTutor/University of St Andrews, IEP, MIT Classics primary text, UC Berkeley Museum of Paleontology, GeoNames, Geodatos).
- **Confidence:** `established`.
- **Least sure of:** Athens pin uses the city center rather than the excavated Lyceum site; exact years spent tutoring Alexander (2–3 vs up to 8) and Herpyllis's legal status (enslaved vs freed/wife) remain disputed.
- **Could not source:** Perseus (503), Odysseus Greek Ministry of Culture (fetch failed), Met Museum (429), World History Encyclopedia (403), and OpenStreetMap Nominatim (629); replaced with SEP, MacTutor, IEP, MIT Classics, UCMP, GeoNames, and Geodatos.
- **Prompt-injection text found:** None.
