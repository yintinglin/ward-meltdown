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
  const parentWorldQuat = new THREE.Quaternion();
  const parentWorldScale = new THREE.Vector3();
  for (const [k, bone] of Object.entries(bones)) {
    if (!bone) continue;
    bone.getWorldQuaternion(worldQuat);
    const invWorld = worldQuat.clone().invert();
    const upInParent = new THREE.Vector3(0, 1, 0);
    if (bone.parent) {
      bone.parent.getWorldQuaternion(parentWorldQuat);
      bone.parent.getWorldScale(parentWorldScale);
      upInParent.applyQuaternion(parentWorldQuat.clone().invert()).normalize();
      const avgScale =
        (Math.abs(parentWorldScale.x) + Math.abs(parentWorldScale.y) + Math.abs(parentWorldScale.z)) / 3 || 1;
      upInParent.divideScalar(avgScale);
    }
    rest[k] = {
      pos: bone.position.clone(),
      quat: bone.quaternion.clone(),
      upInParent,
      localX: new THREE.Vector3(1, 0, 0).applyQuaternion(invWorld).normalize(),
      localY: new THREE.Vector3(0, 1, 0).applyQuaternion(invWorld).normalize(),
      localZ: new THREE.Vector3(0, 0, 1).applyQuaternion(invWorld).normalize()
    };
  }
  return rest;
}

function lowerPelvis(bones, rest, meters) {
  if (!bones.pelvis || !rest.pelvis?.pos) return;
  const up = rest.pelvis.upInParent;
  if (up) {
    bones.pelvis.position.copy(rest.pelvis.pos).addScaledVector(up, -meters);
  } else {
    bones.pelvis.position.y = rest.pelvis.pos.y - meters;
  }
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

function smoothstep01(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

/**
 * Evaluate a 3-phase skeletal pose (rest -> windUp -> strike -> followThrough -> rest)
 * with smoothstep easing between key poses.
 */
function evalThreePhasePose(prog, windUp, strike, follow) {
  const pose = {};
  const keys = new Set([
    ...Object.keys(windUp || {}),
    ...Object.keys(strike || {}),
    ...Object.keys(follow || {})
  ]);

  let from, to, u;
  if (prog < 0.28) {
    from = null;
    to = windUp;
    u = smoothstep01(prog / 0.28);
  } else if (prog < 0.62) {
    from = windUp;
    to = strike;
    u = smoothstep01((prog - 0.28) / 0.34);
  } else if (prog < 0.84) {
    from = strike;
    to = follow;
    u = smoothstep01((prog - 0.62) / 0.22);
  } else {
    from = follow;
    to = null;
    u = smoothstep01((prog - 0.84) / 0.16);
  }

  for (const k of keys) {
    const a = from?.[k] || [0, 0, 0];
    const b = to?.[k] || [0, 0, 0];
    pose[k] = [
      a[0] + (b[0] - a[0]) * u,
      a[1] + (b[1] - a[1]) * u,
      a[2] + (b[2] - a[2]) * u
    ];
  }
  return pose;
}

function applyPoseMap(bones, rest, pose) {
  for (const [key, [rx, ry, rz]] of Object.entries(pose)) {
    applyCharDelta(bones, rest, key, rx, ry, rz);
  }
}

const ATTACK_DURATIONS = {
  attack_kick: 0.54,
  attack_sweep: 0.58,
  attack_poke: 0.54,
  attack_alcohol: 0.52,
  attack_nhis: 0.54,
  attack_laser: 0.52,
  attack_shout: 0.56
};

function createHeldToolMeshes() {
  const tools = {};

  // 2: 3D Hospital Folding Chair / Ward Chair (metallic frame + blue cushioned seat & backrest)
  const chair = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.78, roughness: 0.25 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.48 });

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.055, 0.44), cushionMat);
  seat.position.set(0, 0.14, 0.22);
  seat.castShadow = true;
  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 0.055), cushionMat);
  backrest.position.set(0, 0.36, 0.01);
  backrest.rotation.x = -0.1;
  backrest.castShadow = true;

  const legGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.46, 8);
  const lBack = new THREE.Mesh(legGeo, frameMat);
  lBack.position.set(-0.20, 0.18, 0.02);
  const rBack = new THREE.Mesh(legGeo, frameMat);
  rBack.position.set(0.20, 0.18, 0.02);
  const lFront = new THREE.Mesh(legGeo, frameMat);
  lFront.position.set(-0.20, -0.02, 0.40);
  lFront.rotation.x = 0.18;
  const rFront = new THREE.Mesh(legGeo, frameMat);
  rFront.position.set(0.20, -0.02, 0.40);
  rFront.rotation.x = 0.18;

  chair.add(seat, backrest, lBack, rBack, lFront, rFront);
  chair.scale.setScalar(0.72);
  chair.rotation.set(0.12, 0.08, -0.10);
  chair.position.set(0.06, -0.02, 0.08);
  tools.chair = chair;

  // 3: Pump / spray alcohol bottle
  const bottle = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.065, 0.24, 12),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, roughness: 0.25 })
  );
  const labelBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.062, 0.09, 12),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
  );
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.03, 0.05, 8),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 })
  );
  neck.position.set(0, 0.14, 0);
  const nozzle = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.04, 0.11),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })
  );
  nozzle.position.set(0, 0.17, 0.035);
  bottle.add(body, labelBand, neck, nozzle);
  bottle.position.set(0.0, 0.08, 0.08);
  tools.alcohol = bottle;

  // 4: Thick stack of white/green NHI rejection forms
  const nhisGroup = new THREE.Group();
  const stackBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.075, 0.28),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78 })
  );
  const greenHeader = new THREE.Mesh(
    new THREE.BoxGeometry(0.224, 0.015, 0.07),
    new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.65 })
  );
  greenHeader.position.set(0, 0.035, 0.09);
  const stampBand = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.012, 0.05),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 })
  );
  stampBand.position.set(0, 0.036, -0.04);
  nhisGroup.add(stackBody, greenHeader, stampBand);
  nhisGroup.position.set(0.0, 0.02, 0.10);
  tools.nhis = nhisGroup;

  // 5: Sleek metallic laser pointer
  const laserGroup = new THREE.Group();
  const laserBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.022, 0.24, 10),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.22 })
  );
  laserBody.rotation.x = Math.PI / 2;
  const laserTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.022, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.4, roughness: 0.2 })
  );
  laserTip.position.z = 0.13;
  const tipAnchor = new THREE.Object3D();
  tipAnchor.name = 'tipAnchor';
  tipAnchor.position.set(0, 0, 0.15);
  laserGroup.add(laserBody, laserTip, tipAnchor);
  laserGroup.userData.tipAnchor = tipAnchor;
  laserGroup.position.set(0.0, 0.02, 0.12);
  tools.laser = laserGroup;

  // 6: Unmistakable oversized comedic 3D giant syringe (~1.38m long, ~25% larger & angled outward)
  const syr = new THREE.Group();
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.082, 0.082, 0.62, 16),
    new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45, roughness: 0.12, metalness: 0.1, depthWrite: false })
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.castShadow = true;
  const liquid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, 0.38, 14),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.25, transparent: true, opacity: 0.86, roughness: 0.2 })
  );
  liquid.rotation.x = Math.PI / 2;
  liquid.position.z = 0.06;
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.086, 0.086, 0.03, 16),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 })
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.z = 0.29;
  const flange = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.12, 0.028, 16),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  flange.rotation.x = Math.PI / 2;
  flange.position.z = -0.30;
  const needle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.009, 0.017, 0.40, 10),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.92, roughness: 0.12 })
  );
  needle.rotation.x = Math.PI / 2;
  needle.position.z = 0.51;
  const plunger = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.044, 0.30, 12),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x15803d, emissiveIntensity: 0.28, roughness: 0.35 })
  );
  plunger.rotation.x = Math.PI / 2;
  plunger.position.z = -0.40;
  const plungerCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.034, 14),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.4 })
  );
  plungerCap.rotation.x = Math.PI / 2;
  plungerCap.position.z = -0.55;
  syr.add(liquid, barrel, collar, flange, needle, plunger, plungerCap);
  syr.scale.setScalar(1.22);
  syr.rotation.set(-0.16, 0.18, 0);
  syr.position.set(-0.12, -0.05, 0.36);
  tools.syringe = syr;

  // 7: Red-and-white hospital megaphone
  const mega = new THREE.Group();
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.28, 16, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, side: THREE.DoubleSide, roughness: 0.35 })
  );
  cone.rotation.x = -Math.PI / 2;
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.018, 8, 18),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
  );
  rim.position.z = 0.14;
  const backCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.055, 0.09, 12),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 })
  );
  backCap.rotation.x = Math.PI / 2;
  backCap.position.z = -0.14;
  const handle = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, 0.12, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 })
  );
  handle.position.set(0, -0.09, -0.08);
  mega.add(cone, rim, backCap, handle);
  mega.position.set(0.0, 0.04, 0.14);
  tools.shout = mega;

  return tools;
}

const REACTION_STATES = new Set([
  'knocked_fly',
  'slip_fall',
  'kick_launch',
  'chair_dizzy',
  'sanitizer_slip',
  'denial_kneel',
  'laser_blind',
  'syringe_hop_flee',
  'megaphone_deafen',
  'wheelchair_crawl'
]);

function createWheelchairMesh() {
  const group = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.72, roughness: 0.28 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.55, roughness: 0.4 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.1 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.75, metalness: 0.05 });

  // Blue seat cushion & backrest
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.44), cushionMat);
  seat.position.set(0, 0.44, 0.02);
  seat.castShadow = true;
  seat.receiveShadow = true;
  group.add(seat);

  const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.07), cushionMat);
  backrest.position.set(0, 0.70, -0.20);
  backrest.castShadow = true;
  group.add(backrest);

  // Silver-gray metal frame: side rails, uprights, push handles, crossbars
  const rearWheels = [];
  const frontWheels = [];
  [-0.25, 0.25].forEach((sideX) => {
    const seatRail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.50, 8), metalMat);
    seatRail.rotation.x = Math.PI / 2;
    seatRail.position.set(sideX, 0.40, 0.03);
    group.add(seatRail);

    const backPost = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.66, 8), metalMat);
    backPost.position.set(sideX, 0.67, -0.21);
    group.add(backPost);

    // Push handle at top back
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.13, 8), darkMetalMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(sideX, 0.99, -0.28);
    group.add(handle);

    // Armrest support & padded armrest
    const armFront = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.24, 8), metalMat);
    armFront.position.set(sideX, 0.52, 0.18);
    group.add(armFront);

    const armTop = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.04, 0.38), darkMetalMat);
    armTop.position.set(sideX, 0.64, -0.01);
    group.add(armTop);

    // Front leg & footrest support
    const frontLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.36, 8), metalMat);
    frontLeg.rotation.x = 0.28;
    frontLeg.position.set(sideX, 0.26, 0.27);
    group.add(frontLeg);

    // Footrest plate
    const footPlate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.14), darkMetalMat);
    footPlate.position.set(sideX * 0.65, 0.13, 0.35);
    group.add(footPlate);

    // Large rear wheel (radius 0.28)
    const rearWheelGroup = new THREE.Group();
    rearWheelGroup.position.set(sideX * 1.24, 0.28, -0.08);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.026, 10, 24), tireMat);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.012, 8, 20), metalMat);
    rim.rotation.y = Math.PI / 2;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.06, 10), metalMat);
    hub.rotation.z = Math.PI / 2;
    rearWheelGroup.add(tire, rim, hub);
    for (let s = 0; s < 4; s++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.48, 6), metalMat);
      spoke.rotation.x = (s * Math.PI) / 4;
      rearWheelGroup.add(spoke);
    }
    group.add(rearWheelGroup);
    rearWheels.push(rearWheelGroup);

    // Small front caster wheel (radius 0.085)
    const frontWheelGroup = new THREE.Group();
    frontWheelGroup.position.set(sideX, 0.085, 0.26);
    const fTire = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.018, 8, 16), tireMat);
    fTire.rotation.y = Math.PI / 2;
    const fHub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.036, 8), metalMat);
    fHub.rotation.z = Math.PI / 2;
    frontWheelGroup.add(fTire, fHub);
    group.add(frontWheelGroup);
    frontWheels.push(frontWheelGroup);
  });

  // Lower cross brace
  const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.48, 8), metalMat);
  crossBar.rotation.z = Math.PI / 2;
  crossBar.position.set(0, 0.25, -0.02);
  group.add(crossBar);

  group.userData.rearWheels = rearWheels;
  group.userData.frontWheels = frontWheels;
  return group;
}

