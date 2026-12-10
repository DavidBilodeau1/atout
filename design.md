# Design — Atout

The locked design system of the app. Every screen follows it; extend this file
when the system needs to grow, never override it on one screen.

Two rooms share one system:

- **Day**: every menu (home, profile, settings, join, rules, the lobby, the
  waiting and error screens) and, by default, the game table. Cream paper, the
  game's four colours, solid "token" surfaces.
- **Night**: the game table when the player picks *Thème de jeu → Sombre* in the
  settings. Ink-teal room, lamp-lit green baize, ivory cards. The menus never
  go dark.

The code picks the room with `<Surface mode="day|night">` (`src/theme/surface.tsx`);
the room screen wraps the table in the mode from `settings.tableTheme`.
Components read `usePalette()` (and `usePalette().table` for the table) and
never hard-code a room's colours.

## Genre
Playful, the restrained end: friendly, tactile, never childish.

## Theme — custom "Salon de jour"
Anchored on the game's own colour vocabulary (the ×2, Retourne 3, Gel and
Seconde chance cards), on cream paper with the table's ink as text colour.

| Token      | OKLCH                  | Hex       | Role |
| ---------- | ---------------------- | --------- | ---- |
| paper      | oklch(96.5% 0.022 88)  | `#FAF3E3` | Day background |
| well       | oklch(92.5% 0.026 86)  | `#EEE5D3` | Insets: inputs, segmented tracks |
| raised     | oklch(98.8% 0.010 90)  | `#FEFBF4` | Cards and buttons lying on the paper |
| rule       | oklch(85% 0.028 82)    | `#D7CCBA` | Borders, separators |
| lip        | oklch(80% 0.032 80)    | `#C9BCA7` | Hard shadow under raised surfaces |
| ink        | oklch(25% 0.035 225)   | `#0C252E` | Text (14.4:1 on paper), selection |
| ink-2      | oklch(43% 0.032 225)   | `#3D545D` | Secondary text (7.3:1) |
| ink-3      | oklch(53% 0.028 225)   | `#5B7078` | Faint text (4.7:1) |
| gold       | oklch(84% 0.160 82)    | `#FEBF32` | Primary action |
| sky        | oklch(80% 0.110 222)   | `#62CEF0` | Joining, links, information |
| mint       | oklch(84% 0.125 162)   | `#77E4B2` | Solo, ready, "on" |
| coral      | oklch(70% 0.180 34)    | `#F96C4D` | Danger, errors |

Each colour has a darker **lip** (its hard shadow) and an **ink** (its text on
paper, ≥ 5:1): gold `#C97F14` / `#965800`, sky `#0C8BBB` / `#006599`,
mint `#29A077` / `#006F53`, coral `#B2392B` / `#B6341F`.

### Colour rules
1. Each colour owns a role and follows the player through the flow:
   *Online* (quick match) is gold and so is *Start* in an online lobby;
   *Create* (a private table) is the ink-on-paper secondary next to it; *Join*
   is sky on the home screen and on the code screen; *Play solo* is mint and so
   is *Start* in the solo lobby. In a public lobby, the bot countdown is a sky
   notice and "table complete" a mint one.
2. One filled colour button per screen area. Everything else is ink on paper.
3. Selection (segmented control, chosen avatar) is **ink**, not a colour.
4. No gradients on day surfaces, no gradient text, no glow.

## Typography
- **Titles**: Bricolage Grotesque 700 / 800, tracking −0.5 to −1. Upright.
- **Text**: Geist 400 / 500 / 600.
- **Outlier**: Fraunces 700 / 900 for the wordmark, the card faces, scores
  and room codes (the "printed on cards" voice). Nowhere else.
- All fonts ship inside the app: nothing is downloaded at runtime.
- No uppercase eyebrows above sections; section titles are sentence case.

## Shape
- Radius: cards 16, buttons 14, inputs 12, chips 999.
- **Tokens, not glass.** Raised surfaces are opaque with a 1.5 pt rule border
  and a hard 4 pt lip underneath (no blur). Buttons press *into* their lip.
- No card inside a card. Groups sit on the paper, separated by rules.

## Spacing
4-pt scale from `src/theme/tokens.ts` (`space.xs` … `space.xxxl`). Screens use
the named steps, never raw numbers.

## Motion
- Press: the face moves down into its lip in 90 ms, back in 140 ms. No bounce
  on UI state.
- Screens: fade, plus one entrance on the home screen (the card fan).
- Reduced motion: entrances become plain fades.

## Microinteractions
- Haptic tap on every press, error buzz on failures.
- Silent success: no celebration toasts outside the game.

## CTA voice
- Primary: filled colour (role colour), ink label, icon first, 58 pt tall.
- Secondary: raised paper, ink label, rule border, same lip.
- Ghost: ink-2 label, no surface.

## The table, by day
Same layout as at night, dressed in the day system:

- **Felt**: a flat bright baize `#4FBF93` with a hard 5 px lip `#2E9A73` and a
  cream line printed along its edge. No lamp gradient by day.
- **Seats** and your own area: raised cream with a rule border and a lip. The
  seat whose turn it is turns gold-tinted (`#FFF1CC`) with a gold lip; a frozen
  seat turns sky-tinted (`#DFF4FB`) with a sky lip.
