import * as T from 'three'

// Generate a metal atlas once. Project it along each face's dominant axis
// so armor has scoring, seams and inspection covers without a texture download.
function plating() {
  const img = document.createElement('canvas')
  img.width = img.height = 512
  const c = img.getContext('2d')!
  const windows = document.createElement('canvas')
  windows.width = windows.height = 512
  const bulbs = windows.getContext('2d')!
  bulbs.fillStyle = '#000'
  bulbs.fillRect(0, 0, 512, 512)
  const rnd = T.MathUtils.seededRandom
  rnd(692)
  const tint = (value: number) => 'rgb(' + value + ',' + (value + 2) + ',' + (value + 4) + ')'
  c.fillStyle = '#566272'
  c.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 8; i++) {
    for (let y = 0; y < 512; ) {
      const h = Math.floor(22 + rnd() * 94),
        x = i * 64
      c.fillStyle = tint(Math.floor(173 + rnd() * 71))
      c.fillRect(x + 1, y + 1, 63, h - 1)
      c.fillStyle = '#fafafa'
      c.fillRect(x + 2, y + 1, 60, 1)
      if (rnd() < 0.28) {
        c.fillStyle = '#30343a'
        c.fillRect(x + 13, y + 6, 32, 13)
        for (let s = 0; s < 6; s++) {
          c.fillStyle = '#818588'
          c.fillRect(x + 14 + s * 5, y + 7, 1.9, 11)
        }
      } else {
        c.fillStyle = '#40495e'
        c.fillRect(x + 4, y + 3, 2, 2)
        c.fillRect(x + 60, y + 3, 2, 2)
      }
      if (rnd() < 0.5) {
        c.fillStyle = '#a4b1bc'
        c.fillRect(x + 49, y + 1, 1, h - 1)
      }
      y += h
    }
  }
  for (let i = 0; i < 47000; i++) {
    c.fillStyle = rnd() < 0.5 ? '#00000019' : '#ffffff23'
    c.fillRect(512 * rnd(), 512 * rnd(), 1, rnd() ** 5 * 13 + 1)
  }
  for (let i = 0; i < 460; i++) {
    const x = rnd() * 512,
      y = rnd() * 512
    c.strokeStyle = i % 2 ? '#17232d60' : '#ffffffb0'
    c.lineWidth = 0.4 + rnd()
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x + rnd() * 14 - 7, y + rnd() * 29)
    c.stroke()
  }
  c.font = 'bold 13px monospace'
  for (let i = 0; i < 7; i++) {
    const x = 64 * (i % 4) * 2 + 6,
      y = 61 * i + 36
    c.fillStyle = '#263a50'
    c.fillText('R-' + (14 + i), x, y)
    for (let j = 0; j < 5; j++) {
      c.fillStyle = '#1e303c'
      c.fillRect(x + 9 * j, y + 5, 8, 7)
      c.fillStyle = j === 2 ? '#ffcd85' : '#dbffff'
      c.fillRect(x + 9 * j + 2, y + 6, 4, 3)
      bulbs.fillStyle = j === 2 ? '#ff9c52' : '#74efff'
      bulbs.fillRect(x + 9 * j + 2, y + 6, 4, 3)
    }
    c.fillStyle = '#be4c16'
    for (let k = 0; k < 4; k++) c.fillRect(x + 3 + k * 7, y + 17, 4, 5)
  }
  const texture = new T.CanvasTexture(img)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.anisotropy = 4
  const emissive = new T.CanvasTexture(windows)
  emissive.colorSpace = T.SRGBColorSpace
  emissive.wrapS = emissive.wrapT = T.RepeatWrapping
  return { map: texture, emissive }
}
const { map, emissive } = plating()
export const armor = new T.MeshStandardMaterial({
  vertexColors: true,
  map,
  bumpMap: map,
  bumpScale: 0.055,
  emissive: 0xffffff,
  emissiveMap: emissive,
  emissiveIntensity: 3.8,
  roughnessMap: map,
  roughness: 0.76,
  metalness: 0.54,
  flatShading: true,
})
// The blue and red lamps painted into the mesh are independent of the material atlas.
armor.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    `
 #include <emissivemap_fragment>
 float lamp=step(.75,vColor.g)*step(.93,vColor.b)*(1.-step(.09,vColor.r));
 float warning=step(.97,vColor.r)*(1.-step(.08,vColor.g))*(1.-step(.042,vColor.b));
 totalEmissiveRadiance+=vColor.rgb*(lamp+warning)*2.4;
 `,
  )
}
export const simple = new T.MeshLambertMaterial({ vertexColors: true })
export function unwrap(geo: T.BufferGeometry) {
  const p = geo.attributes.position,
    n = geo.attributes.normal,
    uv = []
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)),
      y = Math.abs(n.getY(i)),
      z = Math.abs(n.getZ(i))
    uv.push(
      (x > y && x > z ? p.getY(i) : p.getX(i)) * 0.097,
      (z > x && z > y ? p.getY(i) : p.getZ(i)) * 0.097,
    )
  }
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
}

