/**
 * Main entry point & game loop for 《今天不查房了》（Ward Meltdown）.
 */

import * as THREE from 'three';
import RAPIER from '../vendor/rapier/rapier.mjs';
import {
  WARD_BOUNDS,
  TIMED_DURATION_SEC,
  RAMPAGE_DURATION_SEC,
  TOOLS,
  MISSIONS_POOL,
  TITLES,
  END_QUOTES
} from './config.js';
import { loadAllAvatars } from './assets.js';
import { buildWardWorld } from './world.js';
import { PeopleManager } from './people.js';
import { FXManager } from './fx.js';
import { SoundManager } from './sound.js';
import { ToolSystem } from './tools.js';
import { CloseupMiniGame } from './closeup.js';
import { generateScoreCardPNG } from './replay.js';

const BEST_SCORE_KEY = 'ward_meltdown_best_score';

// ---------------------------------------------------------------------------
// DOM References
// ---------------------------------------------------------------------------
const container = document.getElementById('game-container');
const loadingScreen = document.getElementById('loading-screen');
const loadingBar = document.getElementById('loading-bar');
const loadingText = document.getElementById('loading-text');

const titleScreen = document.getElementById('title-screen');
const titleBestScoreEl = document.getElementById('title-best-score');
const btnStartTimed = document.getElementById('btn-start-timed');
const btnStartFree = document.getElementById('btn-start-free');

const hud = document.getElementById('hud');
const rampageVignette = document.getElementById('rampage-vignette');
const sprinklerVignette = document.getElementById('sprinkler-vignette');
const bubbleLayer = document.getElementById('bubble-layer');
const popupLayer = document.getElementById('popup-layer');

const hudScoreEl = document.getElementById('hud-score');
const stressPanel = document.getElementById('stress-panel');
const stressPctEl = document.getElementById('stress-pct');
const stressBarEl = document.getElementById('stress-bar');
const missionsToggleBtn = document.getElementById('missions-toggle');
const missionsCapsuleTextEl = document.getElementById('missions-capsule-text');
const missionsListEl = document.getElementById('missions-list');

const hudTimerEl = document.getElementById('hud-timer');
const btnMute = document.getElementById('btn-mute');
const btnPause = document.getElementById('btn-pause');

const comboBadgeEl = document.getElementById('combo-badge');
const comboCountEl = document.getElementById('combo-count');
const toastAreaEl = document.getElementById('toast-area');

const toolBarEl = document.getElementById('tool-bar');
const contextBtn = document.getElementById('context-btn');
const contextLabelEl = document.getElementById('context-label');
const attackBtn = document.getElementById('attack-btn');
const attackIconEl = document.getElementById('attack-icon');
const attackVerbEl = document.getElementById('attack-verb');

const joystickZone = document.getElementById('joystick-zone');
const joystickBase = document.getElementById('joystick-base');
const joystickStick = document.getElementById('joystick-stick');

const closeupModal = document.getElementById('closeup-modal');
const closeupTitleEl = document.getElementById('closeup-title');
const closeupProgressEl = document.getElementById('closeup-progress');
const closeupCanvas = document.getElementById('closeup-canvas');
const closeupCloseBtn = document.getElementById('closeup-close');

const pauseModal = document.getElementById('pause-modal');
const btnResume = document.getElementById('btn-resume');
const btnRestart = document.getElementById('btn-restart');
const btnBackTitle = document.getElementById('btn-back-title');

const endScreen = document.getElementById('end-screen');
const endTitleEl = document.getElementById('end-title');
const endSubtitleEl = document.getElementById('end-subtitle');
const endNewRecordEl = document.getElementById('end-new-record');
const statScoreEl = document.getElementById('stat-score');
const statPeopleEl = document.getElementById('stat-people');
const statPropsEl = document.getElementById('stat-props');
const statMissionsEl = document.getElementById('stat-missions');
const btnDownloadCard = document.getElementById('btn-download-card');
const btnPlayAgain = document.getElementById('btn-play-again');
const btnPlayFree = document.getElementById('btn-play-free');

// ---------------------------------------------------------------------------
// Game State
// ---------------------------------------------------------------------------
const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
const isMobilePerf = isTouchDevice || window.innerWidth <= 768;
const quality = isMobilePerf ? 'low' : 'high';

let renderer, scene, camera;
let rapierWorld, worldData, people, fx, sound, tools, closeup;

const state = {
  phase: 'loading', // loading | title | playing | paused | ended
  mode: 'timed',    // timed | free
  score: 0,
  bestScore: Number(localStorage.getItem(BEST_SCORE_KEY) || 0),
  timeLeft: TIMED_DURATION_SEC,
  elapsedTime: 0,
  stress: 100,
  isRampage: false,
  rampageTimer: 0,
  combo: 0,
  comboTimer: 0,
  brokenPropsCount: 0,
  completedMissionsCount: 0,
  activeMissions: [],
  missionDeck: [],
  missionsExpanded: false,
  nearestInteractable: null,
  activeCloseupInteractable: null,
  lastEndSummary: null
};

// Camera & Input state
let cameraYaw = 0;
let cameraPitch = 0.22;
let cameraDist = 4.4;
let titleOrbitAngle = 0;
let debugCameraCloseup = 'off';
let debugForceWalking = false;
let forcedWorldVel = null;
const smoothCamPos = new THREE.Vector3(0, 3.3, 9.5);
const smoothCamLook = new THREE.Vector3(0, 1.35, 0);
let camInitialized = false;

const keys = new Set();
const joyVec = { x: 0, y: 0, active: false, pointerId: null, originX: 0, originY: 0 };
const camDrag = { active: false, pointerId: null, lastX: 0, lastY: 0, moved: false };
const smoothMoveVel = new THREE.Vector2(0, 0);

// ---------------------------------------------------------------------------
// Helpers: Formatting, Toasts, Missions, UI Sync
// ---------------------------------------------------------------------------
function formatMoney(n) {
  return `$${Math.round(n).toLocaleString()}`;
}

function formatTimer(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function getCameraFov() {
  return window.innerWidth < window.innerHeight ? 64 : 52;
}

function showToast(text, duration = 2800) {
  if (!toastAreaEl) return;
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.textContent = text;
  toastAreaEl.appendChild(el);
  setTimeout(() => el.remove(), duration);
}

function updateBestScoreUI() {
  if (titleBestScoreEl) {
    titleBestScoreEl.textContent = formatMoney(state.bestScore);
  }
}

function updateScoreUI() {
  if (hudScoreEl) {
    hudScoreEl.textContent = formatMoney(state.score);
  }
}

function updateStressUI() {
  if (stressPctEl) {
    stressPctEl.textContent = state.isRampage ? '暴走' : `${Math.round(state.stress)}%`;
  }
  if (stressBarEl) {
    const pct = state.isRampage ? (state.rampageTimer / RAMPAGE_DURATION_SEC) * 100 : state.stress;
    stressBarEl.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  }
  if (stressPanel) stressPanel.classList.toggle('rampage-active', state.isRampage);
  if (rampageVignette) rampageVignette.classList.toggle('hidden', !state.isRampage);
}

function updateTimerUI() {
  if (!hudTimerEl) return;
  hudTimerEl.textContent = state.mode === 'free' ? '∞' : formatTimer(state.timeLeft);
}

function updateComboUI() {
  if (!comboBadgeEl || !comboCountEl) return;
  if (state.combo >= 2) {
    comboCountEl.textContent = String(state.combo);
    comboBadgeEl.classList.remove('hidden');
  } else {
    comboBadgeEl.classList.add('hidden');
  }
}

function buildToolBar() {
  if (!toolBarEl) return;
  toolBarEl.innerHTML = '';
  TOOLS.forEach((tool, idx) => {
    const btn = document.createElement('button');
    btn.className = 'tool-slot';
    btn.dataset.idx = String(idx);
    btn.innerHTML = `
      <span class="tool-key">${tool.key}</span>
      <span class="tool-upgrade-dot hidden">★</span>
      <span class="tool-icon">${tool.icon}</span>
      <span class="tool-name">${tool.shortName || tool.name}</span>
    `;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectTool(idx);
      if (sound) sound.playUiClick();
    });
    toolBarEl.appendChild(btn);
  });
  refreshToolBarUI();
}

