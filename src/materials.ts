import * as T from 'three'

// Generate a metal atlas once. Project it along each face's dominant axis
// so armor has scoring, seams and inspection covers without a texture download.
function plating() {
  const img = document.createElement('canvas')
  img.width = img.height = 512
  const c = img.getContext('2d')!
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
  const texture = new T.CanvasTexture(img)
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.anisotropy = 4
  return texture
}
const map = plating()
export const armor = new T.MeshStandardMaterial({
  vertexColors: true,
  map,
  bumpMap: map,
  bumpScale: 0.055,
  roughness: 0.55,
  metalness: 0.45,
  flatShading: true,
})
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

// Soft plasma jets fade out along the thrust axis.
export function jetMaterial(enemy: boolean) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: { tint: { value: new T.Color(enemy ? 0xff1709 : 0x0094ff) } },
    vertexShader: `varying float strength;
  void main(){strength=clamp(1.-position.z,0.,1.);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying float strength;uniform vec3 tint;
  void main(){gl_FragColor=vec4(tint*1.7+vec3(pow(strength,12.)),pow(strength,1.65)*.74);}`,
  })
}

// Keep the panorama distant while a faint translucent band of drifting gas
// passes in front of it. Integrate just three layers on desktop.
export const atmosphere = new T.ShaderMaterial({
  uniforms: { time: { value: 0 }, map: { value: null as T.Texture | null }, intensity: { value: 1 } },
  side: T.BackSide,
  depthWrite: false,
  vertexShader: `varying vec2 coord; varying vec3 direction;
    void main(){
      coord=uv;direction=normalize(position);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader: `uniform sampler2D map; uniform float time,intensity;
    varying vec2 coord; varying vec3 direction;
    void main(){
      vec3 col=texture2D(map,coord).rgb;
      vec3 ray=normalize(direction);
      vec3 center=normalize(vec3(.923,-.005,-.386));
      float altitude=max(0.,acos(clamp(dot(ray,center),-1.,1.))-.764);
      float halo=exp(-altitude*33.)*smoothstep(0.,.014,altitude);
      col+=vec3(.012,.125,.22)*halo;
      for(int i=0;i<3;i++){
        vec2 shift=vec2(time*.00032, .005*sin(.04*time))*(float(i)+1.);
        vec3 dust=texture2D(map,vec2(.18,.52)+(coord-.5)*.28+shift,2.).rgb;
        col+=dust*vec3(.012,.021,.035);
      }
      gl_FragColor=vec4(col*intensity,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
})
