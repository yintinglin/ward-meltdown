/**
 * CloseupMiniGame: High-DPI interactive Canvas close-up rummage mini-game for
 * 'drawer' (翻亂護理站抽屜) and 'cabinet' (翻亂病人床旁櫃).
 */

const LOGICAL_W = 560;
const LOGICAL_H = 420;
const SWIPE_RADIUS = 64; // 58-68px generous swipe radius

const DRAWER_ITEMS = [
  { kind: 'folder', label: '藍色病歷夾', color: '#0284c7', w: 92, h: 66, value: 4500 },
  { kind: 'clipboard', label: '護理紀錄板', color: '#b45309', w: 72, h: 92, value: 4000 },
  { kind: 'glovebox', label: '藍色手套盒', color: '#0ea5e9', w: 88, h: 52, value: 3800 },
  { kind: 'ivbag', label: '點滴瓶', color: '#bae6fd', w: 54, h: 82, value: 4200 },
  { kind: 'pillbottle', label: '橘白藥罐', color: '#f97316', w: 38, h: 60, value: 3200 },
  { kind: 'tube', label: '紫頭採血管', color: '#8b5cf6', w: 70, h: 20, value: 2800 },
  { kind: 'tube', label: '紅頭採血管', color: '#ef4444', w: 70, h: 20, value: 2800 },
  { kind: 'syringe', label: '針筒', color: '#e2e8f0', w: 78, h: 24, value: 3400 },
  { kind: 'gauze', label: '無菌紗布包', color: '#f8fafc', w: 58, h: 56, value: 2600 },
  { kind: 'alcoholpad', label: '酒精棉片', color: '#38bdf8', w: 46, h: 46, value: 2200 },
  { kind: 'alcoholpad', label: '酒精棉片', color: '#22d3ee', w: 44, h: 44, value: 2200 },
  { kind: 'reader', label: '健保讀卡機', color: '#334155', w: 70, h: 50, value: 5000 },
  { kind: 'stamp', label: '醫師章', color: '#92400e', w: 42, h: 42, value: 3600 },
  { kind: 'sticky', label: '黃色便利貼', color: '#fde047', w: 48, h: 48, value: 2000 },
  { kind: 'pen', label: '藍原子筆', color: '#2563eb', w: 72, h: 14, value: 1800 }
];

const CABINET_ITEMS = [
  { kind: 'glovebox', label: '藍色手套盒', color: '#0ea5e9', w: 88, h: 52, value: 3800 },
  { kind: 'clipboard', label: '床頭紀錄板', color: '#92400e', w: 72, h: 90, value: 4000 },
  { kind: 'folder', label: '藍色病歷夾', color: '#0369a1', w: 88, h: 64, value: 4500 },
  { kind: 'ivbag', label: '點滴瓶', color: '#bae6fd', w: 54, h: 82, value: 4200 },
  { kind: 'pillbottle', label: '橘白藥罐', color: '#f97316', w: 38, h: 60, value: 3200 },
  { kind: 'pillbottle', label: '橘白藥罐', color: '#ea580c', w: 36, h: 56, value: 3200 },
  { kind: 'tube', label: '紫頭採血管', color: '#8b5cf6', w: 68, h: 20, value: 2800 },
  { kind: 'tube', label: '紅頭採血管', color: '#ef4444', w: 68, h: 20, value: 2800 },
  { kind: 'syringe', label: '針筒', color: '#e2e8f0', w: 76, h: 24, value: 3400 },
  { kind: 'gauze', label: '紗布包', color: '#f8fafc', w: 58, h: 56, value: 2600 },
  { kind: 'alcoholpad', label: '酒精棉片', color: '#38bdf8', w: 46, h: 46, value: 2200 },
  { kind: 'thermos', label: '不鏽鋼保溫瓶', color: '#94a3b8', w: 36, h: 74, value: 3500 },
  { kind: 'medcup', label: '藥杯', color: '#fde047', w: 36, h: 36, value: 2000 },
  { kind: 'tissue', label: '抽取式衛生紙', color: '#fbcfe8', w: 82, h: 50, value: 2600 },
  { kind: 'tape', label: '透氣膠帶', color: '#e2e8f0', w: 42, h: 42, value: 2100 }
];