function refreshToolBarUI() {
  if (!toolBarEl || !tools) return;
  const activeTool = tools.getActiveTool();
  const slots = toolBarEl.querySelectorAll('.tool-slot');
  slots.forEach((slot, idx) => {
    const tool = TOOLS[idx];
    const isActive = idx === tools.activeIndex;
    const isUp = tools.isUpgraded(tool.id, state.isRampage);
    slot.classList.toggle('active', isActive);
    slot.classList.toggle('upgraded', isUp);
    const dot = slot.querySelector('.tool-upgrade-dot');
    if (dot) dot.classList.toggle('hidden', !isUp);
  });

  if (attackIconEl) attackIconEl.textContent = activeTool.icon;
  if (attackVerbEl) attackVerbEl.textContent = activeTool.verb;
}

function selectTool(idx) {
  if (!tools) return;
  const tool = tools.selectTool(idx);
  if (tool) refreshToolBarUI();
}

// ---------------------------------------------------------------------------
// Missions System (3 active missions from MISSIONS_POOL)
// ---------------------------------------------------------------------------
function drawNextMission() {
  if (state.missionDeck.length === 0) {
    const activeIds = new Set(state.activeMissions.map((m) => m.id));
    state.missionDeck = MISSIONS_POOL
      .filter((m) => !activeIds.has(m.id))
      .sort(() => Math.random() - 0.5);
  }
  const tpl = state.missionDeck.pop() || MISSIONS_POOL[0];
  return { ...tpl, progress: 0, done: false };
}

function initMissions() {
  state.missionDeck = [...MISSIONS_POOL].sort(() => Math.random() - 0.5);
  state.activeMissions = [drawNextMission(), drawNextMission(), drawNextMission()];
  state.missionsExpanded = false;
  renderMissionsUI();
}

const SHORT_MISSION_LABELS = {
  m_kick_3: '飛踢教訓',
  m_chair_4: '折疊椅砸飛',
  m_alcohol_3: '乾洗手滑倒',
  m_nhis_5: '核刪單命中',
  m_laser_4: '雷射點燃',
  m_sprinkler: '觸發灑水器',
  m_syringe_3: '針筒戳飛',
  m_shout_4: '大吼震飛',
  m_exec_2: '教訓主管',
  m_resident_3: '教訓住院醫',
  m_junior_3: '電爆學弟妹',
  m_rude_2: '教訓奧客',
  m_chatty_3: '打斷囉嗦病',
  m_family_3: '請家屬冷靜',
  m_drawer: '翻亂抽屜',
  m_cabinet_2: '翻亂床旁櫃',
  m_exec_chair: '抽走主管椅',
  m_bed_raise_2: '病床升最高',
  m_iv_push_2: '推點滴撞人',
  m_cart_flip: '推倒病歷車',
  m_smash_10: '報廢器材',
  m_combo_8: '達成連鬧'
};

function getShortMissionText(m) {
  return SHORT_MISSION_LABELS[m.id] || m.text.slice(0, 6);
}

function updateMissionCapsuleUI() {
  if (missionsCapsuleTextEl) {
    const nextMission = state.activeMissions.find((m) => !m.done);
    const doneCount = state.activeMissions.filter((m) => m.done).length;
    const totalCount = state.activeMissions.length || 3;
    const arrow = state.missionsExpanded ? '▴' : '▾';
    if (!nextMission) {
      missionsCapsuleTextEl.textContent = state.missionsExpanded
        ? `✅ 任務全滿 ${doneCount}/${totalCount} ${arrow}`
        : `✅ 任務全滿 ${doneCount}/${totalCount}`;
    } else {
      const prog = `${Math.min(nextMission.progress, nextMission.goal)}/${nextMission.goal}`;
      missionsCapsuleTextEl.textContent = `🎯 ${getShortMissionText(nextMission)} ${prog} (${doneCount}/${totalCount} ${arrow})`;
    }
  }
  if (missionsToggleBtn) {
    missionsToggleBtn.setAttribute('aria-expanded', state.missionsExpanded ? 'true' : 'false');
  }
  if (missionsListEl) {
    missionsListEl.classList.toggle('hidden', !state.missionsExpanded);
  }
}

function renderMissionsUI() {
  updateMissionCapsuleUI();
  if (!missionsListEl) return;
  missionsListEl.innerHTML = '';
  for (const m of state.activeMissions) {
    const row = document.createElement('div');
    row.className = `mission-row${m.done ? ' done' : ''}`;
    row.innerHTML = `
      <span>${m.text}</span>
      <span class="mission-prog">${Math.min(m.progress, m.goal)}/${m.goal}</span>
    `;
    missionsListEl.appendChild(row);
  }
}

function handleMissionEvent(ev) {
  if (state.phase !== 'playing') return;
  let changed = false;

  for (let i = 0; i < state.activeMissions.length; i++) {
    const m = state.activeMissions[i];
    if (m.done) continue;

    let match = false;
    if (m.type === 'tool_hit' && ev.type === 'tool_hit' && ev.toolId === m.toolId) match = true;
    else if (m.type === 'tool_any' && (ev.type === 'tool_any' || ev.type === 'tool_hit') && ev.toolId === m.toolId) match = true;
    else if (m.type === 'slip' && ev.type === 'slip') match = true;
    else if (m.type === 'ignite' && ev.type === 'ignite') match = true;
    else if (m.type === 'sprinkler' && ev.type === 'sprinkler') match = true;
    else if (m.type === 'shout_multi' && ev.type === 'shout_multi') match = true;
    else if (m.type === 'target_hit' && ev.type === 'target_hit' && ev.targetId === m.targetId) match = true;
    else if (m.type === 'context' && ev.type === 'context' && ev.contextType === m.contextType) match = true;
    else if (m.type === 'prop_tag' && ev.type === 'prop_tag' && ev.tag === m.tag) match = true;
    else if (m.type === 'prop_broken' && ev.type === 'prop_broken') match = true;
    else if (m.type === 'combo' && ev.type === 'combo') {
      if (ev.count > m.progress) {
        m.progress = Math.min(m.goal, ev.count);
        changed = true;
      }
    }

    if (match) {
      m.progress = Math.min(m.goal, m.progress + 1);
      changed = true;
    }

    if (m.progress >= m.goal && !m.done) {
      m.done = true;
      state.completedMissionsCount++;
      addScore(m.reward, `任務完成`, people?.player?.pos);
      if (sound) sound.playMissionDone();
      showToast(`✅ ${m.text} +${formatMoney(m.reward)}`);

      const unlocked = tools.unlockNextUpgrade();
      if (unlocked) {
        showToast(`🔓 道具強化：${unlocked.tool.upgradeName}！`);
        refreshToolBarUI();
      }

      const idx = i;
      setTimeout(() => {
        if (state.activeMissions[idx] && state.activeMissions[idx].done) {
          state.activeMissions[idx] = drawNextMission();
          renderMissionsUI();
        }
      }, 900);
    }
  }

  if (changed) renderMissionsUI();
}

