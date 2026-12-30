import * as T from 'three'
import { Pilot } from './pilot.ts'
import { wetDeck, shafts, rain } from './weather.ts'
import { clamp, vec } from './battle.ts'

const box = new T.BoxGeometry()
const metal = new T.MeshStandardMaterial({ color: 0x30445a, roughness: 0.49, metalness: 0.55 })
const black = new T.MeshStandardMaterial({ color: 0x121e28, roughness: 0.7, metalness: 0.4 })
const white = new T.MeshStandardMaterial({ color: 0xcddae2, roughness: 0.58, metalness: 0.3 })
const stripe = new T.MeshStandardMaterial({ color: 0xff8732, roughness: 0.76 })
const amber = new T.MeshBasicMaterial({ color: new T.Color(0xff6728).multiplyScalar(4) })
const blue = new T.MeshBasicMaterial({ color: new T.Color(0x5edbff).multiplyScalar(4) })
type Glow = (color: number, size: number) => T.Sprite

function marking(title: string, w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const ctx = c.getContext('2d')!
  ctx.font = '900 194px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#c5d9e6'
  ctx.fillText(title, 256, 195, 468)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
}

// Batch static struts, window strips and deck markings by material.
class Yard {
  private records = new Map<T.Material, T.Matrix4[]>()
  add(mat: T.Material, x: number, y: number, z: number, w: number, h: number, d: number, roll = 0) {
    const m = new T.Matrix4()
      .makeRotationZ(roll)
      .scale(vec(w, h, d))
      .setPosition(x, y, z)
    if (!this.records.has(mat)) this.records.set(mat, [])
    this.records.get(mat)!.push(m)
  }
  build(scene: T.Scene) {
    for (const [mat, matrices] of this.records) {
      const group = new T.InstancedMesh(box, mat, matrices.length)
      matrices.forEach((m, i) => group.setMatrixAt(i, m))
      group.receiveShadow = true
      scene.add(group)
    }
  }
}
export class Hangar {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(42, 1, 0.09, 390)
  clock = { value: 0 }
  private pilot = new Pilot()
  private close = 0
  private yaw = 0
  private pitch = 0
  private zoom = 1
  inspecting = false
  private drops = rain(this.clock)
  private mirror?: T.WebGLRenderTarget
  constructor(fighter: T.Mesh, env: T.Texture | undefined, glow: Glow) {
    const s = this.scene,
      yard = new Yard(),
      add = yard.add.bind(yard)
    s.background = new T.Color(0x172c47)
    s.fog = new T.FogExp2(0x193253, 0.015)
    s.environment = env ?? null
    s.environmentIntensity = 1.47
    const key = new T.DirectionalLight(0xe6f3ff, 4.3)
    key.position.set(9, 15, -6)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 55 })
    key.shadow.normalBias = 0.008
    key.shadow.camera.updateProjectionMatrix()
    const rim = new T.DirectionalLight(0x62bcff, 3.6)
    rim.position.set(-4, 3, 9)
    const apron = new T.PointLight(0xff8d52, 46, 12)
    apron.position.set(4, 3, -7.7)
    s.add(key, rim, apron, new T.HemisphereLight(0xb6dfff, 0x5c6372, 1.38))
    const model = fighter.clone()
    model.scale.setScalar(0.83)
    model.position.y = 2.02
    s.add(model)
    for (const [x, z] of [
      [0, -4.82],
      [-2.04, 3.84],
      [2.04, 3.84],
    ]) {
      add(metal, x, 0.862, z, 0.18, 1.58, 0.18)
      add(white, x, 0.79, z, 0.22, 0.72, 0.23)
      add(black, x, 0.095, z, 0.64, 0.146, 1.28)
      add(metal, x, 0.32, z, 0.48, 0.46, 0.6)
      add(amber, x, 0.32, z - 0.305, 0.28, 0.051, 0.029)
    }
    // A service ladder leading to the canopy.
    for (const side of [-1, 1]) {
      add(stripe, 1.67, 1.25, -2.25 + side * 0.34, 0.08, 2.74, 0.08, 0.36)
      for (const x of [1.59, 4.847]) {
        const lamp = glow(0x26caff, 1.29)
        lamp.position.set(side * x, 2.01, x < 2 ? 6.85 : 5.13)
        s.add(lamp)
      }
    }
    for (let i = 0; i < 8; i++) add(metal, 2.115 - i * 0.115, 0.14 + i * 0.31, -2.25, 0.12, 0.068, 0.69)
    this.pilot.position.set(3.27, 0.02, -5.04)
    this.pilot.rotation.y = 2.46
    s.add(this.pilot)
    // A cool open skyline, a low row of launch bays and the approach lights.
    const seed = T.MathUtils.seededRandom
    seed(185)
    for (let i = 0; i < 92; i++) {
      const a = i * 0.0683,
        r = 54 + seed() * 65,
        x = Math.sin(a) * r,
        z = Math.cos(a) * r,
        h = 6 + seed() ** 2 * 39
      add(i % 2 ? metal : black, x, h / 2 - 3, z, 6, h, 7.8)
      add(black, x, h - 1, z, 2 + seed() * 2, 4, 3)
      add(metal, x, h + 1, z, 0.12, 5, 0.12)
      add(amber, x, h + 3.53, z, 0.28, 0.25, 0.28)
      for (let j = 0; j < 7; j++) {
        const y = h - 4 - j * 1.84
        if (y < 1) break
        add(seed() < 0.72 ? blue : amber, x, y, z, 6.05, 0.11, 7.88)
      }
    }
    const beam = shafts(this.clock)
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const x = side * 17.4,
          z = end * 16
        add(black, x, 6.1, z, 1.48, 12.2, 2.2)
        add(metal, x, 8.7, z, 2.42, 3.05, 2.68)
        add(metal, x - side * 1.7, 9.8, z, 0.42, 6.67, 0.62, side * -0.82)
        add(metal, x - side * 2.8, 12.2, z, 7.6, 0.57, 1.72)
        add(blue, x - side * 5.3, 11.86, z, 1.84, 0.12, 1.06)
        add(amber, x - side * 0.82, 5.5, z, 0.15, 5, 0.26)
        const flare = glow(0x8cd4ff, 5)
        flare.position.set(x - side * 5.3, 11.59, z)
        const cone = new T.Mesh(box, beam)
        cone.scale.set(8.4, 11.8, 8.4)
        cone.position.set(x - side * 5.3, 5.91, z)
        s.add(flare, cone)
        for (let i = 0; i < 7; i++) add(stripe, x - side * 0.761, 0.37 + 0.35 * i, z, 0.035, 0.096, 1.9)
      }
      for (let i = 0; i < 10; i++) {
        const z = i * 3.45 - 15.6
        add(black, 22.7 * side, 1.9, z, 0.75, 3.8, 3.39)
        add(metal, 22.7 * side, 4, z, 0.86, 0.41, 3.4)
        add(blue, 22.19 * side, 3.93, z, 0.1, 0.1, 3.02)
        add(amber, 8.98 * side, 0.038, z, 0.096, 0.064, 0.64)
        add(white, 8.47 * side, 0.013, z, 0.09, 0.022, 3.08)
        add(stripe, 6.92 * side, 0.018, z, 0.28, 0.021, 1.6)
      }
      for (let i = 0; i < 18; i++) {
        add(metal, side * 21.45, 6.61, -15 + i * 1.78, 0.07, 0.07, 1.5)
        add(metal, side * 21.45, 5.2, -15 + i * 1.78, 0.24, 0.28, 1.8)
        add(black, side * 21.45, 5.91, -15 + i * 1.78, 0.056, 1.46, 0.055)
      }
      add(black, side * 21.45, 5.1, 0, 2, 0.43, 32)
      for (const j of [-1, 1]) add(metal, side * 21.45, 2.5, j * 9, 0.72, 5, 0.94)
      for (let i = 0; i < 5; i++) {
        add(metal, side * (8.78 + 0.74 * i), 0.58, 11 + i * 0.74, 1.54, 1.16, 1.31)
        add(stripe, side * (8.78 + 0.74 * i), 0.96, 10.34 + i * 0.74, 1.52, 0.125, 0.051)
      }
    }
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 9
      add(black, x, 3.23, 23, 8.96, 6.46, 2.6)
      add(metal, x, 2.97, 21.6, 7.72, 5.95, 0.45)
      for (let k = 0; k < 16; k++) add(black, x, 0.22 + k * 0.36, 21.32, 7.6, 0.04, 0.085)
      add(amber, x, 6.16, 21.39, 7.75, 0.13, 0.1)
      const number = marking('0' + (i + 5), 4, 2.4)
      number.position.set(x, 3.67, 21.22)
      number.rotation.y = Math.PI
      s.add(number)
    }
    for (let i = 0; i < 40; i++) add(white, -0.09, 0.008, i * 0.99 - 20, 0.061, 0.012, 0.46)
    yard.build(s)
    s.add(this.drops)
  }
  async load(hi: boolean, hdr: boolean) {
    const deck = await wetDeck(hdr, this.clock)
    this.mirror = deck.getRenderTarget()
    this.quality(hi)
    this.scene.add(deck)
  }
  quality(hi: boolean) {
    this.drops.geometry.setDrawRange(0, hi ? Infinity : 6400)
    this.mirror?.setSize(hi ? 1024 : 512, hi ? 640 : 320)
  }
  paint(hex: string) {
    this.pilot.paint(hex)
  }
  orbit(dx: number, dy: number) {
    this.yaw -= dx * 0.006
    this.pitch = clamp(this.pitch + dy * 0.003, -0.135, 0.69)
  }
  dolly(delta: number) {
    this.zoom = clamp(this.zoom * Math.exp(delta * 0.001), 0.64, 1.33)
  }
  focus(pilot: boolean) {
    this.inspecting = pilot
    this.zoom = 1
    this.yaw = this.pitch = 0
  }
  draw(renderer: T.WebGLRenderer, dt: number) {
    const t = (this.clock.value += Math.min(dt, 0.1))
    this.pilot.animate(t, dt)
    const cam = this.camera
    cam.aspect = innerWidth / innerHeight
    this.close += ((this.inspecting ? 1 : 0) - this.close) * (1 - Math.exp(-dt * 6.7))
    const c = this.close,
      look = vec(0, 1.84, 0).lerp(this.pilot.position.clone().add(vec(0, 1, 0)), c)
    const a = 2.17 + this.yaw + c * 0.27 + Math.sin(t * 0.23) * 0.054
    const distance = T.MathUtils.lerp(19, 3.62, c) * Math.min(1.03, this.zoom)
    cam.fov =
      (2 *
        Math.atan(
          Math.tan((21 * Math.PI) / 180) * Math.max(1, 1.62 / cam.aspect) * Math.max(1, this.zoom / 1.03),
        ) *
        180) /
      Math.PI
    const elevation = 0.244 + this.pitch - c * 0.127
    cam.position.setFromSphericalCoords(distance, Math.PI / 2 - elevation, a).add(look)
    cam.position.y = Math.max(0.31, cam.position.y)
    cam.lookAt(look)
    cam.updateProjectionMatrix()
    renderer.render(this.scene, cam)
  }
}
