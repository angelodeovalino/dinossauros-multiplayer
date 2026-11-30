import * as THREE from 'three';

function mat(color, roughness = 0.7, metalness = 0.1) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

// Cria placa 3D com Nome e Barra de Vida sobre os tanques
function createPlayerTag(name) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(5.5, 1.375, 1);
  sprite.position.set(0, 3.6, 0);

  function redraw(hp = 100, isHost = false) {
    ctx.clearRect(0, 0, 256, 64);

    // Nome + Coroa se for Host
    ctx.font = 'bold 20px Arial';
    ctx.textAlign = 'center';
    ctx.fillStyle = isHost ? '#ffd966' : '#ffffff';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 4;
    const label = (isHost ? '★ ' : '') + (name || 'Jogador');
    ctx.strokeText(label, 128, 24);
    ctx.fillText(label, 128, 24);

    // Fundo da barra de vida
    ctx.fillStyle = 'rgba(15, 25, 18, 0.85)';
    ctx.fillRect(38, 34, 180, 14);

    // Preenchimento da vida
    const pct = Math.max(0, Math.min(1, hp / 100));
    ctx.fillStyle = pct > 0.5 ? '#8ed45d' : (pct > 0.25 ? '#e6b845' : '#e65545');
    ctx.fillRect(40, 36, 176 * pct, 10);

    // Borda
    ctx.strokeStyle = '#ffffff88';
    ctx.lineWidth = 2;
    ctx.strokeRect(38, 34, 180, 14);

    texture.needsUpdate = true;
  }

  redraw(100, false);
  return { sprite, redraw };
}

// ==========================================
// 1. TANQUE DE GUERRA (Chassi + Torre + Canhão)
// ==========================================
export function createTankMesh(isRemote = false, playerName = '') {
  const root = new THREE.Group();

  const camoGreen = isRemote ? 0x3b6e8c : 0x4b5d3b;
  const camoBrown = isRemote ? 0x2c4c63 : 0x5c4938;
  const darkMetal = 0x222624;

  // Esteiras
  const trackGeo = new THREE.BoxGeometry(1.1, 0.9, 5.4);
  const leftTrack = new THREE.Mesh(trackGeo, mat(darkMetal, 0.9, 0.3));
  leftTrack.position.set(-1.6, 0.45, 0);
  leftTrack.castShadow = true;

  const rightTrack = new THREE.Mesh(trackGeo, mat(darkMetal, 0.9, 0.3));
  rightTrack.position.set(1.6, 0.45, 0);
  rightTrack.castShadow = true;

  const chassisGroup = new THREE.Group();
  chassisGroup.add(leftTrack, rightTrack);

  // Rodas
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 1.15, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (let z = -2.1; z <= 2.1; z += 1.05) {
    const wL = new THREE.Mesh(wheelGeo, mat(0x3a403d));
    wL.position.set(-1.6, 0.45, z);
    const wR = new THREE.Mesh(wheelGeo, mat(0x3a403d));
    wR.position.set(1.6, 0.45, z);
    chassisGroup.add(wL, wR);
  }

  // Chassi
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.95, 4.8), mat(camoGreen, 0.6, 0.2));
  hull.position.set(0, 0.85, 0);
  hull.castShadow = true;
  hull.receiveShadow = true;

  const frontArmor = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.6, 1.0), mat(camoBrown, 0.6, 0.2));
  frontArmor.position.set(0, 0.85, 2.3);
  frontArmor.rotation.x = 0.35;
  frontArmor.castShadow = true;

  const lightMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
  const lightL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.1), lightMat);
  lightL.position.set(-0.9, 1.0, 2.65);
  const lightR = lightL.clone();
  lightR.position.x = 0.9;

  chassisGroup.add(hull, frontArmor, lightL, lightR);
  root.add(chassisGroup);

  // Torre giratória
  const turretGroup = new THREE.Group();
  turretGroup.position.set(0, 1.55, -0.2);

  const turretBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 2.7), mat(camoGreen, 0.55, 0.25));
  turretBody.castShadow = true;

  const turretBustle = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.7, 1.1), mat(camoBrown, 0.6, 0.2));
  turretBustle.position.set(0, 0.05, -1.5);
  turretBustle.castShadow = true;

  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.3, 12), mat(darkMetal));
  cupola.position.set(-0.45, 0.55, -0.2);

  const barrelGroup = new THREE.Group();
  barrelGroup.position.set(0, 0.05, 1.3);

  const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.55, 0.6), mat(camoBrown));
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 3.6, 12), mat(camoGreen, 0.5, 0.4));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = 1.8;
  barrel.castShadow = true;

  const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.45), mat(darkMetal, 0.4, 0.5));
  muzzle.position.z = 3.6;

  barrelGroup.add(mantlet, barrel, muzzle);
  turretGroup.add(turretBody, turretBustle, cupola, barrelGroup);
  root.add(turretGroup);

  // Tag de nome e vida 3D (apenas para aliados remotos)
  let tag = null;
  if (isRemote) {
    tag = createPlayerTag(playerName);
    root.add(tag.sprite);
  }

  root.userData = { chassisGroup, turretGroup, barrelGroup, tag };
  return root;
}

