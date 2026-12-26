/**
 * ToolSystem: Manages the 7 chaos tools, cooldowns, mission-unlocked upgrades,
 * diminishing returns / variety bonus, physical projectiles, and 6 context actions.
 */

import * as THREE from 'three';
import { TOOLS, WARD_BOUNDS } from './config.js';

const _forward = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

const SHOUT_LINES = [
  '明天全部留院報 case！',
  '出院單我現在就開！',
  '這個月健保點數全部自己補！'
];

export class ToolSystem {
  constructor({
    scene,
    RAPIER,
    rapierWorld,
    people,
    worldData,
    fx,
    sound,
    onScore,
    onMissionEvent,
    onOpenCloseup
  }) {
    this.scene = scene;
    this.RAPIER = RAPIER;
    this.rapierWorld = rapierWorld;
    this.people = people;
    this.worldData = worldData;
    this.fx = fx;
    this.sound = sound;
    this.onScore = onScore || (() => {});
    this.onMissionEvent = onMissionEvent || (() => {});
    this.onOpenCloseup = onOpenCloseup || (() => {});

    this.activeIndex = 0;
    this.cooldownTimer = 0;

    // 4 progressive mission-unlocked upgrades
    this.upgradeOrder = ['alcohol', 'nhis', 'laser', 'syringe'];
    this.unlockedUpgrades = new Set();

    // Diminishing returns & variety tracking
    this.lastToolId = null;
    this.repeatCount = 0;

    // Active projectiles (NHI paper stacks, etc.) & visual sweep arcs
    this.projectiles = [];
    this.sweepArcs = [];

    // Stats
    this.toolUsage = {};
    TOOLS.forEach((t) => {
      this.toolUsage[t.id] = 0;
    });
  }

  getActiveTool() {
    return TOOLS[this.activeIndex] || TOOLS[0];
  }

  selectTool(idx) {
    if (idx < 0 || idx >= TOOLS.length) return;
    this.activeIndex = idx;
    const tool = this.getActiveTool();
    if (this.people) {
      this.people.setPlayerTool(tool.id);
    }
    return tool;
  }

  isUpgraded(toolId, isRampage = false) {
    return isRampage || this.unlockedUpgrades.has(toolId);
  }

  unlockNextUpgrade() {
    for (const id of this.upgradeOrder) {
      if (!this.unlockedUpgrades.has(id)) {
        this.unlockedUpgrades.add(id);
        const tool = TOOLS.find((t) => t.id === id);
        return { toolId: id, tool };
      }
    }
    return null;
  }

  getUpgradesCount() {
    return this.unlockedUpgrades.size;
  }

  reset() {
    this.activeIndex = 0;
    this.cooldownTimer = 0;
    this.unlockedUpgrades.clear();
    this.lastToolId = null;
    this.repeatCount = 0;
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles.length = 0;
    for (const a of this.sweepArcs) {
      this.scene.remove(a.mesh);
    }
    this.sweepArcs.length = 0;
    TOOLS.forEach((t) => {
      this.toolUsage[t.id] = 0;
    });
    if (this.people) {
      this.people.setPlayerTool(this.getActiveTool().id);
    }
  }

  _computeVarietyMult(toolId) {
    if (this.lastToolId === toolId) {
      this.repeatCount++;
      if (this.repeatCount >= 3) {
        return Math.max(0.45, 1 - (this.repeatCount - 2) * 0.15);
      }
      return 1.0;
    }
    const hadPrevious = this.lastToolId !== null;
    this.lastToolId = toolId;
    this.repeatCount = 1;
    return hadPrevious ? 1.2 : 1.0;
  }

  _awardHit(basePoints, varietyMult, label, pos, color = '#fde047') {
    const pts = Math.round(basePoints * varietyMult);
    this.onScore(pts, label, pos);
    if (pos) {
      this.fx.spawnPopup(pos, label, color);
    }
    return pts;
  }

