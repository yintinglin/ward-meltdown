/**
 * FXManager: Particles (flying NHI papers, alcohol mist, sparks, sprinkler rain),
 * wet floor puddles, laser beam & head shame-flames, shockwave/shout rings,
 * hit-stop, camera micro-shake, and 3D->2D floating comic popups.
 */

import * as THREE from 'three';
import { SPRINKLER_IGNITION_THRESHOLD, SPRINKLER_DURATION_SEC } from './config.js';

const _proj = new THREE.Vector3();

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

    this.ignitionCount = 0;
    this.sprinklerTimer = 0;
    this.hitStopTimer = 0;
    this.shakeIntensity = 0;

    this._onSprinklerTriggered = null;
  }

  setSprinklerCallback(cb) {
    this._onSprinklerTriggered = cb;
  }

  triggerHitStop(duration = 0.045) {
    this.hitStopTimer = Math.max(this.hitStopTimer, duration);
  }

  addCameraShake(amount = 0.12) {
    this.shakeIntensity = Math.min(0.45, Math.max(this.shakeIntensity, amount));
  }

  spawnPopup(worldPos, text, color = '#fde047') {
    if (!this.popupLayer || !this._lastCamera) return;
    _proj.copy(worldPos).project(this._lastCamera);
    if (_proj.z > 1) return;

    const sx = (_proj.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-_proj.y * 0.5 + 0.5) * window.innerHeight;

    const el = document.createElement('div');
    el.className = 'comic-popup';
    el.textContent = text;
    el.style.left = `${sx}px`;
    el.style.top = `${sy}px`;
    el.style.color = color;
    this.popupLayer.appendChild(el);
    setTimeout(() => el.remove(), 860);
  }

  spawnSparks(pos, count = 8, color = 0xfbbf24) {
    const geo = new THREE.OctahedronGeometry(0.06, 0);
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 6,
          2 + Math.random() * 4,
          (Math.random() - 0.5) * 6
        ),
        rotVel: new THREE.Vector3(8, 8, 8),
        life: 0.45 + Math.random() * 0.25,
        gravity: 12
      });
    }
  }

  spawnPapers(origin, dir, count = 6) {
    const geo = new THREE.PlaneGeometry(0.22, 0.3);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(origin).add(new THREE.Vector3(0, 1.2, 0));
      this.scene.add(m);
      const spread = dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.25 + Math.random() * 0.3, (Math.random() - 0.5) * 0.9)).normalize();
      this.particles.push({
        mesh: m,
        vel: spread.multiplyScalar(7 + Math.random() * 4),
        rotVel: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
        life: 0.8 + Math.random() * 0.4,
        gravity: 4.5
      });
    }
  }

  spawnAlcoholMist(origin, dir, upgraded = false, onSlipCallback = null) {
    const count = upgraded ? 16 : 10;
    const geo = new THREE.SphereGeometry(0.08, 6, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.7 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(origin).add(new THREE.Vector3(0, 1.15, 0));
      this.scene.add(m);
      const spread = dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.3) * 0.25, (Math.random() - 0.5) * 0.6)).normalize();
      this.particles.push({
        mesh: m,
        vel: spread.multiplyScalar((upgraded ? 8.5 : 5.5) + Math.random() * 2.5),
        rotVel: new THREE.Vector3(),
        life: 0.45 + Math.random() * 0.2,
        gravity: 2.5
      });
    }

    // Wet floor puddle ahead of player
    const dist = upgraded ? 2.6 : 1.9;
    const px = origin.x + dir.x * dist;
    const pz = origin.z + dir.z * dist;
    this.spawnPuddle(px, pz, upgraded ? 1.55 : 1.15, onSlipCallback);
  }

  spawnPuddle(x, z, radius = 1.2, onSlip = null) {
    const geo = new THREE.CircleGeometry(radius, 20);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
      metalness: 0.3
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

  spawnLaserBeam(start, end) {
    const dist = start.distanceTo(end);
    const geo = new THREE.CylinderGeometry(0.035, 0.035, dist, 8);
    const mat = new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.9 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(end, start).normalize());
    this.scene.add(mesh);
    this.beams.push({ mesh, life: 0.18 });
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

  spawnRing(pos, maxRadius = 4.0, color = 0xf59e0b, duration = 0.42) {
    const geo = new THREE.RingGeometry(0.25, 0.45, 28);
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.08, pos.z);
    this.scene.add(mesh);
    this.rings.push({ mesh, life: duration, maxLife: duration, maxRadius });
  }

  update(dt, camera, sprinklers = []) {
    this._lastCamera = camera;

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
    }

    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 0.9);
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
      const s = 1 + prog * r.maxRadius * 2;
      r.mesh.scale.set(s, s, 1);
      r.mesh.material.opacity = (1 - prog) * 0.85;
    }

    // Beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.scene.remove(b.mesh);
        this.beams.splice(i, 1);
      } else {
        b.mesh.material.opacity = b.life / 0.18;
      }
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
