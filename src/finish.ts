import * as T from 'three'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'

// Reproject the current depth into the previous camera. The flight HUD is
// rendered separately and the chase camera's foreground fighter stays crisp.
export class Film extends ShaderPass {
  private previous = new T.Matrix4()
  private valid = false
  constructor() {
    super({
      uniforms: {
        tDiffuse: { value: null },
        depth: { value: null },
        reproject: { value: new T.Matrix4() },
        shutter: { value: 0 },
        boost: { value: 0 },
        pilot: { value: false },
      },
      vertexShader: `varying vec2 st;
     void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
   uniform sampler2D tDiffuse,depth;
   uniform mat4 reproject;
   uniform float shutter,boost;
   uniform bool pilot;
   varying vec2 st;
   void main(){
     vec3 hdr=texture2D(tDiffuse,st).rgb;
     vec2 offset=st-.5;
     if(shutter>0.){
       float z=texture2D(depth,st).r;
       vec4 old=reproject*vec4(st*2.-1.,z*2.-1.,1.);
       vec2 motion=(old.xy/max(.01,old.w)*.5-offset)*shutter;
       // Emphasize peripheral flow during a boost. Near geometry masks the streak.
       motion-=offset*boost*.04;
       if(pilot)motion*=smoothstep(.98,.991,z);
       float d=length(motion);
       if(d>.0008&&d<.24){
         motion*=min(1.,.026/d);
         for(int i=1;i<=5;i++)hdr+=texture2D(tDiffuse,st+motion*(float(i)/5.)).rgb;
         hdr/=6.;
       }
     }
     // Cool shadows, warm highlights and a subtle lens falloff in linear light.
     float l=dot(hdr,vec3(.2126,.7152,.0722));
     vec3 grade=mix(vec3(.93,1.025,1.105),vec3(1.06,1.,.954),smoothstep(.09,.94,l));
     hdr=mix(vec3(l),hdr,1.055)*grade;
     hdr*=1.04-.46*dot(offset,offset);
     gl_FragColor=vec4(max(hdr,vec3(0.)),1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`,
    })
    this.material.depthWrite = false
    this.material.depthTest = false
    this.needsSwap = false
  }
  reset() {
    this.valid = false
  }
  prepare(
    cam: T.PerspectiveCamera,
    depth: T.Texture,
    dt: number,
    velocity: number | undefined,
    enable: boolean,
  ) {
    const vp = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    const u = this.uniforms
    u.depth.value = depth
    u.reproject.value.copy(this.previous).multiply(vp.clone().invert())
    u.pilot.value = velocity !== undefined
    u.shutter.value = enable && this.valid && dt > 0 ? Math.min(0.72, 0.009 / dt) : 0
    u.boost.value = T.MathUtils.smoothstep(velocity ?? 0, 74, 144)
    this.previous.copy(vp)
    this.valid = true
  }
}