function drawWardItem(ctx, item) {
  const { kind, color, w, h } = item;

  // 3D drop shadow (deeper when lifted/flung)
  const lift = item.flung ? 10 : 4;
  ctx.save();
  ctx.translate(lift * 0.7, lift);
  ctx.fillStyle = item.flung ? 'rgba(2, 6, 23, 0.25)' : 'rgba(2, 6, 23, 0.42)';
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 8);
  ctx.fill();
  ctx.restore();

  switch (kind) {
    case 'folder': {
      // White chart sheets peeking out
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w / 2 + 8, -h / 2 + 3, w - 12, h - 10);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-w / 2 + 10, -h / 2 + 6, w - 16, h - 14);

      // Blue plastic cover
      ctx.fillStyle = color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2 + 8, w, h - 8, 6);
      ctx.fill();
      ctx.stroke();

      // Top index tab
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 6, -h / 2 + 1, 30, 10, 3);
      ctx.fill();
      ctx.stroke();

      // Label window
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-w / 2 + 12, -2, w - 24, 16);
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(-w / 2 + 16, 2, w - 36, 3);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-w / 2 + 16, 8, w - 44, 3);
      break;
    }

    case 'pillbottle': {
      // Orange translucent body
      const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      grad.addColorStop(0, '#c2410c');
      grad.addColorStop(0.45, color);
      grad.addColorStop(1, '#9a3412');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2 + 12, w, h - 12, 6);
      ctx.fill();
      ctx.stroke();

      // White ribbed cap
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.roundRect(-w / 2 - 2, -h / 2, w + 4, 14, 4);
      ctx.fill();
      ctx.stroke();

      // White Rx label
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w / 2 + 3, -h / 2 + 20, w - 6, h - 28);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-w / 2 + 6, -h / 2 + 24, 10, 4);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-w / 2 + 6, -h / 2 + 31, w - 12, 3);
      ctx.fillRect(-w / 2 + 6, -h / 2 + 37, w - 16, 3);
      break;
    }

    case 'tube': {
      // Clear glass tube
      ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 14, -h / 2 + 2, w - 14, h - 4, [2, 9, 9, 2]);
      ctx.fill();
      ctx.stroke();

      // Blood sample inside
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(-w / 2 + 32, -h / 2 + 4, w - 38, h - 8);

      // White barcode label
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-8, -h / 2 + 3, 22, h - 6);
      ctx.fillStyle = '#0f172a';
      for (let bx = -5; bx < 11; bx += 4) {
        ctx.fillRect(bx, -h / 2 + 5, 2, h - 10);
      }

      // Purple/Red rubber cap
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, 17, h, 4);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'syringe': {
      // Plunger rod + thumb flange
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-w / 2, -3, 18, 6);
      ctx.fillRect(-w / 2, -8, 4, 16);

      // Clear barrel
      ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 16, -h / 2 + 3, 40, h - 6, 3);
      ctx.fill();
      ctx.stroke();

      // Graduations & pale blue liquid
      ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.fillRect(-w / 2 + 24, -h / 2 + 5, 28, h - 10);
      ctx.fillStyle = '#0f172a';
      for (let gx = -w / 2 + 22; gx <= -w / 2 + 50; gx += 6) {
        ctx.fillRect(gx, -h / 2 + 4, 1.5, 5);
      }

      // Needle hub & tip
      ctx.fillStyle = '#f97316';
      ctx.fillRect(-w / 2 + 56, -4, 7, 8);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 63, 0);
      ctx.lineTo(w / 2, 0);
      ctx.stroke();
      break;
    }

    case 'ivbag': {
      // Translucent IV drip bag / bottle
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2 + 6, w, h - 16, 10);
      ctx.fill();
      ctx.stroke();

      // Saline liquid level
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 3, 0, w - 6, h / 2 - 13, 6);
      ctx.fill();

      // Hanging eyelet
      ctx.strokeStyle = '#0369a1';
      ctx.beginPath();
      ctx.arc(0, -h / 2 + 12, 4, 0, Math.PI * 2);
      ctx.stroke();

      // Label
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w / 2 + 8, -14, w - 16, 20);
      ctx.fillStyle = '#0369a1';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('N/S 500', 0, -1);

      // Drip port at bottom
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-6, h / 2 - 10, 12, 10);
      break;
    }

    case 'glovebox': {
      // Blue nitrile glove box
      ctx.fillStyle = color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.stroke();

      // White accent stripe
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-w / 2 + 4, -h / 2 + 5, w - 8, 10);
      ctx.fillStyle = '#0369a1';
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('NITRILE', 0, -h / 2 + 13);

      // Oval dispensing opening with glove peeking out
      ctx.fillStyle = '#0c4a6e';
      ctx.beginPath();
      ctx.ellipse(0, 8, w * 0.28, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#7dd3fc';
      ctx.beginPath();
      ctx.ellipse(-4, 7, w * 0.16, 7, -0.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'gauze': {
      // Sterile white gauze pack
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 5);
      ctx.fill();
      ctx.stroke();

      // Green medical stripe + cross
      ctx.fillStyle = '#10b981';
      ctx.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, 11);
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      for (let gx = -w / 2 + 10; gx < w / 2 - 8; gx += 8) {
        ctx.beginPath();
        ctx.moveTo(gx, -h / 2 + 18);
        ctx.lineTo(gx, h / 2 - 6);
        ctx.stroke();
      }
      break;
    }

    case 'alcoholpad': {
      // Foil alcohol prep packet
      ctx.fillStyle = '#f1f5f9';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w - 6, 14);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('75%', 0, -h / 2 + 13);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-10, 6, 20, 3);
      ctx.fillRect(-7, 12, 14, 2);
      break;
    }

    case 'clipboard': {
      // Wooden/brown clipboard with white medical chart & silver clip
      ctx.fillStyle = color;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.stroke();

      // White paper
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w / 2 + 7, -h / 2 + 14, w - 14, h - 22);

      // Lines on paper
      ctx.fillStyle = '#94a3b8';
      for (let ly = -h / 2 + 24; ly < h / 2 - 14; ly += 9) {
        ctx.fillRect(-w / 2 + 12, ly, w - 24, 2.5);
      }

      // Metal clip at top
      ctx.fillStyle = '#cbd5e1';
      ctx.strokeStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(-16, -h / 2 + 3, 32, 12, 3);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'reader': {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#10b981';
      ctx.fillRect(-w / 2 + 8, -h / 2 + 8, w - 16, 12);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-w / 2 + 10, 6, w - 20, 6);
      break;
    }

    case 'stamp': {
      ctx.fillStyle = '#78350f';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'sticky': {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.5;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-w / 2 + 8, -6, w - 16, 3);
      ctx.fillRect(-w / 2 + 8, 4, w - 22, 3);
      break;
    }

    case 'pen': {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w - 10, h, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(w / 2 - 10, -h / 2);
      ctx.lineTo(w / 2, 0);
      ctx.lineTo(w / 2 - 10, h / 2);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'thermos': {
      const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      grad.addColorStop(0, '#64748b');
      grad.addColorStop(0.5, '#e2e8f0');
      grad.addColorStop(1, '#475569');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2 + 12, w, h - 12, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 2, -h / 2, w - 4, 14, 4);
      ctx.fill();
      break;
    }

    case 'medcup': {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.14)';
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.32, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'tissue': {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#be185d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.24, h * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'tape': {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.22, 0, Math.PI * 2);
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
    this.popups = [];
    this.flungCount = 0;
    this.goalCount = 13;
    this.scoreAwarded = 0;
    this.completed = false;

    this._rafId = null;
    this._lastTime = 0;
    this._pointerDown = false;
    this._lastPointer = null;
    this._lastPointerTime = 0;
    this._pointerVel = { x: 0, y: 0 };

    this._setupHiDpi();
    this._bindEvents();
  }

  _setupHiDpi() {
    if (!this.canvasEl || !this.ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvasEl.width = Math.round(LOGICAL_W * dpr);
    this.canvasEl.height = Math.round(LOGICAL_H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  isOpen() {
    return this.active;
  }

  getDebugState() {
    const itemCount = this.items.length;
    const remaining = this.items.filter((i) => !i.flung).length;
    return {
      open: this.active,
      itemCount,
      flungCount: this.flungCount,
      remaining,
      scoreAwarded: this.scoreAwarded
    };
  }

  _bindEvents() {
    if (this.closeBtnEl) {
      this.closeBtnEl.addEventListener('click', () => this.close(true));
    }
    if (!this.canvasEl) return;

    const getPos = (e) => {
      const rect = this.canvasEl.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * LOGICAL_W,
        y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * LOGICAL_H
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
      this._lastPointerTime = performance.now();
      this._pointerVel = { x: 0, y: 0 };
      this._tapFlingAt(pos.x, pos.y);
    });

    this.canvasEl.addEventListener('pointermove', (e) => {
      if (!this.active || !this._pointerDown) return;
      const pos = getPos(e);
      const now = performance.now();
      if (this._lastPointer) {
        const dx = pos.x - this._lastPointer.x;
        const dy = pos.y - this._lastPointer.y;
        const dtMs = Math.max(6, now - this._lastPointerTime);
        const dtSec = dtMs / 1000;
        const instVx = dx / dtSec;
        const instVy = dy / dtSec;
        // Smooth velocity estimate
        this._pointerVel = {
          x: this._pointerVel.x * 0.35 + instVx * 0.65,
          y: this._pointerVel.y * 0.35 + instVy * 0.65
        };
        this.trails.push({
          x1: this._lastPointer.x,
          y1: this._lastPointer.y,
          x2: pos.x,
          y2: pos.y,
          life: 0.24
        });
        this._swipeSegment(this._lastPointer, pos, this._pointerVel);
      }
      this._lastPointer = pos;
      this._lastPointerTime = now;
    });

    const endPointer = () => {
      this._pointerDown = false;
      this._lastPointer = null;
    };
    this.canvasEl.addEventListener('pointerup', endPointer);
    this.canvasEl.addEventListener('pointercancel', endPointer);
  }

  open(type = 'drawer') {
    this._setupHiDpi();
    this.type = type === 'cabinet' ? 'cabinet' : 'drawer';
    this.active = true;
    this.completed = false;
    this.flungCount = 0;
    this.scoreAwarded = 0;
    this.trails = [];
    this.particles = [];
    this.popups = [];

    const template = this.type === 'drawer' ? DRAWER_ITEMS : CABINET_ITEMS;
    // Pack 15 items densely in overlapping messy layers inside the tray (not sparse rows)
    const trayLeft = 56;
    const trayRight = LOGICAL_W - 56;
    const trayTop = 58;
    const trayBottom = LOGICAL_H - 58;
    const trayW = trayRight - trayLeft;
    const trayH = trayBottom - trayTop;

    this.items = template.map((tpl, idx) => {
      // Golden-angle spiral + compartment cluster jitter so items overlap naturally and fill the drawer
      const t = (idx + 0.5) / template.length;
      const angle = idx * 2.39996 + (Math.random() - 0.5) * 0.5;
      const rad = Math.sqrt(t) * 0.48;
      const cx = LOGICAL_W * 0.5 + Math.cos(angle) * trayW * rad + (Math.random() - 0.5) * 38;
      const cy = LOGICAL_H * 0.5 + Math.sin(angle) * trayH * rad + (Math.random() - 0.5) * 34;
      return {
        id: idx,
        ...tpl,
        x: Math.max(trayLeft + 18, Math.min(trayRight - 18, cx)),
        y: Math.max(trayTop + 18, Math.min(trayBottom - 18, cy)),
        vx: 0,
        vy: 0,
        rot: (Math.random() - 0.5) * 2.2,
        vRot: 0,
        scale: 1,
        flung: false,
        out: false
      };
    });

    this.goalCount = Math.ceil(this.items.length * 0.85);

    if (this.titleEl) {
      this.titleEl.textContent = this.type === 'drawer' ? '翻亂護理站抽屜' : '翻亂病人床旁藥櫃';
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
    let batch = 0;
    for (const item of this.items) {
      if (!item.flung) {
        const ang = Math.atan2(item.y - LOGICAL_H * 0.5, item.x - LOGICAL_W * 0.5) + (Math.random() - 0.5) * 0.8;
        const spd = 340 + Math.random() * 240;
        if (this._flingItem(item, Math.cos(ang) * spd, Math.sin(ang) * spd - 260, false)) {
          batch++;
        }
      }
    }
    if (batch > 0 && this.sound) {
      this.sound.playCloseupClatter(batch);
    }
  }

  _tapFlingAt(px, py) {
    let batch = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (item.flung) continue;
      const dist = Math.hypot(item.x - px, item.y - py);
      if (dist <= SWIPE_RADIUS + Math.max(item.w, item.h) * 0.35) {
        const ang = Math.atan2(item.y - LOGICAL_H / 2, item.x - LOGICAL_W / 2) + (Math.random() - 0.5) * 0.6;
        if (this._flingItem(item, Math.cos(ang) * 460, Math.sin(ang) * 400 - 260, false)) {
          batch++;
        }
        if (batch >= 2) break;
      }
    }
    if (batch > 0 && this.sound) {
      this.sound.playCloseupClatter(batch);
    }
  }

  _swipeSegment(p1, p2, vel) {
    const segDx = p2.x - p1.x;
    const segDy = p2.y - p1.y;
    const segLenSq = segDx * segDx + segDy * segDy;
    if (segLenSq < 9) return; // >= 3px movement

    const speed = Math.hypot(vel.x, vel.y);
    const dirLen = Math.sqrt(segLenSq);
    const dirX = segDx / dirLen;
    const dirY = segDy / dirLen;

    let batch = 0;
    for (const item of this.items) {
      if (item.flung) continue;
      const t = Math.max(0, Math.min(1, ((item.x - p1.x) * segDx + (item.y - p1.y) * segDy) / segLenSq));
      const cx = p1.x + t * segDx;
      const cy = p1.y + t * segDy;
      const dist = Math.hypot(item.x - cx, item.y - cy);
      if (dist <= SWIPE_RADIUS + Math.max(item.w, item.h) * 0.25) {
        const launchSpeed = Math.max(380, Math.min(680, speed * 0.45));
        const vx = dirX * launchSpeed + (Math.random() - 0.5) * 180;
        const vy = dirY * launchSpeed - 260 + (Math.random() - 0.5) * 150;
        if (this._flingItem(item, vx, vy, false)) {
          batch++;
        }
      }
    }
    if (batch > 0 && this.sound) {
      this.sound.playCloseupClatter(batch);
    }
  }

  _flingItem(item, vx, vy, playSound = true) {
    if (item.flung) return false;
    item.vx = vx;
    item.vy = vy;
    item.vRot = (Math.random() >= 0.5 ? 1 : -1) * (10 + Math.random() * 12);
    item.flung = true;
    this.flungCount++;

    const val = item.value || 3000;
    this.scoreAwarded += val;
    this.popups.push({
      x: item.x,
      y: item.y - 12,
      vy: -90,
      text: `+$${val.toLocaleString()}`,
      life: 0.75,
      maxLife: 0.75
    });

    this._updateProgressUI();
    if (playSound && this.sound) this.sound.playCloseupClatter(1);

    for (let i = 0; i < 8; i++) {
      this.particles.push({
        x: item.x,
        y: item.y,
        vx: (Math.random() - 0.5) * 360,
        vy: (Math.random() - 0.5) * 360 - 80,
        r: 2.5 + Math.random() * 3,
        color: item.color,
        life: 0.42
      });
    }

    if (!this.completed && this.flungCount >= this.goalCount) {
      this._finish();
    }
    return true;
  }

  _finish() {
    this.completed = true;
    if (this.sound) this.sound.playMissionDone();
    const bonus = 50000 + this.flungCount * 2500;
    this.scoreAwarded += bonus;
    const result = { type: this.type, count: this.flungCount, bonus: this.scoreAwarded };
    setTimeout(() => {
      this.close(false);
      this.onComplete(result);
    }, 900);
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
    const gravity = 740;
    for (const item of this.items) {
      if (item.out) continue;
      if (item.flung) {
        item.vy += gravity * dt;
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        item.rot += item.vRot * dt;
        item.scale = Math.min(1.32, item.scale + dt * 0.9);
        if (item.x < -130 || item.x > LOGICAL_W + 130 || item.y < -130 || item.y > LOGICAL_H + 130) {
          item.out = true;
        }
      }
    }

    for (let i = this.trails.length - 1; i >= 0; i--) {
      this.trails[i].life -= dt;
      if (this.trails[i].life <= 0) this.trails.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vy += 500 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      pop.y += pop.vy * dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }
  }

  _draw() {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = LOGICAL_W;
    const h = LOGICAL_H;

    ctx.clearRect(0, 0, w, h);

    // Brushed metal (drawer) or warm wood/medical cabinet interior
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (this.type === 'drawer') {
      grad.addColorStop(0, '#475569');
      grad.addColorStop(0.5, '#3b4759');
      grad.addColorStop(1, '#263142');
    } else {
      grad.addColorStop(0, '#9a5b25');
      grad.addColorStop(0.5, '#7c471b');
      grad.addColorStop(1, '#5c3312');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle surface grain
    ctx.strokeStyle = this.type === 'drawer' ? 'rgba(255,255,255,0.04)' : 'rgba(30,12,2,0.16)';
    ctx.lineWidth = 1.5;
    for (let y = 14; y < h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + (this.type === 'drawer' ? 0 : Math.sin(y) * 2.5));
      ctx.stroke();
    }

    // Inner recessed tray shadow
    const innerShadow = ctx.createRadialGradient(w / 2, h / 2, h * 0.28, w / 2, h / 2, w * 0.7);
    innerShadow.addColorStop(0, 'rgba(0,0,0,0)');
    innerShadow.addColorStop(1, 'rgba(2,6,23,0.48)');
    ctx.fillStyle = innerShadow;
    ctx.fillRect(0, 0, w, h);

    // Tray lip & compartment dividers
    ctx.strokeStyle = this.type === 'drawer' ? '#94a3b8' : '#b45309';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.strokeStyle = 'rgba(2, 6, 23, 0.36)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w * 0.34, 20);
    ctx.lineTo(w * 0.34, h - 20);
    ctx.moveTo(w * 0.67, 20);
    ctx.lineTo(w * 0.67, h - 20);
    ctx.stroke();

    // Draw remaining items first, then flung items on top
    for (const item of this.items) {
      if (item.out || item.flung) continue;
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.rotate(item.rot);
      drawWardItem(ctx, item);
      ctx.restore();
    }
    for (const item of this.items) {
      if (item.out || !item.flung) continue;
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.rotate(item.rot);
      ctx.scale(item.scale, item.scale);
      drawWardItem(ctx, item);
      ctx.restore();
    }

    // Swipe trails
    for (const t of this.trails) {
      ctx.strokeStyle = `rgba(253, 224, 71, ${Math.max(0, t.life / 0.24)})`;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(t.x1, t.y1);
      ctx.lineTo(t.x2, t.y2);
      ctx.stroke();
    }

    // Particles
    for (const p of this.particles) {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.max(0, p.life / 0.42);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r || 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // Floating money popups
    for (const pop of this.popups) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.font = 'bold 17px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 4;
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = '#fde047';
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    if (this.completed) {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.92)';
      ctx.fillRect(0, h / 2 - 40, w, 80);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`翻亂清空！+$${this.scoreAwarded.toLocaleString()}`, w / 2, h / 2);
    }
  }
}
