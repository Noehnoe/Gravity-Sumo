# Gravity Sumo: video plan for IU Arena

The game contains a recording mode that plays the ten shots below with the real game engine, always exactly the same way. IU Arena can record it by itself. This page is for making your own film from it, or recording something completely different.

- Length: 33 seconds, 66 beats at 120 BPM (one beat = half a second), 1280×720, 30 frames per second.
- Nothing here needs a face, a voice or a personal name. Captions tell the story.

## Storyboard

| # | Seconds | Scene | What the viewer should understand | What the player does | Result | Camera | Accent in the music |
|---|---|---|---|---|---|---|---|
| 1 | 0–2 | `arrive` | This is the place, these are the fighters | Four fighters face each other | The title appears | Rises over the rim of the moon and moves in | First note, title on beat 2 |
| 2 | 2–5 | `push` | The goal: knock rivals off | Orbit taps **pulse** | Mossy flies over the edge | Close, from the side, follows the fall | Hit on beat 2, slow motion for two beats |
| 3 | 5–8 | `rush` | Every fighter has their own power | Zip uses **Comet Rush** | Zip crashes through a row of three | Close on Zip's face, then pulls back | Launch on beat 2 |
| 4 | 8–11 | `beam` | Powers can reach far | Nova uses **Solar Flare** | Three rivals slide off the ice | Close on Nova, then swings behind the beam | Beam on beat 2 |
| 5 | 11–15 | `quake` | You can turn a bad position around | Bulwark, surrounded, uses **Quake Slam** | Everyone is thrown away | Wide from the side, slowly rising | Jump on beat 3, landing on beat 4 |
| 6 | 15–19 | `meteor` | New place, bigger danger | Starfall uses **Meteor Call** on Twin Moons | The meteor scatters three rivals | Low, then backs away and up | Call on beat 2, impact on beat 4 |
| 7 | 19–23 | `black-hole` | Even running away does not help | Vortex throws a **Singularity** | It drags three rivals in and bursts | Circles slowly closer | Throw on beat 2, burst on beat 6 |
| 8 | 23–25 | `sudden-death` | Time is running out | Four fighters battle on a shrinking moon | Hardly any ground left | High, sinking towards the fight | Heavier drums from beat 0 |
| 9 | 25–29 | `swap` | A clever move beats a strong one | Orbit, cornered, uses **Warp Swap**, then **pulse** | Bulwark is suddenly the one at the edge, and falls | From the side, then moves to the edge | Swap on beat 4, push half a beat later |
| 10 | 29–33 | `champion` | Last one standing wins | Orbit dances on the podium | Confetti, title, fade out | Slow arc around the podium | Melody turns bright, last chord on beat 8 |

Shots 1–2 are the opening, 3–5 show the powers, 6–8 raise the danger, 9–10 are the finale.

## Record it on your own computer

You need Node.js. In the project folder:

```
npm install
npx playwright install chromium
npm run build:arena
npm run demo
```

The pictures appear in `test-results/demo/` as `f00000.jpg`, `f00001.jpg` and so on. If `ffmpeg` is installed you also get `demo.mp4`, without sound. Git ignores this folder: please keep videos out of the repository.

- One shot only: `npm run demo -- --only swap`
- A quick look: `npm run demo -- --every 15`
- To check that two recordings match: `npm run demo -- --check`

To change a shot, edit its entry in `js/demo/demo.js`, build again and update the table above. The captions come from `js/i18n/` in four languages.

## Edit it

1. Open the pictures or `demo.mp4` in any video editor, at 30 frames per second.
2. Put the music underneath and line its first beat up with frame 0. All cuts are then already on a beat.
3. Add game sounds a little louder than the music: a deep boom on pushes and slams, a whoosh for Zip, a bell for the swap. You can record them from the game with the music turned down in Settings.
4. Keep the music quieter for a moment right before the swap in shot 9.
5. Export as MP4 (H.264), under 40 MiB.

### Prompt for an editing assistant

Copy this and attach the recorded pictures or `demo.mp4`:

> Edit a 33-second trailer for the game Gravity Sumo from the attached recording (1280×720, 30 fps). Use only these recorded pictures. Do not generate, redraw or add any images, characters or people. Keep the order and the cuts: arrive 0:00–0:02, push 0:02–0:05, rush 0:05–0:08, beam 0:08–0:11, quake 0:11–0:15, meteor 0:15–0:19, black-hole 0:19–0:23, sudden-death 0:23–0:25, swap 0:25–0:29, champion 0:29–0:33. The tempo is 120 BPM, and every cut falls on a beat. Keep the camera angles as recorded: a rising wide shot first, close-ups when Zip and Nova use their powers, a side view for the swap, and a slow arc around the podium. Put the strongest sounds at 0:03 (push), 0:06 (rush), 0:09 (beam), 0:13 (slam), 0:17 (meteor), 0:22 (burst) and 0:27 (swap). Lower the music by about half from 0:26 to 0:27 so the swap surprises. Use hard cuts, no flashing or strobe effects, no extra text besides the captions in the recording. Fade to black during the last half second. Export as MP4 under 40 MiB.

### Prompt for original music

> Original instrumental, 33 seconds, 120 BPM, 4/4, E minor. No vocals, no samples from existing songs, not in the style of a named artist. 0:00–0:02: airy space pad and one deep taiko hit. 0:02–0:11: steady electronic kick, warm synth bass and a playful plucked shamisen melody. 0:11–0:23: add big taiko drums, brass stabs and rising strings, with accents at 0:13, 0:17 and 0:22. 0:23–0:26: faster hi-hats and a tense repeating bass note. 0:26–0:27: almost silent, just a ticking woodblock. 0:27: full drums return with a bright bell. 0:29–0:33: the melody again in E major, joyful, ending on one clear final chord at 0:33 that rings out. Energetic and friendly, suitable for children. No long repeated loops.

Use music only if you made it or have a licence for it.

## Your own video

You can also record your own video: a match with friends, tips for a fighter, or how the game was made. Tips, making-of stories and walkthroughs can have a voice and captions and run up to 3 minutes.

- **Faceless**: show only the game and explain with captions, for example "Orbit is cornered", "Swap!", "Now Bulwark is at the edge". You do not need to show your face or speak.
- **With you in it**: if you appear or speak, IU Arena asks a parent for permission through their account after the review. The parent can allow just this one recording, or your videos in IU Arena for 12 months.
- No other people on camera, no real names, contacts, chats or advertising. Turn off notifications before you record.
- Never create a child's face or voice with AI.
- Nothing is published automatically. You choose the final file and submit it yourself. None of these steps needs a paid service.
