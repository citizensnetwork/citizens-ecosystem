# Tenant style guide: plan

Status: plan for the founder's yes (INNOV-05, QA of 2026-11-28). No engine code until the composition plan's tenant step
(C4, `docs/engine/COMPOSITION_LAYOUT_PLAN.md`, PR #390).
Prototype: the "Tenant Style Tuner" page the founder has (an Artifact; nothing in it is saved).

## 1. What the founder decided (2026-11-28)

1. **Tenants only.** Citizens keeps its own look in code; this tool is for engine tenants. Its
   answers on fonts, scheduling and payment are in section 7.
2. **Everything that can be chosen, levelled, added or taken away**, kept to a bounded set: colours, fonts, sizes and
   shapes, the logo, and more. A style guide with options, not a page builder.
3. **Its form follows the founder's "Connect Panel Shapes" study:** a pinned phone and desktop preview on top that
   responds live, with adjustment rows below.
4. **It sits beside the composition plan, not inside it,** so #390 keeps its focus. The composition plan decides
   _what is on screen and in which order_; this plan decides _how it looks_.

## 2. What a tenant can change

Every value is a **named token from a fixed list or a bounded range**. A tenant never writes CSS, never uploads a
font, and never sets a value outside its range. That is what keeps one tenant from breaking its own app, or anyone
else's, and keeps the accessible defaults.

| Group                 | Choices                                                                                                                                                                                                                | Bounds                                                                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Brand                 | App name; logo (PNG, JPG or WebP) or initials; logo shape (circle, rounded, square, no badge); name beside the logo                                                                                                    | Name ≤ 28 characters; logo ≤ 512 KB, re-encoded on upload; **no SVG** (it can carry scripts)                                                    |
| Colour                | Brand colour; how much of it shows (quiet, balanced, bold); background tone (warm, neutral, cool); category colours (muted, vivid, one colour)                                                                         | Any brand colour, but publishing waits for the contrast check (section 3); light and dark are both derived                                      |
| Type                  | Heading font, body font (a curated, self-hosted list of 30 families); text size (compact, regular, large); heading weight; heading spacing; a brand-coloured stop after page titles                                    | Fonts from the list of 30 only; weight 500 to 800 in steps of 50; text size never below the 12 px floor                                         |
| Shape                 | Card shape (even, leaf, rounded top, capsule) and card corners; buttons (pill, rounded, square); photos (circle, rounded, square); map pins (dot, badge, square)                                                       | Card corners 0 to 32 px in steps of 2; a capsule card stays readable (its padding grows with its corners)                                       |
| Surfaces              | Panel shape (even, leaf, rounded top, capsule) and panel corners, set apart from card corners; panel opacity; blur behind floating panels; category wash on cards; shadow (none, soft, lifted); edges (none, hairline) | Panel corners 0 to 40 px; Opacity 70 to 100 %; blur 0 to 24 px; wash 0 to 30 %                                                                  |
| Layout and navigation | Spacing (compact, comfortable, roomy); nav labels (icons and words, icons only); nav items on or off, in order, one or more outside links; Explore views on or off                                                     | Nav holds 1 to 5 items; at least one Explore view stays on; an outside link must be `https://` on an allowed list (composition plan decision 4) |
| Map                   | Map look (standard, muted, night)                                                                                                                                                                                      | One of three engine styles                                                                                                                      |

The prototype shows each of these working on both screens. Things deliberately **not** offered: free CSS, custom
font uploads, per-screen colour overrides, animation timing, and anything that changes how the map or a listing
behaves (that is the composition plan's job, or not a tenant's to change).

## 3. Readability is checked, not hoped for

- **Contrast gate.** Before a look can be published, every text pair is measured (WCAG 2 contrast) in light and dark:
  button text on the brand colour, body text, grey text, and the brand colour on panels when it is used for headings
  or the nav. Text needs 4.5:1, large and non-text marks 3:1. A failing look stays a draft. The tool offers one fix
  ("darken the brand colour until it passes"); the tenant can also pick another colour.
- **Text on the brand colour** is chosen automatically (dark or light, whichever reads better).
- **The 12 px text floor** and the 44 px tap targets are not tokens: no choice can lower them.
- **Reduced motion and reduced transparency** keep working: blur and see-through panels fall back to solid ones.

## 4. How it is stored and served

- **Tokens, not stylesheets.** A look is a small JSON object of named values (the prototype's "tokens" box shows
  one). It lives in the control plane beside the tenant's other configuration versions (ENGINE_PLAN §3.3), as a
  **draft** and a **published** version, with who changed it and when.
- **Validated on the server.** The save endpoint checks every key against the allowed list and every value against
  its range or options, re-runs the contrast gate, and refuses anything else. The browser's checks are a courtesy;
  the server's are the rule.
- **Served as CSS variables.** At build or first request the published tokens become one small block of CSS custom
  properties on the tenant's app. Components already read tokens (Connect's `map-v2.css` token blocks), so a tenant
  look is a token swap, not a second stylesheet.
