import { Sector, relay } from './sector.ts'
import { Orbit } from './orbit.ts'
import { Effects } from './effects.ts'
import * as T from 'three'
import { unwrap, paint, damagedHull, armor as base, simple, jetMaterial, atmosphere } from './materials.ts'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { Film } from './finish.ts'
import { Battle, Ship, vec, clamp, type GameEvent } from './battle.ts'

type Particle = {
  mesh: T.Object3D
  v: T.Vector3
  duration: number
  life: number
  kind: 'shock' | 'fire' | 'sparks' | 'debris' | 'shield'
  size: number
}
const length = {
  fighter: 1,
  bomber: 1.35,
  interceptor: 0.95,
  frigate: 4.2,
  carrier: 9.2,
  dread: 12,
  destroyer: 4,
  generator: 1,
  system: 1,
}
const Z = vec(0, 0, 1)
const turn = new T.Euler(0, 0, 0, 'YXZ')
const dummy = new T.Object3D()
const blue = 0x29ceff,
  red = 0xff4224
const ring = new T.RingGeometry(0.97, 1, 60),
  rock = new T.IcosahedronGeometry(1, 0)
const orb = new T.SphereGeometry(1, 20, 14)
const shard = new T.BoxGeometry(1.24, 0.43, 2.21)
const mat = (color: number) =>
  new T.MeshBasicMaterial({
    color,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
  })

const metal = new T.MeshStandardMaterial({ color: 0x53607a, metalness: 0.66, roughness: 0.47 })
const gun = new T.CylinderGeometry(1.3, 1.08, 12, 9).rotateX(Math.PI / 2).translate(0, 0, -6)
const glowCanvas = document.createElement('canvas')
glowCanvas.width = glowCanvas.height = 128
const ctx = glowCanvas.getContext('2d')!,
  g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
for (const [r, a] of [
  [0, 1],
  [0.12, 0.94],
  [0.28, 0.39],
  [0.5, 0.12],
  [1, 0],
])
  g.addColorStop(r, 'rgba(255,255,255,' + a + ')')
ctx.fillStyle = g
ctx.fillRect(0, 0, 128, 128)
const glowMap = new T.CanvasTexture(glowCanvas)
function glow(color: number, size: number) {
  const m = new T.SpriteMaterial({
    map: glowMap,
    color,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  m.color.multiplyScalar(2.45)
  const sp = new T.Sprite(m)
  sp.scale.setScalar(size)
  return sp
}
const boltGeo = new T.CylinderGeometry(0.42, 1, 1, 6).rotateX(Math.PI / 2)
function makeBolts() {
  const m = new T.InstancedMesh(boltGeo, new T.MeshBasicMaterial({ color: 0xffffff }), 512)
  m.frustumCulled = false
  return m
}
const engineGeometry = new T.CylinderGeometry(0.02, 0.68, 1, 12, 13, true)
  .rotateX(Math.PI / 2)
  .translate(0, 0, 0.5)
const engines = [jetMaterial(false), jetMaterial(true)]
const beacon = new T.MeshBasicMaterial({ color: 0xff6129 })
beacon.color.multiplyScalar(3)
const coil = new T.TorusGeometry(14, 2.4, 8, 28)
const bubble = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: T.AdditiveBlending,
  vertexShader: `varying float rim;
 void main(){vec4 v=modelViewMatrix*vec4(position,1.0);
 rim=pow(1.-abs(dot(normalize(normalMatrix*normal),normalize(v.xyz))),2.4);
 gl_Position=projectionMatrix*v;}`,
  fragmentShader: `varying float rim; void main(){gl_FragColor=vec4(1.,.115,.04,.034+rim*.54);}`,
})
export class View {
  renderer: T.WebGLRenderer
  scene = new T.Scene()
  private effects = new Effects(this.scene)
  camera = new T.PerspectiveCamera(56, 1, 0.65, 10500)
  composer?: EffectComposer
  private film = new Film()
  private bloom?: UnrealBloomPass
  motion = true
  private post = false
  private hdr = false
  high = false
  ratio = 1
  sun = new T.DirectionalLight(0xffe6ce, 3.6)
  yaw = 1.01
  tilt = 0.98
  distance = 1040
  focus = vec(0, 0, 62)
  point = vec(0, 0, 62)
  private hulls = new Map<string, T.Mesh>()
  ships: T.Group[] = []
  private pool = new Map<string, T.Group>()
  private particles: Particle[] = []
  private bolts = makeBolts()
  private shield = new T.Mesh(orb, bubble)
  private sector = new Sector()
  private orbit!: Orbit
  private gate = new T.Group()
  private rocks = new T.Group()
  private shake = 0
  private targetShip?: Ship
  private transition = 0
  private start = vec()
  private rot = new T.Quaternion()

