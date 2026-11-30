import * as THREE from 'three';
import { WORLD_SIZE } from './config.js';
import { createTankMesh, createDinoMesh, createTreeMesh, createRockMesh } from './models.js';
import { NetworkManager } from './network.js';

const $ = id => document.getElementById(id);
const net = new NetworkManager();

// ==========================================
// 1. CENA, CÂMERA E ILUMINAÇÃO 3D
// ==========================================
const container = $("canvas-container");
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87a896);
scene.fog = new THREE.FogExp2(0x87a896, 0.0085);

const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 300);
camera.position.set(0, 26, 24);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

const hemiLight = new THREE.HemisphereLight(0xdff5e1, 0x3b4d2b, 0.85);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xfff4d6, 1.4);
dirLight.position.set(40, 70, 30);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(2048, 2048);
dirLight.shadow.camera.near = 10;
dirLight.shadow.camera.far = 180;
const d = 75;
dirLight.shadow.camera.left = -d;
dirLight.shadow.camera.right = d;
dirLight.shadow.camera.top = d;
dirLight.shadow.camera.bottom = -d;
scene.add(dirLight);
scene.add(dirLight.target);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE),
  new THREE.MeshStandardMaterial({ color: 0x3a5431, roughness: 0.9 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(WORLD_SIZE, 48, 0x2b4024, 0x2b4024);
grid.position.y = 0.02;
grid.material.opacity = 0.25;
grid.material.transparent = true;
scene.add(grid);

// ==========================================
// 2. ESTADO DO JOGO E ENTIDADES
// ==========================================
const tankState = {
  x: 0, z: 0,
  bodyAngle: 0,
  turretAngle: 0,
  hp: 100,
  alive: true,
  respawnTimer: 0,
  cd: 0,
  inv: 0,
  recoil: 0
};

const playerTankMesh = createTankMesh(false);
scene.add(playerTankMesh);

const remoteTankMeshes = {}; // id -> { mesh, lastHp, lastHost }
const dinos = [];
const shots = [];
const particles = [];

const keys = {};
const mouseNDC = new THREE.Vector2();
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.5);
const aimPoint = new THREE.Vector3();

let running = false, paused = false, elapsed = 0, score = 0, spawnTimer = 1, shake = 0, mouseDown = false;

function rand(a, b) { return a + Math.random() * (b - a); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function dist2D(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
function timeFmt(t) { return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(Math.floor(t % 60)).padStart(2, "0"); }

function initWorld() {
  const half = WORLD_SIZE / 2 - 8;
  for (let i = 0; i < 95; i++) {
    const x = rand(-half, half), z = rand(-half, half);
    if (Math.hypot(x, z) < 15) continue;
    const tree = createTreeMesh();
    tree.position.set(x, 0, z);
    scene.add(tree);
  }
  for (let i = 0; i < 45; i++) {
    const x = rand(-half, half), z = rand(-half, half);
    if (Math.hypot(x, z) < 12) continue;
    const rock = createRockMesh();
    rock.position.set(x, 0, z);
    scene.add(rock);
  }
}

// ==========================================
// 3. MECÂNICAS (TIRO, DANO, RESPAWN E SPAWN)
// ==========================================
function burst(x, y, z, colorHex, count = 10) {
  const geo = new THREE.BoxGeometry(0.35, 0.35, 0.35);
  const mat = new THREE.MeshBasicMaterial({ color: colorHex });
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    const a = rand(0, Math.PI * 2);
    const spd = rand(4, 16);
    particles.push({
      mesh,
      vx: Math.cos(a) * spd,
      vy: rand(4, 12),
      vz: Math.sin(a) * spd,
      l: rand(0.25, 0.6)
    });
  }
}

function takeDamage(amount) {
  if (!tankState.alive || tankState.inv > 0) return;

  tankState.hp = Math.max(0, tankState.hp - amount);
  tankState.inv = 0.45;
  shake = 0.85;
  burst(tankState.x, 1.5, tankState.z, 0xe66b45, 8);

  if (tankState.hp <= 0) {
    tankState.alive = false;
    tankState.respawnTimer = 5.0; // 5 segundos para renascer
    playerTankMesh.visible = false;
    burst(tankState.x, 1.8, tankState.z, 0xff5533, 28);

    if (net.online) {
      net.updateMyPlayer(tankState);
      net.evaluateHostSuccession(); // Passa o admin imediatamente se eu era o host
    }
  }
}

function respawnPlayer() {
  const half = WORLD_SIZE / 2 - 20;
  tankState.x = rand(-half, half);
  tankState.z = rand(-half, half);
  tankState.hp = 100;
  tankState.alive = true;
  tankState.inv = 2.5; // 2.5s de escudo ao renascer
  playerTankMesh.visible = true;
  burst(tankState.x, 1.5, tankState.z, 0x8ed45d, 16);

  $("message").textContent = net.online
    ? `Sala ${net.roomPin} · ${net.isHost ? "Você é Admin" : "Cooperativo"}`
    : "Tanque reparado! De volta ao combate.";

  if (net.online) net.updateMyPlayer(tankState);
}

function spawnDino(forcedData = null) {
  let data = forcedData;
  if (!data) {
    const a = rand(0, Math.PI * 2);
    const r = rand(42, 65);
    const roll = Math.random();
    const type = roll < 0.50 ? 'raptor' : (roll < 0.80 ? 'triceratops' : 'rex');

    const stats = {
      raptor:      { r: 1.4, hp: 2, s: 11.5, damage: 12 },
      triceratops: { r: 2.1, hp: 5, s: 8.2,  damage: 20 },
      rex:         { r: 2.4, hp: 7, s: 7.4,  damage: 28 }
    }[type];

    // Nasce perto de algum jogador vivo
    const targets = getAliveTargets();
    const anchor = targets.length > 0 ? targets[Math.floor(Math.random() * targets.length)] : tankState;

    const half = WORLD_SIZE / 2 - 4;
    data = {
      id: Math.random().toString(36).slice(2),
      type,
      x: clamp(anchor.x + Math.cos(a) * r, -half, half),
      z: clamp(anchor.z + Math.sin(a) * r, -half, half),
      a: 0,
      ...stats
    };
  }

  const mesh = createDinoMesh(data.type);
  mesh.position.set(data.x, 0, data.z);
  scene.add(mesh);

  dinos.push({ ...data, hit: 0, cd: 0, anim: rand(0, 10), mesh });
}

function getAliveTargets() {
  const list = [];
  if (tankState.alive) {
    list.push({ id: net.uid || 'local', x: tankState.x, z: tankState.z, isLocal: true });
  }
  if (net.online) {
    for (const id in net.netPlayers) {
      if (id === net.uid) continue;
      const p = net.netPlayers[id];
      if (p && p.alive !== false) {
        list.push({ id, x: p.x, z: p.z, isLocal: false });
      }
    }
  }
  return list;
}

function createShotVisual(x, z, vx, vz, damage = 2) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffda66 })
  );
  mesh.position.set(x, 1.6, z);
  scene.add(mesh);
  shots.push({ x, z, vx, vz, l: 1.2, damage, mesh });
}

