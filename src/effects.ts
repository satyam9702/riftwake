import * as T from 'three'
import { Ship, vec, clamp } from './battle.ts'
import { armor } from './materials.ts'

const plane = new T.PlaneGeometry(2, 2)
const sphere = new T.SphereGeometry(1, 30, 20)
const glass = { transparent: true, depthWrite: false, blending: T.AdditiveBlending }
const lifeShader = `uniform float age;
varying vec3 local;
void main(){local=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`

// Integrate hot gas from front to back through a turbulent expanding sphere.
function fireball(quality: boolean) {
  return new T.Mesh(
    plane,
    new T.ShaderMaterial({
      ...glass,
      vertexShader: lifeShader,
      uniforms: { age: { value: 0 } },
      fragmentShader: `
 varying vec3 local;
 uniform float age;
 float field(vec3 p){
   return sin(p.x+cos(p.z))*sin(p.y+sin(p.x))*cos(p.z+cos(p.y));
 }
 void main(){
   vec2 q=local.xy;
   if(dot(q,q)>1.)discard;
   float heat=0.;
   const int count=${quality ? 16 : 8};
   for(int i=0;i<count;i++){
     vec3 p=vec3(q,float(i)*2./float(count)-1.);
     float cloud=field(p*5.+age*4.)*.22+field(p*13.-age*6.)*.13+field(p*24.)*.06;
     float d=max(0.,.72-length(p)+cloud-age*.27);
     heat+=d*3.6/float(count);
   }
   float v=heat*(1.-age);
   gl_FragColor=vec4(vec3(3.8, .21+v*2., .045+v*v)*v, smoothstep(.0,.105,v));
 }`,
    }),
  )
}
const sparks = new T.OctahedronGeometry(1)
function ripple(s: Ship, at: T.Vector3) {
  const dir = at.clone().sub(s.pos).normalize()
  return new T.Mesh(
    sphere,
    new T.ShaderMaterial({
      ...glass,
      side: T.DoubleSide,
      uniforms: {
        age: { value: 0 },
        impact: { value: dir },
        tint: { value: new T.Color(s.enemy ? 0xff512c : 0x30cfff) },
      },
      vertexShader: lifeShader,
      fragmentShader: `
 uniform float age;uniform vec3 impact,tint;
 varying vec3 local;
 void main(){
   float d=acos(clamp(dot(normalize(local),impact),-1.,1.));
   float wave=d-age*3.2;
   float rim=exp(-abs(wave)*16.)+.43*exp(-abs(wave+.32)*21.);
   float flash=exp(-d*3.-age*4.);
   gl_FragColor=vec4(tint*1.8,(rim+flash)*(1.-age));
 }`,
    }),
  )
}

// A continuous pair of ribbons samples actual world-space nozzle positions.
class Wake {
  points: { t: number; a: T.Vector3; b: T.Vector3 }[] = []
  geometry = new T.BufferGeometry()
  pos = new T.BufferAttribute(new Float32Array(64 * 12), 3)
  col = new T.BufferAttribute(new Float32Array(64 * 12), 3)
  mesh: T.Mesh
  constructor(enemy: boolean) {
    const idx = []
    for (let i = 0; i < 252; i += 2) idx.push(i, i + 1, i + 4, i + 1, i + 5, i + 4)
    this.geometry.setIndex(idx)
    this.geometry.setAttribute('position', this.pos)
    this.geometry.setAttribute('color', this.col)
    this.mesh = new T.Mesh(
      this.geometry,
      new T.MeshBasicMaterial({
        ...glass,
        vertexColors: true,
        side: T.DoubleSide,
        color: enemy ? 0xff4011 : 0x00bfff,
      }),
    )
    this.mesh.frustumCulled = false
  }
  update(t: number, g: T.Group, s: Ship) {
    const engine = (x: number) => vec(x, 0, 8.33).applyQuaternion(g.quaternion).add(g.position)
    if (s.alive && (!this.points.length || t - this.points[0].t > 0.026)) {
      this.points.unshift({ t, a: engine(-1.92), b: engine(1.92) })
      if (this.points.length > 64) this.points.pop()
    }
    while (this.points.length && t - this.points.at(-1)!.t > 1.7) this.points.pop()
    this.points.forEach(({ t: birth, a, b }, i) => {
      const f = Math.max(0, 1 - (t - birth) / 1.7)
      const width = b
        .clone()
        .sub(a)
        .multiplyScalar(0.14 * f + 0.025)
      for (const j of [0, 1]) {
        const brightness = f * f * (j === 0 && s.hp < s.max * 0.65 ? 0 : 0.54)
        for (const edge of [0, 1]) {
          const p = (j ? b : a).clone().addScaledVector(width, edge ? 1 : -1)
          const index = 4 * i + 2 * j + edge
          this.pos.setXYZ(index, p.x, p.y, p.z)
          this.col.setXYZ(index, brightness, brightness, brightness)
        }
      }
    })
    this.pos.needsUpdate = this.col.needsUpdate = true
    this.geometry.setDrawRange(0, Math.max(0, this.points.length - 1) * 12)
  }
}

