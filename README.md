# Neon Rift Arena

Neon Rift Arena is a browser-based first-person shooter prototype set inside a glowing square rave arena. The player faces escalating rounds of AI-controlled bots, using the arrow keys to move and turn, and the space bar to fire.

The project is built as a lightweight static site with plain HTML, CSS, and JavaScript. There is no build step or framework dependency, so it can be opened directly in a browser or served from a simple local static server.

## Features

- Square arena layout with immediate face-to-face combat at round start
- Fullscreen game start flow with difficulty selection overlay
- First-person raycast-style rendering on an HTML canvas
- Round-based survival mode with increasing enemy count
- Difficulty levels from `1` to `5`
- Enemy fire lock for the first `3` seconds of each new round
- Visible projectile effects for both player and enemy shots
- In-canvas HUD with player health, target health, weapon cooldown, round, bot count, difficulty, active effects, and auto-heal progress
- Health restoration between rounds
- Full auto-heal if the player avoids damage for about `1.8` seconds
- Arena power-ups with timed effects:
  - `Rapid Fire`
  - `Prism Shield`
  - `Surge Drive`

## Controls

- `Arrow Up`: Move forward
- `Arrow Down`: Move backward
- `Arrow Left`: Turn left
- `Arrow Right`: Turn right
- `Space`: Shoot

## How To Run

Open `index.html` directly in a browser:

```powershell
start index.html
```

Or run a local static server:

```powershell
python -m http.server 8000
```

Then open:

```text
http://localhost:8000
```

## Project Structure

- `index.html`: Page structure, canvas container, overlays, and game entry UI
- `styles.css`: Visual design, layout, fullscreen behavior, and overlay styling
- `app.js`: Core game logic, rendering, enemy AI, rounds, healing, HUD, and power-ups

## Gameplay Summary

The player begins each run in a square arena facing the first bot immediately. Clearing a round starts the next wave instantly, increases the number of enemies, restores the player's health, and briefly shows the new round banner near the top of the screen. Enemies can move right away but cannot shoot for the first three seconds of a fresh round.

Power-ups add variation to each run. Some are seeded into new rounds, while others can drop from defeated enemies. Combined with out-of-combat healing, this creates a faster arcade-style loop instead of a purely attrition-based survival mode.

## Future Improvements

- Add strafe movement and mouse-look support
- Introduce distinct enemy classes with different attack patterns
- Expand the power-up system with stacking or combo effects
- Add sound effects, music, and hit feedback
- Track score, survival time, and highest round reached
- Create multiple arena themes or layouts
- Add a proper weapon model and richer projectile effects

## Notes

- Fullscreen behavior depends on browser permission and usually requires the user to click `Start Game`
- The game is currently implemented as a single-player browser prototype with one arena and local AI only