function fire() {
  if (!running || paused || !tankState.alive || tankState.cd > 0) return;
  tankState.cd = 0.28;
  tankState.recoil = 0.65;

  const a = tankState.turretAngle;
  const muzzleDist = 4.6;
  const sx = tankState.x + Math.sin(a) * muzzleDist;
  const sz = tankState.z + Math.cos(a) * muzzleDist;
  const speed = 68;
  const vx = Math.sin(a) * speed;
  const vz = Math.cos(a) * speed;

  createShotVisual(sx, sz, vx, vz, 2);
  burst(sx, 1.6, sz, 0xffd98a, 5);

  if (net.online) {
    net.sendShot({ x: sx, z: sz, vx, vz, damage: 2 });
  }
}

// ==========================================
// 4. CONTROLE DE PARTIDA E MULTIPLAYER
// ==========================================
function startSession() {
  tankState.x = rand(-15, 15);
  tankState.z = rand(-15, 15);
  tankState.bodyAngle = 0;
  tankState.turretAngle = 0;
  tankState.hp = 100;
  tankState.alive = true;
  tankState.respawnTimer = 0;
  tankState.cd = 0;
  tankState.inv = 2.0;
  playerTankMesh.visible = true;

  if (!net.online || net.isHost) {
    dinos.forEach(d => scene.remove(d.mesh));
    shots.forEach(s => scene.remove(s.mesh));
    particles.forEach(p => scene.remove(p.mesh));
    dinos.length = shots.length = particles.length = 0;
    elapsed = score = 0;
    spawnTimer = 1;
  }

  running = true;
  paused = false;

  $("overlay").classList.add("hidden");
  $("pause").textContent = "Ⅱ Pausar";
  $("message").textContent = net.online
    ? `Sala ${net.roomPin} · ${net.isHost ? "Você é Admin" : "Cooperativo"}`
    : "Sobreviva. Os dinossauros estão vindo!";

  if (net.online && net.isHost) publishGameState(true);
}

