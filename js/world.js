/**
 * Builds the 26m x 20m Taiwan Internal Medicine Ward with 4 connected zones,
 * 60+ dynamic Rapier3D props, interactive context stations, raising beds,
 * and ceiling sprinkler heads.
 */

import * as THREE from 'three';
import { WARD_BOUNDS } from './config.js';
import {
  createTerrazzoFloorTex,
  createWoodFloorTex,
  createWoodSlatsTex,
  createWindowViewTex,
  createEcgTex,
  updateEcgTex,
  createWhiteboardTex,
  createWardStatusBoardTex,
  createBedPlaqueTex,
  createGloveBoxTex,
  createMonitorTex,
  createHarrisonCoverTex,
  createWallSignTex,
  createContactShadowTex
} from './assets.js';

export function buildWardWorld(scene, RAPIER, world, quality = 'high') {
  const props = [];
  const interactables = [];
  const beds = [];
  const sprinklers = [];
  const lights = [];
  const cameraOccluders = [];
  const solidObstacles = [];
  const dynamicObstacles = [];

  function addSolidObstacle(id, kind, minX, maxX, minZ, maxZ) {
    const obs = { id, kind, minX, maxX, minZ, maxZ, _inactive: false };
    solidObstacles.push(obs);
    return obs;
  }

  function addStaticBoxObstacle(id, kind, w, d, x, z) {
    return addSolidObstacle(id, kind, x - w * 0.5, x + w * 0.5, z - d * 0.5, z + d * 0.5);
  }

  function addDynamicObstacle(prop, kind, halfX, halfZ, halfY = 0.4, idOverride = null) {
    const x = prop.mesh.position.x;
    const z = prop.mesh.position.z;
    const obs = addSolidObstacle(
      idOverride || prop.id,
      kind,
      x - halfX,
      x + halfX,
      z - halfZ,
      z + halfZ
    );
    dynamicObstacles.push({ obs, prop, halfX, halfY, halfZ });
    return obs;
  }

  function resolveCircleCollision(pos, radius = 0.38) {
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (let i = 0; i < solidObstacles.length; i++) {
        const o = solidObstacles[i];
        if (o._inactive) continue;
        const eMinX = o.minX - radius;
        const eMaxX = o.maxX + radius;
        const eMinZ = o.minZ - radius;
        const eMaxZ = o.maxZ + radius;
        if (pos.x > eMinX && pos.x < eMaxX && pos.z > eMinZ && pos.z < eMaxZ) {
          const penLeft = pos.x - eMinX;
          const penRight = eMaxX - pos.x;
          const penTop = pos.z - eMinZ;
          const penBottom = eMaxZ - pos.z;
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) pos.x = eMinX;
          else if (minPen === penRight) pos.x = eMaxX;
          else if (minPen === penTop) pos.z = eMinZ;
          else pos.z = eMaxZ;
          moved = true;
        }
      }
      if (!moved) break;
    }
    return pos;
  }

  const shadowMapSize = quality === 'low' ? 1024 : 2048;

  // Textures
  const floorTex = createTerrazzoFloorTex();
  const woodFloorTex = createWoodFloorTex(4, 3);
  const woodTex = createWoodSlatsTex();
  const windowTex = createWindowViewTex();
  const ecgTex = createEcgTex();
  const wbTex = createWhiteboardTex();
  const wardStatusTex = createWardStatusBoardTex();
  const gloveTex = createGloveBoxTex('檢診手套');
  const wipeTex = createGloveBoxTex('酒精棉片');
  const monitorTex = createMonitorTex('HIS 醫囑系統');
  const harrisonTex = createHarrisonCoverTex();
  const contactShadowTex = createContactShadowTex();

  // Shared contact shadow geometry & material (y = 0.01, depthWrite: false)
  const contactShadowGeo = new THREE.PlaneGeometry(1, 1);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false
  });
  const dynamicShadows = [];
  function addContactShadow(x, z, sx, sz, followProp = null) {
    const sMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
    sMesh.rotation.x = -Math.PI / 2;
    sMesh.position.set(x, 0.01, z);
    sMesh.scale.set(sx, sz, 1);
    scene.add(sMesh);
    if (followProp) {
      dynamicShadows.push({ mesh: sMesh, prop: followProp });
    }
    return sMesh;
  }

  // Shared materials
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xf3efe8, roughness: 0.85 });
  const wainscotMat = new THREE.MeshStandardMaterial({ color: 0x3b6475, roughness: 0.72 });
  const baseboardMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
  const accentWallMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0xf6f4ef, roughness: 0.9 });
  const marbleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.05 });
  const counterBaseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6, metalness: 0.1 });
  const woodTrimMat = new THREE.MeshStandardMaterial({ color: 0x7a4f2d, roughness: 0.55 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.75 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.6 });

  // --------------------------------------------------------------------------
  // 1. Lighting
  // --------------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(0xf8fafc, 0x94a3b8, 0.65);
  hemi.position.set(0, 3.6, 0);
  scene.add(hemi);
  lights.push(hemi);

  const sun = new THREE.DirectionalLight(0xfff5e4, 1.35);
  sun.position.set(10, 14, -8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 42;
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 14;
  sun.shadow.camera.bottom = -14;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  lights.push(sun);

  const fillLight = new THREE.PointLight(0xfff2dc, 0.55, 22, 1.5);
  fillLight.position.set(3, 3.2, 0);
  scene.add(fillLight);
  lights.push(fillLight);

  // --------------------------------------------------------------------------
  // 2. Floor, Ceiling & Perimeter Walls (Static Rapier Colliders)
  // --------------------------------------------------------------------------
  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(26, 20),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78, metalness: 0.04 })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  // Warm oak wood-plank flooring overlays for Conference & Ward bays
  const woodFloorMat = new THREE.MeshStandardMaterial({ map: woodFloorTex, roughness: 0.55, metalness: 0.02 });
  [
    { w: 7.5, d: 6.6, x: -9.25, z: -6.7 },
    { w: 10.5, d: 6.8, x: 7.75, z: -6.6 },
    { w: 10.5, d: 6.8, x: 7.75, z: 6.6 }
  ].forEach((zone) => {
    const zFloor = new THREE.Mesh(new THREE.PlaneGeometry(zone.w, zone.d), woodFloorMat);
    zFloor.rotation.x = -Math.PI / 2;
    zFloor.position.set(zone.x, 0.004, zone.z);
    zFloor.receiveShadow = true;
    scene.add(zFloor);
  });

  // Static floor collider
  const floorBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.25, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(14, 0.25, 11).setFriction(0.8).setRestitution(0.15), floorBody);

  // Ceiling (semi-transparent/high or standard)
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(26, 20), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = WARD_BOUNDS.height;
  scene.add(ceiling);

  // Ceiling LED panels + Sprinklers
  const panelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.75
  });
  for (let x = -9; x <= 9; x += 6) {
    for (let z = -6; z <= 6; z += 6) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.7), panelMat);
      panel.position.set(x, WARD_BOUNDS.height - 0.03, z);
      scene.add(panel);

      // Sprinkler head
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.1, 10), metalMat);
      sp.position.set(x + 1.5, WARD_BOUNDS.height - 0.05, z + 1.5);
      scene.add(sp);
      sprinklers.push({ mesh: sp, pos: sp.position.clone() });
    }
  }

  function addStaticBox(w, h, d, x, y, z, mat = wallMat, castShadow = true, isOccluder = true) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
    if (isOccluder) {
      cameraOccluders.push(mesh);
    }

    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setFriction(0.6), body);
    return { mesh, body };
  }

  // Outer perimeter walls
  addStaticBox(26.4, 3.6, 0.3, 0, 1.8, -10.15, wallMat); // North
  addStaticBox(26.4, 3.6, 0.3, 0, 1.8, 10.15, wallMat);  // South
  addStaticBox(0.3, 3.6, 20.4, -13.15, 1.8, 0, accentWallMat); // West (Walnut slats feature wall)
  addStaticBox(0.3, 3.6, 20.4, 13.15, 1.8, 0, wallMat); // East
  addStaticBoxObstacle('wall_north', 'wall', 26.4, 0.3, 0, -10.15);
  addStaticBoxObstacle('wall_south', 'wall', 26.4, 0.3, 0, 10.15);
  addStaticBoxObstacle('wall_west', 'wall', 0.3, 20.4, -13.15, 0);
  addStaticBoxObstacle('wall_east', 'wall', 0.3, 20.4, 13.15, 0);

  // Slate-blue wainscoting + dark baseboards on perimeter walls
  const addWainscot = (w, d, x, z) => {
    const ws = new THREE.Mesh(new THREE.BoxGeometry(w, 1.0, d), wainscotMat);
    ws.position.set(x, 0.5, z);
    ws.receiveShadow = true;
    scene.add(ws);
    const bb = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d + 0.01), baseboardMat);
    bb.position.set(x, 0.06, z);
    scene.add(bb);
  };
  addWainscot(26.0, 0.04, 0, -9.98);
  addWainscot(26.0, 0.04, 0, 9.98);
  addWainscot(0.04, 20.0, 12.98, 0);

  // Realistic hospital windows with dark aluminum mullions & warm beige roller blinds
  const windowMat = new THREE.MeshBasicMaterial({ map: windowTex });
  const blindMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.85 });
  const addHospitalWindow = (wx, wz, w, h, rotY = 0) => {
    const wg = new THREE.Group();
    wg.position.set(wx, 2.05, wz);
    wg.rotation.y = rotY;

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), windowMat);
    wg.add(glass);

    // Roller blind pulled partway down (top 30%)
    const blind = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, h * 0.28, 0.04), blindMat);
    blind.position.set(0, h * 0.35, 0.03);
    wg.add(blind);

    // Dark aluminum outer frame + mullions
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.08, 0.1), darkMetalMat);
    topBar.position.set(0, h / 2, 0.03);
    const botBar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.09, 0.12), darkMetalMat);
    botBar.position.set(0, -h / 2, 0.03);
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.1), darkMetalMat);
    leftBar.position.set(-w / 2, 0, 0.03);
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.1), darkMetalMat);
    rightBar.position.set(w / 2, 0, 0.03);
    const centerMullion = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, 0.08), darkMetalMat);
    centerMullion.position.set(0, 0, 0.03);
    const horizMullion = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.08), darkMetalMat);
    horizMullion.position.set(0, h * 0.18, 0.03);
    wg.add(topBar, botBar, leftBar, rightBar, centerMullion, horizMullion);

    scene.add(wg);
  };

  for (let wx = -4; wx <= 10; wx += 7) {
    addHospitalWindow(wx, -9.96, 5.2, 1.85, 0);
  }
  for (let wz = -5; wz <= 5; wz += 5) {
    addHospitalWindow(12.96, wz, 4.0, 1.85, -Math.PI / 2);
  }

  // Low partition dividers (keep sightlines open)
  addStaticBox(5.5, 2.8, 0.22, -8.5, 1.4, -3.4, accentWallMat); // Conference room partial divider
  addStaticBox(4.8, 2.6, 0.22, -8.8, 1.3, 3.8, wallMat);        // Pantry partial divider
  addStaticBoxObstacle('divider_conference', 'divider', 5.5, 0.22, -8.5, -3.4);
  addStaticBoxObstacle('divider_pantry', 'divider', 4.8, 0.22, -8.8, 3.8);

  // --------------------------------------------------------------------------
  // 8F Ward Room Half-Partitions (clean low half-walls <= 1.35m total height,
  // NO overhead top-bars, lintels, or high beams!) & Open Privacy Curtains
  // --------------------------------------------------------------------------
  const frostedGlassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.36,
    roughness: 0.25,
    metalness: 0.05
  });

  function addWardPartition(w, d, x, z) {
    // Clean solid half-wall base (1.02m)
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, 1.02, d), wallMat);
    lower.position.set(x, 0.51, z);
    lower.castShadow = true;
    lower.receiveShadow = true;
    scene.add(lower);
    cameraOccluders.push(lower);

    // Wainscoting & dark kickplate on both sides
    const ws = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, 0.86, d + 0.02), wainscotMat);
    ws.position.set(x, 0.43, z);
    ws.receiveShadow = true;
    scene.add(ws);
    const bb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, 0.12, d + 0.03), baseboardMat);
    bb.position.set(x, 0.06, z);
    scene.add(bb);

    // Slim wood sill trim at 1.035m
    const midTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.03, d + 0.03), woodTrimMat);
    midTrim.position.set(x, 1.035, z);
    scene.add(midTrim);

    // Low frameless glass strip (1.05m .. 1.35m, total height strictly <= 1.35m)
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w, 0.30, Math.max(0.04, d * 0.35)), frostedGlassMat);
    glass.position.set(x, 1.20, z);
    scene.add(glass);

    // Static collider for partition
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(x, 0.675, z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, 0.675, d / 2).setFriction(0.6), body);
  }

  // North 8F Ward bay partitions (z = -3.3) with two wide open doorways (3.2m & 3.4m wide)
  addWardPartition(1.7, 0.18, 3.35, -3.3);   // x: 2.5 .. 4.2 (open doorway 4.2..7.4 = 3.2m)
  addWardPartition(2.0, 0.18, 8.4, -3.3);    // x: 7.4 .. 9.4 (open doorway 9.4..12.9 = 3.5m)

  // South 8F Ward bay partitions (z = 3.3) with two wide open doorways (3.2m & 3.5m wide)
  addWardPartition(1.7, 0.18, 3.35, 3.3);    // x: 2.5 .. 4.2
  addWardPartition(2.0, 0.18, 8.4, 3.3);     // x: 7.4 .. 9.4

  addStaticBoxObstacle('partition_north_1', 'partition', 1.7, 0.18, 3.35, -3.3);
  addStaticBoxObstacle('partition_north_2', 'partition', 2.0, 0.18, 8.4, -3.3);
  addStaticBoxObstacle('partition_south_1', 'partition', 1.7, 0.18, 3.35, 3.3);
  addStaticBoxObstacle('partition_south_2', 'partition', 2.0, 0.18, 8.4, 3.3);

  // Wall-mounted alcohol hand-rub dispensers near 8F ward room entrances
  function addHandRubDispenser(x, y, z, rotY = 0) {
    const hg = new THREE.Group();
    hg.position.set(x, y, z);
    hg.rotation.y = rotY;
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.28, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4 })
    );
    const bottle = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.18, 0.09),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
    );
    bottle.position.set(0, -0.02, 0.05);
    const nozzle = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.03, 0.06),
      darkMetalMat
    );
    nozzle.position.set(0, 0.09, 0.06);
    hg.add(plate, bottle, nozzle);
    scene.add(hg);
  }
  addHandRubDispenser(3.9, 1.25, -3.17, 0);
  addHandRubDispenser(7.7, 1.25, -3.17, 0);
  addHandRubDispenser(3.9, 1.25, 3.17, Math.PI);
  addHandRubDispenser(7.7, 1.25, 3.17, Math.PI);

  // Translucent pale-blue hospital privacy curtains along metallic ceiling U-rails (pulled open!)
  const curtainMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.62,
    roughness: 0.85,
    side: THREE.DoubleSide
  });

  function addOpenPrivacyCurtain(x, zStart, zEnd, pulledSide = 'back') {
    const railY = 2.55;
    const len = Math.abs(zEnd - zStart);
    const midZ = (zStart + zEnd) * 0.5;

    // Metallic ceiling rail & hangers
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, len, 8), metalMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(x, railY, midZ);
    scene.add(rail);

    const hanger1 = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, WARD_BOUNDS.height - railY, 6), metalMat);
    hanger1.position.set(x, (WARD_BOUNDS.height + railY) * 0.5, zStart);
    const hanger2 = hanger1.clone();
    hanger2.position.z = zEnd;
    scene.add(hanger1, hanger2);

    // Pleated curtain pulled partly back (only ~38% of rail length so player & camera see right through)
    const curtainLen = len * 0.38;
    const curtainZ = pulledSide === 'back' ? zStart + curtainLen * 0.5 : zEnd - curtainLen * 0.5;
    const pleats = 5;
    for (let p = 0; p < pleats; p++) {
      const pz = curtainZ - curtainLen * 0.5 + (p + 0.5) * (curtainLen / pleats);
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(0.025, 2.05, curtainLen / pleats + 0.03),
        curtainMat
      );
      panel.position.set(x + (p % 2 === 0 ? 0.025 : -0.025), 1.5, pz);
      panel.rotation.y = (p % 2 === 0 ? 0.12 : -0.12);
      scene.add(panel);
    }
  }

  // Between 8F01 & 8F02 (North bay) and 8F03 & 8F04 (South bay), plus 8F05 side rail
  addOpenPrivacyCurtain(7.0, -9.4, -4.6, 'back');
  addOpenPrivacyCurtain(7.0, 4.6, 9.4, 'front');
  addOpenPrivacyCurtain(8.9, -1.7, 1.7, 'back');

  // Crisp Hospital Wall Signs (8F 病房 everywhere)
  const wardSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 0.65, 0.06),
    new THREE.MeshStandardMaterial({ map: createWallSignTex('8F 內科病房', '8F INTERNAL MEDICINE WARD', '#0f4c5c'), roughness: 0.35 })
  );
  wardSign.position.set(5.5, 3.15, -9.94);
  scene.add(wardSign);

  const confSign = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 0.55, 0.06),
    new THREE.MeshStandardMaterial({ map: createWallSignTex('晨會討論室', 'MORNING CONFERENCE', '#4a321f'), roughness: 0.35 })
  );
  confSign.position.set(-8.5, 2.48, -3.26);
  scene.add(confSign);

  // Potted Indoor Plants & Wall-Mounted Fire Extinguisher
  let plantCount = 0;
  const addPottedPlant = (px, pz) => {
    const pg = new THREE.Group();
    pg.position.set(px, 0, pz);
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.18, 0.44, 12),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 })
    );
    pot.position.y = 0.22;
    pot.castShadow = true;
    pot.receiveShadow = true;
    pg.add(pot);

    const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.6 });
    const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x40916c, roughness: 0.55 });
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), i % 2 === 0 ? leafMat1 : leafMat2);
      leaf.position.set(Math.cos(ang) * 0.14, 0.58 + (i % 3) * 0.12, Math.sin(ang) * 0.14);
      leaf.scale.set(0.9, 1.3, 0.9);
      leaf.castShadow = true;
      pg.add(leaf);
    }
    const topLeaf = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), leafMat2);
    topLeaf.position.set(0, 0.82, 0);
    topLeaf.castShadow = true;
    pg.add(topLeaf);
    scene.add(pg);
    addStaticBoxObstacle(`plant_${++plantCount}`, 'plant', 0.50, 0.50, px, pz);
  };

  addPottedPlant(-5.3, -3.2);
  addPottedPlant(-5.3, 3.6);
  addPottedPlant(1.2, -9.4);
  addPottedPlant(12.2, -9.4);

  // Red wall-mounted fire extinguisher near nursing station/pantry divider
  const extGroup = new THREE.Group();
  extGroup.position.set(-6.6, 1.15, 3.62);
  const extBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.46, 12),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.2 })
  );
  extBody.castShadow = true;
  const extTop = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.08, 10), darkMetalMat);
  extTop.position.y = 0.26;
  const extBracket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.55, 0.04), darkMetalMat);
  extBracket.position.z = 0.08;
  extGroup.add(extBody, extTop, extBracket);
  scene.add(extGroup);

  // --------------------------------------------------------------------------
  // Helper: Register Dynamic Rapier3D Prop
  // --------------------------------------------------------------------------
  let propCounter = 0;
  function addDynamicProp({
    mesh,
    halfExtents,
    shape = 'box',
    x,
    y,
    z,
    mass = 4,
    restitution = 0.25,
    friction = 0.55,
    name = '病房器材',
    tag = 'prop',
    value = 12000
  }) {
    mesh.position.set(x, y, z);
    mesh.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    scene.add(mesh);

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setLinearDamping(0.45)
      .setAngularDamping(0.55);
    const body = world.createRigidBody(bodyDesc);

    let colDesc;
    if (shape === 'cylinder') {
      colDesc = RAPIER.ColliderDesc.cylinder(halfExtents.y, halfExtents.x);
    } else {
      colDesc = RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z);
    }
    colDesc.setDensity(Math.max(0.4, mass / Math.max(0.05, halfExtents.x * halfExtents.y * halfExtents.z * 8)));
    colDesc.setRestitution(restitution);
    colDesc.setFriction(friction);
    const collider = world.createCollider(colDesc, body);

    const prop = {
      id: `prop_${++propCounter}`,
      name,
      tag,
      value,
      mesh,
      body,
      collider,
      initialPos: new THREE.Vector3(x, y, z),
      broken: false,
      hitCount: 0,
      lastHitTime: 0,
      isProp: true
    };
    props.push(prop);
    return prop;
  }

  // --------------------------------------------------------------------------
  // 3. Zone 1: 護理站 (Nursing Station: Center-West)
  // --------------------------------------------------------------------------
  // L-shaped counter: dark slate base + warm wood rail + light marble top
  addStaticBox(1.06, 0.94, 5.16, -3.2, 0.47, 0.2, counterBaseMat);
  addStaticBox(3.36, 0.94, 0.96, -1.6, 0.47, -2.0, counterBaseMat);
  addStaticBox(1.12, 0.08, 5.22, -3.2, 0.96, 0.2, woodTrimMat, false);
  addStaticBox(3.42, 0.08, 1.02, -1.6, 0.96, -2.0, woodTrimMat, false);
  addStaticBox(1.16, 0.06, 5.26, -3.2, 1.03, 0.2, marbleMat);
  addStaticBox(3.46, 0.06, 1.06, -1.6, 1.03, -2.0, marbleMat);
  addStaticBoxObstacle('counter_west', 'counter', 1.16, 5.26, -3.2, 0.2);
  addStaticBoxObstacle('counter_north', 'counter', 3.46, 1.06, -1.6, -2.0);

  // Nursing station sign (crisp CanvasTexture)
  const signMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.56, 0.08),
    new THREE.MeshStandardMaterial({ map: createWallSignTex('8F 內科病房護理站', '8F NURSING STATION', '#1e3a5f'), roughness: 0.35 })
  );
  signMesh.position.set(-2.0, 2.75, -2.0);
  scene.add(signMesh);

  // 8F Bed-Status Whiteboard at the Nursing Station (8F01-8F06)
  const statusBoard = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 1.1, 0.06),
    new THREE.MeshStandardMaterial({ map: wardStatusTex, roughness: 0.35 })
  );
  statusBoard.position.set(-3.2, 1.85, 2.55);
  statusBoard.rotation.y = Math.PI * 0.5;
  scene.add(statusBoard);

  // Warm glowing white globe pendant lamps over the nursing station
  const pendantMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xffe4b5,
    emissiveIntensity: 1.15,
    roughness: 0.2
  });
  [
    [-3.2, -0.6],
    [-3.2, 1.4],
    [-1.2, -2.0]
  ].forEach(([lx, lz], idx) => {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.05, 6), darkMetalMat);
    cord.position.set(lx, 3.08, lz);
    scene.add(cord);

    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), pendantMat);
    globe.position.set(lx, 2.52, lz);
    scene.add(globe);

    if (idx !== 1) {
      const pLight = new THREE.PointLight(0xffdfb0, 0.85, 11, 1.6);
      pLight.position.set(lx, 2.35, lz);
      scene.add(pLight);
      lights.push(pLight);
    }
  });

  // 3 HIS Desktop Monitors on the counter (dynamic!)
  const monitorPositions = [
    [-3.2, 1.32, -1.2],
    [-3.2, 1.32, 0.4],
    [-1.4, 1.32, -2.0]
  ];
  monitorPositions.forEach(([mx, my, mz], idx) => {
    const g = new THREE.Group();
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.38, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
    );
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.32),
      new THREE.MeshBasicMaterial({ map: monitorTex })
    );
    face.position.z = 0.027;
    screen.add(face);
    screen.position.y = 0.14;
    g.add(screen);

    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.12), darkMetalMat);
    stand.position.y = -0.08;
    g.add(stand);

    addDynamicProp({
      mesh: g,
      halfExtents: { x: 0.28, y: 0.24, z: 0.1 },
      x: mx, y: my, z: mz,
      mass: 4.5,
      name: `HIS 電腦螢幕 #${idx + 1}`,
      tag: 'monitor',
      value: 28000
    });
  });

  // Printer on counter
  const printerMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.32, 0.45),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
  );
  addDynamicProp({
    mesh: printerMesh,
    halfExtents: { x: 0.275, y: 0.16, z: 0.225 },
    x: -3.2, y: 1.22, z: 2.0,
    mass: 6,
    name: '護理站事務機',
    tag: 'printer',
    value: 32000
  });

  // Glove boxes & wipe boxes on counter
  [
    [-2.9, 1.12, -0.4, gloveTex, '檢診手套盒'],
    [-2.9, 1.12, 1.2, wipeTex, '酒精棉片盒'],
    [-0.6, 1.12, -1.9, gloveTex, '檢診手套盒']
  ].forEach(([gx, gy, gz, tex, label]) => {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.12, 0.14),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })
    );
    addDynamicProp({
      mesh: box,
      halfExtents: { x: 0.12, y: 0.06, z: 0.07 },
      x: gx, y: gy, z: gz,
      mass: 1.0,
      name: label,
      tag: 'supply_box',
      value: 8000
    });
  });

  // Clipboards & chart folders on nursing counter
  [
    [-2.8, 1.09, -1.7],
    [-2.8, 1.09, 0.0],
    [-2.1, 1.09, -1.7],
    [-0.3, 1.09, -1.7]
  ].forEach(([cx, cy, cz], idx) => {
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.03, 0.34),
      new THREE.MeshStandardMaterial({ color: idx % 2 === 0 ? 0x0ea5e9 : 0xf59e0b, roughness: 0.5 })
    );
    addDynamicProp({
      mesh: board,
      halfExtents: { x: 0.12, y: 0.015, z: 0.17 },
      x: cx, y: cy, z: cz,
      mass: 0.8,
      name: `病歷夾 #${idx + 1}`,
      tag: 'clipboard',
      value: 8500
    });
  });

  // 2 Wheeled Chart Carts (病歷推車)
  let cartCount = 0;
  function createChartCart(cx, cz) {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.85, 0.46), metalMat);
    frame.position.y = 0.05;
    g.add(frame);
    const binderMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.6 });
    for (let i = -2; i <= 2; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.26), binderMat);
      b.position.set(i * 0.11, 0.62, 0);
      g.add(b);
    }
    const cartProp = addDynamicProp({
      mesh: g,
      halfExtents: { x: 0.34, y: 0.52, z: 0.24 },
      x: cx, y: 0.54, z: cz,
      mass: 12,
      name: '病歷推車',
      tag: 'chart_cart',
      value: 35000
    });
    addContactShadow(cx, cz, 0.95, 0.72, cartProp);
    addDynamicObstacle(cartProp, 'cart', 0.34, 0.24, 0.52, `cart_${++cartCount}`);
    return cartProp;
  }
  createChartCart(-0.4, 0.8);
  createChartCart(-4.6, 1.8);

  // Context Interactable: Nursing Station Drawer (flush-mounted drawer front + handle)
  const drawerGroup = new THREE.Group();
  const drawerFront = new THREE.Mesh(
    new THREE.BoxGeometry(0.025, 0.30, 0.56),
    new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.55 })
  );
  const drawerRecess = new THREE.Mesh(
    new THREE.BoxGeometry(0.015, 0.25, 0.50),
    new THREE.MeshStandardMaterial({ color: 0x4a2e16, roughness: 0.65 })
  );
  drawerRecess.position.set(0.012, 0, 0);
  const drawerHandle = new THREE.Mesh(
    new THREE.BoxGeometry(0.028, 0.028, 0.16),
    metalMat
  );
  drawerHandle.position.set(0.026, 0.04, 0);
  drawerGroup.add(drawerFront, drawerRecess, drawerHandle);
  drawerGroup.position.set(-2.668, 0.68, 1.4);
  scene.add(drawerGroup);
  interactables.push({
    id: 'ctx_drawer',
    type: 'drawer',
    label: '翻抽屜',
    pos: new THREE.Vector3(-2.1, 0, 1.4),
    mesh: drawerGroup,
    used: false,
    cooldown: 0,
    targetProp: null
  });

  // --------------------------------------------------------------------------
  // 4. Zone 2: 病房區 (5 Hospital Beds, IV Poles, ECG Stands, Bedside Cabinets)
  // --------------------------------------------------------------------------
  const bedCoords = [
    { x: 4.5, z: -6.5, rot: 0 },
    { x: 9.5, z: -6.5, rot: 0 },
    { x: 4.5, z: 6.5, rot: Math.PI },
    { x: 9.5, z: 6.5, rot: Math.PI },
    { x: 10.6, z: 0.0, rot: -Math.PI / 2 }
  ];

  bedCoords.forEach((cfg, idx) => {
    const bedGroup = new THREE.Group();
    bedGroup.position.set(cfg.x, 0, cfg.z);
    bedGroup.rotation.y = cfg.rot;

    // Base frame
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.18, 2.15), darkMetalMat);
    base.position.y = 0.2;
    base.castShadow = true;
    base.receiveShadow = true;
    bedGroup.add(base);

    // Elevating upper deck
    const deck = new THREE.Group();
    deck.position.y = 0.45;
    const mattress = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 0.18, 2.04),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 })
    );
    mattress.castShadow = true;
    mattress.receiveShadow = true;
    deck.add(mattress);

    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(1.04, 0.12, 1.25),
      new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.8 })
    );
    blanket.position.set(0, 0.06, 0.35);
    deck.add(blanket);

    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.12, 0.36),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 })
    );
    pillow.position.set(0, 0.12, -0.72);
    deck.add(pillow);

    // Side rails
    [-0.53, 0.53].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 1.1), metalMat);
      rail.position.set(rx, 0.14, 0);
      deck.add(rail);
    });

    // Headboard & 8F01-8F05 bed plaque
    const headboard = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 0.72, 0.08),
      woodTrimMat
    );
    headboard.position.set(0, 0.56, -1.04);
    headboard.castShadow = true;
    bedGroup.add(headboard);

    const bedCode = `8F0${idx + 1}`;
    const plaque = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.16),
      new THREE.MeshBasicMaterial({ map: createBedPlaqueTex(bedCode) })
    );
    plaque.position.set(0, 0.76, -0.99);
    bedGroup.add(plaque);

    // Telescopic hydraulic pillar between base frame (top ~0.29) and deck underside
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1, 12), darkMetalMat);
    pillar.position.set(0, 0.27, 0);
    pillar.scale.y = 0.14;
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    bedGroup.add(pillar);

    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 1, 12), metalMat);
    piston.position.set(0, 0.35, 0);
    piston.scale.y = 0.17;
    piston.castShadow = true;
    piston.receiveShadow = true;
    bedGroup.add(piston);

    bedGroup.add(deck);
    scene.add(bedGroup);

    // Contact shadow decal under each bed
    const isRotated90 = Math.abs(Math.sin(cfg.rot)) > 0.7;
    addContactShadow(cfg.x, cfg.z, isRotated90 ? 2.55 : 1.55, isRotated90 ? 1.55 : 2.55);

    // Static collider for bed footprint
    const bw = isRotated90 ? 1.1 : 0.6;
    const bd = isRotated90 ? 0.6 : 1.1;
    const bedBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cfg.x, 0.5, cfg.z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(bw, 0.5, bd), bedBody);
    addStaticBoxObstacle(
      `bed_${idx + 1}`,
      'bed',
      isRotated90 ? 2.18 : 1.12,
      isRotated90 ? 1.12 : 2.18,
      cfg.x,
      cfg.z
    );

    const bedObj = {
      id: `bed_${idx + 1}`,
      index: idx,
      bedCode,
      rot: cfg.rot,
      group: bedGroup,
      deck,
      pillar,
      piston,
      blanket,
      raised: false,
      targetY: 0.45,
      raisedAt: null,
      settleTimer: 0
    };
    beds.push(bedObj);

    // Context: Raise bed
    interactables.push({
      id: `ctx_bed_${idx + 1}`,
      type: 'bed_raise',
      label: '升床',
      pos: new THREE.Vector3(cfg.x, 0, cfg.z),
      mesh: deck,
      used: false,
      cooldown: 0,
      targetProp: bedObj
    });

    // Dynamic IV Pole next to each bed
    const ivGroup = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.85, 8), metalMat);
    ivGroup.add(pole);
    const ivBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 12), darkMetalMat);
    ivBase.position.y = -0.9;
    ivGroup.add(ivBase);
    const ivBag = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.24, 0.07),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.72, roughness: 0.15 })
    );
    ivBag.position.set(0.14, 0.72, 0);
    ivGroup.add(ivBag);

    const ivHook = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.025), metalMat);
    ivHook.position.set(0, 0.9, 0);
    ivGroup.add(ivHook);

    const ivFluid = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.15, 0.055),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55, roughness: 0.1 })
    );
    ivFluid.position.set(0.14, 0.69, 0);
    ivGroup.add(ivFluid);

    const ivOffset = isRotated90 ? { x: -0.9, z: -1.1 } : { x: 1.0, z: -0.6 };
    const ivProp = addDynamicProp({
      mesh: ivGroup,
      halfExtents: { x: 0.22, y: 0.92, z: 0.22 },
      shape: 'cylinder',
      x: cfg.x + ivOffset.x,
      y: 0.96,
      z: cfg.z + ivOffset.z,
      mass: 3.5,
      name: `點滴架 #${idx + 1}`,
      tag: 'iv_pole',
      value: 18000
    });
    addContactShadow(cfg.x + ivOffset.x, cfg.z + ivOffset.z, 0.65, 0.65, ivProp);
    addDynamicObstacle(ivProp, 'iv_pole', 0.14, 0.14, 0.92, `iv_pole_${idx + 1}`);

    interactables.push({
      id: `ctx_iv_${idx + 1}`,
      type: 'iv_push',
      label: '推點滴',
      pos: ivProp.initialPos.clone(),
      mesh: ivGroup,
      used: false,
      cooldown: 0,
      targetProp: ivProp
    });

    // Dynamic Bedside Cabinet next to each bed
    const cabGroup = new THREE.Group();
    const cabBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.72, 0.45),
      new THREE.MeshStandardMaterial({ color: 0xd6b48c, roughness: 0.65 })
    );
    cabGroup.add(cabBody);
    const cabOffset = isRotated90 ? { x: -0.9, z: 1.0 } : { x: -1.0, z: -0.6 };
    const cabProp = addDynamicProp({
      mesh: cabGroup,
      halfExtents: { x: 0.25, y: 0.36, z: 0.225 },
      x: cfg.x + cabOffset.x,
      y: 0.37,
      z: cfg.z + cabOffset.z,
      mass: 8,
      name: `病人床旁櫃 #${idx + 1}`,
      tag: 'cabinet',
      value: 16000
    });
    addContactShadow(cfg.x + cabOffset.x, cfg.z + cabOffset.z, 0.78, 0.72, cabProp);
    addDynamicObstacle(cabProp, 'cabinet', 0.25, 0.225, 0.36, `cabinet_${idx + 1}`);

    interactables.push({
      id: `ctx_cab_${idx + 1}`,
      type: 'cabinet',
      label: '翻床旁櫃',
      pos: cabProp.initialPos.clone(),
      mesh: cabGroup,
      used: false,
      cooldown: 0,
      targetProp: cabProp
    });

    // Dynamic ECG Monitor on stand for first 4 beds
    if (idx < 4) {
      const ecgGroup = new THREE.Group();
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.15, 8), darkMetalMat);
      stand.position.y = -0.15;
      ecgGroup.add(stand);
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.3, 0.22),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 })
      );
      box.position.y = 0.5;
      const scr = new THREE.Mesh(
        new THREE.PlaneGeometry(0.32, 0.24),
        new THREE.MeshBasicMaterial({ map: ecgTex })
      );
      scr.position.z = 0.112;
      box.add(scr);
      ecgGroup.add(box);

      const ecgProp = addDynamicProp({
        mesh: ecgGroup,
        halfExtents: { x: 0.2, y: 0.68, z: 0.18 },
        x: cfg.x + 1.1,
        y: 0.7,
        z: cfg.z + 0.5,
        mass: 6,
        name: `生理監視器 #${idx + 1}`,
        tag: 'ecg',
        value: 65000
      });
      addDynamicObstacle(ecgProp, 'monitor', 0.2, 0.18, 0.68, `ecg_${idx + 1}`);
    }
  });

  // --------------------------------------------------------------------------
  // 5. Zone 3: 晨會討論室 (North-West: x -12..-5, z -9.5..-3.8)
  // --------------------------------------------------------------------------
  // Whiteboard on North wall
  const wb = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 1.5, 0.06),
    new THREE.MeshStandardMaterial({ map: wbTex, roughness: 0.35 })
  );
  wb.position.set(-8.8, 1.85, -9.92);
  scene.add(wb);

  // Conference Table (static)
  addStaticBox(3.4, 0.76, 1.5, -8.8, 0.38, -6.8, accentWallMat, true, false);
  addStaticBoxObstacle('table_conference', 'table', 3.4, 1.5, -8.8, -6.8);

  // Projector on conference table (dynamic)
  const proj = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.16, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
  );
  addDynamicProp({
    mesh: proj,
    halfExtents: { x: 0.19, y: 0.08, z: 0.15 },
    x: -8.8, y: 0.86, z: -6.8,
    mass: 3,
    name: '晨會投影機',
    tag: 'projector',
    value: 45000
  });

  // Coffee cups / water bottles on conference table
  for (let c = 0; c < 4; c++) {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.038, 0.13, 10),
      new THREE.MeshStandardMaterial({ color: c % 2 === 0 ? 0xfbbf24 : 0x38bdf8, roughness: 0.35 })
    );
    addDynamicProp({
      mesh: cup,
      halfExtents: { x: 0.045, y: 0.065, z: 0.045 },
      shape: 'cylinder',
      x: -7.7 - c * 0.45,
      y: 0.84,
      z: -7.2 + (c % 2) * 0.6,
      mass: 0.5,
      name: '主管美式咖啡',
      tag: 'coffee',
      value: 8000
    });
  }

  // Stacks of Harrison textbooks & charts on conference table
  for (let b = 0; b < 4; b++) {
    const book = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.08, 0.36),
      new THREE.MeshStandardMaterial({ map: harrisonTex, roughness: 0.5 })
    );
    addDynamicProp({
      mesh: book,
      halfExtents: { x: 0.14, y: 0.04, z: 0.18 },
      x: -9.8 + (b % 2) * 0.4,
      y: 0.82 + Math.floor(b / 2) * 0.09,
      z: -6.5,
      mass: 2.2,
      name: 'Harrison 精裝本',
      tag: 'book',
      value: 9500
    });
  }

  // Swivel chairs around conference table (one is the Exec Chair!)
  const chairCoords = [
    [-10.2, -5.6, true],
    [-8.8, -5.6, false],
    [-7.4, -5.6, false],
    [-9.6, -8.0, false],
    [-7.8, -8.0, false]
  ];
  chairCoords.forEach(([cx, cz, isExec], idx) => {
    const cg = new THREE.Group();
    const seatColor = isExec ? 0xd97706 : 0x334155;
    const seatMat = new THREE.MeshStandardMaterial({ color: seatColor, roughness: 0.55 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.48), seatMat);
    seat.position.y = 0.05;
    cg.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.08), seatMat);
    back.position.set(0, 0.33, -0.2);
    cg.add(back);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.24, 0.42, 10), darkMetalMat);
    leg.position.y = -0.2;
    cg.add(leg);

    const chairProp = addDynamicProp({
      mesh: cg,
      halfExtents: { x: 0.25, y: 0.46, z: 0.25 },
      x: cx, y: 0.48, z: cz,
      mass: 5.5,
      name: isExec ? '主管專屬旋轉椅' : `討論室座椅 #${idx + 1}`,
      tag: isExec ? 'exec_chair' : 'chair',
      value: isExec ? 38000 : 12000
    });
    addContactShadow(cx, cz, 0.72, 0.72, chairProp);
    addDynamicObstacle(chairProp, 'chair', 0.25, 0.25, 0.46, `chair_conf_${idx + 1}`);

    if (isExec) {
      interactables.push({
        id: 'ctx_exec_chair',
        type: 'exec_chair',
        label: '抽椅子',
        pos: chairProp.initialPos.clone(),
        mesh: cg,
        used: false,
        cooldown: 0,
        targetProp: chairProp
      });
    }
  });

  // --------------------------------------------------------------------------
  // 6. Zone 4: 茶水間／配藥室 (South-West: x -12..-5, z 4.2..9.5)
  // --------------------------------------------------------------------------
  // Water dispenser with blue jug
  const wdGroup = new THREE.Group();
  const wdBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.96, 0.42),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  wdBody.position.y = -0.15;
  wdGroup.add(wdBody);
  const jug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.42, 12),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78, roughness: 0.2 })
  );
  jug.position.y = 0.54;
  wdGroup.add(jug);

  const wdProp = addDynamicProp({
    mesh: wdGroup,
    halfExtents: { x: 0.22, y: 0.65, z: 0.22 },
    x: -11.4, y: 0.68, z: 5.6,
    mass: 11,
    name: '茶水間飲水機',
    tag: 'water_dispenser',
    value: 24000
  });
  addDynamicObstacle(wdProp, 'dispenser', 0.22, 0.22, 0.65, 'water_dispenser');

  // Medication cart & supply boxes
  const medCart = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.95, 0.5),
    new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.45 })
  );
  const medCartProp = addDynamicProp({
    mesh: medCart,
    halfExtents: { x: 0.425, y: 0.475, z: 0.25 },
    x: -7.5, y: 0.5, z: 7.2,
    mass: 14,
    name: '急救配藥車',
    tag: 'med_cart',
    value: 48000
  });
  addDynamicObstacle(medCartProp, 'cart', 0.425, 0.25, 0.475, 'med_cart');

  // Trash bins & visitor stools scattered in corridor/pantry
  const binCoords = [
    [-4.8, 3.2],
    [-11.4, 8.2],
    [1.8, -8.5],
    [1.8, 8.5],
    [7.0, 0.5],
    [-6.0, -3.0]
  ];
  binCoords.forEach(([bx, bz], idx) => {
    const bin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.15, 0.48, 12),
      new THREE.MeshStandardMaterial({ color: idx % 2 === 0 ? 0xfbbf24 : 0x64748b, roughness: 0.6 })
    );
    const binProp = addDynamicProp({
      mesh: bin,
      halfExtents: { x: 0.18, y: 0.24, z: 0.18 },
      shape: 'cylinder',
      x: bx, y: 0.26, z: bz,
      mass: 2.0,
      name: idx % 2 === 0 ? '感染性醫療廢棄物桶' : '垃圾桶',
      tag: 'trash_bin',
      value: 9000
    });
    addDynamicObstacle(binProp, 'trash_bin', 0.18, 0.18, 0.24, `trash_bin_${idx + 1}`);
  });

  // Extra hallway visitor chairs (multi-part 3D chairs) & supply crates to ensure 60+ dynamic props
  for (let i = 0; i < 8; i++) {
    const cg = new THREE.Group();
    const cushionMat = new THREE.MeshStandardMaterial({
      color: i % 2 === 0 ? 0x1e6091 : 0x475569,
      roughness: 0.55
    });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.42), cushionMat);
    seat.position.y = 0.04;
    cg.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.06), cushionMat);
    back.position.set(0, 0.26, -0.18);
    cg.add(back);
    [
      [-0.17, -0.17],
      [0.17, -0.17],
      [-0.17, 0.17],
      [0.17, 0.17]
    ].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 6), metalMat);
      leg.position.set(lx, -0.18, lz);
      cg.add(leg);
    });

    const vChair = addDynamicProp({
      mesh: cg,
      halfExtents: { x: 0.22, y: 0.4, z: 0.22 },
      x: 1.5 + (i % 4) * 2.2,
      y: 0.42,
      z: i < 4 ? -2.2 : 2.2,
      mass: 4.0,
      name: '病房訪客椅',
      tag: 'chair',
      value: 11000
    });
    addContactShadow(1.5 + (i % 4) * 2.2, i < 4 ? -2.2 : 2.2, 0.65, 0.65, vChair);
    addDynamicObstacle(vChair, 'chair', 0.22, 0.22, 0.4, `chair_visitor_${i + 1}`);
  }

  for (let i = 0; i < 6; i++) {
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.28, 0.3),
      new THREE.MeshStandardMaterial({ map: i % 2 === 0 ? gloveTex : wipeTex, roughness: 0.65 })
    );
    const crateProp = addDynamicProp({
      mesh: crate,
      halfExtents: { x: 0.18, y: 0.14, z: 0.15 },
      x: -9.5 + (i % 3) * 0.9,
      y: 0.2 + Math.floor(i / 3) * 0.32,
      z: 8.6,
      mass: 2.5,
      name: '醫療耗材箱',
      tag: 'supply_box',
      value: 11000
    });
    addDynamicObstacle(crateProp, 'supply_box', 0.18, 0.15, 0.14, `supply_box_${i + 1}`);
  }

  // --------------------------------------------------------------------------
  // Update Loop: Sync Rapier3D RigidBodies -> Three.js Meshes
  // --------------------------------------------------------------------------
  let ecgTimer = 0;

  function updateWorld(dt) {
    ecgTimer += dt;
    if (ecgTimer >= 0.12) {
      ecgTimer = 0;
      updateEcgTex(ecgTex, 0.08);
    }

    for (const p of props) {
      const t = p.body.translation();
      const r = p.body.rotation();
      p.mesh.position.set(t.x, t.y, t.z);
      p.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      // Update interactable anchor pos if attached to dynamic prop
      if (!p.broken) {
        const disp = p.mesh.position.distanceTo(p.initialPos);
        const upVec = new THREE.Vector3(0, 1, 0).applyQuaternion(p.mesh.quaternion);
        if (disp > 1.35 || upVec.y < 0.45) {
          p.broken = true;
        }
      }
    }

    for (const entry of dynamicObstacles) {
      const { obs, prop, halfX, halfY, halfZ } = entry;
      const pos = prop.mesh.position;
      if (pos.y > 1.4) {
        obs._inactive = true;
        continue;
      }
      obs._inactive = false;
      prop.mesh.updateMatrix();
      const e = prop.mesh.matrix.elements;
      const rx = Math.abs(e[0]) * halfX + Math.abs(e[4]) * halfY + Math.abs(e[8]) * halfZ;
      const rz = Math.abs(e[2]) * halfX + Math.abs(e[6]) * halfY + Math.abs(e[10]) * halfZ;
      obs.minX = pos.x - rx;
      obs.maxX = pos.x + rx;
      obs.minZ = pos.z - rz;
      obs.maxZ = pos.z + rz;
    }

    for (const ds of dynamicShadows) {
      const pos = ds.prop.mesh.position;
      ds.mesh.position.set(pos.x, 0.01, pos.z);
      const heightFade = Math.max(0.15, 1 - Math.max(0, pos.y - 0.5) * 0.25);
      ds.mesh.scale.y = ds.mesh.scale.x;
      ds.mesh.visible = heightFade > 0.18;
    }

    for (const ctx of interactables) {
      if (ctx.cooldown > 0) {
        ctx.cooldown = Math.max(0, ctx.cooldown - dt);
      }
      if (ctx.targetProp && ctx.targetProp.mesh) {
        ctx.pos.copy(ctx.targetProp.mesh.position);
        ctx.pos.y = 0;
      }
    }

    const bedNow = performance.now();
    const smoothstep = (t) => t * t * (3 - 2 * t);

    for (const bed of beds) {
      if (bed.raisedAt != null) {
        const elapsed = Math.max(0, (bedNow - bed.raisedAt) / 1000);
        if (elapsed < 0.28) {
          const u = smoothstep(elapsed / 0.28);
          bed.deck.position.y = 0.45 + (1.07 - 0.45) * u;
          bed.deck.rotation.z = 0.14 * u;
        } else if (elapsed < 0.42) {
          bed.deck.position.y = 1.07;
          bed.deck.rotation.z = 0.14;
        } else if (elapsed < 0.95) {
          const u = smoothstep((elapsed - 0.42) / (0.95 - 0.42));
          bed.deck.position.y = 1.07 + (0.45 - 1.07) * u;
          bed.deck.rotation.z = 0.14 * (1 - u);
        } else {
          bed.deck.position.y = 0.45;
          bed.deck.rotation.z = 0;
          bed.raised = false;
          bed.targetY = 0.45;
          bed.settleTimer = 0;
          bed.raisedAt = null;
        }
      } else {
        bed.deck.position.y = 0.45;
        bed.deck.rotation.z = 0;
      }

      if (bed.pillar && bed.piston) {
        const baseBottomY = 0.2;
        const topY = bed.deck.position.y - 0.02;
        const totalSpan = Math.max(0.12, topY - baseBottomY);
        const sleeveH = Math.max(0.14, totalSpan * 0.58);
        bed.pillar.scale.y = sleeveH;
        bed.pillar.position.y = baseBottomY + sleeveH * 0.5;

        const pistonBottom = baseBottomY + sleeveH * 0.45;
        const pistonH = Math.max(0.08, topY - pistonBottom);
        bed.piston.scale.y = pistonH;
        bed.piston.position.y = pistonBottom + pistonH * 0.5;
      }
    }
  }

  return {
    props,
    interactables,
    beds,
    sprinklers,
    lights,
    cameraOccluders,
    solidObstacles,
    resolveCircleCollision,
    floorY: 0,
    navBounds: WARD_BOUNDS,
    updateWorld
  };
}
