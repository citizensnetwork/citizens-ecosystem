# Place pin icons

One icon per place category (`src/lib/categories.ts`), drawn black on cream in the circle of the place's pin, in the category's colour once
the pin is tapped. Each file is `<slug>.svg`. Founder, 2026-12-31.

- **Art:** Generative Icons by LottieFiles (https://generativeicons.com, npm `@lottiefiles/generative-icons` 0.1.2, solid style, light
  motion), MIT: `LICENSE.txt`. The rows marked "ours" were drawn for Connect on the same grid, because the library has none, or its own was
  unclear or hardly moved this small.
- **Credit:** `legal/credits.html`, which the map's credit line links to. Keep both when you add art.
- **Movement:** every `<animate>` waits (`begin="indefinite"`); `MapV2Pins.playIcon` starts them all together, once. The first and the last
  pose are the still icon.
- **Centre:** the `viewBox` puts the middle of the shape in the middle of the circle: halfway between the middle of its box and the middle
  of the smallest circle round it. Its box is about 18 px across when the icon is drawn at 24 px. A browser test measures all of them.
- An icon holds shapes only (no script, link, style or outside file) and one colour, `currentColor`. A test checks it.

| Slug | Icon |
| --- | --- |
| `churches-ministries` | ours, a church |
| `hospitality-cafes` | `coffee-cup` |
| `recreation-sport` | `running` |
| `media-broadcasting` | ours, a radio |
| `retail-shopping` | ours, a bag |
| `health-wellness` | `first-aid-kit` |
| `education-training` | ours, a book |
| `arts-creative` | ours, a palette |
| `christian-businesses` | ours, a shop |
| `safe-spaces` | ours, a shield |
