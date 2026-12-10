import {
  Chart, BarController, BarElement, LineController, LineElement, PointElement, CategoryScale, LinearScale, Filler,
} from 'chart.js';
import { parsePlan, planHeader, currentPlan } from './plan.js';
import { DEFAULT_HELPER, findHelper, findSolar } from './discover.js';
import { buildSeries, blockEnd, withLiveSoc } from './series.js';
import { axisLabels } from './axis.js';
import { t } from './i18n.js';
import { local } from './tz.js';
import { pickMessage, isStale, WAIT } from './messages.js';
import { cardTitle, checkConfig, configForm } from './config.js';
import { isTouch } from './input.js';
import { chargeWindows, chargeTops, fullAt, emptyAt, saveFor, sunLater, spreadNotes, CHEAP } from './summary.js';

Chart.register(BarController, BarElement, LineController, LineElement, PointElement, CategoryScale, LinearScale, Filler);

// Order of the legend. 'apparaat' only shows when it occurs. Same keys as STANDS in plan.js, in another order on purpose.
const LEGEND = ['laden', 'levert', 'spaart', 'zon', 'zon_net', 'leeg', 'apparaat'];
const COLORS = {
  laden: ['#2a78d6', '#2a78d6'],
  levert: ['#1baf7a', '#1baf7a'],
  spaart: ['#b4b2a9', '#5f5e5a'],
  zon: ['#eda100', '#eda100'],
  zon_net: ['#eb6834', '#eb6834'],
  leeg: ['#e34948', '#e66767'],
  apparaat: ['#6250d6', '#6250d6'],
};
const LIMIT = ['#185FA5', '#85B7EB'];
const Y_WIDTH = 48;
const BACK_AFTER = 8000;
const SUN = '#eda100';
const SOC_SENSOR = 'sensor.zendure_2400_ac_laadpercentage';

// ha-card styles the slotted .card-header and .card-content itself (padding, header typography), as in HA's own cards.
const CSS = `
  :host { display: block; }
  ha-card { display: flex; flex-direction: column; height: 100%; }
  .card-header { display: flex; justify-content: space-between; align-items: baseline; gap: var(--ha-space-2, 8px); }
  /* without a title only the update time: its own line, and the bottom padding takes up the -8px that ha-card gives
     the content after a header, so the info line never slides under it */
  .card-header.compact { padding: var(--ha-space-3, 12px) var(--ha-space-4, 16px) var(--ha-space-2, 8px); justify-content: flex-end; }
  .updated { font-size: var(--ha-font-size-m, 14px); letter-spacing: normal; color: var(--secondary-text-color); white-space: nowrap; }
  .updated.stale { color: var(--warning-color, #ffa600); }
  .info { margin: 0 0 var(--ha-space-2, 8px); height: 40px; display: flex; flex-direction: column; justify-content: center; cursor: pointer;
    font-variant-numeric: tabular-nums; overflow: hidden; outline: none; }
  .row1 { display: flex; align-items: center; gap: var(--ha-space-2, 8px); font-size: var(--ha-font-size-m, 14px); white-space: nowrap; }
  .dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
  .stand { font-weight: var(--ha-font-weight-medium, 500); color: var(--primary-text-color); flex: none; }
  .when { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .when, .row2 { color: var(--secondary-text-color); }
  .tap { flex: none; margin-left: auto; font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
  .row2 { font-size: var(--ha-font-size-s, 12px); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .summary { margin: calc(var(--ha-space-1, 4px) * -1) 0 var(--ha-space-2, 8px); font-size: var(--ha-font-size-s, 12px);
    color: var(--secondary-text-color); }
  .legend { display: flex; flex-wrap: wrap; gap: var(--ha-space-1, 4px) var(--ha-space-3, 12px); margin: 0 0 var(--ha-space-2, 8px);
    font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
  .legend span { display: flex; align-items: center; gap: 6px; }
  .sw { width: 10px; height: 10px; border-radius: 50%; }
  .dash { width: 12px; border-top: 1.5px dashed; }
  .chart { position: relative; width: 100%; touch-action: pan-y; }
  .c1 { height: 150px; } .c2 { height: 58px; margin-top: 4px; } .c3 { height: 80px; margin-top: 4px; }
  ha-alert { display: block; }
  [hidden] { display: none !important; }
`;

