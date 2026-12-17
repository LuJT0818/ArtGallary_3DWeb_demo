import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { artworks } from './data.js';
import {
  makeDamaskTexture,
  makeMarbleTexture,
  makeParquetTexture,
  makePlaqueTexture,
  makeGrainTexture,
  rng,
} from './textures.js';

const PI = Math.PI;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

const BAYS = [
  [-9.8, -1.25],
  [-1.25, 1.9],
  [1.9, 5.2],
  [5.2, 9.95],
  [9.95, 13.55],
  [13.55, 17.15],
  [17.15, 24.2],
  [24.2, 30.0],
];
const PILASTER_X = [-6.0, -1.25, 1.9, 5.2, 9.95, 13.55, 17.15, 24.2, 30.0];
const SCONCE_X = [-5.6, 1.9, 5.2, 9.95, 13.55, 17.15, 24.2, 27.1];
const MIRROR_X = 20.675;

/* ------------------------------------------------------------------ */
/*  Geometry helpers                                                   */
/* ------------------------------------------------------------------ */
function traceRoundedRect(path, hw, hh, r, clockwise = false) {
  r = Math.min(r, hw, hh);
  if (!clockwise) {
    path.moveTo(-hw + r, -hh);
    path.lineTo(hw - r, -hh);
    path.quadraticCurveTo(hw, -hh, hw, -hh + r);
    path.lineTo(hw, hh - r);
    path.quadraticCurveTo(hw, hh, hw - r, hh);
    path.lineTo(-hw + r, hh);
    path.quadraticCurveTo(-hw, hh, -hw, hh - r);
    path.lineTo(-hw, -hh + r);
    path.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  } else {
    path.moveTo(-hw + r, -hh);
    path.quadraticCurveTo(-hw, -hh, -hw, -hh + r);
    path.lineTo(-hw, hh - r);
    path.quadraticCurveTo(-hw, hh, -hw + r, hh);
    path.lineTo(hw - r, hh);
    path.quadraticCurveTo(hw, hh, hw, hh - r);
    path.lineTo(hw, -hh + r);
    path.quadraticCurveTo(hw, -hh, hw - r, -hh);
  }
  path.closePath();
  return path;
}

function makeRingGeometry(oHW, oHH, iHW, iHH, opts = {}) {
  const {
    depth = 0.1,
    bevel = 0.02,
    bevelSize = bevel * 0.7,
    rOuter = 0.04,
    rInner = 0.014,
  } = opts;
  const shape = new THREE.Shape();
  traceRoundedRect(shape, oHW, oHH, rOuter, false);
  if (iHW > 0.001) {
    const hole = new THREE.Path();
    traceRoundedRect(hole, iHW, iHH, rInner, true);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 4,
    steps: 1,
  });
  geo.computeBoundingBox();
  geo.translate(0, 0, -geo.boundingBox.min.z);
  geo.computeBoundingBox();
  return geo;
}

function archShape(hw, bottom, springY, clockwise = false) {
  const s = clockwise ? new THREE.Path() : new THREE.Shape();
  if (!clockwise) {
    s.moveTo(-hw, bottom);
    s.lineTo(hw, bottom);
    s.lineTo(hw, springY);
    s.absarc(0, springY, hw, 0, PI, false);
    s.lineTo(-hw, bottom);
  } else {
    s.moveTo(-hw, bottom);
    s.lineTo(-hw, springY);
    s.absarc(0, springY, hw, PI, 0, true);
    s.lineTo(hw, bottom);
  }
  s.closePath();
  return s;
}

function archRingGeometry(oHW, iHW, oBottom, iBottom, springY, opts = {}) {
  const { depth = 0.15, bevel = 0.026, bevelSize = 0.016 } = opts;
  const shape = archShape(oHW, oBottom, springY, false);
  const hole = archShape(iHW, iBottom, springY, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 28,
    steps: 1,
  });
  geo.computeBoundingBox();
  geo.translate(0, 0, -geo.boundingBox.min.z);
  geo.computeBoundingBox();
  return geo;
}