  _applyPropImpulse(prop, impulseVec, torqueScale = 1.6) {
    if (!prop || !prop.body) return;
    prop.body.wakeUp();
    prop.body.applyImpulse({ x: impulseVec.x, y: impulseVec.y, z: impulseVec.z }, true);
    prop.body.applyTorqueImpulse(
      {
        x: (Math.random() - 0.5) * torqueScale,
        y: (Math.random() - 0.5) * torqueScale,
        z: (Math.random() - 0.5) * torqueScale
      },
      true
    );
    prop.hitCount = (prop.hitCount || 0) + 1;
    prop.lastHitTime = performance.now();
  }

  executeAttack(playerPos, playerYaw, isRampage = false) {
    if (this.cooldownTimer > 0) return false;

    const tool = this.getActiveTool();
    const upgraded = this.isUpgraded(tool.id, isRampage);
    let cd = tool.cooldown;
    if (tool.id === 'syringe' && upgraded) cd = 0.28;
    if (isRampage) cd *= 0.62;
    this.cooldownTimer = cd;

    this.toolUsage[tool.id] = (this.toolUsage[tool.id] || 0) + 1;
    const varietyMult = this._computeVarietyMult(tool.id);

    if (this.people) {
      this.people.triggerPlayerAttackAnim(tool.id);
    }

    _forward.set(Math.sin(playerYaw), 0, Math.cos(playerYaw)).normalize();

    switch (tool.id) {
      case 'kick':
        this._execKick(playerPos, _forward, tool, upgraded || isRampage, varietyMult);
        break;
      case 'chair':
      case 'harrison':
        this._execChair(playerPos, _forward, playerYaw, tool, upgraded || isRampage, varietyMult);
        break;
      case 'alcohol':
        this._execAlcohol(playerPos, _forward, tool, upgraded, varietyMult);
        break;
      case 'nhis':
        this._execNhis(playerPos, _forward, tool, upgraded, varietyMult);
        break;
      case 'laser':
        this._execLaser(playerPos, _forward, tool, upgraded, varietyMult);
        break;
      case 'syringe':
        this._execSyringe(playerPos, _forward, tool, upgraded, varietyMult);
        break;
      case 'shout':
        this._execShout(playerPos, tool, upgraded || isRampage, varietyMult);
        break;
    }
    return true;
  }

  _execKick(origin, dir, tool, boosted, varietyMult) {
    this.sound.playKick();
    const range = boosted ? 4.3 : tool.range;
    const minCos = 0.05;
    let hits = 0;

    for (const npc of this.people.npcs) {
      _toTarget.subVectors(npc.pos, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range && dist > 0.01) {
        _toTarget.normalize();
        if (_toTarget.dot(dir) >= minCos || dist < 1.1) {
          const force = boosted ? 12.5 : 9.5;
          const imp = new THREE.Vector3(dir.x * force, 5.2, dir.z * force);
          this.people.hitNpc(npc, imp, 'kick');
          this.fx.spawnSparks(npc.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), 10, 0xfbbf24);
          this._awardHit(tool.baseScore * npc.arch.scoreMult, varietyMult, '踹飛！', npc.pos.clone().add(new THREE.Vector3(0, 1.7, 0)), '#fde047');
          this.onMissionEvent({ type: 'tool_hit', toolId: 'kick', npc });
          this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
          hits++;
        }
      }
    }

    for (const prop of this.worldData.props) {
      _toTarget.subVectors(prop.mesh.position, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range) {
        _toTarget.normalize();
        if (_toTarget.dot(dir) >= minCos || dist < 1.0) {
          const mult = boosted ? 22 : 16;
          this._applyPropImpulse(prop, new THREE.Vector3(dir.x * mult, 6.5, dir.z * mult), 3.2);
          this._awardHit(prop.value * 0.45, varietyMult, '踹翻！', prop.mesh.position.clone().add(new THREE.Vector3(0, 0.8, 0)), '#fbbf24');
          this.onMissionEvent({ type: 'tool_any', toolId: 'kick', prop });
          this.onMissionEvent({ type: 'prop_tag', tag: prop.tag, prop });
          hits++;
        }
      }
    }

