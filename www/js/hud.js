export class HUD {
  constructor() {
    const $ = id => document.getElementById(id);
    this.el = {
      hud: $('hud'),
      crosshair: $('crosshair'),
      hitmarker: $('hitmarker'),
      objectiveText: $('objective-text'),
      objectiveSub: $('objective-sub'),
      capture: $('capture'),
      captureFill: $('capture-fill'),
      captureLabel: $('capture-label'),
      captureSub: $('capture-sub'),
      squadList: $('squad-list'),
      healthFill: $('health-fill'),
      healthNum: $('health-num'),
      lowhp: $('lowhp-note'),
      ammo: $('ammo'),
      reserve: $('reserve'),
      grenades: $('grenades'),
      weaponName: $('weapon-name'),
      reloadHint: $('reload-hint'),
      reviveHint: $('revive-hint'),
      reviveFill: $('revive-fill'),
      toasts: $('toasts'),
      damageFlash: $('damage-flash'),
      suppressNote: $('suppress-note'),
      hurtNote: $('hurt-note'),
    };
    this._flashT = 0;
    this._hmT = 0;
    this._lastSpread = -1;
  }

  show() { this.el.hud.hidden = false; }
  hide() { this.el.hud.hidden = true; }

  setObjective(title, sub) {
    this.el.objectiveText.textContent = title;
    this.el.objectiveSub.textContent = sub;
  }

  setHealth(hp, max) {
    const p = Math.max(0, Math.min(1, hp / max));
    this.el.healthFill.style.width = `${p * 100}%`;
    this.el.healthFill.style.background = p > 0.55
      ? 'linear-gradient(90deg,#6f8f4d,#a3bd72)'
      : p > 0.28
        ? 'linear-gradient(90deg,#b08a3a,#d9a441)'
        : 'linear-gradient(90deg,#8f2f24,#c8432f)';
    this.el.healthNum.textContent = Math.max(0, Math.ceil(hp));
    this.el.lowhp.hidden = p > 0.3;
  }

  setAmmo(ammo, reserve, grenades, reloading) {
    this.el.ammo.textContent = ammo;
    this.el.reserve.textContent = reserve;
    this.el.grenades.textContent = grenades;
    this.el.reloadHint.hidden = !reloading;
  }

  setSpread(deg) {
    if (Math.abs(deg - this._lastSpread) < 0.05) return;
    this._lastSpread = deg;
    const gap = 6 + Math.min(26, deg * 26);
    this.el.crosshair.style.setProperty('--gap', `${gap}px`);
  }

  hitmarker(kill = false) {
    const hm = this.el.hitmarker;
    hm.classList.remove('show', 'kill');
    void hm.offsetWidth;
    hm.classList.add('show');
    if (kill) hm.classList.add('kill');
  }

  toast(text, type = '') {
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = text;
    this.el.toasts.appendChild(t);
    setTimeout(() => {
      t.style.transition = 'opacity 400ms';
      t.style.opacity = '0';
      setTimeout(() => t.remove(), 420);
    }, 2400);
  }

  setSquad(rows) {
    this.el.squadList.innerHTML = rows.map(r =>
      `<div class="squad-row"><span>${r.name}</span><span class="st ${r.cls}">${r.status}</span></div>`
    ).join('');
  }

  setCapture(visible, pct = 0, label = '', sub = '') {
    this.el.capture.hidden = !visible;
    if (!visible) return;
    this.el.captureFill.style.width = `${Math.min(100, pct * 100)}%`;
    if (label) this.el.captureLabel.textContent = label;
    if (sub) this.el.captureSub.textContent = sub;
  }

  setRevive(visible, pct = 0) {
    this.el.reviveHint.hidden = !visible;
    if (visible) this.el.reviveFill.style.setProperty('--p', `${Math.min(100, pct * 100)}%`);
  }

  damageFlash(strength = 1) {
    this._flashT = Math.max(this._flashT, Math.min(1, strength) * 0.65);
  }

  setSuppressed(on) { this.el.suppressNote.hidden = !on; }

  update(dt) {
    if (this._flashT > 0) {
      this._flashT = Math.max(0, this._flashT - dt * 1.8);
      this.el.damageFlash.style.opacity = String(this._flashT);
    }
  }

  showEnd(win, stats) {
    document.getElementById('overlay-end').hidden = false;
    const title = document.getElementById('end-title');
    title.textContent = win ? 'GÖREV TAMAM' : 'GÖREV BAŞARISIZ';
    title.className = win ? 'win' : 'lose';
    document.getElementById('end-text').textContent = win
      ? 'Köprü ele geçirildi. Hat kırıldı.'
      : 'Cephede düştün. Yoldaşlar seni kurtaramadı.';
    document.getElementById('end-stats').innerHTML = stats.map(s =>
      `<div><div class="k">${s.k}</div><div class="v">${s.v}</div></div>`
    ).join('');
  }
}
