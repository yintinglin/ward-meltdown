/**
 * CloseupMiniGame: Top-down 2D Canvas close-up swipe mini-game for
 * 'drawer' (翻亂護理站抽屜) and 'cabinet' (翻亂病人床旁櫃).
 */

const DRAWER_ITEMS = [
  { kind: 'tube', label: '紫頭採檢管', color: '#8b5cf6', w: 62, h: 18 },
  { kind: 'tube', label: '紅頭採檢管', color: '#ef4444', w: 62, h: 18 },
  { kind: 'tube', label: '藍頭採檢管', color: '#38bdf8', w: 62, h: 18 },
  { kind: 'stamp', label: '醫師章', color: '#b45309', w: 40, h: 40 },
  { kind: 'folder', label: '黃色病歷夾', color: '#f59e0b', w: 74, h: 54 },
  { kind: 'folder', label: '藍色病歷夾', color: '#0284c7', w: 72, h: 52 },
  { kind: 'sticky', label: '黃色便利貼', color: '#fde047', w: 46, h: 46 },
  { kind: 'sticky', label: '綠色便利貼', color: '#86efac', w: 44, h: 44 },
  { kind: 'reader', label: '健保讀卡機', color: '#334155', w: 66, h: 48 },
  { kind: 'pen', label: '藍原子筆', color: '#2563eb', w: 64, h: 14 },
  { kind: 'pen', label: '紅批改筆', color: '#dc2626', w: 60, h: 14 },
  { kind: 'rx', label: '處方箋', color: '#f8fafc', w: 56, h: 68 },
  { kind: 'stethoscope', label: '聽診器', color: '#0f172a', w: 60, h: 52 },
  { kind: 'tape', label: '透氣膠帶', color: '#e2e8f0', w: 40, h: 40 }
];

const CABINET_ITEMS = [
  { kind: 'tissue', label: '抽取式衛生紙', color: '#fbcfe8', w: 78, h: 48 },
  { kind: 'apple', label: '紅蘋果', color: '#ef4444', w: 40, h: 40 },
  { kind: 'orange', label: '橘子', color: '#fb923c', w: 38, h: 38 },
  { kind: 'thermos', label: '不鏽鋼保溫瓶', color: '#94a3b8', w: 34, h: 72 },
  { kind: 'medcup', label: '白色藥杯', color: '#f8fafc', w: 34, h: 34 },
  { kind: 'medcup', label: '藥杯', color: '#fde047', w: 34, h: 34 },
  { kind: 'wipes', label: '濕紙巾包', color: '#7dd3fc', w: 70, h: 44 },
  { kind: 'apple', label: '大蘋果', color: '#dc2626', w: 42, h: 42 },
  { kind: 'thermos', label: '保溫水壺', color: '#0284c7', w: 36, h: 68 },
  { kind: 'glasses', label: '老花眼鏡', color: '#475569', w: 58, h: 24 },
  { kind: 'banana', label: '香蕉', color: '#facc15', w: 56, h: 24 },
  { kind: 'newspaper', label: '報紙', color: '#cbd5e1', w: 72, h: 54 },
  { kind: 'wipes', label: '酒精濕巾', color: '#6ee7b7', w: 66, h: 42 },
  { kind: 'orange', label: '柑橘', color: '#f97316', w: 36, h: 36 }
];