/* ------------------------------------------------------------------ */
/*  A tiny planar reflector tuned for a warm parquet floor             */
/* ------------------------------------------------------------------ */
const ParquetReflectorShader = {
  name: 'ParquetReflectorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorldPos;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    varying vec4 vUv;
    varying vec3 vWorldPos;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
    float noise(vec2 p){
      vec2 i = floor(p), f = fract(p);
      f = f*f*(3.0-2.0*f);
      return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y);
    }
    void main() {
      // Slight ripple so the mirror image feels like hand-polished wax, not glass.
      vec2 uv = vUv.xy / vUv.w;
      vec2 rip = vec2(noise(vWorldPos.xz * 1.3), noise(vWorldPos.xz * 1.3 + 17.0)) - 0.5;
      uv += rip * 0.0038;
      vec3 r = texture2D(tDiffuse, uv).rgb;
      vec4 blurUv = vUv;
      blurUv.x += 0.0032 * vUv.w;
      r += texture2D(tDiffuse, blurUv.xy / blurUv.w).rgb * 0.45;
      blurUv.x -= 0.0064 * vUv.w;
      r += texture2D(tDiffuse, blurUv.xy / blurUv.w).rgb * 0.45;
      r /= 1.9;

      // Warm antique tone, softened by distance from the wall.
      float distFade = smoothstep(34.0, 5.0, abs(vWorldPos.z - 5.0));
      vec3 tint = color * vec3(1.0, 0.88, 0.74);
      vec3 outc = r * tint * mix(0.55, 1.0, distFade);
      gl_FragColor = vec4(outc, 1.0);
    }
  `,
};

/* ------------------------------------------------------------------ */
/*  Main gallery                                                       */
/* ------------------------------------------------------------------ */
export class GalleryScene {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.cb = callbacks;

    this.progress = 0;
    this.targetProgress = 0;
    this.hovered = -1;
    this.activeIndex = 0;
    this.isDetail = false;
    this.zoom = 0;
    this.zoomArtIndex = 0;
    this.blocked = false;
    this.renderPaused = false;
    this.intro = 1;
    this.time = 0;
    this._quality = { ema: 1 / 60, lowFor: 0, highFor: 0, lastChange: 0 };
    this.pointer = new THREE.Vector2(0, 0);
    this.pointerSmooth = new THREE.Vector2(0, 0);
    this.ndc = new THREE.Vector2(-10, -10);
    this.pointerOnCanvas = false;
    this.clientX = 0;
    this.clientY = 0;

    this.path = {
      camStart: new THREE.Vector3(-4.85, 2.6, 8.65),
      camEnd: new THREE.Vector3(9.5, 2.42, 5.28),
      lookStart: new THREE.Vector3(3.2, 3.24, 0.02),
      lookEnd: new THREE.Vector3(14.45, 3.2, 0.02),
    };

    // Instanced ornament collectors (filled while frames are assembled)
    this._defs = { petals: [], rings: [], centers: [], beads: [] };

    this.artworks = [];
    this.hitPlanes = [];
    this.focusTimes = [];
    this._lastPercent = -1;
    this._lastHoverAnchor = null;

    this._tmp = {
      v1: new THREE.Vector3(),
      v2: new THREE.Vector3(),
      v3: new THREE.Vector3(),
      cam: new THREE.Vector3(),
      look: new THREE.Vector3(),
      focusCam: new THREE.Vector3(),
      focusLook: new THREE.Vector3(),
      anchor: new THREE.Vector3(),
    };

    this._onResize = this._onResize.bind(this);
    this._onWheel = this._onWheel.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerLeave = this._onPointerLeave.bind(this);
    this._onClick = this._onClick.bind(this);
    this._tick = this._tick.bind(this);
  }

  /* ---------------------------------------------------------------- */
  /*  Init                                                             */
  /* ---------------------------------------------------------------- */
  async init() {
    this._setupRenderer();
    this._setupPost();
    this._setupEnvironment();
    this._setupMaterials();

    const loader = new THREE.TextureLoader();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const artTextures = await Promise.all(
      artworks.map(async (a) => {
        const tex = await loader.loadAsync(a.image);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(16, maxAniso);
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        return tex;
      })
    );

    this._buildArchitecture();
    this._buildArtworks(artTextures);
    this._buildInstancedOrnaments();
    this._buildDust();
    this._setupEvents();
    this._computeFocusTimes();

    this._onResize();
    this.renderer.shadowMap.needsUpdate = true;

    // First pose + warm-up render so shaders compile before the curtain lifts
    this._poseCamera(0, 0, 0, easeOutCubic(this.intro));
    this.composer.render(0);
    this._updateActive(true);
    this._emitProgress(true);

    this.lastTime = performance.now();
    this._raf = requestAnimationFrame(this._tick);
    return this.focusTimes;
  }

  _setupRenderer() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Resolution policy: keep the 4×MSAA scene target within a fixed pixel budget so
    // VRAM stays flat on HiDPI / 4K screens, and allow the loop to lower the internal
    // render scale temporarily when frame time slips (restored automatically).
    this.dprCap = 1.5;
    this.maxBufferPixels = 3_800_000;
    this.minRenderScale = 0.65;
    this.renderScale = 1;
    this.pixelBudget = this.maxBufferPixels;
    this.dpr = this._resolveDpr(w, h);

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(this.dpr);
    renderer.setSize(w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.domElement.id = 'stage';
    renderer.domElement.setAttribute('aria-label', 'Galerie 3D du musée Aurélia');
    this.container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x100504);

    this.camera = new THREE.PerspectiveCamera(41, w / h, 0.08, 160);
    this.scene.add(this.camera);
    this._updateCameraFov();

    this.raycaster = new THREE.Raycaster();
  }

  _resolveDpr(w, h) {
    const device = Math.min(window.devicePixelRatio || 1, this.dprCap);
    const budget = Math.sqrt(this.maxBufferPixels / Math.max(1, w * h));
    return Math.min(device, budget) * this.renderScale;
  }

  _updateCameraFov() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const baseHFov = 67.5 * (PI / 180);
    const vfov = 2 * Math.atan(Math.tan(baseHFov / 2) / aspect);
    this.camera.fov = clamp((vfov * 180) / PI, 31, 64);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  _setupPost() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthBuffer: true,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(this.dpr);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.2, 0.58, 0.91);
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    // RenderPass → Bloom → Output all read/write readBuffer (rt2); rt1 is never touched.
    this.composer.renderTarget1.dispose();
    this._releasedComposerRT = true;
  }

  _setupEnvironment() {
    const envScene = new THREE.Scene();
    const C = (r, g, b) => new THREE.Color().setRGB(r, g, b);

    const room = new THREE.Mesh(
      new THREE.BoxGeometry(44, 26, 44),
      new THREE.MeshBasicMaterial({ color: 0x1b0b07, side: THREE.BackSide })
    );
    envScene.add(room);

    const panel = (w, h, x, y, z, color, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
      );
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      envScene.add(m);
    };

    // Warm overhead light coves
    panel(7, 1.3, -7, 12.6, 0, C(7.5, 4.6, 2.2), PI / 2, 0, 0);
    panel(7, 1.3, 0, 12.6, 0, C(8.4, 5.2, 2.5), PI / 2, 0, 0);
    panel(7, 1.3, 7, 12.6, 0, C(7.2, 4.4, 2.1), PI / 2, 0, 0);
    panel(18, 7, 0, 12.2, -4, C(1.9, 1.15, 0.55), PI / 2, 0, 0);

    // Tall sunlit windows on the camera side
    panel(6.5, 8.5, -8.2, 4.5, 15, C(4.7, 3.0, 1.45), 0, PI, 0);
    panel(6.5, 8.5, 0, 4.5, 15, C(3.9, 2.5, 1.2), 0, PI, 0);
    panel(6.5, 8.5, 8.2, 4.5, 15, C(4.4, 2.9, 1.4), 0, PI, 0);
    // Soft sky panel for a restrained cool counterpoint
    panel(4, 6, -18, 5, 2, C(0.95, 1.35, 1.9), 0, PI / 2, 0);
    panel(4, 5, 18, 5, 3, C(1.5, 1.1, 0.65), 0, -PI / 2, 0);
    // Bright slivers for crisp gold speculars
    panel(0.55, 6.5, -5, 6, 14.5, C(13, 8.5, 4.2), 0, PI, 0);
    panel(0.55, 6.5, 4, 6, 14.5, C(12, 8, 4.0), 0, PI, 0);
    panel(0.4, 4, 9.5, 7, 9, C(10, 7, 3.6), 0, PI, 0);
    panel(9, 0.35, 0, 9.2, 12.5, C(12, 8.5, 4.5), 0, PI, 0);
    // Dark warm ground
    panel(30, 30, 0, -11.5, 0, C(0.12, 0.05, 0.025), -PI / 2, 0, 0);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const rt = pmrem.fromScene(envScene, 0.035, 0.1, 100);
    this.scene.environment = rt.texture;
    this.scene.environmentIntensity = 0.62;
    pmrem.dispose();

    envScene.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
  }

  _setupMaterials() {
    const M = {};
    const grain = makeGrainTexture();
    grain.repeat.set(2.5, 2.5);
    grain.anisotropy = 4;

    const goldBase = {
      metalness: 1.0,
      clearcoat: 0.25,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.15,
      bumpMap: grain,
      bumpScale: 0.35,
    };
    M.goldMain = new THREE.MeshPhysicalMaterial({
      ...goldBase,
      color: 0xc8933c,
      roughness: 0.27,
    });
    M.goldBright = new THREE.MeshPhysicalMaterial({
      ...goldBase,
      color: 0xf0bf62,
      roughness: 0.16,
      clearcoat: 0.4,
      envMapIntensity: 1.6,
    });
    M.goldOld = new THREE.MeshPhysicalMaterial({
      ...goldBase,
      color: 0x8a5f24,
      roughness: 0.38,
      envMapIntensity: 0.9,
    });
    M.goldDeep = new THREE.MeshPhysicalMaterial({
      ...goldBase,
      color: 0x4f3314,
      roughness: 0.44,
      envMapIntensity: 0.75,
    });
    M.darkWood = new THREE.MeshStandardMaterial({
      color: 0x1d0f0a,
      roughness: 0.58,
      metalness: 0.15,
    });
    M.ironDark = new THREE.MeshStandardMaterial({
      color: 0x120b08,
      roughness: 0.42,
      metalness: 0.75,
    });

    const marbleCream = makeMarbleTexture({ repeat: [1, 1], tone: 'cream' });
    marbleCream.anisotropy = 8;
    M.cream = new THREE.MeshPhysicalMaterial({
      color: 0xf4e8d1,
      map: marbleCream,
      roughness: 0.46,
      metalness: 0.0,
      clearcoat: 0.22,
      clearcoatRoughness: 0.35,
      envMapIntensity: 0.65,
    });
    M.creamPlain = new THREE.MeshStandardMaterial({
      map: marbleCream,
      color: 0xdcc7a7,
      roughness: 0.66,
      metalness: 0.0,
    });
    M.creamLight = new THREE.MeshStandardMaterial({
      map: marbleCream,
      color: 0xfff4df,
      roughness: 0.52,
    });

    const marbleRed = makeMarbleTexture({ repeat: [10, 1], tone: 'red' });
    marbleRed.anisotropy = 8;
    M.bordeauxMarble = new THREE.MeshPhysicalMaterial({
      map: marbleRed,
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.0,
      clearcoat: 0.65,
      clearcoatRoughness: 0.14,
      envMapIntensity: 0.95,
    });

    M.velvet = new THREE.MeshPhysicalMaterial({
      color: 0x5c0d17,
      roughness: 0.94,
      sheen: 1.0,
      sheenColor: new THREE.Color(0xc23a4e),
      sheenRoughness: 0.55,
      metalness: 0.0,
    });

    M.wax = new THREE.MeshStandardMaterial({
      color: 0xf2dfbf,
      roughness: 0.62,
      metalness: 0.0,
      emissive: 0xffa64d,
      emissiveIntensity: 0.35,
    });

    M.bulb = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(3.4, 2.1, 1.0),
      toneMapped: true,
    });
    M.bulbSmall = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(2.6, 1.6, 0.75),
      toneMapped: true,
    });

    M.crystal = new THREE.MeshPhysicalMaterial({
      color: 0xfff2db,
      roughness: 0.05,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.72,
      emissive: new THREE.Color().setRGB(0.95, 0.58, 0.25),
      emissiveIntensity: 0.62,
      envMapIntensity: 2.0,
      depthWrite: false,
    });

    M.mirror = new THREE.MeshPhysicalMaterial({
      color: 0xc4a98e,
      metalness: 1.0,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.55,
      emissive: new THREE.Color(0x281408),
      emissiveIntensity: 0.5,
    });

    M.frieze = new THREE.MeshStandardMaterial({
      color: 0x2a1114,
      roughness: 0.62,
      metalness: 0.2,
    });
    M.dado = new THREE.MeshStandardMaterial({
      color: 0x2d1418,
      roughness: 0.78,
      metalness: 0.05,
    });
    M.ceiling = new THREE.MeshStandardMaterial({
      map: marbleCream,
      color: 0xcbb38f,
      roughness: 0.72,
    });

    this.mats = M;
    this.grainTex = grain;
  }

  /* ---------------------------------------------------------------- */
  /*  Architecture                                                     */
  /* ---------------------------------------------------------------- */
  _bar(parent, w, h, d, mat, x, y, z, opts = {}) {
    const r = opts.radius ?? Math.min(0.012, d * 0.42, h * 0.42, w * 0.42);
    const geo = new RoundedBoxGeometry(w, h, d, 2, Math.max(0.001, r));
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = opts.cast ?? true;
    m.receiveShadow = opts.receive ?? true;
    parent.add(m);
    return m;
  }

  _addInstances(geo, mat, list, opts = {}) {
    if (!list.length) return null;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.p[0], it.p[1], it.p[2]);
      const e = it.e;
      dummy.rotation.set(e ? e[0] : 0, e ? e[1] : 0, e ? e[2] : 0);
      const s = it.s;
      dummy.scale.set(s ? s[0] : 1, s ? s[1] : 1, s ? s[2] : 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = opts.cast ?? false;
    inst.receiveShadow = opts.receive ?? false;
    inst.frustumCulled = false;
    inst.computeBoundingSphere();
    (opts.parent || this.scene).add(inst);
    return inst;
  }

  // Bake every static, opaque mesh under `root` into one mesh per material/shadow
  // state. Geometry and materials are untouched, so the result is pixel-equivalent;
  // it only removes per-draw overhead (hundreds of tiny boxes / ornaments).
  _mergeStaticMeshes(root) {
    root.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const buckets = new Map();
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      if (o === this.floorMirror) return;
      const m = o.material;
      if (!m || Array.isArray(m) || m.transparent || m.isShaderMaterial || !(m.opacity >= 1)) return;
      if (o.renderOrder) return;
      const attrs = Object.keys(o.geometry.attributes).sort().join(',');
      const key = [m.uuid, o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0, o.geometry.index ? 1 : 0, attrs].join('|');
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat: m, cast: o.castShadow, receive: o.receiveShadow, meshes: [] }));
      b.meshes.push(o);
    });

    const removed = [];
    const mtx = new THREE.Matrix4();
    for (const b of buckets.values()) {
      if (b.meshes.length < 2) continue;
      const clones = b.meshes.map((o) => {
        const g = o.geometry.clone();
        mtx.multiplyMatrices(rootInv, o.matrixWorld);
        g.applyMatrix4(mtx);
        return g;
      });
      const merged = mergeGeometries(clones, false);
      for (const g of clones) g.dispose();
      if (!merged) continue;
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, b.mat);
      mesh.name = 'merged';
      mesh.castShadow = b.cast;
      mesh.receiveShadow = b.receive;
      mesh.matrixAutoUpdate = false;
      root.add(mesh);
      removed.push(...b.meshes);
    }
    if (!removed.length) return 0;

    const removedSet = new Set(removed);
    for (const o of removed) if (o.parent) o.parent.remove(o);
    const used = new Set();
    this.scene.traverse((o) => {
      if (o.isMesh && !removedSet.has(o)) used.add(o.geometry);
    });
    for (const o of removed) if (!used.has(o.geometry)) o.geometry.dispose();
    root.updateMatrixWorld(true);
    return removed.length;
  }

  _buildArchitecture() {
    const M = this.mats;
    const A = (this.arch = new THREE.Group());
    A.name = 'architecture';
    this.scene.add(A);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    /* ---- Wall -----------------bell--------------------------------- */
    const damask = makeDamaskTexture({ repeat: [30, 6.1], aniso: Math.min(16, maxAniso) });
    const wallMat = new THREE.MeshStandardMaterial({
      map: damask,
      roughness: 0.9,
      metalness: 0.0,
      bumpMap: damask,
      bumpScale: 0.012,
    });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(48, 9.7), wallMat);
    wall.position.set(10, 4.8, 0);
    wall.receiveShadow = true;
    A.add(wall);

    // Upper plaster above the cornice
    const upper = new THREE.Mesh(new THREE.PlaneGeometry(48, 2.55), M.creamPlain);
    upper.position.set(10, 8.36, -0.012);
    upper.receiveShadow = false;
    A.add(upper);

    /* ---- Reflective parquet floor ---------------------------------- */
    const reflectorGeo = new THREE.PlaneGeometry(86, 58);
    const floorMirror = new Reflector(reflectorGeo, {
      clipBias: 0.003,
      textureWidth: 960,
      textureHeight: 540,
      color: 0xffffff,
      multisample: 0,
      shader: ParquetReflectorShader,
    });
    floorMirror.rotation.x = -PI / 2;
    floorMirror.position.set(9.5, 0, 13.5);
    A.add(floorMirror);
    this.floorMirror = floorMirror;
    // The waxed parquet is deliberately soft. Its mirror pass is refreshed every
    // second frame while the camera or a frame is moving, then frozen at rest;
    // the loop flags `_reflectionDue` (and forces one settling refresh).
    this._frameCount = 0;
    this._reflectionDue = true;
    this._reflectionMoving = false;
    const reflectRender = floorMirror.onBeforeRender;
    floorMirror.onBeforeRender = (renderer, scene, camera) => {
      if (!this._reflectionDue) return;
      this._reflectionDue = false;
      reflectRender.call(floorMirror, renderer, scene, camera);
    };

    const parquet = makeParquetTexture({ size: 1024, cells: 8, aniso: Math.min(16, maxAniso) });
    parquet.repeat.set(86 / 3.1, 58 / 3.1);
    const floorOverlay = new THREE.Mesh(
      new THREE.PlaneGeometry(86, 58),
      new THREE.MeshPhysicalMaterial({
        map: parquet,
        color: 0xffffff,
        roughness: 0.3,
        metalness: 0.0,
        clearcoat: 0.65,
        clearcoatRoughness: 0.18,
        envMapIntensity: 0.75,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      })
    );
    floorOverlay.rotation.x = -PI / 2;
    floorOverlay.position.set(9.5, 0.008, 13.5);
    floorOverlay.receiveShadow = true;
    floorOverlay.renderOrder = 1;
    A.add(floorOverlay);

    /* ---- Skirting, dado & chair rail -------------------------------- */
    this._bar(A, 48, 0.36, 0.16, M.bordeauxMarble, 10, 0.18, 0.08);
    this._bar(A, 48, 0.045, 0.21, M.goldBright, 10, 0.375, 0.105);
    this._bar(A, 48, 0.72, 0.035, M.dado, 10, 0.79, 0.022, { cast: false });

    // Dado panels
    for (const [x0, x1] of BAYS) {
      const cx = (x0 + x1) / 2;
      const pw = x1 - x0 - 0.5;
      const py0 = 0.53;
      const py1 = 1.04;
      const cy = (py0 + py1) / 2;
      const hh = py1 - py0;
      this._bar(A, pw, 0.04, 0.05, M.goldOld, cx, py1, 0.055, { cast: false });
      this._bar(A, pw, 0.04, 0.05, M.goldOld, cx, py0, 0.055, { cast: false });
      this._bar(A, 0.04, hh, 0.05, M.goldOld, x0 + 0.25, cy, 0.055, { cast: false });
      this._bar(A, 0.04, hh, 0.05, M.goldOld, x1 - 0.25, cy, 0.055, { cast: false });
      // Small gilt lozenge in the centre of each dado panel
      this._bar(A, 0.14, 0.14, 0.035, M.goldOld, cx, cy, 0.06, {
        cast: false,
        radius: 0.012,
      }).rotation.z = PI / 4;
    }

    this._bar(A, 48, 0.032, 0.15, M.goldMain, 10, 1.175, 0.075);
    this._bar(A, 48, 0.085, 0.2, M.cream, 10, 1.238, 0.1);
    this._bar(A, 48, 0.025, 0.165, M.goldBright, 10, 1.295, 0.082);

    /* ---- Gilded wall panels ----------------------------------------- */
    for (const [x0, x1] of BAYS) {
      const l = x0 + 0.17;
      const r = x1 - 0.17;
      const cx = (l + r) / 2;
      const b = 1.44;
      const t = 5.59;
      const cy = (b + t) / 2;
      const hh = t - b;
      const ww = r - l;
      this._bar(A, ww, 0.052, 0.055, M.goldMain, cx, t, 0.04, { cast: false });
      this._bar(A, ww, 0.052, 0.055, M.goldMain, cx, b, 0.04, { cast: false });
      this._bar(A, 0.052, hh, 0.055, M.goldMain, l, cy, 0.04, { cast: false });
      this._bar(A, 0.052, hh, 0.055, M.goldMain, r, cy, 0.04, { cast: false });
      // Inner hairline
      const inset = 0.075;
      this._bar(A, ww - 2 * inset, 0.022, 0.042, M.goldBright, cx, t - inset, 0.045, {
        cast: false,
      });
      this._bar(A, ww - 2 * inset, 0.022, 0.042, M.goldBright, cx, b + inset, 0.045, {
        cast: false,
      });
      this._bar(A, 0.022, hh - 2 * inset, 0.042, M.goldBright, l + inset, cy, 0.045, {
        cast: false,
      });
      this._bar(A, 0.022, hh - 2 * inset, 0.042, M.goldBright, r - inset, cy, 0.045, {
        cast: false,
      });
      // Corner blocks
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          this._bar(A, 0.11, 0.11, 0.065, M.goldBright, cx + sx * (ww / 2 - 0.03), cy + sy * (hh / 2 - 0.03), 0.045, {
            cast: false,
            radius: 0.02,
          });
        }
      }
    }

    /* ---- Frieze ------------------------------------------------------ */
    this._bar(A, 48, 0.49, 0.07, M.frieze, 10, 5.975, 0.035, { cast: false });
    this._bar(A, 48, 0.05, 0.12, M.goldBright, 10, 5.705, 0.065);
    this._bar(A, 48, 0.05, 0.13, M.goldMain, 10, 6.245, 0.07);
    const friezeDots = [];
    for (let x = -9.7; x < 31; x += 0.46) {
      friezeDots.push({ p: [x, 5.985, 0.082], e: [0, 0, PI / 4], s: [0.05, 0.05, 0.026] });
    }
    this._addInstances(new THREE.SphereGeometry(1, 6, 4), M.goldBright, friezeDots, {
      parent: A,
    });

    /* ---- Cornice with dentils ---------------------------------------- */
    this._bar(A, 48, 0.1, 0.25, M.cream, 10, 6.32, 0.12);
    this._bar(A, 48, 0.046, 0.34, M.goldBright, 10, 6.395, 0.16);
    this._bar(A, 48, 0.16, 0.38, M.cream, 10, 6.5, 0.185);
    const dentils = [];
    for (let x = -13.8; x < 34; x += 0.2) {
      dentils.push({ p: [x, 6.5, 0.405], s: [0.085, 0.105, 0.07] });
    }
    this._addInstances(new THREE.BoxGeometry(1, 1, 1), M.goldMain, dentils, {
      parent: A,
      cast: false,
    });
    this._bar(A, 48, 0.05, 0.46, M.goldBright, 10, 6.6, 0.215);
    this._bar(A, 48, 0.19, 0.5, M.cream, 10, 6.72, 0.24);
    this._bar(A, 48, 0.06, 0.6, M.goldMain, 10, 6.845, 0.285);
    this._bar(A, 48, 0.17, 0.68, M.cream, 10, 6.97, 0.325);
    this._bar(A, 48, 0.048, 0.75, M.goldBright, 10, 7.078, 0.355);
    this._bar(A, 48, 0.085, 0.8, M.cream, 10, 7.145, 0.385);

    /* ---- Pilasters --------------------------------------------------- */
    for (const px of PILASTER_X) this._buildPilaster(px);

    /* ---- Ceiling ----------------------------------------------------- */
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(58, 34), M.ceiling);
    ceil.rotation.x = PI / 2;
    ceil.position.set(10, 9.62, 11);
    A.add(ceil);
    for (const z of [0.8, 5.0, 9.2, 13.4, 17.6]) {
      this._bar(A, 58, 0.18, 0.2, M.cream, 10, 9.5, z, { cast: false, receive: false });
      this._bar(A, 58, 0.03, 0.07, M.goldOld, 10, 9.4, z, { cast: false, receive: false });
    }
    for (const x of [-11, -6.2, -1.4, 3.4, 8.2, 13.0, 17.8, 22.6, 27.4, 32.2]) {
      this._bar(A, 0.2, 0.18, 34, M.cream, x, 9.5, 11, { cast: false, receive: false });
      this._bar(A, 0.07, 0.03, 34, M.goldOld, x, 9.4, 11, { cast: false, receive: false });
    }
    const ceilRosettes = [];
    for (const z of [5.0, 9.2, 13.4]) {
      for (const x of [-6.2, -1.4, 3.4, 8.2, 13.0, 17.8, 22.6, 27.4]) {
        ceilRosettes.push({ p: [x, 9.38, z + 2.1], s: [0.17, 0.045, 0.17] });
      }
    }
    this._addInstances(new THREE.SphereGeometry(1, 8, 6), M.goldOld, ceilRosettes, { parent: A });

    /* ---- Chandeliers, chandelier lights ------------------------------ */
    this._buildChandelier(-3.4, 6.15, 3.9, 1.0);
    this._buildChandelier(11.25, 5.8, 3.2, 0.92);
    this._buildChandelier(20.55, 5.86, 3.57, 0.88);

    /* ---- Wall sconces ------------------------------------------------- */
    for (const x of SCONCE_X) this._buildSconce(x, 4.66, 0.3);

    /* ---- End bay: arched mirror, console, candelabra ------------------ */
    this._buildEndBay();

    /* ---- Sunburst mirror in the lateral gallery ------------------------ */
    this._buildSunburst(27.1, 3.58, 0.09);

    /* ---- Rope barrier -------------------------------------------------- */
    this._buildBarrier();

    /* ---- Ambient / fill lights ----------------------------------------- */
    const hemi = new THREE.HemisphereLight(0xffdcb4, 0x1b0807, 0.26);
    this.scene.add(hemi);

    const fill = new THREE.DirectionalLight(0xffd5a6, 0.22);
    fill.position.set(2, 9, 12);
    fill.target.position.set(9, 3.3, 0);
    this.scene.add(fill, fill.target);

    const chandLights = [
      [-2.6, 6.9, 3.5, 26],
      [11.25, 6.8, 3.15, 24],
      [20.55, 6.85, 3.5, 22],
    ];
    for (const [x, y, z, intensity] of chandLights) {
      const p = new THREE.PointLight(0xffc78a, intensity, 16, 2);
      p.position.set(x, y, z);
      this.scene.add(p);
    }

    // Flatten the whole static architecture into a few material batches
    this._mergeStaticMeshes(A);
    A.matrixAutoUpdate = false;
  }

  _buildPilaster(px) {
    const M = this.mats;
    const A = this.arch;

    // Pedestal
    this._bar(A, 0.77, 0.1, 0.35, M.cream, px, 0.41, 0.12, { cast: false });
    this._bar(A, 0.68, 0.04, 0.31, M.goldBright, px, 0.485, 0.11, { cast: false });
    this._bar(A, 0.63, 0.47, 0.27, M.cream, px, 0.75, 0.1, { cast: false });
    this._bar(A, 0.7, 0.05, 0.32, M.goldMain, px, 1.03, 0.115, { cast: false });
    this._bar(A, 0.78, 0.07, 0.36, M.cream, px, 1.1, 0.13, { cast: false });

    // Shaft
    this._bar(A, 0.54, 4.03, 0.18, M.cream, px, 3.16, 0.095, { radius: 0.02 });
    const fluteGeo = new THREE.CylinderGeometry(0.026, 0.026, 3.62, 10);
    for (const off of [-0.19, -0.095, 0, 0.095, 0.19]) {
      const flute = new THREE.Mesh(fluteGeo, M.creamLight);
      flute.position.set(px + off, 3.12, 0.18);
      flute.castShadow = true;
      flute.receiveShadow = true;
      A.add(flute);
    }

    // Capital
    this._bar(A, 0.62, 0.055, 0.27, M.goldBright, px, 5.215, 0.115, { cast: false });
    this._bar(A, 0.56, 0.13, 0.25, M.cream, px, 5.305, 0.11, { cast: false });
    this._bar(A, 0.66, 0.075, 0.29, M.cream, px, 5.405, 0.12, { cast: false });

    // Volutes & acanthus hint
    const voluteGeo = new THREE.TorusGeometry(0.072, 0.026, 8, 18);
    const voluteCore = new THREE.SphereGeometry(0.036, 10, 8);
    for (const sx of [-1, 1]) {
      const v = new THREE.Mesh(voluteGeo, M.goldBright);
      v.position.set(px + sx * 0.235, 5.39, 0.225);
      A.add(v);
      const c = new THREE.Mesh(voluteCore, M.goldMain);
      c.position.set(px + sx * 0.235, 5.39, 0.245);
      A.add(c);
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), M.goldOld);
      leaf.scale.set(0.045, 0.11, 0.03);
      leaf.position.set(px + sx * 0.13, 5.3, 0.245);
      leaf.rotation.z = -sx * 0.55;
      A.add(leaf);
    }
    const bud = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M.goldBright);
    bud.scale.set(0.06, 0.085, 0.04);
    bud.position.set(px, 5.47, 0.24);
    A.add(bud);

    this._bar(A, 0.78, 0.085, 0.33, M.cream, px, 5.49, 0.13, { cast: false });
    this._bar(A, 0.72, 0.042, 0.36, M.goldBright, px, 5.552, 0.145, { cast: false });
    this._bar(A, 0.84, 0.07, 0.4, M.cream, px, 5.612, 0.16, { cast: false });
  }

  _buildChandelier(x, y, z, scale = 1) {
    const M = this.mats;
    const G = new THREE.Group();
    G.position.set(x, y, z);
    G.scale.setScalar(scale);
    this.scene.add(G);

    // Central turned stem (lathe)
    const profile = [
      [0.05, 0.02],
      [0.1, 0.06],
      [0.05, 0.16],
      [0.12, 0.3],
      [0.2, 0.55],
      [0.11, 0.82],
      [0.07, 1.05],
      [0.16, 1.24],
      [0.28, 1.4],
      [0.34, 1.46],
      [0.16, 1.56],
      [0.09, 1.76],
      [0.15, 1.9],
      [0.07, 2.05],
      [0.04, 2.4],
      [0.09, 2.5],
    ].map(([r, yy]) => new THREE.Vector2(r, yy));
    const stem = new THREE.Mesh(new THREE.LatheGeometry(profile, 20), M.goldMain);
    stem.castShadow = false;
    G.add(stem);

    const tiers = [
      { n: 12, R: 1.42, y: 1.05, dip: 0.48, phase: 0 },
      { n: 8, R: 0.96, y: 1.72, dip: 0.34, phase: PI / 8 },
    ];

    const cupGeo = new THREE.CylinderGeometry(0.095, 0.05, 0.09, 12);
    const candleGeo = new THREE.CylinderGeometry(0.034, 0.04, 0.25, 10);
    const bulbGeo = new THREE.SphereGeometry(0.06, 10, 8);
    const dropGeo = new THREE.OctahedronGeometry(0.06, 0);
    const beadGeo = new THREE.SphereGeometry(0.02, 6, 5);

    const allCups = [];
    const allCandles = [];
    const allBulbs = [];
    const allDrops = [];
    const allMiniBeads = [];

    for (const tier of tiers) {
      const { n, R, y: ty, dip, phase } = tier;

      const pts = [
        new THREE.Vector3(0.07, ty - 0.02, 0),
        new THREE.Vector3(R * 0.28, ty - dip * 0.55, 0),
        new THREE.Vector3(R * 0.62, ty - dip, 0),
        new THREE.Vector3(R * 0.88, ty - dip * 0.62, 0),
        new THREE.Vector3(R, ty + 0.02, 0),
      ];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.55);
      const armGeo = new THREE.TubeGeometry(curve, 18, 0.03, 6, false);
      const arms = new THREE.InstancedMesh(armGeo, M.goldMain, n);
      const dummy = new THREE.Object3D();

      for (let i = 0; i < n; i++) {
        const a = phase + (i / n) * PI * 2;
        dummy.position.set(0, 0, 0);
        dummy.rotation.set(0, a, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        arms.setMatrixAt(i, dummy.matrix);

        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ex = R * ca;
        const ez = R * sa;

        allCups.push({ p: [ex, ty + 0.07, ez] });
        allCandles.push({ p: [ex, ty + 0.07 + 0.13, ez] });
        allBulbs.push({ p: [ex, ty + 0.07 + 0.29, ez] });

        // Crystal pendants hanging from each arm
        for (let k = 0; k < 3; k++) {
          const rr = R * (0.58 + k * 0.16);
          allDrops.push({
            p: [rr * ca, ty - dip * (k === 0 ? 0.62 : 0.42) - 0.06 - k * 0.03, rr * sa],
            s: [0.85 + k * 0.16, 1.55 + k * 0.22, 0.85 + k * 0.16],
          });
          allMiniBeads.push({ p: [rr * ca, ty - dip * (k === 0 ? 0.62 : 0.42) + 0.02, rr * sa], s: [1, 1, 1] });
        }
        // Swags of tiny beads between tiers
        const m = 4;
        for (let k = 1; k < m; k++) {
          const rr = R * (0.35 + (0.55 * k) / m);
          const yy = ty - dip * 0.72 + Math.sin((k / m) * PI) * 0.05;
          allMiniBeads.push({ p: [rr * ca, yy, rr * sa], s: [0.85, 0.85, 0.85] });
        }
      }
      arms.instanceMatrix.needsUpdate = true;
      arms.frustumCulled = false;
      G.add(arms);
    }

    this._instancesInGroup(G, cupGeo, M.goldBright, allCups);
    this._instancesInGroup(G, candleGeo, M.wax, allCandles);
    this._instancesInGroup(G, bulbGeo, M.bulb, allBulbs.map((b) => ({ ...b, s: [1, 1.45, 1] })));
    this._instancesInGroup(G, dropGeo, M.crystal, allDrops);
    this._instancesInGroup(G, beadGeo, M.crystal, allMiniBeads);

    // Bottom finial crystal
    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), M.crystal);
    finial.scale.set(1, 1.9, 1);
    finial.position.set(0, -0.12, 0);
    G.add(finial);
    const finialCap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), M.goldBright);
    finialCap.position.set(0, 0.1, 0);
    G.add(finialCap);

    // Crown ring and hanging chain
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 28), M.goldBright);
    crown.rotation.x = PI / 2;
    crown.position.y = 2.15;
    G.add(crown);

    const rodLen = 9.62 - (y + 2.5 * scale);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, rodLen, 8), M.goldOld);
    rod.position.y = 2.5 + rodLen / 2;
    G.add(rod);
    const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.22, 0.1, 20), M.goldOld);
    rose.position.y = 2.5 + rodLen - 0.05;
    G.add(rose);

    return G;
  }

  _instancesInGroup(group, geo, mat, list) {
    if (!list.length) return null;
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.p[0], it.p[1], it.p[2]);
      dummy.rotation.set(0, 0, 0);
      const s = it.s;
      dummy.scale.set(s ? s[0] : 1, s ? s[1] : 1, s ? s[2] : 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    group.add(inst);
    return inst;
  }

  _buildSconce(x, y, z) {
    const M = this.mats;
    const G = new THREE.Group();
    G.position.set(x, y, z);
    this.arch.add(G);

    const back = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), M.goldMain);
    back.scale.set(0.115, 0.22, 0.045);
    G.add(back);
    const backMed = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M.goldBright);
    backMed.scale.set(0.055, 0.12, 0.04);
    backMed.position.z = 0.03;
    G.add(backMed);

    const cupGeo = new THREE.CylinderGeometry(0.058, 0.036, 0.06, 12);
    const candleGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.2, 10);
    const bulbGeo = new THREE.SphereGeometry(0.036, 10, 8);

    for (const sx of [-1, 1]) {
      const pts = [
        new THREE.Vector3(sx * 0.04, 0.01, 0.04),
        new THREE.Vector3(sx * 0.11, -0.07, 0.14),
        new THREE.Vector3(sx * 0.2, 0.02, 0.2),
        new THREE.Vector3(sx * 0.235, 0.16, 0.19),
        new THREE.Vector3(sx * 0.235, 0.21, 0.18),
      ];
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5), 14, 0.02, 6),
        M.goldBright
      );
      G.add(tube);
      const cup = new THREE.Mesh(cupGeo, M.goldBright);
      cup.position.set(sx * 0.235, 0.23, 0.18);
      G.add(cup);
      const candle = new THREE.Mesh(candleGeo, M.wax);
      candle.position.set(sx * 0.235, 0.36, 0.18);
      G.add(candle);
      const bulb = new THREE.Mesh(bulbGeo, M.bulbSmall);
      bulb.scale.set(1, 1.45, 1);
      bulb.position.set(sx * 0.235, 0.51, 0.18);
      G.add(bulb);
    }
    return G;
  }

  _buildEndBay() {
    const M = this.mats;
    const cx = MIRROR_X;
    const G = new THREE.Group();
    G.position.set(cx, 0, 0);
    this.arch.add(G);

    /* Arched mirror */
    const oHW = 1.44;
    const iHW = 1.22;
    const springY = 4.05;
    const oBottom = 1.46;
    const iBottom = 1.68;

    const mirrorGeo = new THREE.ShapeGeometry(archShape(iHW + 0.01, iBottom - 0.01, springY, false), 28);
    const mirror = new THREE.Mesh(mirrorGeo, M.mirror);
    mirror.position.z = 0.055;
    G.add(mirror);

    const frameGeo = archRingGeometry(oHW, iHW, oBottom, iBottom, springY, {
      depth: 0.14,
      bevel: 0.026,
      bevelSize: 0.018,
    });
    const frame = new THREE.Mesh(frameGeo, M.goldMain);
    frame.position.z = 0.07;
    frame.castShadow = true;
    G.add(frame);
    const frameFront = 0.07 + frameGeo.boundingBox.max.z;

    // Inner bright fillet
    const innerGeo = archRingGeometry(iHW + 0.045, iHW - 0.005, iBottom + 0.02, iBottom - 0.005, springY, {
      depth: 0.04,
      bevel: 0.01,
      bevelSize: 0.008,
    });
    const inner = new THREE.Mesh(innerGeo, M.goldBright);
    inner.position.z = frameFront - 0.045;
    G.add(inner);

    // Beads following the arch
    const addBead = (lx, ly, lz, s) => {
      this._defs.beads.push({ p: [cx + lx, ly, lz], s: [s, s, s] });
    };
    const midOuter = (oHW + iHW) / 2 + 0.005;
    const bz = frameFront - 0.008;
    for (let yy = oBottom + 0.1; yy < springY; yy += 0.07) {
      for (const sx of [-1, 1]) addBead(sx * midOuter, yy, bz, 0.021);
    }
    for (let a = 0; a <= 180; a += 2.4) {
      const rad = (a * PI) / 180;
      addBead(Math.cos(rad) * midOuter, springY + Math.sin(rad) * midOuter, bz, 0.021);
    }
    // Bottom baseline beads
    for (let xx = -iHW + 0.05; xx <= iHW - 0.05; xx += 0.07) addBead(xx, (oBottom + iBottom) / 2, bz, 0.021);

    // Crest over the mirror
    const crest = this._makeCrest(1.12);
    crest.position.set(0, springY + oHW - 0.07, frameFront - 0.055);
    G.add(crest);

    // Glazing bars
    const barZ = 0.062;
    // Full height centre bar up into the arch
    const centerBar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 3.42, 0.045), M.goldMain);
    centerBar.position.set(0, 1.7 + 3.42 / 2, barZ);
    G.add(centerBar);
    for (const sx of [-1, 1]) {
      const sideBar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 3.15, 0.045), M.goldMain);
      sideBar.position.set(sx * 0.61, 1.7 + 3.15 / 2, barZ);
      G.add(sideBar);
    }
    for (const yy of [2.56, 3.34]) {
      this._bar(G, iHW * 2, 0.036, 0.045, M.goldMain, 0, yy, barZ, { cast: false });
    }
    // Central rosette on the glazing
    const glazRos = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), M.goldBright);
    glazRos.scale.set(1, 1, 0.45);
    glazRos.position.set(0, 4.06, 0.09);
    G.add(glazRos);

    /* Console table */
    const C = new THREE.Group();
    C.position.set(0, 0, 0.56);
    G.add(C);

    this._bar(C, 3.02, 0.085, 0.62, M.bordeauxMarble, 0, 1.34, 0, { radius: 0.028 });
    this._bar(C, 3.05, 0.034, 0.65, M.goldBright, 0, 1.285, 0);
    this._bar(C, 2.78, 0.19, 0.44, M.dado, 0, 1.17, -0.05);
    this._bar(C, 2.82, 0.035, 0.47, M.goldMain, 0, 1.265, -0.05, { cast: false });
    this._bar(C, 2.82, 0.035, 0.47, M.goldMain, 0, 1.075, -0.05, { cast: false });

    // Drawer fronts with gilt handles / medallions
    for (const xx of [-0.72, 0, 0.72]) {
      this._bar(C, 0.54, 0.115, 0.03, M.goldOld, xx, 1.17, 0.185, { cast: false, radius: 0.012 });
      const kn = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), M.goldBright);
      kn.position.set(xx, 1.17, 0.22);
      C.add(kn);
    }

    // Turned legs
    const legProfile = [
      [0.045, 0.0],
      [0.085, 0.025],
      [0.075, 0.07],
      [0.04, 0.18],
      [0.055, 0.3],
      [0.095, 0.46],
      [0.1, 0.55],
      [0.06, 0.68],
      [0.042, 0.82],
      [0.068, 0.94],
      [0.07, 1.03],
      [0.055, 1.075],
    ].map(([r, yy]) => new THREE.Vector2(r, yy));
    const legGeo = new THREE.LatheGeometry(legProfile, 16);
    for (const lx of [-1.26, 1.26]) {
      for (const lz of [-0.2, 0.2]) {
        const leg = new THREE.Mesh(legGeo, M.goldMain);
        leg.position.set(lx, 0.0, lz - 0.05);
        leg.castShadow = true;
        C.add(leg);
      }
    }
    this._bar(C, 2.46, 0.045, 0.05, M.goldOld, 0, 0.31, -0.09, { cast: false });

    // Candelabra on the console
    for (const sx of [-1, 1]) {
      const cand = this._makeCandelabra(0.96);
      cand.position.set(sx * 1.02, 1.385, 0.02);
      C.add(cand);
    }
    // Central gilt tazza with crystal finial
    const tazzaPts = [
      [0.06, 0.0],
      [0.16, 0.015],
      [0.08, 0.055],
      [0.05, 0.14],
      [0.1, 0.2],
      [0.2, 0.22],
      [0.27, 0.34],
      [0.25, 0.355],
      [0.17, 0.25],
      [0.04, 0.23],
    ].map(([r, yy]) => new THREE.Vector2(r, yy));
    const tazza = new THREE.Mesh(new THREE.LatheGeometry(tazzaPts, 20), M.goldBright);
    tazza.position.set(0, 1.385, -0.02);
    C.add(tazza);
  }

  _makeCandelabra(scale = 1) {
    const M = this.mats;
    const G = new THREE.Group();
    G.scale.setScalar(scale);

    const profile = [
      [0.18, 0.0],
      [0.21, 0.03],
      [0.12, 0.07],
      [0.07, 0.14],
      [0.11, 0.22],
      [0.055, 0.32],
      [0.07, 0.5],
      [0.1, 0.62],
      [0.055, 0.74],
      [0.05, 0.92],
      [0.08, 1.0],
      [0.05, 1.06],
    ].map(([r, yy]) => new THREE.Vector2(r, yy));
    const stem = new THREE.Mesh(new THREE.LatheGeometry(profile, 18), M.goldMain);
    stem.castShadow = true;
    G.add(stem);

    const cupGeo = new THREE.CylinderGeometry(0.055, 0.035, 0.055, 12);
    const candleGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.2, 10);
    const bulbGeo = new THREE.SphereGeometry(0.038, 10, 8);

    // Central candle
    const addCandle = (x, y, z) => {
      const cup = new THREE.Mesh(cupGeo, M.goldBright);
      cup.position.set(x, y, z);
      G.add(cup);
      const c = new THREE.Mesh(candleGeo, M.wax);
      c.position.set(x, y + 0.125, z);
      G.add(c);
      const b = new THREE.Mesh(bulbGeo, M.bulb);
      b.scale.set(1, 1.45, 1);
      b.position.set(x, y + 0.275, z);
      G.add(b);
    };
    addCandle(0, 1.07, 0);

    // Two pairs of scrolled arms
    const arms = [
      { R: 0.34, y: 0.72, h: 0.36, phase: 0 },
      { R: 0.6, y: 0.6, h: 0.54, phase: PI },
    ];
    for (const arm of arms) {
      for (const sx of [-1, 1]) {
        const { R, y, h } = arm;
        const pts = [
          new THREE.Vector3(sx * 0.05, y, 0),
          new THREE.Vector3(sx * R * 0.4, y - 0.13, 0.02),
          new THREE.Vector3(sx * R * 0.85, y - 0.11, 0.03),
          new THREE.Vector3(sx * R, y + 0.06, 0.04),
          new THREE.Vector3(sx * R, y + h * 0.55, 0.04),
          new THREE.Vector3(sx * R, y + h, 0.04),
        ];
        const tube = new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5), 18, 0.026, 6),
          M.goldMain
        );
        G.add(tube);
        addCandle(sx * R, y + h + 0.03, 0.04);
      }
    }
    return G;
  }

  _buildSunburst(cx, cy, cz) {
    const M = this.mats;
    const G = new THREE.Group();
    G.position.set(cx, cy, cz);
    this.arch.add(G);

    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.62, 48), M.mirror);
    G.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.055, 10, 48), M.goldBright);
    G.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.028, 8, 48), M.goldMain);
    ring2.position.z = -0.01;
    G.add(ring2);

    const rayGeo = new THREE.SphereGeometry(1, 10, 6);
    const rayMat = M.goldBright;
    const count = 28;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * PI * 2;
      const long = i % 2 === 0;
      const len = long ? 0.42 : 0.27;
      const dist = 0.82 + len * 0.55;
      const ray = new THREE.Mesh(rayGeo, long ? rayMat : M.goldMain);
      ray.position.set(Math.cos(a) * dist, Math.sin(a) * dist, -0.005);
      ray.rotation.z = a;
      ray.scale.set(len * 0.6, long ? 0.045 : 0.032, 0.035);
      G.add(ray);
    }
    const hub = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), M.goldBright);
    hub.scale.set(0.13, 0.13, 0.07);
    hub.position.z = 0.05;
    G.add(hub);
  }

  _buildBarrier() {
    const M = this.mats;
    const G = new THREE.Group();
    this.arch.add(G);
    const xs = [-0.9, 2.6, 6.1, 9.6, 13.1, 16.6, 20.1, 23.6, 27.1];
    const zPos = 2.15;
    const attachY = 1.03;

    const baseGeo = new THREE.CylinderGeometry(0.2, 0.235, 0.05, 24);
    const baseCapGeo = new THREE.CylinderGeometry(0.13, 0.19, 0.055, 24);
    const poleGeo = new THREE.CylinderGeometry(0.027, 0.038, 0.95, 14);
    const collarGeo = new THREE.CylinderGeometry(0.062, 0.048, 0.065, 16);
    const finialGeo = new THREE.SphereGeometry(0.078, 18, 14);

    for (const x of xs) {
      const base = new THREE.Mesh(baseGeo, M.goldMain);
      base.position.set(x, 0.025, zPos);
      base.castShadow = true;
      G.add(base);
      const cap = new THREE.Mesh(baseCapGeo, M.goldBright);
      cap.position.set(x, 0.075, zPos);
      G.add(cap);
      const pole = new THREE.Mesh(poleGeo, M.goldBright);
      pole.position.set(x, 0.57, zPos);
      pole.castShadow = true;
      G.add(pole);
      const collar = new THREE.Mesh(collarGeo, M.goldMain);
      collar.position.set(x, 1.04, zPos);
      G.add(collar);
      const finial = new THREE.Mesh(finialGeo, M.goldBright);
      finial.position.set(x, 1.135, zPos);
      finial.castShadow = true;
      G.add(finial);
    }

    const clampGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.08, 12);
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i];
      const b = xs[i + 1];
      const mid = (a + b) / 2;
      const curve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(a + 0.05, attachY, zPos),
          new THREE.Vector3(a + (b - a) * 0.25, attachY - 0.16, zPos),
          new THREE.Vector3(mid, attachY - 0.24, zPos),
          new THREE.Vector3(a + (b - a) * 0.75, attachY - 0.16, zPos),
          new THREE.Vector3(b - 0.05, attachY, zPos),
        ],
        false,
        'catmullrom',
        0.5
      );
      const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.043, 9), M.velvet);
      rope.castShadow = true;
      G.add(rope);
      for (const x of [a, b]) {
        const clamp = new THREE.Mesh(clampGeo, M.goldBright);
        clamp.rotation.x = PI / 2;
        clamp.position.set(x + (x === a ? 0.045 : -0.045), attachY + 0.005, zPos);
        G.add(clamp);
      }
    }
    return G;
  }

  /* ---------------------------------------------------------------- */
  /*  Framed masterpieces                                              */
  /* ---------------------------------------------------------------- */
  _makeCrest(scale = 1) {
    const M = this.mats;
    const G = new THREE.Group();
    G.scale.setScalar(scale);

    // Scroll tubes — a pair of mirrored baroque C-scrolls
    const pts = [
      [0.055, 0.065],
      [0.13, 0.21],
      [0.255, 0.295],
      [0.375, 0.245],
      [0.425, 0.14],
      [0.365, 0.062],
      [0.275, 0.075],
      [0.238, 0.14],
      [0.28, 0.175],
      [0.315, 0.15],
    ];
    const curve = new THREE.CatmullRomCurve3(
      pts.map(([x, y]) => new THREE.Vector3(x, y, 0)),
      false,
      'catmullrom',
      0.5
    );
    const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.032, 8, false);
    const right = new THREE.Mesh(tubeGeo, M.goldMain);
    right.castShadow = true;
    G.add(right);
    const left = new THREE.Mesh(tubeGeo, M.goldMain);
    left.scale.x = -1;
    left.castShadow = true;
    G.add(left);

    // Acanthus leaves along the scrolls and buds at the outer curl
    const leafGeo = new THREE.SphereGeometry(1, 10, 7);
    const leafDefs = [
      [0.17, 0.2, 0.02, -0.95, 0.09, 0.036, 0.026],
      [0.3, 0.3, 0.025, -0.2, 0.115, 0.034, 0.026],
      [0.395, 0.235, 0.02, 0.9, 0.08, 0.03, 0.024],
      [0.41, 0.09, 0.012, 0.5, 0.07, 0.026, 0.022],
    ];
    for (const [x, y, z, rz, sx, sy, sz] of leafDefs) {
      for (const sign of [-1, 1]) {
        const leaf = new THREE.Mesh(leafGeo, M.goldOld);
        leaf.position.set(sign * x, y, z);
        leaf.rotation.z = sign * rz * -1;
        leaf.scale.set(sx, sy, sz);
        leaf.castShadow = true;
        G.add(leaf);
      }
    }

    // Central oval cartouche with raised rim
    const cart = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), M.goldBright);
    cart.scale.set(0.13, 0.162, 0.05);
    cart.position.set(0, 0.19, 0.035);
    cart.castShadow = true;
    G.add(cart);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.024, 10, 32), M.goldMain);
    rim.scale.set(0.92, 1.24, 1.0);
    rim.position.set(0, 0.19, 0.038);
    G.add(rim);
    const jewel = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), M.goldBright);
    jewel.scale.set(0.062, 0.083, 0.034);
    jewel.position.set(0, 0.19, 0.075);
    G.add(jewel);

    // Top finial: flame / bud
    const finial = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), M.goldBright);
    finial.scale.set(0.05, 0.095, 0.04);
    finial.position.set(0, 0.37, 0.0);
    G.add(finial);
    const finialBase = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M.goldMain);
    finialBase.scale.set(0.075, 0.04, 0.045);
    finialBase.position.set(0, 0.315, 0.0);
    G.add(finialBase);

    // Pearl buds at scroll tips
    for (const sign of [-1, 1]) {
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), M.goldBright);
      pearl.position.set(sign * 0.42, 0.14, 0.012);
      G.add(pearl);
      const pearl2 = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), M.goldBright);
      pearl2.position.set(sign * 0.29, 0.315, 0.024);
      G.add(pearl2);
    }
    return G;
  }

  _makePendant(scale = 1) {
    const M = this.mats;
    const G = new THREE.Group();
    G.scale.setScalar(scale);

    const pts = [
      [0.04, -0.02],
      [0.1, -0.11],
      [0.22, -0.16],
      [0.29, -0.1],
      [0.25, -0.04],
      [0.19, -0.06],
      [0.2, -0.1],
    ];
    const curve = new THREE.CatmullRomCurve3(
      pts.map(([x, y]) => new THREE.Vector3(x, y, 0)),
      false,
      'catmullrom',
      0.5
    );
    const tubeGeo = new THREE.TubeGeometry(curve, 22, 0.026, 7, false);
    const right = new THREE.Mesh(tubeGeo, M.goldMain);
    right.castShadow = true;
    G.add(right);
    const left = new THREE.Mesh(tubeGeo, M.goldMain);
    left.scale.x = -1;
    left.castShadow = true;
    G.add(left);

    const drop = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 12), M.goldBright);
    drop.scale.set(0.085, 0.115, 0.04);
    drop.position.set(0, -0.085, 0.02);
    G.add(drop);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.017, 8, 24), M.goldMain);
    rim.scale.set(0.85, 1.1, 1);
    rim.position.set(0, -0.085, 0.025);
    G.add(rim);
    for (const sign of [-1, 1]) {
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), M.goldBright);
      bud.position.set(sign * 0.288, -0.09, 0.01);
      G.add(bud);
    }
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), M.goldBright);
    tip.position.set(0, -0.235, 0.0);
    G.add(tip);
    return G;
  }

  _addRosette(wx, wy, wz, s, leaves = null) {
    const defs = this._defs;
    defs.rings.push({ p: [wx, wy, wz], s: [s * 0.058, s * 0.058, s * 0.058] });
    defs.centers.push({ p: [wx, wy, wz + 0.012 * s], s: [s * 0.033, s * 0.033, s * 0.022] });

    // Two rings of eight petals, the outer one offset by half a step.
    for (let layer = 0; layer < 2; layer++) {
      const count = 8;
      const offset = layer === 0 ? PI / 8 : 0;
      const radius = (layer === 0 ? 0.061 : 0.047) * s;
      const len = (layer === 0 ? 0.032 : 0.037) * s;
      const wid = (layer === 0 ? 0.0105 : 0.0125) * s;
      for (let k = 0; k < count; k++) {
        const a = offset + (k / count) * PI * 2;
        defs.petals.push({
          p: [wx + Math.cos(a) * radius, wy + Math.sin(a) * radius, wz + 0.002],
          e: [0, 0, a],
          s: [len, wid, wid * 0.72],
        });
      }
    }
    // Pearl ring
    for (let k = 0; k < 8; k++) {
      const a = PI / 8 + (k / 8) * PI * 2;
      const r = 0.078 * s;
      defs.beads.push({
        p: [wx + Math.cos(a) * r, wy + Math.sin(a) * r, wz + 0.004],
        s: [s * 0.0068, s * 0.0068, s * 0.0068],
      });
    }
    // Trailing acanthus leaves for corner rosettes
    if (leaves) {
      for (const l of leaves) {
        defs.petals.push({
          p: [wx + l.dx * s, wy + l.dy * s, wz - 0.004],
          e: [0, 0, l.rot],
          s: [0.052 * s, 0.013 * s, 0.011 * s],
        });
      }
    }
  }

  _lineOfBeads(list, x0, y0, x1, y1, spacing, size, z, wxOff, wyOff) {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round(len / spacing));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      list.push({
        p: [wxOff + x0 + (x1 - x0) * t, wyOff + y0 + (y1 - y0) * t, z],
        s: [size, size, size],
      });
    }
  }

  _buildArtworks(textures) {
    for (let i = 0; i < artworks.length; i++) {
      const art = artworks[i];
      const tex = textures[i];
      const fw = art.frameWidth;
      const w = art.position.w;
      const h = w / art.imageAspect;
      art._height = h;

      const root = new THREE.Group();
      root.position.set(art.position.x, art.position.y, 0);
      root.name = `art-${art.slug}`;
      this.scene.add(root);

      const frame = new THREE.Group();
      root.add(frame);

      const A = w / 2 + fw;
      const B = h / 2 + fw;
      const gap = 0.012;
      const w1 = fw * 0.33;
      const w2 = fw * 0.12;
      const w3 = fw * 0.37;

      // Dark backing board
      const back = new THREE.Mesh(
        new RoundedBoxGeometry(w + 2 * fw - 0.07, h + 2 * fw - 0.07, 0.1, 2, 0.025),
        this.mats.darkWood
      );
      back.position.z = 0.055;
      back.castShadow = true;
      frame.add(back);

      // Outer gold band
      const gOuter = makeRingGeometry(A, B, A - w1, B - w1, {
        depth: 0.11,
        bevel: 0.026,
        bevelSize: 0.018,
        rOuter: 0.05,
        rInner: 0.022,
      });
      const outerBand = new THREE.Mesh(gOuter, this.mats.goldMain);
      outerBand.position.z = 0.058;
      outerBand.castShadow = true;
      frame.add(outerBand);
      const outerFront = 0.058 + gOuter.boundingBox.max.z;

      // Deep recessed channel
      const gChan = makeRingGeometry(A - w1 + 0.004, B - w1 + 0.004, A - w1 - w2, B - w1 - w2, {
        depth: 0.05,
        bevel: 0.01,
        bevelSize: 0.008,
        rOuter: 0.024,
        rInner: 0.018,
      });
      const channel = new THREE.Mesh(gChan, this.mats.goldDeep);
      channel.position.z = 0.04;
      frame.add(channel);

      // Inner carved band
      const gInner = makeRingGeometry(A - w1 - w2, B - w1 - w2, A - w1 - w2 - w3, B - w1 - w2 - w3, {
        depth: 0.1,
        bevel: 0.018,
        bevelSize: 0.013,
        rOuter: 0.024,
        rInner: 0.018,
      });
      const innerBand = new THREE.Mesh(gInner, this.mats.goldMain);
      innerBand.position.z = 0.065;
      innerBand.castShadow = true;
      frame.add(innerBand);
      const innerFront = 0.065 + gInner.boundingBox.max.z;

      // Bright inner slip overlapping the canvas edge
      const slipX = A - w1 - w2 - w3;
      const slipY = B - w1 - w2 - w3;
      const gSlip = makeRingGeometry(slipX, slipY, w / 2 - 0.014, h / 2 - 0.014, {
        depth: 0.048,
        bevel: 0.01,
        bevelSize: 0.008,
        rOuter: 0.02,
        rInner: 0.008,
      });
      const slip = new THREE.Mesh(gSlip, this.mats.goldBright);
      slip.position.z = 0.104;
      slip.castShadow = true;
      frame.add(slip);

      // The painting itself
      const artMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.56,
        metalness: 0.0,
        emissiveMap: tex,
        emissive: 0xffffff,
        emissiveIntensity: 0.065,
        envMapIntensity: 0.25,
      });
      const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), artMat);
      canvasMesh.position.z = 0.155;
      frame.add(canvasMesh);

      // Pearl borders (instanced later)
      const outerMidW = A - w1 * 0.5;
      const outerMidH = B - w1 * 0.5;
      this._lineOfBeads(this._defs.beads, -outerMidW + 0.07, -outerMidH, outerMidW - 0.07, -outerMidH, 0.066, 0.0215, outerFront - 0.004, art.position.x, art.position.y);
      this._lineOfBeads(this._defs.beads, -outerMidW + 0.07, outerMidH, outerMidW - 0.07, outerMidH, 0.066, 0.0215, outerFront - 0.004, art.position.x, art.position.y);
      this._lineOfBeads(this._defs.beads, -outerMidW, -outerMidH + 0.1, -outerMidW, outerMidH - 0.1, 0.066, 0.0215, outerFront - 0.004, art.position.x, art.position.y);
      this._lineOfBeads(this._defs.beads, outerMidW, -outerMidH + 0.1, outerMidW, outerMidH - 0.1, 0.066, 0.0215, outerFront - 0.004, art.position.x, art.position.y);

      const innerMidW = A - w1 - w2 - w3 * 0.5;
      const innerMidH = B - w1 - w2 - w3 * 0.5;
      this._lineOfBeads(this._defs.beads, -innerMidW + 0.09, -innerMidH, innerMidW - 0.09, -innerMidH, 0.07, 0.017, innerFront - 0.004, art.position.x, art.position.y);
      this._lineOfBeads(this._defs.beads, -innerMidW + 0.09, innerMidH, innerMidW - 0.09, innerMidH, 0.07, 0.017, innerFront - 0.004, art.position.x, art.position.y);
      this._lineOfBeads(this._defs.beads, -innerMidW, -innerMidH + 0.11, -innerMidW, innerMidH - 0.11, 0.07, 0.017, innerFront - 0.004, art.position.x, art.position.y);
      this._lineOfBeads(this._defs.beads, innerMidW, -innerMidH + 0.11, innerMidW, innerMidH - 0.11, 0.07, 0.017, innerFront - 0.004, art.position.x, art.position.y);

      // Corner and side rosettes
      const sBase = fw / 0.28;
      const rosZ = outerFront + 0.008;
      const corX = A - w1 * 0.52;
      const corY = B - w1 * 0.52;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          this._addRosette(
            art.position.x + sx * corX,
            art.position.y + sy * corY,
            rosZ,
            sBase * 1.02,
            [
              { dx: -sx * 0.095, dy: 0, rot: 0 },
              { dx: 0, dy: -sy * 0.095, rot: PI / 2 },
              { dx: -sx * 0.062, dy: -sy * 0.018, rot: -sx * sy * 0.55 },
            ]
          );
        }
      }
      this._addRosette(art.position.x - corX, art.position.y, rosZ, sBase * 0.82);
      this._addRosette(art.position.x + corX, art.position.y, rosZ, sBase * 0.82);

      // Crest and pendant
      const crest = this._makeCrest(clamp(fw / 0.28, 0.9, 1.1));
      crest.position.set(0, B - 0.015, outerFront - 0.04);
      frame.add(crest);
      const pendant = this._makePendant(clamp(fw / 0.28, 0.88, 1.06) * 0.85);
      pendant.position.set(0, -B + 0.012, outerFront - 0.035);
      frame.add(pendant);

      // Museum label
      const plaqueTex = makePlaqueTexture({ ...art, index: i });
      const pw = clamp(w * 0.36, 0.62, 0.86);
      const ph = pw * (340 / 720);
      const plaqueGroup = new THREE.Group();
      plaqueGroup.position.set(A - pw / 2 - 0.06, -(B + ph / 2 + 0.2), 0.052);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(pw + 0.032, ph + 0.032), this.mats.goldMain);
      plate.position.z = 0.0;
      const plaque = new THREE.Mesh(
        new THREE.PlaneGeometry(pw, ph),
        new THREE.MeshStandardMaterial({
          map: plaqueTex,
          roughness: 0.5,
          metalness: 0.1,
          emissiveMap: plaqueTex,
          emissive: 0xffffff,
          emissiveIntensity: 0.1,
        })
      );
      plaque.position.z = 0.006;
      plaqueGroup.add(plate, plaque);
      frame.add(plaqueGroup);

      // Batch the gilded frame parts by material (the canvas, plaque and hit volume stay separate)
      this._mergeStaticMeshes(frame);

      // Invisible click / hover volume
      const hitMat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
        side: THREE.DoubleSide,
      });
      const hit = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), hitMat);
      hit.scale.set(2 * A + 0.1, 2 * B + 0.85, 1);
      hit.position.set(0, 0.13, 0.34);
      hit.userData.artIndex = i;
      root.add(hit);
      this.hitPlanes.push(hit);

      // Dedicated spotlight from above
      const spotPower = [132, 148, 148, 172, 196][i] ?? 150;
      const spot = new THREE.SpotLight(0xffe7cc, spotPower, 24, 0.37, 0.9, 2);
      const lightPos = new THREE.Vector3(art.position.x + 0.25, 8.4, 2.75);
      spot.position.copy(lightPos);
      spot.target.position.set(art.position.x, art.position.y + 0.05, 0.05);
      spot.castShadow = true;
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.camera.near = 1.5;
      spot.shadow.camera.far = 14;
      spot.shadow.bias = -0.00035;
      spot.shadow.normalBias = 0.025;
      this.scene.add(spot, spot.target);

      // Subtle volumetric beam
      const beam = this._makeBeam(lightPos, spot.target.position, 0.37 * 0.82);
      this.scene.add(beam);

      this.artworks.push({
        data: art,
        root,
        frame,
        canvasMesh,
        artMat,
        spot,
        spotBase: spotPower,
        A,
        B,
        hover: 0,
      });
    }
  }

  _makeBeam(lightPos, targetPos, halfAngle) {
    const dir = new THREE.Vector3().subVectors(targetPos, lightPos);
    const len = dir.length();
    const radius = Math.tan(halfAngle) * len;
    const geo = new THREE.ConeGeometry(radius, len, 36, 1, true);
    geo.translate(0, -len / 2, 0); // apex at origin, extending along -Y
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color(1.0, 0.72, 0.42) },
        uOpacity: { value: 0.016 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalV;
        varying vec3 vViewPos;
        varying float vAlong;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = mv.xyz;
          vNormalV = normalize(normalMatrix * normal);
          vAlong = clamp(-position.y / ${len.toFixed(3)}, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec3 vNormalV;
        varying vec3 vViewPos;
        varying float vAlong;
        void main() {
          vec3 N = normalize(vNormalV);
          vec3 V = normalize(-vViewPos);
          float facing = pow(abs(dot(N, V)), 1.7);
          float fall = smoothstep(0.0, 0.12, vAlong) * (1.0 - smoothstep(0.55, 1.0, vAlong));
          float a = uOpacity * facing * fall;
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(lightPos);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize());
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    return mesh;
  }

  _buildInstancedOrnaments() {
    const d = this._defs;
    // Pearls are only a few pixels wide on screen: 6×4 segments read identically
    // to 10×7 but cost 36 triangles instead of 120 (≈2,000 beads in the hall).
    const beadSphere = new THREE.SphereGeometry(1, 6, 4);
    const rosetteSphere = new THREE.SphereGeometry(1, 8, 6);

    // Pearl borders + rosette pearls
    this._addInstances(beadSphere, this.mats.goldBright, d.beads, { parent: this.scene });

    // Rosette rings
    const ringGeo = new THREE.TorusGeometry(1, 0.24, 6, 14);
    this._addInstances(ringGeo, this.mats.goldMain, d.rings, { parent: this.scene });

    // Rosette centres
    this._addInstances(rosetteSphere, this.mats.goldBright, d.centers, { parent: this.scene });

    // Petals & acanthus leaves
    this._addInstances(rosetteSphere, this.mats.goldBright, d.petals, { parent: this.scene, cast: false });
  }

  _buildDust() {
    const count = 360;
    const rand = rng(88);
    const pos = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = -5 + rand() * 33;
      pos[i * 3 + 1] = 1.0 + rand() * 6.8;
      pos[i * 3 + 2] = 0.35 + rand() * 7.5;
      seeds[i] = rand();
      sizes[i] = 0.45 + rand() * 1.0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.dpr },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute float aSize;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float t = uTime * 0.1 + aSeed * 40.0;
          p.y += sin(t * 1.1) * 0.28 + mod(uTime * 0.018 + aSeed, 1.0) * 0.4;
          p.x += sin(t * 0.45 + aSeed * 4.0) * 0.32;
          p.z += cos(t * 0.37 + aSeed * 9.0) * 0.22;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uPixelRatio * (30.0 / max(1.5, -mv.z));
          vAlpha = smoothstep(0.05, 0.35, aSeed) * (0.55 + 0.45 * sin(t * 1.7 + aSeed * 12.0));
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          float a = smoothstep(0.5, 0.05, d) * vAlpha * 0.42;
          gl_FragColor = vec4(vec3(1.0, 0.78, 0.5) * a, a);
        }
      `,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 4;
    this.scene.add(points);
    this.dustMat = mat;
  }

  /* ---------------------------------------------------------------- */
  /*  Camera, interaction, loop                                        */
  /* ---------------------------------------------------------------- */
  _computeFocusTimes() {
    const n = artworks.length;
    const best = new Array(n).fill(-Infinity);
    const times = new Array(n).fill(0);
    for (let k = 0; k <= 100; k++) {
      const t = k / 100;
      this._poseCamera(t, 0, 0, 0);
      this.camera.updateMatrixWorld();
      for (let i = 0; i < n; i++) {
        const score = this._scoreArt(this.artworks[i]);
        if (score > best[i]) {
          best[i] = score;
          times[i] = t;
        }
      }
    }
    // Guarantee the first piece anchors the opening frame and the last closes the walk.
    times[0] = 0;
    times[n - 1] = 1;
    this.focusTimes = times;
    this.activeThresholds = [];
    for (let i = 1; i < n; i++) this.activeThresholds.push((times[i - 1] + times[i]) / 2);
  }

  _scoreArt(entry) {
    const art = entry.data;
    const t = this._tmp;
    t.v1.set(art.position.x, art.position.y, 0.2).project(this.camera);
    if (t.v1.z > 1) return -Infinity;
    const cx = t.v1.x * 0.5 + 0.5;
    const cy = t.v1.y * 0.5 + 0.5;
    if (cx < -0.08 || cx > 1.08) return -Infinity;
    t.v2.set(art.position.x + art.position.w / 2, art.position.y, 0.2).project(this.camera);
    t.v3.set(art.position.x - art.position.w / 2, art.position.y, 0.2).project(this.camera);
    const screenW = Math.abs(t.v2.x - t.v3.x) * 0.5;
    const weight = Math.exp(-Math.pow((cx - 0.5) / 0.34, 2));
    const vertical = cy > -0.2 && cy < 1.2 ? 1 : 0.05;
    return screenW * weight * vertical;
  }

  _poseCamera(t, zoom, zoomIdx, introEase, px = 0, py = 0) {
    const P = this.path;
    const T = this._tmp;
    const cam = T.cam.lerpVectors(P.camStart, P.camEnd, t);
    cam.y += Math.sin(t * PI * 2) * 0.055;
    cam.z += Math.sin(t * PI) * 0.2;
    const look = T.look.lerpVectors(P.lookStart, P.lookEnd, t);
    look.y += Math.sin(t * PI) * 0.08;

    // Gentle pointer parallax
    cam.x += px * 0.12;
    cam.y += -py * 0.075;
    look.x += px * 0.24;
    look.y += -py * 0.14;

    // Opening push-in
    if (introEase > 0) {
      cam.x -= 0.95 * introEase;
      cam.y += 0.22 * introEase;
      cam.z += 2.25 * introEase;
      look.x -= 0.6 * introEase;
      look.y += 0.06 * introEase;
    }

    // Dolly toward a chosen canvas when its page opens
    if (zoom > 0.0001) {
      const a = artworks[zoomIdx].position;
      T.focusCam.set(a.x - 1.75, a.y + 0.14, 5.15);
      T.focusLook.set(a.x, a.y + 0.02, 0.05);
      cam.lerp(T.focusCam, zoom);
      look.lerp(T.focusLook, zoom);
    }

    this.camera.position.copy(cam);
    this.camera.lookAt(look);
    this.camera.updateMatrixWorld();
  }

  _tick(now) {
    this._raf = requestAnimationFrame(this._tick);
    const rawDt = (now - this.lastTime) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.lastTime = now;

    if (this.renderPaused) return;

    this._adaptQuality(rawDt, now);
    this.time += dt;

    // Wheel inertia -> smoothed progress
    this.progress = damp(this.progress, this.targetProgress, 3.2, dt);
    if (Math.abs(this.progress - this.targetProgress) < 0.00005) this.progress = this.targetProgress;

    // Pointer smoothing
    this.pointerSmooth.x = damp(this.pointerSmooth.x, this.pointer.x, 4.0, dt);
    this.pointerSmooth.y = damp(this.pointerSmooth.y, this.pointer.y, 4.0, dt);

    // Opening dolly
    if (this.intro > 0) {
      this.intro = Math.max(0, this.intro - dt * 0.52);
    }
    const introEase = easeOutCubic(this.intro);

    // Detail zoom
    this.zoom = damp(this.zoom, this.isDetail ? 1 : 0, 4.2, dt);
    if (this.zoom < 0.0005 && !this.isDetail) this.zoom = 0;

    this._poseCamera(
      this.progress,
      this.zoom,
      this.zoomArtIndex,
      introEase,
      this.pointerSmooth.x,
      this.pointerSmooth.y
    );

    // Hover raycast
    if (!this.isDetail && !this.blocked && this.pointerOnCanvas) {
      this.raycaster.setFromCamera(this.ndc, this.camera);
      const hits = this.raycaster.intersectObjects(this.hitPlanes, false);
      const idx = hits.length ? hits[0].object.userData.artIndex : -1;
      this._setHover(idx);
    } else {
      this._setHover(-1);
    }

    // Hover & spotlight response
    for (let i = 0; i < this.artworks.length; i++) {
      const e = this.artworks[i];
      const target = i === this.hovered ? 1 : 0;
      e.hover = damp(e.hover, target, 10, dt);
      e.root.position.z = e.hover * 0.055;
      e.root.scale.setScalar(1 + e.hover * 0.012);
      e.spot.intensity = e.spotBase * (1 + e.hover * 0.34);
      e.artMat.emissiveIntensity = 0.065 + e.hover * 0.1;
    }

    // Project the hovered frame's anchor for the HTML label
    if (this.hovered >= 0) {
      const e = this.artworks[this.hovered];
      const a = e.data.position;
      const anchor = this._tmp.anchor.set(a.x, a.y - e.B - 0.05, 0.26).project(this.camera);
      const sx = (anchor.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-anchor.y * 0.5 + 0.5) * window.innerHeight;
      const visible = anchor.z < 1;
      if (this.cb.onHoverAnchor) this.cb.onHoverAnchor({ x: sx, y: sy, visible, index: this.hovered });
    }

    // Active masterpiece (drives the editorial caption and dot rail)
    this._updateActive(false);

    // Gentle animation of candles / dust / bloom
    if (this.dustMat) {
      this.dustMat.uniforms.uTime.value = this.time;
      this.dustMat.uniforms.uPixelRatio.value = this.dpr;
    }

    // Reflection pass: refreshed on alternate frames while anything moves, frozen at rest
    if (this._isSceneMoving()) {
      this._reflectionMoving = true;
      if ((this._frameCount & 1) === 0) this._reflectionDue = true;
    } else if (this._reflectionMoving) {
      // one settling refresh so the resting frame is exact
      this._reflectionMoving = false;
      this._reflectionDue = true;
    }

    this._frameCount++;
    this.composer.render(dt);
    this._emitProgress(false);
  }

  _isSceneMoving() {
    if (Math.abs(this.progress - this.targetProgress) > 0.0004) return true;
    if (Math.abs(this.pointerSmooth.x - this.pointer.x) > 0.0008) return true;
    if (Math.abs(this.pointerSmooth.y - this.pointer.y) > 0.0008) return true;
    if (this.intro > 0.0005) return true;
    if (Math.abs(this.zoom - (this.isDetail ? 1 : 0)) > 0.001) return true;
    for (let i = 0; i < this.artworks.length; i++) {
      const target = i === this.hovered ? 1 : 0;
      if (Math.abs(this.artworks[i].hover - target) > 0.002) return true;
    }
    return false;
  }

  _updateActive(force) {
    let idx = this.zoomArtIndex;
    if (!this.isDetail) {
      idx = 0;
      while (idx < this.activeThresholds.length && this.progress >= this.activeThresholds[idx]) idx++;
    }
    if (force || idx !== this.activeIndex) {
      this.activeIndex = idx;
      if (this.cb.onActive) this.cb.onActive(idx);
    }
  }

  _emitProgress(force) {
    const pct = Math.round(this.targetProgress * 100);
    if (force || pct !== this._lastPercent) {
      this._lastPercent = pct;
      if (this.cb.onProgress)
        this.cb.onProgress({
          progress: this.progress,
          target: this.targetProgress,
          percent: pct,
        });
    }
  }

  _setHover(idx) {
    if (idx === this.hovered) return;
    this.hovered = idx;
    if (this.cb.onHover) this.cb.onHover(idx);
  }

  _onPointerMove(e) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.clientX = e.clientX;
    this.clientY = e.clientY;
    this.ndc.set((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);
    this.pointer.set(clamp((e.clientX / w) * 2 - 1, -1, 1), clamp((e.clientY / h) * 2 - 1, -1, 1));
    this.pointerOnCanvas = e.target === this.renderer.domElement;
  }

  _onPointerLeave() {
    this.pointerOnCanvas = false;
    this.pointer.set(0, 0);
  }

  _onWheel(e) {
    if (this.isDetail || this.blocked) return;
    if (e.ctrlKey) return; // leave pinch-zoom alone
    e.preventDefault();
    let delta = e.deltaY;
    if (e.deltaMode === 1) delta *= 32;
    else if (e.deltaMode === 2) delta *= window.innerHeight;
    delta = clamp(delta, -220, 220);
    this.targetProgress = clamp(this.targetProgress + delta * 0.00052, 0, 1);
  }

  _onClick() {
    if (this.isDetail || this.blocked) return;
    if (this.hovered >= 0 && this.cb.onArtClick) this.cb.onArtClick(this.hovered);
  }

  _setupEvents() {
    window.addEventListener('resize', this._onResize);
    window.addEventListener('wheel', this._onWheel, { passive: false });
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    window.addEventListener('pointerout', (e) => {
      if (!e.relatedTarget) this._onPointerLeave();
    });
    window.addEventListener('blur', this._onPointerLeave);
    this.renderer.domElement.addEventListener('click', this._onClick);
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!this.renderer) return;
    this._updateCameraFov();
    this._applyRenderResolution(true);
  }

  /* ---------------------------------------------------------------- */
  /*  Resolution management                                            */
  /* ---------------------------------------------------------------- */
  _applyRenderResolution(keepScale) {
    if (!this.renderer || !this.composer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (!keepScale) this.dpr = this._resolveDpr(w, h);
    else this.dpr = this._resolveDpr(w, h);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(w, h);
    if (this.dustMat) this.dustMat.uniforms.uPixelRatio.value = this.dpr;
    this._reflectionDue = true;
    const q = this._quality;
    if (q) {
      q.lastChange = performance.now();
      q.lowFor = 0;
      q.highFor = 0;
      q.ema = 1 / 60;
    }
  }

  setRenderScale(scale) {
    const next = clamp(scale, this.minRenderScale, 1);
    if (Math.abs(next - this.renderScale) < 0.005) return;
    this.renderScale = next;
    this._applyRenderResolution(true);
  }

  _adaptQuality(rawDt, now) {
    const q = this._quality;
    if (!q || this.intro > 0.02) return;
    if (document.visibilityState !== 'visible') return;
    if (!(rawDt > 0) || rawDt > 0.25) return;

    q.ema = q.ema * 0.9 + rawDt * 0.1;
    if (now - q.lastChange < 1600) {
      q.lowFor = 0;
      q.highFor = 0;
      return;
    }
    if (q.ema > 1 / 47) {
      q.lowFor += rawDt;
      q.highFor = 0;
    } else if (q.ema < 1 / 56) {
      q.highFor += rawDt;
      q.lowFor = 0;
    } else {
      q.lowFor = 0;
      q.highFor = 0;
    }

    if (q.lowFor > 1.0 && this.renderScale > this.minRenderScale) {
      this.setRenderScale(this.renderScale - 0.1);
      q.lastChange = now;
      q.lowFor = 0;
      q.highFor = 0;
    } else if (q.highFor > 2.5 && this.renderScale < 1) {
      this.setRenderScale(this.renderScale + 0.06);
      q.lastChange = now;
      q.lowFor = 0;
      q.highFor = 0;
    }
  }

  /* ---------------------------------------------------------------- */
  /*  Public controls                                                  */
  /* ---------------------------------------------------------------- */
  setBlocked(v) {
    this.blocked = v;
    if (v) this._setHover(-1);
  }

  setDetail(index, open) {
    if (index != null) this.zoomArtIndex = index;
    this.isDetail = open;
    if (open) {
      this._setHover(-1);
      this._updateActive(false);
    }
    this.lastTime = performance.now();
  }

  setPaused(v) {
    this.renderPaused = v;
    if (!v) {
      this.lastTime = performance.now();
      this._reflectionDue = true;
      this._reflectionMoving = false;
    }
  }

  goToArtwork(i) {
    const t = this.focusTimes[i];
    if (t == null) return;
    this.targetProgress = t;
    // Move noticeably fast when jumping via the rail, then settle smoothly.
    if (Math.abs(t - this.progress) > 0.3) this.progress = this.progress + (t - this.progress) * 0.35;
  }

  nudge(delta) {
    this.targetProgress = clamp(this.targetProgress + delta, 0, 1);
  }

  jumpTo(progress) {
    this.targetProgress = clamp(progress, 0, 1);
  }
}