  private sky = new T.Mesh<T.SphereGeometry, T.Material>(new T.SphereGeometry(8500, 64, 44), atmosphere)
  private env?: T.Texture
  private bounds = vec()
  private time = 0
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
    })
    this.hdr = this.renderer.extensions.has('EXT_color_buffer_float')
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.14
    this.renderer.shadowMap.type = T.PCFSoftShadowMap
    this.sky.scale.x = -1
    this.sky.material.side = T.BackSide
    this.sky.renderOrder = -10
    this.scene.add(
      this.sky,
      this.sun,
      this.sun.target,
      new T.HemisphereLight(0xc3e5ff, 0xa6badb, 1.78),
      this.bolts,
      this.shield,
      this.gate,
      this.rocks,
    )
    this.sun.castShadow = true
    this.sun.position.set(-385, 525, -245)
    this.sun.shadow.mapSize.set(1024, 1024)
    this.sun.shadow.normalBias = 0.18
    Object.assign(this.sun.shadow.camera, {
      left: -190,
      right: 190,
      top: 190,
      bottom: -190,
      near: 5,
      far: 1200,
    })
    const rim = new T.DirectionalLight(0x65d9ff, 2)
    rim.position.set(1, 0.4, 1)
    this.scene.add(rim)
    this.shield.scale.set(88, 67, 135)
    this.asteroids()
    const gate = new T.Mesh(new T.TorusGeometry(125, 5, 8, 72), metal)
    const gateGlow = new T.Mesh(new T.TorusGeometry(118, 1.8, 8, 90), mat(blue))
    gateGlow.material.color.multiplyScalar(3)
    this.gate.add(gate, gateGlow)
    this.gate.position.set(0, 0, 806)
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6,
        light = glow(blue, 42)
      light.position.set(Math.cos(a) * 119, Math.sin(a) * 119, 0)
      this.gate.add(light)
    }
    this.quality(false)
    this.resize()
  }
  async load() {
    const [file, texture, earth, clouds] = await Promise.all([
      new GLTFLoader().loadAsync('/fleet.glb'),
      new T.TextureLoader().loadAsync('/sky.png'),
      new T.TextureLoader().loadAsync('/earth.jpg'),
      new T.TextureLoader().loadAsync('/clouds.png'),
    ])
    texture.colorSpace = T.SRGBColorSpace

    atmosphere.uniforms.map.value = texture
    texture.wrapS = T.RepeatWrapping
    const image = document.createElement('canvas')
    image.width = 512
    image.height = 256
    image.getContext('2d')!.drawImage(texture.image, 0, 0, 512, 256)
    this.env = new T.CanvasTexture(image)
    this.env.mapping = T.EquirectangularReflectionMapping
    this.env.colorSpace = T.SRGBColorSpace
    this.scene.environmentIntensity = 1.65
    this.scene.environment = this.env
    file.scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        unwrap(o.geometry)
        o.material = base
        o.castShadow = true
        o.receiveShadow = true
        this.hulls.set(o.name, o)
      }
    })
    clouds.wrapS = T.RepeatWrapping
    this.orbit = new Orbit(earth, clouds, this.hulls.get('dreadLod')!, this.hulls.get('dread')!, glow)
    this.scene.add(this.orbit, this.sector)
  }
  private asteroids() {
    const seed = T.MathUtils.seededRandom
    seed(7848)
    // Four draw calls cover the near belt and two much denser distant bands.
    for (let k = 0; k < 4; k++) {
      const capacity = [180, 740, 9540, 9540][k]
      const geo = new T.IcosahedronGeometry(1, k === 0 ? 2 : k === 1 ? 1 : 0)
      const a = geo.attributes.position
      for (let i = 0; i < a.count; i++) {
        const p = vec().fromBufferAttribute(a, i)
        p.multiplyScalar(
          0.88 +
            0.23 * Math.sin(5 * p.x + k) * Math.cos(6 * p.z - 4 * p.y) +
            0.08 * Math.cos(p.y * 15 + k) +
            0.052 * Math.sin(19 * p.z - 7 * p.x) * Math.cos(p.y * 13),
        )
        a.setXYZ(i, p.x, p.y, p.z)
      }
      geo.computeVertexNormals()
      const inst = new T.InstancedMesh(
        geo,
        new T.MeshLambertMaterial({ color: 0x969eb2, flatShading: true }),
        capacity,
      )
      for (let i = 0; i < capacity; i++) {
        const x = (seed() > 0.5 ? 1 : -1) * (480 + seed() * 2300),
          y = seed() * 1200 - 1020,
          z = seed() * 3800 - 2000
        dummy.position.set(x, Math.abs(x) < 1200 ? y - 790 : y, z)
        dummy.rotation.set(seed() * 6, seed() * 6, seed() * 6)
        if (k >= 2) {
          const angle = seed() * Math.PI * 2
          const distance = 2350 + seed() * 1850
          dummy.position.set(
            Math.cos(angle) * distance,
            Math.cos(angle) * distance * 0.21 - 505 + (seed() + seed() - 1) * (k === 2 ? 140 : 740),
            Math.sin(angle) * distance,
          )
        }
        const r = k >= 2 ? 2 + seed() ** 6 * 18 : 3 + Math.pow(seed(), 5) * 63
        inst.setColorAt(i, new T.Color(k < 2 ? 0x777d8a : 0x647389).multiplyScalar(0.34 + 0.8 * seed()))
        dummy.scale.set(r, r * (0.42 + seed()), r * (0.7 + seed()))
        dummy.updateMatrix()
        inst.setMatrixAt(i, dummy.matrix)
      }
      inst.userData.capacity = capacity
      inst.computeBoundingSphere()
      this.rocks.add(inst)
    }
    const stars = new T.BufferGeometry(),
      coords = []
    for (let i = 0; i < 2900; i++)
      coords.push((seed() - 0.5) * 4300, (seed() - 0.5) * 3300, (seed() - 0.5) * 4300)
    stars.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
    this.scene.add(
      new T.Points(
        stars,
        new T.PointsMaterial({
          color: 0xb7deff,
          size: 1.2,
          transparent: true,
          opacity: 0.69,
          blending: T.AdditiveBlending,
        }),
      ),
    )
  }
  private build(s: Ship) {
    if (s.beacon) {
      const marker = relay()
      this.scene.add(marker)
      return marker
    }
    const group = new T.Group(),
      model = this.hulls.get(s.kind)?.clone()
    if (model) {
      model.scale.setScalar(length[s.kind])
      group.add(model)
      const big = s.radius > 20,
        ratio = s.kind === 'carrier' || s.kind === 'dread' ? 1.32 : 1
      const places = big
        ? [
            [0.63 * ratio, 9.34, 0.62 * ratio],
            [1.87 * ratio, 9.34, 0.62 * ratio],
          ]
        : [
            [1.92, 8.22, 0.92],
            [
              s.kind === 'bomber' ? 4.62 : 5.87,
              s.kind === 'bomber' ? 7.7 : 6.1,
              s.kind === 'bomber' ? 1 : 0.46,
            ],
          ]
      for (const [x, z, r] of places)
        for (const sign of [-1, 1]) {
          const sp = glow(s.enemy ? red : blue, r * 8.4)
          sp.position.set(x * sign, 0, z + 0.13)
          const jet = new T.Mesh(engineGeometry, engines[+s.enemy])
          jet.position.copy(sp.position)
          jet.scale.set(r, r, r * 4)
          jet.name = 'jet'
          jet.userData.r = r
          model.add(sp, jet)
        }
      if (big) {
        const turret = new T.Mesh(gun, metal)
        turret.name = 'turret'
        turret.position.set(0, 1.8 * length[s.kind], -3.5 * length[s.kind])
        turret.scale.setScalar(length[s.kind] * 0.23)
        group.add(turret)
      }
    } else if (s.kind === 'system') {
      const active = s.name === 'Conduit'
      const housing = new T.Mesh(new T.CylinderGeometry(10, 13, 10, 8), metal)
      const light = new T.Mesh(
        new T.CylinderGeometry(7, 7, 6, 12),
        new T.MeshBasicMaterial({ color: active ? 0xffca48 : 0xf63720 }),
      )
      light.material.color.multiplyScalar(active ? 4 : 1.6)
      light.position.y = 6
      const aura = glow(active ? 0xffad21 : red, active ? 81 : 26)
      aura.position.y = 10
      group.add(housing, light, aura)
      if (s.name === 'Radar') {
        const dish = new T.Mesh(new T.SphereGeometry(12, 16, 8, 0, Math.PI * 2, 0, 1.3), metal)
        dish.position.y = 11
        dish.rotation.x = 0.79
        group.add(dish)
      }
      if (s.name === 'Launchers' || s.name === 'Hangar')
        for (const sign of [-1, 1]) {
          const pod = new T.Mesh(new T.BoxGeometry(5, 10, 24), metal)
          pod.position.set(10 * sign, 4, 0)
          group.add(pod)
        }
    } else {
      const ball = new T.Mesh(orb, beacon)
      ball.scale.setScalar(9)
      const hoop = new T.Mesh(coil, metal),
        cross = new T.Mesh(coil, metal)
      cross.rotation.y = 1.57
      group.add(ball, hoop, cross, glow(0xff4b24, 54))
    }
    this.scene.add(group)
    return group
  }
  followMission = false
  center(b: Battle) {
    const ch = b.arc?.setup.chapter
    this.followMission = !!b.arc
    this.yaw = b.chai ? 0 : ch === 3 ? 0.16 : ch === 4 ? 0.46 : 1.01
    this.tilt = ch === 4 ? 0.72 : 0.98
    this.distance = b.chai ? 835 : ch === 3 ? 740 : ch === 4 ? 810 : ch === 2 ? 620 : 1040
    this.point.set(0, 0, 62)
    this.follow(b)
  }
  private follow(b: Battle) {
    if (!this.followMission || !b.arc) return
    const arc = b.arc
    if (b.chai) this.point.set(0, 0, 218)
    else if (arc.phase === 'escort') this.point.set(0, 0, arc.convoy[0].pos.z - 85)
    else if (arc.setup.chapter === 4)
      this.point.set(b.dread.pos.x * 0.5, 0, -195 - 240 * T.MathUtils.smoothstep(b.time, 0, 24))
    else if (arc.phase === 'pursuit') this.point.set(0, 30, -470)
  }
  reset(b: Battle) {
    const chapter = b.chai ? 2 : b.arc?.setup.chapter
    this.gate.position.set(0, 0, chapter === 3 ? -560 : chapter === 4 ? -870 : 806)
    this.gate.visible = chapter !== 2
    this.center(b)
    this.focus.copy(this.point)
    atmosphere.uniforms.sector.value = chapter ?? 0
    this.shake = 0
    this.targetShip = undefined
    this.transition = 0
    this.time = 0
    this.film.reset()
    this.effects.camera = this.camera
    this.effects.reset()
    this.ships.forEach((g) => (g.visible = false))
    this.particles.forEach((f) => this.remove(f.mesh))
    this.particles = []
    this.ships = b.ships.map((s) => this.modelFor(s))
  }
  private modelFor(s: Ship) {
    const key = (s.beacon ? 'relay' : s.kind) + s.id
    if (!this.pool.has(key)) this.pool.set(key, this.build(s))
    return this.pool.get(key)!
  }
  hangar?: import('./hangar.ts').Hangar
  async loadHangar() {
    if (this.hangar) return this.hangar
    const { Hangar } = await import('./hangar.ts')
    const deck = new Hangar(this.hulls.get('fighter')!, this.env, glow)
    await deck.load(this.high, this.hdr)
    this.hangar = deck
    return deck
  }
  paintFleet(hex: string) {
    this.hangar?.paint(hex)
    for (const name of ['fighter', 'frigate', 'carrier']) {
      for (const suffix of ['', 'Lod']) {
        const mesh = this.hulls.get(name + suffix)
        if (mesh) paint(mesh.geometry, new T.Color(hex))
      }
    }
  }
  quality(high: boolean, post = high) {
    this.high = high
    this.hangar?.quality(high)
    this.post = post && this.hdr
    atmosphere.uniforms.rich.value = high
    this.film.reset()
    this.renderer.shadowMap.enabled = high
    this.scene.environment = this.env ?? null
    if (this.post && !this.composer) {
      this.composer = new EffectComposer(this.renderer)
      this.composer.addPass(new RenderPass(this.scene, this.camera))
      this.composer.readBuffer.depthTexture = new T.DepthTexture(1, 1)
      this.bloom = new UnrealBloomPass(new T.Vector2(512, 320), 0.46, 0.42, 1.09)
      this.composer.addPass(this.bloom)
      this.composer.addPass(this.film)
    }
    if (this.bloom) this.bloom.enabled = high
    this.rocks.children.forEach(
      (o, i) => ((o as T.InstancedMesh).count = high ? o.userData.capacity : [48, 148, 720, 720][i]),
    )
    this.ratio = high ? Math.min(devicePixelRatio, 1.5) : Math.min(devicePixelRatio, 1.02)
    this.resize()
  }
  resize() {
    const { innerWidth: w, innerHeight: h } = window
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setPixelRatio(this.ratio)
    this.renderer.setSize(w, h, false)
    this.composer?.setPixelRatio(this.ratio)
    this.composer?.setSize(w, h)
  }
  project(p: T.Vector3) {
    const n = p.clone().project(this.camera)
    return {
      x: ((n.x + 1) * innerWidth) / 2,
      y: ((1 - n.y) * innerHeight) / 2,
      on: n.z < 1 && n.z > 0 && Math.abs(n.x) < 1 && Math.abs(n.y) < 1,
      back: n.z > 1,
    }
  }
  ground(x: number, y: number) {
    const r = new T.Raycaster()
    r.setFromCamera(new T.Vector2((x * 2) / innerWidth - 1, 1 - (y * 2) / innerHeight), this.camera)
    return r.ray.intersectPlane(new T.Plane(vec(0, 1, 0), 0), vec())?.clampLength(0, 850)
  }
  private spawn(
    mesh: Particle['mesh'],
    at: T.Vector3,
    size: number,
    duration: number,
    kind: Particle['kind'],
    v = vec(),
  ) {
    mesh.position.copy(at)
    this.scene.add(mesh)
    this.particles.push({ mesh, life: 0, duration, kind, size, v })
  }
  private remove(m: T.Object3D) {
    this.scene.remove(m)
    if (m instanceof T.Sprite || m instanceof T.Mesh) m.material.dispose()
  }
  effect(e: GameEvent, b: Battle) {
    const s = e.ship,
      r = s.radius,
      c = s.enemy ? red : blue
    const proximity = 1 / (1 + this.camera.position.distanceTo(e.at) / 145)
    if (e.type === 'emp') {
      for (let i = 0; i < 3; i++)
        this.spawn(new T.Mesh(ring, mat(0x68dfff)), e.at, 1100 - i * 170, 1.7 + i * 0.35, 'shock')
      this.spawn(glow(0x56eeff, 1), e.at, 950, 0.85, 'fire')
    }
    if (e.type === 'missile') this.shake = Math.max(this.shake, (s === b.pilot ? 0.56 : 1.2) * proximity)
    if (e.type === 'impact') {
      this.spawn(glow(c, 1), e.at, Math.min(24, r * 1.4), 0.27, 'sparks')
      if (s.shield > 0 || (s === b.dread && b.shielded)) {
        this.effects.impact(s, e.at)
      }
      if (s === b.pilot) this.shake = 0.32
    }
    if (e.type === 'burst') {
      if (s.wing) this.bounds.copy(e.at)
      this.shake = Math.max(this.shake, Math.min(6, r * 0.11) * proximity)
      this.effects.fire(e.at, r * 1.44, this.camera, this.high)
      if (r > 20) this.effects.breakUp(s, this.ships[s.id], this.camera, this.high)
      this.spawn(new T.Mesh(ring, mat(0xff9b45)), e.at, r * 4, 0.98, 'shock')
      this.spawn(glow(0xff8420, 1), e.at, r * 4, 1.16, 'fire')
      if (r > 24) {
        for (const side of [-1, 1]) {
          const point = e.at.clone().add(vec(0, 0, r * side * 0.78))
          this.spawn(glow(0xff5a12, 1), point, r * 4, 2.35, 'fire')
          this.spawn(new T.Mesh(ring, mat(0xffc685)), point, r * 2.7, 1.62, 'shock')
        }
      }
      for (let i = 0; i < (this.high ? 25 : 12); i++) {
        const v = vec()
          .randomDirection()
          .multiplyScalar((Math.random() + 0.4) * r * 1.48)
        this.spawn(glow(0xff6120, 1), e.at, r * (0.42 + Math.random()), 0.63 + Math.random(), 'sparks', v)
        if (i % 2 === 0)
          this.spawn(
            new T.Mesh(r > 24 ? shard : rock, metal.clone()),
            e.at,
            r * 0.27,
            3.8,
            'debris',
            v.clone().multiplyScalar(0.54),
          )
      }
    }
  }
  private fx(dt: number) {
    this.shake *= Math.exp(-6 * dt)
    this.particles = this.particles.filter((f) => {
      const m = f.mesh as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
      const u = (f.life += dt) / f.duration
      if (u >= 1) {
        this.remove(m)
        return false
      }
      m.position.addScaledVector(f.v, dt)
      if (f.kind === 'shock') m.quaternion.copy(this.camera.quaternion)
      if (f.kind === 'debris') {
        m.rotation.x += dt * 1.3
        m.rotation.z += dt * 3
      }
      m.scale.setScalar(
        f.size *
          (f.kind === 'shock'
            ? u
            : f.kind === 'fire'
              ? Math.sin(u * Math.PI) ** 0.35
              : f.kind === 'shield'
                ? 1
                : 1 - u * 0.7),
      )
      m.material.opacity = (1 - u) * (f.kind === 'shield' ? 0.17 : 1)
      return true
    })
  }
  private cameraStep(b: Battle, dt: number, intro: number, outro: number) {
    const cam = this.camera,
      p = b.pilot,
      look = vec(),
      pos = vec()
    let fov = 56
    if (p !== this.targetShip) {
      this.start.copy(cam.position)
      this.rot.copy(cam.quaternion)
      this.targetShip = p
      this.transition = 0.72
    }
    if (b.fall && outro > 0 && b.result === 'Victory') {
      pos.set(-153 + outro * 32, 57 - outro * 8, 295 + outro * 20)
      look.set(0, 0, 550 + outro * 90)
      fov = 52 + clamp((outro - 1.4) * 24, 0, 58)
    } else if (b.fall && intro > 0) {
      const t = 17 - intro
      if (t < 7.6) {
        pos.set(-85 + t * 21, 56, 177 + t * 17)
        look.set(38, 66, 516)
      } else if (t < 13.8) {
        pos.set(-460 + t * 28, 180, 780 + t * 37)
        look.set(-930, 315, 2420)
      } else {
        pos.set(-284 + (t - 13.8) * 18, 65, -296 + (t - 13.8) * 10)
        look.copy(b.fall.pilot.pos).add(vec(0, 5, 35))
      }
    } else if (b.arc && intro > 0) {
      const t = 10.5 - intro
      const chapter = b.arc.setup.chapter
      if (t < 4.0) {
        pos.set(-102 + t * 38, 35 + t * 4, 694 - t * 16)
        look.set(-40, 35, 210)
      } else {
        const focus = b.chai
          ? b.chai.convoy[0]
          : chapter === 2
            ? b.arc.anchors[0]
            : chapter === 3
              ? b.arc.convoy[0]
              : b.dread
        pos.copy(focus.pos).add(vec(210 - (t - 4) * 39, 58, chapter === 3 ? 155 : 276))
        look.copy(focus.pos)
      }
    } else if (b.arc && outro > 0 && b.result === 'Victory') {
      const m = b.arc
      const focus =
        m.phase === 'destroy'
          ? b.dread
          : m.phase === 'escort'
            ? m.convoy.find((s) => s.alive)!
            : (b.pilot ?? b.carrier)
      look.copy(focus.pos)
      pos.copy(look).add(vec(90 + outro * 32, 55 + 22 * outro, focus === b.dread ? 296 : 95))
    } else if (outro > 0) {
      const center = b.result === 'Victory' ? b.dread.pos : b.carrier.alive ? this.bounds : b.carrier.pos
      look.copy(center)
      pos.copy(center).add(vec(-205 + outro * 22, 89 + 24 * outro, 232 + 20 * outro))
    } else if (intro > 0) {
      const u = 1 - intro / 5.4
      if (u < 0.52) {
        pos.set(-91 + u * 260, 43 + u * 70, 720 - u * 280)
        look.set(25, 0, 350 - u * 175)
      } else {
        pos.set(348 - 310 * (u - 0.52), 97, -159 - 135 * (u - 0.52))
        look.copy(b.dread.pos)
      }
    } else if (p) {
      const q = new T.Quaternion().setFromEuler(turn.set(p.pitch, p.yaw, 0))
      pos.set(0, 7.6, 26).applyQuaternion(q).add(p.pos)
      look.set(0, 3.65, -30).applyQuaternion(q).add(p.pos)
      fov = 65 + clamp((p.vel.length() - 80) / 5, 0, 13)
    } else {
      this.follow(b)
      this.focus.lerp(this.point, 1 - Math.exp(-dt * 5))
      look.copy(this.focus)
      pos
        .setFromSphericalCoords(
          this.distance * Math.max(1, 1.48 / cam.aspect),
          Math.PI / 2 - this.tilt,
          this.yaw,
        )
        .add(look)
    }
    if (this.shake) pos.addScaledVector(vec().randomDirection(), this.shake)
    cam.position.copy(pos)
    cam.lookAt(look)
    if (this.transition > 0 && outro <= 0) {
      this.transition = Math.max(0, this.transition - dt)
      const k = T.MathUtils.smoothstep(this.transition, 0, 0.72)
      cam.position.lerp(this.start, k)
      cam.quaternion.slerp(this.rot, k)
    }
    cam.fov = fov
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    this.sky.position.copy(cam.position)
    this.sky.quaternion
      .setFromEuler(turn.set(-0.12, 0.22, 0))
      .multiply(new T.Quaternion().setFromAxisAngle(vec(0, 1, 0), -1.18))
    const intensity = b.fall ? 0.21 : p || intro > 0 || outro > 0 ? 0.87 : 0.41
    for (const jet of engines) jet.uniforms.time.value = this.time
    atmosphere.uniforms.time.value = this.time
    atmosphere.uniforms.intensity.value = intensity
    const at = p?.pos || look
    if (this.high) {
      const shadowCam = this.sun.shadow.camera,
        span = p ? 122 : clamp(this.distance * 0.69, 245, 920)
      if (span !== shadowCam.top) {
        Object.assign(shadowCam, { top: span, bottom: -span, left: -span, right: span, far: 1900 })
        shadowCam.updateProjectionMatrix()
      }
    }
    this.sun.target.position.copy(at)
    this.sun.position.copy(at).add(vec(-385, 525, -245))
  }
  draw(b: Battle, dt: number, simDt: number, intro = 0, outro = 0, interpolation = 0) {
    this.time += simDt
    this.cameraStep(b, dt, intro, outro)
    this.orbit.update(b, this.time, outro)
    this.sector.update(b.chai ? 2 : (b.arc?.setup.chapter ?? 0), this.time)
    const jump = b.fall && b.result === 'Victory' ? Math.max(0, outro - 1.2) ** 3 : 0
    this.gate.scale.setScalar(1 + Math.min(1, jump) * 0.65)
    for (const s of b.ships) {
      const g = this.ships[s.id] ?? (this.ships[s.id] = this.modelFor(s))
      g.visible = s.alive
      if (s.beacon) {
        g.visible = s.alive && b.arc?.anchors[b.arc.cursor] === s
        if (g.visible) {
          g.position.copy(s.pos)
          g.quaternion.copy(this.camera.quaternion)
          g.rotateZ(this.time * 0.28)
        }
        continue
      }
      if (s.kind === 'system' || s.kind === 'generator') {
        g.visible = s.alive && b.dread.alive
        if (!g.visible) continue
        g.position.copy(s.pos)
        if (s.kind === 'generator') g.rotation.set(0.36, this.time, 0.78)
        if (s === b.conduit) g.scale.setScalar(1 + 0.13 * Math.sin(this.time * 13))
        if (s === b.radar) g.rotation.y = this.time * 1.3
        continue
      }
      if (!s.alive) {
        this.effects.hull(s, g, this.time, false)
        continue
      }
      g.position.copy(s.pos).addScaledVector(s.vel, -interpolation)
      g.rotation.set(s.pitch, s.yaw, s.roll, 'YXZ')
      if (
        b.fall &&
        outro &&
        b.result === 'Victory' &&
        !s.enemy &&
        (s !== b.fall.valkyrie || b.fall.outcome === 'rescued')
      ) {
        const k = T.MathUtils.smoothstep(outro, 0, 1.6)
        g.quaternion.slerp(new T.Quaternion().setFromAxisAngle(vec(0, 1, 0), Math.PI), k)
        if (s !== b.carrier) {
          g.position.lerp(
            vec(s === b.fall.valkyrie ? 84 : Math.sin(s.id * 4) * 67, Math.sin(s.id) * 31, 335 + 9 * s.id),
            k,
          )
        }
      }
      if (jump && !s.enemy && (s !== b.fall?.valkyrie || b.fall?.outcome === 'rescued')) {
        g.position.z += jump * 97
        g.scale.z = 1 + Math.min(jump, 4) * 0.85
      } else g.scale.z = 1
      const engineOut =
        (s === b.dread && !b.engines.alive) ||
        (s === b.fall?.valkyrie && s.hp < s.max && b.fall.outcome !== 'rescued')
      this.effects.hull(s, g, this.time, engineOut)
      {
        const lod =
          s.pos.distanceTo(this.camera.position) >
          length[s.kind] * (this.high ? 195 : s.radius > 45 ? 125 : 100)
        const model = g.children[0] as T.Mesh
        model.geometry = damagedHull(this.hulls.get(s.kind + (lod ? 'Lod' : ''))!.geometry, s.hp / s.max)
        model.material = lod ? simple : base
        for (let i = 0; i < model.children.length; i++) {
          const child = model.children[i]
          child.visible =
            !engineOut &&
            !(s.hp < s.max * 0.65 && child.position.x < 0) &&
            (!lod || (i < 4 && child.name !== 'jet'))
        }
      }
      const turret = g.children[1]
      if (turret && s.target && s.radius > 20) {
        const d = s.target.pos.clone().sub(s.pos).applyQuaternion(g.quaternion.clone().invert())
        turret.quaternion.setFromUnitVectors(Z, d.normalize().negate())
      }
      for (const jet of g.children[0].children) {
        if (jet.name === 'jet')
          jet.scale.z = jet.userData.r * (4.2 + s.vel.length() * 0.09 + Math.sin(this.time * 24) * 0.37)
      }
    }
    this.shield.visible = b.shielded
    this.shield.position.copy(b.dread.pos)
    let j = 0
    for (const shot of b.shots) {
      const r = shot.dmg > 500 ? 6 : shot.missile ? 2.2 : shot.from.radius > 20 ? 1.35 : 0.84
      dummy.position.copy(shot.p)
      dummy.quaternion.setFromUnitVectors(Z, shot.v.clone().normalize())
      dummy.scale.set(r, r, shot.missile ? 39 : 14)
      dummy.updateMatrix()
      this.bolts.setMatrixAt(j, dummy.matrix)
      this.bolts.setColorAt(j++, new T.Color(shot.from.enemy ? 0xff4422 : 0x47f6ff).multiplyScalar(5))
    }
    this.bolts.count = j
    this.bolts.instanceMatrix.needsUpdate = true
    if (this.bolts.instanceColor) this.bolts.instanceColor.needsUpdate = true
    this.fx(simDt)
    this.effects.tick(simDt)
    if (this.post && this.composer) {
      this.film.prepare(
        this.camera,
        this.composer.readBuffer.depthTexture!,
        simDt,
        b.pilot?.vel.length(),
        this.motion && !intro && !outro && !this.transition,
      )
      this.composer.render(dt)
    } else this.renderer.render(this.scene, this.camera)
  }
}