function publishGameState(force = false) {
  net.publishState({
    elapsed,
    score,
    dinos: dinos.map(d => ({
      id: d.id, type: d.type, x: d.x, z: d.z, a: d.a, hp: d.hp, s: d.s, r: d.r, damage: d.damage
    }))
  }, force);
}

net.onRemoteShot = (b) => {
  createShotVisual(b.x, b.z, b.vx, b.vz, b.damage || 2);
};

net.onRemoteDamage = (amount) => {
  takeDamage(amount);
};

net.onHostChanged = (nowHost) => {
  if (nowHost) {
    $("message").textContent = `Sala ${net.roomPin} · Você assumiu como Admin!`;
    publishGameState(true);
  } else {
    $("message").textContent = `Sala ${net.roomPin} · Novo Admin assumiu a sala`;
  }
};

net.onStateReceived = (state) => {
  elapsed = state.elapsed || 0;
  score = state.score || 0;

  if (Array.isArray(state.dinos)) {
    const incomingIds = new Set(state.dinos.map(d => d.id));
    for (let i = dinos.length - 1; i >= 0; i--) {
      if (!incomingIds.has(dinos[i].id)) {
        scene.remove(dinos[i].mesh);
        dinos.splice(i, 1);
      }
    }
    state.dinos.forEach(sd => {
      const local = dinos.find(d => d.id === sd.id);
      if (local) {
        local.x = sd.x;
        local.z = sd.z;
        local.a = sd.a;
        local.hp = sd.hp;
      } else {
        spawnDino(sd);
      }
    });
  }
};

