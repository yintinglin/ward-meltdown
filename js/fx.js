/**
 * FXManager: Particles (flying NHI papers, alcohol mist, sparks, sprinkler rain),
 * wet floor puddles, laser beam & head shame-flames, shockwave/shout rings,
 * hit-stop, camera micro-shake, and 3D->2D floating comic popups.
 */

import * as THREE from 'three';
import { SPRINKLER_IGNITION_THRESHOLD, SPRINKLER_DURATION_SEC } from './config.js';

const _proj = new THREE.Vector3();
const _laserUp = new THREE.Vector3(0, 1, 0);
const _laserDir = new THREE.Vector3();
const _laserStart = new THREE.Vector3();

export class FXManager {
  constructor(scene, popupLayer, sprinklerVignetteEl) {
    this.scene = scene;
    this.popupLayer = popupLayer;
    this.sprinklerVignetteEl = sprinklerVignetteEl;

    this.particles = [];
    this.rings = [];
    this.puddles = [];
    this.beams = [];
    this.flames = [];
    this.dizzyStars = [];
    this.lastLaserBeam = { start: null, end: null, active: false };

    this.ignitionCount = 0;
    this.sprinklerTimer = 0;
    this.hitStopTimer = 0;
    this.shakeIntensity = 0;
    this.camPunch = new THREE.Vector3();
    this._nhisPaperTex = null;

    this._onSprinklerTriggered = null;
  }

  setSprinklerCallback(cb) {
    this._onSprinklerTriggered = cb;
  }

  triggerHitStop(duration = 0.045) {
    this.hitStopTimer = Math.max(this.hitStopTimer, duration);
  }

  addCameraShake(amount = 0.12) {
    this.shakeIntensity = Math.min(0.32, Math.max(this.shakeIntensity, amount));
  }

  addCameraPunch(dir, strength = 0.2) {
    if (!dir) return;
    this.camPunch.addScaledVector(dir, strength);
    if (this.camPunch.length() > 0.35) {
      this.camPunch.setLength(0.35);
    }
  }

  spawnPopup(worldPos, text, color = '#fde047') {
    if (!this.popupLayer || !this._lastCamera) return;
    _proj.copy(worldPos).project(this._lastCamera);
    if (_proj.z > 1) return;

    const sx = (_proj.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-_proj.y * 0.5 + 0.5) * window.innerHeight;
    const sideDir = sx >= window.innerWidth * 0.5 ? 1 : -1;

    const el = document.createElement('div');
    el.className = 'comic-popup';
    el.textContent = text;
    el.style.left = `${sx + sideDir * 14}px`;
    el.style.top = `${sy}px`;
    el.style.color = color;
    el.style.setProperty('--dx', `${sideDir * 45}px`);
    this.popupLayer.appendChild(el);
    setTimeout(() => el.remove(), 660);
  }

