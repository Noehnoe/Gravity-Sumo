# Gravity Sumo

A 3D party brawler for 2–4 players. Each player uses their own phone or laptop, on the same Wi-Fi.
Knock your friends off a shrinking planet. The last one standing wins the round.

## How to play
1. One person presses **HOST GAME**. A 4-letter room code appears.
2. Everyone else presses **JOIN GAME** and types the code.
3. Pick a fighter, press **READY**, and the host starts the match.
   Empty slots can be filled with bot fighters (Easy / Normal / Hard).
4. Want to play alone? Press **PRACTICE**.
5. **Public games:** the host taps the **🌐 Private / Public** switch in the lobby. Anyone can then press
   **SEARCH FOR GAMES** on the title screen, see the public games (host, arena, players, lobby or match
   running) and join with one tap. The room code still works for friends.

| Action | Keyboard | Gamepad | Phone |
|---|---|---|---|
| Move | WASD / arrows | Left stick | Drag anywhere on the left |
| Pulse: tap to push, hold to pull, release to blast | Space / J | A | PULSE |
| Dash | Shift / K | B | DASH |
| Signature ability | E / Q | X / Y | ★ |
| Aim (face the mouse) | Ctrl (R on a Mac) | | |
| Dances (Disco, Floss, Headspin, Sumo Stomp) | 1–4 | | |

Every keyboard key can be changed in **Settings → Controls** (click a key, press the new one; Esc cancels, Backspace clears). **Aim style** picks *Tap to toggle* or *Hold to aim*.

The arena shrinks during each round. When the timer hits 0:00, it's **sudden death**.

The menus react to the mouse: the view zooms in on the exact spot under the cursor, stars that dodge the cursor and flare into sparkles, northern lights in the sky behind the island that stir around it (click the sky to send a wave of light through them), glittering comets that bend its way, a supernova now and then, a soft pointer glow with a faint trail, and light ripples on the buttons. Battery saver (Graphics: Low) turns all of it off.

## Fighters
All twelve fighters have the same weight, speed and power. What sets them apart is their ability:

| Fighter | Ability |
|---|---|
| **Bulwark** | **Quake Slam**: leap and crash down. The shockwave blasts everyone away. |
| **Zip** | **Comet Rush**: streak forward, smashing through anyone in your path. |
| **Nova** | **Solar Flare**: a long, narrow beam that hurls rivals back. |
| **Vortex** | **Singularity**: a mini black hole that pulls rivals in, then explodes. |
| **Orbit** | **Warp Swap**: charge a half-second warp, then swap places with a nearby rival you are facing. Getting hit cancels it (15 s cooldown). |
| **Flare** | **Static Field**: move faster and zap anyone you touch. |
| **Frostbite** | **Frost Nova**: a burst of frost makes nearby rivals lose their grip and slide helplessly for a moment (9 s cooldown). |
| **Magnus** | **Mag Tether**: lock on to a rival in front of you and yank them right up to you (8 s cooldown; a miss refunds most of it). |
| **Wisp** | **Phase Shift**: turn ghostly for 1.6 s; nothing can push you and you glide through rivals (10 s cooldown). |
| **Starfall** | **Meteor Call**: mark a spot ahead; a second later a meteor slams down and blasts everyone there (9 s cooldown). |
| **Mossy** | **Spore Cloud**: puff out a sticky spore cloud; rivals inside move in slow motion (9 s cooldown). |
| **Ringo** | **Ring Toss**: throw your ring like a boomerang; it knocks rivals on the way out and on the way back (7 s cooldown). |

**Power-ups** spawn during each round: Heavy, Blink, Black Hole, Overcharge and Shield.

