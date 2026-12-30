import * as T from 'three'
import { vec, clamp, type Battle } from './battle.ts'

// A separate layer lets the invasion fill the horizon without adding AI ships.
export class Orbit extends T.Group {
  private planet: T.Mesh
  private fleet = new T.Group()
  private tracers: T.InstancedMesh
  private warp: T.LineSegments
  private jumpMat = new T.LineBasicMaterial({
    color: 0x84ddff,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  private flares: T.Sprite[] = []
  private clock = { value: 0 }
  constructor(
    earth: T.Texture,
    clouds: T.Texture,
    hull: T.Mesh,
    flagship: T.Mesh,
    flare: (color: number, size: number) => T.Sprite,
  ) {
    super()
    this.visible = false
    this.planet = new T.Mesh(
      new T.SphereGeometry(2470, 96, 64),
      new T.ShaderMaterial({
        uniforms: { surface: { value: earth }, clouds: { value: clouds }, time: this.clock },
        vertexShader: `varying vec2 tex; varying vec3 n,eye;
    void main(){tex=uv;vec4 p=modelMatrix*vec4(position,1.);
    n=mat3(modelMatrix)*normal;eye=cameraPosition-p.xyz;
    gl_Position=projectionMatrix*viewMatrix*p;}`,
        fragmentShader: `varying vec2 tex; varying vec3 n,eye;uniform sampler2D surface,clouds;uniform float time;
    void main(){vec3 normal=normalize(n);
     float sun=dot(normal,normalize(vec3(-.86,.75,-.14)));
     float rim=1.-max(dot(normal,normalize(eye)),0.);
     vec3 land=texture2D(surface,tex).rgb;
     float cloud=texture2D(clouds,tex+vec2(time*.0002,0.)).a;
     vec3 c=mix(pow(land,vec3(2.))*vec3(.55,.92,1.5),vec3(.99,.95,.92),cloud*.9);
     c*=.052+1.6*smoothstep(-.17,.76,sun);
     c+=vec3(.08,.38,1.)*pow(rim,2.)*(.4+max(0.,sun));
     c+=vec3(.45,.91,1.)*pow(rim,6.)*1.8;
     c+=vec3(.57,.14,.02)*(1.-smoothstep(.0,.18,abs(sun)))*cloud*.7;
     gl_FragColor=vec4(c,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`,
      }),
    )
    this.planet.position.set(820, -1660, 4470)
    this.planet.rotation.set(-0.35, 3.94, 0.33)
    // The rear side of the shell is depth-tested against Earth. Only the
    // path through air beyond the solid horizon contributes to the halo.
    const air = new T.Mesh(
      new T.SphereGeometry(2530, 96, 64),
      new T.ShaderMaterial({
        side: T.BackSide,
        depthWrite: false,
        transparent: true,
        blending: T.AdditiveBlending,
        vertexShader: `varying float light;
          void main(){
            vec3 n=normalize(position);
            vec4 p=modelMatrix*vec4(position,1.);
            float front=abs(dot(n,normalize(cameraPosition-p.xyz)));
            float density=smoothstep(.015,.23,front);
            float sun=smoothstep(-.35,.75,dot(n,normalize(vec3(-.86,.75,-.14))));
            light=density*density*(.2+.76*sun);
            gl_Position=projectionMatrix*viewMatrix*p;
          }`,
        fragmentShader: `varying float light;
          void main(){gl_FragColor=vec4(.095,.47,1.,light);}`,
      }),
    )
    air.position.copy(this.planet.position)
    this.add(this.planet, air, this.fleet)
    const moon = new T.Mesh(
      new T.IcosahedronGeometry(440, 3),
      new T.MeshStandardMaterial({ color: 0x858393, roughness: 1, flatShading: true }),
    )
    moon.position.set(-2150, 650, 4810)
    this.add(moon)
    const random = T.MathUtils.seededRandom
    random(270)
    const ship = new T.InstancedMesh(hull.geometry, hull.material, 154),
      obj = new T.Object3D()
    for (let i = 0; i < 155; i++) {
      const scale = i === 0 ? 52 : 1.1 + random() ** 4 * 9
      obj.position.set(
        i === 0 ? -1050 : random() * 4900 - 2450,
        i === 0 ? 375 : random() * 1450 - 540,
        i === 0 ? 2470 : 1400 + random() * 1120,
      )
      obj.scale.setScalar(scale)
      obj.rotation.set(-0.16 + random() * 0.25, i === 0 ? -1 : random() * 2.8 - 1.4, random() * 0.44 - 0.22)
      obj.updateMatrix()
      if (i === 0) {
        const lead = flagship.clone()
        lead.applyMatrix4(obj.matrix)
        lead.castShadow = false
        this.fleet.add(lead)
      } else ship.setMatrixAt(i - 1, obj.matrix)
      if (i < 36) {
        const fire = flare(0xff612a, 1)
        fire.position.copy(obj.position).add(vec(0, 0, -7 * scale))
        fire.userData.size = 70 + random() * 150
        this.fleet.add(fire)
        this.flares.push(fire)
      }
    }
    this.fleet.add(ship)
    this.tracers = new T.InstancedMesh(
      new T.BoxGeometry(1, 1, 1),
      new T.MeshBasicMaterial({ color: 0xffffff }),
      180,
    )
    this.tracers.frustumCulled = false
    for (let i = 0; i < 180; i++)
      this.tracers.setColorAt(i, new T.Color(i % 3 ? 0xff5426 : 0x48eaff).multiplyScalar(4))
    this.fleet.add(this.tracers)
    const lines = []
    for (let i = 0; i < 1750; i++) {
      const a = random() * Math.PI * 2,
        r = 40 + random() ** 2 * 1350,
        x = r * Math.cos(a),
        y = r * Math.sin(a),
        z = random() * 3600
      lines.push(x, y, z, x, y, z + random() * 380 + 30)
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(lines, 3))
    this.warp = new T.LineSegments(geo, this.jumpMat)
    this.add(this.warp)
  }
  update(b: Battle, time: number, outro: number) {
    this.visible = !!b.fall
    if (!this.visible) return
    this.clock.value = time
    this.fleet.position.x = 140 * Math.sin(time * 0.083)
    this.flares.forEach((s, i) =>
      s.scale.setScalar(s.userData.size * (0.1 + Math.max(0, Math.sin(time * 1.9 + i * 63)) ** 6)),
    )
    const obj = new T.Object3D()
    for (let i = 0; i < 180; i++) {
      const t = (time * (0.24 + (i % 4) * 0.07) + i * 0.618) % 1
      obj.position.set(
        2020 * Math.sin(i * 43) + (t - 0.5) * 1760,
        620 * Math.cos(i * 21) + t * 225,
        1640 + 410 * Math.cos(i * 7),
      )
      obj.rotation.z = 0.13
      obj.scale.set(95 * Math.sin(t * Math.PI), 2.8, 2.8)
      obj.updateMatrix()
      this.tracers.setMatrixAt(i, obj.matrix)
    }
    this.tracers.instanceMatrix.needsUpdate = true
    const jump = b.result === 'Victory' ? clamp((outro - 1.3) / 2.4, 0, 1) : 0
    this.warp.visible = jump > 0
    this.jumpMat.opacity = jump
    this.warp.position.z = 510 - ((outro * 1700) % 650)
    this.warp.rotation.z = outro * 0.08
    this.warp.scale.z = 0.045 + 2.6 * jump
  }
}
