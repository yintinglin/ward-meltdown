/**
 * Avatar FBX loader with custom LoadingManager (.tga -> .jpg/.png),
 * SkeletonUtils cloning, Bip01 bone dictionary, 3D role accessories,
 * and crisp procedural CanvasTextures for the hospital ward.
 */

import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const AVATAR_KEYS = ['attending', 'resident', 'junior', 'exec_m', 'exec_f', 'patient_m', 'patient_f'];

const TARGET_HEIGHTS = {
  attending: 1.76,
  resident: 1.73,
  junior: 1.70,
  exec_m: 1.74,
  exec_f: 1.65,
  patient_m: 1.72,
  patient_f: 1.64
};

// 1x1 neutral transparent PNG data URI to satisfy specular/unused .tga requests with 0 network 404s
const TINY_NEUTRAL_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function createAvatarLoadingManager(key) {
  const manager = new THREE.LoadingManager();
  const basePath = `./assets/avatars/${key}/`;
  manager.setURLModifier((url) => {
    const lower = url.toLowerCase();
    if (lower.endsWith('.tga') || lower.includes('.tga?')) {
      if (lower.includes('body_color')) return `${basePath}body_color.jpg`;
      if (lower.includes('head_color')) return `${basePath}head_color.jpg`;
      if (lower.includes('opacity')) return `${basePath}opacity.png`;
      if (lower.includes('body_normal')) return `${basePath}body_normal.jpg`;
      if (lower.includes('head_normal')) return `${basePath}head_normal.jpg`;
      return TINY_NEUTRAL_PNG;
    }
    return url;
  });
  return manager;
}

function upgradeCharacterMaterials(root) {
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const oldMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const newMats = oldMats.map((m) => {
      if (!m) return new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.72, metalness: 0.04 });

      const map = m.map || null;
      if (map) map.colorSpace = THREE.SRGBColorSpace;
      const normalMap = m.normalMap || null;
      const alphaMap = m.alphaMap || null;

      const matName = (m.name || '').toLowerCase();
      const meshName = (obj.name || '').toLowerCase();
      const isHairOrAlpha =
        !!alphaMap ||
        matName.includes('hair') ||
        matName.includes('opacity') ||
        meshName.includes('hair');

      return new THREE.MeshStandardMaterial({
        name: m.name,
        color: map ? new THREE.Color(0xffffff) : (m.color ? m.color.clone() : new THREE.Color(0xdddddd)),
        map,
        normalMap,
        alphaMap,
        roughness: 0.72,
        metalness: 0.04,
        alphaTest: isHairOrAlpha ? 0.35 : 0,
        side: isHairOrAlpha ? THREE.DoubleSide : THREE.FrontSide
      });
    });

    obj.material = Array.isArray(obj.material) ? newMats : newMats[0];
  });
}

function normalizeModelTransform(fbx, targetHeight) {
  fbx.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(fbx);
  const size = new THREE.Vector3();
  box.getSize(size);

  const rawHeight = Math.max(0.01, size.y);
  const scale = targetHeight / rawHeight;
  fbx.scale.multiplyScalar(scale);
  fbx.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(fbx);
  const center = new THREE.Vector3();
  scaledBox.getCenter(center);

  // Align feet to y = 0 and center X/Z
  fbx.position.x -= center.x;
  fbx.position.z -= center.z;
  fbx.position.y -= scaledBox.min.y;
  fbx.updateMatrixWorld(true);
}