// ---------------------------------------------------------------------------
// Score, Stress & Rampage
// ---------------------------------------------------------------------------
function triggerRampage() {
  if (state.isRampage) return;
  state.isRampage = true;
  state.rampageTimer = RAMPAGE_DURATION_SEC;
  state.stress = 0;
  if (people?.player) {
    people.player.rampage = true;
    people.player.speed = 7.4;
  }
  fx?.addCameraShake(0.2);
  if (sound) sound.playRampageStart();
  updateStressUI();
  refreshToolBarUI();
}

function addScore(basePoints, label, pos) {
  if (state.phase !== 'playing') return;
  const mult = state.isRampage ? 1.5 : 1.0;
  const pts = Math.round(basePoints * mult);
  state.score += pts;
  updateScoreUI();

  state.combo++;
  state.comboTimer = 3.2;
  updateComboUI();
  handleMissionEvent({ type: 'combo', count: state.combo });

  if (!state.isRampage) {
    const drain = Math.max(4, Math.min(18, pts / 2200));
    state.stress = Math.max(0, state.stress - drain);
    updateStressUI();
    if (state.stress <= 0) {
      triggerRampage();
    }
  }
}

// ---------------------------------------------------------------------------
// Game Flow: Start, Pause, Resume, End
// ---------------------------------------------------------------------------
function resetWorldEntities() {
  // Rebuild clean scene & physics world for fresh rounds
  while (scene.children.length > 0) {
    scene.remove(scene.children[0]);
  }
  bubbleLayer.innerHTML = '';
  popupLayer.innerHTML = '';

  rapierWorld = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  worldData = buildWardWorld(scene, RAPIER, rapierWorld, quality);
  people = new PeopleManager(scene, bubbleLayer);
  people.setWorldData(worldData);
  people.spawnAll();
  people.spawnBedPatients(worldData.beds);
  fx = new FXManager(scene, popupLayer, sprinklerVignette);
  people.setFXManager(fx);
  tools = new ToolSystem({
    scene,
    RAPIER,
    rapierWorld,
    people,
    worldData,
    fx,
    sound,
    onScore: addScore,
    onStressDelta: (delta) => {
      if (state.isRampage) return;
      state.stress = Math.max(0, Math.min(100, state.stress + delta));
      updateStressUI();
      if (state.stress <= 0) {
        triggerRampage();
      }
    },
    onMissionEvent: handleMissionEvent,
    onOpenCloseup: (type, interactable) => {
      state.activeCloseupInteractable = interactable;
      closeup.open(type);
    }
  });
  tools.selectTool(0);
}

function startMode(mode = 'timed') {
  if (sound) sound.unlock();
  if (closeup && closeup.isOpen()) closeup.close(false);

  state.mode = mode === 'free' ? 'free' : 'timed';
  state.score = 0;
  state.timeLeft = TIMED_DURATION_SEC;
  state.elapsedTime = 0;
  state.stress = 100;
  state.isRampage = false;
  state.rampageTimer = 0;
  state.combo = 0;
  state.comboTimer = 0;
  state.brokenPropsCount = 0;
  state.completedMissionsCount = 0;
  state.nearestInteractable = null;
  state.activeCloseupInteractable = null;

  resetWorldEntities();
  initMissions();
  buildToolBar();

  cameraYaw = 0;
  cameraPitch = 0.22;
  cameraDist = 4.4;
  camInitialized = false;
  smoothMoveVel.set(0, 0);
  forcedWorldVel = null;
  state.phase = 'playing';

  titleScreen.classList.add('hidden');
  endScreen.classList.add('hidden');
  pauseModal.classList.add('hidden');
  hud.classList.remove('hidden');
  if (sprinklerVignette) sprinklerVignette.classList.add('hidden');
  if (isTouchDevice && joystickZone) joystickZone.classList.add('visible');

  updateScoreUI();
  updateStressUI();
  updateTimerUI();
  updateComboUI();
  refreshToolBarUI();
}

function pauseGame() {
  if (state.phase !== 'playing') return;
  state.phase = 'paused';
  pauseModal.classList.remove('hidden');
}

function resumeGame() {
  if (state.phase !== 'paused') return;
  state.phase = 'playing';
  pauseModal.classList.add('hidden');
}

function backToTitle() {
  if (closeup && closeup.isOpen()) closeup.close(false);
  state.phase = 'title';
  hud.classList.add('hidden');
  pauseModal.classList.add('hidden');
  endScreen.classList.add('hidden');
  titleScreen.classList.remove('hidden');
  updateBestScoreUI();
}

function prepareEndSummaryData() {
  const isNewRecord = state.score > state.bestScore;
  if (isNewRecord) {
    state.bestScore = state.score;
    localStorage.setItem(BEST_SCORE_KEY, String(state.bestScore));
    updateBestScoreUI();
  }

  const matched = TITLES.find((t) => state.score >= t.minScore) || TITLES[TITLES.length - 1];
  const quote = END_QUOTES[Math.floor(Math.random() * END_QUOTES.length)];
  const peopleHit = people ? people.npcs.filter((n) => n.hitCount > 0).length : 0;

  state.lastEndSummary = {
    score: state.score,
    title: matched.title,
    subtitle: `${matched.sub} ${quote}`,
    stats: {
      people: peopleHit,
      props: state.brokenPropsCount,
      missions: state.completedMissionsCount
    },
    bestScore: state.bestScore,
    isNewRecord
  };

  if (endTitleEl) endTitleEl.textContent = matched.title;
  if (endSubtitleEl) endSubtitleEl.textContent = matched.sub;
  if (endNewRecordEl) endNewRecordEl.classList.toggle('hidden', !isNewRecord);
  if (statScoreEl) statScoreEl.textContent = formatMoney(state.score);
  if (statPeopleEl) statPeopleEl.textContent = String(peopleHit);
  if (statPropsEl) statPropsEl.textContent = String(state.brokenPropsCount);
  if (statMissionsEl) statMissionsEl.textContent = String(state.completedMissionsCount);
}

function showEndSummary() {
  if (!state.lastEndSummary) {
    prepareEndSummaryData();
  }
  state.phase = 'ended';
  hud.classList.add('hidden');
  pauseModal.classList.add('hidden');
  endScreen.classList.remove('hidden');
}

