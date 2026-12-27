# AGENTS.md

Notes for coding agents working on this repo. Read [README.md](README.md) first for what the demo is.

## Setup

- There is no build step, no package.json and nothing to install. Plain HTML, CSS and ES modules. Lenis is vendored (`js/lenis.min.js`, `css/lenis.css`, both unchanged) and loaded as a classic script, so `Lenis` is a global.
- Serve the root with any static server (`python3 -m http.server`). ES modules don't load from `file://`.
- There are no automated tests. Check a change in a browser: hover the icon, pull it down slowly and quickly, let go near the top and further down, push it back up, scroll with the blind open, scroll on after the end of the page, and look at the console.

## Map

| Path | What it is |
| --- | --- |
| `index.html` | The portfolio (`.page`) with the links at the top (`.frame`), the window behind it (`.view`) and the location icon (`.pull`). |
| `css/base.css` | All styles. Spacing comes from the scale at the top (13, 21, 34, 55, 89, 144). |
| `js/index.js` | Start-up, the frame loop, the clock in Kyoto, and the swap between the page and the blind. |
| `js/Pull.js` | The icon as a handle: hover, drag on the y axis, keyboard. Holds `open`, from 0 to 1, and splits it into `turn` and `lift`. |
| `js/Blind.js` | Cuts an element into slats, turns them and lifts them. |
| `js/Dip.js` | The bend at the top: cuts every text and picture into thin slices and lays them on a curve in depth, behind the links. |
| `js/Moment.js` | The date and the clock in Kyoto, and the menu under them with other moments. Those are in `index.html`, with their weather (`data-at`, `data-weather`). |
| `js/daylight.js` | Positions of the sun and the moon, and the colours of the light for them and the weather. |
| `js/weather.js` | The current weather from the Japan Meteorological Agency as amounts from 0 to 1, and presets (`KINDS`). |
| `js/street/Street.js` | The WebGL2 engine of the view. `VIEW` has the camera, `values()` the light levels by the hour. |
| `js/street/shaders.js` | The GLSL. |
| `js/street/town.js` | The street, built from boxes, roofs and tubes. All of it is made up. |
| `js/street/season.js` | What the calendar puts into the street: the dates (`seasonOf()`), the trees, the July festival, New Year. |
| `js/street/Mesh.js` | What the street is built with, and the lists of materials (`MAT`) and lamps (`LAMP`). |
| `js/street/figure.js` | The one body everybody shares. Joints and parts are numbers that `peopleVertex` reads. |
| `js/street/People.js` | Who is in the street, where, in what clothes, by the hour, the season and the weather. |
| `js/street/matrix.js`, `js/street/gl.js` | Matrices and WebGL helpers. |
| `img/` | The six works, as SVG. |

## How it works