  getNhisPaperTexture() {
    if (this._nhisPaperTex) return this._nhisPaperTex;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 128, 160);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 124, 156);

    ctx.fillStyle = '#94a3b8';
    for (let y = 22; y < 134; y += 16) {
      ctx.fillRect(14, y, y % 32 === 0 ? 78 : 98, 4);
    }

    // Bold, super-legible red 「核刪」 stamp
    ctx.save();
    ctx.translate(64, 82);
    ctx.rotate(-0.2);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 7;
    ctx.strokeRect(-48, -26, 96, 52);
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('核刪', 0, 2);
    ctx.restore();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this._nhisPaperTex = tex;
    return tex;
  }

  spawnContactSparks(pos, dir, count = 7) {
    const geo = new THREE.BoxGeometry(0.03, 0.03, 0.22);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.92 });
    const baseDir = dir ? dir.clone().normalize() : new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat.clone());
      m.position.copy(pos);
      const v = baseDir.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.2 + Math.random() * 0.9, (Math.random() - 0.5) * 1.6)
      ).normalize();
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: v.multiplyScalar(4.5 + Math.random() * 3.5),
        rotVel: new THREE.Vector3(),
        life: 0.16 + Math.random() * 0.08,
        maxLife: 0.22,
        gravity: 5,
        fade: true
      });
    }
  }

  spawnDustPuff(pos, dir, count = 7) {
    const geo = new THREE.SphereGeometry(0.09, 6, 6);
    const baseDir = dir ? dir.clone().normalize() : new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.42 });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.35, 0.12 + Math.random() * 0.2, (Math.random() - 0.5) * 0.35));
      this.scene.add(m);
      const spread = baseDir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.1, 0.25 + Math.random() * 0.35, (Math.random() - 0.5) * 1.1)).normalize();
      this.particles.push({
        mesh: m,
        vel: spread.multiplyScalar(2.2 + Math.random() * 1.8),
        rotVel: new THREE.Vector3(),
        life: 0.32 + Math.random() * 0.14,
        maxLife: 0.42,
        gravity: -0.4,
        grow: 2.2,
        fade: true
      });
    }
  }

  spawnLiquidSquirt(origin, dir, count = 14) {
    const geo = new THREE.SphereGeometry(0.036, 6, 6);
    const baseDir = dir ? dir.clone().normalize() : new THREE.Vector3(0, 0, 1);
    const right = new THREE.Vector3(baseDir.z, 0, -baseDir.x).normalize();
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.78 });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(origin)
        .addScaledVector(baseDir, 0.85 + Math.random() * 0.15)
        .addScaledVector(right, 0.18)
        .add(new THREE.Vector3(0, 1.24, 0));
      this.scene.add(m);
      const spread = baseDir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.28, 0.08 + Math.random() * 0.18, (Math.random() - 0.5) * 0.28)).normalize();
      this.particles.push({
        mesh: m,
        vel: spread.multiplyScalar(6.8 + Math.random() * 3.0),
        rotVel: new THREE.Vector3(),
        life: 0.26 + Math.random() * 0.12,
        maxLife: 0.36,
        gravity: 8.5,
        fade: true
      });
    }
  }

  spawnSmokePuff(pos, count = 6) {
    const geo = new THREE.SphereGeometry(0.095, 7, 7);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xdbeafe, transparent: true, opacity: 0.52 });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.18, 0.04, (Math.random() - 0.5) * 0.18));
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.45, 1.05 + Math.random() * 0.75, (Math.random() - 0.5) * 0.45),
        rotVel: new THREE.Vector3(),
        life: 0.48 + Math.random() * 0.22,
        maxLife: 0.65,
        gravity: -0.6,
        grow: 2.0,
        fade: true
      });
    }
  }

  spawnShoutRipples(origin, dir) {
    const baseDir = dir ? dir.clone().normalize() : new THREE.Vector3(0, 0, 1);
    const bellPos = origin.clone().add(new THREE.Vector3(baseDir.x * 0.45, 1.42, baseDir.z * 0.45));
    for (let i = 0; i < 4; i++) {
      const geo = new THREE.RingGeometry(0.15, 0.195, 24);
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.56 - i * 0.09,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(bellPos).addScaledVector(baseDir, i * 0.28);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), baseDir);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: baseDir.clone().multiplyScalar(8.0 + i * 1.5),
        rotVel: new THREE.Vector3(),
        life: 0.28 + i * 0.05,
        maxLife: 0.36,
        gravity: 0,
        grow: 6.5,
        fade: true
      });
    }
  }

  spawnSparks(pos, count = 8, color = 0xfbbf24) {
    const geo = new THREE.OctahedronGeometry(0.05, 0);
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 5.5,
          1.8 + Math.random() * 3.5,
          (Math.random() - 0.5) * 5.5
        ),
        rotVel: new THREE.Vector3(8, 8, 8),
        life: 0.38 + Math.random() * 0.2,
        gravity: 12
      });
    }
  }

  spawnPapers(origin, dir, count = 6) {
    const geo = new THREE.PlaneGeometry(0.36, 0.46);
    const mat = new THREE.MeshBasicMaterial({
      map: this.getNhisPaperTexture(),
      side: THREE.DoubleSide
    });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(origin).add(new THREE.Vector3(dir.x * 0.35, 1.28, dir.z * 0.35));
      this.scene.add(m);
      const spread = dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.42, 0.12 + Math.random() * 0.18, (Math.random() - 0.5) * 0.42)).normalize();
      this.particles.push({
        mesh: m,
        vel: spread.multiplyScalar(7.5 + Math.random() * 3.5),
        rotVel: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9),
        life: 0.72 + Math.random() * 0.32,
        gravity: 3.8
      });
    }
  }

  spawnDenialPapers(npc) {
    if (!npc || !npc.pos) return;
    const geo = new THREE.PlaneGeometry(0.42, 0.52);
    const mat = new THREE.MeshBasicMaterial({
      map: this.getNhisPaperTexture(),
      side: THREE.DoubleSide
    });
    const fwdX = Math.sin(npc.facing || 0);
    const fwdZ = Math.cos(npc.facing || 0);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(geo, mat);
      const ang = (i / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const dist = 0.18 + Math.random() * 0.36;
      const isFaceSheet = i < 3;
      m.position.set(
        npc.pos.x + (isFaceSheet ? fwdX * 0.28 : Math.cos(ang) * dist),
        isFaceSheet ? 1.15 + Math.random() * 0.35 : 0.9 + Math.random() * 0.65,
        npc.pos.z + (isFaceSheet ? fwdZ * 0.28 : Math.sin(ang) * dist)
      );
      m.rotation.set(
        (Math.random() - 0.5) * 1.2,
        (npc.facing || 0) + (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * 0.9
      );
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(
          Math.cos(ang) * (0.45 + Math.random() * 1.1),
          0.35 + Math.random() * 0.85,
          Math.sin(ang) * (0.45 + Math.random() * 1.1)
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 5.5,
          (Math.random() - 0.5) * 6.5,
          (Math.random() - 0.5) * 5.5
        ),
        life: 1.65 + Math.random() * 0.65,
        gravity: 1.35
      });
    }
  }

  spawnAlcoholMist(origin, dir, upgraded = false, onSlipCallback = null) {
    const count = upgraded ? 22 : 16;
    const geo = new THREE.SphereGeometry(0.068, 6, 6);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.56 });
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(origin).add(new THREE.Vector3(dir.x * 0.45, 1.18, dir.z * 0.45));
      this.scene.add(m);
      const spread = dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.52, (Math.random() - 0.25) * 0.24, (Math.random() - 0.5) * 0.52)).normalize();
      this.particles.push({
        mesh: m,
        vel: spread.multiplyScalar((upgraded ? 8.2 : 5.8) + Math.random() * 2.2),
        rotVel: new THREE.Vector3(),
        life: 0.38 + Math.random() * 0.18,
        maxLife: 0.48,
        gravity: 1.6,
        grow: 1.85,
        fade: true
      });
    }

    // Glossy wet floor puddle ahead of player
    const dist = upgraded ? 2.4 : 1.8;
    const px = origin.x + dir.x * dist;
    const pz = origin.z + dir.z * dist;
    this.spawnPuddle(px, pz, upgraded ? 1.45 : 1.12, onSlipCallback);
  }

  spawnPuddle(x, z, radius = 1.1, onSlip = null) {
    const geo = new THREE.CircleGeometry(radius, 20);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.48,
      roughness: 0.04,
      metalness: 0.35
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.015, z);
    this.scene.add(m);
    this.puddles.push({
      mesh: m,
      x,
      z,
      radius,
      life: 10,
      onSlip
    });
  }

  _alignBeamMesh(mesh, start, end) {
    _laserDir.subVectors(end, start);
    const dist = _laserDir.length();
    if (dist > 1e-4) {
      _laserDir.divideScalar(dist);
      mesh.position.copy(start).lerp(end, 0.5);
      mesh.scale.set(1, dist, 1);
      mesh.quaternion.setFromUnitVectors(_laserUp, _laserDir);
    } else {
      mesh.position.copy(start);
      mesh.scale.set(1, 0.001, 1);
    }
  }

  spawnLaserBeam(start, end, tipAnchor = null) {
    const geo = new THREE.CylinderGeometry(0.018, 0.018, 1, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0.96 });
    const mesh = new THREE.Mesh(geo, mat);
    this._alignBeamMesh(mesh, start, end);
    this.scene.add(mesh);
    const endCopy = end.clone();
    this.beams.push({ mesh, life: 0.18, maxLife: 0.18, isBeam: true, tipAnchor, end: endCopy });

    this.lastLaserBeam = {
      start: start.clone(),
      end: end.clone(),
      active: true
    };

    // Glowing red laser dot + visible rising heat smoke at contact point
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2222, transparent: true, opacity: 0.98 })
    );
    dot.position.copy(end);
    this.scene.add(dot);
    this.beams.push({ mesh: dot, life: 0.24, maxLife: 0.24, isBeam: false });
    this.spawnSmokePuff(end, 6);
  }

  igniteTarget(targetObj) {
    const pos = targetObj.pos || targetObj.mesh?.position;
    if (!pos) return false;

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.55, 8),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88 })
    );
    flame.position.set(pos.x, (targetObj.height || 1.6) + 0.35, pos.z);
    this.scene.add(flame);
    this.flames.push({ mesh: flame, target: targetObj, life: 5.0 });

    this.ignitionCount++;
    if (this.ignitionCount >= SPRINKLER_IGNITION_THRESHOLD && this.sprinklerTimer <= 0) {
      this.ignitionCount = 0;
      this.sprinklerTimer = SPRINKLER_DURATION_SEC;
      if (this.sprinklerVignetteEl) this.sprinklerVignetteEl.classList.remove('hidden');
      if (this._onSprinklerTriggered) this._onSprinklerTriggered();
      return true;
    }
    return false;
  }

  spawnDizzyStars(npc, duration = 2.4) {
    if (!npc || !npc.pos) return;
    // Remove any existing dizzy stars on this NPC first
    for (let i = this.dizzyStars.length - 1; i >= 0; i--) {
      if (this.dizzyStars[i].npc === npc) {
        this.scene.remove(this.dizzyStars[i].group);
        this.dizzyStars.splice(i, 1);
      }
    }

    const group = new THREE.Group();
    const starShape = new THREE.Shape();
    const spikes = 5;
    const outerR = 0.165;
    const innerR = 0.075;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
      if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    starShape.closePath();

    const starGeo = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.008,
      bevelSegments: 1
    });
    starGeo.center();
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.05,
      roughness: 0.2,
      metalness: 0.25
    });

    const radius = 0.42;
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const star = new THREE.Mesh(starGeo, starMat);
      star.position.set(Math.cos(ang) * radius, 0, Math.sin(ang) * radius);
      star.rotation.x = 0.32;
      group.add(star);
    }

    group.position.set(npc.pos.x, npc.pos.y + 1.65, npc.pos.z);
    this.scene.add(group);
    npc.stars = 3;
    this.dizzyStars.push({ group, npc, life: duration, angle: 0 });
  }

  spawnRing(pos, maxRadius = 2.4, color = 0xf59e0b, duration = 0.45) {
    const cappedRadius = Math.min(2.4, Math.max(0.8, maxRadius));
    const geo = new THREE.RingGeometry(0.82, 1.0, 32);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      blending: THREE.AdditiveBlending
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    const yOffset = 0.035 + (this._ringLayer++ % 12) * 0.012;
    mesh.position.set(pos.x, yOffset, pos.z);
    mesh.scale.set(0.35, 0.35, 1);
    this.scene.add(mesh);
    this.rings.push({ mesh, life: duration, maxLife: duration, maxRadius: cappedRadius });
  }

  update(dt, camera, sprinklers = []) {
    this._lastCamera = camera;

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
    }

    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 0.9);
    }

    if (this.camPunch.lengthSq() > 0.00001) {
      this.camPunch.multiplyScalar(Math.exp(-16 * dt));
    } else {
      this.camPunch.set(0, 0, 0);
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;
      if (p.grow) {
        const s = 1 + p.grow * dt;
        p.mesh.scale.multiplyScalar(s);
      }
      if (p.fade && p.maxLife && p.mesh.material) {
        p.mesh.material.opacity = Math.max(0, (p.life / p.maxLife) * 0.65);
      }
      if (p.mesh.position.y < 0.03) {
        p.mesh.position.y = 0.03;
        p.vel.y *= -0.35;
      }
    }

    // Rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        this.rings.splice(i, 1);
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      const s = 0.35 + prog * (r.maxRadius - 0.35);
      r.mesh.scale.set(s, s, 1);
      r.mesh.material.opacity = (1 - prog) * 0.78;
    }

    // Beams
    let anyBeamActive = false;
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.scene.remove(b.mesh);
        this.beams.splice(i, 1);
      } else {
        if (b.isBeam) {
          anyBeamActive = true;
          if (b.tipAnchor && b.end) {
            b.tipAnchor.updateMatrixWorld(true);
            b.tipAnchor.getWorldPosition(_laserStart);
            this._alignBeamMesh(b.mesh, _laserStart, b.end);
            if (this.lastLaserBeam?.start) {
              this.lastLaserBeam.start.copy(_laserStart);
            }
          }
        }
        b.mesh.material.opacity = b.life / (b.maxLife || 0.18);
      }
    }
    if (this.lastLaserBeam) {
      this.lastLaserBeam.active = anyBeamActive;
    }

    // Head shame flames
    for (let i = this.flames.length - 1; i >= 0; i--) {
      const f = this.flames[i];
      f.life -= dt;
      if (f.life <= 0 || this.sprinklerTimer > 0) {
        this.scene.remove(f.mesh);
        this.flames.splice(i, 1);
        continue;
      }
      const tp = f.target.pos || f.target.mesh?.position;
      if (tp) {
        f.mesh.position.set(tp.x, (f.target.height || 1.6) + 0.35, tp.z);
        f.mesh.scale.y = 0.85 + Math.sin(performance.now() * 0.02) * 0.25;
      }
    }

    // Orbiting golden dizzy stars (chair_dizzy)
    for (let i = this.dizzyStars.length - 1; i >= 0; i--) {
      const ds = this.dizzyStars[i];
      ds.life -= dt;
      if (ds.life <= 0 || !ds.npc || ds.npc.reactionType !== 'chair_dizzy') {
        this.scene.remove(ds.group);
        if (ds.npc) ds.npc.stars = 0;
        this.dizzyStars.splice(i, 1);
        continue;
      }
      ds.angle += dt * 5.2;
      const elapsed = ds.npc.reactionElapsed || 0;
      const headH = elapsed < 0.35 ? 1.65 : 1.18;
      ds.group.position.set(ds.npc.pos.x, ds.npc.pos.y + headH, ds.npc.pos.z);
      ds.group.rotation.y = ds.angle;
      ds.group.children.forEach((star, idx) => {
        star.rotation.y += dt * 4.5;
        star.rotation.z += dt * 2.2;
        star.position.y = Math.sin(ds.angle * 1.5 + idx * 2.1) * 0.06;
      });
    }

    // Puddles
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const pud = this.puddles[i];
      pud.life -= dt;
      if (pud.life <= 0) {
        this.scene.remove(pud.mesh);
        this.puddles.splice(i, 1);
      } else if (pud.life < 2) {
        pud.mesh.material.opacity = (pud.life / 2) * 0.42;
      }
    }

    // Sprinkler rain event
    if (this.sprinklerTimer > 0) {
      this.sprinklerTimer -= dt;
      if (sprinklers.length > 0 && Math.random() < 0.7) {
        const sp = sprinklers[Math.floor(Math.random() * sprinklers.length)];
        const drop = new THREE.Mesh(
          new THREE.BoxGeometry(0.025, 0.22, 0.025),
          new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.75 })
        );
        drop.position.copy(sp.pos).add(new THREE.Vector3((Math.random() - 0.5) * 2.5, -0.2, (Math.random() - 0.5) * 2.5));
        this.scene.add(drop);
        this.particles.push({
          mesh: drop,
          vel: new THREE.Vector3(0, -6.5, 0),
          rotVel: new THREE.Vector3(),
          life: 0.55,
          gravity: 4
        });
      }
      if (this.sprinklerTimer <= 0 && this.sprinklerVignetteEl) {
        this.sprinklerVignetteEl.classList.add('hidden');
      }
    }
  }
}
