/**
 * ReplayManager: Records a lightweight ring buffer of 3D transforms,
 * captures the best-hit 2.8s highlight window, plays it back in 0.38x
 * slow-motion on the End Screen, and exports a 960x540 PNG score card.
 */

import * as THREE from 'three';

const SAMPLE_INTERVAL = 0.06;
const BUFFER_MAX_FRAMES = 70; // ~4.2 seconds
const HIGHLIGHT_HALF_WINDOW = 1.4; // 2.8s total

export class ReplayManager {
  constructor() {
    this.buffer = [];
    this.recordAccum = 0;

    this.bestHitScore = 0;
    this.bestLabel = '內科病房爆走大場面';
    this.bestFocalPos = new THREE.Vector3(0, 1.0, 0);

    this.pendingCapture = null;
    this.capturedFrames = [];

    this.playing = false;
    this.playTime = 0;
    this.orbitAngle = 0;
  }

  reset() {
    this.buffer = [];
    this.recordAccum = 0;
    this.bestHitScore = 0;
    this.bestLabel = '內科病房爆走大場面';
    this.bestFocalPos.set(0, 1.0, 0);
    this.pendingCapture = null;
    this.capturedFrames = [];
    this.playing = false;
    this.playTime = 0;
  }

  _captureSnapshot(time, people, props) {
    const p = people?.player;
    const playerSnap = p
      ? {
          x: p.pos.x,
          y: p.pos.y,
          z: p.pos.z,
          facing: p.facing
        }
      : null;

    const npcSnaps = (people?.npcs || []).map((n) => ({
      x: n.pos.x,
      y: n.pos.y,
      z: n.pos.z,
      facing: n.facing
    }));

    const propSnaps = (props || []).map((pr) => ({
      x: pr.mesh.position.x,
      y: pr.mesh.position.y,
      z: pr.mesh.position.z,
      qx: pr.mesh.quaternion.x,
      qy: pr.mesh.quaternion.y,
      qz: pr.mesh.quaternion.z,
      qw: pr.mesh.quaternion.w
    }));

    return { time, player: playerSnap, npcs: npcSnaps, props: propSnaps };
  }

  recordFrame(dt, elapsedTime, people, props) {
    if (this.playing) return;
    this.recordAccum += dt;
    if (this.recordAccum < SAMPLE_INTERVAL) return;
    this.recordAccum = 0;

    const snap = this._captureSnapshot(elapsedTime, people, props);
    this.buffer.push(snap);
    if (this.buffer.length > BUFFER_MAX_FRAMES) {
      this.buffer.shift();
    }

    if (this.pendingCapture) {
      if (elapsedTime >= this.pendingCapture.endTime) {
        this._finalizePendingCapture();
      }
    }
  }

  markHighlight(scoreEvent, label, focalPos, elapsedTime) {
    if (scoreEvent < this.bestHitScore || scoreEvent <= 0) return;
    this.bestHitScore = scoreEvent;
    if (label) {
      this.bestLabel = label.replace(/\s*\(\d+\)\s*$/, '').trim() || '本局最爽一擊';
    }
    if (focalPos) {
      this.bestFocalPos.copy(focalPos);
    }

    const startTime = elapsedTime - HIGHLIGHT_HALF_WINDOW;
    const endTime = elapsedTime + HIGHLIGHT_HALF_WINDOW;
    this.pendingCapture = { startTime, endTime };
  }

  _finalizePendingCapture() {
    if (!this.pendingCapture) return;
    const { startTime, endTime } = this.pendingCapture;
    const slice = this.buffer.filter((f) => f.time >= startTime && f.time <= endTime);
    if (slice.length >= 4) {
      this.capturedFrames = slice.map((f) => ({ ...f }));
    }
    this.pendingCapture = null;
  }

  startPlayback() {
    if (this.pendingCapture) {
      this._finalizePendingCapture();
    }
    if (this.capturedFrames.length < 4 && this.buffer.length >= 4) {
      this.capturedFrames = this.buffer.slice(-45);
    }
    this.playing = this.capturedFrames.length >= 2;
    this.playTime = 0;
    this.orbitAngle = 0;
    return {
      active: this.playing,
      label: this.bestLabel,
      focalPos: this.bestFocalPos.clone()
    };
  }

  stopPlayback() {
    this.playing = false;
  }

