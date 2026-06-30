import * as THREE from "three";
import type { City } from "./cities";

export type GameStatus = "playing" | "won" | "lost";

export interface GameState {
  lives: number;
  timeLeft: number;
  status: GameStatus;
  speed: number; // km/h display
  lane: number; // -1, 0, 1
}

interface Vehicle {
  group: THREE.Group;
  lane: number;
  z: number;
  speed: number; // relative speed (we move them toward camera)
  width: number;
  length: number;
  hit: boolean;
}

const LANE_X = [-2.6, 0, 2.6];
const ROAD_LENGTH = 200;
const WIN_TIME = 25;

export class BikeGame {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private rafId = 0;

  private city: City;
  private handlebars: THREE.Group;
  private road: THREE.Mesh;
  private roadLines: THREE.Group;
  private buildings: THREE.Group;
  private vehicles: Vehicle[] = [];
  private vehiclePool: THREE.Group[] = [];

  private targetLane = 0;
  private currentX = 0;
  private bikeTilt = 0;
  private spawnTimer = 0;
  private elapsed = 0;
  private invuln = 0;

  private state: GameState = {
    lives: 3,
    timeLeft: WIN_TIME,
    status: "playing",
    speed: 0,
    lane: 0,
  };

  private onUpdate: (s: GameState) => void;
  private resizeObs?: ResizeObserver;

