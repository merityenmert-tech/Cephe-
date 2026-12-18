import * as THREE from 'three';
import { createSoldier } from './soldier.js';

/* axis-separated circle vs AABB sliding collision */
export function moveCircle(colliders, pos, dx, dz, radius, bounds) {
  let nx = pos.x + dx;
  for (const c of colliders) {
    if (nx + radius > c.minX && nx - radius < c.maxX && pos.z + radius > c.minZ && pos.z - radius < c.maxZ) {
      if (dx > 0) nx = c.minX - radius;
      else if (dx < 0) nx = c.maxX + radius;
    }
  }
  pos.x = nx;
  let nz = pos.z + dz;
  for (const c of colliders) {
    if (pos.x + radius > c.minX && pos.x - radius < c.maxX && nz + radius > c.minZ && nz - radius < c.maxZ) {
      if (dz > 0) nz = c.minZ - radius;
      else if (dz < 0) nz = c.maxZ + radius;
    }
  }
  pos.z = nz;
  if (bounds) {
    pos.x = Math.max(bounds.minX, Math.min(bounds.maxX, pos.x));
    pos.z = Math.max(bounds.minZ, Math.min(bounds.maxZ, pos.z));
  }
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();

export class NPC {
  constructor(game, { faction, post, name = '', hp = null, uniform = null, pants = null }) {
    this.game = game;
    this.faction = faction;
    this.name = name;
    this.post = post.clone();
    this.soldier = createSoldier({ faction, uniform, pants });
    this.soldier.root.position.copy(post);
    game.scene.add(this.soldier.root);

    this.hp = hp ?? (faction === 'ally' ? 140 : 100);
    this.maxHp = this.hp;
    this.alive = true;
    this.dead = false;
    this.downed = false;
    this.gone = false;
    this.suppression = 0;
    this.morale = 100;
    this.state = 'idle';
    this.cover = null;
    this.target = null;
    this.lastSeenAt = -99;
    this.losCheckT = Math.random() * 0.2;
    this.losVisible = false;
    this.losTarget = null;

    this.reaction = 0;
    this.cycle = 'hide';
    this.cycleT = 1 + Math.random() * 2;
    this.burst = 0;
    this.shotT = 0;
    this.cooldown = 0.3 + Math.random() * 0.5;

    this.facing = Math.random() * Math.PI * 2;
    this.speedNow = 0;
    this.routed = false;
    this.retreat = null;
    this.stuckT = 0;
    this.lastPos = this.soldier.root.position.clone();
    this.reviveProgress = 0;

    this.startPos = post.clone();
  }

  get pos() { return this.soldier.root.position; }

  get position() { return this.soldier.root.position; }

  get eye() {
    return _v.copy(this.pos).setY(this.pos.y + (this.soldier.state.crouch > 0.5 ? 1.05 : 1.6));
  }

  isEnemyOf(other) { return this.faction !== other.faction; }

  setCover(cover) {
    if (this.cover) this.game.coverClaims.delete(this.cover);
    this.cover = cover;
    if (cover) this.game.coverClaims.add(cover);
  }

  pickCover(near, radius = 14) {
    let best = null, bestD = Infinity;
    for (const spot of this.game.world.coverSpots) {
      if (this.game.coverClaims.has(spot)) continue;
      const d = spot.pos.distanceTo(near);
      if (d < radius && d < bestD) { bestD = d; best = spot; }
    }
    if (best) this.setCover(best);
    return best;
  }

  update(dt, t) {
    if (this.gone) return;
    const s = this.soldier;

    if (this.dead) {
      s.update(dt, { dead: true });
      return;
    }
    if (this.downed) {
      s.update(dt, { downed: true, crouched: true });
      return;
    }

    this.suppression = Math.max(0, this.suppression - dt * 9);

    if (this.faction === 'enemy') this.updateEnemy(dt, t);
    else this.updateAlly(dt, t);

    /* morale collapse -> rout */
    if (this.faction === 'enemy' && this.morale <= 0 && !this.routed) this.startRout();

    if (this.routed) this.updateRout(dt);

    s.root.rotation.y = this.facing;
  }

  /* ---------------- perception ---------------- */
  canSee(target) {
    if (!target || !target.alive) return false;
    const from = this.eye.clone();
    const to = target.eyePosition ? target.eyePosition.clone() : target.eye.clone();
    const d = from.distanceTo(to);
    if (d > 42) return false;
    return this.game.losClear(from, to);
  }

  throttledCanSee(target, dt) {
    this.losCheckT -= dt;
    if (this.losCheckT <= 0 || this.losTarget !== target) {
      this.losCheckT = 0.18 + Math.random() * 0.1;
      this.losTarget = target;
      this.losVisible = this.canSee(target);
      if (this.losVisible) this.lastSeenAt = this.game.time;
    }
    return this.losVisible;
  }

  /* ---------------- shooting ---------------- */
  startBurst() {
    this.burst = 3 + Math.floor(Math.random() * 3);
    this.shotT = 0;
    this.cooldown = 0.45 + Math.random() * 0.5;
  }

  fireShot(target) {
    const from = this.soldier.muzzleWorld(new THREE.Vector3());
    const to = (target.eyePosition ? target.eyePosition.clone() : target.eye.clone());
    const dist = from.distanceTo(to);
    const supp = 1 - Math.min(0.72, this.suppression / 140);
    const moveF = target.moving > 3 ? 0.8 : 1;
    let base = dist < 10 ? 0.3 : dist < 20 ? 0.19 : dist < 32 ? 0.12 : 0.07;
    if (this.faction === 'ally') base *= 0.45;
    if (this.faction === 'enemy') base *= this.game.enemyAccuracy || 1;
    const hitChance = base * supp * moveF;

    const hit = Math.random() < hitChance;
    const miss = _v3.copy(to).add(new THREE.Vector3(
      (Math.random() - 0.5) * (1.2 + dist * 0.05),
      (Math.random() - 0.5) * (1.0 + dist * 0.03),
      (Math.random() - 0.5) * (1.2 + dist * 0.05)
    ));
    this.game.effects.tracer(from, hit ? to : miss, this.faction === 'ally' ? 0xffe6a8 : 0xffb46b);
    this.game.effects.muzzleFlash(from);
    this.soldier.flash();

    const pan = this.game.panFor(from);
    this.game.audio.gunshot({ pan, dist });

    if (hit) {
      target.damage(6 + Math.random() * 6, this);
      this.game.effects.blood(to);
    } else {
      if (target.isPlayer) this.game.onNearMiss(miss, from, dist);
      // near misses suppress NPC targets too
      if (target.addSuppression) {
        const d = miss.distanceTo(target.eye);
        if (d < 2.5) target.addSuppression(3);
      }
    }
    // firing at an enemy suppresses it even on a miss
    if (this.faction === 'ally' && target.addSuppression) target.addSuppression(3);
  }

  /* ---------------- enemy ---------------- */
  updateEnemy(dt, t) {
    const player = this.game.player;
    const target = this.pickEnemyTarget();
    this.target = target;

    if (!this.cover) this.pickCover(this.post, 12);

    const sees = target ? this.throttledCanSee(target, dt) : false;
    if (sees) this.state = 'combat';
    else if (this.state === 'combat' && this.game.time - this.lastSeenAt > 4) this.state = 'alert';

    if (this.state === 'idle' && this.pos.distanceTo(this.game.player.position) < 32) {
      this.state = 'alert';
    }

    /* morale */
    if (this.suppression > 80) this.morale -= dt * 2.0;
    else if (this.suppression > 50) this.morale -= dt * 0.3;
    else this.morale += dt * 0.8;
    this.morale = Math.max(0, Math.min(100, this.morale));

    /* cover movement */
    let desired = this.cover ? this.cover.pos : this.post;
    if (sees && target) {
      const d = this.pos.distanceTo(target.position);
      if (d < 7) desired = _v2.copy(this.pos).add(_v.copy(this.pos).sub(target.position).setY(0).normalize().multiplyScalar(6));
    }
    const distToCover = this.pos.distanceTo(desired);
    let moving = false;
    if (distToCover > 0.7 && !this.routed) {
      const dir = _v.copy(desired).sub(this.pos).setY(0).normalize();
      const speed = sees ? 3.4 : 2.2;
      moveCircle(this.game.world.colliders, this.pos, dir.x * speed * dt, dir.z * speed * dt, 0.36, this.game.world.bounds);
      this.facing = Math.atan2(-dir.x, -dir.z);
      moving = true;
      this.speedNow += (speed - this.speedNow) * Math.min(1, dt * 8);
    } else {
      this.speedNow += (0 - this.speedNow) * Math.min(1, dt * 8);
    }

    /* face target or post direction */
    if (sees && target) {
      const dir = _v.copy(target.position).sub(this.pos).setY(0).normalize();
      this.facing = Math.atan2(-dir.x, -dir.z);
    }

    /* peek / hide cycle */
    let peeking = false;
    if (this.state === 'combat' && sees) {
      this.cycleT -= dt;
      if (this.cycleT <= 0) {
        if (this.cycle === 'hide') {
          this.cycle = 'peek';
          this.cycleT = Math.max(0.9, 1.6 - this.suppression / 200) + Math.random() * 0.5;
          this.reaction = 0.2 + Math.random() * 0.3 + this.suppression / 250;
        } else {
          this.cycle = 'hide';
          this.cycleT = 1.1 + Math.random() * 1.4 + (this.suppression / 100) * 2.2;
        }
      }
      peeking = this.cycle === 'peek';
    } else {
      peeking = false;
    }

    const crouched = !peeking && (this.state === 'combat' || this.suppression > 30);

    /* firing */
    if (peeking && sees && target) {
      if (this.reaction > 0) this.reaction -= dt;
      else {
        if (this.burst > 0) {
          this.shotT -= dt;
          if (this.shotT <= 0) {
            this.fireShot(target);
            this.burst--;
            this.shotT = 1 / 8.5;
          }
        } else if (this.cooldown > 0) {
          this.cooldown -= dt;
        } else {
          this.startBurst();
        }
      }
    } else {
      this.burst = 0;
      this.cooldown = Math.max(this.cooldown, 0.3);
    }

    this.soldier.update(dt, { speed: this.speedNow, aiming: peeking, crouched: crouched || moving });
  }

  pickEnemyTarget() {
    const candidates = [];
    if (this.game.player.alive) candidates.push(this.game.player);
    for (const n of this.game.npcs) if (n.faction === 'ally' && n.alive && !n.downed) candidates.push(n);
    let best = null, bestD = Infinity;
    for (const c of candidates) {
      const d = this.pos.distanceTo(c.position);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  /* ---------------- ally ---------------- */
  updateAlly(dt, t) {
    const player = this.game.player;
    const target = this.pickAllyTarget();
    this.target = target;

    const sees = target ? this.throttledCanSee(target, dt) : false;

    /* formation position relative to player: player looks along -Z rotated by yaw */
    const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    const slot = this.game.allySlots[this.game.npcs.filter(n => n.faction === 'ally').indexOf(this)] || { x: 0, z: 0 };
    const desired = new THREE.Vector3()
      .copy(player.position)
      .addScaledVector(forward, -3.4 - slot.z)
      .addScaledVector(right, slot.x);

    let moveTarget = desired;
    if (this.game.squadHold) moveTarget = this.pos; // mevzide kal
    if (sees) {
      // sadece oyuncunun önünü kapatıyorsa kenara çekil
      const toAlly = new THREE.Vector3().subVectors(this.pos, player.position).setY(0);
      const inFront = toAlly.dot(forward) > 0 && toAlly.length() < 4.5;
      if (!inFront) moveTarget = this.pos;
    }

    const d = this.pos.distanceTo(moveTarget);
    let moving = false;
    if (d > 1.2) {
      const dir = _v.copy(moveTarget).sub(this.pos).setY(0).normalize();
      const speed = d > 12 ? 7.2 : d > 4 ? 5.4 : 3.4;
      moveCircle(this.game.world.colliders, this.pos, dir.x * speed * dt, dir.z * speed * dt, 0.34, this.game.world.bounds);
      this.facing = Math.atan2(-dir.x, -dir.z);
      moving = true;
      this.speedNow += (speed - this.speedNow) * Math.min(1, dt * 8);
    } else {
      this.speedNow += (0 - this.speedNow) * Math.min(1, dt * 8);
    }

    /* ayrılma: oyuncu ve diğer yoldaşların içinden geçme */
    {
      const away = new THREE.Vector3().subVectors(this.pos, player.position).setY(0);
      const d = away.length();
      const minD = 1.05;
      if (d < minD) {
        if (d < 0.001) away.set(1, 0, 0); else away.divideScalar(d);
        const push = minD - d;
        moveCircle(this.game.world.colliders, this.pos, away.x * push, away.z * push, 0.34, this.game.world.bounds);
      }
      for (const other of this.game.npcs) {
        if (other === this || other.faction !== 'ally' || other.downed) continue;
        const sep = new THREE.Vector3().subVectors(this.pos, other.pos).setY(0);
        const ds = sep.length();
        const minS = 0.95;
        if (ds < minS) {
          if (ds < 0.001) sep.set(1, 0, 0); else sep.divideScalar(ds);
          const push = (minS - ds) * 0.5;
          moveCircle(this.game.world.colliders, this.pos, sep.x * push, sep.z * push, 0.34, this.game.world.bounds);
        }
      }
    }

    /* anti-stuck teleport if hopelessly far */
    if (this.pos.distanceTo(player.position) > 45) {
      this.pos.copy(player.position).addScaledVector(forward, -4);
      moveCircle(this.game.world.colliders, this.pos, 0, 0, 0.34, this.game.world.bounds);
    }

    if (sees && target) {
      const dir = _v.copy(target.position).sub(this.pos).setY(0).normalize();
      this.facing = Math.atan2(-dir.x, -dir.z);
      this.shotT -= dt;
      if (this.shotT <= 0) {
        this.fireShot(target);
        this.shotT = 1 / 4.5;
        this.soldier.flash();
      }
    }

    const crouched = sees && (this.suppression > 20 || Math.sin(t * 0.7 + this.startPos.x) > 0.6);
    this.soldier.update(dt, { speed: this.speedNow, aiming: sees, crouched });
  }

  pickAllyTarget() {
    let best = null, bestD = Infinity;
    for (const n of this.game.npcs) {
      if (n.faction !== 'enemy' || !n.alive || n.routed || n.gone) continue;
      const d = this.pos.distanceTo(n.position);
      if (d < 34 && d < bestD) { bestD = d; best = n; }
    }
    return best;
  }

  /* ---------------- states ---------------- */
  startRout() {
    this.routed = true;
    this.state = 'rout';
    const away = this.pos.clone().sub(this.game.player.position).setY(0);
    if (away.lengthSq() < 0.01) away.set(0, 0, -1);
    away.normalize();
    this.retreat = this.pos.clone().addScaledVector(away, 32);
    this.game.onRouted(this);
  }

  updateRout(dt) {
    const dir = _v.copy(this.retreat).sub(this.pos).setY(0);
    const dist = dir.length();
    if (dist < 1.5 || this.pos.distanceTo(this.game.player.position) > 46) {
      this.gone = true;
      this.soldier.root.visible = false;
      this.alive = false;
      return;
    }
    dir.normalize();
    moveCircle(this.game.world.colliders, this.pos, dir.x * 5.2 * dt, dir.z * 5.2 * dt, 0.36, this.game.world.bounds);
    this.facing = Math.atan2(-dir.x, -dir.z);
    this.speedNow += (5.2 - this.speedNow) * Math.min(1, dt * 8);
    this.soldier.update(dt, { speed: this.speedNow, crouched: false, aiming: false });
  }

  /* ---------------- damage ---------------- */
  addSuppression(amount) {
    this.suppression = Math.min(100, this.suppression + amount);
  }

  damage(amount, source = null) {
    if (!this.alive || this.dead) return false;
    this.hp -= amount;
    this.addSuppression(12);
    this.morale -= 6;
    this.soldier.flash();
    this.game.effects.blood(this.eye.clone());
    if (this.hp <= 0) {
      if (this.faction === 'ally') this.goDown();
      else this.die();
      return true;
    }
    return false;
  }

  goDown() {
    this.downed = true;
    this.hp = 0;
    this.soldier.update(0.2, { downed: true });
    this.game.onAllyDown(this);
    this.setCover(null);
  }

  revive() {
    this.downed = false;
    this.hp = 55;
    this.alive = true;
    this.suppression = 0;
    this.game.hud.toast(`${this.name} ayağa kalktı`, 'good');
  }

  die() {
    this.dead = true;
    this.alive = false;
    this.setCover(null);
    this.game.onEnemyDown(this, 'killed');
    // squad morale shock
    for (const n of this.game.npcs) {
      if (n.faction === this.faction && n !== this && n.alive && !n.dead) {
        n.morale -= 12;
      }
    }
  }
}
