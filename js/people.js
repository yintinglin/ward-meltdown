/**
 * PeopleManager: Spawns Player (attending) + 12 NPCs across 6 TARGET_TYPES,
 * drives safe additive Bip01 skeletal animations, NPC AI, knockback physics,
 * wet-floor slipping, and 3D->2D speech bubble projection.
 */

import * as THREE from 'three';
import { TARGET_TYPES, TOOL_HIT_LINES, WARD_BOUNDS } from './config.js';
import { cloneAvatar, createContactShadowTex } from './assets.js';

const _qTmp = new THREE.Quaternion();
const _vTmp1 = new THREE.Vector3();
const _vTmp2 = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function lowerUpperArm(upperArm, forearm, angleFromDownRad = 0.175) {
  if (!upperArm || !forearm || !upperArm.parent) return;
  upperArm.getWorldPosition(_vTmp1);
  forearm.getWorldPosition(_vTmp2);
  const curDir = _vTmp2.sub(_vTmp1);
  if (curDir.lengthSq() < 1e-6) return;
  curDir.normalize();

  const outHoriz = new THREE.Vector3(curDir.x, 0, curDir.z);
  if (outHoriz.lengthSq() > 1e-6) {
    outHoriz.normalize();
  } else {
    outHoriz.set(1, 0, 0);
  }

  const tgtDir = new THREE.Vector3(
    outHoriz.x * Math.sin(angleFromDownRad),
    -Math.cos(angleFromDownRad),
    outHoriz.z * Math.sin(angleFromDownRad)
  ).normalize();

  const parentWorldQuat = new THREE.Quaternion();
  upperArm.parent.getWorldQuaternion(parentWorldQuat);
  const invParent = parentWorldQuat.clone().invert();

  const curLocal = curDir.clone().applyQuaternion(invParent).normalize();
  const tgtLocal = tgtDir.clone().applyQuaternion(invParent).normalize();
  const delta = new THREE.Quaternion().setFromUnitVectors(curLocal, tgtLocal);
  upperArm.quaternion.premultiply(delta);
}

function cacheRestPose(group, bones) {
  group.updateMatrixWorld(true);
  lowerUpperArm(bones.lUpperArm, bones.lForearm, 0.175);
  lowerUpperArm(bones.rUpperArm, bones.rForearm, 0.175);
  group.updateMatrixWorld(true);

  const rest = {};
  const worldQuat = new THREE.Quaternion();
  for (const [k, bone] of Object.entries(bones)) {
    if (!bone) continue;
    bone.getWorldQuaternion(worldQuat);
    const invWorld = worldQuat.clone().invert();
    rest[k] = {
      quat: bone.quaternion.clone(),
      localX: new THREE.Vector3(1, 0, 0).applyQuaternion(invWorld).normalize(),
      localY: new THREE.Vector3(0, 1, 0).applyQuaternion(invWorld).normalize(),
      localZ: new THREE.Vector3(0, 0, 1).applyQuaternion(invWorld).normalize()
    };
  }
  return rest;
}

function applyCharDelta(bones, rest, key, rx, ry, rz) {
  const bone = bones[key];
  const r = rest[key];
  if (!bone || !r) return;
  bone.quaternion.copy(r.quat);
  if (ry !== 0) {
    _qTmp.setFromAxisAngle(r.localY, ry);
    bone.quaternion.multiply(_qTmp);
  }
  if (rx !== 0) {
    _qTmp.setFromAxisAngle(r.localX, rx);
    bone.quaternion.multiply(_qTmp);
  }
  if (rz !== 0) {
    _qTmp.setFromAxisAngle(r.localZ, rz);
    bone.quaternion.multiply(_qTmp);
  }
}

