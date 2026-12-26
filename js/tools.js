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
    onStressDelta,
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
    this.onStressDelta = onStressDelta || (() => {});
    this.onMissionEvent = onMissionEvent || (() => {});
    this.onOpenCloseup = onOpenCloseup || (() => {});

    this.activeIndex = 0;
    this.cooldownTimer = 0;
    this.lastAttackHitCount = 0;

    // 4 progressive mission-unlocked upgrades
    this.upgradeOrder = ['alcohol', 'nhis', 'laser', 'syringe'];
    this.unlockedUpgrades = new Set();

    // Diminishing returns & variety tracking
    this.lastToolId = null;
    this.repeatCount = 0;

    // Active projectiles (NHI paper stacks, etc.)
    this.projectiles = [];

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
    this.lastAttackHitCount = 0;
    this.unlockedUpgrades.clear();
    this.lastToolId = null;
    this.repeatCount = 0;
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.projectiles.length = 0;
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
    this.lastAttackHitCount = 0;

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
        this._execShout(playerPos, _forward, tool, upgraded || isRampage, varietyMult);
        break;
    }
    return true;
  }

  _npcTargetPos(npc) {
    return npc.isBedridden && npc.bedCenterPos ? npc.bedCenterPos : npc.pos;
  }

  _findClosestFrontNpcs(origin, dir, range, minDot, maxCount = 1) {
    const matches = [];
    for (const npc of this.people.npcs) {
      const tPos = this._npcTargetPos(npc);
      _toTarget.subVectors(tPos, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range) {
        const dot = dist > 0.01 ? _toTarget.normalize().dot(dir) : 1;
        if (dot > minDot || dist < 0.75) {
          matches.push({ npc, tPos, dist, dot });
        }
      }
    }
    matches.sort((a, b) => a.dist - b.dist);
    return matches.slice(0, maxCount);
  }

  _knockClosestFrontProps(origin, dir, range, minDot, maxProps, impulseScale, torqueScale, label, color, toolId, varietyMult) {
    const matches = [];
    for (const prop of this.worldData.props) {
      _toTarget.subVectors(prop.mesh.position, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range) {
        const dot = dist > 0.01 ? _toTarget.normalize().dot(dir) : 1;
        if (dot > minDot || dist < 0.8) {
          matches.push({ prop, dist });
        }
      }
    }
    matches.sort((a, b) => a.dist - b.dist);
    const picked = matches.slice(0, maxProps);
    for (const { prop } of picked) {
      this._applyPropImpulse(prop, new THREE.Vector3(dir.x * impulseScale, 6.2, dir.z * impulseScale), torqueScale);
      if (label) {
        this._awardHit(prop.value * 0.5, varietyMult, label, prop.mesh.position.clone().add(new THREE.Vector3(0, 0.75, 0)), color);
      }
      this.onMissionEvent({ type: 'tool_any', toolId, prop });
      this.onMissionEvent({ type: 'prop_tag', tag: prop.tag, prop });
    }
    return picked.length;
  }

  _execKick(origin, dir, tool, boosted, varietyMult) {
    this.sound.playKick();
    this.fx.spawnDustPuff(origin.clone().addScaledVector(dir, 0.65).add(new THREE.Vector3(0, 0.08, 0)), dir, 5);
    const range = 2.3;
    const targets = this._findClosestFrontNpcs(origin, dir, range, 0.45, 1);

    if (targets.length > 0) {
      const { npc, tPos } = targets[0];
      if (npc.isBedridden) {
        this.people.catapultBedPatient(npc.bedIndex, npc.bedCenterPos || tPos);
      } else {
        const force = boosted ? 12.5 : 10.0;
        this.people.hitNpc(npc, new THREE.Vector3(dir.x * force, 4.6, dir.z * force), 'kick');
      }
      this.fx.spawnDustPuff(tPos.clone().add(new THREE.Vector3(0, 0.15, 0)), dir, 8);
      this._awardHit(tool.baseScore * npc.arch.scoreMult, varietyMult, '踹飛！', tPos.clone().add(new THREE.Vector3(0, 1.7, 0)), '#fde047');
      this.onMissionEvent({ type: 'tool_hit', toolId: 'kick', npc });
      this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
      this.lastAttackHitCount++;
    }

    const propHits = this._knockClosestFrontProps(
      origin,
      dir,
      range,
      0.35,
      2,
      boosted ? 20 : 15,
      3.0,
      '踹翻！',
      '#fbbf24',
      'kick',
      varietyMult
    );

    if (this.lastAttackHitCount > 0 || propHits > 0) {
      this.sound.playCrash(0.95);
      this.fx.triggerHitStop(0.045);
      this.fx.addCameraPunch(dir, 0.24);
      this.fx.addCameraShake(0.15);
    }
  }

  _execChair(origin, dir, yaw, tool, boosted, varietyMult) {
    this.sound.playChairSmash();
    const range = 2.6;
    const targets = this._findClosestFrontNpcs(origin, dir, range, 0.45, 1);

    if (targets.length > 0) {
      const { npc, tPos } = targets[0];
      if (npc.isBedridden) {
        this.people.catapultBedPatient(npc.bedIndex, npc.bedCenterPos || tPos);
      } else {
        const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(2.6);
        const imp = dir.clone().multiplyScalar(boosted ? 11.5 : 9.4).add(side);
        imp.y = 4.8;
        this.people.hitNpc(npc, imp, 'chair');
      }
      const hitPos = tPos.clone().add(new THREE.Vector3(0, 1.2, 0));
      this.fx.spawnContactSparks(hitPos, dir, 10);
      this._awardHit(tool.baseScore * npc.arch.scoreMult, varietyMult, '抄椅子砸飛！', tPos.clone().add(new THREE.Vector3(0, 1.75, 0)), '#fde047');
      this.onMissionEvent({ type: 'tool_any', toolId: 'chair', npc });
      this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
      this.lastAttackHitCount++;
    }

    const propHits = this._knockClosestFrontProps(
      origin,
      dir,
      range,
      0.35,
      3,
      boosted ? 21 : 16,
      4.2,
      '抄椅子砸飛！',
      '#fde047',
      'chair',
      varietyMult
    );

    if (this.lastAttackHitCount > 0 || propHits > 0) {
      this.sound.playCrash(1.1);
      this.fx.triggerHitStop(0.045);
      this.fx.addCameraPunch(dir, 0.25);
      this.fx.addCameraShake(0.18);
    }
  }

  _execAlcohol(origin, dir, tool, upgraded, varietyMult) {
    this.sound.playAlcoholSpray();
    const range = upgraded ? 4.6 : 3.4;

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

    const targets = this._findClosestFrontNpcs(origin, dir, range, 0.55, 2);
    for (const { npc, tPos } of targets) {
      if (npc.isBedridden) {
        this.people.catapultBedPatient(npc.bedIndex, npc.bedCenterPos || tPos);
      } else if (upgraded) {
        const imp = dir.clone().multiplyScalar(7.5);
        imp.y = 2.6;
        this.people.hitNpc(npc, imp, 'alcohol');
      } else {
        const imp = dir.clone().multiplyScalar(2.8);
        imp.y = 1.4;
        this.people.hitNpc(npc, imp, 'alcohol');
      }
      this._awardHit(
        tool.baseScore * (upgraded ? 1.0 : 0.65) * npc.arch.scoreMult,
        varietyMult,
        upgraded ? '高壓水柱！' : '噴一臉！',
        tPos.clone().add(new THREE.Vector3(0, 1.6, 0)),
        '#e0f2fe'
      );
      this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
      this.lastAttackHitCount++;
    }

    if (this.lastAttackHitCount > 0) {
      this.fx.triggerHitStop(0.04);
    }
  }

  _execNhis(origin, dir, tool, upgraded, varietyMult) {
    this.sound.playPaperThrow();
    this.fx.spawnPapers(origin, dir, upgraded ? 8 : 6);

    const angles = upgraded ? [-0.14, 0, 0.14] : [0];
    const paperMat = new THREE.MeshStandardMaterial({
      map: this.fx.getNhisPaperTexture(),
      roughness: 0.7
    });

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
        paperMat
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
    this.people?.syncPlayerHeldTool?.();
    const tipAnchor =
      this.people?.laserTipAnchor ||
      this.people?.heldToolMeshes?.laser?.userData?.tipAnchor ||
      null;
    const start = new THREE.Vector3();
    if (tipAnchor) {
      tipAnchor.updateMatrixWorld(true);
      tipAnchor.getWorldPosition(start);
    } else {
      start.copy(origin).add(new THREE.Vector3(0, 1.24, 0));
    }
    const range = 7.5;
    const npcTargets = this._findClosestFrontNpcs(origin, dir, range, 0.72, 1);

    if (npcTargets.length > 0) {
      const { npc, tPos } = npcTargets[0];
      const end = tPos.clone().add(new THREE.Vector3(0, 1.38, 0));
      this.fx.spawnLaserBeam(start, end, tipAnchor);
      const sprinklerTriggered = this.fx.igniteTarget(npc);
      if (npc.isBedridden) {
        this.people.catapultBedPatient(npc.bedIndex, npc.bedCenterPos || tPos);
      } else {
        this.people.hitNpc(npc, dir.clone().multiplyScalar(4.5).add(new THREE.Vector3(0, 2.4, 0)), 'laser', { ignite: true });
      }
      this._awardHit(tool.baseScore * npc.arch.scoreMult, varietyMult, '羞恥燃燒！', end.clone().add(new THREE.Vector3(0, 0.4, 0)), '#fb923c');
      this.onMissionEvent({ type: 'ignite', npc });
      this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
      this.lastAttackHitCount++;
      if (sprinklerTriggered) {
        this.sound.playSprinkler();
        this._awardHit(50000, 1.0, '灑水器啟動！', origin.clone().add(new THREE.Vector3(0, 2.4, 0)), '#38bdf8');
        this.onMissionEvent({ type: 'sprinkler' });
      }
      this.fx.triggerHitStop(0.045);
      this.fx.addCameraShake(0.11);
      return;
    }

    // Fallback: closest single prop in tight aim cone
    let bestProp = null;
    let bestDist = range + 1;
    for (const prop of this.worldData.props) {
      _toTarget.subVectors(prop.mesh.position, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range && dist > 0.2 && _toTarget.normalize().dot(dir) > 0.72 && dist < bestDist) {
        bestDist = dist;
        bestProp = prop;
      }
    }

    if (bestProp) {
      const end = bestProp.mesh.position.clone().add(new THREE.Vector3(0, 0.3, 0));
      this.fx.spawnLaserBeam(start, end, tipAnchor);
      const sprinklerTriggered = this.fx.igniteTarget(bestProp);
      this._applyPropImpulse(bestProp, new THREE.Vector3(dir.x * 8, 4, dir.z * 8), 2.0);
      this._awardHit(bestProp.value * 0.6, varietyMult, '點火！', end.clone().add(new THREE.Vector3(0, 0.5, 0)), '#fb923c');
      this.onMissionEvent({ type: 'ignite', prop: bestProp });
      if (sprinklerTriggered) {
        this.sound.playSprinkler();
        this._awardHit(50000, 1.0, '灑水器啟動！', origin.clone().add(new THREE.Vector3(0, 2.4, 0)), '#38bdf8');
        this.onMissionEvent({ type: 'sprinkler' });
      }
      this.fx.triggerHitStop(0.04);
    } else {
      const end = start.clone().addScaledVector(dir, 6.0);
      this.fx.spawnLaserBeam(start, end, tipAnchor);
    }
  }

  _execSyringe(origin, dir, tool, upgraded, varietyMult) {
    this.sound.playSyringePoke();
    this.fx.spawnLiquidSquirt(origin, dir, 14);
    const range = 2.5;
    const targets = this._findClosestFrontNpcs(origin, dir, range, 0.45, 1);

    if (targets.length > 0) {
      const { npc, tPos } = targets[0];
      if (npc.isBedridden) {
        this.people.catapultBedPatient(npc.bedIndex, npc.bedCenterPos || tPos);
      } else {
        const launch = new THREE.Vector3(dir.x * 9.5, 9.5, dir.z * 9.5);
        this.people.hitNpc(npc, launch, 'syringe');
      }
      this._awardHit(tool.baseScore * npc.arch.scoreMult, varietyMult, '戳飛！', tPos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#e2e8f0');
      this.onMissionEvent({ type: 'tool_hit', toolId: 'syringe', npc });
      this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
      this.lastAttackHitCount++;
      this.fx.triggerHitStop(0.045);
      this.fx.addCameraPunch(dir, 0.22);
      this.fx.addCameraShake(0.15);
      return;
    }

    const propHits = this._knockClosestFrontProps(
      origin,
      dir,
      range,
      0.45,
      2,
      15,
      2.5,
      '戳飛！',
      '#e2e8f0',
      'syringe',
      varietyMult
    );
    if (propHits > 0) {
      this.fx.triggerHitStop(0.045);
      this.fx.addCameraPunch(dir, 0.18);
    }
  }

  _execShout(origin, dir, tool, boosted, varietyMult) {
    this.sound.playShout();
    const range = 5.8;
    this.fx.spawnShoutRipples(origin, dir);

    const shoutLine = SHOUT_LINES[Math.floor(Math.random() * SHOUT_LINES.length)];
    this.fx.spawnPopup(origin.clone().add(new THREE.Vector3(0, 2.2, 0)), shoutLine, '#f97316');

    let affectedProps = 0;
    for (const npc of this.people.npcs) {
      const tPos = this._npcTargetPos(npc);
      _toTarget.subVectors(tPos, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range) {
        const dot = dist > 0.01 ? _toTarget.normalize().dot(dir) : 1;
        if (dot > 0.15) {
          if (npc.isBedridden) {
            this.people.catapultBedPatient(npc.bedIndex, npc.bedCenterPos || tPos);
          } else {
            const push = _toTarget.clone().setY(0).normalize();
            npc.pos.addScaledVector(push, 0.65);
            npc.hitCount++;
            npc.state = 'run_flee';
            npc.stateTimer = 4.0;
            this.people.say(npc, this.people.pickHitLine(npc, 'shout'), 3.2, false);
          }
          this._awardHit(tool.baseScore * 0.55 * npc.arch.scoreMult, varietyMult, '嚇逃！', tPos.clone().add(new THREE.Vector3(0, 1.7, 0)), '#fb923c');
          this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
          this.lastAttackHitCount++;
        }
      }
    }

    for (const prop of this.worldData.props) {
      _toTarget.subVectors(prop.mesh.position, origin);
      _toTarget.y = 0;
      const dist = _toTarget.length();
      if (dist <= range) {
        const push = _toTarget.clone();
        if (push.lengthSq() < 0.01) push.copy(dir);
        push.normalize();
        if (push.dot(dir) > 0.15) {
          const force = (1 - dist / range) * 12 + 4;
          this._applyPropImpulse(prop, new THREE.Vector3(push.x * force, 4.0, push.z * force), 2.5);
          affectedProps++;
        }
      }
    }

    if (this.lastAttackHitCount + affectedProps >= 4) {
      this.onMissionEvent({ type: 'shout_multi', count: this.lastAttackHitCount + affectedProps });
    }
    this.fx.addCameraShake(0.18);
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
        let catapulted = null;
        if (bed) {
          bed.raised = true;
          bed.targetY = 1.07;
          bed.raisedAt = performance.now();
          bed.settleTimer = 0.35;
          catapulted = this.people?.catapultBedPatient?.(bed.index, bed.group.position) || null;
        }
        this.sound.playUiClick();
        if (catapulted) {
          this.sound.playCrash(1.1);
          this.fx.triggerHitStop(0.045);
          this.fx.addCameraShake(0.2);
          this._awardHit(35000, 1.0, '彈射出院！', interactable.pos.clone().add(new THREE.Vector3(0, 1.8, 0)), '#38bdf8');
          this.onStressDelta(-15);
          this.onMissionEvent({ type: 'target_hit', targetId: catapulted.typeId, npc: catapulted });
        } else {
          this._awardHit(30000, 1.0, '病床升到頂！', interactable.pos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#38bdf8');
        }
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

    // Update NHI projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.y += 12 * dt;
      p.mesh.rotation.x += 6 * dt;

      let hit = false;
      for (const npc of this.people.npcs) {
        const tPos = this._npcTargetPos(npc);
        const dx = tPos.x - p.mesh.position.x;
        const dz = tPos.z - p.mesh.position.z;
        if (dx * dx + dz * dz < 0.75 * 0.75) {
          if (npc.isBedridden) {
            this.people.catapultBedPatient(npc.bedIndex, npc.bedCenterPos || tPos);
          } else {
            const imp = p.vel.clone().setY(0).normalize().multiplyScalar(7.5);
            imp.y = 3.2;
            this.people.hitNpc(npc, imp, 'nhis');
          }
          this.fx.spawnPapers(tPos, p.vel.clone().normalize(), 6);
          this.fx.addCameraShake(0.1);
          this._awardHit(p.baseScore * npc.arch.scoreMult, p.varietyMult, '核刪！', tPos.clone().add(new THREE.Vector3(0, 1.6, 0)), '#fef08a');
          this.onMissionEvent({ type: 'tool_any', toolId: 'nhis', npc });
          this.onMissionEvent({ type: 'target_hit', targetId: npc.typeId, npc });
          this.lastAttackHitCount++;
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
