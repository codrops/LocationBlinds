import { Blind } from './Blind.js';
import { Dip } from './Dip.js';
import { daylight, glare } from './daylight.js';
import { Moment } from './Moment.js';
import { Pull } from './Pull.js';
import { seasonOf } from './street/season.js';
import { Street } from './street/Street.js';
import { FAIR, KINDS, weatherNow } from './weather.js';

const PLACE = { latitude: 35.01, longitude: 135.76 };
const NUDGE = 34; // pixels to scroll before the open blind comes down again
const WEATHER_EVERY = 10 * 60 * 1000; // how often there is something new to know
const PATIENCE = 4000; // how long the page waits for the street at most

const page = document.querySelector('.page');
const empty = page.querySelector('.empty');
const after = document.querySelector('.after');
const view = document.querySelector('.view');
const canvas = view.querySelector('.view__outside');
const moments = document.querySelector('.moments');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const lenis = reducedMotion.matches ? null : new Lenis({ autoRaf: true });

// Without it the page scrolls by underneath the links, flat
const dip = reducedMotion.matches ? null : new Dip(page, page.querySelector('.frame'));
const blind = new Blind(view.querySelector('.blind'), page, dip);
const pull = new Pull(document.querySelector('.pull'), start, settled);

// To start with another moment (by the clocks in Kyoto) or another weather: ?at=2026-06-21T19:30&weather=rain
// And without anybody outside: ?people=0
const wanted = new URLSearchParams(window.location.search);
const moment = new Moment(document.querySelector('.frame__now'), moments, { at: wanted.get('at'), weather: wanted.get('weather') }, dress);
let measured = FAIR; // the weather there right now

let shut = true;
let outside;
let running = false;
let preparing; // the next frame of prepare()
let fresh = true; // another moment or weather since the street was last seen
let last = 0;
let warm = false; // whether the street has been drawn before

// While the blind is shut there is only the page. The blind takes its place once the cord moves
function swap(open) {
  if (open) moments.hidePopover();
  shut = !open;
  view.hidden = shut;
  page.style.visibility = open ? 'hidden' : '';
}

function start() {
  if (shut) {
    // Held, but not pulled
    if (pull.open === 0) return;
    blind.build();
    swap(true);
  }
  if (running) return;
  running = true;
  last = performance.now();
  requestAnimationFrame(step);
}

function step(now) {
  const delta = Math.min((now - last) / 1000, 0.05);
  last = now;
  const still = reducedMotion.matches;
  pull.draw(still ? 1 : delta);
  blind.follow(pull.turn, pull.lift, still ? 1 : delta);

  if (outside?.ready) {
    outside.pace(delta);
    const settle = still || fresh ? 9 : delta;
    if (fresh && outside.people) outside.people.all = [];
    fresh = false;
    look(settle);
    blind.light(glare(outside.light));
    // Bright at first, until the eyes are used to the light
    outside.render(still ? 0 : delta, 1 + 0.9 * (1 - blind.turn) ** 2, settle);
    canvas.classList.add('is-drawn');
    warm = true;
    loaded();
  }
  outside?.work();

  if (pull.open === 0 && pull.at === 0 && blind.isAt(0)) {
    swap(false);
    running = false;
    prepare();
    return;
  }
  requestAnimationFrame(step);
}

// Gathers the light in the street while nothing else is going on
function prepare() {
  cancelAnimationFrame(preparing);
  if (outside?.ready && !warm) {
    // The first picture takes the longest. Drawn now, it doesn't hold up the cord
    warm = true;
    outside.render(0, 1, 9);
    loaded();
  }
  if (running || !outside || outside.finished) return;
  outside.work();
  preparing = requestAnimationFrame(prepare);
}

// The light of the moment on show, which takes a little to get there from another one
function look(delta) {
  moment.follow(delta);
  outside.setSeason(seasonOf(moment.clock));
  outside.setLight(daylight(moment.date, PLACE, outside.now), moment.hour);
}

function resize() {
  outside?.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  measure();
  dip?.build();
  if (!shut) blind.build();
  prepare();
}

// Where the page ends and the way of the cord begins and ends, in pixels scrolled
let stretch = [Infinity, Infinity];
let opened = 0; // how far the page was scrolled when the blind went up
let led = false; // whether the scroll holds the cord