## Good to know
- Joining with a room code needs internet for a few seconds. After that, the game runs directly between devices on your Wi-Fi.
- Some school or public networks block device-to-device connections. If joining hangs, try a phone hotspot.
- All graphics and sounds are generated in code. There are no art or audio files to download.
- **Settings → Music** picks the music style, in the menus and in matches: Original, Christmas, Halloween, Easter, Summer, Autumn, Lunar New Year or Arcade. Each style has its own menu theme, its own character-select track, two battle tracks and its own percussion (sleigh bells, a church bell, birdsong, beach shakers and clave, a frame drum, gongs and temple blocks, chiptune noise). **Random** picks a new style every time the music changes scene (title, lobby, a new match) and keeps it for the whole match. The Christmas tracks are arrangements of public-domain carols (Jingle Bells, God Rest Ye Merry Gentlemen, Deck the Halls); every other track was written for the game.
- **Settings → Soundtrack** plays one favourite track everywhere (menus, lobby and matches) and switches to it straight away. Match point, sudden death and podium music still play on top of it. Tracks are grouped by style and named by where they normally play: Menu, Lobby or In-game. Auto plays each screen's and arena's own track in the current style.
- **Event music:** the lobby, match point (someone needs one more round), sudden death and the podium (a victory anthem, or a "next time" theme when someone else wins) each have their own track. When it comes down to two fighters a tension sting plays, and the music goes muffled while the game is paused.
- **Settings → Christmas look** (on by default) puts snow, trees, presents and fairy lights around every arena and snow on the title. It is only decoration: turn it off for the plain space look.
- **Settings → Casual music** is on by default. Turn it off for hype mode: the music (menus and matches) gets a funk groove with syncopated kicks, slap bass, guitar scratches and claps, plus a beat drop at every new section. Flipping the switch builds up and drops into the new style on the next bar.
- **Languages:** English, Russian, Arabic (right to left) and Spanish. Choose one on the title screen, in Settings or in the pause menu; it switches at once. Auto follows the browser, or the site's language on IU Arena.
- To play on your home Wi-Fi, double-click `play-lan.bat` (Windows) or `play-lan.command` (Mac: the first time, right-click it and choose Open, or run `bash play-lan.command` in Terminal), or run `python serve.py` (`python3` on a Mac). It prints the address for other devices (like `http://192.168.x.x:8765`), and the lobby's **Copy invite link** button uses that address automatically. Any other web server works too, but then invite links copied at `localhost` only work on that computer. Opening `index.html` directly from disk does not work.

Built with three.js and PeerJS (MIT licensed, included in `vendor/`).

## IU Arena version

The same game is packaged for [IU Arena](https://iuarena.org) in `arena/` (entry `arena/index.html`).
Gameplay, graphics, fighters, arenas and modes are identical. Only these parts differ:

- **Online play** goes through IU Arena rooms (`IUArena.join` + `IUArena.Peer`) instead of the public
  PeerJS server. The host shares IU's 12-digit room code. Practice against bots works everywhere.
  IU rooms can't be listed, so a **public** game moves into IU's matchmaking pool for this game, and
  **SEARCH FOR GAMES** joins that pool: IU puts the player into a public lobby with space (or says none
  is open). The host can switch to Public only while the lobby is empty, and back to
  Private at any time: everyone inside moves along to the new private room.
- **Settings** are saved to the player's own IU save (`IUArena.storage`) instead of `localStorage`.
- **Player names** are the IU Arena profile names, for you and for everyone in your room. They can't be
  changed in the game (rename your IU profile and start the game again). In the web version you type
  your own name or roll one with 🎲.
- **Packaging:** one bundled `game.js` + `style.css` (no ES modules, workers or network requests).

Rebuild and test before every commit that changes `js/`, `css/`, `index.html`, `vendor/` or `assets/fonts/`:

```
npm install
npm run release      # = npm run build:arena && npm run test:arena
```

A plain push of changed sources **without** rebuilding leaves IU Arena on the old build;
`npm run test:arena` fails with "arena/ is stale" when that happens.

Run only part of the tests with `node tools/test-arena.mjs --only "names|languages"`. `npm run demo`
records the clips described in [IU-VIDEO.md](IU-VIDEO.md); the videos stay outside Git.

## Replays

The last seconds of every round are always recorded. After a round (or on the results screen) press **SAVE REPLAY**; saved clips are under **REPLAYS** on the title screen, where everyone has one vote per clip and the most votes is always on top. There is no central server: clips and votes are stored on each device and swapped with the people you share a room with (on IU Arena also with everyone who has the Replays screen open at the same time), so the list grows as you play with others. Votes are friendly, not secured against cheating.