// Engine-local flow with a hot core, expansion diamonds and a turbulent edge.
export function jetMaterial(enemy: boolean) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: { time: { value: 0 }, tint: { value: new T.Color(enemy ? 0xff3015 : 0x009bff) } },
    vertexShader: `varying vec2 flow;uniform float time;
   void main(){
    float z=clamp(position.z,0.,1.);
    vec3 p=position;
    p.xy*=1.22+.13*sin(25.*z-time*12.)+.09*sin(48.*z-time*19.+uv.x*12.56);
    p.xy+=z*z*vec2(sin(time*17.+z*18.),cos(time*13.-z*23.))*.065;
    flow=vec2(uv.x,z);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
   }`,
    fragmentShader: `varying vec2 flow;uniform float time;uniform vec3 tint;
   void main(){
    float z=flow.y;
    float phase=flow.x*6.283;
    float wave=.68+.32*sin(phase*5.+z*43.-time*23.+sin(phase*3.+z*12.+time*18.));
    float diamonds=pow(.5+.5*cos(31.*z-time*4.),4.);
    float core=pow(1.-z,5.)+diamonds*.37;
    vec3 col=tint*(1.35+wave)+vec3(.95,.98,1.)*core*2.;
    gl_FragColor=vec4(col,(1.-z)*(.38+.52*wave));
   }`,
  })
}

// Tileable noise volume shared by the sky and the launch deck. Eight trilinear
// neighbours are interpolated by the GPU for each sample along the sightline.
function clouds() {
  const n = 48,
    bytes = new Uint8Array(n * n * n)
  const random = T.MathUtils.seededRandom
  random(3711)
  const field = new Float32Array(n * n * n)
  for (const frequency of [4, 8, 16, 32]) {
    const grid = Float32Array.from({ length: frequency ** 3 }, () => random() - 0.5)
    const at = (x: number, y: number, z: number) =>
      grid[(x % frequency) + frequency * ((y % frequency) + frequency * (z % frequency))]
    const mix = T.MathUtils.lerp
    for (let i = 0; i < field.length; i++) {
      const x = ((i % n) * frequency) / n,
        y = ((Math.floor(i / n) % n) * frequency) / n,
        z = (Math.floor(i / n / n) * frequency) / n
      const a = Math.floor(x),
        b = Math.floor(y),
        c = Math.floor(z)
      const row = (v: number, w: number) => mix(at(a, v, w), at(a + 1, v, w), x - a)
      field[i] +=
        (mix(mix(row(b, c), row(b + 1, c), y - b), mix(row(b, c + 1), row(b + 1, c + 1), y - b), z - c) * 3) /
        frequency
    }
  }
  for (let i = 0; i < bytes.length; i++) bytes[i] = T.MathUtils.clamp(126 + field[i] * 292, 0, 255)
  const tex = new T.Data3DTexture(bytes, n, n, n)
  tex.format = T.RedFormat
  tex.wrapR = tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}
