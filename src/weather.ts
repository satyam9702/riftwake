import * as T from 'three'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'
import { density } from './materials.ts'

// The virtual camera mirrors the actual view across the apron. Surface data
// modulates that projection rather than drawing an upside-down copy of the ship.
export async function wetDeck(hdr: boolean, clock: T.IUniform<number>) {
  const loader = new T.TextureLoader()
  const [diffuse, normal, rough] = await Promise.all([
    loader.loadAsync('/deck-color.jpg'),
    loader.loadAsync('/deck-normal.jpg'),
    loader.loadAsync('/deck-rough.jpg'),
  ])
  diffuse.colorSpace = T.SRGBColorSpace
  for (const t of [diffuse, normal, rough]) {
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 4
  }
  const deck = new Reflector(new T.PlaneGeometry(110, 110), {
    clipBias: 0.002,
    multisample: 0,
    textureWidth: 512,
    textureHeight: 320,
    shader: {
      uniforms: {
        textureMatrix: { value: new T.Matrix4() },
        color: { value: null },
        tDiffuse: { value: null },
      },
      vertexShader: `uniform mat4 textureMatrix;varying vec4 mirror;varying vec3 world;
    void main(){
      mirror=textureMatrix*vec4(position,1.);
      world=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
      fragmentShader: `varying vec4 mirror;varying vec3 world;
    uniform sampler2D tDiffuse,albedo,normalTex,roughTex;
    uniform float clock;
    float hash(vec2 p){return fract(sin(dot(p,vec2(25.271,63.13)))*183.123);}
    void main(){
     vec2 uv=world.xz*.22;
     vec3 steel=texture2D(albedo,uv).rgb;
     vec2 bump=texture2D(normalTex,uv).rg-.5;
     float rough=texture2D(roughTex,uv).g;
     vec2 cell=world.xz*1.85;
     float seed=hash(floor(cell));
     float age=fract(seed+clock*1.88);
     vec2 d=fract(cell)-.5;
     float wave=(length(d)-.39*age)*81.;
     bump+=d*exp(-abs(wave)*.25)*sin(wave)*(1.-age);
     float wet=smoothstep(.15,.52,rough+.13*sin(world.z*.87+sin(world.x))+.08*cos(world.x*1.4));
     vec2 projected=mirror.xy/mirror.w+bump*vec2(.04,.085)*(.38+wet);
     vec3 ref=texture2D(tDiffuse,projected).rgb*.5;
     vec2 spread=vec2(0.,.001+wet*.005);
     ref+=.25*(texture2D(tDiffuse,projected+spread).rgb+texture2D(tDiffuse,projected-spread).rgb);
     float fresnel=pow(1.-abs(normalize(cameraPosition-world).y),3.);
     float occlusion=mix(.28,1.,smoothstep(.12,1.,length(world.xz*vec2(.14,.103))));
     vec3 c=steel*vec3(.075,.135,.2)+vec3(.009,.018,.03)+ref*(.27+.48*fresnel-.16*wet);
     gl_FragColor=vec4(c*occlusion,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`,
    },
  })
  if (!hdr) deck.getRenderTarget().texture.type = T.UnsignedByteType
  deck.rotation.x = -Math.PI / 2
  Object.assign((deck.material as T.ShaderMaterial).uniforms, {
    albedo: { value: diffuse },
    normalTex: { value: normal },
    roughTex: { value: rough },
    clock,
  })
  return deck
}

export function rain(clock: T.IUniform<number>) {
  const positions = []
  const seed = T.MathUtils.seededRandom
  seed(112)
  for (let i = 0; i < 6900; i++) {
    const x = seed() * 58 - 29,
      z = seed() * 58 - 29,
      y = seed() * 18
    positions.push(x, y, z, x, y, z)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  const lines = new T.LineSegments(
    geo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { clock },
      vertexShader: `uniform float clock;varying float power;
    void main(){
      vec3 p=position;
      float r=fract(p.z*13.181);
      float tail=mod(float(gl_VertexID),2.);
      p.y=mod(p.y-clock*(11.+r*4.),18.)+tail*(.25+.37*r);
      p.x+=.24*p.y+.17*sin(clock*2.+r);
      power=(1.-.95*tail)*(.06+.29*r)*(1.-smoothstep(12.,42.,length(cameraPosition-p)));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
      fragmentShader: `varying float power;
    void main(){gl_FragColor=vec4(.49,.75,1.,power);}`,
    }),
  )
  lines.frustumCulled = false
  return lines
}

// Integrate density along the segment where the view ray intersects a bank of
// mist. Sampling the actual cone gives a soft edge from any camera angle.
export function shafts(clock: T.IUniform<number>) {
  return new T.ShaderMaterial({
    uniforms: { clock, density: { value: density } },
    side: T.BackSide,
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    vertexShader: `varying vec3 eye,back;
   void main(){
     back=position;
     eye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
    fragmentShader: `uniform highp sampler3D density;uniform float clock;varying vec3 eye,back;
    void main(){
      vec3 dir=normalize(back-eye);
      vec3 entry=(-sign(dir)*.5-eye)/dir;
      float front=max(0.,max(entry.x,max(entry.y,entry.z)));
      float path=length(back-eye)-front;
      vec3 p=eye+dir*front;
      float sum=0.;
      for(int i=0;i<9;i++){
        vec3 q=p+dir*(float(i)+.5)*(path/9.);
        float h=.5-q.y;
        float beam=1.-smoothstep(.02,.064+h*.42,length(q.xz));
        float smoke=texture(density,q*.83+vec3(clock*.041,0.,clock*.016)).r;
        sum+=beam*smoke*(1.-h*.84);
      }
      gl_FragColor=vec4(.45,.74,1.,sum*path*.102);
    }`,
  })
}