function measure() {
  page.style.setProperty('--height', `${page.offsetHeight}px`);
  const end = document.documentElement.scrollHeight - window.innerHeight;
  stretch = [end - after.offsetHeight, end];
  scrolled();
}

// After the page, the scroll holds the cord. Anywhere else it brings the open blind down
function scrolled() {
  dip?.draw();
  if (!shut) blind.scroll();
  const [from, to] = stretch;
  const past = (window.scrollY - from) / (to - from);
  const near = past > -0.1;
  if (near !== pull.near) {
    pull.near = near;
    if (near) pull.ready();
    else pull.rest();
  }
  if (pull.held) return;
  if (past > 0 || led) {
    led = past > 0;
    pull.scroll(past);
  } else if (pull.open === 1 && Math.abs(window.scrollY - opened) > NUDGE) pull.settle(0);
}

// Opened or shut by hand after the page: the scroll has to agree, which nobody sees
function settled(open) {
  const [from, to] = stretch;
  if (window.scrollY > from - 2) {
    // Shut again, it has the end of the page on it. With slats that still face the room, that would be seen
    const top = open ? to : blind.turn > 0.9 ? from - empty.offsetHeight : from;
    if (lenis) lenis.scrollTo(top, { immediate: true, force: true });
    else window.scrollTo({ top, behavior: 'instant' });
  }
  opened = window.scrollY;
}

const close = () => !pull.held && pull.open > 0 && pull.settle(0);
view.addEventListener('click', close);
document.addEventListener('keydown', ({ key }) => key === 'Escape' && close());

let size = [window.innerWidth, window.innerHeight];
let resizing;
// Lenis tells in the same frame, the browser in the next one
if (lenis) lenis.on('scroll', scrolled);
else window.addEventListener('scroll', scrolled, { passive: true });
new ResizeObserver(measure).observe(page);
window.addEventListener('resize', () => {
  measure();
  if (!shut && window.innerHeight > blind.height) blind.build();
  const [width, height] = size;
  // The address bar of a phone coming and going is no reason to draw everything again
  if (width === window.innerWidth && Math.abs(height - window.innerHeight) < 120) return;
  size = [window.innerWidth, window.innerHeight];
  clearTimeout(resizing);
  resizing = setTimeout(resize, 200);
});

// The weather that has been picked, or the real one
function dress() {
  if (!outside) return;
  outside.setWeather(KINDS[moment.weather] ?? measured);
  if (!shut && outside.light) return;
  // While nobody can see it, or for the first time, the street changes at once
  fresh = true;
  look(9);
  prepare();
}

let asked = 0;

async function askWeather() {
  if (document.hidden || Date.now() - asked < WEATHER_EVERY) return;
  asked = Date.now();
  try {
    const { sun } = daylight(Date.now(), PLACE, FAIR);
    measured = await weatherNow({ byDay: sun[1] > 0.1 });
    dress();
  } catch (error) {
    // It stays as it was
    console.warn(error);
  }
}

// The page shows up once the first light is in the street, or without the street
function loaded() {
  document.body.classList.remove('loading');
}

function raise() {
  try {
    warm = false;
    outside = new Street(canvas, { people: wanted.get('people') !== '0' });
    dress();
    resize();
  } catch (error) {
    // The sky in the stylesheet is there without WebGL too
    outside = undefined;
    console.warn(error);
    dip?.build();
    loaded();
  }
}

// The browser may take the graphics card away, and give it back later
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  outside = undefined;
  canvas.classList.remove('is-drawn');
});
canvas.addEventListener('webglcontextrestored', raise);

// The works and the shop are made up: their links lead nowhere
page.addEventListener('click', (event) => event.target.closest('a[href="#"]') && event.preventDefault());

setTimeout(loaded, PATIENCE);
// The signs in the street are painted with the font of the page
await document.fonts.load('700 200px "Zen Old Mincho"', '茶めし本酒珈琲そば').catch(() => {});
raise();
// The pieces of the dip are as large as the words, which may still change
document.fonts.ready.then(() => dip?.build());
askWeather();
setInterval(askWeather, 60000);
document.addEventListener('visibilitychange', askWeather);