// ==========================================
// 5. LOOP DE ATUALIZAÇÃO (FÍSICA E ANIMAÇÃO)
// ==========================================
function update(dt) {
  const half = WORLD_SIZE / 2 - 3;

  // Gerencia contagem de Respawn se estiver destruído
  if (!tankState.alive) {
    tankState.respawnTimer -= dt;
    $("message").textContent = `Tanque destruído! Renascendo em ${Math.ceil(tankState.respawnTimer)}s...`;
    if (tankState.respawnTimer <= 0) {
      respawnPlayer();
    }
  }

  // Apenas o Host atual spawna novos dinossauros e avança o relógio
  if (!net.online || net.isHost) {
    elapsed += dt;
    spawnTimer -= dt;
    const maxDinos = Math.min(24, 6 + Math.floor(elapsed / 12));
    if (spawnTimer <= 0 && dinos.length < maxDinos) {
      spawnDino();
      spawnTimer = Math.max(0.5, 2.0 - elapsed / 150);
    }
  }

  tankState.cd = Math.max(0, tankState.cd - dt);
  tankState.inv = Math.max(0, tankState.inv - dt);
  tankState.recoil = Math.max(0, tankState.recoil - dt * 3.5);

  // Movimento e tiro apenas se estiver vivo
  if (tankState.alive) {
    let dx = 0, dz = 0;
    if (keys.w || keys.arrowup) dz -= 1;
    if (keys.s || keys.arrowdown) dz += 1;
    if (keys.a || keys.arrowleft) dx -= 1;
    if (keys.d || keys.arrowright) dx += 1;

    if (dx || dz) {
      const len = Math.hypot(dx, dz);
      dx /= len; dz /= len;
      tankState.x = clamp(tankState.x + dx * 18 * dt, -half, half);
      tankState.z = clamp(tankState.z + dz * 18 * dt, -half, half);

      const targetBodyAngle = Math.atan2(dx, dz);
      let diff = targetBodyAngle - tankState.bodyAngle;
      while (diff < -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      tankState.bodyAngle += diff * Math.min(1, dt * 10);
    }

    raycaster.setFromCamera(mouseNDC, camera);
    if (raycaster.ray.intersectPlane(groundPlane, aimPoint)) {
      tankState.turretAngle = Math.atan2(aimPoint.x - tankState.x, aimPoint.z - tankState.z);
    }

    if (mouseDown || keys[" "]) fire();

    // Pisca sutilmente durante invulnerabilidade de respawn
    playerTankMesh.visible = tankState.inv > 0 ? Math.floor(tankState.inv * 14) % 2 === 0 : true;
    playerTankMesh.position.set(tankState.x, 0, tankState.z);
    playerTankMesh.userData.chassisGroup.rotation.y = tankState.bodyAngle;
    playerTankMesh.userData.turretGroup.rotation.y = tankState.turretAngle;
    playerTankMesh.userData.barrelGroup.position.z = 1.3 - tankState.recoil;
  }

  // Atualiza Tanques Remotos e suas Barrinhas de Vida 3D
  for (const id in remoteTankMeshes) {
    if (!net.netPlayers[id]) {
      scene.remove(remoteTankMeshes[id].mesh);
      delete remoteTankMeshes[id];
    }
  }

  for (const id in net.netPlayers) {
    if (id === net.uid) continue;
    const p = net.netPlayers[id];
    if (!p) continue;

    if (!remoteTankMeshes[id]) {
      const mesh = createTankMesh(true, p.name);
      scene.add(mesh);
      remoteTankMeshes[id] = { mesh, lastHp: -1, lastHost: null };
    }

    const entry = remoteTankMeshes[id];
    const rm = entry.mesh;
    rm.visible = p.alive !== false;

    if (rm.visible) {
      rm.position.set(p.x, 0, p.z);
      rm.userData.chassisGroup.rotation.y = p.bodyAngle || 0;
      rm.userData.turretGroup.rotation.y = p.turretAngle || 0;

      const hp = p.hp !== undefined ? p.hp : 100;
      const isPlayerHost = id === net.currentHostId;
      if (entry.lastHp !== hp || entry.lastHost !== isPlayerHost) {
        entry.lastHp = hp;
        entry.lastHost = isPlayerHost;
        rm.userData.tag.redraw(hp, isPlayerHost);
      }
    }
  }

  // Atualiza Dinossauros (perseguem o jogador vivo mais próximo)
  const aliveTargets = getAliveTargets();

  for (let i = dinos.length - 1; i >= 0; i--) {
    const d = dinos[i];
    d.anim += dt * d.s * 1.4;
    d.cd = Math.max(0, d.cd - dt);

    if ((!net.online || net.isHost) && aliveTargets.length > 0) {
      // Encontra o jogador vivo mais próximo
      let nearest = aliveTargets[0];
      let bestDist = dist2D(d, nearest);
      for (let t = 1; t < aliveTargets.length; t++) {
        const candidateDist = dist2D(d, aliveTargets[t]);
        if (candidateDist < bestDist) {
          bestDist = candidateDist;
          nearest = aliveTargets[t];
        }
      }

      const a = Math.atan2(nearest.x - d.x, nearest.z - d.z);
      d.a = a;

      if (bestDist > d.r + 2.2) {
        d.x += Math.sin(a) * d.s * dt;
        d.z += Math.cos(a) * d.s * dt;
      } else if (d.cd <= 0) {
        d.cd = 0.9;
        if (nearest.isLocal) {
          takeDamage(d.damage);
        } else {
          net.sendDamage(nearest.id, d.damage);
        }
      }
    }

    d.mesh.position.set(d.x, Math.abs(Math.sin(d.anim)) * 0.25, d.z);
    d.mesh.rotation.y = d.a;
    if (d.mesh.userData.legL) {
      d.mesh.userData.legL.rotation.x = Math.sin(d.anim) * 0.55;
      d.mesh.userData.legR.rotation.x = -Math.sin(d.anim) * 0.55;
    }
  }

  // Atualiza Projéteis
  for (let i = shots.length - 1; i >= 0; i--) {
    const b = shots[i];
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.l -= dt;
    b.mesh.position.set(b.x, 1.6, b.z);

    if (b.l <= 0) {
      scene.remove(b.mesh);
      shots.splice(i, 1);
      continue;
    }

    if (!net.online || net.isHost) {
      let hitIndex = -1;
      for (let j = 0; j < dinos.length; j++) {
        if (dist2D(b, dinos[j]) < dinos[j].r + 0.6) {
          hitIndex = j;
          break;
        }
      }
      if (hitIndex >= 0) {
        const d = dinos[hitIndex];
        d.hp -= b.damage;
        burst(b.x, 1.6, b.z, 0xffd18a, 5);
        scene.remove(b.mesh);
        shots.splice(i, 1);

        if (d.hp <= 0) {
          burst(d.x, 1.8, d.z, 0xb77d54, 16);
          scene.remove(d.mesh);
          dinos.splice(hitIndex, 1);
          score++;
        }
      }
    }
  }

  // Partículas 3D
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.vy -= 25 * dt;
    p.l -= dt;
    p.mesh.scale.setScalar(Math.max(0.01, p.l * 2));
    if (p.l <= 0) {
      scene.remove(p.mesh);
      particles.splice(i, 1);
    }
  }

  // Câmera acompanha seu tanque (ou o primeiro aliado vivo enquanto você renasce)
  let camTargetX = tankState.x;
  let camTargetZ = tankState.z;
  if (!tankState.alive && aliveTargets.length > 0) {
    camTargetX = aliveTargets[0].x;
    camTargetZ = aliveTargets[0].z;
  }

  shake = Math.max(0, shake - dt * 2.5);
  const sx = shake ? rand(-shake, shake) : 0;
  const sz = shake ? rand(-shake, shake) : 0;

  camera.position.lerp(new THREE.Vector3(camTargetX + sx, 25, camTargetZ + 23 + sz), 0.12);
  camera.lookAt(camTargetX, 1, camTargetZ);

  dirLight.position.set(camTargetX + 40, 70, camTargetZ + 30);
  dirLight.target.position.set(camTargetX, 0, camTargetZ);

  // Atualiza HUD individual
  $("time").textContent = timeFmt(elapsed);
  $("kills").textContent = score;
  $("healthText").textContent = Math.ceil(tankState.hp) + "%";
  $("healthFill").style.width = tankState.hp + "%";
}