function createHeldToolMeshes() {
  const tools = {};

  // 2: 3D Hospital Folding Chair / Ward Chair (metallic frame + blue cushioned seat & backrest)
  const chair = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.25 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.52 });

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.40), cushionMat);
  seat.position.set(0, 0.14, 0.16);
  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.05), cushionMat);
  backrest.position.set(0, 0.36, -0.03);
  backrest.rotation.x = -0.1;

  const legGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.42, 8);
  const lBack = new THREE.Mesh(legGeo, frameMat);
  lBack.position.set(-0.18, 0.18, -0.02);
  const rBack = new THREE.Mesh(legGeo, frameMat);
  rBack.position.set(0.18, 0.18, -0.02);
  const lFront = new THREE.Mesh(legGeo, frameMat);
  lFront.position.set(-0.18, -0.02, 0.32);
  lFront.rotation.x = 0.18;
  const rFront = new THREE.Mesh(legGeo, frameMat);
  rFront.position.set(0.18, -0.02, 0.32);
  rFront.rotation.x = 0.18;

  chair.add(seat, backrest, lBack, rBack, lFront, rFront);
  chair.scale.setScalar(0.88);
  chair.rotation.set(0.35, 0.25, -0.2);
  chair.position.set(0.06, 0.08, 0.12);
  tools.chair = chair;

  // 3: Alcohol spray bottle
  const bottle = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.05, 0.18, 10),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3 })
  );
  const nozzle = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.05, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  nozzle.position.set(0, 0.11, 0.02);
  bottle.add(body, nozzle);
  bottle.position.set(0.04, 0.06, 0.04);
  tools.alcohol = bottle;

  // 4: NHI rejection slips stack
  const paper = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.02, 0.24),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.8 })
  );
  paper.position.set(0.04, 0.04, 0.05);
  tools.nhis = paper;

  // 5: Laser pointer
  const laser = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, 0.18, 8),
    new THREE.MeshStandardMaterial({ color: 0xef4444, metalness: 0.6, roughness: 0.3 })
  );
  laser.rotation.x = Math.PI / 2;
  laser.position.set(0.03, 0.03, 0.08);
  tools.laser = laser;

  // 6: Giant syringe
  const syr = new THREE.Group();
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.52, 12),
    new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.85, roughness: 0.2 })
  );
  barrel.rotation.x = Math.PI / 2;
  const needle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.28, 8),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.2 })
  );
  needle.rotation.x = Math.PI / 2;
  needle.position.z = 0.38;
  const plunger = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 })
  );
  plunger.rotation.x = Math.PI / 2;
  plunger.position.z = -0.32;
  syr.add(barrel, needle, plunger);
  syr.position.set(0.05, 0.05, 0.16);
  tools.syringe = syr;

  // 7: Megaphone
  const mega = new THREE.Group();
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.22, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf97316, side: THREE.DoubleSide, roughness: 0.4 })
  );
  cone.rotation.x = -Math.PI / 2;
  mega.add(cone);
  mega.position.set(0.04, 0.05, 0.12);
  tools.shout = mega;

  return tools;
}

export class PeopleManager {
  constructor(scene, bubbleLayer) {
    this.scene = scene;
    this.bubbleLayer = bubbleLayer;
    this.npcs = [];
    this.player = null;
    this.heldToolMeshes = null;
    this.contactShadowTex = createContactShadowTex();
  }