function triggerEndScreen() {
  if (state.phase === 'ended') return;
  if (closeup && closeup.isOpen()) closeup.close(false);
  prepareEndSummaryData();
  showEndSummary();
}

// ---------------------------------------------------------------------------
// Input Bindings
// ---------------------------------------------------------------------------
function bindEvents() {
  window.addEventListener('resize', () => {
    if (!renderer || !camera) return;
    camera.fov = getCameraFov();
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  btnStartTimed?.addEventListener('click', () => {
    sound?.playUiClick();
    startMode('timed');
  });
  btnStartFree?.addEventListener('click', () => {
    sound?.playUiClick();
    startMode('free');
  });

  btnMute?.addEventListener('click', () => {
    if (!sound) return;
    sound.unlock();
    sound.setMuted(!sound.isMuted());
    btnMute.textContent = sound.isMuted() ? '🔇' : '🔊';
  });

  btnPause?.addEventListener('click', () => {
    sound?.playUiClick();
    pauseGame();
  });
  btnResume?.addEventListener('click', () => {
    sound?.playUiClick();
    resumeGame();
  });
  btnRestart?.addEventListener('click', () => {
    sound?.playUiClick();
    startMode(state.mode);
  });
  btnBackTitle?.addEventListener('click', () => {
    sound?.playUiClick();
    backToTitle();
  });

  btnPlayAgain?.addEventListener('click', () => {
    sound?.playUiClick();
    startMode(state.mode);
  });
  btnPlayFree?.addEventListener('click', () => {
    sound?.playUiClick();
    startMode('free');
  });
  btnDownloadCard?.addEventListener('click', () => {
    if (state.lastEndSummary) {
      generateScoreCardPNG(state.lastEndSummary);
    }
  });

  attackBtn?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (state.phase === 'playing' && !closeup.isOpen() && people?.player) {
      applyMobileAimAssist();
      tools.executeAttack(people.player.pos, people.player.facing, state.isRampage);
    }
  });

  missionsToggleBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    state.missionsExpanded = !state.missionsExpanded;
    updateMissionCapsuleUI();
    if (sound) sound.playUiClick();
  });

  contextBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.phase === 'playing' && state.nearestInteractable && people?.player) {
      tools.executeContextAction(state.nearestInteractable, people.player.pos);
    }
  });

  // Keyboard
  window.addEventListener('keydown', (e) => {
    const code = e.code;
    keys.add(code);

    if (code === 'Escape') {
      if (closeup?.isOpen()) {
        closeup.close(true);
      } else if (state.phase === 'playing') {
        pauseGame();
      } else if (state.phase === 'paused') {
        resumeGame();
      }
      return;
    }

    if (state.phase !== 'playing' || closeup?.isOpen()) return;

    if (code >= 'Digit1' && code <= 'Digit7') {
      selectTool(Number(code.replace('Digit', '')) - 1);
    } else if (code === 'Space') {
      e.preventDefault();
      if (people?.player) {
        tools.executeAttack(people.player.pos, people.player.facing, state.isRampage);
      }
    } else if (code === 'KeyE') {
      if (state.nearestInteractable && people?.player) {
        tools.executeContextAction(state.nearestInteractable, people.player.pos);
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  // Mouse wheel to switch tools
  window.addEventListener('wheel', (e) => {
    if (state.phase !== 'playing' || closeup?.isOpen() || !tools) return;
    const dir = e.deltaY > 0 ? 1 : -1;
    const next = (tools.activeIndex + dir + TOOLS.length) % TOOLS.length;
    selectTool(next);
  }, { passive: true });

  // Canvas pointer drag for camera orbit & click to attack (multi-touch safe)
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => {
    if (state.phase !== 'playing' || closeup?.isOpen()) return;
    if (joyVec.active && e.pointerId === joyVec.pointerId) return;
    camDrag.active = true;
    camDrag.pointerId = e.pointerId;
    camDrag.lastX = e.clientX;
    camDrag.lastY = e.clientY;
    camDrag.moved = false;
  });

  window.addEventListener('pointermove', (e) => {
    if (!camDrag.active || e.pointerId !== camDrag.pointerId) return;
    const dx = e.clientX - camDrag.lastX;
    const dy = e.clientY - camDrag.lastY;
    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) camDrag.moved = true;
    cameraYaw -= dx * 0.006;
    cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * 0.004, 0.16, 0.72);
    camDrag.lastX = e.clientX;
    camDrag.lastY = e.clientY;
  });

  window.addEventListener('pointerup', (e) => {
    if (!camDrag.active || e.pointerId !== camDrag.pointerId) return;
    const wasClick = !camDrag.moved && e.button === 0;
    camDrag.active = false;
    camDrag.pointerId = null;
    if (wasClick && state.phase === 'playing' && !closeup?.isOpen() && people?.player) {
      if (isTouchDevice) applyMobileAimAssist();
      tools.executeAttack(people.player.pos, people.player.facing, state.isRampage);
    }
  });

  window.addEventListener('pointercancel', (e) => {
    if (camDrag.active && e.pointerId === camDrag.pointerId) {
      camDrag.active = false;
      camDrag.pointerId = null;
    }
  });

  // Mobile Generous Floating Virtual Thumbstick (multi-touch independent pointerId)
  if (joystickZone && joystickBase && joystickStick) {
    const maxR = 40;
    const deadzone = 0.12;

    const updateJoy = (clientX, clientY) => {
      let dx = clientX - joyVec.originX;
      let dy = clientY - joyVec.originY;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      joystickStick.style.transform = `translate(${dx}px, ${dy}px)`;
      const normDist = Math.min(1, dist / maxR);
      if (normDist < deadzone) {
        joyVec.x = 0;
        joyVec.y = 0;
      } else {
        const scaled = (normDist - deadzone) / (1 - deadzone);
        const dirX = dist > 0 ? dx / dist : 0;
        const dirY = dist > 0 ? dy / dist : 0;
        joyVec.x = dirX * scaled;
        joyVec.y = dirY * scaled;
      }
    };

    joystickZone.addEventListener('pointerdown', (e) => {
      if (joyVec.active) return;
      e.preventDefault();
      e.stopPropagation();
      joyVec.active = true;
      joyVec.pointerId = e.pointerId;
      joystickZone.classList.add('active');
      try {
        joystickZone.setPointerCapture(e.pointerId);
      } catch {}

      // Center floating joystick base smoothly under the user's thumb
      const zoneRect = joystickZone.getBoundingClientRect();
      const baseSize = 108;
      const clampedX = THREE.MathUtils.clamp(e.clientX - zoneRect.left, baseSize * 0.55, zoneRect.width - baseSize * 0.55);
      const clampedY = THREE.MathUtils.clamp(e.clientY - zoneRect.top, baseSize * 0.55, zoneRect.height - baseSize * 0.55);
      joystickBase.style.left = `${clampedX - baseSize / 2}px`;
      joystickBase.style.top = `${clampedY - baseSize / 2}px`;
      joystickBase.style.bottom = 'auto';

      joyVec.originX = zoneRect.left + clampedX;
      joyVec.originY = zoneRect.top + clampedY;
      updateJoy(e.clientX, e.clientY);
    });

    joystickZone.addEventListener('pointermove', (e) => {
      if (!joyVec.active || e.pointerId !== joyVec.pointerId) return;
      updateJoy(e.clientX, e.clientY);
    });

    const resetJoy = (e) => {
      if (!joyVec.active || e.pointerId !== joyVec.pointerId) return;
      joyVec.active = false;
      joyVec.pointerId = null;
      joyVec.x = 0;
      joyVec.y = 0;
      joystickZone.classList.remove('active');
      joystickStick.style.transform = 'translate(0px, 0px)';
      joystickBase.style.left = '';
      joystickBase.style.top = '';
      joystickBase.style.bottom = '';
    };
    joystickZone.addEventListener('pointerup', resetJoy);
    joystickZone.addEventListener('pointercancel', resetJoy);
  }
}

