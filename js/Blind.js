const SLAT = 34; // about how tall a slat is, in pixels
const OPEN = 87; // degrees: how far a slat turns, almost flat
const OVERHANG = 40; // pixels a slat goes on past each side of the window
const FIRST = 17; // how closely the slat at the top follows the cord, and the one at the bottom
const LAST = 8;
const STACKED = 2; // pixels between two slats that lie on each other
const LIFT = 11; // how closely the blind follows the cord on its way up

// A venetian blind made of a page: every slat holds a copy of it and shows its own strip
export class Blind {
  // The slats at the top show the page the way it lies in the dip, if there is one
  constructor(element, page, dip) {
    this.element = element;
    this.page = page;
    this.dip = dip;
    this.slats = [];
    this.lift = 0;
  }

  // Called with the blind shut, so that what's on the slats is what's on the page right now
  build() {
    const height = window.innerHeight;
    this.height = height;
    this.distance = parseFloat(getComputedStyle(this.element).perspective);
    const count = Math.max(Math.round(height / SLAT), 1);
    // Whole pixels, or there would be hairlines between shut slats
    const tall = Math.ceil(height / count);
    const { width } = this.page.getBoundingClientRect();
    const copy = this.copy();
    const turns = this.slats.map(({ turn }) => turn);

    this.tall = tall;
    this.cords = div('blind__cords');
    this.stack = div('blind__stack');
    this.slats = Array.from({ length: count }, (_, i) => {
      const slat = div('slat');
      const front = div('slat__front');
      const strip = div('slat__strip');
      const shade = div('slat__shade');
      const back = div('slat__back');
      slat.style.cssText = `top: ${i * tall}px; height: ${tall}px; left: ${-OVERHANG}px; right: ${-OVERHANG}px`;
      strip.style.cssText = `left: ${OVERHANG}px; width: ${width}px`;
      strip.append(copy.cloneNode(true));
      front.append(strip, shade);
      slat.append(front, back);
      const fixed = strip.querySelectorAll('[data-fixed]');
      return { slat, strip, fixed, shade, back, top: i * tall, turn: turns[i] ?? 0, speed: FIRST + (LAST - FIRST) * (i / count) };
    });
    this.element.replaceChildren(this.cords, this.stack, ...this.slats.map(({ slat }) => slat));
    this.scroll();
    this.draw();
  }

  // The page scrolls on across the slats, and what is fixed on it (data-fixed) stays where it is
  scroll() {
    const { top } = this.page.getBoundingClientRect();
    for (const slat of this.slats) {
      slat.strip.style.transform = `translateY(${top - slat.top}px)`;
      for (const element of slat.fixed) element.style.transform = `translateY(${-top}px)`;
      if (!this.dip || slat.top >= this.dip.end) continue;
      if (!slat.dip && !this.dip.bent) continue;
      const before = slat.dip;
      slat.dip = this.dip.part(slat.top, slat.top + this.tall, before);
      slat.dip.element.style.transform = `translateY(${-top}px)`;
      if (!before) slat.strip.firstElementChild.append(slat.dip.element);
    }
  }

  copy() {
    const copy = this.page.cloneNode(true);
    copy.querySelector('.dip')?.remove();
    copy.removeAttribute('id');
    copy.removeAttribute('style');
    copy.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
    return copy;
  }

  // The colour that falls on the slats from outside
  light(color) {
    if (color === this.color) return;
    this.color = color;
    this.element.style.setProperty('--outside', color);
  }

  // Turns every slat towards open and lifts the blind, both from 0 to 1. The slats at the top turn first
  follow(open, lift, delta) {
    this.lift += (lift - this.lift) * (1 - Math.exp(-delta * LIFT));
    if (Math.abs(lift - this.lift) < 0.002) this.lift = lift;
    for (const slat of this.slats) {
      slat.turn += (open - slat.turn) * (1 - Math.exp(-delta * slat.speed));
      if (Math.abs(open - slat.turn) < 0.003) slat.turn = open;
    }
    this.draw();
  }

  // The lowest slat goes up and takes along every slat it reaches, until all of them are out of the window
  draw() {
    const { slats, tall, lift } = this;
    const last = slats.length - 1;
    const lowest = last * tall * (1 - lift) - tall * lift;
    const middle = window.innerHeight / 2;
    this.cords.style.height = lift ? `${Math.max(lowest + tall / 2, 0)}px` : '';
    // The edges of the slats on the pile, which would be too thin to see at eye level
    const pile = slats.filter(({ top }, i) => lowest - (last - i) * STACKED < top).length;
    this.stack.style.height = `${pile * STACKED}px`;
    this.stack.style.transform = `translateY(${lowest + tall / 2 - (pile - 1) * STACKED - 1}px)`;
    slats.forEach(({ slat, shade, back, turn, top }, i) => {
      const angle = turn * OPEN;
      const tilt = (angle * Math.PI) / 180;
      const at = Math.min(top, lowest - (last - i) * STACKED);
      slat.style.transform = `translateY(${at - top}px) rotateX(${angle}deg)`;
      // Seen from above, the upper of two slats is in front. Seen from below, it's the lower one
      slat.style.zIndex = at + tall / 2 > middle ? slats.length * 2 - i : i;
      shade.style.opacity = Math.sin(tilt);
      // Which side faces the eye, in the middle of the window
      back.style.visibility = Math.sin(tilt) * (middle - at - tall / 2) > Math.cos(tilt) * this.distance ? '' : 'hidden';
    });
  }

  get turn() {
    return this.slats.reduce((sum, { turn }) => sum + turn, 0) / (this.slats.length || 1);
  }

  isAt(open) {
    return this.lift === 0 && this.slats.every(({ turn }) => turn === open);
  }
}

function div(className) {
  const element = document.createElement('div');
  element.className = className;
  return element;
}