class BatteryPlanCard extends HTMLElement {
  static getStubConfig(hass) {
    return { title: t(hass?.language, 'title') };
  }

  // HA's built-in form editor, with labels in the language of the page
  static getConfigForm() {
    return configForm(document.documentElement.lang);
  }

  setConfig(config) {
    checkConfig(config);
    this._config = { ...config };
    this._key = null;
    this._ids = null;
    if (this._hass) this.hass = this._hass;
  }

  // about 450 px high, more on a phone where the legend wraps: 9 units of 50 px in masonry, 9 rows of 56 + 8 px in sections
  getCardSize() {
    return 9;
  }

  // full width by default and at least 12 columns: below that the time axis no longer fits.
  // No `rows`, so the card takes its own height. min_rows keeps a fixed height from cutting the charts off.
  getGridOptions() {
    return { columns: 12, min_columns: 12, min_rows: 9 };
  }

  connectedCallback() {
    this._build();
    // HA re-attaches cards (view cache, masonry): the charts were destroyed on disconnect, so draw again
    this._key = null;
    if (this._hass && this._config) this.hass = this._hass;
  }

  disconnectedCallback() {
    clearTimeout(this._timer);
    this._destroyCharts();
  }

  // hass arrives many times a second. Redraw only when something the card shows has changed.
  set hass(hass) {
    this._hass = hass;
    // not on the page (hidden conditional card, or before HA attaches it): connectedCallback draws later
    if (!this._config || !this.isConnected) return;
    const now = Date.now();
    const key = this._renderKey(hass, now);
    if (!this._key || key.some((v, i) => v !== this._key[i])) {
      this._key = key;
      this._render(now);
    }
  }

  // ---------- setup ----------