  _createContactShadow() {
    const mat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.012, 0);
    this.scene.add(mesh);
    return mesh;
  }

  _updateContactShadow(shadow, pos) {
    if (!shadow) return;
    shadow.position.x = pos.x;
    shadow.position.z = pos.z;
    shadow.position.y = 0.012;
    if (pos.y > 0.05) {
      const s = Math.max(0.42, 1 - pos.y * 0.24);
      shadow.scale.set(s, s, 1);
      shadow.material.opacity = Math.max(0.18, 0.72 - pos.y * 0.22);
    } else {
      shadow.scale.set(1, 1, 1);
      shadow.material.opacity = 0.72;
    }
  }

  spawnAll() {
    this._spawnPlayer();
    this._spawnNpcs();
  }

  _spawnPlayer() {
    const avatar = cloneAvatar('attending', 'attending');
    avatar.group.position.set(0, 0, 1.5);
    this.scene.add(avatar.group);

    this.heldToolMeshes = createHeldToolMeshes();
    const handAnchor = avatar.bones.rHand || avatar.bones.rForearm || avatar.group;
    avatar.group.updateMatrixWorld(true);
    const handWorldScale = new THREE.Vector3();
    handAnchor.getWorldScale(handWorldScale);
    const invScale = handWorldScale.x > 0.0001 ? 1 / handWorldScale.x : 1;

    for (const [id, mesh] of Object.entries(this.heldToolMeshes)) {
      mesh.scale.multiplyScalar(invScale);
      mesh.position.multiplyScalar(invScale);
      mesh.visible = false;
      handAnchor.add(mesh);
    }

    const rest = cacheRestPose(avatar.group, avatar.bones);

    this.player = {
      ...avatar,
      rest,
      shadow: this._createContactShadow(),
      pos: avatar.group.position,
      vel: new THREE.Vector3(),
      facing: Math.PI,
      animState: 'idle',
      animTime: 0,
      attackTimer: 0,
      speed: 5.4,
      rampage: false
    };
    this.player.group.rotation.y = Math.PI;
  }

  setPlayerTool(toolId) {
    if (!this.heldToolMeshes) return;
    for (const [id, mesh] of Object.entries(this.heldToolMeshes)) {
      mesh.visible = id === toolId;
    }
  }

  triggerPlayerAttackAnim(toolId) {
    if (!this.player) return;
    const map = {
      kick: 'attack_kick',
      chair: 'attack_sweep',
      harrison: 'attack_sweep',
      syringe: 'attack_poke',
      alcohol: 'attack_spray',
      nhis: 'attack_spray',
      laser: 'attack_spray',
      shout: 'attack_shout'
    };
    this.player.animState = map[toolId] || 'attack_sweep';
    this.player.attackTimer = 0.36;
    this.player.animTime = 0;
  }

  _spawnNpcs() {
    const roster = [
      { typeId: 'noisy_family', x: 3.2, z: -4.2, zone: { x: 3.5, z: -4.0 }, variant: { tint: 0xfdba74, pattern: 'solid', hasMask: false, hasPhone: true } },
      { typeId: 'noisy_family', x: 8.2, z: 4.5, zone: { x: 8.0, z: 4.5 }, variant: { tint: 0x1e3a8a, pattern: 'cardigan', hasMask: true, hasPhone: true } },
      { typeId: 'chatty_patient', x: 6.2, z: -4.5, zone: { x: 6.2, z: -4.5 }, variant: { tint: 0x7dd3fc, pattern: 'solid', hasMask: false, hasPhone: true } },
      { typeId: 'chatty_patient', x: 3.0, z: 4.6, zone: { x: 3.0, z: 4.6 }, variant: { tint: 0xa7f3d0, pattern: 'striped', hasMask: true, hasPhone: false } },
      { typeId: 'rude_patient', x: 8.6, z: -1.8, zone: { x: 8.6, z: -1.8 }, variant: { tint: 0x93c5fd, pattern: 'striped', hasMask: false, hasPhone: true } },
      { typeId: 'rude_patient', x: 1.5, z: 0.2, zone: { x: 1.5, z: 0.2 }, variant: { tint: 0xfca5a5, pattern: 'solid', hasMask: true, hasPhone: true } },
      { typeId: 'lazy_junior', x: -1.5, z: 1.0, zone: { x: -1.5, z: 1.0 }, variant: { tint: 0x38bdf8, pattern: 'scrubs' } },
      { typeId: 'lazy_junior', x: -4.2, z: -1.4, zone: { x: -4.2, z: -1.4 }, variant: { tint: 0x0284c7, pattern: 'scrubs' } },
      { typeId: 'useless_resident', x: -0.8, z: -3.4, zone: { x: -0.8, z: -3.4 }, variant: { tint: 0x10b981, pattern: 'scrubs' } },
      { typeId: 'useless_resident', x: -6.8, z: -4.2, zone: { x: -6.8, z: -4.2 }, variant: { tint: 0x059669, pattern: 'scrubs' } },
      { typeId: 'fake_exec', x: -8.6, z: -5.0, avatarOverride: 'exec_m', zone: { x: -8.0, z: -4.5 }, variant: { tint: 0x1e293b, pattern: 'solid' } },
      { typeId: 'fake_exec', x: 0.2, z: -6.2, avatarOverride: 'exec_f', zone: { x: 0.5, z: -5.5 }, variant: { tint: 0x475569, pattern: 'solid' } }
    ];

    roster.forEach((cfg, idx) => {
      const arch = TARGET_TYPES[cfg.typeId];
      const avatarKey = cfg.avatarOverride || arch.avatarKey;
      const avatar = cloneAvatar(avatarKey, cfg.typeId, cfg.variant);
      avatar.group.position.set(cfg.x, 0, cfg.z);
      this.scene.add(avatar.group);

      const bubbleEl = document.createElement('div');
      bubbleEl.className = 'speech-bubble hidden';
      if (this.bubbleLayer) this.bubbleLayer.appendChild(bubbleEl);

      const npc = {
        id: `npc_${idx + 1}`,
        typeId: cfg.typeId,
        arch,
        ...avatar,
        rest: cacheRestPose(avatar.group, avatar.bones),
        shadow: this._createContactShadow(),
        pos: avatar.group.position,
        vel: new THREE.Vector3(),
        facing: Math.random() * Math.PI * 2,
        homeZone: new THREE.Vector3(cfg.zone.x, 0, cfg.zone.z),
        wanderTarget: new THREE.Vector3(cfg.x, 0, cfg.z),
        wanderTimer: 1 + Math.random() * 3,
        state: 'idle',
        stateTimer: 0,
        hitCount: 0,
        ignited: false,
        igniteTimer: 0,
        slipCooldown: 0,
        bubbleEl,
        bubbleTimer: 0,
        bubbleText: '',
        bubbleAngry: false,
        lastHitBubbleAt: 0,
        lastHitTool: '',
        recentHitLines: [],
        animTime: Math.random() * 10
      };
      this.npcs.push(npc);

      if (idx === 0 || idx === 4 || idx === 8) {
        const lines = arch.idleLines || [];
        if (lines.length > 0) {
          this.say(npc, lines[idx % lines.length], 3.8, false);
        }
      }
    });
  }

  say(npc, text, duration = 3.2, angry = false) {
    npc.bubbleText = text || '';
    npc.bubbleTimer = npc.bubbleText ? duration : 0;
    npc.bubbleAngry = angry;
    if (npc.bubbleEl) {
      npc.bubbleEl.textContent = npc.bubbleText;
      npc.bubbleEl.classList.toggle('angry', angry);
      if (!npc.bubbleText) {
        npc.bubbleEl.classList.add('hidden');
      }
    }
  }

  pickHitLine(npc, toolId) {
    const key = toolId === 'harrison' ? 'chair' : toolId;
    const roleToolLines = npc.arch?.toolHitLines?.[key] || [];
    const globalToolLines = TOOL_HIT_LINES[key] || [];
    const archLines = TARGET_TYPES[npc.typeId]?.hitLines || npc.arch?.hitLines || [];
    const recent = npc.recentHitLines || (npc.recentHitLines = []);

    // Prefer role-specific toolHitLines first, then global TOOL_HIT_LINES, then archetype hitLines
    const pools = [roleToolLines, globalToolLines, archLines].filter((p) => p.length > 0);
    let candidates = [];
    for (const pool of pools) {
      const fresh = pool.filter((l) => !recent.includes(l));
      if (fresh.length > 0) {
        candidates = fresh;
        break;
      }
    }
    if (candidates.length === 0) {
      candidates = roleToolLines.length > 0 ? roleToolLines : (globalToolLines.length > 0 ? globalToolLines : archLines);
    }

    const line = candidates.length > 0
      ? candidates[Math.floor(Math.random() * candidates.length)]
      : '哎唷喂呀！';

    recent.push(line);
    if (recent.length > 5) recent.shift();
    return line;
  }

  hitNpc(npc, impulseVec, toolId, { slip = false, ignite = false } = {}) {
    npc.hitCount++;
    npc.vel.copy(impulseVec);
    npc.slipCooldown = slip ? 2.2 : npc.slipCooldown;
    npc.lastHitTool = toolId === 'harrison' ? 'chair' : toolId;
    npc.lastHitBubbleAt = performance.now();

    if (slip) {
      npc.state = 'slip_fall';
      npc.stateTimer = 1.65;
      this.say(npc, this.pickHitLine(npc, 'slip'), 3.2, false);
    } else {
      npc.state = 'knocked_fly';
      npc.stateTimer = 0.92;
      this.say(npc, this.pickHitLine(npc, npc.lastHitTool), 3.2, npc.arch.behavior === 'scold');
    }

    if (ignite) {
      npc.ignited = true;
      npc.igniteTimer = 5.5;
    }

    // Face away from impulse
    if (impulseVec.lengthSq() > 0.05) {
      npc.facing = Math.atan2(impulseVec.x, impulseVec.z);
    }
  }

  update(dt, camera, puddles = []) {
    this._updatePlayerAnim(dt);
    this._updateNpcs(dt, puddles);
    this._updateBubbles(dt, camera);
  }

  _updatePlayerAnim(dt) {
    const p = this.player;
    if (!p) return;
    p.animTime += dt;

    if (p.attackTimer > 0) {
      p.attackTimer -= dt;
      if (p.attackTimer <= 0) {
        p.animState = p.vel.lengthSq() > 0.2 ? 'walk' : 'idle';
      }
    } else {
      p.animState = p.vel.lengthSq() > 0.2 ? 'walk' : 'idle';
    }

    this._animateCharacter(p.bones, p.rest, p.animState, p.animTime, p.attackTimer);
    this._updateContactShadow(p.shadow, p.pos);
  }

  _updateNpcs(dt, puddles) {
    const playerPos = this.player ? this.player.pos : new THREE.Vector3();

    for (const npc of this.npcs) {
      npc.animTime += dt;
      if (npc.slipCooldown > 0) npc.slipCooldown -= dt;
      if (npc.igniteTimer > 0) {
        npc.igniteTimer -= dt;
        if (npc.igniteTimer <= 0) npc.ignited = false;
      }

      // Check wet puddle slip
      if (npc.slipCooldown <= 0 && npc.state !== 'slip_fall' && npc.state !== 'knocked_fly') {
        for (const pud of puddles) {
          const dx = npc.pos.x - pud.x;
          const dz = npc.pos.z - pud.z;
          if (dx * dx + dz * dz < pud.radius * pud.radius) {
            const slideDir = new THREE.Vector3(Math.sin(npc.facing), 1.6, Math.cos(npc.facing)).multiplyScalar(4.2);
            this.hitNpc(npc, slideDir, 'slip', { slip: true });
            if (pud.onSlip) pud.onSlip(npc);
            break;
          }
        }
      }

      // Physics integration for NPC
      if (npc.state === 'knocked_fly' || npc.state === 'slip_fall') {
        npc.stateTimer -= dt;
        npc.pos.addScaledVector(npc.vel, dt);
        npc.vel.y -= 16 * dt;
        npc.vel.x *= Math.pow(0.18, dt);
        npc.vel.z *= Math.pow(0.18, dt);
        if (npc.pos.y < 0) {
          npc.pos.y = 0;
          npc.vel.y = 0;
        }
        if (npc.stateTimer <= 0) {
          npc.pos.y = 0;
          const freshHit = performance.now() - (npc.lastHitBubbleAt || 0) < 1500;
          if (npc.arch.behavior === 'scold' && Math.random() < 0.65) {
            npc.state = 'chase_scold';
            npc.stateTimer = 4.5;
            if (!freshHit) {
              this.say(npc, this.pickHitLine(npc, 'chase'), 2.8, true);
            }
          } else {
            npc.state = 'run_flee';
            npc.stateTimer = 3.2;
            if (!freshHit && Math.random() < 0.55) {
              this.say(npc, this.pickHitLine(npc, 'flee'), 2.6, false);
            }
          }
        }
      } else if (npc.state === 'run_flee') {
        npc.stateTimer -= dt;
        const away = new THREE.Vector3().subVectors(npc.pos, playerPos);
        away.y = 0;
        if (away.lengthSq() < 0.01) away.set(1, 0, 0);
        away.normalize();
        npc.pos.addScaledVector(away, 3.8 * dt);
        npc.facing = Math.atan2(away.x, away.z);
        if (npc.stateTimer <= 0) npc.state = 'idle';
      } else if (npc.state === 'chase_scold') {
        npc.stateTimer -= dt;
        const toPlayer = new THREE.Vector3().subVectors(playerPos, npc.pos);
        toPlayer.y = 0;
        const dist = toPlayer.length();
        if (dist > 1.5) {
          toPlayer.normalize();
          npc.pos.addScaledVector(toPlayer, 2.7 * dt);
        }
        npc.facing = Math.atan2(toPlayer.x, toPlayer.z);
        if (npc.stateTimer <= 0) npc.state = 'idle';
      } else {
        // Idle / patrol in home zone
        npc.wanderTimer -= dt;
        if (npc.wanderTimer <= 0) {
          npc.wanderTimer = 2.5 + Math.random() * 3.5;
          npc.wanderTarget.set(
            npc.homeZone.x + (Math.random() - 0.5) * 3.4,
            0,
            npc.homeZone.z + (Math.random() - 0.5) * 3.4
          );
        }
        const toTarget = new THREE.Vector3().subVectors(npc.wanderTarget, npc.pos);
        toTarget.y = 0;
        if (toTarget.length() > 0.25) {
          npc.state = 'walk';
          toTarget.normalize();
          npc.pos.addScaledVector(toTarget, 1.35 * dt);
          npc.facing = Math.atan2(toTarget.x, toTarget.z);
        } else {
          npc.state = 'idle';
        }
      }

      // Clamp to ward bounds
      npc.pos.x = THREE.MathUtils.clamp(npc.pos.x, WARD_BOUNDS.minX + 0.6, WARD_BOUNDS.maxX - 0.6);
      npc.pos.z = THREE.MathUtils.clamp(npc.pos.z, WARD_BOUNDS.minZ + 0.6, WARD_BOUNDS.maxZ - 0.6);
      npc.group.rotation.y = npc.facing;

      // Idle speech bubbles
      if (npc.bubbleTimer > 0) {
        npc.bubbleTimer -= dt;
        if (npc.bubbleTimer <= 0) {
          npc.bubbleText = '';
          if (npc.bubbleEl) {
            npc.bubbleEl.classList.add('hidden');
          }
        }
      } else if (Math.random() < dt * 0.18 && npc.state !== 'knocked_fly') {
        const lines = npc.arch.idleLines;
        this.say(npc, lines[Math.floor(Math.random() * lines.length)], 3.0, false);
      }

      const isSpeaking = npc.bubbleTimer > 0 && npc.state === 'idle';
      this._animateCharacter(npc.bones, npc.rest, npc.state, npc.animTime, npc.stateTimer, isSpeaking);
      this._updateContactShadow(npc.shadow, npc.pos);
    }
  }

  _animateCharacter(bones, rest, state, t, timer = 0, isSpeaking = false) {
    // Reset all cached bones to relaxed rest first
    for (const key of Object.keys(rest)) {
      if (bones[key]) bones[key].quaternion.copy(rest[key].quat);
    }

    if (state === 'idle') {
      const breath = Math.sin(t * 2.2) * 0.032;
      applyCharDelta(bones, rest, 'spine', breath, 0, 0);
      applyCharDelta(bones, rest, 'head', -breath * 0.55, Math.sin(t * 0.9) * 0.09, 0);
      if (isSpeaking) {
        // Expressive talking/gesturing arms when speaking idle lines
        const gesture = Math.sin(t * 7.5) * 0.22;
        applyCharDelta(bones, rest, 'lUpperArm', -0.25 + gesture * 0.6, 0, 0.08);
        applyCharDelta(bones, rest, 'rUpperArm', -0.42 - gesture, 0, -0.08);
        applyCharDelta(bones, rest, 'lForearm', -0.55 + gesture * 0.3, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -0.75 - gesture * 0.4, 0, 0);
      } else {
        applyCharDelta(bones, rest, 'lUpperArm', 0.04, 0, 0.05);
        applyCharDelta(bones, rest, 'rUpperArm', 0.04, 0, -0.05);
        applyCharDelta(bones, rest, 'lForearm', -0.28, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -0.28, 0, 0);
      }
      return;
    }

    if (state === 'walk' || state === 'run_flee' || state === 'chase_scold') {
      const isFlee = state === 'run_flee';
      const freq = isFlee ? 11.5 : 6.8;
      const amp = isFlee ? 0.62 : 0.42;
      const swing = Math.sin(t * freq) * amp;
      applyCharDelta(bones, rest, 'lThigh', -swing, 0, 0);
      applyCharDelta(bones, rest, 'rThigh', swing, 0, 0);
      applyCharDelta(bones, rest, 'lCalf', Math.max(0, swing) * 0.65, 0, 0);
      applyCharDelta(bones, rest, 'rCalf', Math.max(0, -swing) * 0.65, 0, 0);

      if (isFlee) {
        // Panic: raise both arms overhead while running
        const flail = Math.sin(t * 15) * 0.28;
        applyCharDelta(bones, rest, 'lUpperArm', -2.55 + flail, 0, 0);
        applyCharDelta(bones, rest, 'rUpperArm', -2.55 - flail, 0, 0);
        applyCharDelta(bones, rest, 'lForearm', -0.45, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -0.45, 0, 0);
      } else {
        applyCharDelta(bones, rest, 'lUpperArm', swing * 0.72, 0, 0);
        applyCharDelta(bones, rest, 'rUpperArm', -swing * 0.72, 0, 0);
        applyCharDelta(bones, rest, 'lForearm', -0.28, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -0.28, 0, 0);
      }

      if (state === 'chase_scold') {
        applyCharDelta(bones, rest, 'rUpperArm', -1.35 + Math.sin(t * 14) * 0.25, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -0.45, 0, 0);
      }
      applyCharDelta(bones, rest, 'spine', isFlee ? 0.18 : 0.06, Math.cos(t * freq) * 0.06, 0);
      return;
    }

    if (state === 'slip_fall') {
      // Comical slip-on-back pose: torso flat back, legs kicked upward
      const wobble = Math.sin(t * 12) * 0.16;
      applyCharDelta(bones, rest, 'pelvis', -1.48, 0, wobble);
      applyCharDelta(bones, rest, 'spine', -0.18, 0, 0);
      applyCharDelta(bones, rest, 'lUpperArm', -2.2, 0, -0.35);
      applyCharDelta(bones, rest, 'rUpperArm', -2.2, 0, 0.35);
      applyCharDelta(bones, rest, 'lForearm', -0.3, 0, 0);
      applyCharDelta(bones, rest, 'rForearm', -0.3, 0, 0);
      applyCharDelta(bones, rest, 'lThigh', -1.15 + Math.sin(t * 16) * 0.2, 0, 0);
      applyCharDelta(bones, rest, 'rThigh', -1.05 - Math.sin(t * 16) * 0.2, 0, 0);
      applyCharDelta(bones, rest, 'lCalf', 0.25, 0, 0);
      applyCharDelta(bones, rest, 'rCalf', 0.35, 0, 0);
      return;
    }

    if (state === 'knocked_fly') {
      // Dramatic slapstick hit-launch / tumble / limb-flail / spin
      const spin = t * 9.5;
      const flail = Math.sin(t * 20) * 0.65;
      applyCharDelta(bones, rest, 'pelvis', -1.1 + Math.sin(t * 8) * 0.28, spin, Math.cos(t * 11) * 0.45);
      applyCharDelta(bones, rest, 'lUpperArm', -2.0 + flail, 0, -0.35);
      applyCharDelta(bones, rest, 'rUpperArm', -2.0 - flail, 0, 0.35);
      applyCharDelta(bones, rest, 'lForearm', -0.45, 0, 0);
      applyCharDelta(bones, rest, 'rForearm', -0.45, 0, 0);
      applyCharDelta(bones, rest, 'lThigh', -0.75 + flail * 0.5, 0, 0);
      applyCharDelta(bones, rest, 'rThigh', -0.55 - flail * 0.5, 0, 0);
      return;
    }

    if (state === 'attack_kick') {
      const p = Math.sin(Math.min(1, (0.36 - timer) / 0.36) * Math.PI);
      applyCharDelta(bones, rest, 'rThigh', -p * 1.45, 0, 0);
      applyCharDelta(bones, rest, 'rCalf', p * 0.35, 0, 0);
      applyCharDelta(bones, rest, 'spine', -p * 0.25, p * 0.35, 0);
      applyCharDelta(bones, rest, 'lUpperArm', -p * 0.65, 0, 0);
      applyCharDelta(bones, rest, 'rUpperArm', p * 0.55, 0, 0);
      return;
    }

    if (state === 'attack_sweep') {
      // Wide horizontal WWE-style chair smash arc
      const p = Math.min(1, Math.max(0, (0.36 - timer) / 0.36));
      const yaw = (p - 0.5) * 2.85;
      applyCharDelta(bones, rest, 'spine', 0.18, yaw, 0);
      applyCharDelta(bones, rest, 'rUpperArm', -1.35, yaw * 0.85, 0.25);
      applyCharDelta(bones, rest, 'rForearm', -0.4, 0, 0);
      applyCharDelta(bones, rest, 'lUpperArm', -0.75, yaw * 0.5, -0.2);
      return;
    }

    if (state === 'attack_poke' || state === 'attack_spray') {
      const p = Math.sin(Math.min(1, (0.36 - timer) / 0.36) * Math.PI);
      applyCharDelta(bones, rest, 'rUpperArm', -1.45 * p, 0, 0);
      applyCharDelta(bones, rest, 'rForearm', -0.35 * p, 0, 0);
      applyCharDelta(bones, rest, 'spine', 0.2 * p, -0.22 * p, 0);
      return;
    }

    if (state === 'attack_shout') {
      applyCharDelta(bones, rest, 'spine', -0.25, 0, 0);
      applyCharDelta(bones, rest, 'head', -0.32, 0, 0);
      applyCharDelta(bones, rest, 'rUpperArm', -1.6, 0, 0);
      applyCharDelta(bones, rest, 'rForearm', -1.1, 0, 0);
      applyCharDelta(bones, rest, 'lUpperArm', -1.2, 0, 0);
    }
  }

  _updateBubbles(dt, camera) {
    if (!camera || !this.bubbleLayer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;

    for (const npc of this.npcs) {
      if (!npc.bubbleEl) continue;
      if (!npc.bubbleText || npc.bubbleTimer <= 0) {
        npc.bubbleEl.classList.add('hidden');
        continue;
      }
      _projVec.copy(npc.pos).add(new THREE.Vector3(0, npc.height + 0.22, 0));
      _projVec.project(camera);
      if (_projVec.z > 1) {
        npc.bubbleEl.classList.add('hidden');
        continue;
      }
      const sx = (_projVec.x * 0.5 + 0.5) * w;
      const sy = (-_projVec.y * 0.5 + 0.5) * h;
      npc.bubbleEl.style.left = `${sx}px`;
      npc.bubbleEl.style.top = `${sy}px`;
      npc.bubbleEl.classList.remove('hidden');
    }
  }
}
