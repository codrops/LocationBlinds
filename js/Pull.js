const KEYS = { ArrowDown: 1, PageDown: 1, End: 1, ArrowUp: 0, PageUp: 0, Home: 0 };
const ENOUGH = 0.5; // of the way that turns the slats: let go after more than that, and it goes on by itself
const GOES = 8; // how fast it does
const FOLLOWS = 13; // how closely it follows the scroll

// The location icon that turns over and becomes the handle of a cord. It only moves up and down.
// `open` is how far down it has been pulled, from 0 to 1. The first part of the way turns the slats, the rest lifts them
export class Pull {
  open = 0;
  at = 0; // where the handle is drawn: under the finger, or on its way to `open`
  held = false;
  speed = 0;
  pace = GOES;
  near = false; // whether the page is about to pull it

  // onSettle: it has been sent to one of its ends, 0 or 1
  constructor(element, onChange, onSettle) {
    this.onSettle = onSettle;
    this.element = element;
    this.onChange = onChange;

    element.addEventListener('pointerenter', () => this.ready());
    element.addEventListener('focus', () => this.ready());
    element.addEventListener('pointerleave', () => this.rest());
    element.addEventListener('blur', () => this.rest());
    element.addEventListener('pointerdown', (event) => this.take(event));
    element.addEventListener('pointermove', (event) => this.drag(event));
    element.addEventListener('lostpointercapture', () => this.release());
    element.addEventListener('keydown', (event) => this.press(event));
  }

  // Pixels until the slats are flat
  get turning() {
    return Math.min(window.innerHeight * 0.46, 420);
  }

  // Pixels all the way down: as far from the bottom of the window as it hangs from the top at first
  get length() {
    const { offsetTop, offsetHeight } = this.element;
    return Math.max(window.innerHeight - offsetTop * 2 - offsetHeight, this.turning + 1);
  }

  // How far the slats are turned, from 0 to 1
  get turn() {
    return Math.min((this.open * this.length) / this.turning, 1);
  }

  // How far the blind is lifted, from 0 to 1
  get lift() {
    return Math.max((this.open * this.length - this.turning) / (this.length - this.turning), 0);
  }

  ready() {
    this.element.classList.add('is-handle');
  }

  rest() {
    if (this.held || this.near || this.open > 0 || this.at > 0.001 || this.element.matches(':hover, :focus-visible')) return;
    this.element.classList.remove('is-handle');
  }

  take(event) {
    if (event.button !== 0) return;
    this.element.setPointerCapture(event.pointerId);
    this.ready();
    this.held = true;
    this.before = Math.round(this.open);
    this.from = event.clientY - this.at * this.length;
    this.element.classList.add('is-held');
  }

  drag(event) {
    if (!this.held) return;
    this.set((event.clientY - this.from) / this.length);
    this.at = this.open;
  }

  // Never left half way: it goes on to the other end, or back if it hasn't come far
  release() {
    if (!this.held) return;
    this.held = false;
    this.element.classList.remove('is-held');
    const far = Math.abs(this.open - this.before) * this.length > this.turning * ENOUGH;
    this.settle(far ? 1 - this.before : this.before);
    this.rest();
  }

  press(event) {
    if (!(event.key in KEYS)) return;
    this.settle(KEYS[event.key]);
    event.preventDefault();
  }

  settle(open) {
    this.pace = GOES;
    this.set(open);
    this.onSettle(open);
  }

  // The page pulls it while it scrolls
  scroll(open) {
    const wanted = Math.min(Math.max(open, 0), 1);
    if (wanted === this.open) return;
    this.pace = FOLLOWS;
    this.set(wanted);
  }

  set(open) {
    this.open = Math.min(Math.max(open, 0), 1);
    const percent = Math.round(this.open * 100);
    this.element.setAttribute('aria-valuenow', percent);
    this.element.setAttribute('aria-valuetext', { 0: 'Shut', 100: 'Open' }[percent] ?? `${percent}% open`);
    this.onChange();
  }

  draw(delta) {
    if (this.held) this.speed = 0;
    else {
      // Sets off gently and arrives gently, without going past the end
      const { pace, at } = this;
      const away = at - this.open;
      const push = (this.speed + pace * away) * delta;
      const fades = Math.exp(-pace * delta);
      this.at = this.open + (away + push) * fades;
      this.speed = (this.speed - pace * push) * fades;
    }
    if (Math.abs(this.open - this.at) < 0.002 && Math.abs(this.speed) < 0.03) [this.at, this.speed] = [this.open, 0];
    this.element.style.transform = `translateY(${this.at * this.length}px)`;
    if (this.at === 0) this.rest();
  }
}