  updatePlayback(dt, people, props, camera) {
    if (!this.playing || this.capturedFrames.length < 2) return;

    const frames = this.capturedFrames;
    const totalDuration = Math.max(0.4, frames[frames.length - 1].time - frames[0].time);

    // 0.38x slow-motion playback
    this.playTime += dt * 0.38;
    if (this.playTime > totalDuration) {
      this.playTime = 0;
    }

    const targetTime = frames[0].time + this.playTime;
    let idx = 0;
    while (idx < frames.length - 2 && frames[idx + 1].time < targetTime) {
      idx++;
    }

    const fA = frames[idx];
    const fB = frames[idx + 1];
    const span = Math.max(0.001, fB.time - fA.time);
    const alpha = Math.max(0, Math.min(1, (targetTime - fA.time) / span));

    if (people?.player && fA.player && fB.player) {
      people.player.pos.set(
        THREE.MathUtils.lerp(fA.player.x, fB.player.x, alpha),
        THREE.MathUtils.lerp(fA.player.y, fB.player.y, alpha),
        THREE.MathUtils.lerp(fA.player.z, fB.player.z, alpha)
      );
      people.player.group.rotation.y = fA.player.facing;
    }

    const npcs = people?.npcs || [];
    for (let i = 0; i < npcs.length; i++) {
      const a = fA.npcs[i];
      const b = fB.npcs[i];
      if (!a || !b) continue;
      npcs[i].pos.set(
        THREE.MathUtils.lerp(a.x, b.x, alpha),
        THREE.MathUtils.lerp(a.y, b.y, alpha),
        THREE.MathUtils.lerp(a.z, b.z, alpha)
      );
      npcs[i].group.rotation.y = a.facing;
    }

    const propList = props || [];
    for (let i = 0; i < propList.length; i++) {
      const a = fA.props[i];
      const b = fB.props[i];
      if (!a || !b) continue;
      propList[i].mesh.position.set(
        THREE.MathUtils.lerp(a.x, b.x, alpha),
        THREE.MathUtils.lerp(a.y, b.y, alpha),
        THREE.MathUtils.lerp(a.z, b.z, alpha)
      );
      propList[i].mesh.quaternion.set(a.qx, a.qy, a.qz, a.qw);
    }

    if (camera) {
      this.orbitAngle += dt * 0.45;
      const dist = 6.2;
      const fx = this.bestFocalPos.x;
      const fz = this.bestFocalPos.z;
      camera.position.set(
        fx + Math.cos(this.orbitAngle) * dist,
        3.2,
        fz + Math.sin(this.orbitAngle) * dist
      );
      camera.lookAt(fx, 1.0, fz);
    }
  }
}

export function generateScoreCardPNG({ score, title, subtitle, stats, bestScore }) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 960, 540);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(0.55, '#1e293b');
  bg.addColorStop(1, '#0c4a6e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 960, 540);

  // Decorative glow
  ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
  ctx.beginPath();
  ctx.arc(810, 110, 190, 0, Math.PI * 2);
  ctx.fill();

  // Border frame
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(22, 22, 916, 496);

  // Header badge
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('《今天不查房了》WARD MELTDOWN — 內科病房結算成績單', 54, 72);

  // Title & Subtitle
  ctx.fillStyle = '#fde047';
  ctx.font = '900 46px sans-serif';
  ctx.fillText(title || '內科病房暴走主治', 54, 140);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '22px sans-serif';
  ctx.fillText(subtitle || '今天的房，真的不查了。', 54, 182);

  // Score Box
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(54, 214, 852, 120, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('累計造成損失／震驚值', 84, 254);

  ctx.fillStyle = '#fbbf24';
  ctx.font = '900 58px sans-serif';
  ctx.fillText(`$${Number(score || 0).toLocaleString()}`, 84, 314);

  // Stats Row
  const statItems = [
    { label: '教訓人數', val: `${stats?.people ?? 0} 人` },
    { label: '徹底報廢器材', val: `${stats?.props ?? 0} 件` },
    { label: '完成任務', val: `${stats?.missions ?? 0} 項` },
    { label: '本院最高紀錄', val: `$${Number(bestScore || 0).toLocaleString()}` }
  ];

  statItems.forEach((item, idx) => {
    const bx = 54 + idx * 218;
    const by = 362;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.roundRect(bx, by, 200, 102, 12);
    ctx.fill();

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(item.label, bx + 18, by + 36);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 26px sans-serif';
    ctx.fillText(item.val, bx + 18, by + 76);
  });

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '15px sans-serif';
  ctx.fillText('純屬虛構舒壓遊戲・無血腥畫面・請善待醫護人員與病人', 54, 496);

  const link = document.createElement('a');
  link.download = `ward-meltdown-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