function applyMobileAimAssist() {
  const p = people?.player;
  if (!p || !people?.npcs) return;
  const fwdX = Math.sin(p.facing);
  const fwdZ = Math.cos(p.facing);
  const maxRange = 3.8;
  const minCos = Math.cos((75 * Math.PI) / 180); // ~75 deg cone in front

  let bestNpc = null;
  let bestDist = maxRange;
  for (const npc of people.npcs) {
    const dx = npc.pos.x - p.pos.x;
    const dz = npc.pos.z - p.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05 || dist > bestDist) continue;
    const dot = (dx / dist) * fwdX + (dz / dist) * fwdZ;
    if (dot >= minCos) {
      bestDist = dist;
      bestNpc = npc;
    }
  }

  if (bestNpc) {
    const targetYaw = Math.atan2(bestNpc.pos.x - p.pos.x, bestNpc.pos.z - p.pos.z);
    p.facing = targetYaw;
    p.group.rotation.y = targetYaw;
  }
}

// ---------------------------------------------------------------------------
// Update Loop
// ---------------------------------------------------------------------------
function updatePlayerMovement(dt) {
  const p = people?.player;
  if (!p) return;

  let moveX = 0;
  let moveZ = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;

  if (joyVec.active) {
    moveX += joyVec.x;
    moveZ += joyVec.y;
  }

  const len = Math.hypot(moveX, moveZ);
  let targetVx = 0;
  let targetVz = 0;
  let hasInput = false;

  if (forcedWorldVel) {
    targetVx = forcedWorldVel.vx;
    targetVz = forcedWorldVel.vz;
    const speedMag = Math.hypot(targetVx, targetVz);
    hasInput = speedMag > 0.05;
    if (hasInput) {
      const targetYaw = Math.atan2(targetVx, targetVz);
      let diff = targetYaw - p.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.facing += diff * Math.min(1, dt * 15);
    }
  } else if (len > 0.05) {
    hasInput = true;
    const mag = Math.min(1, len);
    const nx = (moveX / len) * mag;
    const nz = (moveZ / len) * mag;

    const sin = Math.sin(cameraYaw);
    const cos = Math.cos(cameraYaw);
    // Camera looks toward (-sin, 0, -cos), right is (cos, 0, -sin)
    const worldX = nx * cos + nz * sin;
    const worldZ = -nx * sin + nz * cos;

    targetVx = worldX * p.speed;
    targetVz = worldZ * p.speed;

    const targetYaw = Math.atan2(worldX, worldZ);
    let diff = targetYaw - p.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.facing += diff * Math.min(1, dt * 15);
  }

  // Silky-smooth acceleration & deceleration
  const accelRate = hasInput ? 16 : 14;
  const blend = 1 - Math.exp(-accelRate * dt);
  smoothMoveVel.x += (targetVx - smoothMoveVel.x) * blend;
  smoothMoveVel.y += (targetVz - smoothMoveVel.y) * blend;

  const resolve = worldData?.resolveCircleCollision;
  const resolveWc = people?.resolveWheelchairCollision ? (pos, r) => people.resolveWheelchairCollision(pos, r) : null;
  if (smoothMoveVel.lengthSq() > 0.002) {
    p.vel.set(smoothMoveVel.x, 0, smoothMoveVel.y);
    if (resolve || resolveWc) {
      const dx = p.vel.x * dt;
      const dz = p.vel.z * dt;
      const prevX = p.pos.x;
      p.pos.x += dx;
      resolve?.(p.pos, 0.38);
      resolveWc?.(p.pos, 0.38);
      if (Math.abs((p.pos.x - prevX) - dx) > 1e-4 && Math.abs(dx) > 1e-5) {
        smoothMoveVel.x = 0;
        p.vel.x = 0;
      }
      const prevZ = p.pos.z;
      p.pos.z += dz;
      resolve?.(p.pos, 0.38);
      resolveWc?.(p.pos, 0.38);
      if (Math.abs((p.pos.z - prevZ) - dz) > 1e-4 && Math.abs(dz) > 1e-5) {
        smoothMoveVel.y = 0;
        p.vel.z = 0;
      }
    } else {
      p.pos.addScaledVector(p.vel, dt);
    }
    p.pos.x = THREE.MathUtils.clamp(p.pos.x, WARD_BOUNDS.minX + 0.65, WARD_BOUNDS.maxX - 0.65);
    p.pos.z = THREE.MathUtils.clamp(p.pos.z, WARD_BOUNDS.minZ + 0.65, WARD_BOUNDS.maxZ - 0.65);
  } else {
    p.vel.set(0, 0, 0);
    resolve?.(p.pos, 0.38);
    resolveWc?.(p.pos, 0.38);
  }

  p.group.rotation.y = p.facing;
}

