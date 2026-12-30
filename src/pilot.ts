import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { vec } from './battle.ts'

// A short rescue streamer clipped to the left shoulder. Structural and diagonal
// constraints hold the fabric together as the wind crosses the open deck.
export class Streamer {
  private meshGeo = new T.PlaneGeometry(1, 0.18, 16, 3)
  mesh = new T.Mesh(
    this.meshGeo,
    new T.MeshStandardMaterial({ color: 0xff5819, side: T.DoubleSide, roughness: 0.83 }),
  )
  private p: T.Vector3[] = []
  private prev: T.Vector3[] = []
  private links: { a: number; b: number; rest: number }[] = []
  private buffer = 0
  private elapsed = 0
  constructor() {
    this.mesh.frustumCulled = false
    for (let y = 0; y < 4; y++)
      for (let x = 0; x <= 16; x++) {
        const i = y * 17 + x
        const p = vec(-x * 0.069, -y * 0.053 - 0.012 * x, -0.007 * x)
        this.p.push(p)
        this.prev.push(p.clone())
        const connect = (j: number) => this.links.push({ a: i, b: j, rest: p.distanceTo(this.p[j]) })
        if (x) connect(i - 1)
        if (y) connect(i - 17)
        if (y && x) connect(i - 18)
        if (y && x < 16) connect(i - 16)
      }
    this.update(1 / 60)
  }
  update(dt: number) {
    const h = 1 / 90,
      delta = vec()
    this.buffer += Math.min(dt, 0.08)
    while (this.buffer >= h) {
      this.buffer -= h
      this.elapsed += h
      const t = this.elapsed
      for (let i = 0; i < this.p.length; i++) {
        const at = this.p[i],
          old = this.prev[i],
          x = i % 17
        if (!x) continue
        const phase = t * 9 - x * 0.55
        delta.subVectors(at, old).multiplyScalar(0.973)
        old.copy(at)
        at.add(delta)
        at.x -= (17 + 5 * Math.sin(t * 2)) * h * h
        at.y += (-7 + Math.sin(phase) * 17 + Math.sin(t * 3) * 5) * h * h
        at.z += (Math.sin(phase * 0.6 + i * 0.024) * 22 - 4) * h * h
      }
      for (let pass = 0; pass < 5; pass++)
        for (const { a, b, rest } of this.links) {
          delta.subVectors(this.p[b], this.p[a])
          delta.multiplyScalar(1 - rest / Math.max(1e-6, delta.length()))
          if (a % 17) this.p[a].addScaledVector(delta, b % 17 ? 0.5 : 1)
          if (b % 17) this.p[b].addScaledVector(delta, a % 17 ? -0.5 : -1)
        }
    }
    const pos = this.meshGeo.attributes.position
    this.p.forEach((p, i) => pos.setXYZ(i, p.x, p.y, p.z))
    pos.needsUpdate = true
    this.meshGeo.computeVertexNormals()
  }
}
const joint = (parent: T.Object3D, name: string, x: number, y: number, z: number) => {
  const b = new T.Bone()
  b.name = name
  b.position.set(x, y, z)
  parent.add(b)
  return b
}
const suit = (color: number, metalness = 0.36, roughness = 0.46) =>
  new T.MeshStandardMaterial({ color, metalness, roughness })
const steel = suit(0x455366),
  white = suit(0xdce2df),
  rubber = suit(0x141e2a, 0.17, 0.72),
  edge = suit(0x101521, 0.6, 0.25)
const glass = suit(0xe48233, 0.82, 0.15)
const led = new T.MeshBasicMaterial({ color: 0x75faff })
const sphere = new T.SphereGeometry(1, 24, 16)
function attach(
  parent: T.Object3D,
  shape: T.BufferGeometry,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
) {
  const obj = new T.Mesh(shape, mat)
  obj.position.set(x, y, z)
  obj.castShadow = obj.receiveShadow = true
  parent.add(obj)
  return obj
}
function plate(
  parent: T.Object3D,
  mat: T.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
) {
  return attach(
    parent,
    new RoundedBoxGeometry(w, h, d, 2, Math.min(0.048, w * 0.24, h * 0.24, d * 0.24)),
    mat,
    x,
    y,
    z,
  )
}
function oval(
  parent: T.Object3D,
  mat: T.Material,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
) {
  const mesh = attach(parent, sphere, mat, x, y, z)
  mesh.scale.set(w, h, d)
  return mesh
}

