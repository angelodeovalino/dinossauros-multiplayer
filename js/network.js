import { firebaseConfig, firebaseReady } from './config.js';

export class NetworkManager {
  constructor() {
    this.db = null;
    this.auth = null;
    this.online = false;
    this.roomPin = null;
    this.uid = null;
    this.isHost = false;
    this.currentHostId = null;

    this.roomRef = null;
    this.playersRef = null;
    this.stateRef = null;
    this.playerRef = null;

    this.netPlayers = {};
    this.seenEvents = {};
    this.lastStateSent = 0;

    this.onRemoteShot = null;
    this.onRemoteDamage = null;
    this.onStateReceived = null;
    this.onHostChanged = null;
  }

  async connect() {
    if (!firebaseReady()) {
      throw new Error("Configure o Firebase em js/config.js para jogar online.");
    }
    if (!this.auth) {
      firebase.initializeApp(firebaseConfig);
      this.auth = firebase.auth();
      this.db = firebase.database();
    }
    if (!this.auth.currentUser) {
      await this.auth.signInAnonymously();
    }
    this.uid = this.auth.currentUser.uid;
  }

  async createRoom(playerName, initialPos) {
    await this.connect();
    let pin, ref, snap;
    do {
      pin = String(Math.floor(100000 + Math.random() * 900000));
      ref = this.db.ref("rooms/" + pin);
      snap = await ref.once("value");
    } while (snap.exists());

    await ref.set({ host: this.uid, createdAt: Date.now() });
    await this.enterRoom(pin, playerName, initialPos);
    return pin;
  }

  async enterRoom(pin, playerName, initialPos) {
    this.roomRef = this.db.ref("rooms/" + pin);
    const snap = await this.roomRef.once("value");
    if (!snap.exists()) throw new Error("Sala não encontrada.");

    this.roomPin = pin;
    this.currentHostId = snap.val().host;
    this.isHost = this.currentHostId === this.uid;

    this.playersRef = this.roomRef.child("players");
    this.stateRef = this.roomRef.child("state");
    this.playerRef = this.playersRef.child(this.uid);

    // Registra ordem de entrada (joinedAt) para sucessão automática de admin
    await this.playerRef.set({
      name: playerName || "Jogador",
      x: initialPos.x,
      z: initialPos.z,
      bodyAngle: 0,
      turretAngle: 0,
      hp: 100,
      alive: true,
      joinedAt: firebase.database.ServerValue.TIMESTAMP
    });
    this.playerRef.onDisconnect().remove();

    // Monitora quem é o Host oficial da sala
    this.roomRef.child("host").on("value", s => {
      const newHost = s.val();
      const wasHost = this.isHost;
      this.currentHostId = newHost;
      this.isHost = newHost === this.uid;

      if (wasHost !== this.isHost && this.onHostChanged) {
        this.onHostChanged(this.isHost);
      }
    });

    // Monitora jogadores na sala e verifica se o Host morreu ou saiu
    this.playersRef.on("value", s => {
      this.netPlayers = s.val() || {};
      this.evaluateHostSuccession();
    });

    // Ouve o estado dos dinossauros (quando não é o host atual)
    this.stateRef.on("value", s => {
      if (this.isHost) return;
      const v = s.val();
      if (v && this.onStateReceived) this.onStateReceived(v);
    });

    // Ouve eventos (tiros e danos em jogadores)
    this.stateRef.child("events").on("child_added", s => {
      const key = s.key;
      if (this.seenEvents[key]) return;
      this.seenEvents[key] = true;

      const ev = s.val();
      if (!ev) return;

      if (ev.type === "shot" && ev.owner !== this.uid && this.onRemoteShot) {
        this.onRemoteShot(ev);
      } else if (ev.type === "damage" && ev.targetId === this.uid && this.onRemoteDamage) {
        this.onRemoteDamage(ev.amount);
      }
    });

    this.online = true;
  }

  // Elege o primeiro jogador vivo (menor joinedAt) caso o host morra ou desconecte
  evaluateHostSuccession() {
    if (!this.online || !this.netPlayers) return;

    const allIds = Object.keys(this.netPlayers);
    if (allIds.length === 0) return;

    const currentHostPlayer = this.netPlayers[this.currentHostId];
    const hostStillValid = currentHostPlayer && currentHostPlayer.alive !== false;

    if (hostStillValid) return;

    // Filtra jogadores vivos ordenados por ordem de entrada na sala
    const aliveSorted = allIds
      .map(id => ({ id, ...this.netPlayers[id] }))
      .filter(p => p.alive !== false)
      .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));

    // Se há jogadores vivos, o mais antigo assume; senão, o mais antigo geral segura a sala
    const candidate = aliveSorted.length > 0
      ? aliveSorted[0]
      : allIds.map(id => ({ id, ...this.netPlayers[id] })).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0))[0];

    if (candidate && candidate.id === this.uid && this.currentHostId !== this.uid) {
      this.roomRef.child("host").set(this.uid).catch(() => {});
    }
  }

  updateMyPlayer(tankState) {
    if (!this.online || !this.playerRef) return;
    this.playerRef.update({
      x: tankState.x,
      z: tankState.z,
      bodyAngle: tankState.bodyAngle,
      turretAngle: tankState.turretAngle,
      hp: tankState.hp,
      alive: tankState.alive,
      updatedAt: Date.now()
    }).catch(() => {});
  }

  publishState(stateData, force = false) {
    if (!this.online || !this.isHost || !this.stateRef) return;
    const now = Date.now();
    if (!force && now - this.lastStateSent < 150) return;
    this.lastStateSent = now;
    this.stateRef.update({ ...stateData, updatedAt: now }).catch(() => {});
  }

  async sendShot(shotData) {
    if (!this.online || !this.stateRef) return;
    this.stateRef.child("events").push({
      type: "shot",
      ...shotData,
      owner: this.uid,
      createdAt: Date.now()
    }).catch(() => {});
  }

  async sendDamage(targetId, amount) {
    if (!this.online || !this.stateRef) return;
    this.stateRef.child("events").push({
      type: "damage",
      targetId,
      amount,
      createdAt: Date.now()
    }).catch(() => {});
  }
}