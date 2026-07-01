import * as THREE from "three";
import type { City } from "./cities";

export type GameStatus = "playing" | "won" | "lost";

export interface GameState {
  lives: number;
  timeLeft: number;
  status: GameStatus;
  speed: number;
  lane: number;
  hitPulse: number; // increments on each hit — UI watches this for damage flash
}

interface Vehicle {
  group: THREE.Group;
  lane: number;
  z: number;
  speed: number;
  width: number;
  length: number;
  hit: boolean;
  kind: "car" | "truck" | "auto" | "scooter";
}

const LANE_X = [-2.6, 0, 2.6];
const ROAD_LENGTH = 400;
const WIN_TIME = 30;

export class BikeGame {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private rafId = 0;

  private city: City;
  private cockpit: THREE.Group;
  private road: THREE.Mesh;
  private roadTex!: THREE.CanvasTexture;
  private scenery: THREE.Group;
  private vehicles: Vehicle[] = [];
  private vehiclePool: THREE.Group[] = [];

  private targetLane = 0;
  private currentX = 0;
  private bikeTilt = 0;
  private spawnTimer = 0;
  private elapsed = 0;
  private invuln = 0;

  private state: GameState = {
    lives: 3, timeLeft: WIN_TIME, status: "playing", speed: 0, lane: 0, hitPulse: 0,
  };

  private onUpdate: (s: GameState) => void;
  private resizeObs?: ResizeObserver;

  constructor(container: HTMLElement, city: City, onUpdate: (s: GameState) => void) {
    this.city = city;
    this.onUpdate = onUpdate;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this.makeSkyTexture(city);
    this.scene.fog = new THREE.Fog(new THREE.Color(city.fog).getHex(), 60, 220);

    this.camera = new THREE.PerspectiveCamera(72, container.clientWidth / container.clientHeight, 0.1, 600);
    this.camera.position.set(0, 1.55, 0);
    this.camera.lookAt(0, 1.45, -10);

    // Lights - warm sun + soft sky
    const hemi = new THREE.HemisphereLight(new THREE.Color(city.sky[0]).getHex(), 0x3a3226, 0.65);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff1cc, 2.2);
    sun.position.set(-30, 55, -40);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -40; sun.shadow.camera.right = 40;
    sun.shadow.camera.top = 40; sun.shadow.camera.bottom = -40;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
    // Subtle rim light
    const rim = new THREE.DirectionalLight(0x88aaff, 0.25);
    rim.position.set(20, 20, 30);
    this.scene.add(rim);