function updateFollowCamera(dt = 0.016) {
  const p = people?.player;
  if (!p) return;

  if (debugCameraCloseup === 'front' || debugCameraCloseup === 'back') {
    const baseAngle = p.facing + (debugCameraCloseup === 'front' ? 0.42 : Math.PI + 0.42);
    const dist = 2.0;
    camera.position.set(
      p.pos.x + Math.sin(baseAngle) * dist,
      1.35,
      p.pos.z + Math.cos(baseAngle) * dist
    );
    camera.lookAt(p.pos.x, 1.05, p.pos.z);
    return;
  }

  const horiz = Math.cos(cameraPitch) * cameraDist;
  const vert = Math.sin(cameraPitch) * cameraDist + 1.35;

  let targetCx = p.pos.x + Math.sin(cameraYaw) * horiz;
  let targetCy = vert;
  let targetCz = p.pos.z + Math.cos(cameraYaw) * horiz;

  targetCx = THREE.MathUtils.clamp(targetCx, WARD_BOUNDS.minX + 0.35, WARD_BOUNDS.maxX - 0.35);
  targetCz = THREE.MathUtils.clamp(targetCz, WARD_BOUNDS.minZ + 0.35, WARD_BOUNDS.maxZ - 0.35);

  if (worldData?.cameraOccluders?.length) {
    if (!updateFollowCamera._raycaster) {
      updateFollowCamera._raycaster = new THREE.Raycaster();
      updateFollowCamera._origin = new THREE.Vector3();
      updateFollowCamera._dir = new THREE.Vector3();
      updateFollowCamera._desired = new THREE.Vector3();
    }
    const raycaster = updateFollowCamera._raycaster;
    const origin = updateFollowCamera._origin.set(p.pos.x, 1.45, p.pos.z);
    const desired = updateFollowCamera._desired.set(targetCx, targetCy, targetCz);
    const dir = updateFollowCamera._dir.subVectors(desired, origin);
    const desiredDist = dir.length();
    if (desiredDist > 0.05) {
      dir.divideScalar(desiredDist);
      raycaster.set(origin, dir);
      raycaster.near = 0.05;
      raycaster.far = desiredDist;
      const hits = raycaster.intersectObjects(worldData.cameraOccluders, false);
      if (hits.length > 0 && hits[0].distance < desiredDist) {
        const safeDist = Math.max(1.15, hits[0].distance - 0.28);
        targetCx = origin.x + dir.x * safeDist;
        targetCy = Math.max(1.0, origin.y + dir.y * safeDist);
        targetCz = origin.z + dir.z * safeDist;
      }
    }
  }

  const targetLookX = p.pos.x - Math.sin(cameraYaw) * 1.4;
  const targetLookZ = p.pos.z - Math.cos(cameraYaw) * 1.4;

  if (!camInitialized) {
    smoothCamPos.set(targetCx, targetCy, targetCz);
    smoothCamLook.set(targetLookX, 1.35, targetLookZ);
    camInitialized = true;
  } else {
    const posBlend = 1 - Math.exp(-12 * dt);
    const lookBlend = 1 - Math.exp(-15 * dt);
    smoothCamPos.x += (targetCx - smoothCamPos.x) * posBlend;
    smoothCamPos.y += (targetCy - smoothCamPos.y) * posBlend;
    smoothCamPos.z += (targetCz - smoothCamPos.z) * posBlend;
    smoothCamLook.x += (targetLookX - smoothCamLook.x) * lookBlend;
    smoothCamLook.z += (targetLookZ - smoothCamLook.z) * lookBlend;
  }

  let cx = smoothCamPos.x;
  let cy = smoothCamPos.y;
  let cz = smoothCamPos.z;
  if (fx && fx.camPunch) {
    cx += fx.camPunch.x;
    cy += fx.camPunch.y;
    cz += fx.camPunch.z;
  }
  if (fx && fx.shakeIntensity > 0) {
    cx += (Math.random() - 0.5) * fx.shakeIntensity;
    cy += (Math.random() - 0.5) * fx.shakeIntensity;
    cz += (Math.random() - 0.5) * fx.shakeIntensity;
  }

  camera.position.set(cx, cy, cz);
  camera.lookAt(smoothCamLook.x, smoothCamLook.y, smoothCamLook.z);
}

function updateNearestInteractable() {
  const p = people?.player;
  if (!p || !worldData) return;

  let best = null;
  let bestDist = Infinity;
  for (const item of worldData.interactables) {
    if (item.cooldown > 0) continue;
    const d = Math.hypot(p.pos.x - item.pos.x, p.pos.z - item.pos.z);
    const maxRange = item.type === 'bed_raise' ? 3.4 : 2.35;
    if (d < maxRange && d < bestDist) {
      bestDist = d;
      best = item;
    }
  }

  state.nearestInteractable = best;
  if (contextBtn && contextLabelEl) {
    if (best) {
      contextLabelEl.textContent = best.label;
      contextBtn.classList.remove('hidden');
    } else {
      contextBtn.classList.add('hidden');
    }
  }
}

function checkBrokenProps() {
  if (!worldData) return;
  let brokenNow = 0;
  for (const prop of worldData.props) {
    if (prop.broken) brokenNow++;
  }
  if (brokenNow > state.brokenPropsCount) {
    const diff = brokenNow - state.brokenPropsCount;
    state.brokenPropsCount = brokenNow;
    for (let i = 0; i < diff; i++) {
      handleMissionEvent({ type: 'prop_broken' });
    }
  }
}

let lastFrameTime = performance.now();
let debugFreeze = false;

function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  if (!renderer || !scene || !camera) return;

  if (state.phase === 'title') {
    titleOrbitAngle += rawDt * 0.22;
    const r = 9.5;
    camera.position.set(Math.cos(titleOrbitAngle) * r, 3.3, Math.sin(titleOrbitAngle) * r);
    camera.lookAt(0, 1.1, 0);
    worldData?.updateWorld(rawDt);
    people?.update(rawDt, camera, []);
    renderer.render(scene, camera);
    return;
  }

  if (state.phase === 'ended') {
    renderer.render(scene, camera);
    return;
  }

  if (debugFreeze) {
    renderer.render(scene, camera);
    return;
  }

  if (state.phase === 'playing' && !closeup?.isOpen()) {
    const hitStopped = fx && fx.hitStopTimer > 0;
    const dt = hitStopped ? rawDt * 0.08 : rawDt;

    state.elapsedTime += dt;

    if (state.mode === 'timed') {
      state.timeLeft = Math.max(0, state.timeLeft - rawDt);
      updateTimerUI();
      if (state.timeLeft <= 0) {
        triggerEndScreen();
        renderer.render(scene, camera);
        return;
      }
    }

    if (state.isRampage) {
      state.rampageTimer -= rawDt;
      updateStressUI();
      if (state.rampageTimer <= 0) {
        state.isRampage = false;
        state.stress = 100;
        if (people?.player) {
          people.player.rampage = false;
          people.player.speed = 5.4;
        }
        updateStressUI();
        refreshToolBarUI();
      }
    }

    if (state.combo > 0) {
      state.comboTimer -= rawDt;
      if (state.comboTimer <= 0) {
        state.combo = 0;
        updateComboUI();
      }
    }

    updatePlayerMovement(dt);
    rapierWorld?.step();
    worldData?.updateWorld(dt);
    tools?.update(dt);
    fx?.update(dt, camera, worldData?.sprinklers || []);
    people?.update(dt, camera, fx?.puddles || []);
    checkBrokenProps();
    updateNearestInteractable();
    updateFollowCamera(rawDt);
  }

  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------
async function init() {
  try {
    updateBestScoreUI();

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdbeafe);
    scene.fog = new THREE.Fog(0xdbeafe, 22, 48);

    camera = new THREE.PerspectiveCamera(getCameraFov(), window.innerWidth / window.innerHeight, 0.1, 80);
    camera.position.set(0, 3.3, 9.5);

    sound = new SoundManager();
    closeup = new CloseupMiniGame({
      modalEl: closeupModal,
      canvasEl: closeupCanvas,
      titleEl: closeupTitleEl,
      progressEl: closeupProgressEl,
      closeBtnEl: closeupCloseBtn,
      sound,
      onComplete: ({ type, count, bonus }) => {
        if (state.activeCloseupInteractable) {
          state.activeCloseupInteractable.used = true;
          state.activeCloseupInteractable.cooldown = 18;
          state.activeCloseupInteractable = null;
        }
        addScore(bonus, type === 'drawer' ? '大鬧護理站抽屜' : '翻亂病人床旁櫃', people?.player?.pos);
        if (!state.isRampage) {
          state.stress = Math.max(0, state.stress - 18);
          updateStressUI();
          if (state.stress <= 0) triggerRampage();
        }
        handleMissionEvent({ type: 'context', contextType: type });
      }
    });

    await RAPIER.init();

    await loadAllAvatars((done, total) => {
      const pct = Math.round((done / Math.max(1, total)) * 85);
      if (loadingBar) loadingBar.style.width = `${pct}%`;
      if (loadingText) loadingText.textContent = `載入角色模型中 ${pct}%`;
    });

    if (loadingBar) loadingBar.style.width = '94%';
    if (loadingText) loadingText.textContent = '建立內科病房物理世界…';

    resetWorldEntities();
    bindEvents();

    if (loadingBar) loadingBar.style.width = '100%';
    if (loadingText) loadingText.textContent = '準備完成！';

    state.phase = 'title';
    loadingScreen.classList.add('hidden');
    loadingScreen.classList.remove('active');
    titleScreen.classList.remove('hidden');

    requestAnimationFrame(animate);
  } catch (err) {
    console.error('Failed to initialize Ward Meltdown:', err);
    if (loadingText) {
      loadingText.textContent = `載入失敗：${err?.message || err}`;
    }
  }
}