function buildFallbackAvatar(key) {
  const group = new THREE.Group();
  const h = TARGET_HEIGHTS[key] || 1.72;
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.7 });
  const clothColors = {
    attending: 0xf8fafc,
    resident: 0x38bdf8,
    junior: 0x60a5fa,
    exec_m: 0x1e293b,
    exec_f: 0x334155,
    patient_m: 0x86efac,
    patient_f: 0xfda4af
  };
  const bodyMat = new THREE.MeshStandardMaterial({
    color: clothColors[key] || 0x94a3b8,
    roughness: 0.75
  });

  const pelvis = new THREE.Bone();
  pelvis.name = 'Bip01 Pelvis';
  pelvis.position.set(0, h * 0.52, 0);

  const spine = new THREE.Bone();
  spine.name = 'Bip01 Spine';
  spine.position.set(0, h * 0.12, 0);
  pelvis.add(spine);

  const neck = new THREE.Bone();
  neck.name = 'Bip01 Neck';
  neck.position.set(0, h * 0.24, 0);
  spine.add(neck);

  const head = new THREE.Bone();
  head.name = 'Bip01 Head';
  head.position.set(0, h * 0.08, 0);
  neck.add(head);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, h * 0.34, 0.22), bodyMat);
  torso.position.y = h * 0.1;
  torso.castShadow = true;
  spine.add(torso);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 14), skinMat);
  headMesh.position.y = 0.07;
  headMesh.castShadow = true;
  head.add(headMesh);

  const lLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, h * 0.48, 10), bodyMat);
  lLeg.position.set(-0.1, -h * 0.26, 0);
  lLeg.castShadow = true;
  pelvis.add(lLeg);

  const rLeg = lLeg.clone();
  rLeg.position.x = 0.1;
  pelvis.add(rLeg);

  group.add(pelvis);
  return group;
}

export function extractBip01Bones(root) {
  const byName = new Map();
  root.traverse((obj) => {
    if (obj.isBone || obj.type === 'Bone') {
      byName.set(obj.name.toLowerCase(), obj);
    }
  });

  const find = (...candidates) => {
    for (const c of candidates) {
      const exact = byName.get(c.toLowerCase());
      if (exact) return exact;
    }
    for (const [k, v] of byName.entries()) {
      for (const c of candidates) {
        if (k.includes(c.toLowerCase())) return v;
      }
    }
    return null;
  };

  return {
    pelvis: find('Bip01 Pelvis', 'Bip01_Pelvis', 'Pelvis'),
    spine: find('Bip01 Spine', 'Bip01_Spine'),
    spine1: find('Bip01 Spine1', 'Bip01_Spine1', 'Bip01 Spine2'),
    neck: find('Bip01 Neck', 'Bip01_Neck', 'Neck'),
    head: find('Bip01 Head', 'Bip01_Head', 'Head'),
    lUpperArm: find('Bip01 L UpperArm', 'Bip01_L_UpperArm'),
    lForearm: find('Bip01 L Forearm', 'Bip01_L_Forearm'),
    rUpperArm: find('Bip01 R UpperArm', 'Bip01_R_UpperArm'),
    rForearm: find('Bip01 R Forearm', 'Bip01_R_Forearm'),
    lThigh: find('Bip01 L Thigh', 'Bip01_L_Thigh'),
    lCalf: find('Bip01 L Calf', 'Bip01_L_Calf'),
    rThigh: find('Bip01 R Thigh', 'Bip01_R_Thigh'),
    rCalf: find('Bip01 R Calf', 'Bip01_R_Calf'),
    rHand: find('Bip01 R Hand', 'Bip01_R_Hand')
  };
}

function getInverseAnchorScale(anchor) {
  if (!anchor) return 1;
  anchor.updateMatrixWorld(true);
  const ws = new THREE.Vector3();
  anchor.getWorldScale(ws);
  return ws.x > 0.0001 ? 1 / ws.x : 1;
}

const _patternTexCache = new Map();

