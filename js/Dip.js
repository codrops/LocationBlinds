const PIECES = '.opening > *, .work > *, .about > *, .end > *'; // what goes down into the dip, each on its own
const SLICE = 8; // how tall a slice of a piece is, in pixels
const OVER = [1, 2, 4, 8]; // pixels a slice goes on under the next one, or there would be hairlines between them
const COVERS = 0.8; // how many of them have to be left once the slice is on the curve
const ROOM = 16; // around a piece, for letters that are larger than their box
const DEPTH = 720; // how far away a piece is at the deepest point, in pixels
const START = 0.17; // of the window: how far below the links the page begins to sink
const DEEPEST = -15; // pixels the deepest point is below the links
const ROUNDNESS = 1.55; // less: it sinks late and fast. More: it's down early and stays there
const FLATTENING = 0.52; // how much flatter a tilted piece looks than one that faces the eye, from 0 to 1
const PALENESS = 0.65; // at the deepest point, from 0 to 1
const EYE = 760; // how far the eye is from the page
const AWAY = 260; // pixels to scroll from the top until the dip is all there

// A dip in the page behind the links at the top. Whatever scrolls up goes down into it and passes far behind them.
// Every text and picture is cut into thin slices that lie on a curve in depth. The eye is always right in front of
// it, so it gets smaller around its own middle and goes straight up. A slice always shows the same bit of its piece
// and travels along the curve with it. Of tall pieces, the slices that have left at the top come back in from below
export class Dip {
  constructor(page, frame) {
    this.page = page;
    this.frame = frame;
    this.element = document.createElement('div');
    this.element.className = 'dip';
    this.element.setAttribute('aria-hidden', 'true');
    this.fade = document.createElement('div');
    this.fade.className = 'dip__fade';
    this.pieces = [];
    page.append(this.element);
    page.classList.add('has-dip');
  }

  build() {
    this.measure();
    const most = Math.ceil(this.long / SLICE) + 3;
    const { top } = this.page.getBoundingClientRect();
    this.pieces = Array.from(this.page.querySelectorAll(PIECES), (original) => this.cut(original, top, most));
    this.element.replaceChildren(...this.pieces.map(({ piece }) => piece), this.fade);
    this.draw();
  }

  measure() {
    const links = this.frame.offsetHeight / 2 + 10; // the line of the links
    this.end = Math.round(links + window.innerHeight * START);
    this.middle = links + DEEPEST;
    this.curve(1);
    this.element.style.height = `${this.end}px`;
    // There is more of the page in the dip than on a flat one, so it takes longer until the last words are gone
    this.page.style.setProperty('--dip', `${Math.max(Math.ceil(this.long - this.end), 0)}px`);
    this.deep = null;
  }

  cut(original, top, most) {
    const box = original.getBoundingClientRect();
    // The middle of what there is to see, which is not always the middle of the box
    const range = document.createRange();
    range.selectNodeContents(original);
    const words = original.matches('img') ? box : range.getBoundingClientRect();
    const middle = words.left + words.width / 2 - box.left + ROOM;
    const height = box.height + ROOM * 2;
    const total = Math.ceil(height / SLICE);
    const piece = document.createElement('div');
    piece.className = 'dip__piece';
    piece.inert = true;
    piece.style.cssText = `left: ${box.left - ROOM}px; width: ${box.width + ROOM * 2}px`;
    const slices = Array.from({ length: Math.min(total, most) }, () => {
      const slice = document.createElement('div');
      const copy = original.cloneNode(true);
      slice.className = 'dip__slice';
      slice.style.cssText = `height: ${SLICE + OVER[0]}px; transform-origin: ${middle}px 0`;
      copy.classList.add('dip__copy');
      copy.style.cssText = `left: ${ROOM}px; width: ${box.width}px; height: ${box.height}px`;
      slice.append(copy);
      return { slice, copy, shows: null, over: OVER[0], from: 0, to: 0, hidden: false };
    });
    piece.append(...slices.map(({ slice }) => slice));
    return { piece, slices, total, top: box.top - top - ROOM, height, hidden: false };
  }

  // The way through the dip, in steps of a pixel up the window: how much page there is up to there, and how far
  // away it is
  curve(deep) {
    const reach = this.end - this.middle;
    this.deep = deep;
    const points = [{ along: 0, y: this.end, z: 0 }];
    for (let y = this.end - 1; ; y--) {
      const before = points.at(-1);
      const off = Math.min(Math.abs(y - this.middle) / reach, 1) ** ROUNDNESS;
      const z = -DEPTH * deep * (0.5 + 0.5 * Math.cos(Math.PI * off));
      const way = Math.hypot(1, z - before.z);
      points.push({ along: before.along + 1 + (way - 1) * FLATTENING, y, z });
      // Until it's out of the window, seen from the eye
      if (this.see({ y, z }) < -SLICE) break;
    }
    this.points = points;
    this.long = points.at(-1).along;
  }

