const HOUR = 3600000;
const DAY = 24 * HOUR;
const EASE = 4; // how fast the hour runs to the one that has been picked

// Kyoto is 9 hours ahead of UTC all year: moments are kept as if the clocks there were UTC
const AHEAD = 9 * HOUR;
const now = () => Date.now() + AHEAD;
const words = (options) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' });
const LONG = words({ weekday: 'long', day: 'numeric', month: 'long' });
const SHORT = words({ day: 'numeric', month: 'short' });
const HOURS = words({ hour: '2-digit', minute: '2-digit' });

// The moment and the weather on show: Kyoto right now, or one of the others in the menu
export class Moment {
  // at: YYYY-MM-DDTHH:MM by the clocks in Kyoto. Without it, it's now
  constructor(button, menu, { at, weather }, onChange) {
    this.button = button;
    this.menu = menu;
    this.pick(at, weather);
    this.eased = this.wanted % DAY;

    for (const option of menu.querySelectorAll('button')) {
      const { at: when, weather: kind } = option.dataset;
      if (when) {
        const time = document.createElement('span');
        const moment = Date.parse(`${this.year}-${when}Z`);
        time.textContent = `${SHORT.format(moment)}, ${HOURS.format(moment)}`;
        option.append(time);
      }
      option.addEventListener('click', () => {
        this.pick(when && `${this.year}-${when}`, kind);
        menu.hidePopover();
        onChange();
      });
    }
    setInterval(() => this.write(), 1000);
  }

  pick(at, weather) {
    const time = Date.parse(`${at}Z`);
    this.picked = Number.isNaN(time) ? undefined : time;
    this.weather = weather;
    this.write();
    for (const option of this.menu.querySelectorAll('button')) {
      const { at: when, weather: kind } = option.dataset;
      option.ariaCurrent = String(when ? at === `${this.year}-${when}` && kind === weather : !this.picked && !weather);
    }
  }

  get year() {
    return new Date(now()).getUTCFullYear();
  }

  get wanted() {
    return this.picked ?? now();
  }

  // The hour runs forwards or backwards to the one that is wanted, whichever is shorter
  follow(delta) {
    const away = ((((this.wanted - this.eased) % DAY) + DAY * 1.5) % DAY) - DAY / 2;
    this.eased += Math.abs(away) < 1000 ? away : away * (1 - Math.exp(-delta * EASE));
    this.eased = (this.eased + DAY) % DAY;
  }

  // With the clocks of Kyoto taken for UTC
  get clock() {
    return Math.floor(this.wanted / DAY) * DAY + this.eased;
  }

  // Milliseconds since 1970, as Date has them
  get date() {
    return this.clock - AHEAD;
  }

  get hour() {
    return this.eased / HOUR;
  }

  write() {
    const { wanted, button } = this;
    const hours = HOURS.format(wanted);
    const text = `${LONG.format(wanted)}, ${hours}`;
    if (text === this.text) return;
    this.text = text;
    const [long, short] = [document.createElement('span'), document.createElement('span')];
    long.textContent = text;
    short.textContent = `${SHORT.format(wanted)}, ${hours}`;
    button.replaceChildren(long, short);
    button.ariaLabel = `${text}. Look outside at another moment`;
  }
}
