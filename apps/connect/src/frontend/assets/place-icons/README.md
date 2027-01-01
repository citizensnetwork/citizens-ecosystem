# Place pin icons

One icon per place category (`src/lib/categories.ts`), a black line on cream in the circle of the place's pin, in the category's colour once
the pin is tapped. Each file is `<slug>.svg`. Founder, 2026-12-31: "animate icons, with ... church icon copied from Phosphor without the grey".

- **Art:** AnimateIcons (https://animateicons.in, npm `@animateicons/react` 0.13.1), MIT, on Lucide's shapes, ISC. The church is Phosphor
  Icons' (https://phosphoricons.com, npm `@phosphor-icons/core` 2.1.1, regular), MIT. All notices are in `LICENSE.txt`.
- **Credit:** `legal/credits.html`, which the map's credit line links to. Keep both when you add art.
- **Movement:** ours (founder: "a little more movement/ character"), written as `<animate>` so no library loads. Every `<animate>` waits
  (`begin="indefinite"`); `MapV2Pins.playIcon` starts them all together, once: when the pin is tapped, then every 6 s while it is chosen (`MapV2Pins.moveChosen`; a longer movement
  finishes first). It lasts under 7 s and the icon ends exactly as it began.
- **Size:** every icon is drawn at one scale, so the lines are all 1.6 px. A 24-unit icon is 19 px across; the church's line is thickened to match.
- **Centre:** the `viewBox` puts the middle of the shape in the middle of the circle: halfway between the middle of its box and the middle
  of the smallest circle round it. A browser test measures all of them.
- An icon holds shapes only (no script, link, style or outside file) and one colour, `currentColor`. What leaves through the ring is cut off by a
  clip, found by id, so the pin gives each copy ids of its own. A test checks it.

| Slug | Icon | Movement |
| --- | --- | --- |
| `churches-ministries` | Phosphor `church` | sun rays pop out from behind it |
| `hospitality-cafes` | AnimateIcons `coffee` | it slides out through the ring with the coffee piling up behind, slides back, tips and sloshes, and a drop jumps out and in |
| `recreation-sport` | AnimateIcons `footprints` | four quick steps forward: each old print goes back and a new one lands in front |
| `media-broadcasting` | AnimateIcons `radio` | one smooth pulse from the dot to the outer waves, twice |
| `retail-shopping` | AnimateIcons `shopping-bag` | both handles are lifted to one grip, it swings from there and is put down |
| `health-wellness` | AnimateIcons `stethoscope` | a swell of water runs up the tube to the ears and back |
| `education-training` | AnimateIcons `book-open` | it shuts, opens, three pages go by and it stops on the last |
| `arts-creative` | AnimateIcons `palette` | four even beats: each dab moves on one place, the last is tossed back to the first |
| `christian-businesses` | AnimateIcons `store` | it pops open, folds down into a stack and builds back up |
| `safe-spaces` | AnimateIcons `heart` | water rises in it for 5 s, rocking; at the top of a heartbeat it all splashes out at once and the empty heart bounces to rest |