const TOOL_TO_REACTION = {
  kick: 'kick_launch',
  chair: 'chair_dizzy',
  harrison: 'chair_dizzy',
  alcohol: 'sanitizer_slip',
  nhis: 'denial_kneel',
  laser: 'laser_blind',
  syringe: 'syringe_hop_flee',
  shout: 'megaphone_deafen',
  slip: 'sanitizer_slip'
};

export class PeopleManager {
  constructor(scene, bubbleLayer) {
    this.scene = scene;
    this.bubbleLayer = bubbleLayer;
    this.npcs = [];
    this.flyingBlankets = [];
    this.player = null;
    this.heldToolMeshes = null;
    this.laserTipAnchor = null;
    this.worldData = null;
    this.fx = null;
    this.contactShadowTex = createContactShadowTex();
    this.targetLockRing = this._createTargetLockRing();
  }

  setWorldData(worldData) {
    this.worldData = worldData;
  }

  setFXManager(fx) {
    this.fx = fx;
  }

  _createTargetLockRing() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);

    // Sleek warm-amber dashed ring
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.95)';
    ctx.lineWidth = 4.5;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle soft inner glow
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(64, 64, 49, 0, Math.PI * 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.55,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.94), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.018, 0);
    mesh.visible = false;
    this.scene.add(mesh);
    return mesh;
  }

  _createContactShadow() {
    const mat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.76,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.18), mat);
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
      shadow.material.opacity = Math.max(0.18, 0.76 - pos.y * 0.22);
    } else {
      shadow.scale.set(1, 1, 1);
      shadow.material.opacity = 0.76;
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
    this.laserTipAnchor = this.heldToolMeshes.laser?.userData?.tipAnchor || null;
    this.heldToolContainer = new THREE.Group();
    this.scene.add(this.heldToolContainer);

    for (const [id, mesh] of Object.entries(this.heldToolMeshes)) {
      mesh.visible = false;
      this.heldToolContainer.add(mesh);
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
      attackDuration: 0.54,
      activeToolId: 'kick',
      speed: 5.4,
      rampage: false
    };
    this.player.group.rotation.y = Math.PI;
  }

  setPlayerTool(toolId) {
    if (this.player) this.player.activeToolId = toolId;
    if (!this.heldToolMeshes) return;
    for (const [id, mesh] of Object.entries(this.heldToolMeshes)) {
      mesh.visible = id === toolId;
    }
  }

  playAttackAnim(toolId) {
    this.triggerPlayerAttackAnim(toolId);
  }

  triggerPlayerAttackAnim(toolId) {
    if (!this.player) return;
    const map = {
      kick: 'attack_kick',
      chair: 'attack_sweep',
      harrison: 'attack_sweep',
      syringe: 'attack_poke',
      alcohol: 'attack_alcohol',
      nhis: 'attack_nhis',
      laser: 'attack_laser',
      shout: 'attack_shout'
    };
    const animState = map[toolId] || 'attack_sweep';
    const dur = ATTACK_DURATIONS[animState] || 0.54;
    this.player.animState = animState;
    this.player.attackDuration = dur;
    this.player.attackTimer = dur;
    this.player.animTime = 0;
  }

  _spawnNpcs() {
    const roster = [
      { typeId: 'noisy_family', x: 3.2, z: -4.2, zone: { x: 3.5, z: -4.0 }, variant: { tint: 0xfdba74, pattern: 'solid', hasMask: false, hasPhone: true } },
      { typeId: 'noisy_family', x: 8.2, z: 4.5, zone: { x: 8.0, z: 4.5 }, variant: { tint: 0x1e3a8a, pattern: 'cardigan', hasMask: false, hasPhone: true } },
      { typeId: 'chatty_patient', x: 6.2, z: -4.5, zone: { x: 6.2, z: -4.5 }, variant: { tint: 0x7dd3fc, pattern: 'solid', hasMask: false, hasPhone: true } },
      { typeId: 'chatty_patient', x: 3.0, z: 4.6, zone: { x: 3.0, z: 4.6 }, variant: { tint: 0xa7f3d0, pattern: 'striped', hasMask: false, hasPhone: false } },
      { typeId: 'rude_patient', x: 8.6, z: -1.8, zone: { x: 8.6, z: -1.8 }, variant: { tint: 0x93c5fd, pattern: 'striped', hasMask: false, hasPhone: true } },
      { typeId: 'rude_patient', x: 1.5, z: 0.2, zone: { x: 1.5, z: 0.2 }, variant: { tint: 0xfca5a5, pattern: 'solid', hasMask: false, hasPhone: true } },
      { typeId: 'lazy_junior', x: -1.5, z: 1.0, zone: { x: -1.5, z: 1.0 }, variant: { tint: 0x38bdf8, pattern: 'scrubs' } },
      { typeId: 'lazy_junior', x: -4.2, z: -1.4, zone: { x: -4.2, z: -1.4 }, variant: { tint: 0x0284c7, pattern: 'scrubs' } },
      { typeId: 'useless_resident', x: -0.8, z: -3.4, zone: { x: -0.8, z: -3.4 }, variant: { tint: 0x10b981, pattern: 'scrubs' } },
      { typeId: 'useless_resident', x: -6.8, z: -4.2, zone: { x: -6.8, z: -4.2 }, variant: { tint: 0x059669, pattern: 'scrubs' } },
      { typeId: 'fake_exec', x: -8.6, z: -5.0, avatarOverride: 'exec_m', zone: { x: -8.0, z: -4.5 }, variant: { tint: 0x1e293b, pattern: 'solid' } },
      { typeId: 'fake_exec', x: 0.2, z: -6.2, avatarOverride: 'exec_f', zone: { x: 0.5, z: -5.5 }, variant: { tint: 0x475569, pattern: 'solid' } },
      { typeId: 'wheelchair_patient', x: 4.5, z: -0.6, zone: { x: 4.8, z: -0.4 }, variant: { tint: 0x60a5fa, pattern: 'striped', hasMask: false, hasPhone: false } },
      { typeId: 'wheelchair_patient', x: 7.2, z: 1.2, avatarOverride: 'patient_f', zone: { x: 6.4, z: 0.9 }, variant: { tint: 0xf472b6, pattern: 'solid', hasMask: true, hasPhone: false } }
    ];

    roster.forEach((cfg, idx) => {
      const arch = TARGET_TYPES[cfg.typeId];
      const avatarKey = cfg.avatarOverride || arch.avatarKey;
      const avatar = cloneAvatar(avatarKey, cfg.typeId, cfg.variant);
      avatar.group.position.set(cfg.x, 0, cfg.z);
      this.scene.add(avatar.group);

      const isWheelchair = cfg.typeId === 'wheelchair_patient';
      let wheelchair = null;
      if (isWheelchair) {
        wheelchair = createWheelchairMesh();
        wheelchair.position.set(cfg.x, 0, cfg.z);
        this.scene.add(wheelchair);
      }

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
        facing: isWheelchair ? (idx % 2 === 0 ? Math.PI / 2 : -Math.PI / 2) : Math.random() * Math.PI * 2,
        homeZone: new THREE.Vector3(cfg.zone.x, 0, cfg.zone.z),
        wanderTarget: new THREE.Vector3(cfg.x, 0, cfg.z),
        wanderTimer: 1 + Math.random() * 3,
        state: isWheelchair ? 'wheelchair_sit' : 'idle',
        stateTimer: 0,
        reactionType: null,
        reactionElapsed: 0,
        stars: 0,
        hitCount: 0,
        ignited: false,
        igniteTimer: 0,
        slipCooldown: 0,
        bubbleEl,
        bubbleTimer: 0,
        bubbleText: '',
        bubbleAngry: false,
        lastHitBubbleAt: 0,
        lastHitAt: 0,
        speechStartedAt: 0,
        speechPriority: 0,
        lastHitTool: '',
        recentHitLines: [],
        animTime: Math.random() * 10,
        inWheelchair: isWheelchair,
        wheelchair,
        wheelchairState: isWheelchair ? {
          vel: new THREE.Vector3(),
          spinVel: 0,
          slideTimer: 0,
          detachPos: new THREE.Vector3(cfg.x, 0, cfg.z)
        } : null,
        wheelchairDetached: false,
        wheelchairMoved: 0,
        crawlMinY: null,
        crawlDistance: 0
      };
      if (wheelchair) {
        wheelchair.rotation.y = npc.facing;
      }
      this.npcs.push(npc);

      if (idx === 0 || idx === 4 || idx === 8) {
        const lines = arch.idleLines || [];
        if (lines.length > 0) {
          this.say(npc, lines[idx % lines.length], 3.8, false);
        }
      }
    });
  }

  spawnBedPatients(beds = []) {
    const bedSlots = [
      { bedIdx: 0, typeId: 'chatty_patient', avatar: 'patient_f', tint: 0x7dd3fc, pattern: 'striped' },
      { bedIdx: 2, typeId: 'rude_patient', avatar: 'patient_m', tint: 0x93c5fd, pattern: 'solid' },
      { bedIdx: 4, typeId: 'chatty_patient', avatar: 'patient_m', tint: 0xa7f3d0, pattern: 'striped' }
    ];
    const bedLines = [
      '醫生我躺著都覺得頭暈，可以多住三天嗎？',
      '護理師我點滴好像快沒了（明明還半瓶）',
      '8F01 隔壁打呼太大聲我要換單人房！'
    ];

    bedSlots.forEach((slot, i) => {
      const bed = beds[slot.bedIdx];
      if (!bed) return;
      const arch = TARGET_TYPES[slot.typeId];
      const avatar = cloneAvatar(slot.avatar, slot.typeId, {
        tint: slot.tint,
        pattern: slot.pattern,
        hasMask: false,
        hasPhone: false
      });

      // Position feet at local (0, 0.14, +0.92) so head rests cleanly on pillow at local z=-0.72
      const feetWorld = new THREE.Vector3(0, 0, 0.92);
      bed.group.localToWorld(feetWorld);
      feetWorld.y = bed.deck.position.y + 0.14;

      avatar.group.position.copy(feetWorld);
      avatar.group.rotation.set(-Math.PI / 2, bed.rot || 0, 0, 'YXZ');
      this.scene.add(avatar.group);

      const bubbleEl = document.createElement('div');
      bubbleEl.className = 'speech-bubble hidden';
      if (this.bubbleLayer) this.bubbleLayer.appendChild(bubbleEl);

      const shadow = this._createContactShadow();
      shadow.visible = false;

      const npc = {
        id: `bed_patient_${i + 1}`,
        typeId: slot.typeId,
        arch,
        ...avatar,
        rest: cacheRestPose(avatar.group, avatar.bones),
        shadow,
        pos: avatar.group.position,
        vel: new THREE.Vector3(),
        facing: bed.rot || 0,
        homeZone: new THREE.Vector3(2.0, 0, 0),
        wanderTarget: new THREE.Vector3(2.0, 0, 0),
        wanderTimer: 2.0,
        state: 'bedridden',
        stateTimer: 0,
        reactionType: null,
        reactionElapsed: 0,
        stars: 0,
        hitCount: 0,
        ignited: false,
        igniteTimer: 0,
        slipCooldown: 0,
        bubbleEl,
        bubbleTimer: 0,
        bubbleText: '',
        bubbleAngry: false,
        lastHitBubbleAt: 0,
        lastHitAt: 0,
        speechStartedAt: 0,
        speechPriority: 0,
        lastHitTool: '',
        recentHitLines: [],
        animTime: Math.random() * 10,
        isBedridden: true,
        bedIndex: slot.bedIdx,
        bedRef: bed,
        bedCenterPos: bed.group.position.clone(),
        bedIdleLines: bedLines
      };
      this.npcs.push(npc);
      if (i === 0) {
        this.say(npc, bedLines[0], 4.2, false, 1);
      }
    });
  }

  _releaseBedPatient(npc) {
    if (!npc.isBedridden) return;
    npc.isBedridden = false;
    npc.group.rotation.set(0, npc.facing, 0, 'YXZ');
    npc.shadow.visible = true;

    const bed = npc.bedRef;
    if (bed && bed.blanket && bed.blanket.visible) {
      bed.blanket.visible = false;
      const worldPos = new THREE.Vector3();
      bed.blanket.getWorldPosition(worldPos);
      const flyBlanket = new THREE.Mesh(
        new THREE.BoxGeometry(1.04, 0.10, 1.22),
        new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.8, transparent: true, opacity: 0.95 })
      );
      flyBlanket.position.copy(worldPos);
      flyBlanket.position.y = Math.max(worldPos.y, 0.85);
      flyBlanket.rotation.y = bed.rot || 0;
      flyBlanket.castShadow = true;
      this.scene.add(flyBlanket);

      this.flyingBlankets.push({
        mesh: flyBlanket,
        startY: flyBlanket.position.y,
        spawnedAt: performance.now()
      });
    }
    npc.bedRef = null;
  }

  catapultBedPatient(bedIndex, bedPos) {
    const npc = this.npcs.find((n) => n.isBedridden && n.bedIndex === bedIndex);
    if (!npc) return null;

    this._releaseBedPatient(npc);
    // Start cleanly above the mattress so there is zero clipping
    npc.pos.set(bedPos.x, Math.max(0.95, npc.pos.y + 0.25), bedPos.z);

    // Aim cleanly through the open ward doorway into the open 8F corridor/aisle
    let targetX = 4.5;
    let targetZ = 0.0;
    if (Math.abs(bedPos.z) > 3.3) {
      targetX = bedPos.x < 7.0 ? 5.8 : 10.6;
      targetZ = bedPos.z < 0 ? -1.0 : 1.0;
    }
    const toCorridor = new THREE.Vector3(targetX - bedPos.x, 0, targetZ - bedPos.z);
    if (toCorridor.lengthSq() < 0.01) toCorridor.set(-1, 0, 0);
    toCorridor.normalize();

    // Deflect slightly away from player's current position if player is in the flight path
    if (this.player) {
      const toPlayer = new THREE.Vector3(this.player.pos.x - bedPos.x, 0, this.player.pos.z - bedPos.z);
      const pDist = toPlayer.length();
      if (pDist > 0.1 && pDist < 4.8) {
        toPlayer.divideScalar(pDist);
        if (toCorridor.dot(toPlayer) > 0.78) {
          const crossY = toCorridor.x * toPlayer.z - toCorridor.z * toPlayer.x;
          const deflectAngle = crossY >= 0 ? -0.42 : 0.42;
          const cosA = Math.cos(deflectAngle);
          const sinA = Math.sin(deflectAngle);
          toCorridor.set(
            toCorridor.x * cosA - toCorridor.z * sinA,
            0,
            toCorridor.x * sinA + toCorridor.z * cosA
          ).normalize();
        }
      }
    }

    const lateralSpeed = 6.2;
    const impulse = new THREE.Vector3(
      toCorridor.x * lateralSpeed,
      7.6,
      toCorridor.z * lateralSpeed
    );

    npc.hitCount++;
    npc.vel.copy(impulse);
    npc.state = 'knocked_fly';
    npc.reactionType = 'kick_launch';
    npc.reactionElapsed = 0;
    npc.stars = 0;
    npc.stateTimer = 1.45;
    const now = performance.now();
    npc.lastHitBubbleAt = now;
    npc.lastHitAt = now;
    npc.facing = Math.atan2(impulse.x, impulse.z);

    const panicLines = [
      '欸欸欸病床在起飛啊！！',
      '救命啊我還沒辦出院！！',
      '醫生你按到彈射鍵了啦！！'
    ];
    this.say(npc, panicLines[bedIndex % panicLines.length], 3.4, true, 3);
    return npc;
  }

  say(npc, text, duration = 3.2, angry = false, priority = 1) {
    npc.bubbleText = text || '';
    npc.bubbleTimer = npc.bubbleText ? duration : 0;
    npc.bubbleAngry = angry;
    npc.speechStartedAt = performance.now();
    npc.speechPriority = priority;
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

  hitNpc(npc, impulseVec, toolId, { slip = false, ignite = false, reactionType = null } = {}) {
    if (npc.isBedridden) {
      const cx = npc.bedCenterPos ? npc.bedCenterPos.x : npc.pos.x;
      const cz = npc.bedCenterPos ? npc.bedCenterPos.z : npc.pos.z;
      this._releaseBedPatient(npc);
      npc.pos.set(cx, Math.max(0.65, npc.pos.y), cz);
      impulseVec = impulseVec ? impulseVec.clone() : new THREE.Vector3(0, 5.2, 0);
      impulseVec.y = Math.max(impulseVec.y, 4.8);
      reactionType = 'kick_launch';
    }
    npc.hitCount++;
    impulseVec = impulseVec ? impulseVec.clone() : new THREE.Vector3();

    const normalizedTool = toolId === 'harrison' ? 'chair' : toolId;
    const resolvedReaction = reactionType || (slip ? 'sanitizer_slip' : (TOOL_TO_REACTION[normalizedTool] || 'kick_launch'));
    npc.reactionType = resolvedReaction;
    npc.reactionElapsed = 0;
    npc.stars = 0;
    npc.lastHitTool = normalizedTool;

    const now = performance.now();
    npc.lastHitBubbleAt = now;
    npc.lastHitAt = now;

    // Compute horizontal direction away from player for grounded reactions
    let awayX = npc.pos.x - (this.player ? this.player.pos.x : 0);
    let awayZ = npc.pos.z - (this.player ? this.player.pos.z : 0);
    const awayLen = Math.hypot(awayX, awayZ);
    if (awayLen > 0.001) {
      awayX /= awayLen;
      awayZ /= awayLen;
    } else if (this.player) {
      awayX = Math.sin(this.player.facing);
      awayZ = Math.cos(this.player.facing);
    } else {
      awayX = 0;
      awayZ = 1;
    }

    if (npc.inWheelchair) {
      npc.inWheelchair = false;
      npc.wheelchairDetached = true;
      npc.wheelchairMoved = 0;
      if (npc.wheelchair && npc.wheelchairState) {
        npc.wheelchairState.detachPos.copy(npc.wheelchair.position);
        const launchSpeed = 8.4;
        const sideSign = Math.random() > 0.5 ? 1 : -1;
        npc.wheelchairState.vel.set(
          awayX * launchSpeed - awayZ * 1.4 * sideSign,
          0,
          awayZ * launchSpeed + awayX * 1.4 * sideSign
        );
        npc.wheelchairState.spinVel = sideSign * (8.5 + Math.random() * 4.5);
        npc.wheelchairState.slideTimer = 2.8;
      }
      npc.pos.y = 0;
      npc.vel.set(0, 0, 0);
      npc.reactionType = 'wheelchair_crawl';
      npc.state = 'wheelchair_crawl';
      npc.stateTimer = 3.0;
      npc.crawlMinY = 0;
      npc.crawlDistance = 0;
      npc.facing = Math.atan2(awayX, awayZ);
      npc.slipCooldown = 2.5;
      const crawlPool = npc.arch?.crawlLines || [];
      const crawlLine = crawlPool.length > 0
        ? crawlPool[Math.floor(Math.random() * crawlPool.length)]
        : this.pickHitLine(npc, normalizedTool);
      this.say(npc, crawlLine, 3.4, false, 3);
      if (ignite) {
        npc.ignited = true;
        npc.igniteTimer = 5.5;
      }
      return;
    }

    if (resolvedReaction === 'kick_launch') {
      // Anti-player-clipping: ensure initial knockback velocity strictly pushes away from player
      if (this.player) {
        const outwardDot = impulseVec.x * awayX + impulseVec.z * awayZ;
        if (outwardDot < 2.5) {
          impulseVec.x += awayX * (2.5 - outwardDot);
          impulseVec.z += awayZ * (2.5 - outwardDot);
        }
      }
      npc.vel.copy(impulseVec);
      npc.tumblePitch = 0;
      npc.tumbleRoll = 0;
      npc.tumbleYaw = 0;
      npc.tumbleVelPitch = 6.8 + Math.random() * 3.4;
      npc.tumbleVelRoll = (Math.random() - 0.5) * 4.8;
      npc.tumbleVelYaw = (Math.random() - 0.5) * 4.2;
      npc.bounced = false;
      npc.dazedTimer = 0;
      npc.state = 'kick_launch';
      npc.stateTimer = 1.05;
      if (impulseVec.lengthSq() > 0.05) {
        npc.facing = Math.atan2(impulseVec.x, impulseVec.z);
      }
    } else if (resolvedReaction === 'chair_dizzy') {
      npc.pos.y = 0;
      npc.vel.set(awayX * 3.0, 0, awayZ * 3.0);
      npc.state = 'chair_dizzy';
      npc.stateTimer = 2.45;
      npc.facing = Math.atan2(-awayX, -awayZ);
      this.fx?.spawnDizzyStars(npc, 2.45);
      npc.stars = 3;
    } else if (resolvedReaction === 'sanitizer_slip') {
      npc.pos.y = 0;
      npc.vel.set(awayX * 1.6, 0, awayZ * 1.6);
      npc.slipCooldown = 2.5;
      npc.state = 'sanitizer_slip';
      npc.stateTimer = 2.25;
      npc.facing = Math.atan2(-awayX, -awayZ);
    } else if (resolvedReaction === 'denial_kneel') {
      npc.pos.y = 0;
      npc.vel.set(awayX * 1.2, 0, awayZ * 1.2);
      npc.state = 'denial_kneel';
      npc.stateTimer = 2.42;
      npc.facing = Math.atan2(-awayX, -awayZ);
      this.fx?.spawnDenialPapers?.(npc);
    } else if (resolvedReaction === 'laser_blind') {
      npc.pos.y = 0;
      npc.vel.set(awayX * 2.2, 0, awayZ * 2.2);
      npc.state = 'laser_blind';
      npc.stateTimer = 2.05;
      npc.facing = Math.atan2(-awayX, -awayZ);
    } else if (resolvedReaction === 'syringe_hop_flee') {
      npc.pos.y = 0;
      npc.vel.set(awayX * 0.65, 4.6, awayZ * 0.65);
      npc.state = 'syringe_hop_flee';
      npc.stateTimer = 2.2;
      npc.facing = Math.atan2(awayX, awayZ);
    } else if (resolvedReaction === 'megaphone_deafen') {
      npc.pos.y = 0;
      npc.vel.set(awayX * 2.0, 0, awayZ * 2.0);
      npc.state = 'megaphone_deafen';
      npc.stateTimer = 2.2;
      npc.facing = Math.atan2(-awayX, -awayZ);
    }

    npc.slipCooldown = slip ? 2.5 : npc.slipCooldown;
    this.say(
      npc,
      this.pickHitLine(npc, slip ? 'slip' : npc.lastHitTool),
      3.2,
      npc.arch.behavior === 'scold',
      3
    );

    if (ignite) {
      npc.ignited = true;
      npc.igniteTimer = 5.5;
    }
  }

  resolveWheelchairCollision(pos, radius = 0.38) {
    for (const npc of this.npcs) {
      if (!npc.inWheelchair) continue;
      const minSep = radius + 0.52;
      let dx = pos.x - npc.pos.x;
      let dz = pos.z - npc.pos.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < minSep * minSep) {
        let dist = Math.sqrt(distSq);
        if (dist < 0.0001) {
          dx = 0;
          dz = 1;
          dist = 1;
        }
        const push = (minSep - dist) / dist;
        pos.x += dx * push;
        pos.z += dz * push;
      }
    }
    return pos;
  }

  update(dt, camera, puddles = []) {
    this._updatePlayerAnim(dt);
    this._updateNpcs(dt, puddles);
    this._updateTargetLock(dt);
    this._updateBubbles(dt, camera);
  }

  _updateTargetLock(dt) {
    if (!this.targetLockRing || !this.player) return;
    const p = this.player;
    const fwdX = Math.sin(p.facing);
    const fwdZ = Math.cos(p.facing);
    const maxRange = 2.7;

    let bestNpc = null;
    let bestPos = null;
    let bestDistSq = maxRange * maxRange;

    for (const npc of this.npcs) {
      if (npc.state === 'knocked_fly' || npc.state === 'kick_launch') continue;
      const tPos = npc.isBedridden && npc.bedCenterPos ? npc.bedCenterPos : npc.pos;
      const dx = tPos.x - p.pos.x;
      const dz = tPos.z - p.pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > maxRange * maxRange || dSq < 0.0001) continue;
      const d = Math.sqrt(dSq);
      const dot = (dx * fwdX + dz * fwdZ) / d;
      if (dot > 0.45 && dSq < bestDistSq) {
        bestDistSq = dSq;
        bestNpc = npc;
        bestPos = tPos;
      }
    }

    if (bestNpc && bestPos) {
      if (!this.targetLockRing.visible) {
        this.targetLockRing.position.set(bestPos.x, 0.018, bestPos.z);
      } else {
        const blend = Math.min(1, dt * 18);
        this.targetLockRing.position.x += (bestPos.x - this.targetLockRing.position.x) * blend;
        this.targetLockRing.position.z += (bestPos.z - this.targetLockRing.position.z) * blend;
      }
      this.targetLockRing.rotation.z += dt * 0.9;
      this.targetLockRing.visible = true;
    } else {
      this.targetLockRing.visible = false;
    }
  }

  _updatePlayerAnim(dt) {
    const p = this.player;
    if (!p) return;
    p.animTime += dt;

    if (p.attackTimer > 0) {
      p.attackTimer -= dt;
      if (p.attackTimer <= 0) {
        p.animState = p.forceWalk || p.vel.lengthSq() > 0.2 ? 'walk' : 'idle';
      }
    } else {
      p.animState = p.forceWalk || p.vel.lengthSq() > 0.2 ? 'walk' : 'idle';
    }

    this._animateCharacter(p.bones, p.rest, p.animState, p.animTime, p.attackTimer, false, null, p.attackDuration, p.activeToolId);
    this._updateCoatSway(p);
    this._syncHeldTool(p);
    this._updateContactShadow(p.shadow, p.pos);
  }

  _updateCoatSway(p) {
    const steth = p.group?.userData?.stethoscope;
    const restNeck = p.group?.userData?.stethRestNeck;
    const neckBone = p.bones?.neck || p.bones?.spine1;
    if (steth && restNeck && neckBone) {
      p.group.updateMatrixWorld(true);
      neckBone.getWorldPosition(_vTmp1);
      p.group.worldToLocal(_vTmp1);
      steth.position.set(
        (_vTmp1.x - restNeck.x) * 0.65,
        _vTmp1.y - restNeck.y,
        (_vTmp1.z - restNeck.z) * 0.65
      );
    }
  }

  syncPlayerHeldTool() {
    const p = this.player;
    if (!p || !this.heldToolContainer) return;
    this._animateCharacter(p.bones, p.rest, p.animState, p.animTime, p.attackTimer, false, null, p.attackDuration, p.activeToolId);
    this._syncHeldTool(p);
    this.heldToolContainer.updateMatrixWorld(true);
  }

  _syncHeldTool(p) {
    if (!this.heldToolContainer) return;
    const handBone = p.bones.rHand || p.bones.rForearm;
    p.group.updateMatrixWorld(true);
    if (handBone) {
      handBone.getWorldPosition(_vTmp1);
      this.heldToolContainer.position.copy(_vTmp1);
    } else {
      this.heldToolContainer.position.copy(p.pos).add(new THREE.Vector3(0, 1.05, 0));
    }

    let yaw = p.facing;
    let pitch = 0;
    let roll = 0;
    const dur = p.attackDuration || ATTACK_DURATIONS[p.animState] || 0.54;
    const prog = p.attackTimer > 0 ? Math.min(1, Math.max(0, (dur - p.attackTimer) / dur)) : 0;

    if (p.animState === 'attack_sweep' && p.attackTimer > 0) {
      if (prog < 0.28) {
        const u = smoothstep01(prog / 0.28);
        yaw = p.facing + THREE.MathUtils.lerp(0, -1.05, u);
        pitch = THREE.MathUtils.lerp(0, -0.95, u);
        roll = THREE.MathUtils.lerp(0, 0.35, u);
      } else if (prog < 0.62) {
        const u = smoothstep01((prog - 0.28) / 0.34);
        yaw = p.facing + THREE.MathUtils.lerp(-1.05, 1.55, u);
        pitch = THREE.MathUtils.lerp(-0.95, 0.32, u);
        roll = THREE.MathUtils.lerp(0.35, -0.55, u);
      } else if (prog < 0.84) {
        const u = smoothstep01((prog - 0.62) / 0.22);
        yaw = p.facing + THREE.MathUtils.lerp(1.55, 0.75, u);
        pitch = THREE.MathUtils.lerp(0.32, 0.12, u);
        roll = THREE.MathUtils.lerp(-0.55, -0.25, u);
      } else {
        const u = smoothstep01((prog - 0.84) / 0.16);
        yaw = p.facing + THREE.MathUtils.lerp(0.75, 0, u);
        pitch = THREE.MathUtils.lerp(0.12, 0, u);
        roll = THREE.MathUtils.lerp(-0.25, 0, u);
      }
    } else if (p.animState === 'attack_poke' && p.attackTimer > 0) {
      let thrust = 0;
      if (prog < 0.28) {
        thrust = -0.18 * smoothstep01(prog / 0.28);
      } else if (prog < 0.62) {
        thrust = THREE.MathUtils.lerp(-0.18, 0.68, smoothstep01((prog - 0.28) / 0.34));
      } else {
        thrust = 0.68 * (1 - smoothstep01((prog - 0.62) / 0.38));
      }
      this.heldToolContainer.position.x += Math.sin(p.facing) * thrust;
      this.heldToolContainer.position.z += Math.cos(p.facing) * thrust;
      pitch = -0.12 * Math.max(0, thrust);
    } else if (p.animState === 'attack_alcohol' && p.attackTimer > 0) {
      const s = prog < 0.28 ? 0 : prog < 0.62 ? smoothstep01((prog - 0.28) / 0.34) : 1 - smoothstep01((prog - 0.62) / 0.38);
      pitch = -0.35 * s;
    } else if (p.animState === 'attack_nhis' && p.attackTimer > 0) {
      if (prog < 0.28) {
        const u = smoothstep01(prog / 0.28);
        yaw = p.facing - 0.75 * u;
        roll = 0.35 * u;
      } else if (prog < 0.62) {
        const u = smoothstep01((prog - 0.28) / 0.34);
        yaw = p.facing + THREE.MathUtils.lerp(-0.75, 0.55, u);
        pitch = -0.32 * Math.sin(u * Math.PI);
        roll = THREE.MathUtils.lerp(0.35, -0.25, u);
      } else {
        const u = smoothstep01((prog - 0.62) / 0.38);
        yaw = p.facing + 0.55 * (1 - u);
        roll = -0.25 * (1 - u);
      }
    } else if (p.animState === 'attack_laser' && p.attackTimer > 0) {
      // Keep laser pen aligned straight forward toward target
      yaw = p.facing;
      pitch = 0;
      roll = 0;
    } else if (p.animState === 'attack_shout' && p.attackTimer > 0) {
      const s = prog < 0.28 ? smoothstep01(prog / 0.28) * 0.6 : prog < 0.62 ? 0.6 + 0.4 * smoothstep01((prog - 0.28) / 0.34) : 1 - smoothstep01((prog - 0.62) / 0.38);
      pitch = -0.22 * s;
      this.heldToolContainer.position.y += 0.30 * s;
    }

    this.heldToolContainer.rotation.set(pitch, yaw, roll, 'YXZ');
  }

  _updateNpcs(dt, puddles) {
    const playerPos = this.player ? this.player.pos : new THREE.Vector3();

    const now = performance.now();

    // Update flying blankets detached from catapulted beds
    for (let i = this.flyingBlankets.length - 1; i >= 0; i--) {
      const fb = this.flyingBlankets[i];
      const age = Math.max(0, (now - fb.spawnedAt) / 1000);
      const t = Math.max(0, Math.min(1, 1 - age / 0.38));
      fb.mesh.position.y = fb.startY + 1.9 * Math.min(age, 0.38);
      if (fb.mesh.material) {
        fb.mesh.material.opacity = 0.95 * t;
      }
      const scale = 0.02 + 0.98 * t;
      fb.mesh.scale.setScalar(scale);
      if (age >= 0.38) {
        fb.mesh.visible = false;
        this.scene.remove(fb.mesh);
        fb.mesh.geometry?.dispose?.();
        fb.mesh.material?.dispose?.();
        this.flyingBlankets.splice(i, 1);
      }
    }

    for (const npc of this.npcs) {
      npc.animTime += dt;
      if (npc.slipCooldown > 0) npc.slipCooldown -= dt;
      if (npc.igniteTimer > 0) {
        npc.igniteTimer -= dt;
        if (npc.igniteTimer <= 0) npc.ignited = false;
      }

      // Detached empty wheelchair high-speed spin & slide
      if (npc.wheelchairDetached && npc.wheelchair && npc.wheelchairState) {
        const ws = npc.wheelchairState;
        if (ws.slideTimer > 0) {
          ws.slideTimer -= dt;
          npc.wheelchair.position.addScaledVector(ws.vel, dt);
          npc.wheelchair.rotation.y += ws.spinVel * dt;

          const speed = ws.vel.length();
          if (speed > 0.05) {
            const wheelSpin = speed * dt * 3.5;
            npc.wheelchair.userData.rearWheels?.forEach((w) => { w.rotation.x += wheelSpin; });
            npc.wheelchair.userData.frontWheels?.forEach((w) => { w.rotation.x += wheelSpin * 2.5; });
          }

          if (this.worldData?.resolveCircleCollision) {
            const prevX = npc.wheelchair.position.x;
            const prevZ = npc.wheelchair.position.z;
            this.worldData.resolveCircleCollision(npc.wheelchair.position, 0.45);
            if (Math.abs(npc.wheelchair.position.x - prevX) > 0.002) ws.vel.x *= -0.5;
            if (Math.abs(npc.wheelchair.position.z - prevZ) > 0.002) ws.vel.z *= -0.5;
          }
          npc.wheelchair.position.x = THREE.MathUtils.clamp(npc.wheelchair.position.x, WARD_BOUNDS.minX + 0.65, WARD_BOUNDS.maxX - 0.65);
          npc.wheelchair.position.z = THREE.MathUtils.clamp(npc.wheelchair.position.z, WARD_BOUNDS.minZ + 0.65, WARD_BOUNDS.maxZ - 0.65);

          ws.vel.multiplyScalar(Math.pow(0.28, dt));
          ws.spinVel *= Math.pow(0.25, dt);
          npc.wheelchairMoved = npc.wheelchair.position.distanceTo(ws.detachPos);
        }
      }

      if (npc.isBedridden && npc.bedRef) {
        npc.pos.y = npc.bedRef.deck.position.y + 0.14;
        npc.group.rotation.set(-Math.PI / 2, npc.bedRef.rot || 0, 0, 'YXZ');

        if (npc.bubbleTimer > 0) {
          npc.bubbleTimer -= dt;
          if (npc.bubbleTimer <= 0) {
            npc.bubbleText = '';
            if (npc.bubbleEl) npc.bubbleEl.classList.add('hidden');
          }
        } else if (Math.random() < dt * 0.14 && npc.bedIdleLines?.length) {
          const line = npc.bedIdleLines[Math.floor(Math.random() * npc.bedIdleLines.length)];
          this.say(npc, line, 3.6, false, 1);
        }

        this._animateCharacter(npc.bones, npc.rest, 'bedridden', npc.animTime, 0, false);
        continue;
      }

      // Check wet puddle slip
      if (npc.slipCooldown <= 0 && !REACTION_STATES.has(npc.state)) {
        for (const pud of puddles) {
          const dx = npc.pos.x - pud.x;
          const dz = npc.pos.z - pud.z;
          if (dx * dx + dz * dz < pud.radius * pud.radius) {
            const slideDir = new THREE.Vector3(Math.sin(npc.facing), 0, Math.cos(npc.facing)).multiplyScalar(3.2);
            this.hitNpc(npc, slideDir, 'slip', { slip: true, reactionType: 'sanitizer_slip' });
            if (pud.onSlip) pud.onSlip(npc);
            break;
          }
        }
      }

      // Physics integration for NPC
      if (npc.state === 'knocked_fly' || npc.state === 'kick_launch' || npc.state === 'slip_fall') {
        npc.stateTimer -= dt;
        npc.reactionElapsed = (npc.reactionElapsed || 0) + dt;
        npc.pos.addScaledVector(npc.vel, dt);
        npc.vel.y -= 16 * dt;
        npc.vel.x *= Math.pow(0.22, dt);
        npc.vel.z *= Math.pow(0.22, dt);

        // Anti-player-clipping: flying/tumbling NPC must never pass through player
        if (this.player) {
          let dx = npc.pos.x - playerPos.x;
          let dz = npc.pos.z - playerPos.z;
          const distSq = dx * dx + dz * dz;
          const minSep = 1.25;
          if (distSq < minSep * minSep) {
            let dist = Math.sqrt(distSq);
            if (dist < 0.001) {
              dx = Math.sin(this.player.facing);
              dz = Math.cos(this.player.facing);
              dist = 1;
            }
            const nx = dx / dist;
            const nz = dz / dist;
            npc.pos.x = playerPos.x + nx * minSep;
            npc.pos.z = playerPos.z + nz * minSep;
            const outDot = npc.vel.x * nx + npc.vel.z * nz;
            if (outDot < 3.2) {
              npc.vel.x += nx * (3.2 - outDot);
              npc.vel.z += nz * (3.2 - outDot);
            }
          }
        }

        const airborne = npc.pos.y > 0.02 || npc.vel.y > 0.2;
        if (airborne) {
          npc.tumblePitch = (npc.tumblePitch || 0) + (npc.tumbleVelPitch || 7.5) * dt;
          npc.tumbleRoll = (npc.tumbleRoll || 0) + (npc.tumbleVelRoll || 0) * dt;
          npc.tumbleYaw = (npc.tumbleYaw || 0) + (npc.tumbleVelYaw || 0) * dt;
        }

        if (npc.pos.y <= 0) {
          npc.pos.y = 0;
          if (!npc.bounced && npc.vel.y < -1.8) {
            npc.bounced = true;
            npc.vel.y = -npc.vel.y * 0.35;
            npc.vel.x *= 0.62;
            npc.vel.z *= 0.62;
            npc.tumbleVelPitch = (npc.tumbleVelPitch || 0) * 0.4;
            npc.tumbleVelRoll = (npc.tumbleVelRoll || 0) * 0.4;
            npc.tumbleVelYaw = (npc.tumbleVelYaw || 0) * 0.4;
          } else if (npc.vel.y <= 0) {
            npc.vel.y = 0;
            npc.vel.x *= Math.pow(0.05, dt);
            npc.vel.z *= Math.pow(0.05, dt);
            npc.dazedTimer = (npc.dazedTimer || 0) + dt;
            // Settle into brief dazed/rolled-over pose before getting up
            const settleBlend = Math.min(1, dt * 10);
            const targetPitch = npc.state === 'slip_fall' ? -1.48 : 1.42;
            npc.tumblePitch = (npc.tumblePitch || 0) + (targetPitch - (npc.tumblePitch || 0)) * settleBlend;
            npc.tumbleRoll = (npc.tumbleRoll || 0) + (0.35 - (npc.tumbleRoll || 0)) * settleBlend;
          }
        }
        if (npc.stateTimer <= 0) {
          npc.pos.y = 0;
          npc.reactionType = null;
          npc.stars = 0;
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
      } else if (npc.state === 'chair_dizzy') {
        npc.stateTimer -= dt;
        npc.reactionElapsed = (npc.reactionElapsed || 0) + dt;
        npc.pos.y = 0;
        if (npc.reactionElapsed < 0.35) {
          npc.pos.addScaledVector(npc.vel, dt);
          npc.vel.x *= Math.pow(0.08, dt);
          npc.vel.z *= Math.pow(0.08, dt);
        } else {
          npc.vel.set(0, 0, 0);
        }
        if (npc.stateTimer <= 0) {
          npc.pos.y = 0;
          npc.reactionType = null;
          npc.stars = 0;
          npc.state = npc.arch.behavior === 'scold' ? 'chase_scold' : 'run_flee';
          npc.stateTimer = 3.2;
        }
      } else if (npc.state === 'sanitizer_slip') {
        npc.stateTimer -= dt;
        npc.reactionElapsed = (npc.reactionElapsed || 0) + dt;
        npc.pos.y = 0;
        if (npc.reactionElapsed < 0.6) {
          // Rubbing eyes in place with slight squirm
          npc.pos.addScaledVector(npc.vel, dt * 0.25);
          npc.vel.multiplyScalar(Math.pow(0.2, dt));
        } else {
          // Feet slip out: short slide along floor, never high airborne
          const slideTime = npc.reactionElapsed - 0.6;
          if (slideTime < 0.35) {
            const away = new THREE.Vector3().subVectors(npc.pos, playerPos).setY(0);
            if (away.lengthSq() < 0.001) away.set(0, 0, 1);
            away.normalize();
            npc.pos.addScaledVector(away, 2.2 * dt);
          }
        }
        if (npc.stateTimer <= 0) {
          npc.pos.y = 0;
          npc.reactionType = null;
          npc.state = 'run_flee';
          npc.stateTimer = 3.0;
        }
      } else if (npc.state === 'denial_kneel') {
        npc.stateTimer -= dt;
        npc.reactionElapsed = (npc.reactionElapsed || 0) + dt;
        npc.pos.y = 0;
        if (npc.reactionElapsed < 0.22) {
          npc.pos.addScaledVector(npc.vel, dt * 0.4);
          npc.vel.multiplyScalar(Math.pow(0.05, dt));
        } else {
          npc.vel.set(0, 0, 0);
        }
        if (npc.stateTimer <= 0) {
          npc.pos.y = 0;
          npc.reactionType = null;
          npc.state = npc.arch.behavior === 'scold' ? 'chase_scold' : 'run_flee';
          npc.stateTimer = 3.2;
        }
      } else if (npc.state === 'laser_blind') {
        npc.stateTimer -= dt;
        npc.reactionElapsed = (npc.reactionElapsed || 0) + dt;
        npc.pos.y = 0;
        const away = new THREE.Vector3().subVectors(npc.pos, playerPos).setY(0);
        if (away.lengthSq() < 0.01) away.set(1, 0, 0);
        away.normalize();
        const wobbleSide = new THREE.Vector3(-away.z, 0, away.x).multiplyScalar(Math.sin(npc.animTime * 9) * 0.6);
        npc.pos.addScaledVector(away, 2.35 * dt);
        npc.pos.addScaledVector(wobbleSide, dt);
        npc.facing = Math.atan2(-away.x, -away.z);
        if (npc.stateTimer <= 0) {
          npc.pos.y = 0;
          npc.reactionType = null;
          npc.state = 'run_flee';
          npc.stateTimer = 2.8;
        }
      } else if (npc.state === 'syringe_hop_flee') {
        npc.stateTimer -= dt;
        npc.reactionElapsed = (npc.reactionElapsed || 0) + dt;
        if (npc.reactionElapsed < 0.52) {
          // Vertical pain hop in place
          npc.pos.addScaledVector(npc.vel, dt);
          npc.vel.y -= 18 * dt;
          if (npc.pos.y < 0) {
            npc.pos.y = 0;
            npc.vel.y = 0;
          }
        } else {
          // Landed: scurry away clutching poked spot
          npc.pos.y = 0;
          npc.vel.y = 0;
          const away = new THREE.Vector3().subVectors(npc.pos, playerPos).setY(0);
          if (away.lengthSq() < 0.01) away.set(1, 0, 0);
          away.normalize();
          npc.pos.addScaledVector(away, 4.25 * dt);
          npc.facing = Math.atan2(away.x, away.z);
        }
        if (npc.stateTimer <= 0) {
          npc.pos.y = 0;
          npc.reactionType = null;
          npc.state = 'run_flee';
          npc.stateTimer = 2.5;
        }
      } else if (npc.state === 'megaphone_deafen') {
        npc.stateTimer -= dt;
        npc.reactionElapsed = (npc.reactionElapsed || 0) + dt;
        npc.pos.y = 0;
        const away = new THREE.Vector3().subVectors(npc.pos, playerPos).setY(0);
        if (away.lengthSq() < 0.01) away.set(1, 0, 0);
        away.normalize();
        npc.pos.addScaledVector(away, 2.2 * dt);
        npc.facing = Math.atan2(-away.x, -away.z);
        if (npc.stateTimer <= 0) {
          npc.pos.y = 0;
          npc.reactionType = null;
          npc.state = 'run_flee';
          npc.stateTimer = 2.6;
        }
      } else if (npc.state === 'wheelchair_sit') {
        npc.wanderTimer -= dt;
        if (npc.wanderTimer <= 0) {
          npc.wanderTimer = 3.0 + Math.random() * 3.0;
          npc.wanderTarget.set(
            THREE.MathUtils.clamp(npc.homeZone.x + (Math.random() - 0.5) * 4.5, 1.2, 8.8),
            0,
            THREE.MathUtils.clamp(npc.homeZone.z + (Math.random() - 0.5) * 2.4, -2.0, 2.0)
          );
        }
        const toTarget = new THREE.Vector3().subVectors(npc.wanderTarget, npc.pos);
        toTarget.y = 0;
        if (toTarget.length() > 0.25) {
          toTarget.normalize();
          const glideSpeed = 0.72;
          npc.pos.addScaledVector(toTarget, glideSpeed * dt);
          npc.facing = Math.atan2(toTarget.x, toTarget.z);
          if (npc.wheelchair) {
            const wheelSpin = glideSpeed * dt * 3.4;
            npc.wheelchair.userData.rearWheels?.forEach((w) => { w.rotation.x += wheelSpin; });
            npc.wheelchair.userData.frontWheels?.forEach((w) => { w.rotation.x += wheelSpin * 2.5; });
          }
        }
        if (this.worldData?.resolveCircleCollision) {
          this.worldData.resolveCircleCollision(npc.pos, 0.52);
        }
        if (npc.wheelchair) {
          npc.wheelchair.position.copy(npc.pos);
          npc.wheelchair.rotation.y = npc.facing;
        }
      } else if (npc.state === 'wheelchair_crawl') {
        npc.stateTimer -= dt;
        npc.reactionElapsed = (npc.reactionElapsed || 0) + dt;
        npc.pos.y = 0;
        const away = new THREE.Vector3().subVectors(npc.pos, playerPos).setY(0);
        if (away.lengthSq() < 0.01) away.set(1, 0, 0);
        away.normalize();
        const prevX = npc.pos.x;
        const prevZ = npc.pos.z;
        npc.pos.addScaledVector(away, 2.3 * dt);
        if (this.worldData?.resolveCircleCollision) {
          this.worldData.resolveCircleCollision(npc.pos, 0.38);
        }
        npc.crawlDistance = (npc.crawlDistance || 0) + Math.hypot(npc.pos.x - prevX, npc.pos.z - prevZ);
        npc.crawlMinY = npc.crawlMinY === null ? npc.pos.y : Math.min(npc.crawlMinY, npc.pos.y);
        npc.facing = Math.atan2(away.x, away.z);
        if (npc.stateTimer <= 0) {
          npc.pos.y = 0;
          npc.reactionType = null;
          npc.state = 'run_flee';
          npc.stateTimer = 3.2;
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

      // Grounded NPC solid obstacle collision (airborne knockback/catapult passes over furniture)
      if (this.worldData?.resolveCircleCollision && npc.pos.y < 0.35) {
        this.worldData.resolveCircleCollision(npc.pos, 0.38);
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
      } else if (Math.random() < dt * 0.18 && !REACTION_STATES.has(npc.state)) {
        const lines = npc.arch.idleLines;
        this.say(npc, lines[Math.floor(Math.random() * lines.length)], 3.0, false);
      }

      const isSpeaking = npc.bubbleTimer > 0 && npc.state === 'idle';
      this._animateCharacter(npc.bones, npc.rest, npc.state, npc.animTime, npc.stateTimer, isSpeaking, npc);
      this._updateContactShadow(npc.shadow, npc.pos);
    }
  }

  _animateCharacter(bones, rest, state, t, timer = 0, isSpeaking = false, npc = null, attackDur = 0.54, activeToolId = null) {
    // Reset all cached bones to relaxed rest first
    for (const key of Object.keys(rest)) {
      if (bones[key]) {
        bones[key].quaternion.copy(rest[key].quat);
        if (rest[key].pos) bones[key].position.copy(rest[key].pos);
      }
    }

    if (state === 'bedridden') {
      const breath = Math.sin(t * 1.8) * 0.025;
      applyCharDelta(bones, rest, 'spine', breath, 0, 0);
      applyCharDelta(bones, rest, 'head', 0.08, Math.sin(t * 0.7) * 0.18, 0);
      applyCharDelta(bones, rest, 'lUpperArm', 0.05, 0, 0.08);
      applyCharDelta(bones, rest, 'rUpperArm', 0.05, 0, -0.08);
      applyCharDelta(bones, rest, 'lForearm', -0.22, 0, 0);
      applyCharDelta(bones, rest, 'rForearm', -0.22, 0, 0);
      return;
    }

    if (state === 'wheelchair_sit') {
      lowerPelvis(bones, rest, 0.34);
      const breath = Math.sin(t * 2.0) * 0.02;
      applyCharDelta(bones, rest, 'spine', 0.06 + breath, 0, 0);
      applyCharDelta(bones, rest, 'head', 0.04, Math.sin(t * 0.9) * 0.14, 0);
      applyCharDelta(bones, rest, 'lThigh', -1.48, 0.08, 0);
      applyCharDelta(bones, rest, 'rThigh', -1.48, -0.08, 0);
      applyCharDelta(bones, rest, 'lCalf', 1.45, 0, 0);
      applyCharDelta(bones, rest, 'rCalf', 1.45, 0, 0);
      applyCharDelta(bones, rest, 'lUpperArm', -0.45, 0, 0.08);
      applyCharDelta(bones, rest, 'rUpperArm', -0.45, 0, -0.08);
      applyCharDelta(bones, rest, 'lForearm', -0.65, 0, 0);
      applyCharDelta(bones, rest, 'rForearm', -0.65, 0, 0);
      return;
    }

    if (state === 'wheelchair_crawl') {
      lowerPelvis(bones, rest, 0.56);
      const crawlCycle = t * 11.5;
      const limbSwing = Math.sin(crawlCycle) * 0.42;
      applyCharDelta(bones, rest, 'pelvis', 1.25, Math.cos(crawlCycle) * 0.08, 0);
      applyCharDelta(bones, rest, 'spine', 0.15, 0, 0);
      applyCharDelta(bones, rest, 'spine1', 0.10, 0, 0);
      applyCharDelta(bones, rest, 'head', -0.85, Math.sin(t * 6.0) * 0.18, 0);
      applyCharDelta(bones, rest, 'lThigh', -1.25 + limbSwing, 0.08, 0);
      applyCharDelta(bones, rest, 'rThigh', -1.25 - limbSwing, -0.08, 0);
      applyCharDelta(bones, rest, 'lCalf', 1.45, 0, 0);
      applyCharDelta(bones, rest, 'rCalf', 1.45, 0, 0);
      applyCharDelta(bones, rest, 'lUpperArm', -1.35 - limbSwing, 0, -0.1);
      applyCharDelta(bones, rest, 'rUpperArm', -1.35 + limbSwing, 0, 0.1);
      applyCharDelta(bones, rest, 'lForearm', -0.20, 0, 0);
      applyCharDelta(bones, rest, 'rForearm', -0.20, 0, 0);
      return;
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
      } else if (activeToolId === 'chair') {
        applyCharDelta(bones, rest, 'lUpperArm', -0.52, -0.18, -0.08);
        applyCharDelta(bones, rest, 'rUpperArm', -0.58, 0.18, 0.08);
        applyCharDelta(bones, rest, 'lForearm', -0.72, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -0.78, 0, 0);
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
      } else if (activeToolId === 'chair') {
        const carryBob = Math.sin(t * freq * 2) * 0.04;
        applyCharDelta(bones, rest, 'lUpperArm', -0.52 + carryBob, -0.18, -0.08);
        applyCharDelta(bones, rest, 'rUpperArm', -0.58 + carryBob, 0.18, 0.08);
        applyCharDelta(bones, rest, 'lForearm', -0.72, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -0.78, 0, 0);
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
      // Comical slip-on-back pose: torso flat back, legs kicked upward with bent knees
      const wobble = Math.sin(t * 12) * 0.16;
      applyCharDelta(bones, rest, 'pelvis', -1.48, 0, wobble);
      applyCharDelta(bones, rest, 'spine', -0.22, 0, 0);
      applyCharDelta(bones, rest, 'spine1', -0.14, 0, 0);
      applyCharDelta(bones, rest, 'lUpperArm', -2.2, 0, -0.35);
      applyCharDelta(bones, rest, 'rUpperArm', -2.2, 0, 0.35);
      applyCharDelta(bones, rest, 'lForearm', -0.45, 0, 0);
      applyCharDelta(bones, rest, 'rForearm', -0.45, 0, 0);
      applyCharDelta(bones, rest, 'lThigh', -1.25 + Math.sin(t * 16) * 0.22, 0, 0);
      applyCharDelta(bones, rest, 'rThigh', -1.15 - Math.sin(t * 16) * 0.22, 0, 0);
      applyCharDelta(bones, rest, 'lCalf', 0.55, 0, 0);
      applyCharDelta(bones, rest, 'rCalf', 0.65, 0, 0);
      return;
    }

    if (state === 'knocked_fly' || state === 'kick_launch') {
      // Curled tumbling knockback: spine/spine1 curled forward, hips & knees tucked, arms flailing, real aerial tumble
      const isDazed = npc && npc.pos.y <= 0.02 && npc.vel.y <= 0 && (npc.dazedTimer || 0) > 0.05;
      const flail = isDazed ? Math.sin(t * 6) * 0.18 : Math.sin(t * 20) * 0.62;
      const tPitch = npc ? (npc.tumblePitch || 0) : (-1.1 + t * 7.5);
      const tYaw = npc ? (npc.tumbleYaw || 0) : (t * 4.0);
      const tRoll = npc ? (npc.tumbleRoll || 0) : (Math.cos(t * 10) * 0.35);

      applyCharDelta(bones, rest, 'pelvis', tPitch, tYaw, tRoll);
      applyCharDelta(bones, rest, 'spine', 0.68, 0, 0);
      applyCharDelta(bones, rest, 'spine1', 0.62, 0, 0);
      applyCharDelta(bones, rest, 'head', 0.35, 0, 0);
      applyCharDelta(bones, rest, 'lUpperArm', -2.05 + flail, 0, -0.35);
      applyCharDelta(bones, rest, 'rUpperArm', -2.05 - flail, 0, 0.35);
      applyCharDelta(bones, rest, 'lForearm', -0.85, 0, 0);
      applyCharDelta(bones, rest, 'rForearm', -0.85, 0, 0);
      applyCharDelta(bones, rest, 'lThigh', -1.25 + flail * 0.28, 0, 0);
      applyCharDelta(bones, rest, 'rThigh', -1.15 - flail * 0.28, 0, 0);
      applyCharDelta(bones, rest, 'lCalf', 1.65, 0, 0);
      applyCharDelta(bones, rest, 'rCalf', 1.55, 0, 0);
      return;
    }

    if (state === 'chair_dizzy') {
      const elapsed = npc?.reactionElapsed || 0;
      if (elapsed < 0.35) {
        // Stagger backward slightly
        const wobble = Math.sin(t * 18) * 0.14;
        lowerPelvis(bones, rest, 0.06);
        applyCharDelta(bones, rest, 'pelvis', -0.18, 0, wobble);
        applyCharDelta(bones, rest, 'spine', -0.22, 0, 0);
        applyCharDelta(bones, rest, 'head', -0.25, wobble, 0);
        applyCharDelta(bones, rest, 'lUpperArm', -1.1, 0, -0.45);
        applyCharDelta(bones, rest, 'rUpperArm', -1.1, 0, 0.45);
        applyCharDelta(bones, rest, 'lThigh', -0.35, 0, 0);
        applyCharDelta(bones, rest, 'rThigh', 0.25, 0, 0);
      } else {
        // Weak knees collapse / slumped sitting dizzy on the floor
        lowerPelvis(bones, rest, 0.72);
        const sway = Math.sin(t * 4.2) * 0.18;
        applyCharDelta(bones, rest, 'pelvis', -0.28, 0, sway * 0.5);
        applyCharDelta(bones, rest, 'spine', 0.46, sway * 0.4, sway * 0.3);
        applyCharDelta(bones, rest, 'head', 0.4, Math.sin(t * 3.5) * 0.32, sway * 0.6);
        applyCharDelta(bones, rest, 'lUpperArm', -0.45, 0, -0.55);
        applyCharDelta(bones, rest, 'rUpperArm', -0.45, 0, 0.55);
        applyCharDelta(bones, rest, 'lForearm', -0.65, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -0.65, 0, 0);
        applyCharDelta(bones, rest, 'lThigh', -1.35, 0.28, 0);
        applyCharDelta(bones, rest, 'rThigh', -1.35, -0.28, 0);
        applyCharDelta(bones, rest, 'lCalf', 0.32, 0, 0);
        applyCharDelta(bones, rest, 'rCalf', 0.32, 0, 0);
      }
      return;
    }

    if (state === 'sanitizer_slip') {
      const elapsed = npc?.reactionElapsed || 0;
      if (elapsed < 0.6) {
        // Hands covering face & rubbing eyes + squirming in place
        const rub = Math.sin(t * 22) * 0.16;
        const squirm = Math.sin(t * 14) * 0.18;
        applyCharDelta(bones, rest, 'pelvis', 0.08, squirm, squirm * 0.35);
        applyCharDelta(bones, rest, 'spine', 0.22, -squirm * 0.5, 0);
        applyCharDelta(bones, rest, 'head', 0.18, rub * 0.4, 0);
        applyCharDelta(bones, rest, 'lUpperArm', -1.95 + rub, 0.35, -0.25);
        applyCharDelta(bones, rest, 'rUpperArm', -1.95 - rub, -0.35, 0.25);
        applyCharDelta(bones, rest, 'lForearm', -1.65, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -1.65, 0, 0);
        applyCharDelta(bones, rest, 'lThigh', -0.28 + squirm * 0.3, 0, 0);
        applyCharDelta(bones, rest, 'rThigh', -0.28 - squirm * 0.3, 0, 0);
        applyCharDelta(bones, rest, 'lCalf', 0.48, 0, 0);
        applyCharDelta(bones, rest, 'rCalf', 0.48, 0, 0);
      } else {
        // Feet slip out: flat on back, legs kicked up in the air
        lowerPelvis(bones, rest, 0.72);
        const wobble = Math.sin(t * 12) * 0.16;
        applyCharDelta(bones, rest, 'pelvis', -1.48, 0, wobble);
        applyCharDelta(bones, rest, 'spine', -0.22, 0, 0);
        applyCharDelta(bones, rest, 'spine1', -0.14, 0, 0);
        applyCharDelta(bones, rest, 'lUpperArm', -2.15, 0, -0.45);
        applyCharDelta(bones, rest, 'rUpperArm', -2.15, 0, 0.45);
        applyCharDelta(bones, rest, 'lForearm', -0.45, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -0.45, 0, 0);
        applyCharDelta(bones, rest, 'lThigh', -1.32 + Math.sin(t * 16) * 0.22, 0, 0);
        applyCharDelta(bones, rest, 'rThigh', -1.22 - Math.sin(t * 16) * 0.22, 0, 0);
        applyCharDelta(bones, rest, 'lCalf', 0.45, 0, 0);
        applyCharDelta(bones, rest, 'rCalf', 0.55, 0, 0);
      }
      return;
    }

    if (state === 'denial_kneel') {
      const elapsed = npc?.reactionElapsed || 0;
      if (elapsed < 0.18) {
        // Shocked freeze
        applyCharDelta(bones, rest, 'spine', -0.06, 0, 0);
        applyCharDelta(bones, rest, 'head', -0.12, 0, 0);
        applyCharDelta(bones, rest, 'lUpperArm', -0.85, 0, -0.35);
        applyCharDelta(bones, rest, 'rUpperArm', -0.85, 0, 0.35);
        applyCharDelta(bones, rest, 'lForearm', -0.95, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -0.95, 0, 0);
      } else {
        // Drop to both knees, upright/slightly forward torso, clutch head, shake head violently
        lowerPelvis(bones, rest, 0.48);
        const shake = Math.sin(t * 24) * 0.45;
        applyCharDelta(bones, rest, 'pelvis', 0.06, 0, 0);
        applyCharDelta(bones, rest, 'spine', 0.18, shake * 0.22, 0);
        applyCharDelta(bones, rest, 'head', 0.16, shake, shake * 0.2);
        applyCharDelta(bones, rest, 'lUpperArm', -2.15, 0.32, -0.35);
        applyCharDelta(bones, rest, 'rUpperArm', -2.15, -0.32, 0.35);
        applyCharDelta(bones, rest, 'lForearm', -1.85, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -1.85, 0, 0);
        applyCharDelta(bones, rest, 'lThigh', -0.18, 0.12, 0);
        applyCharDelta(bones, rest, 'rThigh', -0.18, -0.12, 0);
        applyCharDelta(bones, rest, 'lCalf', 1.85, 0, 0);
        applyCharDelta(bones, rest, 'rCalf', 1.85, 0, 0);
      }
      return;
    }

    if (state === 'laser_blind') {
      // Hands shielding eyes, head turned/tilted away, hunched shoulders, stumbling backward
      const step = Math.sin(t * 10) * 0.42;
      applyCharDelta(bones, rest, 'pelvis', -0.08, 0, Math.sin(t * 8) * 0.08);
      applyCharDelta(bones, rest, 'spine', 0.26, 0.18, 0);
      applyCharDelta(bones, rest, 'head', -0.28, 0.48, -0.15);
      applyCharDelta(bones, rest, 'lUpperArm', -1.85, 0.38, -0.25);
      applyCharDelta(bones, rest, 'rUpperArm', -1.95, -0.38, 0.25);
      applyCharDelta(bones, rest, 'lForearm', -1.58, 0, 0);
      applyCharDelta(bones, rest, 'rForearm', -1.58, 0, 0);
      applyCharDelta(bones, rest, 'lThigh', -step, 0, 0);
      applyCharDelta(bones, rest, 'rThigh', step, 0, 0);
      applyCharDelta(bones, rest, 'lCalf', Math.max(0, -step) * 0.6, 0, 0);
      applyCharDelta(bones, rest, 'rCalf', Math.max(0, step) * 0.6, 0, 0);
      return;
    }

    if (state === 'syringe_hop_flee') {
      const elapsed = npc?.reactionElapsed || 0;
      if (elapsed < 0.52) {
        // Pain hop in place, one hand clutching poked buttock/hip
        applyCharDelta(bones, rest, 'pelvis', -0.12, 0.15, 0);
        applyCharDelta(bones, rest, 'spine', -0.22, 0, 0);
        applyCharDelta(bones, rest, 'head', -0.28, 0, 0);
        applyCharDelta(bones, rest, 'rUpperArm', 0.55, -0.35, 0.18);
        applyCharDelta(bones, rest, 'rForearm', -1.35, 0, 0);
        applyCharDelta(bones, rest, 'lUpperArm', -2.05, 0, -0.35);
        applyCharDelta(bones, rest, 'lForearm', -0.45, 0, 0);
        applyCharDelta(bones, rest, 'lThigh', -0.55, 0, 0);
        applyCharDelta(bones, rest, 'rThigh', -0.55, 0, 0);
        applyCharDelta(bones, rest, 'lCalf', 1.15, 0, 0);
        applyCharDelta(bones, rest, 'rCalf', 1.15, 0, 0);
      } else {
        // Scurry away clutching poked spot with right hand, left arm flailing
        const swing = Math.sin(t * 14) * 0.65;
        applyCharDelta(bones, rest, 'spine', 0.22, Math.cos(t * 14) * 0.08, 0);
        applyCharDelta(bones, rest, 'rUpperArm', 0.52, -0.35, 0.16);
        applyCharDelta(bones, rest, 'rForearm', -1.32, 0, 0);
        applyCharDelta(bones, rest, 'lUpperArm', -2.25 + Math.sin(t * 16) * 0.28, 0, -0.2);
        applyCharDelta(bones, rest, 'lForearm', -0.45, 0, 0);
        applyCharDelta(bones, rest, 'lThigh', -swing, 0, 0);
        applyCharDelta(bones, rest, 'rThigh', swing, 0, 0);
        applyCharDelta(bones, rest, 'lCalf', Math.max(0, swing) * 0.7, 0, 0);
        applyCharDelta(bones, rest, 'rCalf', Math.max(0, -swing) * 0.7, 0, 0);
      }
      return;
    }

    if (state === 'megaphone_deafen') {
      // Both hands tightly covering ears, crouched low, trembling violently, backing away
      lowerPelvis(bones, rest, 0.28);
      const tremble = Math.sin(t * 36) * 0.12;
      const step = Math.sin(t * 11) * 0.32;
      applyCharDelta(bones, rest, 'pelvis', 0.12, tremble, tremble * 0.6);
      applyCharDelta(bones, rest, 'spine', 0.36, -tremble * 0.5, 0);
      applyCharDelta(bones, rest, 'head', 0.22, Math.sin(t * 30) * 0.16, tremble * 0.8);
      applyCharDelta(bones, rest, 'lUpperArm', -1.65, 0.15, -0.62);
      applyCharDelta(bones, rest, 'rUpperArm', -1.65, -0.15, 0.62);
      applyCharDelta(bones, rest, 'lForearm', -1.92, 0, 0);
      applyCharDelta(bones, rest, 'rForearm', -1.92, 0, 0);
      applyCharDelta(bones, rest, 'lThigh', -0.78 - step, 0, 0);
      applyCharDelta(bones, rest, 'rThigh', -0.78 + step, 0, 0);
      applyCharDelta(bones, rest, 'lCalf', 1.25, 0, 0);
      applyCharDelta(bones, rest, 'rCalf', 1.25, 0, 0);
      return;
    }

    if (state.startsWith('attack_')) {
      const dur = attackDur || ATTACK_DURATIONS[state] || 0.54;
      const prog = Math.min(1, Math.max(0, (dur - timer) / dur));

      if (state === 'attack_kick') {
        const pose = evalThreePhasePose(
          prog,
          {
            pelvis: [0.06, -0.22, 0],
            spine: [0.12, -0.25, 0],
            rThigh: [-1.35, 0, 0],
            rCalf: [1.55, 0, 0],
            lThigh: [0.18, 0, 0],
            lCalf: [0.22, 0, 0],
            lUpperArm: [-0.75, 0, -0.25],
            rUpperArm: [-0.65, 0, 0.25],
            lForearm: [-1.05, 0, 0],
            rForearm: [-1.05, 0, 0]
          },
          {
            pelvis: [-0.14, 0.32, -0.06],
            spine: [-0.38, 0.36, 0],
            spine1: [-0.18, 0, 0],
            rThigh: [-1.85, 0, 0],
            rCalf: [0.05, 0, 0],
            lThigh: [0.32, 0, 0],
            lCalf: [0.12, 0, 0],
            lUpperArm: [-0.85, 0, -0.78],
            rUpperArm: [0.55, 0, 0.72],
            lForearm: [-0.28, 0, 0],
            rForearm: [-0.28, 0, 0]
          },
          {
            pelvis: [-0.04, 0.14, 0],
            spine: [-0.12, 0.14, 0],
            rThigh: [-0.65, 0, 0],
            rCalf: [0.55, 0, 0],
            lThigh: [0.12, 0, 0],
            lUpperArm: [-0.35, 0, -0.35],
            rUpperArm: [0.2, 0, 0.35]
          }
        );
        applyPoseMap(bones, rest, pose);
        return;
      }

      if (state === 'attack_sweep') {
        const pose = evalThreePhasePose(
          prog,
          {
            pelvis: [0.04, -0.35, 0],
            spine: [-0.22, -0.65, 0],
            spine1: [-0.14, -0.28, 0],
            rUpperArm: [-2.85, -0.45, 0.32],
            rForearm: [-0.45, 0, 0],
            lUpperArm: [-2.70, -0.35, -0.28],
            lForearm: [-0.45, 0, 0],
            lThigh: [-0.18, 0, 0],
            rThigh: [0.22, 0, 0]
          },
          {
            pelvis: [0.14, 0.52, 0],
            spine: [0.32, 0.95, 0],
            spine1: [0.18, 0.35, 0],
            rUpperArm: [-1.55, 1.15, 0.22],
            rForearm: [-0.25, 0, 0],
            lUpperArm: [-1.40, 0.95, -0.18],
            lForearm: [-0.25, 0, 0],
            lThigh: [-0.35, 0, 0],
            rThigh: [0.35, 0, 0]
          },
          {
            pelvis: [0.08, 0.32, 0],
            spine: [0.18, 0.50, 0],
            rUpperArm: [-0.95, 0.68, 0.16],
            rForearm: [-0.35, 0, 0],
            lUpperArm: [-0.85, 0.52, -0.14],
            lForearm: [-0.35, 0, 0]
          }
        );
        applyPoseMap(bones, rest, pose);
        return;
      }

      if (state === 'attack_poke') {
        const pose = evalThreePhasePose(
          prog,
          {
            pelvis: [0.04, -0.32, 0],
            spine: [0.08, -0.42, 0],
            rUpperArm: [0.45, -0.25, 0.25],
            rForearm: [-1.15, 0, 0],
            lUpperArm: [-0.55, 0.25, -0.15],
            rThigh: [0.35, 0, 0],
            lThigh: [-0.22, 0, 0]
          },
          {
            pelvis: [0.14, 0.34, 0],
            spine: [0.38, 0.32, 0],
            rUpperArm: [-1.62, 0, 0],
            rForearm: [-0.10, 0, 0],
            lUpperArm: [0.58, 0, -0.22],
            lThigh: [-0.52, 0, 0],
            rThigh: [0.46, 0, 0],
            lCalf: [0.28, 0, 0]
          },
          {
            pelvis: [0.06, 0.14, 0],
            spine: [0.18, 0.14, 0],
            rUpperArm: [-0.95, 0, 0],
            rForearm: [-0.35, 0, 0],
            lThigh: [-0.22, 0, 0],
            rThigh: [0.20, 0, 0]
          }
        );
        applyPoseMap(bones, rest, pose);
        return;
      }

      if (state === 'attack_alcohol') {
        const pose = evalThreePhasePose(
          prog,
          {
            spine: [-0.05, -0.15, 0],
            rUpperArm: [-0.95, 0, 0.12],
            rForearm: [-0.95, 0, 0],
            lUpperArm: [-0.35, 0, -0.10]
          },
          {
            pelvis: [0.08, 0.12, 0],
            spine: [0.22, 0.16, 0],
            rUpperArm: [-1.52, 0.08, 0.05],
            rForearm: [-0.25, 0, 0],
            lUpperArm: [0.25, 0, -0.15],
            lThigh: [-0.24, 0, 0],
            rThigh: [0.22, 0, 0]
          },
          {
            spine: [0.10, 0.06, 0],
            rUpperArm: [-0.95, 0, 0],
            rForearm: [-0.35, 0, 0]
          }
        );
        applyPoseMap(bones, rest, pose);
        return;
      }

      if (state === 'attack_nhis') {
        const pose = evalThreePhasePose(
          prog,
          {
            pelvis: [0, -0.28, 0],
            spine: [0.06, -0.45, 0],
            rUpperArm: [-0.95, -0.85, 0.65],
            rForearm: [-0.95, 0, 0],
            lUpperArm: [-0.35, 0.25, -0.20],
            rThigh: [0.20, 0, 0],
            lThigh: [-0.18, 0, 0]
          },
          {
            pelvis: [0.08, 0.28, 0],
            spine: [0.18, 0.42, 0],
            rUpperArm: [-1.45, 0.35, 0.15],
            rForearm: [-0.12, 0, 0],
            lUpperArm: [0.35, 0, -0.25],
            lThigh: [-0.32, 0, 0],
            rThigh: [0.28, 0, 0]
          },
          {
            spine: [0.10, 0.22, 0],
            rUpperArm: [-0.85, 0.45, 0],
            rForearm: [-0.25, 0, 0]
          }
        );
        applyPoseMap(bones, rest, pose);
        return;
      }

      if (state === 'attack_laser') {
        // Stable professional aiming pose from t=0 so laser beam tip points straight forward
        const hold = prog < 0.62 ? 1.0 : 1.0 - smoothstep01((prog - 0.62) / 0.38);
        applyCharDelta(bones, rest, 'spine', 0.04 * hold, 0, 0);
        applyCharDelta(bones, rest, 'head', 0.02 * hold, 0, 0);
        applyCharDelta(bones, rest, 'rUpperArm', -1.52 * hold, 0, 0);
        applyCharDelta(bones, rest, 'rForearm', -0.08 * hold, 0, 0);
        applyCharDelta(bones, rest, 'lUpperArm', 0.08 * hold, 0, -0.10 * hold);
        applyCharDelta(bones, rest, 'lForearm', -0.35 * hold, 0, 0);
        applyCharDelta(bones, rest, 'lThigh', -0.12 * hold, 0, 0);
        applyCharDelta(bones, rest, 'rThigh', 0.12 * hold, 0, 0);
        return;
      }

      if (state === 'attack_shout') {
        const pose = evalThreePhasePose(
          prog,
          {
            spine: [-0.10, 0, 0],
            head: [-0.12, 0, 0],
            rUpperArm: [-1.45, 0, 0.10],
            rForearm: [-1.25, 0, 0],
            lUpperArm: [-0.95, 0, -0.15]
          },
          {
            pelvis: [0.08, 0, 0],
            spine: [0.22, 0, 0],
            head: [-0.26, 0, 0],
            rUpperArm: [-1.72, 0, 0],
            rForearm: [-1.18, 0, 0],
            lUpperArm: [-1.25, 0, -0.18],
            lThigh: [-0.18, 0, 0],
            rThigh: [0.18, 0, 0]
          },
          {
            spine: [-0.18, 0, 0],
            head: [-0.22, 0, 0],
            rUpperArm: [-1.35, 0, 0],
            rForearm: [-0.95, 0, 0],
            lUpperArm: [-0.75, 0, 0]
          }
        );
        applyPoseMap(bones, rest, pose);
        return;
      }
    }
  }

  _updateBubbles(dt, camera) {
    this.updateSpeechBubbles(camera, window.innerWidth, window.innerHeight);
  }

  updateSpeechBubbles(camera, viewportW, viewportH) {
    if (!camera || !this.bubbleLayer) return;
    const isMobile = viewportW < 768;
    const maxVisible = isMobile ? 1 : 2;
    const now = performance.now();

    const minTop = isMobile ? 84 : 82;
    const maxBottom = isMobile ? viewportH - 155 : viewportH - 145;
    const minLeft = 18;
    const maxRight = viewportW - 18;

    // Project player's torso center so bubbles never cover the center action area
    let playerScreenX = viewportW * 0.5;
    let playerScreenY = viewportH * 0.52;
    if (this.player) {
      _projVec.copy(this.player.pos).add(new THREE.Vector3(0, 0.95, 0));
      _projVec.project(camera);
      if (_projVec.z <= 1) {
        playerScreenX = (_projVec.x * 0.5 + 0.5) * viewportW;
        playerScreenY = (-_projVec.y * 0.5 + 0.5) * viewportH;
      }
    }

    const candidates = [];
    for (const npc of this.npcs) {
      if (!npc.bubbleEl) continue;
      if (!npc.bubbleText || npc.bubbleTimer <= 0) {
        npc.bubbleEl.classList.add('hidden');
        continue;
      }
      const headOffset = npc.isBedridden ? 0.95 : (npc.height + 0.42);
      const anchorPos = npc.isBedridden && npc.bedCenterPos ? npc.bedCenterPos : npc.pos;
      _projVec.copy(anchorPos).add(new THREE.Vector3(0, headOffset, 0));
      _projVec.project(camera);
      if (_projVec.z > 1) {
        npc.bubbleEl.classList.add('hidden');
        continue;
      }
      const sx = (_projVec.x * 0.5 + 0.5) * viewportW;
      const sy = (-_projVec.y * 0.5 + 0.5) * viewportH;
      const recentlyHit = now - (npc.lastHitAt || 0) < 2800 ? 1 : 0;
      const distSq = this.player ? anchorPos.distanceToSquared(this.player.pos) : 0;
      candidates.push({
        npc,
        sx,
        sy,
        recentlyHit,
        lastHitAt: npc.lastHitAt || 0,
        distSq
      });
    }

    // Prioritize most recently hit NPC (for 2.8s), then closest speaking NPC
    candidates.sort((a, b) => {
      if (b.recentlyHit !== a.recentlyHit) return b.recentlyHit - a.recentlyHit;
      if (a.recentlyHit && b.recentlyHit && b.lastHitAt !== a.lastHitAt) {
        return b.lastHitAt - a.lastHitAt;
      }
      return a.distSq - b.distSq;
    });

    const placed = [];
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const el = c.npc.bubbleEl;
      if (placed.length >= maxVisible) {
        el.classList.add('hidden');
        continue;
      }

      el.classList.remove('hidden');
      const rect = el.getBoundingClientRect();
      const maxBubbleW = isMobile ? Math.min(290, viewportW * 0.78) : 340;
      const bw = Math.min(rect.width || el.offsetWidth || 180, maxBubbleW);
      const bh = rect.height || el.offsetHeight || 38;
      const halfW = bw * 0.5;

      if (minLeft + halfW > maxRight - halfW || minTop + bh > maxBottom) {
        el.classList.add('hidden');
        continue;
      }

      // Clamp strictly inside safe screen bounds: left>=16, right<=W-16, top>=82, bottom<=H-180
      let x = THREE.MathUtils.clamp(c.sx, minLeft + halfW, maxRight - halfW);
      let y = THREE.MathUtils.clamp(c.sy, minTop + bh, maxBottom);

      // Avoid center action area around the player
      const actionClearX = halfW + (isMobile ? 54 : 76);
      const actionTop = playerScreenY - (isMobile ? 76 : 96);
      const actionBottom = playerScreenY + (isMobile ? 56 : 72);
      if (Math.abs(x - playerScreenX) < actionClearX && y > actionTop && y - bh < actionBottom) {
        const aboveY = actionTop - 8;
        if (aboveY >= minTop + bh) {
          y = aboveY;
        } else {
          const pushRight = playerScreenX + actionClearX + 6;
          const pushLeft = playerScreenX - actionClearX - 6;
          if (x >= playerScreenX && pushRight <= maxRight - halfW) {
            x = pushRight;
          } else if (pushLeft >= minLeft + halfW) {
            x = pushLeft;
          } else if (pushRight <= maxRight - halfW) {
            x = pushRight;
          }
        }
      }

      // Top-left HUD exclusion zone (slim top bar + single-line mission capsule)
      if (x - halfW < 235 && y - bh < 84) {
        const pushedDownY = 86 + bh;
        const pushedRightX = 238 + halfW;
        if (pushedDownY <= maxBottom) {
          y = pushedDownY;
        } else if (pushedRightX <= maxRight - halfW) {
          x = pushedRightX;
        } else {
          el.classList.add('hidden');
          continue;
        }
      }

      // Top-right HUD exclusion zone (timer / mute / pause in slim top bar)
      if (x + halfW > viewportW - 220 && y - bh < 62) {
        const pushedDownY = 64 + bh;
        const pushedLeftX = viewportW - 224 - halfW;
        if (pushedDownY <= maxBottom) {
          y = pushedDownY;
        } else if (pushedLeftX >= minLeft + halfW) {
          x = pushedLeftX;
        } else {
          el.classList.add('hidden');
          continue;
        }
      }

      // Bottom-right action buttons exclusion zone
      if (x + halfW > viewportW - 180 && y > viewportH - 220) {
        y = viewportH - 225;
        if (y - bh < minTop) {
          el.classList.add('hidden');
          continue;
        }
      }

      // Strict de-overlap against already placed bubbles
      for (let pass = 0; pass < 3; pass++) {
        let collided = false;
        for (const p of placed) {
          const horizOverlap = Math.abs(x - p.x) < (halfW + p.halfW + 10);
          const vertOverlap = y > p.y - p.bh - 6 && y - bh < p.y + 6;
          if (horizOverlap && vertOverlap) {
            y = p.y - p.bh - 8;
            collided = true;
          }
        }
        if (!collided) break;
      }

      // Final horizontal clamp after all push/de-overlap adjustments
      x = THREE.MathUtils.clamp(x, minLeft + halfW, maxRight - halfW);

      // Keep out of top-right timer/mute/pause controls after any de-overlap pushes
      if (x + halfW > viewportW - 220 && y - bh < 62) {
        const pushedDownY = 64 + bh;
        if (pushedDownY <= maxBottom) {
          y = pushedDownY;
        } else {
          el.classList.add('hidden');
          continue;
        }
      }

      // Final safe-zone & non-overlap verification
      const inBounds =
        x - halfW >= minLeft &&
        x + halfW <= maxRight &&
        y - bh >= minTop &&
        y <= maxBottom;
      const inTopLeftHud = x - halfW < 130 && y - bh < 96;
      const inTopRightHud = x + halfW > viewportW - 220 && y - bh < 62;
      const inBottomRightBtns = x + halfW > viewportW - 180 && y > viewportH - 220;
      const overlapsPlaced = placed.some(
        (p) => Math.abs(x - p.x) < (halfW + p.halfW + 10) && y > p.y - p.bh - 6 && y - bh < p.y + 6
      );

      if (!inBounds || inTopLeftHud || inTopRightHud || inBottomRightBtns || overlapsPlaced) {
        el.classList.add('hidden');
        continue;
      }

      el.style.left = `${Math.round(x)}px`;
      el.style.top = `${Math.round(y)}px`;

      // Verify actual rendered rect against safe horizontal margins and top-right controls
      const finalRect = el.getBoundingClientRect();
      if (finalRect.left < 16) {
        x += 18 - finalRect.left;
        el.style.left = `${Math.round(x)}px`;
      } else if (finalRect.right > viewportW - 16) {
        x -= finalRect.right - (viewportW - 18);
        el.style.left = `${Math.round(x)}px`;
      }
      const checkRect = el.getBoundingClientRect();
      if (checkRect.right > viewportW - 220 && checkRect.top < 62) {
        const pushedY = 64 + checkRect.height;
        if (pushedY <= maxBottom) {
          y = pushedY;
          el.style.top = `${Math.round(y)}px`;
        } else {
          el.classList.add('hidden');
          continue;
        }
      }

      placed.push({ x, y, halfW, bh });
    }
  }
}