  // How far down the window a point on the curve is for the eye
  see({ y, z }) {
    return this.middle + ((y - this.middle) * EYE) / (EYE - z);
  }

  // Where a bit of the page is that would be at `top` in the window without the dip
  place(top) {
    const along = this.end - top;
    if (along <= 0) return { y: top, z: 0 };
    const { points } = this;
    let low = 0;
    let high = points.length - 1;
    while (high - low > 1) {
      const half = (low + high) >> 1;
      if (points[half].along > along) high = half;
      else low = half;
    }
    const from = points[low];
    const to = points[high];
    const part = (along - from.along) / (to.along - from.along);
    return { y: from.y + (to.y - from.y) * part, z: from.z + (to.z - from.z) * part };
  }

  // Whether anything looks different than on the flat page
  get bent() {
    return this.element.style.opacity !== '0' && this.pieces.some(({ hidden }) => !hidden);
  }

  // A copy of what is seen of it between two heights in the window, for a slat. Given again, it's brought up to date
  part(top, bottom, part = { element: this.element.cloneNode(), fade: this.fade.cloneNode(), copies: new Map() }) {
    const { element, fade, copies } = part;
    if (!fade.parentNode) element.append(fade);
    element.style.opacity = this.element.style.opacity;
    fade.style.opacity = this.fade.style.opacity;
    for (const { piece, slices, hidden } of this.pieces) {
      for (const slice of slices) {
        const seen = !hidden && !slice.hidden && slice.from < bottom + 1 && slice.to > top - 1;
        let copy = copies.get(slice);
        if (!seen) {
          if (copy) copy.style.visibility = 'hidden';
          continue;
        }
        if (!copy) {
          copy = slice.slice.cloneNode(true);
          copies.set(slice, copy);
          if (!copies.has(piece)) {
            copies.set(piece, piece.cloneNode());
            fade.before(copies.get(piece));
          }
          copies.get(piece).append(copy);
        }
        copy.style.cssText = slice.slice.style.cssText;
        copy.firstElementChild.style.top = slice.copy.style.top;
      }
    }
    return part;
  }

  draw() {
    if (!this.pieces.length) return;
    const { top } = this.page.getBoundingClientRect();
    const way = Math.min(Math.max(-top / AWAY, 0), 1);
    const deep = way * way * (3 - 2 * way);
    // The page itself, as long as it's flat. Not taken out, or laying it all out would hold up the first scroll
    this.element.style.opacity = deep === 0 ? 0 : 1;
    // The flat page under the dip isn't where it seems to be, so nothing there can be clicked
    this.element.style.pointerEvents = deep === 0 ? 'none' : '';
    if (deep === 0) return;
    if (deep !== this.deep) {
      this.curve(deep);
      this.fade.style.opacity = deep * PALENESS;
    }
    for (const piece of this.pieces) this.lay(piece, top + piece.top);
  }

  // Lays the slices of a piece on the curve. `top` is where it would begin in the window without the dip
  lay(piece, top) {
    const hidden = top > this.end || top + piece.height < this.end - this.long;
    if (hidden !== piece.hidden) piece.piece.style.visibility = hidden ? 'hidden' : '';
    piece.hidden = hidden;
    if (hidden) return;
    const { slices, total } = piece;
    const count = slices.length;
    const last = Math.min(Math.floor((this.end - top) / SLICE), total - 1);
    let to = this.place(top + (last + 1) * SLICE);
    for (let i = 0; i < count; i++) {
      const number = last - i;
      const slice = slices[((number % count) + count) % count];
      const at = top + number * SLICE;
      const gone = number < 0 || this.end - at - SLICE > this.long;
      if (gone !== slice.hidden) slice.slice.style.visibility = gone ? 'hidden' : '';
      slice.hidden = gone;
      if (gone) continue;
      if (slice.shows !== number) {
        slice.shows = number;
        slice.copy.style.top = `${ROOM - number * SLICE}px`;
      }
      const from = this.place(at);
      // The steeper it lies, the less there is to see of what goes under the next one
      slice.from = this.see(from);
      const seen = (this.see(to) - slice.from) / SLICE;
      const over = OVER.find((pixels) => pixels * seen >= COVERS) ?? OVER.at(-1);
      slice.to = slice.from + (SLICE + over) * seen;
      if (slice.over !== over) {
        slice.over = over;
        slice.slice.style.height = `${SLICE + over}px`;
      }
      const angle = Math.atan2(to.z - from.z, to.y - from.y);
      const long = Math.hypot(to.z - from.z, to.y - from.y) / SLICE;
      slice.slice.style.transform = `translateY(${this.middle}px) perspective(${EYE}px) translate3d(0, ${from.y - this.middle}px, ${from.z}px) rotateX(${angle}rad) scaleY(${long})`;
      to = from;
    }
  }
}