- **Messages on the felt** (whose turn, Freeze, Flip Three…) sit in tickets:
  filled with the event's colour, ink text, a lip. Turn of another player: a
  cream ticket.
- **States** (Stayed, Frozen, Bust, 7): filled chips and badges in the state's
  colour; the rubber stamps print in the colour's ink on cream.
- A busted player's cards are washed pale, not darkened.

Each role colour has a pale **tint** for states on a surface: gold `#FFF1CC`,
sky `#DFF4FB`, mint `#DDF6E9`, coral `#FDE4DC`.

## Special cards and hints
Special cards keep their classic corners; a coloured **emblem** replaces the
centre. The colour says what the card does, the same in every game:

| Colour | Meaning | Quitte ou Double | L'Escalier |
|---|---|---|---|
| sky | stops someone | Dame · Gel | — |
| gold | gives or doubles | Joker · ×2 | Roi, Joker · Libre (star) |
| coral | hurts | Valet · Retourne 3 | — |
| mint | saves or frees | Roi · Seconde chance | — |

A game can change how its cards are drawn (`cardStyle` on its GameUI, provided
around its table, rules and home-screen fan):

- **Dernière carte** shows suits as **colours**, without their symbols:
  hearts red `#C23B26`, diamonds blue `#1D62B4`, clubs green `#17803F`, spades
  ink. Number cards show 2–10 in their colour. Passe (Valet), Demi-tour (Dame)
  and +2 (Roi) show only their emblem, in their colour; Change de couleur (As)
  and +4 (Joker) carry a disc in the four colours, in quarters (`QuadDisc`),
  with "+4" in an ivory centre. The player picks a colour, not a suit.
- **Quitte ou Double** has no suits either: number cards show their value,
  1 to 10, each in its own colour round the wheel (1 violet `#6D4BB0`, 2 blue
  `#1D62B4`, 3 teal `#0F7F94`, 4 green `#1F8556`, 5 olive `#5E7A12`, 6 amber
  `#9A6A00`, 7 orange `#B8561A`, 8 red `#C2412D`, 9 raspberry `#B0305E`, 10
  plum `#86307F`), so a duplicate shows at a glance. Special cards have no
  corners: their emblem alone, bigger.
- **L'Escalier** has no suits: each card shows its number, 1 to 12, upright in
  both corners and big on a soft band of its colour (1–4 blue `#1D6FA3`, 5–8
  green `#1F8556`, 9–12 coral `#C2412D`). Wild cards show the gold star.
- **La Grande Route** has its own deck: no corners, no suits. Each card is an
  illustration (react-native-svg, drawn as data in `grande-route/art.ts`) in a
  frame of its type's colour, its name underneath: distances **blue**
  `#1D62B4` (animals, slow to fast: turtle 25, hen 50, cat 75, deer 100, falcon
  200, the number big in the card's display face), hazards **coral** `#C2412D`,
  remedies **green** `#1F8556`, safeties **gold** `#8A5E00` on a gold radial
  glow with a double frame. Small cards (a seat, a pile) keep the picture and
  the number, and drop the name. Safeties on a road are round gold badges;
  one laid by a counter-attack turns sideways. Tapping a card in hand opens a
  tip under it (a chip of its type's colour, its name, what it does, then what
  to tap next or, in coral, why it won't play). Where it can go pulses: your
  road in gold, an opponent's seat in coral, the discard pile in white. A
  safety or a counter-attack shows big in the middle on slowly turning gold
  rays; an attack shows smaller, coral, with "who → whom".
- **Rami Mission** keeps the classic deck; 2s carry the gold *Libre* star like
  the jokers. A mission is written as chips: sky (a set, stacked-cards glyph)
  and mint (a run, chevron glyph); its full card draws each requirement with
  dashed outline cards (a run's outlines climb like stairs). A wild card in a
  laid meld shows the rank it stands for in a small gold pill under it.

The home screen shows a game's emblems as overlapping filled **tokens**. Paquet
voleur has no special cards: its tokens say *take* (mint) and *steal* (coral).

The home screen itself has four full-width buttons stacked under the wordmark
(no tagline), each in its role colour: **En ligne** gold, **Créer** cream
(secondary), **Rejoindre** sky, **Jouer solo** mint. The fan above them shows one card from three games (the
Grande Route emergency vehicle stands in the middle). "En ligne", "Créer" and
"Jouer solo" open the **game picker**: a chip in the mode's colour at the top,
then one raised cream card per game (name, tokens, tagline, players, a Rules
link and a chevron); the whole card is the button. Online, a gold **Partie
rapide** card (bolt in a ring, "any game") comes first.

On the felt, hints ring cards in **gold** (a move that takes or builds) or
**coral** (a steal); mint disappears on the green baize, so it is kept for
surfaces off the felt (discard targets in your own area).

## Night (the dark table)
Unchanged from the original game: `color.night` room, lamp-lit baize, ivory
cards, gold for the current turn, coral for busts, frost for Freeze, mint for
Second Chance, outline chips. Buttons use the same flat-with-lip shape in night
colours.