    // Road with procedural asphalt + painted lanes
    this.roadTex = this.makeRoadTexture();
    this.roadTex.wrapS = this.roadTex.wrapT = THREE.RepeatWrapping;
    this.roadTex.repeat.set(1, ROAD_LENGTH / 8);
    this.roadTex.anisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy());
    const roadGeo = new THREE.PlaneGeometry(10.4, ROAD_LENGTH);
    const roadMat = new THREE.MeshStandardMaterial({ map: this.roadTex, roughness: 0.92, metalness: 0.0 });
    this.road = new THREE.Mesh(roadGeo, roadMat);
    this.road.rotation.x = -Math.PI / 2;
    this.road.position.z = -ROAD_LENGTH / 2 + 20;
    this.road.receiveShadow = true;
    this.scene.add(this.road);

    // Shoulders / dirt
    const shoulderTex = this.makeShoulderTexture(city);
    shoulderTex.wrapS = shoulderTex.wrapT = THREE.RepeatWrapping;
    shoulderTex.repeat.set(2, ROAD_LENGTH / 6);
    const shoulderMat = new THREE.MeshStandardMaterial({ map: shoulderTex, roughness: 1 });
    for (const x of [-14, 14]) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(18, ROAD_LENGTH), shoulderMat);
      s.rotation.x = -Math.PI / 2;
      s.position.set(x, -0.02, -ROAD_LENGTH / 2 + 20);
      s.receiveShadow = true;
      this.scene.add(s);
    }

    // Curb strips
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xededed, roughness: 0.7 });
    for (const x of [-5.35, 5.35]) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, ROAD_LENGTH), curbMat);
      c.position.set(x, 0.06, -ROAD_LENGTH / 2 + 20);
      c.receiveShadow = true;
      this.scene.add(c);
    }

    // Scenery (buildings, trees, poles) — loops toward camera
    this.scenery = new THREE.Group();
    this.scene.add(this.scenery);
    this.generateScenery(city);

    // Distant hills
    this.addDistantHills(city);

    // Cockpit
    this.cockpit = this.makeCockpit(city);
    this.camera.add(this.cockpit);
    this.scene.add(this.camera);

    for (let i = 0; i < 5; i++) this.spawnVehicle(-40 - i * 25);

    this.bindResize(container);
    this.bindInput();
    this.loop();
  }

  // ---------- Textures ----------
  private makeSkyTexture(city: City): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 512;
    const ctx = c.getContext("2d")!;
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, city.sky[0]);
    g.addColorStop(0.6, city.sky[1]);
    g.addColorStop(1, "#e8d9b8");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);
    // Sun
    const sunX = 260, sunY = 180;
    const glow = ctx.createRadialGradient(sunX, sunY, 5, sunX, sunY, 220);
    glow.addColorStop(0, "rgba(255,240,200,1)");
    glow.addColorStop(0.15, "rgba(255,220,160,0.85)");
    glow.addColorStop(1, "rgba(255,200,140,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1024, 512);
    ctx.beginPath();
    ctx.arc(sunX, sunY, 32, 0, Math.PI * 2);
    ctx.fillStyle = "#fffce8";
    ctx.fill();
    // Clouds
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (let i = 0; i < 14; i++) {
      const cx = Math.random() * 1024;
      const cy = 40 + Math.random() * 200;
      for (let p = 0; p < 6; p++) {
        ctx.beginPath();
        ctx.arc(cx + p * 22 + Math.random() * 10, cy + Math.random() * 10, 18 + Math.random() * 18, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    return tex;
  }

  private makeRoadTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const ctx = c.getContext("2d")!;
    // Base asphalt
    ctx.fillStyle = "#2a2a2c";
    ctx.fillRect(0, 0, 512, 512);
    // Noise
    const img = ctx.getImageData(0, 0, 512, 512);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 40;
      img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
      img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
      img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
    // Cracks
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    for (let i = 0; i < 25; i++) {
      ctx.lineWidth = Math.random() * 1.2;
      ctx.beginPath();
      let x = Math.random() * 512, y = Math.random() * 512;
      ctx.moveTo(x, y);
      for (let s = 0; s < 6; s++) {
        x += (Math.random() - 0.5) * 60;
        y += (Math.random() - 0.5) * 60;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Edge solid white lines (left/right of 512 -> road is 10.4m wide, tex repeats vertically)
    ctx.fillStyle = "#f5f2e0";
    ctx.fillRect(20, 0, 6, 512);
    ctx.fillRect(486, 0, 6, 512);
    // Dashed center lane dividers at ~1/3 and 2/3
    const dashOn = 100, dashOff = 60;
    for (let lx of [186, 320]) {
      let y = 0;
      while (y < 512) {
        ctx.fillRect(lx, y, 5, dashOn);
        y += dashOn + dashOff;
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private makeShoulderTexture(city: City): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = city.ground;
    ctx.fillRect(0, 0, 256, 256);
    const img = ctx.getImageData(0, 0, 256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 50;
      img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
    // Grass tufts
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `hsl(${80 + Math.random() * 40}, ${40 + Math.random() * 30}%, ${25 + Math.random() * 20}%)`;
      ctx.beginPath();
      ctx.arc(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  private makeCockpit(city: City): THREE.Group {
    const g = new THREE.Group();
    const black = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.35, metalness: 0.7 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 });
    const accent = new THREE.MeshStandardMaterial({ color: new THREE.Color(city.accent).getHex(), metalness: 0.6, roughness: 0.3 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0x999999, metalness: 1, roughness: 0.15 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x445566, transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.4 });

    // Tank / fuel tank (green sportbike vibe)
    const tank = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 16), accent);
    tank.scale.set(1.2, 0.55, 1.6);
    tank.position.set(0, -0.75, -0.35);
    g.add(tank);

    // Fairing wings
    const fairingMat = accent;
    const fL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.9), fairingMat);
    fL.position.set(-0.55, -0.7, -0.85);
    fL.rotation.z = 0.15;
    g.add(fL);
    const fR = fL.clone(); fR.position.x = 0.55; fR.rotation.z = -0.15;
    g.add(fR);

    // Windscreen (tinted, angled)
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.5), glass);
    ws.position.set(0, -0.35, -1.05);
    ws.rotation.x = -0.55;
    g.add(ws);

    // Phone mount + phone
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.06), black);
    mount.position.set(0, -0.5, -0.78);
    g.add(mount);
    const phone = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.5, 0.03), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.3 }));
    phone.position.set(0, -0.4, -0.75);
    phone.rotation.x = -0.35;
    g.add(phone);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.44), new THREE.MeshBasicMaterial({ color: 0x1a3a2a }));
    screen.position.set(0, -0.4, -0.735);
    screen.rotation.x = -0.35;
    g.add(screen);

    // Instrument cluster
    const cluster = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.1), new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.4 }));
    cluster.position.set(0, -0.55, -0.85);
    g.add(cluster);

    // Handlebar clip-ons
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.5, 20), chrome);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, -0.55, -0.65);
    g.add(bar);

    for (const sx of [-0.7, 0.7]) {
      // Grip
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.24, 20), rubber);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(sx, -0.55, -0.65);
      g.add(grip);
      // Bar end
      const end = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 16), chrome);
      end.rotation.z = Math.PI / 2;
      end.position.set(sx * 1.11, -0.55, -0.65);
      g.add(end);
      // Brake/clutch lever
      const lever = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.03), chrome);
      lever.position.set(sx * 1.02, -0.6, -0.55);
      lever.rotation.y = sx > 0 ? -0.3 : 0.3;
      g.add(lever);
      // Mirror stem (angled outward+forward, like sportbike)
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.35, 10), chrome);
      stem.position.set(sx * 1.15, -0.35, -0.9);
      stem.rotation.z = sx > 0 ? -0.5 : 0.5;
      stem.rotation.x = -0.2;
      g.add(stem);
      // Mirror housing
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.05), black);
      housing.position.set(sx * 1.35, -0.22, -1.0);
      housing.rotation.z = sx > 0 ? -0.5 : 0.5;
      g.add(housing);
      // Mirror glass with sky reflection color
      const mg = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.11), new THREE.MeshBasicMaterial({ color: 0x9ab8cf }));
      mg.position.set(sx * 1.36, -0.22, -0.975);
      mg.rotation.y = sx > 0 ? 0.3 : -0.3;
      g.add(mg);
    }

    // Rider gloves (leather)
    for (const sx of [-0.62, 0.62]) {
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), new THREE.MeshStandardMaterial({ color: 0x0f0f0f, roughness: 0.7 }));
      glove.scale.set(1.1, 0.85, 1.5);
      glove.position.set(sx, -0.55, -0.5);
      g.add(glove);
      // Wrist / jacket cuff
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 14), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 }));
      cuff.rotation.x = Math.PI / 2.3;
      cuff.position.set(sx * 1.1, -0.52, -0.38);
      g.add(cuff);
    }

    return g;
  }

  // ---------- Scenery ----------
  private makeTree(): THREE.Group {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.2, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.95 })
    );
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    g.add(trunk);
    const foliage = new THREE.Mesh(
      new THREE.SphereGeometry(1.2, 10, 8),
      new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.28, 0.55, 0.28 + Math.random() * 0.1).getHex(), roughness: 0.9 })
    );
    foliage.scale.y = 1.1;
    foliage.position.y = 2.6;
    foliage.castShadow = true;
    g.add(foliage);
    return g;
  }

  private makePalm(): THREE.Group {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.18, 4.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x6a5030, roughness: 0.95 })
    );
    trunk.position.y = 2.25;
    trunk.castShadow = true;
    g.add(trunk);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3a6a2a, roughness: 0.8, side: THREE.DoubleSide });
    for (let i = 0; i < 7; i++) {
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 1.6), leafMat);
      leaf.position.y = 4.4;
      leaf.rotation.y = (i / 7) * Math.PI * 2;
      leaf.rotation.z = -0.6;
      leaf.position.x = Math.cos(leaf.rotation.y) * 0.7;
      leaf.position.z = Math.sin(leaf.rotation.y) * 0.7;
      g.add(leaf);
    }
    return g;
  }

  private makeStreetPole(): THREE.Group {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6, 8), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.7, metalness: 0.5 }));
    pole.position.y = 3;
    g.add(pole);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 8), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.5 }));
    arm.rotation.z = Math.PI / 2;
    arm.position.set(0.6, 5.8, 0);
    g.add(arm);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.15, 0.25), new THREE.MeshStandardMaterial({ color: 0x1a1a1a }));
    lamp.position.set(1.15, 5.7, 0);
    g.add(lamp);
    return g;
  }

  private makeBuilding(city: City): THREE.Mesh {
    const baseColor = new THREE.Color(city.building);
    const h = 8 + Math.random() * 24;
    const w = 4 + Math.random() * 6;
    const d = 4 + Math.random() * 6;
    const tint = baseColor.clone().offsetHSL(0, 0, (Math.random() - 0.5) * 0.15);
    // Bake windows into a texture
    const c = document.createElement("canvas");
    c.width = 128; c.height = 256;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = `#${tint.getHexString()}`;
    ctx.fillRect(0, 0, 128, 256);
    const floors = Math.floor(h);
    for (let f = 0; f < floors; f++) {
      for (let col = 0; col < 5; col++) {
        const lit = Math.random() > 0.35;
        ctx.fillStyle = lit ? `rgba(255,220,140,${0.5 + Math.random() * 0.4})` : "rgba(20,20,25,0.85)";
        ctx.fillRect(10 + col * 22, 10 + f * (256 / floors), 14, (256 / floors) * 0.55);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    b.userData.height = h;
    b.castShadow = true;
    b.receiveShadow = true;
    return b;
  }

  private generateScenery(city: City) {
    for (let i = 0; i < 90; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -i * 6 - Math.random() * 3;
      // Building set back
      const b = this.makeBuilding(city);
      const bx = side * (18 + Math.random() * 8);
      b.position.set(bx, b.userData.height / 2, z);
      this.scenery.add(b);
      // Roadside greenery near the curb
      if (Math.random() > 0.35) {
        const tree = Math.random() > 0.5 ? this.makePalm() : this.makeTree();
        tree.position.set(side * (6.5 + Math.random() * 1.5), 0, z + (Math.random() - 0.5) * 4);
        this.scenery.add(tree);
      }
      // Street poles every so often
      if (i % 5 === 0) {
        const pole = this.makeStreetPole();
        pole.position.set(side * 6.2, 0, z);
        pole.rotation.y = side > 0 ? Math.PI : 0;
        this.scenery.add(pole);
      }
    }
  }

  private addDistantHills(city: City) {
    const c = new THREE.Color(city.fog).lerp(new THREE.Color(0x556677), 0.3);
    const mat = new THREE.MeshBasicMaterial({ color: c.getHex() });
    for (let i = 0; i < 6; i++) {
      const geo = new THREE.ConeGeometry(30 + Math.random() * 20, 15 + Math.random() * 12, 16);
      const hill = new THREE.Mesh(geo, mat);
      hill.position.set((Math.random() - 0.5) * 200, 4, -180 - Math.random() * 40);
      this.scene.add(hill);
    }
  }

  // ---------- Vehicles ----------
  private makeVehicle(kind?: "car" | "truck" | "auto" | "scooter"): THREE.Group {
    const g = new THREE.Group();
    const r = Math.random();
    const k = kind ?? (r < 0.15 ? "auto" : r < 0.28 ? "scooter" : r < 0.55 ? "truck" : "car");
    const colors = [0xc83030, 0x2a6bbd, 0xe8b020, 0x2a8a4a, 0x282828, 0xe8e8e8, 0x8a4030, 0xd8d0c0];
    const color = colors[Math.floor(Math.random() * colors.length)];
    const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.4 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2028, metalness: 0.5, roughness: 0.15, transparent: true, opacity: 0.85 });

    if (k === "truck") {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.0, 2.6), bodyMat);
      cab.position.set(0, 1.6, 1.4);
      cab.castShadow = true; g.add(cab);
      const cargoMat = new THREE.MeshStandardMaterial({ color: 0xd6c088, roughness: 0.95 });
      const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.8, 5.0), cargoMat);
      cargo.position.set(0, 2.0, -1.5);
      cargo.castShadow = true; g.add(cargo);
      // Colorful stripes (Indian truck vibe)
      for (let i = 0; i < 3; i++) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.15, 5.02), new THREE.MeshStandardMaterial({ color: [0xc83030, 0x2a6bbd, 0x2a8a4a][i] }));
        stripe.position.set(0, 0.7 + i * 0.9, -1.5);
        g.add(stripe);
      }
      const ws = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.9), glassMat);
      ws.position.set(0, 2.1, 2.71);
      g.add(ws);
    } else if (k === "auto") {
      // Auto-rickshaw (yellow/black)
      const bodyM = new THREE.MeshStandardMaterial({ color: 0xe6b422, roughness: 0.5, metalness: 0.4 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.5, 2.4), bodyM);
      body.position.set(0, 1.0, 0);
      body.castShadow = true; g.add(body);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.15, 2.4), new THREE.MeshStandardMaterial({ color: 0x111 }));
      roof.position.set(0, 1.8, 0); g.add(roof);
      const front = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8), bodyM);
      front.scale.set(1.1, 0.9, 1.0);
      front.position.set(0, 0.9, -1.3);
      g.add(front);
      const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.5), glassMat);
      ws.position.set(0, 1.35, -1.55);
      ws.rotation.x = 0.2;
      g.add(ws);
    } else if (k === "scooter") {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 1.6), bodyMat);
      body.position.set(0, 0.7, 0);
      g.add(body);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.6), new THREE.MeshStandardMaterial({ color: 0x111 }));
      seat.position.set(0, 1.15, 0.2);
      g.add(seat);
      // Rider
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.7, 0.35), new THREE.MeshStandardMaterial({ color: 0x2a4a7a, roughness: 0.7 }));
      torso.position.set(0, 1.6, 0.15);
      g.add(torso);
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.3 }));
      helmet.position.set(0, 2.05, 0.1);
      g.add(helmet);
    } else {
      // Sedan/hatchback
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.9, 4.4), bodyMat);
      body.position.set(0, 0.7, 0);
      body.castShadow = true; g.add(body);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.85, 2.3), bodyMat);
      cabin.position.set(0, 1.5, -0.15);
      cabin.castShadow = true; g.add(cabin);
      const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.75), glassMat);
      ws.position.set(0, 1.55, 1.02);
      ws.rotation.x = -0.35;
      g.add(ws);
      const rw = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.7), glassMat);
      rw.position.set(0, 1.55, -1.32);
      rw.rotation.x = 0.35;
      g.add(rw);
      // Side windows
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.55), glassMat);
      sw.position.set(0.93, 1.5, -0.15); sw.rotation.y = -Math.PI / 2; g.add(sw);
      const sw2 = sw.clone(); sw2.position.x = -0.93; sw2.rotation.y = Math.PI / 2; g.add(sw2);
      // Taillights
      const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2020 });
      for (const sx of [-0.7, 0.7]) {
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.05), tlMat);
        tl.position.set(sx, 0.85, 2.22);
        g.add(tl);
      }
    }

    // Headlights
    if (k !== "scooter") {
      const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffe0 });
      for (const sx of [-0.6, 0.6]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.18, 0.05), hlMat);
        hl.position.set(sx, 0.75, k === "truck" ? -0.1 : -2.22);
        g.add(hl);
      }
    }

    // Wheels
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.9 });
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 20);
    const wheelPositions: [number, number][] = k === "scooter"
      ? [[0, -0.7], [0, 0.7]]
      : k === "auto"
      ? [[0, -0.9], [-0.55, 0.9], [0.55, 0.9]]
      : [[-0.95, -1.5], [0.95, -1.5], [-0.95, 1.5], [0.95, 1.5]];
    for (const [wx, wz] of wheelPositions) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.42, wz);
      g.add(w);
    }
    g.userData.kind = k;
    return g;
  }

  private spawnVehicle(zOverride?: number) {
    const lane = Math.floor(Math.random() * 3) - 1;
    let nearInLane = 0;
    const lanesBlocked = new Set<number>();
    for (const v of this.vehicles) {
      if (v.z > -35) lanesBlocked.add(v.lane);
      if (v.lane === lane && v.z > -28) nearInLane++;
    }
    if (nearInLane > 0) return;
    const wouldBlockAll = lanesBlocked.size === 2 && !lanesBlocked.has(lane);
    if (wouldBlockAll && Math.random() < 0.7) return;

    let group = this.vehiclePool.pop();
    if (!group) group = this.makeVehicle();
    this.scene.add(group);
    const z = zOverride ?? -120 - Math.random() * 25;
    group.position.set(LANE_X[lane + 1], 0, z);
    const kind = group.userData.kind as Vehicle["kind"];
    const speed = kind === "truck" ? 4 + Math.random() * 5
      : kind === "auto" ? 6 + Math.random() * 5
      : kind === "scooter" ? 10 + Math.random() * 8
      : 6 + Math.random() * 14;
    this.vehicles.push({
      group, lane, z, speed,
      width: kind === "truck" ? 2.4 : kind === "scooter" ? 0.7 : kind === "auto" ? 1.5 : 2.0,
      length: kind === "truck" ? 7.5 : kind === "scooter" ? 1.8 : kind === "auto" ? 2.6 : 4.5,
      hit: false, kind,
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

  private bindInput() { window.addEventListener("keydown", this.keyHandler); }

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
    if (this.state.status !== "playing") return;
    this.elapsed += dt;
    this.state.timeLeft = Math.max(0, WIN_TIME - this.elapsed);

    const forwardSpeed = 48 + Math.min(this.elapsed * 1.2, 32);

    // Scroll road texture (asphalt streaming toward camera)
    this.roadTex.offset.y -= (forwardSpeed * dt) / 8;

    // Move scenery toward camera and loop
    this.scenery.children.forEach((b) => {
      b.position.z += forwardSpeed * dt;
      if (b.position.z > 15) b.position.z -= 540;
    });

    // Vehicles
    for (const v of this.vehicles) {
      v.z += (forwardSpeed - v.speed) * dt;
      v.group.position.z = v.z;
      // Wobble scooters slightly
      if (v.kind === "scooter") v.group.rotation.z = Math.sin(this.elapsed * 4 + v.z) * 0.05;
    }
    this.vehicles = this.vehicles.filter((v) => {
      if (v.z > 8) { this.despawn(v); return false; }
      return true;
    });
    this.spawnTimer -= dt;
    const spawnInterval = Math.max(0.22, 0.75 - this.elapsed * 0.022);
    if (this.spawnTimer <= 0) {
      this.spawnVehicle();
      if (this.elapsed > 6 && Math.random() < 0.25) this.spawnVehicle(-140 - Math.random() * 20);
      this.spawnTimer = spawnInterval;
    }

    // Lane lerp + camera bob
    const targetX = LANE_X[this.targetLane + 1];
    const dx = targetX - this.currentX;
    this.currentX += dx * Math.min(1, dt * 8);
    this.bikeTilt += ((-dx * 0.18) - this.bikeTilt) * Math.min(1, dt * 6);
    this.camera.position.x = this.currentX;
    this.camera.position.y = 1.55 + Math.sin(this.elapsed * 26) * 0.014;
    this.camera.rotation.z = this.bikeTilt;
    this.camera.rotation.x = Math.sin(this.elapsed * 13) * 0.004;
    this.state.lane = this.targetLane;
    this.state.speed = Math.round(forwardSpeed * 3.6);

    // Collisions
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
        this.state.hitPulse += 1;
        this.invuln = 0.9;
        this.bikeTilt += 0.5 * (bikeX < vx ? -1 : 1);
        if (this.state.lives <= 0) this.state.status = "lost";
      }
    }

    if (this.state.timeLeft <= 0 && this.state.status === "playing") this.state.status = "won";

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