  _build() {
    if (this.shadowRoot) return;
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style>
      <ha-card>
        <h1 class="card-header"><span class="name"></span><span class="updated" hidden></span></h1>
        <div class="card-content">
        <div class="message"></div>
        <div class="body">
          <div class="info" role="button" tabindex="0"></div>
          <div class="summary" hidden></div>
          <div class="legend"></div>
          <div class="chart c1"><canvas data-kind="price"></canvas></div>
          <div class="chart c2"><canvas data-kind="sun"></canvas></div>
          <div class="chart c3"><canvas data-kind="soc"></canvas></div>
        </div>
        </div>
      </ha-card>`;
    const $ = (s) => root.querySelector(s);
    this._el = { name: $('.name'), badge: $('.updated'), message: $('.message'), body: $('.body'), info: $('.info'), summary: $('.summary'),
      legend: $('.legend'),
      canvases: [...root.querySelectorAll('canvas')] };
    const back = () => this._select(-1);
    this._el.info.addEventListener('click', back);
    this._el.info.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        back();
      }
    });
    this._el.canvases.forEach((c) => c.parentElement.addEventListener('mouseleave', () => { if (!this._touch) back(); }));
  }

  // What the card depends on. HA replaces a state object when it changes, so comparing the objects is enough.
  // Finding the entities scans all states, so that happens at most once a minute.
  _renderKey(hass, now) {
    const s = hass.states;
    const minute = Math.floor(now / 60000);
    if (this._ids?.minute !== minute) {
      const helper = findHelper(s, this._config.helper);
      this._ids = { minute, helper, solar: this._solarIds(hass, now) };
    }
    const { helper, solar } = this._ids;
    const helperState = helper ? s[helper] : undefined;
    const head = planHeader(helperState?.state); // the header is enough; parsing the whole plan is for _render
    // without a plan, "still no plan" starts 30 minutes after the helper last changed, not at a quarter boundary
    const waitOver = helperState && !head ? now - Date.parse(helperState.last_changed) > WAIT : false;
    return [helper, helperState, head?.p && s[head.p], solar.today && s[solar.today], solar.tomorrow && s[solar.tomorrow],
      s[this._config.battery_soc || SOC_SENSOR], s['sensor.dynamisch_spread_indicatie_nom'], s['sensor.dynamisch_spread_indicatie_nom_morgen'],
      s['input_number.dynamisch_minimale_spread'], s[CHEAP], hass.themes?.darkMode, hass.themes?.theme, hass.language, hass.locale,
      Math.floor(now / 900000), waitOver];
  }

  _solarIds(hass, now) {
    return findSolar(hass.states, this._tz(), now, { today: this._config.solar_today, tomorrow: this._config.solar_tomorrow });
  }

  _tz() {
    return this._hass?.config?.time_zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  }

  _lang() {
    return this._hass?.locale?.language || this._hass?.language || 'en';
  }

  // ---------- formatting ----------

  _numberLocale() {
    const nf = this._hass?.locale?.number_format;
    return { comma_decimal: 'en-US', decimal_comma: 'de-DE', space_comma: 'fr-FR', system: undefined }[nf] ?? this._lang();
  }

  _num(v, digits) {
    return new Intl.NumberFormat(this._numberLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
  }

  _hour12() {
    const tf = this._hass?.locale?.time_format;
    if (tf === '12') return true;
    if (tf === '24') return false;
    const loc = tf === 'system' ? undefined : this._lang();
    return new Intl.DateTimeFormat(loc, { hour: 'numeric' }).resolvedOptions().hour12 === true;
  }

  _time(ms) {
    const h12 = this._hour12();
    return new Intl.DateTimeFormat(this._lang(), { hour: h12 ? 'numeric' : '2-digit', minute: '2-digit', hour12: h12, timeZone: this._tz() })
      .format(new Date(ms));
  }

  // a time of day without a date, such as 13:00, in the time format of the user
  _clock(hour, minute) {
    const h12 = this._hour12();
    return new Intl.DateTimeFormat(this._lang(), { hour: h12 ? 'numeric' : '2-digit', minute: '2-digit', hour12: h12, timeZone: 'UTC' })
      .format(new Date(Date.UTC(2000, 0, 1, hour, minute)));
  }

  _axisText(text) {
    if (text === 'now' || text === 'tomorrow') return this._txt(text);
    if (!this._hour12()) return text;
    const [h, m] = text.split(':').map(Number);
    const hh = h % 12 || 12;
    return `${hh}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h % 24 < 12 ? 'AM' : 'PM'}`;
  }

  _txt(key, vars) {
    return t(this._lang(), key, vars);
  }

  _dark() {
    return this._hass?.themes?.darkMode ? 1 : 0;
  }

  _css(name, fallback) {
    return getComputedStyle(this).getPropertyValue(name).trim() || fallback;
  }

  _color(stand) {
    return COLORS[stand][this._dark()];
  }

  // ---------- render ----------

  _render(now) {
    const hass = this._hass;
    this._el.name.textContent = cardTitle(this._config);
    this._el.name.parentElement.classList.toggle('compact', !this._el.name.textContent);
    const msg = pickMessage(hass, this._config, now);
    const helper = findHelper(hass.states, this._config.helper);
    const raw = msg ? null : parsePlan(hass.states[helper].state);
    const plan = raw ? currentPlan(raw, now) : null;
    this._plan = raw;
    if (msg || !plan.quarters.length) {
      const key = msg || 'msg_check';
      const entity = key === 'msg_no_price' ? parsePlan(hass.states[helper].state).priceEntity : helper || DEFAULT_HELPER;
      const type = { msg_waiting: 'info', msg_no_price: 'error' }[key] || 'warning';
      this._el.message.innerHTML = '';
      const alert = document.createElement('ha-alert');
      alert.setAttribute('alert-type', type);
      alert.textContent = this._txt(key, { entity });
      this._el.message.append(alert);
      this._el.body.hidden = true;
      this._destroyCharts();
      this._updateBadge(now);
      return;
    }
    this._el.message.innerHTML = '';
    this._el.body.hidden = false;
    const tz = this._tz();
    const priceAttrs = hass.states[plan.priceEntity]?.attributes;
    const solar = this._solarIds(hass, now);
    const det = (id) => (id ? hass.states[id]?.attributes?.detailedForecast : null);
    this._s = withLiveSoc(buildSeries(plan, priceAttrs, det(solar.today), det(solar.tomorrow), Number(this._config.hours) || undefined, tz),
      hass.states[this._config.battery_soc || SOC_SENSOR]?.state);
    this._hasSun = Boolean(solar.today || solar.tomorrow);
    this._socMax = plan.socMax;
    this._factor = plan.solarFactor;
    this._el.canvases[1].parentElement.hidden = !this._hasSun;
    this._today = local(now, tz).date;
    this._days = this._s.t.map((x) => local(x, tz).date);
    this._mn = this._days.findIndex((d) => d !== this._days[0]);
    const labels = (narrow) => axisLabels(this._s.t, tz, narrow).map((l) => ({ ...l, text: this._axisText(l.text) }));
    this._axis = { wide: labels(false), narrow: labels(true) };
    this._tops = chargeTops(this._s);
    this._sel = -1;
    this._legend();
    this._summary(priceAttrs, now);
    this._info();
    this._charts_();
    this._updateBadge(now);
  }

  _updateBadge(now) {
    const b = this._el.badge;
    if (!this._plan || this._el.body.hidden) {
      b.hidden = true;
      return;
    }
    const stale = isStale(this._plan, now);
    b.hidden = false;
    b.classList.toggle('stale', stale);
    b.textContent = this._txt(stale ? 'stale' : 'updated', { time: this._time(this._plan.start) });
  }

  _legend() {
    const used = new Set(this._s.stand);
    const hasLimit = this._s.chargeLimit.some((v) => v !== null);
    const item = (on, swatch, label) => `<span style="opacity:${on ? 1 : 0.4}">${swatch}${label}</span>`;
    this._el.legend.innerHTML = LEGEND.filter((k) => k !== 'apparaat' || used.has(k))
      .map((k) => item(used.has(k), `<span class="sw" style="background:${this._color(k)}"></span>`, this._txt(k)))
      .join('') + item(hasLimit, `<span class="dash" style="border-color:${LIMIT[this._dark()]}"></span>`, this._txt('charge_limit'));
  }

  // the time of a quarter, with "tomorrow" in front when it is not today
  _dayTime(ms) {
    const tomorrow = local(ms - 1, this._tz()).date !== this._today;
    return `${tomorrow ? `${this._txt('tomorrow')} ` : ''}${this._time(ms)}`;
  }

  // One line with what is coming: the charge window, full, empty, and why it will not charge.
  _summary(priceAttrs, now) {
    const s = this._s;
    const items = [];
    const windows = chargeWindows(s);
    if (windows.length) {
      // "tomorrow" in front of a window that starts on another day than the one before it
      let day = this._today;
      const ranges = windows.map((w) => {
        const d = local(w.start, this._tz()).date;
        const start = `${d !== day ? `${this._txt('tomorrow')} ` : ''}${this._time(w.start)}`;
        day = d;
        return `${start}–${this._time(w.end)} ${this._txt('up_to', { soc: w.soc })}`;
      });
      items.push([windows[0].start, this._txt('sum_charge', { ranges: ranges.join(', ') })]);
    }
    const full = fullAt(s, this._socMax);
    if (full) items.push([full, this._txt('sum_full', { time: this._dayTime(full) })]);
    const empty = emptyAt(s);
    if (empty) items.push([empty, this._txt('sum_empty', { time: this._dayTime(empty + 1) })]);
    const texts = items.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    for (const n of spreadNotes(this._hass.states, now)) {
      const pct = (v) => this._num(v, Number.isInteger(v) ? 0 : 1); // 24.6 must not read as 25
      texts.push(this._txt('sum_no_charge', { day: this._txt(n.day), spread: pct(n.spread), min: pct(n.min) }));
    }
    // before the prices for tomorrow: the plan for tomorrow follows at the first hourly run after they come
    if (!(priceAttrs?.raw_tomorrow || []).length) texts.push(this._txt('sum_prices_tomorrow', { time: this._clock(13, 0) }));
    this._el.summary.textContent = texts.join(' · ');
    this._el.summary.hidden = texts.length === 0;
  }

  _info() {
    const s = this._s;
    const i = this._sel < 0 ? 0 : this._sel;
    const stand = s.stand[i];
    let when;
    if (this._sel < 0) {
      const end = blockEnd(s, i);
      const endDay = local(end - 1, this._tz()).date;
      when = this._txt('until', { time: `${endDay !== this._days[i] ? `${this._txt('tomorrow')} ` : ''}${this._time(end)}` });
    } else {
      when = `${this._days[i] !== this._today ? `${this._txt('tomorrow')} ` : ''}${this._time(s.t[i])}`;
    }
    // saving: say what for, the next more expensive block in which it supplies the house
    // sun to the grid: say when it fills the battery on sun instead
    const save = saveFor(s, i);
    const later = sunLater(s, i, this._days);
    let why = null;
    if (save) why = this._txt('save_for', { from: this._dayTime(save.start + 1), to: this._time(save.end), price: `€ ${this._num(save.price, 2)}` });
    if (later) why = this._txt('sun_later', { from: this._dayTime(later.start + 1), to: this._time(later.end) });
    if (why) when = this._sel < 0 ? why : `${when} · ${why}`;
    const price = s.price[i] === null ? '–' : this._num(s.price[i], 2);
    // what the plan counts on, and the Solcast estimate itself when the plan counts on less
    const solcast = this._factor < 1 && s.solcast[i] > 0 ? ` (Solcast ${this._num(s.solcast[i], 1)})` : '';
    const sun = this._hasSun ? ` · ${this._txt('sun')} ${this._num(s.solar[i], 1)} kW${solcast}` : '';
    this._el.info.innerHTML = `<div class="row1"><span class="dot" style="background:${this._color(stand)}"></span>`
      + `<span class="stand">${this._txt(stand)}</span><span class="when">${when}</span>`
      + `${this._sel >= 0 && this._selTouch ? `<span class="tap">${this._txt('tap_now')}</span>` : ''}</div>`
      + `<div class="row2">€ ${price} /kWh${sun} · ${this._txt('charge')} ${s.soc[i]} %</div>`;
  }

  // i = -1 is now. A selection goes back to now after 8 seconds without touching the charts.
  // touch: made with a finger, then the info line offers "tap for now".
  _select(i, touch = false) {
    if (!this._s) return;
    clearTimeout(this._timer);
    if (i >= 0) this._timer = setTimeout(() => this._select(-1), BACK_AFTER);
    if (i === this._sel && touch === this._selTouch) return;
    this._sel = i;
    this._selTouch = i >= 0 && touch;
    this._info();
    this._charts?.forEach((c) => c.draw());
  }

  _destroyCharts() {
    this._charts?.forEach((c) => c.destroy());
    this._charts = null;
  }

  _charts_() {
    this._destroyCharts();
    const s = this._s;
    const dark = this._dark();
    const ink = this._css('--primary-text-color', dark ? '#f0efec' : '#0b0b0b');
    const muted = this._css('--secondary-text-color', dark ? '#c3c2b7' : '#52514e');
    const grid = this._css('--divider-color', dark ? '#2c2c2a' : '#e1e0d9');
    const family = getComputedStyle(this).fontFamily || 'sans-serif';
    const labels = s.t.map((_, i) => i);
    const font = { size: 10, family };
    const card = this;
    const n = s.t.length;

    const yAxis = (o) => ({ ...o, afterFit: (a) => { a.width = Y_WIDTH; }, ticks: { color: muted, font, ...(o.ticks || {}) },
      grid: { color: grid }, border: { display: false } });
    const xAxis = (height) => ({ display: true, ticks: { display: false }, grid: { display: false }, border: { display: false },
      afterFit: (a) => { a.height = height; } });

    const lines = {
      id: 'bpcLines',
      afterDraw(ch) {
        const xs = ch.scales.x;
        const a = ch.chartArea;
        const c = ch.ctx;
        const kind = ch.canvas.dataset.kind;
        const half = (xs.getPixelForValue(1) - xs.getPixelForValue(0)) / 2 || 0;
        const edge = (i) => xs.getPixelForValue(i) - half;
        c.save();
        if (card._mn > 0) {
          c.strokeStyle = muted; c.lineWidth = 1; c.setLineDash([3, 3]);
          c.beginPath(); c.moveTo(edge(card._mn), a.top); c.lineTo(edge(card._mn), a.bottom); c.stroke();
          c.setLineDash([]);
        }
        c.strokeStyle = ink; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(edge(0) + 1, a.top); c.lineTo(edge(0) + 1, a.bottom); c.stroke();
        if (card._sel >= 0) {
          const x = xs.getPixelForValue(card._sel);
          c.strokeStyle = muted; c.lineWidth = 1;
          c.beginPath(); c.moveTo(x, a.top); c.lineTo(x, a.bottom); c.stroke();
          if (kind !== 'price') {
            const v = kind === 'sun' ? s.solar[card._sel] : s.soc[card._sel];
            c.fillStyle = kind === 'sun' ? SUN : muted;
            c.beginPath(); c.arc(x, ch.scales.y.getPixelForValue(v), 3, 0, 7); c.fill();
          }
        }
        if (kind === 'price') {
          const narrow = ch.width < 420;
          const y = a.bottom + 15;
          c.font = `10px ${family}`;
          c.fillStyle = muted;
          // now, the end and tomorrow first; a label that would touch one already drawn is left out
          const all = card._axis[narrow ? 'narrow' : 'wide'];
          const rank = (l) => (l.i === 0 ? 0 : l.i >= n ? 1 : l.text === card._txt('tomorrow') ? 2 : 3);
          const drawn = [];
          for (const l of [...all].sort((p, q) => rank(p) - rank(q))) {
            const x = l.i >= n ? edge(n - 1) + 2 * half : l.i === 0 ? edge(0) + 1 : edge(l.i);
            const w = c.measureText(l.text).width;
            const left = l.i === 0 ? x : l.i >= n ? x - w : x - w / 2;
            if (drawn.some(([p, q]) => left < q + 6 && left + w > p - 6)) continue;
            drawn.push([left, left + w]);
            c.textAlign = 'left';
            c.fillText(l.text, left, y);
          }
        }
        if (kind === 'soc') {
          // the top of each charge moment: a dot in the colour of what brought it there, with the percentage
          // above it (below it near the top). A label that would touch the one before it is left out.
          c.font = `500 11px ${family}`;
          c.textAlign = 'center';
          let right = -Infinity;
          for (const top of card._tops) {
            const x = xs.getPixelForValue(top.i);
            const y = ch.scales.y.getPixelForValue(top.soc);
            c.fillStyle = card._color(top.stand);
            c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill();
            const text = `${top.soc} %`;
            const w = c.measureText(text).width;
            if (x - w / 2 < right + 6) continue;
            right = x + w / 2;
            // above the dot when it fits in the canvas, else below; a halo in the card colour keeps it readable on the line
            const ty = y - 19 >= 0 ? y - 8 : y + 16;
            c.lineWidth = 3; c.lineJoin = 'round';
            c.strokeStyle = card._css('--ha-card-background', card._css('--card-background-color', dark ? '#1c1c1c' : '#fff'));
            c.strokeText(text, x, ty);
            c.fillStyle = ink;
            c.fillText(text, x, ty);
          }
        }
        if (kind === 'sun' && card._factor < 1) {
          c.font = `10px ${family}`;
          c.fillStyle = muted;
          c.textAlign = 'right';
          // a halo in the card colour keeps the text readable where it crosses the sun band
          const text = card._txt('sun_factor', { pct: Math.round(card._factor * 100) });
          c.strokeStyle = card._css('--ha-card-background', card._css('--card-background-color', dark ? '#1c1c1c' : '#fff'));
          c.lineWidth = 3; c.lineJoin = 'round';
          c.strokeText(text, a.right, a.top + 9);
          c.fillText(text, a.right, a.top + 9);
        }
        c.restore();
      },
    };

    // after a tap, phones also send a compatibility mouse event: within a second it still counts as touch
    const touched = (native) => {
      if (isTouch(native)) this._lastTouch = performance.now();
      return this._lastTouch !== undefined && performance.now() - this._lastTouch < 1000;
    };
    const pick = (e, ch) => this._select(Math.max(0, Math.min(n - 1, Math.round(ch.scales.x.getValueForPixel(e.x)))), touched(e.native));
    const base = {
      responsive: true, maintainAspectRatio: false, animation: false,
      events: ['click', 'touchstart', 'touchmove', 'mousemove'],
      onClick: (e, els, ch) => pick(e, ch),
      onHover: (e, els, ch) => {
        const type = e.native?.type;
        this._touch = touched(e.native);
        if (type === 'touchmove' || type === 'mousemove') pick(e, ch);
      },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      layout: { padding: { right: 4 } },
    };

    const prices = s.price.filter((v) => v !== null);
    const lo = prices.length ? Math.min(...prices) : 0;
    const hi = prices.length ? Math.max(...prices) : 1;
    const priceMin = lo < 0 ? Math.floor(lo * 20) / 20 : Math.max(0, Math.floor((lo - (hi - lo) * 0.5) * 20) / 20);
    const sunMax = Math.max(1, Math.ceil(Math.max(0, ...s.solarHi)));
    const euro = (v) => `€${this._num(v, 2)}`;

    const [c1, c2, c3] = this._el.canvases;
    const price = new Chart(c1, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { type: 'line', data: s.chargeLimit, borderColor: LIMIT[dark], borderDash: [4, 3], borderWidth: 1.5, pointRadius: 0, stepped: true,
            spanGaps: false, order: 0 },
          { data: s.price, backgroundColor: s.stand.map((k) => this._color(k)), borderRadius: { topLeft: 2, topRight: 2 },
            categoryPercentage: 1, barPercentage: 0.82, order: 1 },
        ],
      },
      options: { ...base, scales: { x: xAxis(22), y: yAxis({ min: priceMin, ticks: { maxTicksLimit: 4, callback: euro } }) } },
      plugins: [lines],
    });
    const sun = new Chart(c2, {
      type: 'line',
      data: {
        labels,
        datasets: [
          { data: s.solarHi, borderWidth: 0, pointRadius: 0, fill: '+1', backgroundColor: 'rgba(237,161,0,0.18)', tension: 0.3 },
          { data: s.solarLo, borderWidth: 0, pointRadius: 0, fill: false, tension: 0.3 },
          { data: s.solar, borderColor: SUN, borderWidth: 2, pointRadius: 0, fill: false, tension: 0.3 },
        ],
      },
      options: { ...base, scales: { x: xAxis(0), y: yAxis({ min: 0, max: sunMax, ticks: { stepSize: sunMax, callback: (v) => (v ? `${v} kW` : '0') } }) } },
      plugins: [lines],
    });
    const soc = new Chart(c3, {
      type: 'line',
      data: { labels, datasets: [{ data: s.soc, borderColor: muted, borderDash: [5, 3], pointRadius: 0, borderWidth: 2, tension: 0.15 }] },
      options: { ...base, scales: { x: xAxis(0), y: yAxis({ min: 0, max: 100, ticks: { stepSize: 50, callback: (v) => `${v}%` } }) } },
      plugins: [lines],
    });
    this._charts = [price, sun, soc];
  }
}

if (!customElements.get('battery-plan-card')) customElements.define('battery-plan-card', BatteryPlanCard);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'battery-plan-card')) {
  window.customCards.push({
    type: 'battery-plan-card',
    name: 'Battery plan',
    description: 'The battery plan per quarter hour, with price, sun and charge.',
    preview: true,
    documentationURL: 'https://github.com/christianvaes/battery-plan-card',
  });
}
