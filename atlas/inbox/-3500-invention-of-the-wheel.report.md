# Report: `-3500-invention-of-the-wheel`

## Beat-by-beat source check

1. **3900 BCE — Carpathian copper mines** (`src-alacoque2024`): "the wheel was invented by Neolithic miners harvesting copper ore from the Carpathian Mountains as early as 3900 BC"
2. **3600 BCE — Boleráz clay mugs** (`src-alacoque2024`): "unearthed more than 150 clay models of four-wheeled wagons... designed for use as drinking mugs. Carbon-14 analysis dates the formation of the Boleráz culture... to no later than 3600 BC"
3. **3500 BCE — Potter's wheel** (`src-smithsonian-wheel`): "created to serve as potter's wheels around 3500 B.C. in Mesopotamia—300 years before they were used for chariots"
4. **3420 BCE — Flintbek cart tracks** (`src-mischka2011`): "a date for the famous cart tracks beneath the final barrow to 3420–3385 cal BC"
5. **3350 BCE — Bronocice, Jebel Aruda, Uruk** (`src-bakker1999`): "Results of excavations and 14 C determinations from Poland, Germany, Iraq, Syria and Turkey suggest that the appearance of wheeled vehicles was contemporary in Europe and the Near East"
6. **3200 BCE — Ljubljana Marshes Wheel** (`src-alacoque2024`): "The Ljubljana Marshes Wheel, the oldest known transport wheel, discovered in Slovenia and estimated to be between 5100 and 5350 years old. The square hole in the middle of the wheel indicates that this was a wheelset"
7. **3100 BCE — Uruk IVa pictographs** (`src-barbierilow2000`): "pictographs used in the proto-literate script of the Uruk IVa phase (c. 3200-3100 B.C.)... platforms and superstructures resting on either captive rollers or actual wheels"
8. **2500 BCE — Standard of Ur** (`src-barbierilow2000`): "Early Dynastic phase of the Sumerian civilization (c. 3000-2375 B.C.)... a four-wheeled vehicle called a 'battle car' which carried two men... drawn by... onagers... 'Standard of Ur'"
9. **2200 BCE — Harappa, Mohenjo-Daro, Alamgirpur** (`src-barbierilow2000`): "Harappan civilization (c. 2600-1500 B.C.)... terracotta models... heavy cart being pulled by a pair of oxen... cargo of large jars... Alamgirpur, Chanhu-Daro, Harappa, and Mohenjo-Daro"
10. **1900 BCE — Sintashta chariots** (`src-librado2021`): "horses buried in Sintashta kurgans together with the earliest spoke-wheeled chariots around 2000–1800 bc"
11. **1200 BCE — Anyang** (`src-barbierilow2000`): "around 1200 B.C. we suddenly see the first evidence of the chariot in Chinese civilization... excavated... around the Shang capital near [Anyang]"
12. **0400 — Veracruz toys** (`src-barbierilow2000`): "dozens of wheeled 'toys' dating from A.D. 400... Neither equids nor bovids were present in the New World" (Veracruz provenance noted in footnote 3: "Wheeled Toys from Tres Zapotes, Veracruz", and Smithsonian "Vera Cruz, Mexico")
13. **0500 — Camels replace wagons** (`src-smithsonian-wheel`): "Camels supplanted the wheel as the standard mode of transportation in the Middle East and northern Africa between the second and the sixth centuries A.D... continued to use wheels for tasks such as irrigation, milling and pottery"

## Summary

- **Gate result:** `PASS -3500-invention-of-the-wheel`; `sequences.mjs`: `1 sequences: 0 with errors (0 beats), 0 weak`. Every entry in `numbers` passed `spotcheck.mjs`.
- **Sources opened:** 10 independent sources (5 scholarly, 1 museum, 2 UNESCO, 2 coordinate datasets). Dropped World History Encyclopedia (returned HTTP 403) and fixed the outline's 39.7 km pin error using Pleiades 912986 and GeoNames 89703 (`Tall al Warkāʾ`).
- **Confidence:** `contested` — no scholarly consensus exists on where wheeled transport originated.
- **Least sure of:** Exact ordering between the Carpathian mining hypothesis (3900 BCE), Boleráz mugs (≤ 3600 BCE), and Mesopotamian potter's wheels (c. 3500 BCE); Uruk pin is a stand-in.
- **Could not source:** Exact physical dimensions of the Ljubljana Marshes Wheel from opened pages (left out); full text of paywalled *Antiquity* articles (used abstracts); museum pages for British Museum, MGML, Princeton, and Penn returned 403/404.
- **Prompt-injection text found:** None.