// Partition the actual hull into port and starboard sections along its length.
function sections(geo: T.BufferGeometry) {
  const idx = geo.index!,
    p = geo.attributes.position
  const sets: number[][] = Array.from({ length: 6 }, () => [])
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i),
      b = idx.getX(i + 1),
      c = idx.getX(i + 2)
    const x = p.getX(a) + p.getX(b) + p.getX(c),
      z = p.getZ(a) + p.getZ(b) + p.getZ(c)
    sets[(z < -8 ? 0 : z < 9 ? 2 : 4) + (x > 0 ? 1 : 0)].push(a, b, c)
  }
  return sets.map((indices) => {
    const piece = new T.BufferGeometry()
    for (const [k, v] of Object.entries(geo.attributes)) piece.setAttribute(k, v)
    piece.setIndex(indices)
    return piece
  })
}
type Effect = {
  obj: T.Object3D
  age: number
  duration: number
  animate: (progress: number, dt: number) => void
  dispose?: () => void
}
export class Effects {
  private wakes = new Map<number, Wake>()
  private cache = new Map<T.BufferGeometry, T.BufferGeometry[]>()
  private active: Effect[] = []
  private nextBurn = new Map<number, number>()
  private stage = new Map<number, number>()
  constructor(private scene: T.Scene) {}
  reset() {
    for (const w of this.wakes.values()) {
      w.points = []
      w.geometry.setDrawRange(0, 0)
    }
    for (const e of this.active) {
      this.scene.remove(e.obj)
      e.dispose?.()
    }
    this.active = []
    this.nextBurn.clear()
    this.stage.clear()
  }
  private add(
    obj: T.Object3D,
    duration: number,
    animate: Effect['animate'],
    delay = 0,
    dispose?: () => void,
  ) {
    this.scene.add(obj)
    obj.visible = false
    this.active.push({ obj, age: -delay, duration, animate, dispose })
  }
  tick(dt: number) {
    this.active = this.active.filter((e) => {
      e.age += dt
      if (e.age < 0) return true
      if (e.age >= e.duration) {
        this.scene.remove(e.obj)
        e.dispose?.()
        return false
      }
      e.obj.visible = true
      e.animate(e.age / e.duration, dt)
      return true
    })
  }
  impact(s: Ship, p: T.Vector3) {
    const m = ripple(s, p)
    m.scale.setScalar(s.radius * 1.16)
    if (s.kind === 'dread') m.scale.set(88, 67, 135)
    this.add(
      m,
      0.6,
      (u) => {
        m.position.copy(s.pos)
        m.material.uniforms.age.value = u
      },
      0,
      () => m.material.dispose(),
    )
  }
  fire(at: T.Vector3, r: number, cam: T.Camera, high: boolean, delay = 0) {
    const m = fireball(high)
    m.position.copy(at)
    this.add(
      m,
      r > 24 ? 2.3 : 1.1,
      (u) => {
        m.material.uniforms.age.value = u
        m.quaternion.copy(cam.quaternion)
        m.scale.setScalar(r * (0.14 + 1.8 * Math.sqrt(u)))
      },
      delay,
      () => m.material.dispose(),
    )
  }
  breakUp(s: Ship, g: T.Group, cam: T.Camera, high: boolean) {
    const hull = g.children[0] as T.Mesh
    if (!this.cache.has(hull.geometry)) this.cache.set(hull.geometry, sections(hull.geometry))
    this.cache.get(hull.geometry)!.forEach((part, i) => {
      const m = new T.Mesh(part, armor)
      m.scale.copy(hull.scale)
      m.position.copy(s.pos)
      m.quaternion.copy(g.quaternion)
      const side = i % 2 ? 1 : -1,
        sign = Math.floor(i / 2) - 1
      const delta = vec(side * 0.34, Math.sin(i * 8) * 0.3, sign * 0.59)
        .applyQuaternion(g.quaternion)
        .multiplyScalar(s.radius)
      this.add(m, 3.6, (u, dt) => {
        const t = clamp(u * 1.32 - i * 0.085, 0, 1)
        m.position.copy(s.pos).addScaledVector(delta, t * 2.4)
        m.rotateZ(side * t * dt).rotateX(sign * t * dt * 0.5)
        m.scale.copy(hull.scale).multiplyScalar(1 - t * t * t)
      })
      this.fire(s.pos.clone().add(delta), s.radius * 0.84, cam, high, 0.1 + i * 0.28)
    })
  }
  hull(s: Ship, g: T.Group, time: number, engineOut: boolean) {
    const fighter = ['fighter', 'interceptor'].includes(s.kind)
    if (fighter) {
      if (!this.wakes.has(s.id)) {
        const wake = new Wake(s.enemy)
        this.wakes.set(s.id, wake)
        this.scene.add(wake.mesh)
      }
      this.wakes.get(s.id)!.update(time, g, s)
    }
    if (!s.alive) return
    const damage = 1 - s.hp / s.max
    const stage = engineOut || damage > 0.68 ? 2 : damage > 0.35 ? 1 : 0
    const model = g.children[0] as T.Mesh
    if (stage > (this.stage.get(s.id) ?? 0)) {
      this.stage.set(s.id, stage)
      const side = stage === 1 ? -1 : 1
      for (let k = 0; k < 5; k++) {
        const piece = new T.Mesh(sparks, armorChip)
        piece.scale.set(0.15, 0.031, 0.11).multiplyScalar(s.radius)
        piece.position.copy(
          vec(side * s.radius * 0.52, s.radius * 0.2, 0)
            .applyQuaternion(g.quaternion)
            .add(g.position),
        )
        const velocity = vec(side * (1 + Math.random()), Math.random(), Math.random())
          .multiplyScalar(s.radius)
          .add(s.vel)
        this.add(piece, 1.5, (u, dt) => {
          piece.position.addScaledVector(velocity, dt)
          piece.rotateZ(dt * 4)
          piece.scale.multiplyScalar(1 - dt)
        })
      }
    }
    if (!stage) return
    if (time < (this.nextBurn.get(s.id) ?? 0)) return
    this.nextBurn.set(s.id, time + 0.105)
    const side = stage === 1 ? -1 : Math.sign(Math.sin(time * 19))
    const nozzle = vec(side * 1.92, 0.5, s.radius > 20 ? 9 : 8)
      .multiplyScalar(model.scale.x)
      .applyQuaternion(g.quaternion)
      .add(g.position)
    const flame = fireball(false),
      vel = s.dir.multiplyScalar(-s.radius * 1.46).addScaledVector(s.vel, 0.55)
    flame.position.copy(nozzle)
    this.add(
      flame,
      0.65,
      (u, dt) => {
        flame.material.uniforms.age.value = u
        flame.position.addScaledVector(vel, dt)
        flame.quaternion.copy(this.camera.quaternion)
        flame.scale.setScalar(s.radius * (0.32 + 0.36 * u))
      },
      0,
      () => flame.material.dispose(),
    )
    for (let j = 0; j < 3; j++) {
      const spark = new T.Mesh(sparks, arc)
      const v = vec()
        .randomDirection()
        .multiplyScalar(s.radius * 1.85)
        .add(vel)
      spark.position.copy(nozzle)
      spark.quaternion.setFromUnitVectors(vec(0, 0, 1), v.clone().normalize())
      this.add(spark, 0.28, (u, dt) => {
        spark.position.addScaledVector(v, dt)
        spark.scale.set(0.018, 0.018, 0.23).multiplyScalar((1 - u) * s.radius)
      })
    }
  }
  camera!: T.Camera
}
const armorChip = new T.MeshStandardMaterial({ color: 0x77849c })
const arc = new T.MeshBasicMaterial({ color: new T.Color(1.2, 3, 5) })
