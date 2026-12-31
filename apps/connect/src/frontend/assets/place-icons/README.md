# Place pin icons

One icon per place category (`src/lib/categories.ts`), a black line on cream in the circle of the place's pin, in the category's colour once
the pin is tapped. Each file is `<slug>.svg`. Founder, 2026-12-31: "animate icons, with ... church icon copied from Phosphor without the grey".

- **Art:** AnimateIcons (https://animateicons.in, npm `@animateicons/react` 0.13.1), MIT, on Lucide's shapes, ISC. The church is Phosphor
  Icons' (https://phosphoricons.com, npm `@phosphor-icons/core` 2.1.1, regular), MIT. All notices are in `LICENSE.txt`.
- **Credit:** `legal/credits.html`, which the map's credit line links to. Keep both when you add art.
- **Movement:** AnimateIcons' own keyframes, times and easing, written as `<animate>` so no library loads. The church's rays are ours (founder: "sunshine ... rays popping from back to front").
  Every `<animate>` waits (`begin="indefinite"`); `MapV2Pins.playIcon` starts them all together, once, and the icon ends as it began.
- **Size:** every icon is drawn at one scale, so the lines are all 1.6 px. A 24-unit icon is 19 px across; the church's line is thickened to match.
- **Centre:** the `viewBox` puts the middle of the shape in the middle of the circle: halfway between the middle of its box and the middle
  of the smallest circle round it. A browser test measures all of them.
- An icon holds shapes only (no script, link, style, id or outside file) and one colour, `currentColor`. A test checks it.

| Slug | Icon |
| --- | --- |
| `churches-ministries` | Phosphor `church` |
| `hospitality-cafes` | AnimateIcons `coffee` |
| `recreation-sport` | AnimateIcons `footprints` |
| `media-broadcasting` | AnimateIcons `radio` |
| `retail-shopping` | AnimateIcons `shopping-bag` |
| `health-wellness` | AnimateIcons `stethoscope` |
| `education-training` | AnimateIcons `book-open` |
| `arts-creative` | AnimateIcons `palette` |
| `christian-businesses` | AnimateIcons `store` |
| `safe-spaces` | AnimateIcons `heart` |