export const density = clouds()
export const atmosphere = new T.ShaderMaterial({
  uniforms: {
    time: { value: 0 },
    map: { value: null as T.Texture | null },
    intensity: { value: 1 },
    sector: { value: 0 },
    density: { value: density },
    rich: { value: true },
  },
  side: T.BackSide,
  depthWrite: false,
  vertexShader: `varying vec2 coord;varying vec3 direction;
    void main(){coord=uv; direction=mat3(modelMatrix)*position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader: `uniform sampler2D map;uniform highp sampler3D density;uniform float time,intensity,sector;uniform bool rich;
    varying vec2 coord; varying vec3 direction;
    void main(){
      vec3 col=texture2D(map,coord).rgb;
      vec3 ray=normalize(direction);
      vec3 p=cameraPosition*.00009+vec3(time*.0015,.13,-time*.0007)+ray*.37;
      vec3 scatter=vec3(0.);
      float transmittance=1.;
      int count=rich?10:4;
      for(int i=0;i<10;i++){
        if(i>=count)break;
        float n=texture(density,p).r;
        float fine=texture(density,p*3.1+vec3(.23)).r;
        float mass=smoothstep(.48,.77,n*.79+.21*fine)*(.35+.65*fine);
        float alpha=mass*1.65/float(count);
        vec3 light=mix(vec3(.28,.085,.43),vec3(.025,.4,.59),smoothstep(-.4,.3,p.x+p.z));
        scatter+=transmittance*alpha*light*(.2+fine);
        transmittance*=1.-alpha;
        p+=ray*(.63/float(count));
      }
      vec3 sky=col*transmittance+scatter;
      if(sector==2.)sky=mix(sky,sky.brg*vec3(.96,.55,1.34),.53);
      if(sector==3.)sky=mix(sky,sky.bgr*vec3(1.72,.78,.36),.81);
      if(sector==4.)sky=sky*vec3(.71,1.38,.95)+scatter*vec3(.0,.33,.22);
      gl_FragColor=vec4(sky*intensity,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
})
// Keep original markings so switching liveries never compounds paint changes.
const markings = new WeakMap<T.BufferGeometry, number[]>()
export function paint(geo: T.BufferGeometry, color: T.Color) {
  const c = geo.attributes.color
  let stripes = markings.get(geo)
  if (!stripes) {
    stripes = []
    for (let i = 0; i < c.count; i++)
      if (c.getX(i) > 0.97 && c.getY(i) > 0.105 && c.getY(i) < 0.16 && c.getZ(i) < 0.05) stripes.push(i)
    markings.set(geo, stripes)
  }
  for (const i of stripes) c.setXYZ(i, color.r, color.g, color.b)
  c.needsUpdate = true
  for (const variant of scarred.get(geo) ?? []) variant?.dispose()
  scarred.delete(geo)
}

// Damage exposes the dark frame beneath sections of the layered armor.
// Cache two damage states per mesh, shared by all ships of that class.
const scarred = new Map<T.BufferGeometry, T.BufferGeometry[]>()
export function damagedHull(source: T.BufferGeometry, health: number) {
  const level = health < 0.32 ? 2 : health < 0.65 ? 1 : 0
  if (!level) return source
  const variants = scarred.get(source) ?? []
  if (variants[level]) return variants[level]
  const geo = source.clone(),
    p = geo.attributes.position,
    c = geo.attributes.color
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i)
    if (x < -0.8 || (level === 2 && x > 0.8)) {
      const scorch = Math.sin(z * 4 + x * 2) * 0.22 + 0.7 * (z > 1 ? 1 : 0.13)
      const shade = Math.max(0.05, 1 - scorch)
      c.setXYZ(i, c.getX(i) * shade, c.getY(i) * shade, c.getZ(i) * shade)
    }
  }
  const indices = [],
    idx = geo.index!
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i),
      b = idx.getX(i + 1),
      d = idx.getX(i + 2)
    const x = (p.getX(a) + p.getX(b) + p.getX(d)) / 3,
      z = (p.getZ(a) + p.getZ(b) + p.getZ(d)) / 3
    if (
      (x < -1.6 || (level === 2 && x > 1.6)) &&
      z > 1 &&
      z < 6 &&
      p.getY(a) > 0.22 &&
      Math.sin(x * 8 + z * 3) > 0.16
    )
      continue
    indices.push(a, b, d)
  }
  geo.setIndex(indices)
  variants[level] = geo
  scarred.set(source, variants)
  return geo
}