  constructor(container: HTMLElement, city: City, onUpdate: (s: GameState) => void) {
    this.city = city;
    this.onUpdate = onUpdate;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this.makeSkyTexture(city);
    this.scene.fog = new THREE.Fog(new THREE.Color(city.fog).getHex(), 30, 140);

    this.camera = new THREE.PerspectiveCamera(78, container.clientWidth / container.clientHeight, 0.1, 400);
    this.camera.position.set(0, 1.55, 0);
    this.camera.lookAt(0, 1.4, -10);

    // Lights
    const hemi = new THREE.HemisphereLight(new THREE.Color(city.sky[0]).getHex(), new THREE.Color(city.ground).getHex(), 0.8);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.4);
    sun.position.set(20, 40, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -30;
    sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 30;
    sun.shadow.camera.bottom = -30;
    this.scene.add(sun);

    // Road
    const roadGeo = new THREE.PlaneGeometry(10, ROAD_LENGTH);
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.95 });
    this.road = new THREE.Mesh(roadGeo, roadMat);
    this.road.rotation.x = -Math.PI / 2;
    this.road.position.z = -ROAD_LENGTH / 2;
    this.road.receiveShadow = true;
    this.scene.add(this.road);

    // Shoulders
    const shoulderMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(city.ground).getHex(), roughness: 1 });
    for (const x of [-12, 12]) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(14, ROAD_LENGTH), shoulderMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(x, -0.01, -ROAD_LENGTH / 2);
      s.receiveShadow = true;
      this.scene.add(s);
    }

    // Lane markings
    this.roadLines = new THREE.Group();
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffe680 });
    for (let lx of [-1.3, 1.3]) {
      for (let i = 0; i < 60; i++) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 2.5), lineMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(lx, 0.01, -i * 6);
        this.roadLines.add(line);
      }
    }
    this.scene.add(this.roadLines);

    // Buildings
    this.buildings = new THREE.Group();
    this.scene.add(this.buildings);
    this.generateBuildings(city);

    // Handlebars / bike POV
    this.handlebars = this.makeHandlebars(city);
    this.camera.add(this.handlebars);
    this.scene.add(this.camera);

    // Pre-spawn a few vehicles
    for (let i = 0; i < 5; i++) this.spawnVehicle(-30 - i * 25);

    this.bindResize(container);
    this.bindInput();
    this.loop();
  }

  private makeSkyTexture(city: City): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 4; c.height = 256;
    const ctx = c.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, city.sky[0]);
    g.addColorStop(1, city.sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private makeHandlebars(city: City): THREE.Group {
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.9, roughness: 0.3 });
    const accent = new THREE.MeshStandardMaterial({ color: new THREE.Color(city.accent).getHex(), metalness: 0.5, roughness: 0.4 });

    // Fairing
    const fairing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.35, 0.5), accent);
    fairing.position.set(0, -0.55, -0.9);
    g.add(fairing);

    // Speedometer cluster
    const cluster = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.12), new THREE.MeshStandardMaterial({ color: 0x111, roughness: 0.4 }));
    cluster.position.set(0, -0.42, -0.75);
    g.add(cluster);

    // Bar
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 16), metal);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, -0.5, -0.7);
    g.add(bar);

    // Grips
    for (const sx of [-0.6, 0.6]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 16), new THREE.MeshStandardMaterial({ color: 0x222 }));
      grip.rotation.z = Math.PI / 2;
      grip.position.set(sx, -0.5, -0.7);
      g.add(grip);
      // Mirrors
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.25, 8), metal);
      stem.position.set(sx, -0.35, -0.72);
      g.add(stem);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.04), metal);
      mirror.position.set(sx * 1.05, -0.22, -0.72);
      g.add(mirror);
    }

    // Hands / gloves
    for (const sx of [-0.5, 0.5]) {
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), new THREE.MeshStandardMaterial({ color: 0x222, roughness: 0.8 }));
      glove.scale.set(1, 0.8, 1.4);
      glove.position.set(sx, -0.48, -0.6);
      g.add(glove);
    }

    return g;
  }

  private generateBuildings(city: City) {
    const baseColor = new THREE.Color(city.building);
    for (let i = 0; i < 80; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -i * 5 - Math.random() * 3;
      const h = 4 + Math.random() * 18;
      const w = 3 + Math.random() * 4;
      const d = 3 + Math.random() * 4;
      const x = side * (8 + Math.random() * 6);
      const tint = baseColor.clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.15);
      const mat = new THREE.MeshStandardMaterial({ color: tint.getHex(), roughness: 0.85 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      b.position.set(x, h / 2, z);
      b.castShadow = true;
      b.receiveShadow = true;
      this.buildings.add(b);

      // Window strips
      const winMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
      for (let f = 0; f < Math.floor(h / 1.5); f++) {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.85, 0.25), winMat);
        strip.position.set(x - side * (d / 2 + 0.01), 1 + f * 1.5, z);
        strip.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
        if (Math.random() > 0.4) this.buildings.add(strip);
      }
    }
  }

  private makeVehicle(): THREE.Group {
    const g = new THREE.Group();
    const isTruck = Math.random() < 0.35;
    const colors = [0xc83030, 0x2a6bbd, 0xe8b020, 0x2a8a4a, 0x303030, 0xe8e8e8, 0xc04080];
    const color = colors[Math.floor(Math.random() * colors.length)];
    const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.45 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x101820, metalness: 0.8, roughness: 0.1 });

    if (isTruck) {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 2.4), bodyMat);
      cab.position.set(0, 1.5, 1.2);
      g.add(cab);
      const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.6, 4.5), new THREE.MeshStandardMaterial({ color: 0xddccaa, roughness: 0.9 }));
      cargo.position.set(0, 1.9, -1.5);
      g.add(cargo);
      const ws = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.9, 0.05), glassMat);
      ws.position.set(0, 2.0, 2.42);
      g.add(ws);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.0, 4.4), bodyMat);
      body.position.set(0, 0.75, 0);
      g.add(body);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.85, 2.3), bodyMat);
      cabin.position.set(0, 1.55, -0.1);
      g.add(cabin);
      const ws = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.65, 0.05), glassMat);
      ws.position.set(0, 1.6, 1.05);
      ws.rotation.x = -0.25;
      g.add(ws);
      // Taillights (facing player since cars come toward us)
      const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2020 });
      for (const sx of [-0.7, 0.7]) {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.18, 0.05), tlMat);
        tl.position.set(sx, 0.9, 2.22);
        g.add(tl);
      }
    }

    // Headlights (away from camera)
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffe0 });
    for (const sx of [-0.7, 0.7]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.05), hlMat);
      hl.position.set(sx, 0.8, -2.22);
      g.add(hl);
    }

    // Wheels
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 });
    const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.35, 16);
    for (const wx of [-0.95, 0.95]) {
      for (const wz of [-1.5, 1.5]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.45, wz);
        g.add(w);
      }
    }
    g.userData.isTruck = isTruck;
    return g;
  }

  private spawnVehicle(zOverride?: number) {
    const lane = Math.floor(Math.random() * 3) - 1;
    // Keep tighter packing allowed, but never block all 3 lanes within reach
    let nearInLane = 0;
    let lanesBlocked = new Set<number>();
    for (const v of this.vehicles) {
      if (v.z > -35) lanesBlocked.add(v.lane);
      if (v.lane === lane && v.z > -28) nearInLane++;
    }
    if (nearInLane > 0) return;
    // Don't create an unavoidable wall across all 3 lanes
    const wouldBlockAll = lanesBlocked.size === 2 && !lanesBlocked.has(lane);
    if (wouldBlockAll && Math.random() < 0.7) return;

    let group = this.vehiclePool.pop();
    if (!group) group = this.makeVehicle();
    this.scene.add(group);
    const z = zOverride ?? -110 - Math.random() * 25;
    group.position.set(LANE_X[lane + 1], 0, z);
    const isTruck = group.userData.isTruck;
    // Some vehicles are slower (you overtake fast) and some nearly match your speed (long, tense passes)
    const speed = isTruck ? 4 + Math.random() * 6 : 6 + Math.random() * 14;
    this.vehicles.push({
      group,
      lane,
      z,
      speed,
      width: isTruck ? 2.3 : 2.0,
      length: isTruck ? 7 : 4.5,
      hit: false,
    });
  }

  private despawn(v: Vehicle) {
    this.scene.remove(v.group);
    this.vehiclePool.push(v.group);
  }

  private bindResize(container: HTMLElement) {
    this.resizeObs = new ResizeObserver(() => {
      const w = container.clientWidth, h = container.clientHeight;
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    });
    this.resizeObs.observe(container);
  }

  private keyHandler = (e: KeyboardEvent) => {
    if (this.state.status !== "playing") return;
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") this.move(-1);
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") this.move(1);
  };

  private bindInput() {
    window.addEventListener("keydown", this.keyHandler);
  }

  move(dir: -1 | 1) {
    if (this.state.status !== "playing") return;
    this.targetLane = Math.max(-1, Math.min(1, this.targetLane + dir));
  }

  setLane(lane: -1 | 0 | 1) {
    if (this.state.status !== "playing") return;
    this.targetLane = lane;
  }

  private loop = () => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private update(dt: number) {
    if (this.state.status !== "playing") {
      // Idle render
      return;
    }
    this.elapsed += dt;
    this.state.timeLeft = Math.max(0, WIN_TIME - this.elapsed);

    // Forward speed of the bike (units/s) — ramps up faster and higher
    const forwardSpeed = 48 + Math.min(this.elapsed * 1.2, 32);

    // Move lane lines toward camera (loop)
    this.roadLines.children.forEach((line) => {
      line.position.z += forwardSpeed * dt;
      if (line.position.z > 4) line.position.z -= 360;
    });

    // Move buildings (loop)
    this.buildings.children.forEach((b) => {
      b.position.z += forwardSpeed * dt;
      if (b.position.z > 10) b.position.z -= 400;
    });

    // Move vehicles: they're slower than bike, so relative they go toward camera
    for (const v of this.vehicles) {
      v.z += (forwardSpeed - v.speed) * dt;
      v.group.position.z = v.z;
    }

    // Cleanup + spawn
    this.vehicles = this.vehicles.filter((v) => {
      if (v.z > 8) { this.despawn(v); return false; }
      return true;
    });
    this.spawnTimer -= dt;
    const spawnInterval = Math.max(0.22, 0.75 - this.elapsed * 0.022);
    if (this.spawnTimer <= 0) {
      this.spawnVehicle();
      // Occasional double-spawn for sudden pressure
      if (this.elapsed > 6 && Math.random() < 0.25) this.spawnVehicle(-130 - Math.random() * 20);
      this.spawnTimer = spawnInterval;
    }

    // Lane lerp
    const targetX = LANE_X[this.targetLane + 1];
    const dx = targetX - this.currentX;
    this.currentX += dx * Math.min(1, dt * 8);
    this.bikeTilt += ((-dx * 0.15) - this.bikeTilt) * Math.min(1, dt * 6);
    this.camera.position.x = this.currentX;
    this.camera.position.y = 1.55 + Math.sin(this.elapsed * 22) * 0.012;
    this.camera.rotation.z = this.bikeTilt;
    this.state.lane = this.targetLane;
    this.state.speed = Math.round(forwardSpeed * 3.6); // m/s -> km/h-ish display

    // Collisions (bike at z ~ 0, width ~ 0.9, length ~ 2)
    if (this.invuln > 0) this.invuln -= dt;
    const bikeX = this.currentX;
    for (const v of this.vehicles) {
      if (v.hit) continue;
      const vx = LANE_X[v.lane + 1];
      const inX = Math.abs(bikeX - vx) < (v.width / 2 + 0.5);
      const inZ = v.z > -v.length / 2 && v.z < 2;
      if (inX && inZ && this.invuln <= 0) {
        v.hit = true;
        this.state.lives -= 1;
        this.invuln = 0.8;
        // Visual: flash by tilting camera
        this.bikeTilt += 0.35 * (bikeX < vx ? -1 : 1);
        if (this.state.lives <= 0) {
          this.state.status = "lost";
        }
      }
    }

    if (this.state.timeLeft <= 0 && this.state.status === "playing") {
      this.state.status = "won";
    }

    this.onUpdate({ ...this.state });
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("keydown", this.keyHandler);
    this.resizeObs?.disconnect();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = (m.material as THREE.Material | THREE.Material[]);
      if (Array.isArray(mat)) mat.forEach((mm) => mm.dispose());
      else if (mat) mat.dispose();
    });
  }
}