// ---------------------------------------------------------------------------
// Debug Hook
// ---------------------------------------------------------------------------
window.__WARD_DEBUG__ = {
  getState: () => ({
    phase: state.phase,
    mode: state.mode,
    score: state.score,
    bestScore: state.bestScore,
    timeLeft: state.timeLeft,
    stress: state.stress,
    isRampage: state.isRampage,
    combo: state.combo,
    brokenPropsCount: state.brokenPropsCount,
    completedMissionsCount: state.completedMissionsCount,
    activeTool: tools ? tools.getActiveTool().id : null,
    playerPos: people?.player ? { x: people.player.pos.x, y: people.player.pos.y, z: people.player.pos.z } : null,
    npcsCount: people?.npcs?.length || 0
  }),
  startMode: (mode) => startMode(mode),
  selectTool: (idx) => selectTool(idx),
  attack: () => {
    if (people?.player && tools) {
      return tools.executeAttack(people.player.pos, people.player.facing, state.isRampage);
    }
    return false;
  },
  movePlayerTo: (x, z, yaw = 0) => {
    if (!people?.player) return false;
    people.player.pos.set(x, 0, z);
    people.player.facing = yaw;
    people.player.group.rotation.y = yaw;
    updateNearestInteractable();
    updateFollowCamera();
    return true;
  },
  openCloseup: (type = 'drawer') => {
    closeup?.open(type);
  },
  swipeCloseupAll: () => {
    closeup?.swipeAll();
  },
  getCloseupDebug: () => closeup?.getDebugState() || null,
  hitNearestNpc: (toolId = 'kick') => {
    if (!people?.player || !people?.npcs?.length) return null;
    const pPos = people.player.pos;
    let bestNpc = null;
    let bestDistSq = Infinity;
    for (const npc of people.npcs) {
      if (npc.isBedridden) continue;
      const dx = npc.pos.x - pPos.x;
      const dz = npc.pos.z - pPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestNpc = npc;
      }
    }
    if (!bestNpc) return null;

    const dir = new THREE.Vector3().subVectors(bestNpc.pos, pPos).setY(0);
    if (dir.lengthSq() < 0.0001) {
      dir.set(Math.sin(people.player.facing), 0, Math.cos(people.player.facing));
    } else {
      dir.normalize();
    }

    const map = {
      kick: { reactionType: 'kick_launch', impulse: new THREE.Vector3(dir.x * 10, 4.6, dir.z * 10), opts: {} },
      chair: { reactionType: 'chair_dizzy', impulse: dir.clone().multiplyScalar(3.0), opts: {} },
      harrison: { reactionType: 'chair_dizzy', impulse: dir.clone().multiplyScalar(3.0), opts: {} },
      alcohol: { reactionType: 'sanitizer_slip', impulse: dir.clone().multiplyScalar(1.8), opts: {} },
      nhis: { reactionType: 'denial_kneel', impulse: dir.clone().multiplyScalar(1.4), opts: {} },
      laser: { reactionType: 'laser_blind', impulse: dir.clone().multiplyScalar(2.2), opts: { ignite: true } },
      syringe: { reactionType: 'syringe_hop_flee', impulse: new THREE.Vector3(dir.x * 0.65, 4.6, dir.z * 0.65), opts: {} },
      shout: { reactionType: 'megaphone_deafen', impulse: dir.clone().multiplyScalar(2.0), opts: {} }
    };
    const cfg = map[toolId] || map.kick;
    people.hitNpc(bestNpc, cfg.impulse, toolId, { ...cfg.opts, reactionType: cfg.reactionType });
    return {
      id: bestNpc.id,
      typeId: bestNpc.typeId,
      state: bestNpc.state,
      reactionType: bestNpc.reactionType,
      y: Number(bestNpc.pos.y.toFixed(3)),
      airborne: bestNpc.pos.y > 0.05 || (bestNpc.vel?.y || 0) > 0.2,
      stars: bestNpc.stars || 0
    };
  },
  getNpcReactions: () =>
    (people?.npcs || []).map((npc) => ({
      id: npc.id,
      typeId: npc.typeId,
      state: npc.state,
      reactionType: npc.reactionType || null,
      y: Number(npc.pos.y.toFixed(3)),
      airborne: npc.pos.y > 0.05 || (npc.vel?.y || 0) > 0.2,
      stars: npc.stars || 0
    })),
  triggerRampage: () => {
    triggerRampage();
  },
  triggerEndScreen: () => {
    triggerEndScreen();
  },
  showEndSummaryNow: () => {
    showEndSummary();
  },
  getInteractables: () =>
    (worldData?.interactables || []).map((i) => ({
      id: i.id,
      type: i.type,
      label: i.label,
      x: i.pos.x,
      z: i.pos.z,
      cooldown: i.cooldown
    })),
  setDebugFreeze: (on) => {
    debugFreeze = !!on;
    return debugFreeze;
  },
  getPoseDebug: () => {
    const p = people?.player;
    if (!p) return null;
    const v = new THREE.Vector3();
    const bone = (name) => {
      const b = p.bones?.[name];
      if (!b) return null;
      b.getWorldPosition(v);
      return { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3), rx: +b.rotation.x.toFixed(3), ry: +b.rotation.y.toFixed(3), rz: +b.rotation.z.toFixed(3) };
    };
    const chair = people.heldToolMeshes?.chair;
    let chairPos = null;
    if (chair) {
      chair.getWorldPosition(v);
      chairPos = { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3), visible: chair.visible };
    }
    return {
      animState: p.animState,
      attackTimer: p.attackTimer,
      attackDuration: p.attackDuration,
      activeToolId: p.activeToolId,
      facing: p.facing,
      head: bone("head"),
      rHand: bone("rHand"),
      lHand: bone("lHand"),
      rUpperArm: bone("rUpperArm"),
      chair: chairPos,
      containerVisible: people.heldToolContainer?.visible
    };
  },
  setCameraCloseup: (mode = 'off') => {
    debugCameraCloseup = mode === 'front' || mode === 'back' ? mode : 'off';
    updateFollowCamera(0.016);
    return debugCameraCloseup;
  },
  setPlayerWalking: (active) => {
    debugForceWalking = !!active;
    if (people?.player) {
      people.player.forceWalk = debugForceWalking;
    }
    return debugForceWalking;
  },
  getPlayerPos: () => (people?.player ? { x: people.player.pos.x, z: people.player.pos.z } : null),
  getSolidObstacles: () =>
    (worldData?.solidObstacles || []).map((o) => ({
      id: o.id,
      kind: o.kind,
      minX: o.minX,
      maxX: o.maxX,
      minZ: o.minZ,
      maxZ: o.maxZ
    })),
  setForcedWorldVelocity: (vx, vz) => {
    if (vx == null || vz == null || !Number.isFinite(vx) || !Number.isFinite(vz)) {
      forcedWorldVel = null;
      return null;
    }
    forcedWorldVel = { vx: Number(vx), vz: Number(vz) };
    return { ...forcedWorldVel };
  },
  getLaserDebug: () => {
    let tip = null;
    if (people?.laserTipAnchor) {
      people.syncPlayerHeldTool?.();
      people.laserTipAnchor.updateMatrixWorld(true);
      const v = new THREE.Vector3();
      people.laserTipAnchor.getWorldPosition(v);
      tip = { x: v.x, y: v.y, z: v.z };
    }
    const last = fx?.lastLaserBeam;
    return {
      tip,
      beamStart: last?.start ? { x: last.start.x, y: last.start.y, z: last.start.z } : null,
      beamEnd: last?.end ? { x: last.end.x, y: last.end.y, z: last.end.z } : null,
      active: Boolean(last?.active)
    };
  },
  getLastAttackHitCount: () => (tools ? tools.lastAttackHitCount : 0),
  triggerBedCatapult: (bedIdx = 0) => {
    const item = (worldData?.interactables || []).find(
      (i) => i.type === 'bed_raise' && (i.targetProp?.index === bedIdx || i.id === `ctx_bed_${bedIdx + 1}`)
    );
    if (!item || !tools || !people?.player) {
      return { launched: false, bedIndex: bedIdx };
    }
    item.cooldown = 0;
    const bedNpcBefore = (people.npcs || []).find((n) => n.bedIndex === bedIdx);
    const wasBedridden = !!(bedNpcBefore && bedNpcBefore.isBedridden);
    const bedPos = item.pos;
    if (camera) {
      const sideX = bedPos.x > 0 ? -3.0 : 3.0;
      camera.position.set(bedPos.x + sideX, 2.5, bedPos.z + 2.8);
      camera.lookAt(bedPos.x, 0.9, bedPos.z);
    }
    tools.executeContextAction(item, people.player.pos);
    return { launched: wasBedridden, bedIndex: bedIdx };
  },
  getBedriddenStatus: () =>
    (people?.npcs || [])
      .filter((n) => n.bedIndex !== undefined)
      .map((n) => ({
        bedIndex: n.bedIndex,
        isBedridden: !!n.isBedridden,
        pos: { x: n.pos.x, y: n.pos.y, z: n.pos.z }
      })),
  getBedDebug: () =>
    (worldData?.beds || []).map((b) => ({
      index: b.index,
      bedCode: b.bedCode,
      deckY: b.deck.position.y,
      restY: 0.45,
      raised: !!b.raised,
      pillarVisible: !!(b.pillar && b.pillar.visible)
    })),
  getFlyingBlankets: () =>
    (people?.flyingBlankets || []).map((fb) => ({
      visible: fb.mesh.visible,
      opacity: fb.mesh.material ? fb.mesh.material.opacity : 1,
      scale: fb.mesh.scale.x,
      rotX: fb.mesh.rotation.x,
      rotZ: fb.mesh.rotation.z
    })),
  getWheelchairDebug: () =>
    (people?.npcs || [])
      .filter((n) => n.typeId === 'wheelchair_patient')
      .map((n) => ({
        id: n.id,
        typeId: n.typeId,
        inWheelchair: !!n.inWheelchair,
        state: n.state,
        patientY: Number(n.pos.y.toFixed(3)),
        crawlMinY: n.crawlMinY === null || n.crawlMinY === undefined ? null : Number(n.crawlMinY.toFixed(3)),
        wheelchairDetached: !!n.wheelchairDetached,
        wheelchairMoved: Number((n.wheelchairMoved || 0).toFixed(3)),
        crawlDistance: Number((n.crawlDistance || 0).toFixed(3))
      })),
  hitWheelchairPatient: (toolId = 'kick') => {
    if (!people?.player || !people?.npcs?.length || !tools) return null;
    const pPos = people.player.pos;
    let target = null;
    let bestDistSq = Infinity;
    for (const npc of people.npcs) {
      if (npc.typeId !== 'wheelchair_patient' || !npc.inWheelchair) continue;
      const dx = npc.pos.x - pPos.x;
      const dz = npc.pos.z - pPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        target = npc;
      }
    }
    if (!target) return null;

    const toolIdx = TOOLS.findIndex((t) => t.id === toolId);
    if (toolIdx >= 0) {
      selectTool(toolIdx);
    }
    tools.cooldownTimer = 0;

    // Position player in front of the wheelchair patient and face them so real weapon hit fires cleanly
    const dir = new THREE.Vector3().subVectors(target.pos, pPos).setY(0);
    if (dir.lengthSq() < 0.0001) {
      dir.set(0, 0, 1);
    } else {
      dir.normalize();
    }
    people.player.pos.set(target.pos.x - dir.x * 1.35, 0, target.pos.z - dir.z * 1.35);
    people.player.facing = Math.atan2(dir.x, dir.z);
    people.player.group.rotation.y = people.player.facing;
    tools.executeAttack(people.player.pos, people.player.facing, state.isRampage);

    return {
      id: target.id,
      typeId: target.typeId,
      inWheelchair: !!target.inWheelchair,
      state: target.state,
      patientY: Number(target.pos.y.toFixed(3)),
      crawlMinY: target.crawlMinY === null || target.crawlMinY === undefined ? null : Number(target.crawlMinY.toFixed(3)),
      wheelchairDetached: !!target.wheelchairDetached,
      wheelchairMoved: Number((target.wheelchairMoved || 0).toFixed(3)),
      crawlDistance: Number((target.crawlDistance || 0).toFixed(3))
    };
  },
  getTitleRanks: () => TITLES.map((t) => ({ minScore: t.minScore, title: t.title, sub: t.sub })),
  hasReplayButton: () => {
    const rewatchBtn = document.getElementById('btn-rewatch-replay');
    const skipBtn = document.getElementById('btn-skip-replay');
    const replayEl = document.getElementById('replay-overlay');
    const isVisible = (el) => {
      if (!el) return false;
      if (el.classList.contains('hidden')) return false;
      const st = window.getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden';
    };
    return Boolean(rewatchBtn || skipBtn || isVisible(replayEl));
  },
  getMissionCapsule: () => {
    const rect = missionsToggleBtn ? missionsToggleBtn.getBoundingClientRect() : null;
    return {
      text: missionsCapsuleTextEl ? missionsCapsuleTextEl.textContent : '',
      height: rect ? Math.round(rect.height) : 0,
      collapsed: !state.missionsExpanded
    };
  }
};

init();