    if (hits > 0) {
      this.sound.playCrash(Math.min(1.4, 0.7 + hits * 0.15));
      this.fx.triggerHitStop(0.055);
      this.fx.addCameraShake(0.22);
    }
  }

  _execChair(origin, dir, yaw, tool, boosted, varietyMult) {
    this.sound.playChairSmash();
    const range = boosted ? 4.4 : tool.range;
    const minCos = Math.cos((95 * Math.PI) / 180); // Wide WWE-style 190-degree horizontal smash arc

    // Visual sweeping arc
    const arcGeo = new THREE.RingGeometry(range * 0.42, range * 0.98, 24, 1, -1.5, 3.0);
    const arcMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72
    });
    const arcMesh = new THREE.Mesh(arcGeo, arcMat);
    arcMesh.rotation.x = -Math.PI / 2;
    arcMesh.rotation.z = yaw - Math.PI / 2;
    arcMesh.position.set(origin.x, 1.05, origin.z);
    this.scene.add(arcMesh);
    this.sweepArcs.push({ mesh: arcMesh, life: 0.24, maxLife: 0.24 });

    let hits = 0;
    for (const npc of this.people.npcs) {
      _toTarget.subVectors(npc.pos, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range && dist > 0.01) {
        _toTarget.normalize();
        if (_toTarget.dot(dir) >= minCos || dist < 1.1) {
          const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(4.2);
          const imp = dir.clone().multiplyScalar(boosted ? 11.5 : 9.0).add(side);
          imp.y = 5.4;
          this.people.hitNpc(npc, imp, 'chair');
          const hitPos = npc.pos.clone().add(new THREE.Vector3(0, 1.2, 0));
          this.fx.spawnSparks(hitPos, 12, 0x93c5fd);
          this.fx.spawnSparks(hitPos, 8, 0xe2e8f0);
          this._awardHit(tool.baseScore * npc.arch.scoreMult, varietyMult, '抄椅子砸飛！', npc.pos.clone().add(new THREE.Vector3(0, 1.75, 0)), '#60a5fa');
          this.onMissionEvent({ type: 'tool_any', toolId: 'chair', npc });
          this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
          hits++;
        }
      }
    }

    for (const prop of this.worldData.props) {
      _toTarget.subVectors(prop.mesh.position, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range) {
        _toTarget.normalize();
        if (_toTarget.dot(dir) >= minCos || dist < 1.1) {
          const mult = boosted ? 23 : 17;
          this._applyPropImpulse(prop, new THREE.Vector3(dir.x * mult, 6.8, dir.z * mult), 4.8);
          this.fx.spawnSparks(prop.mesh.position.clone().add(new THREE.Vector3(0, 0.4, 0)), 8, 0xcbd5e1);
          this._awardHit(prop.value * 0.55, varietyMult, '抄椅子砸飛！', prop.mesh.position.clone().add(new THREE.Vector3(0, 0.75, 0)), '#93c5fd');
          this.onMissionEvent({ type: 'tool_any', toolId: 'chair', prop });
          this.onMissionEvent({ type: 'prop_tag', tag: prop.tag, prop });
          hits++;
        }
      }
    }

    if (hits > 0) {
      this.sound.playCrash(Math.min(1.5, 0.75 + hits * 0.14));
      this.fx.triggerHitStop(0.055);
      this.fx.addCameraShake(0.24);
    }
  }

  _execAlcohol(origin, dir, tool, upgraded, varietyMult) {
    this.sound.playAlcoholSpray();
    const range = upgraded ? 7.0 : tool.range;

    this.fx.spawnAlcoholMist(origin, dir, upgraded, (slippedNpc) => {
      this.sound.playSlip();
      this._awardHit(
        tool.baseScore * 1.15 * slippedNpc.arch.scoreMult,
        1.0,
        '滑倒！',
        slippedNpc.pos.clone().add(new THREE.Vector3(0, 1.5, 0)),
        '#7dd3fc'
      );
      this.onMissionEvent({ type: 'slip', npc: slippedNpc });
    });

    for (const npc of this.people.npcs) {
      _toTarget.subVectors(npc.pos, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range && dist > 0.01) {
        _toTarget.normalize();
        if (_toTarget.dot(dir) >= 0.45) {
          if (upgraded) {
            const imp = dir.clone().multiplyScalar(8.0);
            imp.y = 2.8;
            this.people.hitNpc(npc, imp, 'alcohol');
            this._awardHit(tool.baseScore * npc.arch.scoreMult, varietyMult, '高壓水柱！', npc.pos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#38bdf8');
          } else {
            npc.hitCount++;
            this.people.say(npc, this.people.pickHitLine(npc, 'alcohol'), 3.2, false);
            this._awardHit(tool.baseScore * 0.65 * npc.arch.scoreMult, varietyMult, '噴一臉！', npc.pos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#7dd3fc');
          }
          this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
        }
      }
    }
  }

  _execNhis(origin, dir, tool, upgraded, varietyMult) {
    this.sound.playPaperThrow();
    this.fx.spawnPapers(origin, dir, upgraded ? 12 : 6);

    const angles = upgraded ? [-0.22, 0, 0.22] : [0];
    for (const ang of angles) {
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const pDir = new THREE.Vector3(
        dir.x * cos - dir.z * sin,
        0.04,
        dir.x * sin + dir.z * cos
      ).normalize();

      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.08, 0.34),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.7 })
      );
      mesh.position.copy(origin).add(new THREE.Vector3(pDir.x * 0.6, 1.25, pDir.z * 0.6));
      this.scene.add(mesh);

      this.projectiles.push({
        mesh,
        vel: pDir.multiplyScalar(15.5),
        life: 0.75,
        toolId: 'nhis',
        baseScore: tool.baseScore,
        varietyMult
      });
    }
  }

  _execLaser(origin, dir, tool, upgraded, varietyMult) {
    this.sound.playLaserZap();
    const start = origin.clone().add(new THREE.Vector3(0, 1.35, 0));
    const range = tool.range;
    const candidates = [];

    for (const npc of this.people.npcs) {
      _toTarget.subVectors(npc.pos, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range && dist > 0.1) {
        _toTarget.normalize();
        const dot = _toTarget.dot(dir);
        if (dot >= 0.35) {
          candidates.push({ type: 'npc', obj: npc, dist, score: dot * 10 - dist });
        }
      }
    }

    for (const prop of this.worldData.props) {
      _toTarget.subVectors(prop.mesh.position, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range && dist > 0.2) {
        _toTarget.normalize();
        const dot = _toTarget.dot(dir);
        if (dot >= 0.5) {
          candidates.push({ type: 'prop', obj: prop, dist, score: dot * 8 - dist });
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const maxTargets = upgraded ? 2 : 1;
    const picked = candidates.slice(0, maxTargets);

    if (picked.length === 0) {
      const end = start.clone().addScaledVector(dir, range);
      this.fx.spawnLaserBeam(start, end);
      return;
    }

    for (const item of picked) {
      if (item.type === 'npc') {
        const npc = item.obj;
        const end = npc.pos.clone().add(new THREE.Vector3(0, 1.45, 0));
        this.fx.spawnLaserBeam(start, end);
        const sprinklerTriggered = this.fx.igniteTarget(npc);
        this.people.hitNpc(npc, dir.clone().multiplyScalar(4.5).add(new THREE.Vector3(0, 2.5, 0)), 'laser', { ignite: true });
        this._awardHit(tool.baseScore * npc.arch.scoreMult, varietyMult, '羞恥燃燒！', end.clone().add(new THREE.Vector3(0, 0.4, 0)), '#fb923c');
        this.onMissionEvent({ type: 'ignite', npc });
        this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
        if (sprinklerTriggered) {
          this.sound.playSprinkler();
          this._awardHit(50000, 1.0, '灑水器啟動！', origin.clone().add(new THREE.Vector3(0, 2.4, 0)), '#38bdf8');
          this.onMissionEvent({ type: 'sprinkler' });
        }
      } else {
        const prop = item.obj;
        const end = prop.mesh.position.clone().add(new THREE.Vector3(0, 0.3, 0));
        this.fx.spawnLaserBeam(start, end);
        const sprinklerTriggered = this.fx.igniteTarget(prop);
        this._applyPropImpulse(prop, new THREE.Vector3(dir.x * 8, 4, dir.z * 8), 2.0);
        this._awardHit(prop.value * 0.6, varietyMult, '點火！', end.clone().add(new THREE.Vector3(0, 0.5, 0)), '#fb923c');
        this.onMissionEvent({ type: 'ignite', prop });
        if (sprinklerTriggered) {
          this.sound.playSprinkler();
          this._awardHit(50000, 1.0, '灑水器啟動！', origin.clone().add(new THREE.Vector3(0, 2.4, 0)), '#38bdf8');
          this.onMissionEvent({ type: 'sprinkler' });
        }
      }
    }
    this.fx.addCameraShake(0.1);
  }

  _execSyringe(origin, dir, tool, upgraded, varietyMult) {
    this.sound.playSyringePoke();
    const range = upgraded ? 4.3 : tool.range;
    const maxHits = upgraded ? 3 : 1;
    let hits = 0;

    const sortedNpcs = [...this.people.npcs]
      .map((npc) => {
        const d = npc.pos.distanceTo(origin);
        return { npc, d };
      })
      .filter((x) => x.d <= range)
      .sort((a, b) => a.d - b.d);

    for (const { npc } of sortedNpcs) {
      if (hits >= maxHits) break;
      _toTarget.subVectors(npc.pos, origin);
      _toTarget.y = 0;
      if (_toTarget.lengthSq() > 0.001) _toTarget.normalize();
      if (_toTarget.dot(dir) >= 0.25 || npc.pos.distanceTo(origin) < 1.2) {
        const launch = new THREE.Vector3(dir.x * 9.5, 11.0, dir.z * 9.5);
        this.people.hitNpc(npc, launch, 'syringe');
        this.fx.spawnRing(npc.pos, 2.4, 0x22c55e, 0.36);
        this.fx.spawnSparks(npc.pos.clone().add(new THREE.Vector3(0, 1.2, 0)), 10, 0x4ade80);
        this._awardHit(tool.baseScore * npc.arch.scoreMult, varietyMult, '戳飛！', npc.pos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#4ade80');
        this.onMissionEvent({ type: 'tool_hit', toolId: 'syringe', npc });
        this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
        hits++;
      }
    }

    if (hits === 0) {
      // Poke nearest prop if no NPC
      for (const prop of this.worldData.props) {
        _toTarget.subVectors(prop.mesh.position, origin);
        _toTarget.y = 0;
        if (_toTarget.length() <= range && _toTarget.normalize().dot(dir) >= 0.35) {
          this._applyPropImpulse(prop, new THREE.Vector3(dir.x * 16, 8, dir.z * 16), 2.5);
          this._awardHit(prop.value * 0.5, varietyMult, '戳飛！', prop.mesh.position.clone().add(new THREE.Vector3(0, 0.7, 0)), '#4ade80');
          hits++;
          break;
        }
      }
    }

    if (hits > 0) {
      this.fx.triggerHitStop(0.06);
      this.fx.addCameraShake(0.24);
    }
  }

  _execShout(origin, tool, boosted, varietyMult) {
    this.sound.playShout();
    const radius = boosted ? 8.5 : 7.5;
    this.fx.spawnRing(origin, radius, 0xf97316, 0.52);

    const shoutLine = SHOUT_LINES[Math.floor(Math.random() * SHOUT_LINES.length)];
    this.fx.spawnPopup(origin.clone().add(new THREE.Vector3(0, 2.2, 0)), shoutLine, '#f97316');

    let affected = 0;
    for (const npc of this.people.npcs) {
      const dist = npc.pos.distanceTo(origin);
      if (dist <= radius) {
        npc.hitCount++;
        npc.state = 'run_flee';
        npc.stateTimer = 4.0;
        this.people.say(npc, this.people.pickHitLine(npc, 'shout'), 3.2, false);
        this._awardHit(tool.baseScore * 0.55 * npc.arch.scoreMult, varietyMult, '嚇逃！', npc.pos.clone().add(new THREE.Vector3(0, 1.7, 0)), '#fb923c');
        this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
        affected++;
      }
    }

    for (const prop of this.worldData.props) {
      const dist = prop.mesh.position.distanceTo(origin);
      if (dist <= radius) {
        const push = new THREE.Vector3().subVectors(prop.mesh.position, origin);
        push.y = 0;
        if (push.lengthSq() < 0.01) push.set(1, 0, 0);
        push.normalize();
        const force = (1 - dist / radius) * 14 + 4;
        this._applyPropImpulse(prop, new THREE.Vector3(push.x * force, 4.2, push.z * force), 2.5);
        affected++;
      }
    }

    if (affected >= 4) {
      this.onMissionEvent({ type: 'shout_multi', count: affected });
    }
    this.fx.addCameraShake(0.25);
  }

  executeContextAction(interactable, playerPos) {
    if (!interactable || interactable.cooldown > 0) return false;

    switch (interactable.type) {
      case 'drawer':
      case 'cabinet': {
        this.onOpenCloseup(interactable.type, interactable);
        return true;
      }

      case 'exec_chair': {
        interactable.used = true;
        interactable.cooldown = 12;
        const prop = interactable.targetProp;
        if (prop) {
          this._applyPropImpulse(prop, new THREE.Vector3(12, 8, -10), 4.5);
        }
        // Knock down any nearby fake_exec
        for (const npc of this.people.npcs) {
          if (npc.typeId === 'fake_exec' && npc.pos.distanceTo(interactable.pos) < 5.0) {
            this.people.hitNpc(npc, new THREE.Vector3(2, 6, -3), 'exec_chair', { slip: true });
            this.people.say(npc, '我的椅子呢？！', 2.4, true);
          }
        }
        this.sound.playCrash(1.2);
        this.fx.addCameraShake(0.22);
        this._awardHit(45000, 1.0, '抽走主管椅！', interactable.pos.clone().add(new THREE.Vector3(0, 1.3, 0)), '#fde047');
        this.onMissionEvent({ type: 'context', contextType: 'exec_chair' });
        return true;
      }

      case 'bed_raise': {
        interactable.used = true;
        interactable.cooldown = 15;
        const bed = interactable.targetProp;
        if (bed) {
          bed.raised = true;
          bed.targetY = 1.25;
        }
        this.sound.playUiClick();
        this.fx.spawnSparks(interactable.pos.clone().add(new THREE.Vector3(0, 1.4, 0)), 10, 0x38bdf8);
        this._awardHit(30000, 1.0, '病床升到頂！', interactable.pos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#38bdf8');
        this.onMissionEvent({ type: 'context', contextType: 'bed_raise' });
        return true;
      }

      case 'iv_push': {
        interactable.used = true;
        interactable.cooldown = 8;
        const prop = interactable.targetProp;
        if (prop) {
          // Aim toward nearest NPC or away from player
          let dir = new THREE.Vector3().subVectors(prop.mesh.position, playerPos);
          dir.y = 0;
          let bestNpc = null;
          let bestD = 9;
          for (const npc of this.people.npcs) {
            const d = npc.pos.distanceTo(prop.mesh.position);
            if (d < bestD) {
              bestD = d;
              bestNpc = npc;
            }
          }
          if (bestNpc) {
            dir.subVectors(bestNpc.pos, prop.mesh.position);
            dir.y = 0;
          }
          if (dir.lengthSq() < 0.01) dir.set(1, 0, 0);
          dir.normalize();
          this._applyPropImpulse(prop, new THREE.Vector3(dir.x * 24, 3.0, dir.z * 24), 2.2);
          if (bestNpc && bestD < 5.5) {
            this.people.hitNpc(bestNpc, dir.clone().multiplyScalar(8).add(new THREE.Vector3(0, 4, 0)), 'iv_push');
          }
        }
        this.sound.playCrash(1.1);
        this._awardHit(32000, 1.0, '點滴架飛彈！', interactable.pos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#a7f3d0');
        this.onMissionEvent({ type: 'context', contextType: 'iv_push' });
        return true;
      }

      case 'cart_flip': {
        interactable.used = true;
        interactable.cooldown = 10;
        const prop = interactable.targetProp;
        if (prop) {
          this._applyPropImpulse(prop, new THREE.Vector3((Math.random() - 0.5) * 10, 16, (Math.random() - 0.5) * 10), 6.0);
        }
        this.fx.spawnPapers(interactable.pos, _up, 12);
        this.sound.playCrash(1.3);
        this.fx.addCameraShake(0.24);
        this._awardHit(35000, 1.0, '掀翻病歷車！', interactable.pos.clone().add(new THREE.Vector3(0, 1.5, 0)), '#fde047');
        this.onMissionEvent({ type: 'context', contextType: 'cart_flip' });
        this.onMissionEvent({ type: 'prop_tag', tag: 'chart_cart' });
        return true;
      }
    }
    return false;
  }

  update(dt) {
    if (this.cooldownTimer > 0) {
      this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);
    }

    // Update sweep arcs
    for (let i = this.sweepArcs.length - 1; i >= 0; i--) {
      const a = this.sweepArcs[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.scene.remove(a.mesh);
        this.sweepArcs.splice(i, 1);
      } else {
        a.mesh.material.opacity = (a.life / a.maxLife) * 0.7;
      }
    }

    // Update NHI projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.y += 12 * dt;
      p.mesh.rotation.x += 6 * dt;

      let hit = false;
      for (const npc of this.people.npcs) {
        const dx = npc.pos.x - p.mesh.position.x;
        const dz = npc.pos.z - p.mesh.position.z;
        if (dx * dx + dz * dz < 0.75 * 0.75) {
          const imp = p.vel.clone().setY(0).normalize().multiplyScalar(7.5);
          imp.y = 3.2;
          this.people.hitNpc(npc, imp, 'nhis');
          this.fx.spawnPapers(npc.pos, p.vel.clone().normalize(), 6);
          this._awardHit(p.baseScore * npc.arch.scoreMult, p.varietyMult, '核刪！', npc.pos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#fef08a');
          this.onMissionEvent({ type: 'tool_any', toolId: 'nhis', npc });
          this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
          hit = true;
          break;
        }
      }

      if (!hit) {
        for (const prop of this.worldData.props) {
          if (prop.mesh.position.distanceToSquared(p.mesh.position) < 0.65 * 0.65) {
            const imp = p.vel.clone().setY(0).normalize().multiplyScalar(11);
            imp.y = 4.5;
            this._applyPropImpulse(prop, imp, 2.5);
            this.fx.spawnPapers(prop.mesh.position, p.vel.clone().normalize(), 4);
            this._awardHit(prop.value * 0.4, p.varietyMult, '砸中！', prop.mesh.position.clone().add(new THREE.Vector3(0, 0.7, 0)), '#fef08a');
            this.onMissionEvent({ type: 'tool_any', toolId: 'nhis', prop });
            hit = true;
            break;
          }
        }
      }

      const pos = p.mesh.position;
      const outOfBounds =
        pos.x < WARD_BOUNDS.minX ||
        pos.x > WARD_BOUNDS.maxX ||
        pos.z < WARD_BOUNDS.minZ ||
        pos.z > WARD_BOUNDS.maxZ;

      if (hit || outOfBounds || p.life <= 0) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }
}