- While the blind is shut, only `.page` is there: links work and text can be selected. When the cord moves, `Blind.build()` clones the page once per slat, each clone shifted so that its slat shows its own strip, and `.view` takes the page's place. The page keeps its height, so it still scrolls, and `Blind.scroll()` moves the strips along. The clones are `inert` and lose their ids.
- The first part of the pull (`turning`) turns the slats flat. The rest, down to the bottom of the window, lifts the blind: the lowest slat goes up and collects the others until they are all out at the top. The blind never rests half way: let go after half the way that turns the slats (`ENOUGH`), it goes on to the other end by itself, otherwise back. While it's open, a click, Escape or `NUDGE` pixels of scrolling shut it.
- A slat has two sides, and `Blind.draw()` works out which one faces the eye: the back lies over the front and is only visible when it's turned to the room. This doesn't depend on `backface-visibility`.
- After the page, `.after` adds a stretch in which the scroll pulls the cord (`scrolled()` in `js/index.js`). Before that, `.empty` at the end of `.page` lets all the content scroll out, so only the links are left on the slats. `.page` is sticky, so that empty screen stays while `.after` goes by. Opening or shutting by hand there moves the scroll along (`settled()`): shut from fully open, the page is back at its footer.
- Behind the links at the top the page sinks away in depth. `Dip` is a layer over the top of `.page`, below `.frame`: it covers the flat page there and shows a copy of each piece (`PIECES`) instead, cut into slices of `SLICE` pixels. `curve()` works out the way through the dip, `lay()` puts the slices on it. Each piece has its own vanishing point, in the middle of what there is to see of it, so it gets smaller without moving sideways. The constants at the top of `js/Dip.js` shape the curve.
- A new block of the page has to be in `PIECES`, or it disappears when it reaches the dip.
- At the top of the page there is no dip, and it grows over the first `AWAY` pixels. `--dip` makes `.empty` longer by what the dip holds more than a flat page. With reduced motion there is no `Dip`, and the links take their colour from the page with `mix-blend-mode`.
- The slats at the top show the bent page: `Dip.part()` copies the slices that are seen within a slat, and `Blind.scroll()` keeps them up to date. The dip never goes flat for the blind.
- Lenis smooths the scroll of the wheel and the trackpad, and `scrolled()` runs on its event, in the frame the page moves in. Set the scroll position with `lenis.scrollTo()`, or it goes on to where it was heading. With reduced motion there is no Lenis.
- The street stands still, so its light is gathered over many frames (`Street.work()`): each sample draws shadow maps from one random direction of the sky, one point of the sun, one direction from the ground and one lamp of each kind, then the street with them, and averages the result into float textures. Sky, sun, ground and each kind of lamp stay apart, so every frame can give them the colours and levels of the moment. A resize starts this again. When the sun moves by more than `TURNED` degrees, only its own channel is gathered again, over the old one (`sampleSun()`).
- A mirrored set of the same textures is what the wet ground reflects.
- People, curtains, steam and the shapes behind paper windows are drawn every frame on top, against the depth of the street, and lit by the sky, the sun and the 20 lamps that matter most.
- `work()` waits for the graphics card and takes smaller steps on slow computers, down to a smaller picture (`detail`). `pace()` lowers the resolution of the frames when they take too long.
- The street is only rendered while the blind is open.
- `setSeason()` builds a second mesh next to the town whenever the season's `name` changes, and the light is gathered again. In July people walk around the float (`scene.float`).
- The weather is asked for once the street is ready and every 10 minutes after that. The station measures no cloud cover: by day it's derived from the minutes of sunshine, by night from the humidity. Without an answer the weather stays fair. The data files behind the agency's own map are used, which aren't a documented API.
- The menu starts at Kyoto right now, with the real weather. Each other moment brings its own. A moment is picked while the blind is shut, so the street is already in it when the blind opens (`dress()`, `fresh`). While it's open, the clock and new measurements ease in (`Moment.follow()`).
- To start with another moment or weather: `?at=2026-06-21T19:30` (Kyoto time) and `?weather=` with `clear`, `fair`, `cloudy`, `rain`, `storm`, `snow` or `fog`. `?people=0` empties the street.
- `.frame` is fixed on the page without a background, and part of what is cut into slats: it goes when the blind opens. On the slats, `Blind.scroll()` holds everything with `data-fixed` in place against the scroll. `--bar` is the room it takes at the top of the page.
- The page loader (`.loading` on `body`) covers the moment in which the street is built, which holds up everything else. `prepare()` also draws one frame behind it, because the first one takes the longest. It goes after `PATIENCE` milliseconds at the latest, and at once without WebGL.
- When the browser takes the graphics card away and gives it back, `raise()` builds the street again. The lists in `town.js` (`NOREN`, `SHADOWS`, `DOORS`) are emptied for that.
- Links to `#` are placeholders and do nothing.
- Without WebGL2 or float textures, the gradient on `.view` stands in for the street. With reduced motion the street stands still and the slats follow at once.
