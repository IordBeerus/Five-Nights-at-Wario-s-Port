# Five Nights at Wario's: browser port

Converts the PC version of **Five Nights at Wario's** (v3.0, by WwwWario) into a single HTML file that plays in your browser. It isn't a remake: a small JavaScript engine runs the original game's own events, timers and enemy logic.

![Title screen](docs/images/title.jpg)

> **The game itself isn't in this repo.** Its art, sound and design belong to WwwWario. You bring your own copy, which is a free download, and the converter does the rest. This is an unofficial fan project, not affiliated with WwwWario, Scott Cawthon or Nintendo.

## Screenshots

| | |
|---|---|
| ![The office](docs/images/office.jpg) The office | ![A camera view with the map](docs/images/camera.jpg) Cameras and map |
| ![The left door closed](docs/images/door.jpg) Left door closed | ![Luigi at the lit window](docs/images/window.jpg) Someone at the window |
| ![Custom night menu](docs/images/custom-night.jpg) Custom night | |

## Get it running

You need [Python 3](https://www.python.org/downloads/).

1. Download the PC game from its [Game Jolt page](https://gamejolt.com/games/five-nights-at-wario-s/44054).
2. Download this repo (**Code > Download ZIP**), unzip it and open a terminal in that folder.
3. Run:

   ```
   pip install -r requirements.txt
   python convert.py path/to/five-nights-at-wario-s.zip
   ```

4. Open the new `FiveNightsAtWarios.html` and click **Play**.

Converting takes about a minute. The result is one file of about 32 MB that works offline, with no server.

## How to play

Survive from 12 AM to 6 AM. A night lasts about six minutes once the phone call is over or skipped.

### Controls

| Input | What it does |
|---|---|
| Move the mouse left or right | Look around the office |
| Click the red button by a door | Close or open that door |
| Click the light switch | Turn that light on or off |
| Click the arrows at the bottom | Raise or lower the cameras |
| Click a CAM button | Switch camera |
| Click **Skip Call** | Skip the phone call (appears after 15 seconds) |
| `1` / `2` | Fullscreen / window |
| `Enter` | Skip the intro, leave Game Over and ending screens |
| `Esc` | Quit |

On a touch screen, tap instead of clicking and tap a side of the office to look that way. A **Continue** button replaces `Enter`.

### Who to watch for

| Character | Usual route | How to stop them |
|---|---|---|
| Wario | CAM 4 > 3 > 2 > 1 > left door | Close the left door |
| Waluigi | CAM 4 > 5 > 6 > 1 > left door | Close the left door |
| Luigi (from Night 2) | CAM 7 > 8 > 9 > right side | Close the right door |
| Peach (from Night 3) | CAM 7 > 5 > 9 > right side | Close the right door |
| Mario (from Night 4) | Appears inside your office | Raise the cameras quickly |

They can also step backwards, so check again before you relax. CAM 6 is audio only.

### Power

You start each night with 200 power. At zero, the doors stop working and Wario comes for you.

| In use | Power drain |
|---|---|
| Nothing | 1 every 4 seconds |
| One door, or the cameras | 2 every 4 seconds |
| Two of those | 2 every 3 seconds |
| Any light, or three or more of those | 1 every 0.8 seconds |

### Tips

- Lights cost the most by far. Flick one on, look, and turn it off.
- Open a door again as soon as the visitor has left.
- Lower the cameras when you aren't using them.
- Beat Night 5 to reach Night 6, and beat Night 6 to unlock Custom Night, where you set each character from 0 to 20.

## Saves

Progress saves in your browser. If you move or rename the HTML file, the browser may treat it as a new game.

To bring over PC progress, use **Load a save file from the PC version** on the start screen. It also accepts a Five Nights at Wario's 4 save, which unlocks a secret.

## What's been tested

- **Chromium:** nights 1 to 6, a 20/20/20/20/20 custom night, every ending, all jumpscares, saves and simulated touch.
- **Safari's engine (WebKitGTK):** runs at full speed, but sound hasn't been checked.
- **Not tested:** Firefox and real phones.

## How it works

| File | Job |
|---|---|
| `convert.py` | Runs the whole conversion |
| `tools/extract.py` | Reads the Clickteam Fusion 2.5 data inside the exe |
| `tools/pack.py` | Converts images and packs everything into one HTML file |
| `src/runtime.js` | The engine: events, animation, movement, sound, saves, drawing |
| `src/shell.html` | The page and start screen |

The engine only supports the Fusion features this game uses, so other Fusion games won't work without changes.

## Credits

- **Game:** WwwWario. Title artwork by Battitude. Based on Five Nights at Freddy's by Scott Cawthon.
- **File format reference:** [CTFAK 2.0](https://github.com/CTFAK/CTFAK2.0). Engine behaviour was checked against [Anaconda](https://github.com/Matt-Esch/anaconda) and Chowdren.

The code in this repo is under the [AGPL-3.0](LICENSE), the same licence as CTFAK 2.0. That covers the code only, not the game or the screenshots.
