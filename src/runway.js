/* runway-section — a 3D ring of shoppable looks.
   Spring physics: critically damped, C = 2*sqrt(K) -> arrives without a bounce.
   Desktop: draggable 3D ring + autoplay + arrow keys. Mobile: pinned scroll section.
   Feet are aligned on one floor via the alpha-channel metrics measured at cutout time. */
(() => {
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mod = (n, m) => ((n % m) + m) % m;
  const nearestAngle = (target, ref) => target + Math.round((ref - target) / TAU) * TAU;
  const money = (n, cur) => `${cur}${n}`;

  class RunwaySection extends HTMLElement {
    connectedCallback() {
      const data = JSON.parse(document.getElementById('catalog').textContent);
      this.data = data;
      this.N = data.looks.length;
      this.STEP = TAU / this.N;
      this.P = 2.6;                       // perspective distance, in ring radii
      this.f0 = this.P / (this.P - 1);    // front scale factor
      this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.K = this.reduced ? 300 : 110;
      this.C = 2 * Math.sqrt(this.K);     // critical damping
      this.AUTO = 4200;
      this.theta = 0; this.thetaT = 0; this.omega = 0;
      this.front = 0; this.lastTick = performance.now(); this.lastUser = -1e9;
      this.dragging = false; this.hoverUI = false; this.bag = 0;
      this.mq = matchMedia('(max-width: 820px)');
      this.build();
      this.onKey = (e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); this.goTo(this.front + 1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); this.goTo(this.front - 1); }
      };
      this.onScroll = () => {
        if (this.mode !== 'scroll') return;
        const top = this.getBoundingClientRect().top + scrollY;
        const span = this.offsetHeight - this.vh;
        const p = span > 0 ? clamp((scrollY - top) / span, 0, 1) : 0;
        this.thetaT = -p * (this.N - 1) * this.STEP;
        this.lastUser = performance.now();
      };
      this.onVis = () => { this.lastTick = performance.now(); };
      addEventListener('keydown', this.onKey);
      addEventListener('scroll', this.onScroll, { passive: true });
      document.addEventListener('visibilitychange', this.onVis);
      this.mq.addEventListener('change', () => this.applyMode());
      this.applyMode();
      this.updateUI(0, true);
      this.ro = new ResizeObserver(() => this.layout());
      this.ro.observe(this.sticky);
      this.prevT = performance.now();
      const tick = (now) => { this.frame(now); this.raf = requestAnimationFrame(tick); };
      this.raf = requestAnimationFrame(tick);
      window.__runway = this;
    }

    disconnectedCallback() {
      cancelAnimationFrame(this.raf);
      this.ro.disconnect();
      removeEventListener('keydown', this.onKey);
      removeEventListener('scroll', this.onScroll);
      document.removeEventListener('visibilitychange', this.onVis);
    }

    build() {
      const d = this.data;
      this.innerHTML = `
        <div class="rw-sticky" role="region" aria-roledescription="carousel" aria-label="${d.heading} — ${this.N} looks">
          <header class="rw-header">
            <div><h1>${d.heading}</h1><p class="rw-sub">${d.sub}</p></div>
            <span class="rw-panel-label">In this look</span>
          </header>
          <div class="rw-looklabel" aria-live="polite">
            <div class="rw-idx"></div><div class="rw-name"></div>
          </div>
          <div class="rw-stage"></div>
          <button class="rw-arrow prev" aria-label="Previous look">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 3 5 8l5 5"/></svg>
          </button>
          <button class="rw-arrow next" aria-label="Next look">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M6 3l5 5-5 5"/></svg>
          </button>
          <div class="rw-panel"></div>
          <div class="rw-buy">
            <div class="rw-total"><span>Total</span><strong></strong></div>
            <button class="rw-cta"></button>
          </div>
          <div class="rw-progress" role="tablist" aria-label="Looks">
            ${d.looks.map((l, i) => `<button class="rw-seg" role="tab" aria-label="Look ${i + 1}: ${l.name}"><span class="rw-fill"></span></button>`).join('')}
            <span class="rw-hint"></span>
          </div>
          <div class="rw-sheet">
            <div class="rw-sheet-top"><span class="rw-sheet-name"></span><span class="rw-sheet-total"></span></div>
            <div class="rw-sheet-grid"></div>
            <button class="rw-cta rw-cta-m"></button>
          </div>
        </div>`;
      this.sticky = this.querySelector('.rw-sticky');
      this.stage = this.querySelector('.rw-stage');
      this.label = this.querySelector('.rw-looklabel');
      this.panel = this.querySelector('.rw-panel');
      this.buy = this.querySelector('.rw-buy');
      this.sheet = this.querySelector('.rw-sheet');
      this.segs = [...this.querySelectorAll('.rw-seg')];
      this.hint = this.querySelector('.rw-hint');
      this.toast = document.createElement('div');
      this.toast.className = 'rw-toast';
      this.toast.setAttribute('role', 'status');
      document.body.appendChild(this.toast);

      this.items = d.looks.map((look, i) => {
        const sh = document.createElement('div');
        sh.className = 'rw-shadow';
        const el = document.createElement('div');
        el.className = 'rw-item';
        const img = document.createElement('img');
        img.src = look.src; img.alt = `${look.name} — full look`; img.draggable = false; img.decoding = 'async';
        img.addEventListener('load', () => el.classList.add('ready'));
        el.appendChild(img);
        this.stage.append(sh, el);
        return { el, sh, img, look, i };
      });

      // drag / click on the ring (desktop)
      this.stage.addEventListener('pointerdown', (e) => this.dragStart(e));
      this.stage.addEventListener('pointermove', (e) => this.dragMove(e));
      this.stage.addEventListener('pointerup', (e) => this.dragEnd(e));
      this.stage.addEventListener('pointercancel', (e) => this.dragEnd(e));
      this.querySelector('.rw-arrow.prev').addEventListener('click', () => this.goTo(this.front - 1));
      this.querySelector('.rw-arrow.next').addEventListener('click', () => this.goTo(this.front + 1));
      this.segs.forEach((s, i) => s.addEventListener('click', () => this.goTo(i)));
      for (const zone of [this.panel, this.buy, this.sheet]) {
        zone.addEventListener('pointerenter', () => { this.hoverUI = true; });
        zone.addEventListener('pointerleave', () => { this.hoverUI = false; });
      }
      this.buy.querySelector('.rw-cta').addEventListener('click', () => this.addAll(this.buy.querySelector('.rw-cta')));
      this.sheet.querySelector('.rw-cta').addEventListener('click', () => this.addAll(this.sheet.querySelector('.rw-cta')));
    }

    applyMode() {
      this.mode = this.mq.matches ? 'scroll' : 'ring';
      this.hint.textContent = this.mode === 'scroll' ? 'Scroll to spin' : 'Drag · ← →';
      this.style.height = this.mode === 'scroll' ? `${innerHeight + (this.N - 1) * innerHeight * 0.85}px` : '100svh';
      this.layout();
      if (this.mode === 'scroll') this.onScroll();
      else this.thetaT = nearestAngle(-this.front * this.STEP, this.thetaT);
    }

    layout() {
      const vw = this.sticky.clientWidth, vh = this.sticky.clientHeight;
      this.vw = vw; this.vh = vh;
      const mobile = this.mode === 'scroll';
      this.Hm = mobile ? vh * 0.5 : vh * 0.76;
      const sheetH = mobile ? this.sheet.offsetHeight : 0;
      this.floorY = mobile ? vh - sheetH - 16 : vh * 0.88;
      this.unit = mobile ? clamp(vw * 0.34, 110, 210) : clamp(vw * 0.32, 210, 520);
      this.liftMax = vh * (mobile ? 0.03 : 0.05);
      for (const it of this.items) {
        const m = it.look.metrics;
        const Wm = this.Hm * (m.w / m.h);
        it.Wm = Wm;
        it.el.style.width = `${Wm}px`;
        it.el.style.height = `${this.Hm}px`;
        it.el.style.left = `${vw / 2 - Wm / 2}px`;
        it.el.style.top = `${this.floorY - m.feet * this.Hm}px`;
        it.el.style.transformOrigin = `50% ${m.feet * 100}%`;
        const sw = m.footW * Wm * 1.4, sh = sw * 0.17;
        it.sh.style.width = `${sw}px`; it.sh.style.height = `${sh}px`;
        it.sh.style.left = `${vw / 2 - sw / 2 + (m.footCx - 0.5) * Wm}px`;
        it.sh.style.top = `${this.floorY - sh / 2}px`;
      }
      this.sticky.style.setProperty('--arrow-x', `${clamp(vw / 2 - this.unit * 0.4 - 21, 18, vw / 2 - 60)}px`);
      this.placePins();
    }

    /* ---------- physics + projection ---------- */
    frame(now) {
      const dt = clamp((now - this.prevT) / 1000, 0.001, 0.033);
      this.prevT = now;
      // critically damped spring toward target angle
      const acc = -this.K * (this.theta - this.thetaT) - this.C * this.omega;
      this.omega += acc * dt;
      this.theta += this.omega * dt;

      const settled = Math.abs(this.theta - this.thetaT) < 0.015 && Math.abs(this.omega) < 0.08;
      this.sticky.classList.toggle('rw-pins-on', settled && !this.dragging);

      for (const it of this.items) {
        const wrapped = mod(this.theta + it.i * this.STEP + Math.PI, TAU) - Math.PI;
        const a = wrapped * 0.5;            // compressed ring: back models spread outward, like the film
        const x = Math.sin(a), z = Math.cos(a);
        const f = this.P / (this.P - z);
        const s = f / this.f0;
        const t = (z + 1) / 2;
        const sx = x * f * this.unit;
        const lift = (1 - t) * this.liftMax;
        const fade = clamp((Math.PI - Math.abs(wrapped)) / 0.54, 0, 1); // the 6th look slips behind
        it.s = s; it.sx = sx; it.lift = lift; it.t = t;
        it.el.style.transform = `translate3d(${sx}px, ${-lift}px, 0) scale(${s})`;
        it.el.style.opacity = it.el.classList.contains('ready') ? ((0.5 + 0.5 * t) * fade).toFixed(3) : 0;
        it.el.style.zIndex = 100 + Math.round(t * 100);
        it.el.style.filter = t < 0.97 ? `blur(${((1 - t) * 1.6).toFixed(2)}px) saturate(${(0.9 + 0.1 * t).toFixed(2)})` : 'none';
        it.el.classList.toggle('front', it.i === this.front);
        it.sh.style.transform = `translate3d(${sx}px, ${-lift}px, 0) scale(${s})`;
        it.sh.style.opacity = ((0.35 + 0.5 * t) * fade).toFixed(3);
        it.sh.style.zIndex = 90 + Math.round(t * 100);
      }

      // autoplay (ring mode only)
      const idx = mod(Math.round(-this.thetaT / this.STEP), this.N);
      if (idx !== this.front) { this.front = idx; this.updateUI(idx); }
      const paused = this.mode !== 'ring' || this.dragging || this.hoverUI || this.reduced ||
        document.hidden || now - this.lastUser < 5000;
      if (paused) this.lastTick = now;
      const p = clamp((now - this.lastTick) / this.AUTO, 0, 1);
      this.segs.forEach((s, i) => {
        s.classList.toggle('done', i < this.front);
        s.setAttribute('aria-selected', i === this.front ? 'true' : 'false');
        s.querySelector('.rw-fill').style.width = i === this.front ? `${(this.mode === 'ring' ? p : 1) * 100}%` : (i < this.front ? '100%' : '0%');
      });
      if (this.mode === 'ring' && !paused && p >= 1) { this.lastTick = now; this.goTo(this.front + 1, true); }
    }

    goTo(index, auto = false) {
      const target = -index * this.STEP;
      this.thetaT = nearestAngle(target, this.thetaT);
      this.lastTick = performance.now();
      if (!auto) this.lastUser = performance.now();
    }

    /* ---------- drag ---------- */
    dragStart(e) {
      if (this.mode !== 'ring') return;
      if (e.target.closest('.rw-pin, .rw-tip')) return;
      this.dragging = true;
      this.dragMoved = 0;
      this.dragX = e.clientX;
      this.dragTheta = this.thetaT;
      this.dragVel = 0;
      this.dragLastT = performance.now();
      this.stage.classList.add('dragging');
      this.stage.setPointerCapture(e.pointerId);
      this.lastUser = performance.now();
    }
    dragMove(e) {
      if (!this.dragging) return;
      const dx = e.clientX - this.dragX;
      this.dragMoved = Math.max(this.dragMoved, Math.abs(dx));
      const next = this.dragTheta + dx * 0.0042;
      const now = performance.now();
      const dt = Math.max(8, now - this.dragLastT) / 1000;
      this.dragVel = 0.6 * this.dragVel + 0.4 * (next - this.thetaT) / dt;
      this.dragLastT = now;
      this.thetaT = next;
      this.lastUser = now;
    }
    dragEnd(e) {
      if (!this.dragging) return;
      this.dragging = false;
      this.stage.classList.remove('dragging');
      this.lastUser = performance.now();
      if (this.dragMoved < 6) {
        // click: bring a side model to the front
        const r = this.sticky.getBoundingClientRect();
        const px = e.clientX - r.left, py = e.clientY - r.top;
        let hit = -1, best = -1;
        for (const it of this.items) {
          const cx = this.vw / 2 + it.sx, w = it.Wm * it.s, h = this.Hm * it.s;
          const top = this.floorY - it.lift - it.look.metrics.feet * h;
          if (px > cx - w / 2 && px < cx + w / 2 && py > top && py < top + h && it.t > best) { best = it.t; hit = it.i; }
        }
        if (hit >= 0 && hit !== this.front) this.goTo(hit);
        this.thetaT = nearestAngle(-this.front * this.STEP, this.thetaT);
        return;
      }
      const projected = this.thetaT + this.dragVel * 0.1;
      this.thetaT = Math.round(projected / this.STEP) * this.STEP;
    }

    /* ---------- UI ---------- */
    updateUI(idx, first = false) {
      const d = this.data, look = d.looks[idx], cur = d.currency;
      this.label.querySelector('.rw-idx').textContent = `Look ${String(idx + 1).padStart(2, '0')} / ${String(this.N).padStart(2, '0')}`;
      this.label.querySelector('.rw-name').textContent = look.name;
      this.panel.innerHTML = look.articles.map((a, j) => `
        <button class="rw-row" data-j="${j}">
          <img src="${a.thumb}" alt="${a.name}">
          <span><span class="rw-row-name">${a.name}</span><br><span class="rw-row-price">${money(a.price, cur)}</span></span>
        </button>`).join('');
      this.buy.querySelector('.rw-total strong').textContent = money(look.total, cur);
      const cta = this.buy.querySelector('.rw-cta');
      cta.classList.remove('added');
      cta.textContent = `${d.cta} — ${money(look.total, cur)}`;
      this.sheet.querySelector('.rw-sheet-name').textContent = look.name;
      this.sheet.querySelector('.rw-sheet-total').innerHTML = `Total <strong>${money(look.total, cur)}</strong>`;
      this.sheet.querySelector('.rw-sheet-grid').innerHTML = look.articles.map((a, j) => `
        <button class="rw-chip" data-j="${j}">
          <img src="${a.thumb}" alt="${a.name}">
          <span class="rw-chip-name">${a.name}</span>
          <span class="rw-chip-price">${money(a.price, cur)}</span>
        </button>`).join('');
      const ctaM = this.sheet.querySelector('.rw-cta');
      ctaM.classList.remove('added');
      ctaM.textContent = `${d.cta} — ${money(look.total, cur)}`;
      // panel row <-> pin highlight
      this.panel.querySelectorAll('.rw-row').forEach((row) => {
        const j = +row.dataset.j;
        row.addEventListener('pointerenter', () => this.pinEls?.[j]?.classList.add('hot'));
        row.addEventListener('pointerleave', () => this.pinEls?.[j]?.classList.remove('hot'));
        row.addEventListener('click', () => {
          const pin = this.pinEls?.[j];
          if (!pin) return;
          pin.classList.add('open');
          setTimeout(() => pin.classList.remove('open'), 1800);
        });
      });
      this.sheet.querySelectorAll('.rw-chip').forEach((chip) => {
        chip.addEventListener('click', () => this.addOne(look.articles[+chip.dataset.j]));
      });
      if (!first) {
        for (const el of [this.label, this.panel]) {
          el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap');
        }
      }
      this.placePins();
      if (this.mode === 'scroll') this.layout();
    }

    placePins() {
      this.pinEls?.forEach((p) => p.remove());
      this.pinEls = [];
      const it = this.items[this.front];
      if (!it) return;
      const cur = this.data.currency;
      it.look.articles.forEach((a, j) => {
        const pin = document.createElement('button');
        pin.className = 'rw-pin';
        pin.style.left = `${a.pin[0] * it.Wm}px`;
        pin.style.top = `${a.pin[1] * this.Hm}px`;
        pin.setAttribute('aria-label', `${a.name}, ${money(a.price, cur)}`);
        pin.innerHTML = `<span class="rw-dot"></span>
          <span class="rw-tip" role="tooltip">
            <span class="rw-tip-name">${a.name}</span>
            <span class="rw-tip-row"><span class="rw-tip-price">${money(a.price, cur)}</span>
            <button class="rw-tip-add" tabindex="-1">Add +</button></span>
          </span>`;
        pin.addEventListener('pointerenter', () => { this.hoverUI = true; });
        pin.addEventListener('pointerleave', () => { this.hoverUI = false; });
        pin.addEventListener('click', (e) => {
          e.stopPropagation();
          if (e.target.closest('.rw-tip-add')) { this.addOne(a); return; }
          const open = pin.classList.contains('open');
          this.pinEls.forEach((p) => p.classList.remove('open'));
          pin.classList.toggle('open', !open);
          this.lastUser = performance.now();
        });
        it.el.appendChild(pin);
        this.pinEls.push(pin);
      });
    }

    /* ---------- cart ---------- */
    addOne(a) {
      this.bag += 1;
      this.showToast(`${a.name} added — ${money(a.price, this.data.currency)}`);
    }
    addAll(btn) {
      const look = this.data.looks[this.front];
      this.bag += look.articles.length;
      this.showToast(`${look.articles.length} pieces added — ${money(look.total, this.data.currency)} · Bag ${this.bag}`);
      const original = btn.textContent;
      btn.classList.add('added');
      btn.textContent = `Added to bag ✓ (${this.bag})`;
      clearTimeout(this.ctaTimer);
      this.ctaTimer = setTimeout(() => { btn.classList.remove('added'); btn.textContent = original; }, 1900);
      this.lastUser = performance.now();
    }
    showToast(msg) {
      this.toast.textContent = msg;
      this.toast.classList.add('show');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.toast.classList.remove('show'), 2400);
    }
  }

  customElements.define('runway-section', RunwaySection);
})();
