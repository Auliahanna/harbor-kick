# Harbor Kick — Street Soccer

An original top-down 2D soccer game for desktop Chrome, built with vanilla
JavaScript and a canvas — no libraries, no network requests, all files local
under `game/`.

**Harbor Blues** (blue, you) take on the **Crimson Rovers** (red, AI) in a
90-second derby under the harbor lights. Five players a side, a striped pitch
with marked penalty boxes, a live scoreboard and match clock, goal
celebrations with a jumping crowd and confetti, and a full-time screen.

## How to play

- **Move** — WASD or arrow keys. You always control the Blue player nearest
  the ball (white ring); control switches automatically when the ball
  changes feet.
- **Shoot** — Space. Aim is toward the Rovers' goal; shots rise off the turf
  and leave a motion trail. Shooting costs a little stamina.
- **Pass** — Click anywhere on the pitch: the ball is passed toward the click
  and control switches to the Blue player nearest that spot.
- **Sprint** — Hold Shift while moving. Sprinting drains stamina (shown as a
  yellow bar above your player); it refills when you ease off. Below 15
  stamina your player slows down.
- **Restart** — R, or the buttons on the title and full-time screens.

## The match

- 90 seconds on the clock, counting down. First to the final whistle wins;
  a level score is a shared honour.
- The Rovers' AI chases the ball, presses your carrier, lays the ball off to
  a forward in space when pressed, and shoots inside 280 pixels of your goal.
  Your Blue teammates press the carrier, make supporting runs, and your
  keeper rushes loose balls rolling at goal.
- After a goal the scorer is announced, the crowd jumps, confetti falls and
  play restarts from kick-off.

## Screenshot scenes

Open `game/index.html` with one of these queries for a fixed, deterministic
scene (the clock and play are frozen so the shot is stable):

| Scene | URL | What it shows |
| --- | --- | --- |
| Cover / mid-play | `?scene=play` | Blues building an attack on the Rovers' box, 0–0, 00:47 left |
| Goal | `?scene=goal` | Ball in the Rovers' net, GOAL! banner, confetti, 1–0 |
| Title | `?scene=title` | Title screen over the kick-off formation |
| Full time | `?scene=end` | Full-time screen, Harbor Blues 2–1 Crimson Rovers |

The parent screenshot list is in `shots.json` (cover first: `1-play.jpg`).

## Files

- `game/index.html` — page, scoreboard, overlays (title / goal / full time)
- `game/style.css` — night-match styling
- `game/game.js` — the whole game: pitch, players, ball physics, AI,
  stamina, crowd, particles, scenes
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library
- `shots.json` — the four screenshot scenes, in cover order

## Running it

Serve `game/` with any static HTTP server (for example `node serve.ts`
from the kit, or `python3 -m http.server` inside `game/`) and open it in
desktop Chrome. To hand it in locally:
`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.