function getPatternedOverlayTex(pattern, tintHex) {
  if (!pattern || pattern === 'solid') return null;
  const cacheKey = `${pattern}_${tintHex}`;
  if (_patternTexCache.has(cacheKey)) return _patternTexCache.get(cacheKey);

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);

  const c = new THREE.Color(tintHex);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);

  if (pattern === 'striped') {
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.85)`;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
    for (let x = 0; x < 128; x += 16) {
      ctx.fillRect(x, 0, 6, 128);
    }
  } else if (pattern === 'cardigan') {
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.92)`;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 128; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 128);
      ctx.stroke();
    }
  } else if (pattern === 'scrubs') {
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.9)`;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (let y = 0; y < 128; y += 8) {
      ctx.fillRect(0, y, 128, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  _patternTexCache.set(cacheKey, tex);
  return tex;
}

function applyVariantMaterials(root, key, variant) {
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const meshName = (obj.name || '').toLowerCase();
    const oldMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const cloned = oldMats.map((m) => {
      if (!m) return m;
      const nm = m.clone();
      const matName = (nm.name || '').toLowerCase();
      const isHeadOrHair =
        matName.includes('head') ||
        matName.includes('hair') ||
        matName.includes('skin') ||
        matName.includes('face') ||
        matName.includes('eye') ||
        meshName.includes('head') ||
        meshName.includes('hair');

      if (!isHeadOrHair && variant) {
        if (variant.tint !== undefined) {
          nm.color.setHex(variant.tint);
        }
        if (variant.pattern && variant.pattern !== 'solid') {
          const patTex = getPatternedOverlayTex(variant.pattern, variant.tint ?? 0xffffff);
          if (patTex && !nm.map) {
            nm.map = patTex;
          }
        }
      }
      return nm;
    });
    obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
  });
}

function buildGlasses(s) {
  const g = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.7 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.35, roughness: 0.1 });

  const lRim = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.032, 0.008), frameMat);
  lRim.position.set(-0.032, 0.085, 0.105);
  const rRim = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.032, 0.008), frameMat);
  rRim.position.set(0.032, 0.085, 0.105);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.008, 0.008), frameMat);
  bridge.position.set(0, 0.09, 0.105);
  const lLens = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.024), lensMat);
  lLens.position.set(-0.032, 0.085, 0.11);
  const rLens = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.024), lensMat);
  rLens.position.set(0.032, 0.085, 0.11);

  g.add(lRim, rRim, bridge, lLens, rLens);
  g.scale.setScalar(s);
  return g;
}

function buildSurgicalMask(s) {
  const g = new THREE.Group();
  const maskMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.75 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });

  const pad = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.06, 0.025), maskMat);
  pad.position.set(0, 0.035, 0.096);
  const lStrap = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.006, 0.11), strapMat);
  lStrap.position.set(-0.055, 0.042, 0.045);
  const rStrap = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.006, 0.11), strapMat);
  rStrap.position.set(0.055, 0.042, 0.045);

  g.add(pad, lStrap, rStrap);
  g.scale.setScalar(s);
  return g;
}

function buildLanyard(s, strapColor = 0x0284c7, badgeColor = 0xffffff) {
  const badgeGroup = new THREE.Group();
  const strapMat = new THREE.MeshStandardMaterial({ color: strapColor, roughness: 0.5 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.7 });
  const cardMat = new THREE.MeshStandardMaterial({ color: badgeColor, roughness: 0.4 });

  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.0085, 6, 18, Math.PI * 1.45), strapMat);
  strap.rotation.x = Math.PI * 0.42;
  strap.rotation.z = -Math.PI * 0.22;
  strap.position.set(0, -0.025, 0.015);
  badgeGroup.add(strap);

  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.018, 0.012), goldMat);
  clip.position.set(0, -0.14, 0.112);
  badgeGroup.add(clip);

  const card = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.09, 0.006), cardMat);
  card.position.set(0, -0.195, 0.116);
  badgeGroup.add(card);

  badgeGroup.scale.setScalar(s);
  return badgeGroup;
}

function buildSmartphone(s) {
  const phoneGroup = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.078, 0.145, 0.012),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
  );
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.066, 0.125),
    new THREE.MeshStandardMaterial({ color: 0x60a5fa, emissive: 0x2563eb, emissiveIntensity: 0.75, roughness: 0.2 })
  );
  screen.position.z = 0.007;
  phoneGroup.add(body, screen);
  phoneGroup.scale.setScalar(s);
  phoneGroup.position.set(0.025 * s, 0.045 * s, 0.035 * s);
  return phoneGroup;
}

function buildClipboard(s) {
  const cb = new THREE.Group();
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.30, 0.012),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 })
  );
  const paper = new THREE.Mesh(
    new THREE.BoxGeometry(0.19, 0.25, 0.005),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 })
  );
  paper.position.set(0, -0.01, 0.008);
  const clip = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.028, 0.018),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.8, roughness: 0.25 })
  );
  clip.position.set(0, 0.135, 0.012);
  const kpiMark = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.018, 0.003),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 })
  );
  kpiMark.position.set(-0.01, 0.05, 0.012);

  cb.add(board, paper, clip, kpiMark);
  cb.scale.setScalar(s);
  cb.rotation.x = -Math.PI * 0.22;
  cb.position.set(0.03 * s, 0.04 * s, 0.09 * s);
  return cb;
}

function attachAttendingLongCoat(group, bones) {
  // Tailored knee-length white coat skirt (長白袍) + dark lower dress pants
  // attached directly to the upright character root group (NOT rotated Bip01 Pelvis)
  const coatGroup = new THREE.Group();
  const whiteCoatMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.62,
    metalness: 0.03,
    side: THREE.DoubleSide
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.68
  });

  // Wrap-around knee-length lower coat skirt hanging vertically from waist (~y=0.98) to knee (~y=0.52)
  const skirtGeo = new THREE.CylinderGeometry(0.18, 0.215, 0.46, 20, 1, true, Math.PI * 0.16, Math.PI * 1.68);
  const skirt = new THREE.Mesh(skirtGeo, whiteCoatMat);
  skirt.position.set(0, 0.75, -0.01);
  skirt.castShadow = true;
  coatGroup.add(skirt);

  // Back belt tab (classic attending white coat detail visible from behind)
  const beltTab = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.036, 0.016), trimMat);
  beltTab.position.set(0, 0.95, -0.178);
  coatGroup.add(beltTab);

  // Two side pockets on coat skirt
  const pocketGeo = new THREE.BoxGeometry(0.018, 0.11, 0.10);
  const lPocket = new THREE.Mesh(pocketGeo, trimMat);
  lPocket.position.set(-0.19, 0.80, 0.02);
  const rPocket = new THREE.Mesh(pocketGeo, trimMat);
  rPocket.position.set(0.19, 0.80, 0.02);
  coatGroup.add(lPocket, rPocket);

  // Dark navy trousers below the knee hem (~y=0.10..0.54)
  const pantMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 });
  const legGeo = new THREE.CylinderGeometry(0.068, 0.054, 0.44, 12);
  const lLeg = new THREE.Mesh(legGeo, pantMat);
  lLeg.position.set(-0.095, 0.32, 0);
  lLeg.castShadow = true;
  const rLeg = new THREE.Mesh(legGeo, pantMat);
  rLeg.position.set(0.095, 0.32, 0);
  rLeg.castShadow = true;
  coatGroup.add(lLeg, rLeg);

  group.add(coatGroup);

  // Crisp ID badge on upper left coat chest
  const spineAnchor = bones.spine1 || bones.spine;
  if (spineAnchor) {
    const s = getInverseAnchorScale(spineAnchor);
    const badge = new THREE.Group();
    const card = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.075, 0.008),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })
    );
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.018, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4 })
    );
    stripe.position.y = 0.026;
    badge.add(card, stripe);
    badge.scale.setScalar(s);
    badge.position.set(-0.085 * s, 0.14 * s, 0.125 * s);
    spineAnchor.add(badge);
  }
}

function attachRoleAccessories(group, bones, key, roleId, variant = null) {
  const neckAnchor = bones.neck || bones.spine1 || group;
  const headAnchor = bones.head || neckAnchor;
  const handAnchor = bones.rHand || bones.rForearm || null;

  if (key === 'attending') {
    attachAttendingLongCoat(group, bones);

    const ns = getInverseAnchorScale(neckAnchor);
    // Prominent 3D stethoscope draped around collar/neck (visible from behind & side)
    const steth = new THREE.Group();
    const tubeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.2 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.88 });

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.015, 8, 22, Math.PI * 1.65), tubeMat);
    collar.rotation.x = Math.PI * 0.45;
    collar.rotation.z = -Math.PI * 0.32;
    collar.position.set(0, -0.015, 0.015);
    steth.add(collar);

    const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 8), tubeMat);
    drop.position.set(0.045, -0.105, 0.118);
    steth.add(drop);

    const chestpiece = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.016, 14), metalMat);
    chestpiece.rotation.x = Math.PI * 0.5;
    chestpiece.position.set(0.045, -0.195, 0.124);
    steth.add(chestpiece);

    steth.scale.setScalar(ns);
    neckAnchor.add(steth);

    // Sleek glasses on attending physician
    const hs = getInverseAnchorScale(headAnchor);
    headAnchor.add(buildGlasses(hs));
  }

  if (key === 'resident' || key === 'junior') {
    const ns = getInverseAnchorScale(neckAnchor);
    neckAnchor.add(buildLanyard(ns, key === 'resident' ? 0x0d9488 : 0x3b82f6, 0xf8fafc));

    const hs = getInverseAnchorScale(headAnchor);
    headAnchor.add(buildSurgicalMask(hs));

    if (key === 'junior' && handAnchor) {
      const has = getInverseAnchorScale(handAnchor);
      handAnchor.add(buildSmartphone(has));
    }
  }

  if (key === 'exec_m' || key === 'exec_f') {
    const ns = getInverseAnchorScale(neckAnchor);
    neckAnchor.add(buildLanyard(ns, 0x0284c7, 0xffffff));

    const hs = getInverseAnchorScale(headAnchor);
    headAnchor.add(buildGlasses(hs));

    if (handAnchor) {
      const has = getInverseAnchorScale(handAnchor);
      handAnchor.add(buildClipboard(has));
    }
  }

  if (key === 'patient_m' || key === 'patient_f') {
    const wristAnchor = bones.rForearm || handAnchor;
    if (wristAnchor) {
      const s = getInverseAnchorScale(wristAnchor);
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.042, 0.009, 6, 14),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4 })
      );
      band.rotation.x = Math.PI / 2;
      band.scale.setScalar(s);
      wristAnchor.add(band);
    }

    if (variant?.hasMask) {
      const hs = getInverseAnchorScale(headAnchor);
      headAnchor.add(buildSurgicalMask(hs));
    }
    if ((variant?.hasPhone || roleId === 'chatty_patient' || roleId === 'rude_patient') && handAnchor) {
      const has = getInverseAnchorScale(handAnchor);
      handAnchor.add(buildSmartphone(has));
    }
  }
}

let cachedTemplates = null;

export async function loadAllAvatars(onProgress) {
  if (cachedTemplates) return cachedTemplates;
  const templates = {};
  let loadedCount = 0;

  for (const key of AVATAR_KEYS) {
    const manager = createAvatarLoadingManager(key);
    const loader = new FBXLoader(manager);
    const url = `./assets/avatars/${key}/model.fbx`;

    try {
      const fbx = await new Promise((resolve, reject) => {
        loader.load(url, resolve, undefined, reject);
      });
      upgradeCharacterMaterials(fbx);
      normalizeModelTransform(fbx, TARGET_HEIGHTS[key] || 1.72);
      templates[key] = {
        fbx,
        height: TARGET_HEIGHTS[key] || 1.72,
        isFallback: false
      };
    } catch (err) {
      console.warn(`FBX load failed for ${key}, using fallback:`, err);
      const fallback = buildFallbackAvatar(key);
      templates[key] = {
        fbx: fallback,
        height: TARGET_HEIGHTS[key] || 1.72,
        isFallback: true
      };
    }

    loadedCount++;
    if (onProgress) {
      onProgress(loadedCount / AVATAR_KEYS.length, key);
    }
  }

  cachedTemplates = templates;
  return templates;
}

export function cloneAvatar(key, roleId = key, variant = null) {
  const tpl = cachedTemplates?.[key] || cachedTemplates?.attending;
  const root = tpl ? SkeletonUtils.clone(tpl.fbx) : buildFallbackAvatar(key);
  applyVariantMaterials(root, key, variant);

  const group = new THREE.Group();
  group.add(root);

  const bones = extractBip01Bones(root);
  attachRoleAccessories(group, bones, key, roleId, variant);

  const setTint = (hexColor, intensity = 0.25) => {
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m.emissive) {
          m.emissive.setHex(hexColor);
          m.emissiveIntensity = intensity;
        }
      });
    });
  };

  return {
    group,
    root,
    bones,
    height: tpl ? tpl.height : 1.72,
    setTint
  };
}

// ============================================================================
// Procedural CanvasTexture Generators
// ============================================================================

export function createTerrazzoFloorTex() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Warm cream-white polished tile
  ctx.fillStyle = '#efe9df';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle terrazzo stone flecks
  const fleckColors = ['#ddd4c6', '#c8beb0', '#f7f3ec', '#d6cbb8', '#b8c4cf'];
  for (let i = 0; i < 480; i++) {
    ctx.fillStyle = fleckColors[i % fleckColors.length];
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 0.8 + Math.random() * 2.1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Visible subtle tile grout lines
  ctx.strokeStyle = 'rgba(138, 128, 114, 0.42)';
  ctx.lineWidth = 3;
  for (let g = 0; g <= 512; g += 128) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(512, g);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWoodFloorTex(repeatX = 4, repeatY = 3) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#a47148';
  ctx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  const tones = ['#9c6644', '#b07d52', '#8f5d38', '#a67249', '#b8865b'];
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const offset = (row % 2) * 128;
    for (let x = -128; x < 512; x += 256) {
      const tone = tones[(row * 3 + Math.abs(x)) % tones.length];
      ctx.fillStyle = tone;
      ctx.fillRect(x, y, 254, plankH - 3);

      // Subtle wood grain streaks
      ctx.strokeStyle = 'rgba(68, 38, 16, 0.16)';
      ctx.lineWidth = 1.5;
      for (let g = 8; g < plankH - 6; g += 11) {
        ctx.beginPath();
        ctx.moveTo(x + 4, y + g);
        ctx.bezierCurveTo(x + 80, y + g + 2, x + 170, y + g - 2, x + 250, y + g);
        ctx.stroke();
      }
      // Plank end seam
      ctx.fillStyle = '#5c3a21';
      ctx.fillRect(x + offset + 252, y, 3, plankH);
    }
    // Horizontal plank seam
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(0, y + plankH - 3, 512, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWoodSlatsTex() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Rich warm walnut base
  ctx.fillStyle = '#5c3a21';
  ctx.fillRect(0, 0, 512, 512);

  const slatTones = ['#6e4627', '#5e3b20', '#7a4f2d', '#644023'];
  for (let i = 0; i < 16; i++) {
    const x = i * 32;
    ctx.fillStyle = slatTones[i % slatTones.length];
    ctx.fillRect(x, 0, 26, 512);
    // Highlight edge
    ctx.fillStyle = 'rgba(255, 224, 189, 0.14)';
    ctx.fillRect(x, 0, 3, 512);
    // Deep shadow groove
    ctx.fillStyle = '#2d180a';
    ctx.fillRect(x + 26, 0, 6, 512);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWindowViewTex() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // Warm daylight sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, 210);
  sky.addColorStop(0, '#7cc4ec');
  sky.addColorStop(0.55, '#bfe3f7');
  sky.addColorStop(1, '#eaf6e9');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 256);

  // Soft warm sunlight glow from upper right
  const sunGlow = ctx.createRadialGradient(420, 42, 10, 420, 42, 190);
  sunGlow.addColorStop(0, 'rgba(255, 250, 224, 0.72)');
  sunGlow.addColorStop(1, 'rgba(255, 250, 224, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, 512, 256);

  // Distant soft-focus treeline silhouette
  ctx.fillStyle = '#5f8f66';
  for (let x = -20; x < 540; x += 36) {
    ctx.beginPath();
    ctx.arc(x + 18, 178 + Math.sin(x * 0.05) * 14, 34, 0, Math.PI * 2);
    ctx.fill();
  }

  // Midground lush green tree canopies
  for (let x = -15; x < 530; x += 42) {
    const cy = 192 + (x % 3) * 8;
    const rad = 38 + (x % 5) * 4;
    const grad = ctx.createRadialGradient(x + 14, cy - 14, 4, x + 18, cy, rad);
    grad.addColorStop(0, '#6db356');
    grad.addColorStop(0.55, '#3b7d3c');
    grad.addColorStop(1, '#235329');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x + 18, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sunlit foliage leaf clusters & foreground depth
  for (let i = 0; i < 42; i++) {
    const lx = (i * 47) % 520;
    const ly = 160 + ((i * 29) % 75);
    const lr = 12 + (i % 4) * 5;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(154, 214, 102, 0.55)' : 'rgba(42, 92, 46, 0.65)';
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#1e4624';
  ctx.fillRect(0, 224, 512, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWallSignTex(title, subtitle = '', bgColor = '#1e3a5f') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 256, subtitle ? 50 : 64);

  if (subtitle) {
    ctx.fillStyle = '#bae6fd';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(subtitle, 256, 94);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function drawEcgFrame(ctx, phase = 0) {
  const w = 256;
  const h = 192;
  ctx.fillStyle = '#06131f';
  ctx.fillRect(0, 0, w, h);

  // Subtle medical monitor grid
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 24) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
  }
  for (let y = 0; y < h; y += 24) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }

  // Live scrolling green ECG P-QRS-T waveform
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const cycle = 90;
  for (let x = 0; x <= w; x += 2) {
    const t = ((x + phase * 90) % cycle) / cycle;
    let y = 98;
    if (t > 0.14 && t < 0.22) {
      y -= Math.sin(((t - 0.14) / 0.08) * Math.PI) * 9; // P wave
    } else if (t >= 0.28 && t < 0.32) {
      y += ((t - 0.28) / 0.04) * 12; // Q dip
    } else if (t >= 0.32 && t < 0.37) {
      y += 12 - ((t - 0.32) / 0.05) * 70; // R spike
    } else if (t >= 0.37 && t < 0.42) {
      y -= 58 - ((t - 0.37) / 0.05) * 86; // S dip
    } else if (t >= 0.42 && t < 0.46) {
      y += 28 - ((t - 0.42) / 0.04) * 28; // return to baseline
    } else if (t >= 0.56 && t < 0.70) {
      y -= Math.sin(((t - 0.56) / 0.14) * Math.PI) * 14; // T wave
    }
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Moving sweep cursor
  const sweepX = (phase * 90) % w;
  ctx.fillStyle = 'rgba(6, 19, 31, 0.78)';
  ctx.fillRect(sweepX, 38, 12, 118);

  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('HR 88', 14, 30);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 18px monospace';
  ctx.fillText('SpO2 99%', 136, 30);

  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('BP 126/78', 14, 174);
}

export function createEcgTex() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  drawEcgFrame(ctx, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { canvas, ctx, phase: 0 };
  return tex;
}

export function updateEcgTex(tex, deltaPhase = 0.16) {
  if (!tex || !tex.userData?.ctx) return;
  tex.userData.phase = (tex.userData.phase + deltaPhase) % 100;
  drawEcgFrame(tex.userData.ctx, tex.userData.phase);
  tex.needsUpdate = true;
}

export function createWhiteboardTex() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 248);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('8F 病房晨會個案討論 Morning Conf.', 24, 44);

  ctx.fillStyle = '#dc2626';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('8F01: Fever + Cough -> R/O Pneumonia', 24, 88);

  ctx.fillStyle = '#2563eb';
  ctx.fillText('8F03: AKI (Cr 2.4) -> Hold NSAID!!', 24, 124);

  ctx.fillStyle = '#0f172a';
  ctx.font = '16px sans-serif';
  ctx.fillText('• KPI 報表週五前交給主任', 24, 170);
  ctx.fillText('• 評鑑倒數 14 天 (記得微笑)', 24, 200);

  // Arrow diagram
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(390, 95);
  ctx.lineTo(465, 130);
  ctx.stroke();
  ctx.strokeRect(365, 155, 115, 58);
  ctx.fillStyle = '#dc2626';
  ctx.fillText('TODAY: NO!', 375, 190);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWardStatusBoardTex() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 320);

  // Aluminum whiteboard frame
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 310);

  // Header bar
  ctx.fillStyle = '#0f4c5c';
  ctx.fillRect(10, 10, 492, 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('8F 內科病房床位動態表', 24, 42);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('VS: 今天不查', 385, 41);

  const rows = [
    ['8F01', '吵單人房', '#ef4444'],
    ['8F02', 'Google大師', '#f59e0b'],
    ['8F03', '抗生素待調', '#2563eb'],
    ['8F04', '健保大戶', '#7c3aed'],
    ['8F05', '家屬找議員', '#dc2626'],
    ['8F06', '準備出院', '#10b981']
  ];

  rows.forEach(([bed, status, color], idx) => {
    const y = 76 + idx * 38;
    ctx.fillStyle = idx % 2 === 0 ? '#f1f5f9' : '#ffffff';
    ctx.fillRect(18, y - 6, 476, 34);

    ctx.fillStyle = color;
    ctx.fillRect(22, y - 2, 76, 26);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(bed, 34, y + 17);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(status, 114, y + 17);

    ctx.fillStyle = '#64748b';
    ctx.font = '14px sans-serif';
    ctx.fillText(idx < 5 ? '待查房' : '辦出院中', 405, y + 16);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBedPlaqueTex(bedCode = '8F01') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0f4c5c';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 88);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(bedCode, 128, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGloveBoxTex(label = '檢診手套') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 0, 256, 36);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('MEDICAL', 14, 25);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(label, 24, 88);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMonitorTex(title = 'HIS 醫囑系統') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 192);
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 0, 256, 30);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText(title, 10, 20);

  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(12, 42, 232, 22);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('待開立 Order: 14 筆  |  健保核刪: 3', 18, 57);

  ctx.fillStyle = '#334155';
  for (let y = 74; y < 170; y += 24) {
    ctx.fillRect(12, y, 232, 18);
  }
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '11px monospace';
  ctx.fillText('CBC/DC   STAT   [Pending]', 18, 87);
  ctx.fillText('CXR PA   STAT   [Done]', 18, 111);
  ctx.fillText('Biochem  QD     [Pending]', 18, 135);
  ctx.fillText('Consult  GI     [Waiting]', 18, 159);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createHarrisonCoverTex() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 340;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 0, 256, 340);

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 228, 312);

  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 26px serif';
  ctx.fillText("HARRISON'S", 32, 90);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('PRINCIPLES OF', 32, 130);
  ctx.fillText('INTERNAL MEDICINE', 32, 156);

  ctx.fillStyle = '#93c5fd';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('21st Edition', 32, 270);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTex() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.58)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.28)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