// ==========================================
// 2. DINOSSAUROS (T-Rex, Tricerátops, Raptor)
// ==========================================
export function createDinoMesh(type) {
  const root = new THREE.Group();

  if (type === 'rex') {
    const skin = mat(0x5a4d3c, 0.8);
    const belly = mat(0x7c6f5b, 0.85);

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.0, 3.2), skin);
    body.position.set(0, 2.4, 0);
    body.rotation.x = -0.15;
    body.castShadow = true;

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.1, 2.0), skin);
    head.position.set(0, 3.6, 2.1);
    head.castShadow = true;

    const jaw = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.4, 1.7), belly);
    jaw.position.set(0, 2.95, 2.0);
    jaw.rotation.x = 0.25;

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.8, 3.8, 8), skin);
    tail.rotation.x = -Math.PI / 2 - 0.1;
    tail.position.set(0, 2.2, -3.1);
    tail.castShadow = true;

    const legGeo = new THREE.BoxGeometry(0.6, 2.0, 0.8);
    const legL = new THREE.Mesh(legGeo, skin);
    legL.position.set(-0.75, 1.0, -0.2);
    legL.castShadow = true;
    const legR = legL.clone();
    legR.position.x = 0.75;

    const armGeo = new THREE.BoxGeometry(0.25, 0.7, 0.25);
    const armL = new THREE.Mesh(armGeo, belly);
    armL.position.set(-0.85, 2.2, 1.3);
    armL.rotation.x = 0.6;
    const armR = armL.clone();
    armR.position.x = 0.85;

    root.add(body, head, jaw, tail, legL, legR, armL, armR);
    root.userData = { legL, legR, jaw };
    root.scale.setScalar(1.15);

  } else if (type === 'triceratops') {
    const skin = mat(0x7d6552, 0.85);
    const hornMat = mat(0xe3dcc8, 0.4);

    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.7, 3.2), skin);
    body.position.set(0, 1.5, 0);
    body.castShadow = true;

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.5), skin);
    head.position.set(0, 1.5, 2.1);
    head.castShadow = true;

    const frill = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.2, 0.3, 12), mat(0x695140, 0.8));
    frill.rotation.x = Math.PI / 2 - 0.35;
    frill.position.set(0, 2.1, 1.45);
    frill.castShadow = true;

    const hornGeo = new THREE.ConeGeometry(0.14, 1.5, 8);
    hornGeo.rotateX(Math.PI / 2);
    const hornL = new THREE.Mesh(hornGeo, hornMat);
    hornL.position.set(-0.45, 2.0, 2.8);
    const hornR = hornL.clone();
    hornR.position.x = 0.45;

    const noseHorn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.6, 8), hornMat);
    noseHorn.rotation.x = Math.PI / 2 - 0.4;
    noseHorn.position.set(0, 1.6, 2.95);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.2, 8), skin);
    tail.rotation.x = -Math.PI / 2 + 0.2;
    tail.position.set(0, 1.4, -2.4);

    const legGeo = new THREE.BoxGeometry(0.5, 1.2, 0.55);
    const fl = new THREE.Mesh(legGeo, skin); fl.position.set(-0.75, 0.6, 1.0);
    const fr = fl.clone(); fr.position.x = 0.75;
    const bl = fl.clone(); bl.position.z = -1.0;
    const br = fr.clone(); br.position.z = -1.0;

    root.add(body, head, frill, hornL, hornR, noseHorn, tail, fl, fr, bl, br);
    root.userData = { legL: fl, legR: fr, legBL: bl, legBR: br };

  } else {
    const feathers = mat(0x2f3b38, 0.75);
    const headSkin = mat(0xb86b58, 0.7);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.95, 1.8), feathers);
    body.position.set(0, 1.35, 0);
    body.castShadow = true;

    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.8, 0.5), feathers);
    neck.position.set(0, 1.85, 0.95);
    neck.rotation.x = 0.4;

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.45, 1.1), headSkin);
    head.position.set(0, 2.15, 1.45);
    head.castShadow = true;

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 2.6), feathers);
    tail.position.set(0, 1.45, -2.0);
    tail.castShadow = true;

    const legGeo = new THREE.BoxGeometry(0.3, 1.2, 0.35);
    const legL = new THREE.Mesh(legGeo, headSkin);
    legL.position.set(-0.4, 0.6, -0.1);
    const legR = legL.clone();
    legR.position.x = 0.4;

    root.add(body, neck, head, tail, legL, legR);
    root.userData = { legL, legR };
    root.scale.setScalar(0.9);
  }

  return root;
}

// ==========================================
// 3. ÁRVORES E PEDRAS
// ==========================================
export function createTreeMesh() {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.65, 3.5, 7), mat(0x4a3728, 0.9));
  trunk.position.y = 1.75;
  trunk.castShadow = true;

  const foliageColors = [0x294a2c, 0x365b31, 0x456a36];
  const color = foliageColors[Math.floor(Math.random() * foliageColors.length)];
  const leaves = new THREE.Mesh(new THREE.DodecahedronGeometry(2.4, 1), mat(color, 0.8));
  leaves.position.y = 4.5;
  leaves.castShadow = true;

  group.add(trunk, leaves);
  group.scale.setScalar(0.8 + Math.random() * 0.7);
  return group;
}

export function createRockMesh() {
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), mat(0x657267, 0.9));
  rock.scale.set(1 + Math.random(), 0.6 + Math.random() * 0.4, 1 + Math.random());
  rock.rotation.y = Math.random() * Math.PI;
  rock.position.y = 0.4;
  rock.castShadow = true;
  rock.receiveShadow = true;
  return rock;
}