// ==========================================
// 6. EVENTOS DE INTERFACE E LOOP PRINCIPAL
// ==========================================
function status(t) { $("status").textContent = t; }

$("create").onclick = async () => {
  try {
    status("Criando sala...");
    const pin = await net.createRoom($("name").value.trim(), tankState);
    status(`Conectado! PIN: ${pin}`);
    startSession();
  } catch (e) { status(e.message); }
};

$("join").onclick = async () => {
  const p = $("pin").value.trim();
  if (!/^\d{6}$/.test(p)) { status("Digite um PIN de 6 dígitos."); return; }
  try {
    status("Entrando...");
    await net.connect();
    await net.enterRoom(p, $("name").value.trim(), tankState);
    status(`Conectado! PIN: ${p}`);
    startSession();
  } catch (e) { status(e.message); }
};

$("solo").onclick = () => { net.online = false; startSession(); };
$("pause").onclick = () => {
  if (running) {
    paused = !paused;
    $("pause").textContent = paused ? "▶ Continuar" : "Ⅱ Pausar";
  }
};

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

addEventListener("keydown", e => {
  keys[e.key.toLowerCase()] = true;
  if (e.key === " " || e.key.startsWith("Arrow")) e.preventDefault();
});
addEventListener("keyup", e => keys[e.key.toLowerCase()] = false);

container.addEventListener("mousemove", e => {
  const rect = renderer.domElement.getBoundingClientRect();
  mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
});
container.addEventListener("mousedown", e => { if (e.button === 0) mouseDown = true; });
addEventListener("mouseup", () => mouseDown = false);
container.addEventListener("contextmenu", e => e.preventDefault());

document.querySelectorAll("[data-key]").forEach(b => {
  const k = b.dataset.key;
  b.addEventListener("pointerdown", e => { e.preventDefault(); keys[k] = true; b.setPointerCapture(e.pointerId); });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(ev => b.addEventListener(ev, () => keys[k] = false));
});
$("fire").addEventListener("pointerdown", e => { e.preventDefault(); mouseDown = true; });
["pointerup", "pointercancel", "lostpointercapture"].forEach(ev => $("fire").addEventListener(ev, () => mouseDown = false));

setInterval(() => {
  if (net.online && running && !paused) {
    net.updateMyPlayer(tankState);
    if (net.isHost) publishGameState();
  }
}, 150);

let lastTime = 0;
function loop(ts) {
  const dt = Math.min((ts - lastTime) / 1000, 0.05);
  lastTime = ts;
  if (running && !paused) update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

initWorld();
requestAnimationFrame(loop);