// Rigid armor attached to the bones keeps elbow and knee plates from stretching.
export class Pilot extends T.Group {
  private hips = joint(this, 'pelvis', 0, 0.94, 0)
  private chest = joint(this.hips, 'spine', 0, 0.21, 0)
  private head = joint(this.chest, 'neck', 0, 0.425, 0)
  private arm: T.Bone[] = []
  private elbow: T.Bone[] = []
  private flag = new Streamer()
  private trim = suit(0xff5826)
  constructor() {
    super()
    plate(this.hips, rubber, 0.385, 0.265, 0.24, 0, 0.032, 0)
    plate(this.hips, edge, 0.42, 0.099, 0.29, 0, 0.115, 0)
    plate(this.hips, steel, 0.126, 0.08, 0.045, 0, 0.114, 0.15)
    oval(this.chest, rubber, 0.238, 0.312, 0.139, 0, 0.109, 0)
    for (let j = 0; j < 3; j++) plate(this.chest, steel, 0.32, 0.063, 0.163, 0, j * 0.068 - 0.049, 0.06)
    plate(this.chest, white, 0.458, 0.25, 0.28, 0, 0.216, 0.02)
    plate(this.chest, this.trim, 0.44, 0.082, 0.282, 0, 0.254, 0.027)
    plate(this.chest, edge, 0.176, 0.157, 0.082, 0, 0.175, 0.178)
    for (let j = 0; j < 4; j++)
      plate(this.chest, j === 0 ? led : steel, 0.132, 0.012, 0.02, 0, 0.213 - j * 0.03, 0.22)
    plate(this.chest, steel, 0.368, 0.54, 0.234, 0, 0.144, -0.199)
    plate(this.chest, edge, 0.324, 0.45, 0.11, 0, 0.153, -0.305)
    plate(this.chest, led, 0.206, 0.018, 0.015, 0, 0.28, -0.369)
    oval(this.chest, edge, 0.19, 0.095, 0.17, 0, 0.35, 0)
    oval(this.head, white, 0.178, 0.205, 0.187, 0, 0.108, 0)
    oval(this.head, edge, 0.175, 0.149, 0.148, 0, 0.105, 0.065)
    oval(this.head, glass, 0.166, 0.126, 0.146, 0, 0.108, 0.078)
    plate(this.head, steel, 0.206, 0.063, 0.102, 0, -0.008, 0.139)
    plate(this.head, led, 0.076, 0.009, 0.014, 0, 0, 0.19)
    for (const side of [-1, 1]) {
      const sign = side === -1 ? 'L' : 'R'
      plate(this.head, white, 0.06, 0.175, 0.142, 0.167 * side, 0.08, -0.004)
      plate(this.head, this.trim, 0.065, 0.102, 0.108, 0.166 * side, 0.085, -0.002)
      const shoulder = joint(this.chest, sign + ' shoulder', 0.266 * side, 0.26, 0)
      this.arm.push(shoulder)
      oval(shoulder, rubber, 0.088, 0.21, 0.1, 0, -0.113, 0)
      plate(shoulder, white, 0.174, 0.151, 0.221, 0, -0.021, 0)
      plate(shoulder, this.trim, 0.177, 0.042, 0.224, 0, -0.044, 0)
      const elbow = joint(shoulder, sign + ' elbow', 0, -0.304, 0)
      this.elbow.push(elbow)
      oval(elbow, edge, 0.089, 0.096, 0.089, 0, 0, 0)
      plate(elbow, steel, 0.153, 0.236, 0.148, 0, -0.136, 0)
      plate(elbow, white, 0.159, 0.092, 0.154, 0, -0.184, 0)
      const wrist = joint(elbow, sign + ' wrist', 0, -0.25, 0)
      plate(wrist, rubber, 0.112, 0.176, 0.147, 0, -0.083, 0)
      oval(wrist, edge, 0.046, 0.055, 0.039, -side * 0.038, -0.058, 0.077)
      const hip = joint(this.hips, sign + ' hip', side * 0.105, 0, 0)
      hip.rotation.z = 0.14 * side
      hip.rotation.x = side * 0.12
      oval(hip, rubber, 0.116, 0.273, 0.125, 0, -0.188, 0)
      plate(hip, steel, 0.155, 0.235, 0.106, 0, -0.212, 0.074)
      plate(hip, edge, 0.086, 0.155, 0.143, side * 0.092, -0.16, 0)
      const knee = joint(hip, sign + ' knee', 0, -0.433, 0)
      knee.rotation.x = 0.055
      oval(knee, white, 0.099, 0.119, 0.081, 0, 0.009, 0.07)
      plate(knee, steel, 0.165, 0.355, 0.176, 0, -0.187, 0)
      plate(knee, this.trim, 0.168, 0.044, 0.183, 0, -0.14, 0)
      const ankle = joint(knee, sign + ' ankle', 0, -0.397, 0)
      ankle.rotation.set(-hip.rotation.x - 0.055, side * 0.17, -hip.rotation.z)
      plate(ankle, rubber, 0.191, 0.181, 0.306, 0, 0, 0.041)
      plate(ankle, edge, 0.195, 0.055, 0.337, 0, -0.091, 0.048)
    }
    this.flag.mesh.position.set(-0.266, 0.31, -0.105)
    this.chest.add(this.flag.mesh)
  }
  paint(hex: string) {
    this.trim.color.set(hex)
    this.flag.mesh.material.color.set(hex)
  }
  animate(time: number, dt: number) {
    this.head.rotation.set(
      -0.085 + 0.06 * Math.sin(time * 1.6),
      0.39 * Math.sin(0.68 * time) - 0.25,
      0.045 * Math.sin(time),
    )
    this.chest.rotation.y = 0.09 * Math.sin(time * 0.52)
    this.chest.position.y = 0.21 + 0.008 * Math.sin(time * 2.5)
    this.arm.forEach((arm, i) => {
      const reach = i === 1 ? T.MathUtils.smoothstep(Math.cos(time * 0.94), 0.23, 0.89) : 0
      arm.rotation.z = (i ? 1 : -1) * (0.18 + 0.035 * Math.cos(time) + 0.39 * reach)
      arm.rotation.x = 0.13 - 0.83 * reach
      this.elbow[i].rotation.x = -0.36 - 0.055 * Math.cos(time) - 2.19 * reach
      this.elbow[i].rotation.z = -0.68 * reach
    })
    this.flag.update(dt)
  }
}