function drawVectorItem(ctx, item) {
  const { kind, color, w, h } = item;

  // Soft drop shadow beneath item
  ctx.save();
  ctx.translate(3, 5);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.34)';
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 8);
  ctx.fill();
  ctx.restore();

  switch (kind) {
    case 'tube': {
      // Glass blood collection tube + colored rubber cap + blood fill + label
      ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 12, -h / 2 + 2, w - 14, h - 4, [2, 8, 8, 2]);
      ctx.fill();
      ctx.stroke();

      // Blood/serum inside
      ctx.fillStyle = color === '#8b5cf6' ? '#991b1b' : '#b91c1c';
      ctx.fillRect(-w / 2 + 28, -h / 2 + 4, w - 34, h - 8);

      // White paper label
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-6, -h / 2 + 3, 18, h - 6);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-3, -2, 12, 2);
      ctx.fillRect(-3, 2, 9, 2);

      // Colored rubber cap
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, 16, h, 4);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'stamp': {
      // Wooden physician stamp (top-down / angled)
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 8);
      ctx.fill();
      ctx.stroke();

      // Turned wooden knob in center
      const knob = ctx.createRadialGradient(-3, -3, 2, 0, 0, w * 0.34);
      knob.addColorStop(0, '#f59e0b');
      knob.addColorStop(1, '#92400e');
      ctx.fillStyle = knob;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Red ink rim hint
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(-w / 2 + 4, h / 2 - 5, w - 8, 4);
      break;
    }

    case 'folder': {
      // Manila / blue chart folder with tab & white papers peeking out
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w / 2 + 6, -h / 2 + 4, w - 10, h - 10);

      ctx.fillStyle = color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2 + 6, w, h - 6, 5);
      ctx.fill();
      ctx.stroke();

      // Folder tab
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 4, -h / 2, 26, 10, 3);
      ctx.fill();
      ctx.stroke();

      // Label stripe
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w / 2 + 10, -4, w - 20, 12);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-w / 2 + 14, 0, w - 28, 3);
      break;
    }

    case 'sticky': {
      // Sticky note with curled corner & scribbles
      ctx.fillStyle = color;
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-w / 2, -h / 2);
      ctx.lineTo(w / 2, -h / 2);
      ctx.lineTo(w / 2, h / 2 - 10);
      ctx.lineTo(w / 2 - 10, h / 2);
      ctx.lineTo(-w / 2, h / 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Curled corner shadow
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.beginPath();
      ctx.moveTo(w / 2, h / 2 - 10);
      ctx.lineTo(w / 2 - 10, h / 2 - 10);
      ctx.lineTo(w / 2 - 10, h / 2);
      ctx.closePath();
      ctx.fill();

      // Scribble lines
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.6;
      for (let ly = -10; ly <= 10; ly += 8) {
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 7, ly);
        ctx.lineTo(w / 2 - 10, ly + (ly === 0 ? 2 : -1));
        ctx.stroke();
      }
      break;
    }

    case 'reader': {
      // NHI IC Card Reader
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 8);
      ctx.fill();
      ctx.stroke();

      // Green LED
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(w / 2 - 10, -h / 2 + 10, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Inserted NHI IC Card
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 10, -4, w - 20, h / 2 + 4, 4);
      ctx.fill();
      // Gold chip
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-w / 2 + 16, 4, 12, 9);
      break;
    }

    case 'pen': {
      // Click pen with silver tip & clip
      ctx.fillStyle = color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 8, -h / 2 + 2, w - 14, h - 4, 4);
      ctx.fill();
      ctx.stroke();

      // Silver tip
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(w / 2 - 6, -h / 2 + 3);
      ctx.lineTo(w / 2 + 3, 0);
      ctx.lineTo(w / 2 - 6, h / 2 - 3);
      ctx.closePath();
      ctx.fill();

      // Pocket clip
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-w / 2 + 12, -h / 2, 18, 3);
      break;
    }

    case 'rx': {
      // Prescription pad
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0284c7';
      ctx.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, 10);
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 13px serif';
      ctx.textAlign = 'left';
      ctx.fillText('Rx', -w / 2 + 7, -h / 2 + 28);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      for (let y = 4; y <= 22; y += 8) {
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 8, y);
        ctx.lineTo(w / 2 - 8, y);
        ctx.stroke();
      }
      break;
    }

    case 'stethoscope': {
      // Coiled black tubing + metallic chestpiece
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(-4, -2, 18, 0.2, Math.PI * 1.75);
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(14, 10, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(14, 10, 5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'tape': {
      // Medical tape roll
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'tissue': {
      // Pastel tissue box with protruding ruffled white tissue
      ctx.fillStyle = color;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2 + 4, w, h - 4, 8);
      ctx.fill();
      ctx.stroke();

      // Oval slot
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.ellipse(0, 2, 22, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Protruding white tissue
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-16, 2);
      ctx.quadraticCurveTo(-8, -22, 2, -16);
      ctx.quadraticCurveTo(14, -24, 18, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'apple':
    case 'orange': {
      // Shiny fruit with highlight & green leaf
      const grad = ctx.createRadialGradient(-6, -6, 3, 0, 0, w * 0.48);
      grad.addColorStop(0, kind === 'apple' ? '#fca5a5' : '#fed7aa');
      grad.addColorStop(0.35, color);
      grad.addColorStop(1, kind === 'apple' ? '#991b1b' : '#c2410c');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 2, w * 0.44, 0, Math.PI * 2);
      ctx.fill();

      // Stem & leaf
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -w * 0.36);
      ctx.lineTo(2, -w * 0.5);
      ctx.stroke();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.ellipse(8, -w * 0.42, 7, 3.5, -0.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'thermos': {
      // Stainless steel thermos with metallic sheen & screw cap
      const tg = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      tg.addColorStop(0, '#64748b');
      tg.addColorStop(0.35, '#f1f5f9');
      tg.addColorStop(0.7, color);
      tg.addColorStop(1, '#334155');
      ctx.fillStyle = tg;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2 + 12, w, h - 12, 8);
      ctx.fill();
      ctx.stroke();

      // Cap
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 4, -h / 2, w - 8, 14, 4);
      ctx.fill();
      break;
    }

    case 'medcup': {
      // White med cup with colorful pills inside
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.34, 0, Math.PI * 2);
      ctx.stroke();

      // Pills
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.roundRect(-8, -5, 10, 5, 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(5, 4, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(-4, 6, 3.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'wipes': {
      // Wet-wipes pack with flip-top lid
      ctx.fillStyle = color;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 9);
      ctx.fill();
      ctx.stroke();

      // White stripe & oval lid
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(-w / 2 + 6, -h / 2 + 8, w - 12, 8);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#64748b';
      ctx.beginPath();
      ctx.ellipse(0, 4, 18, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'glasses': {
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 3;
      ctx.fillStyle = 'rgba(186, 230, 253, 0.45)';
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 2, -h / 2 + 2, 22, h - 4, 6);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(w / 2 - 24, -h / 2 + 2, 22, h - 4, 6);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(4, 0);
      ctx.stroke();
      break;
    }

    case 'banana': {
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#a16207';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-w / 2, 6);
      ctx.quadraticCurveTo(0, -16, w / 2, 6);
      ctx.quadraticCurveTo(0, -2, -w / 2, 6);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'newspaper': {
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-w / 2 + 6, -h / 2 + 6, w - 12, 10);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-w / 2 + 6, -h / 2 + 20, 26, 24);
      ctx.fillStyle = '#64748b';
      for (let y = -h / 2 + 22; y < h / 2 - 6; y += 6) {
        ctx.fillRect(2, y, w / 2 - 8, 3);
      }
      break;
    }

    default: {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      ctx.fill();
      break;
    }
  }
}

export class CloseupMiniGame {
  constructor({ modalEl, canvasEl, titleEl, progressEl, closeBtnEl, sound, onComplete }) {
    this.modalEl = modalEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl ? canvasEl.getContext('2d') : null;
    this.titleEl = titleEl;
    this.progressEl = progressEl;
    this.closeBtnEl = closeBtnEl;
    this.sound = sound;
    this.onComplete = onComplete || (() => {});

    this.active = false;
    this.type = 'drawer';
    this.items = [];
    this.trails = [];
    this.particles = [];
    this.flungCount = 0;
    this.goalCount = 11;
    this.completed = false;

    this._rafId = null;
    this._lastTime = 0;
    this._pointerDown = false;
    this._lastPointer = null;
    this._pointerVel = { x: 0, y: 0 };

    this._bindEvents();
  }

  isOpen() {
    return this.active;
  }

  _bindEvents() {
    if (this.closeBtnEl) {
      this.closeBtnEl.addEventListener('click', () => this.close(true));
    }
    if (!this.canvasEl) return;

    const getPos = (e) => {
      const rect = this.canvasEl.getBoundingClientRect();
      const scaleX = this.canvasEl.width / rect.width;
      const scaleY = this.canvasEl.height / rect.height;
      return {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY
      };
    };

    this.canvasEl.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      try {
        this.canvasEl.setPointerCapture(e.pointerId);
      } catch {}
      const pos = getPos(e);
      this._pointerDown = true;
      this._lastPointer = pos;
      this._swipeAccum = 0;
      this._pointerVel = { x: 0, y: 0 };
      this._tapFlingAt(pos.x, pos.y);
    });

    this.canvasEl.addEventListener('pointermove', (e) => {
      if (!this.active || !this._pointerDown) return;
      const pos = getPos(e);
      if (this._lastPointer) {
        const dx = pos.x - this._lastPointer.x;
        const dy = pos.y - this._lastPointer.y;
        const segLen = Math.hypot(dx, dy);
        this._swipeAccum = (this._swipeAccum || 0) + segLen;
        this._pointerVel = { x: dx * 36, y: dy * 36 };
        this.trails.push({ x1: this._lastPointer.x, y1: this._lastPointer.y, x2: pos.x, y2: pos.y, life: 0.24 });
        this._swipeSegment(this._lastPointer, pos, this._pointerVel);
      }
      this._lastPointer = pos;
    });

    const endPointer = () => {
      this._pointerDown = false;
      this._lastPointer = null;
    };
    this.canvasEl.addEventListener('pointerup', endPointer);
    this.canvasEl.addEventListener('pointercancel', endPointer);
  }

  open(type = 'drawer') {
    this.type = type === 'cabinet' ? 'cabinet' : 'drawer';
    this.active = true;
    this.completed = false;
    this.flungCount = 0;
    this.trails = [];
    this.particles = [];

    const template = this.type === 'drawer' ? DRAWER_ITEMS : CABINET_ITEMS;
    const w = this.canvasEl ? this.canvasEl.width : 520;
    const h = this.canvasEl ? this.canvasEl.height : 320;
    const padX = 76;
    const padY = 66;

    this.items = template.map((tpl, idx) => ({
      id: idx,
      ...tpl,
      x: padX + Math.random() * (w - padX * 2),
      y: padY + Math.random() * (h - padY * 2),
      vx: 0,
      vy: 0,
      rot: (Math.random() - 0.5) * 1.1,
      vRot: 0,
      flung: false,
      out: false
    }));

    this.goalCount = Math.ceil(this.items.length * 0.8);

    if (this.titleEl) {
      this.titleEl.textContent = this.type === 'drawer' ? '翻亂護理站抽屜' : '翻亂病人床旁櫃';
    }
    this._updateProgressUI();

    if (this.modalEl) {
      this.modalEl.classList.remove('hidden');
    }

    this._lastTime = performance.now();
    this._loop(this._lastTime);
  }

  close(fromUser = false) {
    if (!this.active) return;
    this.active = false;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this.modalEl) {
      this.modalEl.classList.add('hidden');
    }
    if (fromUser && !this.completed && this.flungCount >= 5) {
      this._finish();
    }
  }

  swipeAll() {
    if (!this.active) return;
    for (const item of this.items) {
      if (!item.flung) {
        const ang = Math.random() * Math.PI * 2;
        this._flingItem(item, Math.cos(ang) * 980, Math.sin(ang) * 980);
      }
    }
  }

  _tapFlingAt(px, py) {
    let hit = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (item.out) continue;
      const dist = Math.hypot(item.x - px, item.y - py);
      if (dist < Math.max(item.w, item.h) * 0.92 + 24) {
        const ang = Math.atan2(item.y - 160, item.x - 260) + (Math.random() - 0.5) * 0.7;
        this._flingItem(item, Math.cos(ang) * 960, Math.sin(ang) * 960 - 120);
        if (++hit >= 2) break;
      }
    }
  }

  _swipeSegment(p1, p2, vel) {
    const speed = Math.hypot(vel.x, vel.y);
    const segDx = p2.x - p1.x;
    const segDy = p2.y - p1.y;
    const segLenSq = segDx * segDx + segDy * segDy;
    // Forgiving mobile-friendly threshold: >= 22px cumulative drag or quick segment
    if (this._swipeAccum < 22 && speed < 55) return;

    let dirX = segDx;
    let dirY = segDy;
    const dirLen = Math.hypot(dirX, dirY);
    if (dirLen > 0.01) {
      dirX /= dirLen;
      dirY /= dirLen;
    } else {
      dirX = 1;
      dirY = 0;
    }

    for (const item of this.items) {
      if (item.out) continue;
      // Closest point on segment (p1, p2) to item center
      let t = 0.5;
      if (segLenSq > 0.0001) {
        t = Math.max(0, Math.min(1, ((item.x - p1.x) * segDx + (item.y - p1.y) * segDy) / segLenSq));
      }
      const cx = p1.x + t * segDx;
      const cy = p1.y + t * segDy;
      const dist = Math.hypot(item.x - cx, item.y - cy);
      const hitRadius = Math.max(item.w, item.h) * 0.95 + 42;
      if (dist <= hitRadius) {
        const baseSpeed = Math.max(820, Math.min(1380, speed * 1.25));
        const vx = Math.max(-1380, Math.min(1380, dirX * baseSpeed + (Math.random() - 0.5) * 260));
        const vy = Math.max(-1380, Math.min(1380, dirY * baseSpeed + (Math.random() - 0.5) * 260));
        this._flingItem(item, vx, vy);
      }
    }
  }

  _flingItem(item, vx, vy) {
    item.vx = vx;
    item.vy = vy;
    item.vRot = (Math.random() - 0.5) * 18;
    if (!item.flung) {
      item.flung = true;
      this.flungCount++;
      this._updateProgressUI();
      if (this.sound) this.sound.playSwipeItem();

      for (let i = 0; i < 8; i++) {
        this.particles.push({
          x: item.x,
          y: item.y,
          vx: (Math.random() - 0.5) * 320,
          vy: (Math.random() - 0.5) * 320,
          r: 2.5 + Math.random() * 3,
          color: item.color,
          life: 0.4
        });
      }

      if (!this.completed && this.flungCount >= this.goalCount) {
        this._finish();
      }
    }
  }

  _finish() {
    this.completed = true;
    if (this.sound) this.sound.playMissionDone();
    const bonus = 40000 + this.flungCount * 2000;
    const result = { type: this.type, count: this.flungCount, bonus };
    setTimeout(() => {
      this.close(false);
      this.onComplete(result);
    }, 420);
  }

  _updateProgressUI() {
    if (this.progressEl) {
      this.progressEl.textContent = `${Math.min(this.flungCount, this.goalCount)} / ${this.goalCount}`;
    }
  }

  _loop(now) {
    if (!this.active) return;
    const dt = Math.min(0.05, (now - this._lastTime) / 1000);
    this._lastTime = now;
    this._update(dt);
    this._draw();
    this._rafId = requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt) {
    const w = this.canvasEl ? this.canvasEl.width : 520;
    const h = this.canvasEl ? this.canvasEl.height : 320;

    for (const item of this.items) {
      if (item.out) continue;
      item.x += item.vx * dt;
      item.y += item.vy * dt;
      item.rot += item.vRot * dt;
      item.vx *= Math.pow(0.36, dt);
      item.vy *= Math.pow(0.36, dt);
      item.vRot *= Math.pow(0.42, dt);

      // Gentle bounce off tray edges if moving slowly; fast flings fly right out!
      const speed = Math.hypot(item.vx, item.vy);
      if (speed < 360) {
        if (item.x < 34) { item.x = 34; item.vx = Math.abs(item.vx) * 0.65; }
        if (item.x > w - 34) { item.x = w - 34; item.vx = -Math.abs(item.vx) * 0.65; }
        if (item.y < 34) { item.y = 34; item.vy = Math.abs(item.vy) * 0.65; }
        if (item.y > h - 34) { item.y = h - 34; item.vy = -Math.abs(item.vy) * 0.65; }
      } else if (item.flung && (item.x < -45 || item.x > w + 45 || item.y < -45 || item.y > h + 45)) {
        item.out = true;
      }
    }

    for (let i = this.trails.length - 1; i >= 0; i--) {
      this.trails[i].life -= dt;
      if (this.trails[i].life <= 0) this.trails.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  _draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;

    ctx.clearRect(0, 0, w, h);

    // Rich brushed-metal (drawer) or warm wood-grain (cabinet) interior
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (this.type === 'drawer') {
      grad.addColorStop(0, '#475569');
      grad.addColorStop(0.5, '#3b4759');
      grad.addColorStop(1, '#293548');
    } else {
      grad.addColorStop(0, '#9a5b25');
      grad.addColorStop(0.5, '#854d1e');
      grad.addColorStop(1, '#6b3b14');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle surface grain / brushed streaks
    ctx.strokeStyle = this.type === 'drawer' ? 'rgba(255,255,255,0.04)' : 'rgba(40,18,4,0.14)';
    ctx.lineWidth = 1.5;
    for (let y = 12; y < h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + (this.type === 'drawer' ? 0 : Math.sin(y) * 3));
      ctx.stroke();
    }

    // Inner recessed shadow around tray walls
    const innerShadow = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, w * 0.68);
    innerShadow.addColorStop(0, 'rgba(0,0,0,0)');
    innerShadow.addColorStop(1, 'rgba(2,6,23,0.45)');
    ctx.fillStyle = innerShadow;
    ctx.fillRect(0, 0, w, h);

    // Outer tray lip & recessed compartment dividers
    ctx.strokeStyle = this.type === 'drawer' ? '#94a3b8' : '#b45309';
    ctx.lineWidth = 8;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.strokeStyle = 'rgba(2, 6, 23, 0.35)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w * 0.35, 20);
    ctx.lineTo(w * 0.35, h - 20);
    ctx.moveTo(w * 0.68, 20);
    ctx.lineTo(w * 0.68, h - 20);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.35 + 3, 20);
    ctx.lineTo(w * 0.35 + 3, h - 20);
    ctx.moveTo(w * 0.68 + 3, 20);
    ctx.lineTo(w * 0.68 + 3, h - 20);
    ctx.stroke();

    // Crisply illustrated vector items
    for (const item of this.items) {
      if (item.out) continue;
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.rotate(item.rot);
      drawVectorItem(ctx, item);
      ctx.restore();
    }

    // Swipe trails
    for (const t of this.trails) {
      ctx.strokeStyle = `rgba(253, 224, 71, ${t.life / 0.22})`;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(t.x1, t.y1);
      ctx.lineTo(t.x2, t.y2);
      ctx.stroke();
    }

    // Scatter burst particles
    for (const p of this.particles) {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, p.life / 0.4);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r || 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (this.completed) {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.9)';
      ctx.fillRect(0, h / 2 - 36, w, 72);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('翻亂成功！+BONUS', w / 2, h / 2);
    }
  }
}