- **Logos** are re-encoded server-side to WebP at fixed sizes (the crown spot, the boot screen, the home-screen
  icon), with their metadata stripped, and served from the tenant's own storage.
- **Fonts** are self-hosted from the curated list (the same way Connect self-hosts its fonts since F1), so the strict
  CSP (`font-src 'self'`) stays.

## 5. Who can do what

- **Tenant owner:** edits the draft, previews it, publishes it. (Composition plan decision 3: only tenant owners
  configure what their audience sees.)
- **Superuser (the engine owner):** can view any tenant's look and roll a tenant back to an earlier version; never
  edits a tenant's look silently.
- **Nobody else.** A tenant's look never affects another tenant or Citizens. Each tenant's tokens are read only by
  that tenant's app.

## 6. Order of work (after C4)

| Step | What                                                                                                        | Done when                                                                           |
| ---- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| S1   | Token schema and validator (shared by the tool and the server), with the contrast gate                      | Unit tests cover every bound and every contrast pair, in light and dark             |
| S2   | The tuner page in the tenant console: the pinned phone and desktop preview, the groups above, presets, undo | It edits a draft; e2e at 320, 390, 768 and 1440 px; keyboard and screen reader pass |
| S3   | Save, publish, roll back (control plane), with an audit line per change                                     | A failing look cannot be published; a rollback restores the exact earlier tokens    |
| S4   | Logo upload and re-encoding; the 30 curated fonts self-hosted; scheduled looks                              | No SVG accepted; files re-encoded; CSP unchanged                                    |
| S5   | The tenant app reads its published tokens                                                                   | Changing a token changes the live tenant app and nothing else; Citizens untouched   |

## 7. The founder's answers (2026-11-28)

- **Fonts:** a curated list of **30** self-hosted families (sans, serif, rounded, display and a
  few hand-drawn), chosen for readability, language coverage and licences that allow apps. The
  prototype shows nine; S4 fills the list.
- **Scheduled looks: yes.** A tenant can schedule a published look to start (and optionally end) on
  a date, for a season or a campaign; when it ends, the previous look returns. Scheduled looks pass
  the same contrast gate as any other, and the Superuser sees what is scheduled.
- **Paid:** the whole re-styling is a **paid add-on** (the founder's preference). Every plan keeps
  its app name, its logo and the engine's default look; the add-on unlocks everything else in
  section 2, scheduled looks included. The composition plan's bigger moves (changing the
  navigation method, moving sections around) sit in the same add-on. The control plane's
  entitlements (composition plan C5) enforce it, so a cheaper plan cannot reach a paid choice even
  by editing its configuration.

## 8. Two parts of one system

This plan is **not** in place of the composition plan
([`COMPOSITION_LAYOUT_PLAN.md`](./COMPOSITION_LAYOUT_PLAN.md), PR #390). Composition places and
personalises the blocks (which sections, in which order, which navigation method); the style guide
decides how they look. Both are needed, both read the same tenant configuration, and a later system
design page may present them as one tool with two tabs (Layout, Look) over the same live preview.
