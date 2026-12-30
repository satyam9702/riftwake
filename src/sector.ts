import * as T from 'three'
import { vec } from './battle.ts'

export function relay() {
  const g = new T.Group()
  const steel = new T.MeshStandardMaterial({ color: 0x87adb8, metalness: 0.56, roughness: 0.4 })
  const light = new T.MeshBasicMaterial({ color: new T.Color(0x50fff6).multiplyScalar(3) })
  const ring = (r: number, w: number, m: T.Material) => new T.Mesh(new T.TorusGeometry(r, w, 6, 80), m)
  g.add(ring(63, 3.6, steel), ring(58, 1.1, light), ring(68, 0.52, light))
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    const base = new T.Mesh(new T.BoxGeometry(13, 8, 10), steel)
    base.position.set(64 * Math.cos(a), 64 * Math.sin(a), 0)
    base.rotation.z = a
    const stripe = new T.Mesh(new T.BoxGeometry(14, 2.3, 11), light)
    base.add(stripe)
    g.add(base)
  }
  return g
}

// Mask the inner and outer bands independently, so both sides of the ring
// pass correctly in front of and behind the planet as the camera moves.
export class Sector extends T.Group {
  private tint = { value: vec() }
  private clock = { value: 0 }
  constructor() {
    super()
    const sphere = new T.Mesh(
      new T.SphereGeometry(1720, 92, 58),
      new T.ShaderMaterial({
        uniforms: { tint: this.tint, clock: this.clock },
        vertexShader: `varying vec3 n,eye;
    void main(){n=normal;vec4 p=modelMatrix*vec4(position,1.);eye=cameraPosition-p.xyz;
      gl_Position=projectionMatrix*viewMatrix*p;}`,
        fragmentShader: `varying vec3 n,eye;uniform vec3 tint;uniform float clock;
   void main(){
     vec3 N=normalize(n);
     float x=atan(N.z,N.x)+clock*.006;
     float y=N.y+.023*sin(x*4.+N.y*33.)+.008*cos(x*9.-N.y*43.);
     float bands=.58+.15*sin(y*36.)+.1*cos(y*77.)+.04*sin(185.*y)+.025*sin(y*359.);
     float lit=smoothstep(-.15,.94,dot(N,normalize(vec3(-.72,.49,-.1))));
     float edge=pow(1.-max(0.,dot(N,normalize(eye))),3.);
     vec3 c=tint*(lit*bands+edge*(.18+lit*1.8))+.012+vec3(.28,.44,.52)*edge*lit;
     gl_FragColor=vec4(c,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`,
      }),
    )
    const bands = new T.Mesh(
      new T.RingGeometry(2010, 3160, 180),
      new T.ShaderMaterial({
        uniforms: { tint: this.tint },
        side: T.DoubleSide,
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec2 point;void main(){point=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform vec3 tint;varying vec2 point;
    void main(){
      float r=(length(point)-2010.)/1150.;
      float d=(.45+.15*sin(49.*r)+.08*sin(220.*r)+.07*cos(320.*r))*smoothstep(.0,.05,r)*(1.-smoothstep(.86,1.,r));
      d*=smoothstep(.01,.04,abs(r-.63));
      gl_FragColor=vec4(tint*.62+.14,d);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
      }),
    )
    bands.rotation.set(1.31, 0.13, -0.29, 'ZXY')
    sphere.rotation.z = -0.29
    this.add(sphere, bands)
  }
  update(chapter: number, t: number) {
    this.visible = chapter > 1
    this.clock.value = t
    if (chapter === 2) {
      this.position.set(-1870, 930, -4590)
      this.tint.value.set(0.66, 0.32, 1.5)
    } else if (chapter === 3) {
      this.position.set(-2810, 1420, -2950)
      this.tint.value.set(1.6, 0.48, 0.13)
    } else if (chapter === 4) {
      this.position.set(1550, 480, -4840)
      this.tint.value.set(0.14, 1.15, 0.96)
    }
  }
}
