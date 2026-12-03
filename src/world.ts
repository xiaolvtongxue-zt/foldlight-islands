import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Island, Level } from './types';

/** A hand-built coastal miniature. The navigation surface is owned by the game. */
export function createWorld(level: Level) {
  const group = new THREE.Group();
  group.name = 'Coastal architecture';
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  type Region={group:THREE.Group;batches:Map<THREE.Material,THREE.BufferGeometry[]>;hiddenUntil?:string};
  const regions:Region[]=[{group,batches}],islandRegions=new Map<Island,Region>();
  let owner=group,activeBatches=batches;
  const materials: THREE.Material[] = [];
  const buildings: {x:number;z:number;w:number;d:number}[] = [];
  const beacons:THREE.Group[]=[];
  const rotors:{group:THREE.Group;speed:number;phase:number}[]=[];
  const sluices:{water:THREE.Mesh;gate:THREE.Group;base:number;stream:THREE.Mesh;rotor:THREE.Group}[]=[];
  let lowWater=false;
  let lit=false;
  const mat = (color: string, roughness = 0.85, metalness = 0) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    materials.push(m); return m;
  };
  const palette = {
    wall: mat('#f2e6cf'), wallShade: mat('#d8c7ad'), trim: mat('#fff2d4'),
    stone: mat('#b6b49b'), stoneDark: mat('#879b91'), stoneLight: mat('#d2cdb0'),
    rock: mat('#769187'), rockDark: mat('#587e76'), rockPale: mat('#a0ac98'),
    roof: mat('#bb674a'), tile: mat('#d27b54'), tileLight: mat('#dd9062'),
    wood: mat('#725746'), woodLight: mat('#ae8962'), teal: mat('#33796d'),
    dark: mat('#25483e'), leaves: mat('#386d55'), leafLight: mat('#63855e'),
    leafGold: mat('#98a271'), brass: mat('#b99b58', 0.4, 0.65),
    glass: mat('#82c2b1', 0.25, 0.25), soil: mat('#77765b'),
    pink: mat('#d99486'), cream: mat('#f7d887'), white: mat('#eee8d2'),
  };
  palette.glass.transparent=true; palette.glass.opacity=.35; palette.glass.depthWrite=false;
  const lampMaterial=new THREE.MeshStandardMaterial({color:'#81765c',emissive:'#ffd67c',emissiveIntensity:.025,roughness:.4});
  materials.push(lampMaterial);
  const beaconMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
    uniforms:{uColor:{value:new THREE.Color('#f7d797')}},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 vUv;uniform vec3 uColor;void main(){float a=pow(vUv.y,1.3)*.075;gl_FragColor=vec4(uColor,a);}'
  });
  materials.push(beaconMaterial);
  const tmp = new THREE.Object3D();
  function add(g: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0,
    rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    tmp.position.set(x, y, z); tmp.rotation.set(rx, ry, rz); tmp.scale.set(sx, sy, sz); tmp.updateMatrix();
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    flat.applyMatrix4(tmp.matrix); flat.deleteAttribute('uv');
    const list = activeBatches.get(material) || []; list.push(flat); activeBatches.set(material, list);
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,m:THREE.Material,ry=0,rx=0,rz=0) {
    add(new THREE.BoxGeometry(w,h,d),m,x,y,z,rx,ry,rz);
  }
  function cyl(x:number,y:number,z:number,r:number,h:number,m:THREE.Material,rTop=r,sides=12) {
    add(new THREE.CylinderGeometry(rTop,r,h,sides),m,x,y,z);
  }
  function sphere(x:number,y:number,z:number,r:number,m:THREE.Material,sx=1,sy=1,sz=1) {
    add(new THREE.IcosahedronGeometry(r,1),m,x,y,z,0,0,0,sx,sy,sz);
  }
  function beam(a:THREE.Vector3,b:THREE.Vector3,r:number,m:THREE.Material,sides=8) {
    const delta=b.clone().sub(a), g=new THREE.CylinderGeometry(r,r,delta.length(),sides);
    const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());
    g.applyQuaternion(q); add(g,m,...a.clone().add(b).multiplyScalar(.5).toArray() as [number,number,number]);
  }
  function archShape(w:number,h:number) {
    const s=new THREE.Shape(); s.moveTo(-w/2,0); s.lineTo(w/2,0); s.lineTo(w/2,h-w/2);
    s.absarc(0,h-w/2,w/2,0,Math.PI,false); s.lineTo(-w/2,0); return s;
  }
  function arch(x:number,y:number,z:number,w:number,h:number,depth:number,m:THREE.Material) {
    add(new THREE.ExtrudeGeometry(archShape(w,h), {depth,bevelEnabled:false,curveSegments:10}),m,x,y,z-depth/2);
  }
  function pavingShape(w:number,d:number,cut=.35) {
    const s=new THREE.Shape(), a=w/2,b=d/2,c=Math.min(cut,a*.5,b*.5);
    s.moveTo(-a+c,-b); s.lineTo(a-c,-b); s.lineTo(a,-b+c); s.lineTo(a,b-c);
    s.lineTo(a-c,b); s.lineTo(-a+c,b); s.lineTo(-a,b-c); s.lineTo(-a,-b+c); s.closePath(); return s;
  }
  function slab(x:number,y:number,z:number,w:number,d:number,h:number,m:THREE.Material,cut=.35) {
    const g=new THREE.ExtrudeGeometry(pavingShape(w,d,cut),{depth:h,bevelEnabled:false});
    g.rotateX(-Math.PI/2); add(g,m,x,y-h,z);
  }
  // Low, faceted cliff rings taper into the sea; individual strata describe the geology.
  function cliff(island:Island,index:number) {
    const {x,y,z,w,d}=island;
    const points=24; const vertices:number[]=[];
    const rings=[{y:-1.65,s:0.76},{y:-1.1,s:1.04},{y:y-.52,s:1},{y:y-.19,s:.96}];
    for(let r=0;r<rings.length;r++) for(let j=0;j<points;j++) {
      const a=j/points*Math.PI*2;
      const q=1+Math.sin(j*7.1+index*3.7)*.035;
      // A superellipse retains usable terrace area while rounding its eroded corners.
      vertices.push(x+Math.sign(Math.cos(a))*Math.pow(Math.abs(Math.cos(a)),.52)*w*.52*rings[r].s*q,
        rings[r].y+(r===3?0:Math.sin(j*2.7+index)*.09),
        z+Math.sign(Math.sin(a))*Math.pow(Math.abs(Math.sin(a)),.52)*d*.52*rings[r].s*q);
    }
    for(let r=0;r<rings.length-1;r++) {
      const a:number[]=[];
      for(let j=0;j<points;j++) {
        const j2=(j+1)%points, i=r*points+j,k=r*points+j2,l=(r+1)*points+j,n=(r+1)*points+j2;
        for(const id of [i,l,k,k,l,n]) a.push(...vertices.slice(id*3,id*3+3));
      }
      const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(a,3));g.computeVertexNormals();
      add(g,r===0?palette.rockDark:r===1?palette.rock:palette.rockPale);
    }
    slab(x,y-.05,z,w,d,.23,palette.stoneLight,.48);
    slab(x,y-.24,z,w+.12,d+.12,.12,palette.stone,.46);
    // Courses around the seawall; each masonry joint is an actual short dark recess.
    for(let j=0;j<Math.floor(w/.55);j++) {
      const xx=x-w/2+.4+j*.55;
      box(xx,y-.36,z+d/2-.025,.025,.22,.025,palette.stoneDark);
      if(j%2===0) box(xx+.18,y-.58,z+d*.51,.43,.035,.05,palette.rockDark);
    }
    for(let j=0;j<Math.floor(d/.6);j++) box(x+w/2-.02,y-.35,z-d/2+.35+j*.6,.025,.21,.025,palette.stoneDark);
    // Small angular tide rocks, shallow enough to stay attached to the visible coast.
    for(let i=0;i<5;i++) {
      const a=i*1.31+index, xx=x+Math.cos(a)*(w*.53+.13),zz=z+Math.sin(a)*(d*.55+.1);
      sphere(xx,-1.24,zz,.32+(i%2)*.12,palette.rockPale,1.25,.7,.85);
    }
  }
  function outcrop(x:number,z:number,w:number,d:number,h:number,seed:number) {
    const count=9, positions:number[][]=[];
    const rings=[{y:-1.90,s:.70},{y:-1.36,s:1},{y:-1.52+h*.63,s:.64},{y:-1.52+h,s:.12}];
    for(let r=0;r<rings.length;r++) {
      const pts:number[]=[];
      for(let j=0;j<count;j++) {
        const a=j/count*Math.PI*2, q=1+Math.sin(j*3.4+seed)*.16;
        pts.push(x+Math.cos(a)*w*.5*rings[r].s*q+(r>1?w*.13:0),rings[r].y+(r>1?Math.sin(j*2.17+seed)*h*.12:0),z+Math.sin(a)*d*.5*rings[r].s*q);
      }
      positions.push(pts);
    }
    for(let r=0;r<rings.length-1;r++) {
      const v:number[]=[];
      for(let j=0;j<count;j++){const k=(j+1)%count;for(const [ring,index] of [[r,j],[r+1,j],[r,k],[r,k],[r+1,j],[r+1,k]])v.push(...positions[ring].slice(index*3,index*3+3));}
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();add(g,r===2?palette.rockPale:r===1?palette.rock:palette.rockDark);
    }
    const top:number[]=[];
    for(let j=1;j<count-1;j++)for(const k of [0,j+1,j])top.push(...positions[3].slice(k*3,k*3+3));
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(top,3));g.computeVertexNormals();add(g,palette.rockPale);
  }
  function flowerPot(x:number,y:number,z:number,scale=1) {
    cyl(x,y+.14*scale,z,.15*scale,.27*scale,palette.roof,.19*scale);
    cyl(x,y+.285*scale,z,.195*scale,.055*scale,palette.tile,.195*scale);
    cyl(x,y+.314*scale,z,.163*scale,.016*scale,palette.soil);
    for(let i=0;i<4;i++) {
      const a=i*2.4; sphere(x+Math.sin(a)*.1*scale,y+.38*scale,z+Math.cos(a)*.1*scale,.14*scale,palette.leaves,1,.6,1);
      sphere(x+Math.sin(a)*.1*scale,y+.46*scale,z+Math.cos(a)*.1*scale,.045*scale,i%2?palette.pink:palette.cream);
    }
  }
  function windowFront(x:number,y:number,z:number,w=.38,h=.58,shutters=true) {
    box(x,y,z,w+.13,h+.13,.07,palette.wallShade);
    box(x,y,z+.05,w,h,.035,palette.dark);
    box(x,y,z+.075,.035,h,.025,palette.woodLight);
    box(x,y-.02,z+.075,w,.035,.025,palette.woodLight);
    box(x,y-h/2-.055,z+.09,w+.22,.08,.2,palette.trim);
    box(x,y+h/2+.035,z+.06,w+.1,.055,.12,palette.trim);
    if(shutters) for(const sign of [-1,1]) {
      box(x+sign*(w*.72),y,z+.08,w*.35,h+.03,.06,palette.teal,sign*.16);
      for(let j=0;j<6;j++) box(x+sign*w*.72,y-h/2+.055+j*h/6,z+.122,w*.32,.018,.025,palette.leafLight);
    }
  }
  function roofTile(x:number,y:number,z:number,angle:number,length:number,light:boolean) {
    const g=new THREE.CylinderGeometry(.052,.058,length,6,1,true,0,Math.PI);
    g.rotateZ(Math.PI/2); // arch axis initially x; align along the roof slope next
    g.rotateY(Math.PI/2); g.rotateX(angle);
    add(g,light?palette.tileLight:palette.tile,x,y,z);
  }
  function house(x:number,y:number,z:number,w=1.9,d=1.5,h=1.6,variant=0) {
    buildings.push({x,z,w:w+.4,d:d+.4});
    slab(x,y+.10,z,w+.23,d+.24,.17,palette.stone,.12);
    box(x,y+h/2+.1,z,w,h,d,variant%2?palette.wallShade:palette.wall);
    box(x,y+.28,z+d/2+.02,w+.05,.18,.09,palette.stoneLight);
    box(x,y+h-.03,z,w+.13,.13,d+.13,palette.trim);
    // Corner quoins turn the wall's thickness into a readable construction detail.
    for(const sign of [-1,1]) for(let i=0;i<Math.floor(h/.28);i++)
      box(x+sign*(w/2-.055),y+.36+i*.27,z+d/2+.025,.2,.12,.07,palette.trim);
    const roofY=y+h+.1, rise=.62, half=d/2+.2, slant=Math.hypot(half,rise),angle=Math.atan2(rise,half);
    for(const s of [-1,1]) {
      box(x,roofY+rise/2,z+s*half/2,w+.42,.10,slant,palette.roof,0,s*angle);
      for(let c=0;c<Math.ceil((w+.38)/.14);c++) for(let r=0;r<4;r++) {
        const t=(r+.48)/4;
        roofTile(x-w/2-.14+c*.14,roofY+rise*(1-t)+.065,z+s*half*t,s*angle,slant/4+.045,(c+r+variant)%4===0);
      }
    }
    beam(new THREE.Vector3(x-w/2-.23,roofY+rise+.065,z),new THREE.Vector3(x+w/2+.23,roofY+rise+.065,z),.075,palette.tileLight);
    // Gable infill at both ends, avoiding a roof floating above a rectangular wall.
    const shape=new THREE.Shape();shape.moveTo(-d/2,0);shape.lineTo(d/2,0);shape.lineTo(0,rise-.05);shape.closePath();
    for(const s of [-1,1]) {
      const g=new THREE.ExtrudeGeometry(shape,{depth:.06,bevelEnabled:false});g.rotateY(Math.PI/2);
      add(g,palette.wall,x+s*(w/2-.03),roofY,z);
      box(x+s*(w/2+.035),y+h*.6,z,.045,.48,.33,palette.teal);
    }
    const doorX=x-w*.21;
    arch(doorX,y+.12,z+d/2+.035,.56,.99,.09,palette.wallShade);
    arch(doorX,y+.12,z+d/2+.089,.43,.9,.025,palette.teal);
    for(let i=0;i<4;i++) box(doorX-.16+i*.105,y+.43,z+d/2+.109,.012,.60,.012,palette.dark);
    sphere(doorX+.12,y+.54,z+d/2+.145,.028,palette.brass);
    box(doorX,y+.13,z+d/2+.2,.72,.12,.36,palette.stoneLight);
    windowFront(x+w*.27,y+h*.59,z+d/2+.035,.34,.5);
    if(h>1.9) windowFront(x-w*.2,y+h*.77,z+d/2+.035,.32,.45);
    box(x+w*.25,roofY+rise*.65,z-.18,.24,.65,.27,palette.wallShade);
    box(x+w*.25,roofY+rise*.65+.35,z-.18,.34,.09,.36,palette.trim);
    box(x+w*.25,roofY+rise*.65+.398,z-.18,.20,.012,.20,palette.dark);
    flowerPot(x+w/2+.12,y+.02,z+d/2+.1,.8);
    if(variant%2===0) {
      box(x-w*.18,y+.97,z+d/2+.3,.9,.06,.55,palette.teal,0,-.12);
      for(const s of [-1,1]) beam(new THREE.Vector3(x-w*.18+s*.4,y+.9,z+d/2+.49),new THREE.Vector3(x-w*.18+s*.4,y+.48,z+d/2+.1),.025,palette.wood);
    }
  }
  function cypress(x:number,y:number,z:number,height=2) {
    cyl(x,y+.55,z,.065,1.1,palette.wood,.045);
    const profile=[new THREE.Vector2(.04,0),new THREE.Vector2(.26,.18),new THREE.Vector2(.31,.5),new THREE.Vector2(.25,.85),new THREE.Vector2(.15,1.25),new THREE.Vector2(.015,1.65)];
    const g=new THREE.LatheGeometry(profile,9); add(g,palette.leaves,x,y+.3,z,0,x*.3,0,height/2,height/2,height/2);
    for(let i=0;i<5;i++) sphere(x+Math.sin(i*2.4)*.12,y+.55+i*.22*height/2,z+Math.cos(i*2.4)*.12,.17,palette.leafLight,.8,1.8,.8);
    cyl(x,y+.04,z,.33,.10,palette.stone);
  }
  function olive(x:number,y:number,z:number,s=1) {
    beam(new THREE.Vector3(x,y,z),new THREE.Vector3(x+.08*s,y+1.15*s,z),.075*s,palette.wood);
    for(let i=0;i<5;i++) {
      const a=i*2.4,xx=x+Math.cos(a)*.35*s,zz=z+Math.sin(a)*.32*s;
      beam(new THREE.Vector3(x,y+.65*s,z),new THREE.Vector3(xx,y+1.17*s,zz),.035*s,palette.wood);
      sphere(xx,y+1.23*s+Math.sin(i)*.1*s,zz,.43*s,i%2?palette.leafLight:palette.leafGold,1,.75,1);
    }
    cyl(x,y+.03,z,.5*s,.08,palette.soil);
    for(let i=0;i<9;i++) {const a=i/9*Math.PI*2;sphere(x+Math.cos(a)*.48*s,y+.07,z+Math.sin(a)*.48*s,.11*s,palette.stoneLight,1.4,.7,1);}
  }
  function lighthouse(x:number,y:number,z:number,s=1) {
    buildings.push({x,z,w:1.7*s,d:1.7*s});
    const p=(v:number)=>v*s;
    cyl(x,y+p(.12),z,p(.86),p(.24),palette.stone,p(.86),12);
    cyl(x,y+p(.31),z,p(.7),p(.14),palette.trim,p(.7),12);
    cyl(x,y+p(1.85),z,p(.62),p(3.0),palette.wall,p(.43),12);
    cyl(x,y+p(.55),z,p(.65),p(.28),palette.wallShade,p(.63),12);
    for(let i=0;i<3;i++) cyl(x,y+p(1+i*.78),z,p(.59-i*.05),p(.08),palette.trim,p(.59-i*.05),12);
    arch(x,y+p(.36),z+p(.601),p(.33),p(.75),p(.06),palette.teal);
    for(let i=0;i<2;i++) {
      arch(x,y+p(1.45+i*.83),z+p(.54-i*.055),p(.21),p(.43),p(.055),palette.wallShade);
      arch(x,y+p(1.48+i*.83),z+p(.571-i*.055),p(.13),p(.33),p(.022),palette.dark);
    }
    cyl(x,y+p(3.37),z,p(.75),p(.18),palette.trim,p(.75),12);
    cyl(x,y+p(3.49),z,p(.68),p(.09),palette.brass,p(.68),12);
    cyl(x,y+p(3.95),z,p(.35),p(.77),palette.glass,p(.35),12);
    cyl(x,y+p(3.66),z,p(.16),p(.22),palette.brass,p(.12),12);
    sphere(x,y+p(3.96),z,p(.17),lampMaterial,1,1.5,1);
    const beacon=new THREE.Group();beacon.position.set(x,y+p(3.96),z);beacon.visible=false;
    const cone=new THREE.Mesh(new THREE.CylinderGeometry(.035,1.2,6,24,1,true),beaconMaterial);
    cone.rotation.z=Math.PI/2;cone.position.x=3;beacon.add(cone);
    const light=new THREE.PointLight('#ffe3a3',2.5,4,2);beacon.add(light);beacons.push(beacon);owner.add(beacon);
    for(let i=0;i<8;i++) {
      const a=i/8*Math.PI*2;
      cyl(x+Math.cos(a)*p(.43),y+p(3.95),z+Math.sin(a)*p(.43),p(.026),p(.88),palette.brass,p(.026),6);
      cyl(x+Math.cos(a)*p(.68),y+p(3.71),z+Math.sin(a)*p(.68),p(.025),p(.39),palette.teal,p(.025),6);
    }
    for(const h of [3.56,3.9]) {const g=new THREE.TorusGeometry(p(.68),p(.025),5,24);g.rotateX(Math.PI/2);add(g,palette.teal,x,y+p(h),z);}
    cyl(x,y+p(4.40),z,p(.58),p(.12),palette.brass,p(.58),12);
    cyl(x,y+p(4.62),z,p(.66),p(.42),palette.teal,p(.05),12);
    cyl(x,y+p(4.97),z,p(.028),p(.33),palette.brass,p(.018),8);
    sphere(x,y+p(5.15),z,p(.065),palette.brass);
    // External stair and entrance landing are structural details, not navigation nodes.
    for(let i=0;i<3;i++) box(x,y+p(.04+i*.09),z+p(.92-i*.11),p(.48),p(.1+i*.09),p(.4),palette.stoneLight);
  }
  function railing(x:number,y:number,z:number,length:number,axis:'x'|'z'='x') {
    const start=new THREE.Vector3(x,y+.55,z),end=start.clone();end[axis]+=length;
    beam(start,end,.025,palette.teal,6);
    const n=Math.floor(Math.abs(length)/.48);
    for(let i=0;i<=n;i++) {const p=start.clone();p[axis]+=length*i/n;beam(p.clone().setY(y),p,.023,palette.teal,6);}
  }
  function boat(x:number,z:number,angle:number) {
    const hull=new THREE.Shape();hull.moveTo(0,-.95);hull.quadraticCurveTo(.50,-.58,.43,.60);hull.quadraticCurveTo(0,.88,-.43,.60);hull.quadraticCurveTo(-.50,-.58,0,-.95);
    const g=new THREE.ExtrudeGeometry(hull,{depth:.20,bevelEnabled:true,bevelThickness:.08,bevelSize:.06,bevelSegments:1});g.rotateX(-Math.PI/2);g.rotateY(angle);add(g,palette.roof,x,-1.26,z);
    const deck=new THREE.Shape();deck.moveTo(0,-.8);deck.quadraticCurveTo(.38,-.52,.33,.53);deck.quadraticCurveTo(0,.7,-.33,.53);deck.quadraticCurveTo(-.38,-.52,0,-.8);
    const dg=new THREE.ShapeGeometry(deck);dg.rotateX(-Math.PI/2);dg.rotateY(angle);add(dg,palette.woodLight,x,-1.02,z);
    for(let i=0;i<3;i++) {const dz=-.35+i*.38;box(x+Math.sin(angle)*dz,-.94,z+Math.cos(angle)*dz,.66,.06,.12,palette.wallShade,angle);}
    beam(new THREE.Vector3(x-.5,-.84,z-.12),new THREE.Vector3(x+.7,-.80,z+.6),.025,palette.woodLight);
  }
  function garden(x:number,y:number,z:number) {
    buildings.push({x,z,w:1.2,d:1.2});
    // An old circular well is visibly hollow, with the rope attached to its crossbeam.
    cyl(x,y+.18,z,.48,.36,palette.stone,.48,16);
    cyl(x,y+.37,z,.39,.018,palette.dark,.39,16);
    const g=new THREE.TorusGeometry(.45,.08,6,24);g.rotateX(Math.PI/2);add(g,palette.trim,x,y+.40,z);
    for(const s of [-1,1]) box(x+s*.42,y+.84,z,.075,1.1,.075,palette.wood);
    box(x,y+1.37,z,1.05,.08,.13,palette.woodLight);
    beam(new THREE.Vector3(x,y+1.35,z),new THREE.Vector3(x,y+.47,z),.012,palette.brass,5);
    flowerPot(x-.72,y,z+.12,.9);
  }
  function barrel(x:number,y:number,z:number,s=.6) {
    const profile=[new THREE.Vector2(.23,0),new THREE.Vector2(.27,.08),new THREE.Vector2(.30,.35),new THREE.Vector2(.27,.62),new THREE.Vector2(.23,.69)];
    add(new THREE.LatheGeometry(profile,12),palette.woodLight,x,y,z,0,0,0,s,s,s);
    for(const h of [.12,.53]) {const g=new THREE.TorusGeometry(.284*s,.018*s,4,12);g.rotateX(Math.PI/2);add(g,palette.dark,x,y+h*s,z);}
    cyl(x,y+.689*s,z,.23*s,.02,palette.wood,.23*s,12);
  }
  function market(x:number,y:number,z:number) {
    buildings.push({x,z,w:2.2,d:1.7});
    slab(x,y+.035,z,2.3,1.7,.12,palette.stoneLight,.12);
    for(const a of [-1,1])for(const b of [-1,1])box(x+a*.83,y+.77,z+b*.55,.065,1.5,.065,palette.wood);
    box(x,y+1.5,z,1.95,.075,1.35,palette.wood);
    // Striped awning: its sag and hem are geometrical, not a flat painted rectangle.
    for(let stripe=0;stripe<9;stripe++) {
      const v:number[]=[],left=x-.98+stripe*.218,right=left+.221;
      for(let k=0;k<6;k++) {
        const a=k/6,b=(k+1)/6;
        const zz1=z-.74+a*1.48,zz2=z-.74+b*1.48;
        const yy1=y+1.58+Math.sin(a*Math.PI)*.12,yy2=y+1.58+Math.sin(b*Math.PI)*.12;
        v.push(left,yy1,zz1,left,yy2,zz2,right,yy1,zz1,right,yy1,zz1,left,yy2,zz2,right,yy2,zz2);
      }
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();
      const material=stripe%2?palette.teal:palette.cream;add(g,material);
      box(left+.11,y+1.49,z+.74,.216,.18,.025,material);
    }
    box(x,y+.62,z+.27,1.8,.10,.62,palette.woodLight);
    for(const side of [-1,1])box(x+side*.68,y+.32,z+.27,.10,.60,.41,palette.wood);
    for(let basket=0;basket<3;basket++) {
      const bx=x-.55+basket*.55;
      box(bx,y+.74,z+.27,.46,.16,.4,palette.woodLight);
      box(bx,y+.83,z+.27,.38,.025,.32,palette.soil);
      for(let item=0;item<6;item++)sphere(bx-.12+(item%3)*.12,y+.87,z+.17+Math.floor(item/3)*.15,.068,basket===0?palette.cream:basket===1?palette.roof:palette.leafGold);
    }
    barrel(x+1.07,y,z+.35,.7);flowerPot(x-.96,y,z+.6,.9);
  }
  function pergola(x:number,y:number,z:number) {
    buildings.push({x,z,w:2.3,d:1.8});
    for(const a of [-1,1])for(const b of [-1,1]) {
      box(x+a*.91,y+.88,z+b*.63,.13,1.76,.13,palette.wallShade);
      box(x+a*.91,y+.12,z+b*.63,.25,.24,.25,palette.stoneLight);
      box(x+a*.91,y+1.71,z+b*.63,.22,.10,.22,palette.trim);
    }
    for(const a of [-1,1])box(x,y+1.83,z+a*.67,2.3,.13,.14,palette.wood);
    for(let i=0;i<8;i++)box(x-.98+i*.28,y+1.93,z,.09,.09,1.75,palette.woodLight);
    box(x,y+.42,z-.48,1.65,.09,.35,palette.woodLight);
    for(const s of [-1,1])box(x+s*.65,y+.23,z-.48,.12,.42,.3,palette.wood);
    for(let i=0;i<9;i++) {
      const xx=x-.9+i*.22;
      sphere(xx,y+1.99+Math.sin(i)*.04,z-.66,.24,i%2?palette.leafLight:palette.leaves,1.2,.35,1);
      if(i%2===0) {sphere(xx,y+1.78,z-.69,.08,palette.pink,.65,1.8,.65);}
    }
    flowerPot(x-1.05,y,z+.51,1.1);flowerPot(x+1.05,y,z+.51,1.1);
  }
  function mergeMoving(parts:THREE.BufferGeometry[],material:THREE.Material) {
    const flat=parts.map(g=>{const f=g.index?g.toNonIndexed():g;if(f!==g)g.dispose();f.deleteAttribute('uv');return f;});
    const geometry=mergeGeometries(flat,false)!;flat.forEach(g=>g.dispose());
    const mesh=new THREE.Mesh(geometry,material);mesh.castShadow=true;mesh.receiveShadow=true;return mesh;
  }
  function windmill(x:number,y:number,z:number) {
    buildings.push({x,z,w:2.6,d:1.9});
    cyl(x,y+.12,z,.76,.24,palette.stone,.76,12);
    cyl(x,y+1.34,z,.64,2.45,palette.wall,.42,12);
    cyl(x,y+2.59,z,.70,.62,palette.roof,.035,12);
    for(let i=0;i<3;i++)cyl(x,y+.38+i*.72,z,.63-i*.065,.07,palette.trim,.63-i*.065,12);
    arch(x,y+.16,z+.625,.34,.72,.055,palette.teal);
    const rotor=new THREE.Group();rotor.position.set(x,y+1.95,z+.70);
    const spars:THREE.BufferGeometry[]=[],sails:THREE.BufferGeometry[]=[];
    for(let i=0;i<4;i++) {
      const a=i*Math.PI/2;
      const spar=new THREE.BoxGeometry(.065,2.44,.065);spar.rotateZ(a);spars.push(spar);
      const sail=new THREE.BoxGeometry(.34,.82,.025);sail.translate(.17,.70,.035);sail.rotateZ(a);sails.push(sail);
      for(let r=0;r<4;r++){const rib=new THREE.BoxGeometry(.38,.024,.03);rib.translate(.17,.37+r*.22,.06);rib.rotateZ(a);spars.push(rib);}
    }
    rotor.add(mergeMoving(spars,palette.wood),mergeMoving(sails,palette.cream));
    const hub=new THREE.Mesh(new THREE.CylinderGeometry(.12,.12,.26,12),palette.brass);hub.rotation.x=Math.PI/2;rotor.add(hub);
    owner.add(rotor);rotors.push({group:rotor,speed:.14,phase:.25});
    barrel(x+.7,y,z+.2,.7);
  }
  function waterworks(x:number,y:number,z:number) {
    buildings.push({x,z,w:2.7,d:1.9});
    // Raised masonry sluice, a bounded visible water channel, and a driven paddle wheel.
    for(const s of [-1,1])box(x,y+.64,z+s*.35,2.6,.36,.18,palette.stoneLight);
    box(x,y+.42,z,2.6,.10,.62,palette.stone);
    const channel=new THREE.Mesh(new THREE.BoxGeometry(2.48,.018,.5),palette.glass);channel.position.set(x,y+.73,z);owner.add(channel);
    for(const s of [-1,1])for(const a of [-1,1])box(x+s*.95,y+.3,z+a*.25,.22,.60,.20,palette.wallShade);
    const rotor=new THREE.Group();rotor.position.set(x,y+.67,z+.69);
    const frames:THREE.BufferGeometry[]=[],paddles:THREE.BufferGeometry[]=[];
    for(const depth of [-.13,.13]){const rim=new THREE.TorusGeometry(.6,.042,5,24);rim.translate(0,0,depth);frames.push(rim);}
    for(let i=0;i<10;i++) {
      const a=i/10*Math.PI*2;
      const spoke=new THREE.BoxGeometry(.045,1.2,.045);spoke.rotateZ(a);frames.push(spoke);
      const paddle=new THREE.BoxGeometry(.25,.055,.40);paddle.translate(0,.59,0);paddle.rotateZ(a);paddles.push(paddle);
    }
    rotor.add(mergeMoving(frames,palette.wood),mergeMoving(paddles,palette.woodLight));owner.add(rotor);rotors.push({group:rotor,speed:-.24,phase:0});
    beam(new THREE.Vector3(x,y+.67,z+.1),new THREE.Vector3(x,y+.67,z+1.05),.075,palette.brass);
    for(const s of [-1,1])box(x+s*.76,y+.4,z+.73,.13,.8,.16,palette.stoneLight);
    // The wheel meets a short authored falling sheet, an illustration rather than fluid simulation.
    const stream=new THREE.Mesh(new THREE.BoxGeometry(.10,.59,.40),palette.glass);stream.position.set(x+.63,y+.36,z+.59);owner.add(stream);
    const gate=new THREE.Group();gate.position.set(x+.86,y+.66,z);
    const door=new THREE.Mesh(new THREE.BoxGeometry(.075,.46,.59),palette.teal);door.position.y=-.07;door.castShadow=true;gate.add(door);
    for(const dz of [-.23,.23]){const strap=new THREE.Mesh(new THREE.BoxGeometry(.09,.47,.025),palette.brass);strap.position.set(0,-.07,dz);gate.add(strap);}
    const spindle=new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,.48,6),palette.brass);spindle.position.y=.37;gate.add(spindle);owner.add(gate);
    for(const dz of [-.36,.36])box(x+.86,y+.94,z+dz,.10,.55,.09,palette.wood);
    box(x+.86,y+1.23,z,.13,.10,.86,palette.woodLight);
    sluices.push({water:channel,gate,base:y,stream,rotor});
  }
  function armillary(x:number,y:number,z:number) {
    buildings.push({x,z,w:2.2,d:2.0});
    cyl(x,y+.12,z,1.0,.24,palette.stoneLight,1.0,16);
    cyl(x,y+.46,z,.27,.55,palette.wall,.22,8);
    cyl(x,y+.76,z,.4,.12,palette.trim,.4,12);
    for(const [rx,ry,rz] of [[Math.PI/2,0,0],[.3,0,.6],[0,.8,-.3]])add(new THREE.TorusGeometry(.60,.026,6,48),palette.brass,x,y+1.35,z,rx,ry,rz);
    sphere(x,y+1.35,z,.13,palette.cream);
    beam(new THREE.Vector3(x-.25,y+.80,z),new THREE.Vector3(x+.25,y+1.92,z),.026,palette.teal);
    for(let i=0;i<12;i++){const a=i/12*Math.PI*2;box(x+Math.cos(a)*.87,y+.248,z+Math.sin(a)*.87,.10,.018,.024,palette.brass,-a);}
    for(const s of [-1,1])flowerPot(x+s*.94,y,z+.4,.8);
  }
  function stoneArch(x:number,y:number,z:number) {
    buildings.push({x,z,w:2.0,d:1.0});
    for(const s of [-1,1]) {
      box(x+s*.71,y+.54,z,.31,1.08,.40,palette.wallShade);
      box(x+s*.71,y+.09,z,.49,.18,.57,palette.stoneLight);
      box(x+s*.71,y+1.08,z,.39,.13,.48,palette.trim);
    }
    const shape=new THREE.Shape();const outer=.88,inner=.56;
    shape.absarc(0,0,outer,0,Math.PI,false);shape.lineTo(-inner,0);shape.absarc(0,0,inner,Math.PI,0,true);shape.closePath();
    add(new THREE.ExtrudeGeometry(shape,{depth:.4,bevelEnabled:true,bevelThickness:.018,bevelSize:.018,bevelSegments:1,curveSegments:16}),palette.wall,x,y+1.08,z-.2);
    for(let i=1;i<10;i++){const a=i/10*Math.PI;beam(new THREE.Vector3(x+Math.cos(a)*.58,y+1.08+Math.sin(a)*.58,z+.222),new THREE.Vector3(x+Math.cos(a)*.86,y+1.08+Math.sin(a)*.86,z+.222),.009,palette.stone);}
    box(x,y+1.86,z+.025,.19,.28,.46,palette.trim);
    for(const s of [-1,1])cypress(x+s*1.1,y,z-.18,1.5);
  }
  function archive(x:number,y:number,z:number) {
    buildings.push({x,z,w:3.15,d:2.15});
    slab(x,y+.12,z,3.15,2.1,.24,palette.stoneLight,.14);
    box(x,y+1.04,z,2.8,1.85,1.65,palette.wall);
    box(x,y+1.96,z,3.04,.16,1.9,palette.trim);
    arch(x,y+.15,z+.87,.76,1.36,.09,palette.wallShade);
    arch(x,y+.17,z+.926,.58,1.23,.03,palette.teal);
    box(x,y+.2,z+1.04,.91,.15,.42,palette.stoneLight);
    for(const a of [-1.23,-.47,.47,1.23]) {
      cyl(x+a,y+.96,z+.89,.055,1.48,palette.stoneLight,.055,10);
      box(x+a,y+.26,z+.89,.18,.15,.19,palette.trim);
      box(x+a,y+1.72,z+.89,.19,.14,.20,palette.trim);
    }
    for(const side of [-1,1]) {
      windowFront(x+side*.86,y+1.1,z+.85,.43,.70,false);
      for(let i=0;i<5;i++) {
        const bh=.14+(i%3)*.035,bx=x+side*.86-.15+i*.075;
        box(bx,y+.90+bh*.5,z+.92,.055,bh,.08,[palette.teal,palette.roof,palette.cream][i%3]);
        box(bx,y+.92,z+.965,.05,.012,.012,palette.brass);
      }
    }
    const pediment=new THREE.Shape();pediment.moveTo(-1.56,0);pediment.lineTo(1.56,0);pediment.lineTo(0,.53);pediment.closePath();
    add(new THREE.ExtrudeGeometry(pediment,{depth:.14,bevelEnabled:false}),palette.wallShade,x,y+2.02,z+.80);
    for(const sign of [-1,1])beam(new THREE.Vector3(x,y+2.58,z+.92),new THREE.Vector3(x+sign*1.62,y+2.02,z+.92),.055,palette.trim);
    box(x,y+2.04,z-.04,2.98,.13,1.75,palette.roof);
    // An open-book crest distinguishes the civic archive from the houses.
    for(const side of [-1,1])box(x+side*.095,y+2.21,z+.975,.18,.15,.035,palette.brass,0,0,side*.1);
    box(x,y+2.21,z+.998,.015,.17,.015,palette.wood);
    for(const side of [-1,1])flowerPot(x+side*1.39,y+.12,z+.94,.8);
  }
  function greenhouse(x:number,y:number,z:number) {
    buildings.push({x,z,w:2.7,d:2.1});
    slab(x,y+.08,z,2.7,2.1,.16,palette.stoneLight,.15);
    for(const side of [-1,1])box(x+side*1.12,y+.37,z,.12,.58,1.84,palette.wallShade);
    for(const side of [-1,1]) {
      box(x+side*1.1,y+.72,z,.035,.48,1.8,palette.glass);
      for(let bay=0;bay<5;bay++)box(x+side*1.12,y+.72,z-.9+bay*.45,.045,.55,.045,palette.teal);
      box(x+side*1.12,y+.99,z,.055,.055,1.96,palette.teal);
      box(x+side*.71,y+.30,z,.47,.36,1.5,palette.woodLight);
      box(x+side*.71,y+.49,z,.39,.025,1.42,palette.soil);
      for(let row=0;row<4;row++) {
        const pz=z-.56+row*.37;
        sphere(x+side*.71,y+.61,pz,.15,palette.leafLight,1,.65,1);
        if(row%2===0)sphere(x+side*.71,y+.74,pz,.055,palette.pink);
      }
    }
    for(let bay=0;bay<5;bay++) {
      const zz=z-.91+bay*.455;
      for(let arc=0;arc<12;arc++) {
        const a=arc/12*Math.PI,b=(arc+1)/12*Math.PI;
        beam(new THREE.Vector3(x+Math.cos(a)*1.12,y+.99+Math.sin(a)*.77,zz),new THREE.Vector3(x+Math.cos(b)*1.12,y+.99+Math.sin(b)*.77,zz),.024,palette.teal,6);
      }
    }
    for(let arc=0;arc<12;arc++) {
      const a=arc/12*Math.PI,b=(arc+1)/12*Math.PI,v:number[]=[];
      const A=[x+Math.cos(a)*1.12,y+.99+Math.sin(a)*.77,z-.9],B=[x+Math.cos(b)*1.12,y+.99+Math.sin(b)*.77,z-.9],C=[...A.slice(0,2),z+.9],D=[...B.slice(0,2),z+.9];
      for(const p of [A,B,C,B,D,C])v.push(...p);
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();add(g,palette.glass);
    }
    box(x,y+1.76,z,.06,.06,2.05,palette.teal);
    for(const side of [-1,1])box(x+side*.29,y+.58,z+.95,.055,1.05,.055,palette.teal);
    box(x,y+1.1,z+.95,.63,.055,.06,palette.teal);
    box(x,y+.61,z+.95,.51,.94,.025,palette.glass);
    box(x,y+.61,z+.975,.025,.94,.025,palette.teal);
    sphere(x+.11,y+.60,z+1.005,.025,palette.brass);
    flowerPot(x+1.20,y+.08,z+.92,.8);
  }
  function observatory(x:number,y:number,z:number) {
    buildings.push({x,z,w:2.75,d:2.45});
    cyl(x,y+.12,z,1.16,.24,palette.stoneLight,1.16,20);
    cyl(x,y+.87,z,.95,1.35,palette.wall,.95,20);
    cyl(x,y+1.57,z,1.03,.16,palette.trim,1.03,20);
    const dome=new THREE.SphereGeometry(1.04,24,12,0,Math.PI*2,0,Math.PI/2);add(dome,palette.teal,x,y+1.65,z,0,0,0,1,.73,1);
    for(let i=0;i<8;i++) {
      const a=i/8*Math.PI*2;
      const points:THREE.Vector3[]=[];
      for(let k=0;k<13;k++){const t=k/12*Math.PI/2;points.push(new THREE.Vector3(x+Math.cos(a)*Math.sin(t)*1.055,y+1.65+Math.cos(t)*.77,z+Math.sin(a)*Math.sin(t)*1.055));}
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),14,.015,4,false),palette.brass);
    }
    arch(x,y+.19,z+.96,.51,1.06,.06,palette.wallShade);arch(x,y+.2,z+1.00,.36,.91,.025,palette.dark);
    for(const s of [-1,1])arch(x+s*.63,y+.82,z+.73,.21,.41,.06,palette.teal);
    // A mounted telescope emerges from a real dark shutter opening in the dome.
    box(x+.18,y+1.88,z+.74,.47,.48,.075,palette.dark,-.35);
    beam(new THREE.Vector3(x+.18,y+1.81,z+.68),new THREE.Vector3(x+.18,y+2.28,z+1.43),.12,palette.brass,14);
    const lens=new THREE.CylinderGeometry(.14,.14,.08,16);lens.rotateX(Math.PI/2-.56);add(lens,palette.dark,x+.18,y+2.30,z+1.47);
    const glass=new THREE.CylinderGeometry(.11,.11,.012,16);glass.rotateX(Math.PI/2-.56);add(glass,palette.glass,x+.18,y+2.325,z+1.51);
    for(const s of [-1,1])cyl(x+s*.87,y+.28,z+.78,.11,.30,palette.stoneLight,.09,8);
  }
  function mirrorCourt(x:number,y:number,z:number) {
    buildings.push({x,z,w:2.8,d:2.3});
    slab(x,y+.07,z,2.8,2.3,.14,palette.stoneLight,.35);
    const basin=new THREE.TorusGeometry(.76,.10,6,28);basin.rotateX(Math.PI/2);add(basin,palette.trim,x,y+.15,z);
    cyl(x,y+.11,z,.69,.05,palette.glass,.69,28);
    for(let i=0;i<3;i++) {
      const a=-Math.PI*.12+i*Math.PI*.43,xx=x+Math.cos(a)*.96,zz=z+Math.sin(a)*.73-.25;
      const rotation=Math.PI/2-a;
      cyl(xx,y+.34,zz,.12,.54,palette.wallShade,.09,8);
      box(xx,y+.87,zz,.49,.66,.055,palette.brass,rotation);
      box(xx+Math.sin(rotation)*.043,y+.87,zz+Math.cos(rotation)*.043,.41,.57,.025,palette.glass,rotation);
      sphere(xx,y+1.24,zz,.045,palette.brass);
    }
    for(const s of [-1,1])flowerPot(x+s*1.16,y+.07,z+.8,.9);
  }
  function shipyard(x:number,y:number,z:number) {
    buildings.push({x,z,w:2.9,d:2.3});
    slab(x,y+.06,z,2.9,2.3,.12,palette.stone,.14);
    for(let i=0;i<12;i++)box(x-1.30+i*.235,y+.095,z,.22,.055,2.0,palette.woodLight);
    // Skeleton of a repaired skiff on two trestles: keel, ribs, gunwales and a workbench.
    beam(new THREE.Vector3(x-.9,y+.58,z),new THREE.Vector3(x+.9,y+.58,z),.045,palette.wood);
    for(let i=0;i<7;i++) {
      const xx=x-.84+i*.28,spread=.36*Math.sin((i+1)/8*Math.PI);
      for(const side of [-1,1])beam(new THREE.Vector3(xx,y+.57,z),new THREE.Vector3(xx,y+.87,z+side*spread),.027,palette.woodLight);
    }
    for(const side of [-1,1]) {
      const rim:THREE.Vector3[]=[];
      for(let i=0;i<7;i++)rim.push(new THREE.Vector3(x-.84+i*.28,y+.87,z+side*.36*Math.sin((i+1)/8*Math.PI)));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim),24,.032,6,false),palette.wood);
    }
    for(const side of [-1,1])for(const s of [-1,1])beam(new THREE.Vector3(x+side*.54,y+.13,z+s*.33),new THREE.Vector3(x+side*.54,y+.60,z),.035,palette.wood);
    box(x,y+.74,z-.78,1.65,.09,.33,palette.woodLight);
    for(const side of [-1,1])box(x+side*.6,y+.41,z-.78,.10,.65,.26,palette.wood);
    box(x-.3,y+.82,z-.78,.26,.07,.17,palette.teal);
    beam(new THREE.Vector3(x+.2,y+.81,z-.8),new THREE.Vector3(x+.6,y+.81,z-.7),.025,palette.brass);
    box(x+1.19,y+1.02,z-.82,.14,1.86,.14,palette.wood);
    box(x+.65,y+1.95,z-.82,1.22,.12,.14,palette.wood);
    beam(new THREE.Vector3(x+.25,y+1.92,z-.82),new THREE.Vector3(x+.25,y+.99,z-.82),.014,palette.brass);
    add(new THREE.TorusGeometry(.07,.015,5,14,Math.PI*1.5),palette.brass,x+.25,y+.94,z-.82);
    barrel(x-1.16,y+.13,z+.66,.7);
  }
  function streetDetail(theme:string,x:number,y:number,z:number,variant:number) {
    if(theme==='harbor') {
      if(variant%2===0) {
        // Cast postbox: hood, recessed slot, collection door, and raised postal diamond.
        cyl(x,y+.07,z,.21,.14,palette.stoneLight,.19,8);
        box(x,y+.50,z,.34,.73,.30,palette.teal);
        box(x,y+.88,z,.43,.085,.38,palette.trim);
        box(x,y+.70,z+.158,.25,.045,.018,palette.dark);
        box(x,y+.37,z+.16,.25,.30,.026,palette.woodLight);
        add(new THREE.OctahedronGeometry(.047),palette.brass,x,y+.55,z+.19,0,0,Math.PI/4);
        sphere(x+.074,y+.37,z+.18,.018,palette.brass);
      }else {
        // Drying net hangs from a supported frame; strands sag toward the center.
        for(const s of [-1,1])cyl(x+s*.40,y+.66,z,.03,1.32,palette.wood,.03,8);
        beam(new THREE.Vector3(x-.46,y+1.31,z),new THREE.Vector3(x+.46,y+1.31,z),.028,palette.woodLight);
        for(let col=0;col<7;col++){const xx=x-.36+col*.12;beam(new THREE.Vector3(xx,y+1.27,z),new THREE.Vector3(xx,y+.37-Math.sin(col/6*Math.PI)*.11,z+.04),.007,palette.woodLight,5);}
        for(let row=0;row<6;row++)for(let col=0;col<6;col++) {
          const h=y+.42+row*.14;
          beam(new THREE.Vector3(x-.36+col*.12,h-Math.sin(col/6*Math.PI)*.10,z+.04),new THREE.Vector3(x-.36+(col+1)*.12,h-Math.sin((col+1)/6*Math.PI)*.10,z+.04),.006,palette.woodLight,5);
        }
        barrel(x-.28,y,z+.27,.45);
      }
    }else if(theme==='garden') {
      for(const s of [-1,1])box(x+s*.35,y+.17,z,.12,.33,1.03,palette.wallShade);
      box(x,y+.08,z,.76,.13,1.03,palette.stone);
      box(x,y+.17,z,.58,.016,.91,palette.glass);
      for(let i=0;i<3;i++) {
        const zz=z-.30+i*.30;
        cyl(x+.24,y+.31,zz,.13,.22,palette.roof,.16,9);
        sphere(x+.24,y+.5,zz,.18,i%2?palette.leaves:palette.leafLight,1,.65,1);
        sphere(x+.24,y+.61,zz,.055,palette.pink);
      }
      beam(new THREE.Vector3(x-.3,y+.12,z-.4),new THREE.Vector3(x-.3,y+1.05,z-.4),.022,palette.wood,6);
      beam(new THREE.Vector3(x-.3,y+1.05,z-.4),new THREE.Vector3(x-.3,y+1.05,z+.4),.022,palette.wood,6);
      for(let i=0;i<4;i++)sphere(x-.3,y+.94,z-.3+i*.2,.12,palette.leafLight,.7,.8,1.2);
    }else if(theme==='ridge') {
      cyl(x,y+.10,z,.25,.2,palette.stoneLight,.18,7);
      if(variant%2===0) {
        cyl(x,y+.88,z,.025,1.55,palette.brass,.022,7);
        const flag=new THREE.Shape();flag.moveTo(0,0);flag.lineTo(.47,-.04);flag.lineTo(.30,-.19);flag.lineTo(.45,-.35);flag.lineTo(0,-.30);flag.closePath();
        add(new THREE.ExtrudeGeometry(flag,{depth:.012,bevelEnabled:false}),palette.roof,x,y+1.59,z);
        sphere(x,y+1.69,z,.04,palette.brass);
        for(const s of [-1,1])beam(new THREE.Vector3(x,y+.7,z),new THREE.Vector3(x+s*.31,y+.12,z),.009,palette.woodLight,5);
      }else {
        const shape=new THREE.Shape();shape.moveTo(-.22,0);shape.lineTo(.23,0);shape.lineTo(.18,.7);shape.lineTo(-.08,.87);shape.lineTo(-.23,.62);shape.closePath();
        add(new THREE.ExtrudeGeometry(shape,{depth:.12,bevelEnabled:true,bevelSize:.015,bevelThickness:.015,bevelSegments:1}),palette.wallShade,x,y+.17,z-.06);
        for(let i=0;i<3;i++)box(x-.015,y+.46+i*.09,z+.082,.19-i*.02,.013,.012,palette.brass);
      }
    }else if(theme==='sluice') {
      cyl(x,y+.07,z,.28,.14,palette.stoneLight,.26,8);
      cyl(x,y+.40,z,.16,.55,palette.teal,.16,12);
      cyl(x,y+.68,z,.20,.065,palette.brass,.20,12);
      beam(new THREE.Vector3(x,y+.73,z),new THREE.Vector3(x+.32,y+.73,z),.05,palette.brass);
      beam(new THREE.Vector3(x+.32,y+.73,z),new THREE.Vector3(x+.32,y+.43,z),.05,palette.brass);
      const gauge=new THREE.CylinderGeometry(.105,.105,.055,16);gauge.rotateX(Math.PI/2);add(gauge,palette.brass,x,y+.5,z+.18);
      const face=new THREE.CircleGeometry(.085,16);add(face,palette.cream,x,y+.5,z+.21);
      box(x+.025,y+.52,z+.218,.012,.08,.01,palette.dark,0,0,-.6);
      add(new THREE.TorusGeometry(.12,.018,6,18),palette.roof,x-.22,y+.74,z,Math.PI/2);
    }else if(theme==='observatory'||theme==='mirror') {
      cyl(x,y+.13,z,.43,.26,palette.stoneLight,.38,16);
      const ring=new THREE.TorusGeometry(.29,.012,5,30);ring.rotateX(Math.PI/2);add(ring,palette.brass,x,y+.267,z);
      const stars=[[-.18,-.11],[.06,-.19],[.20,.03],[-.05,.16]];
      for(let i=0;i<stars.length;i++) {
        const [a,b]=stars[i];sphere(x+a,y+.28,z+b,.025,palette.brass);
        if(i){const [c,d]=stars[i-1];beam(new THREE.Vector3(x+a,y+.278,z+b),new THREE.Vector3(x+c,y+.278,z+d),.006,palette.brass,5);}
      }
      if(variant%2===1) {
        beam(new THREE.Vector3(x,y+.28,z),new THREE.Vector3(x,y+.78,z),.028,palette.teal);
        add(new THREE.TorusGeometry(.19,.014,5,24),palette.brass,x,y+.78,z,.4,.6,.3);
        sphere(x,y+.78,z,.055,palette.cream);
      }
    }else if(theme==='archive') {
      if(variant%2===0) {
        box(x,y+.53,z,.74,1.06,.21,palette.wood);
        for(const yy of [.13,.44,.75,1.05])box(x,y+yy,z+.02,.80,.045,.32,palette.woodLight);
        for(let row=0;row<3;row++)for(let j=0;j<7;j++) {
          const h=.16+(j%3)*.04,bx=x-.28+j*.09;
          box(bx,y+.18+row*.31+h/2,z+.12,.06,h,.11,[palette.roof,palette.teal,palette.cream,palette.wallShade][(j+row)%4]);
          box(bx,y+.21+row*.31,z+.181,.05,.009,.006,palette.brass);
        }
      }else {
        box(x,y+.53,z,.68,.07,.65,palette.woodLight);
        for(const s of [-1,1])box(x+s*.23,y+.27,z,.07,.51,.44,palette.wood);
        for(const s of [-1,1])box(x+s*.12,y+.59,z,.23,.028,.30,palette.cream,0,0,s*.08);
        box(x,y+.61,z,.02,.018,.31,palette.roof);
        cyl(x+.24,y+.65,z-.19,.04,.16,palette.brass,.03,8);
      }
      for(const s of [-1,1])box(x+s*.42,y+.045,z,.018,.025,1.13,palette.brass);
    }else if(theme==='finale') {
      cyl(x,y+.08,z,.34,.16,palette.stoneLight,.30,12);
      cyl(x,y+.51,z,.14,.74,palette.wall,.11,8);
      cyl(x,y+.92,z,.19,.09,palette.trim,.19,8);
      add(new THREE.TorusGeometry(.22,.025,6,24),palette.brass,x,y+1.17,z);
      add(new THREE.OctahedronGeometry(.09),palette.cream,x,y+1.17,z,0,0,0,1,1.4,1);
      for(let i=0;i<3;i++)box(x,y+.41+i*.1,z+.145,.10,.012,.01,palette.brass);
    }else {
      // Cargo hatch, corner-bound crate and coiled rope at the shipbuilding islands.
      box(x,y+.13,z,.64,.26,.61,palette.woodLight);
      for(const s of [-1,1])box(x+s*.27,y+.15,z,.045,.29,.64,palette.wood);
      for(let i=0;i<5;i++)box(x-.25+i*.125,y+.278,z,.035,.025,.60,palette.wood);
      for(let i=0;i<3;i++){const rope=new THREE.TorusGeometry(.13+i*.015,.014,5,20);rope.rotateX(Math.PI/2);add(rope,palette.cream,x+.03,y+.31+i*.025,z);}
    }
  }
  function ringBeacon(x:number,y:number,z:number) {
    buildings.push({x,z,w:3.0,d:2.7});
    cyl(x,y+.12,z,1.22,.24,palette.stoneLight,1.22,24);
    cyl(x,y+.28,z,.93,.12,palette.trim,.93,24);
    for(let i=0;i<8;i++) {
      const a=i/8*Math.PI*2;
      cyl(x+Math.cos(a)*.91,y+.86,z+Math.sin(a)*.91,.055,1.12,palette.wallShade,.043,8);
      cyl(x+Math.cos(a)*.91,y+1.44,z+Math.sin(a)*.91,.10,.07,palette.trim,.10,8);
      add(new THREE.OctahedronGeometry(.065),palette.brass,x+Math.cos(a)*.91,y+1.55,z+Math.sin(a)*.91);
    }
    for(const h of [.38,1.46]) {const ring=new THREE.TorusGeometry(.91,.035,6,48);ring.rotateX(Math.PI/2);add(ring,palette.brass,x,y+h,z);}
    cyl(x,y+.98,z,.21,1.35,palette.wall,.15,10);
    cyl(x,y+1.69,z,.31,.12,palette.brass,.31,12);
    add(new THREE.OctahedronGeometry(.23),lampMaterial,x,y+2.03,z,0,0,0,1,1.5,1);
    for(const tilt of [-.55,.55])add(new THREE.TorusGeometry(.41,.025,6,32),palette.brass,x,y+2.03,z,0,tilt,tilt);
    cyl(x,y+2.43,z,.035,.13,palette.brass,.015,8);
    for(let i=0;i<6;i++) {
      const a=i/6*Math.PI*2;
      box(x+Math.cos(a)*1.02,y+.247,z+Math.sin(a)*1.02,.13,.018,.055,palette.teal,-a);
    }
  }
  const safe=(x:number,z:number,r=1.15) => level.nodes.every(n=>Math.hypot(n.x-x,n.z-z)>r);
  const clearOfBuildings=(x:number,z:number,pad=.8)=>buildings.every(b=>Math.abs(x-b.x)>b.w/2+pad||Math.abs(z-b.z)>b.d/2+pad);
  const clearLandmarkFootprint=(x:number,z:number)=>level.nodes.every(n=>Math.abs(n.x-x)>2.05||Math.abs(n.z-z)>1.75);
  function findLandmarkTerrace(island:Island,index:number) {
    const {x,z,w,d}=island,side=index%2===0?-1:1;
    const candidates:{x:number;z:number}[]=[];
    for(const dz of [-d*.19,d*.21,0,-d*.38,d*.38])for(const s of [side,-side])candidates.push({x:x+s*(w/2+1.4),z:z+dz});
    for(const dz of [-d/2-1.15,d/2+1.15,-d/2-2,d/2+2])for(const dx of [0,-w*.6,w*.6,-w,w])candidates.push({x:x+dx,z:z+dz});
    // Never use an unchecked fallback beside an entrance: expanding sites remain navigation-aware.
    for(let ring=1;ring<=4;ring++)for(const s of [-1,1])for(const dx of [0,-3,3,-6,6])candidates.push({x:x+dx,z:z+s*(d/2+2+ring*1.5)});
    return candidates.find(p=>clearLandmarkFootprint(p.x,p.z)&&clearOfBuildings(p.x,p.z,1.7));
  }
  const biomeOrdinals=new Map<string,number>();
  level.islands.forEach((island,i)=>{
    const hiddenUntil=(island as Island&{hiddenUntil?:string}).hiddenUntil;
    if(hiddenUntil){
      const hiddenGroup=new THREE.Group();hiddenGroup.name=`Hidden region: ${island.name||hiddenUntil}`;hiddenGroup.userData.hiddenUntil=hiddenUntil;hiddenGroup.visible=false;group.add(hiddenGroup);
      const region:Region={group:hiddenGroup,batches:new Map(),hiddenUntil};regions.push(region);islandRegions.set(island,region);owner=hiddenGroup;activeBatches=region.batches;
    }else{owner=group;activeBatches=batches;islandRegions.set(island,regions[0]);}
    cliff(island,i);
    const {x,y,z,w,d}=island;
    const rear=z-d/2+.65;
    // Candidate placement keeps doorway fronts off the game's stone path.
    const sites=[{x:x-w*.27,z:rear},{x:x+w*.25,z:rear},{x,z:rear-.35}];
    const hydraulic=level.nodes.some(n=>n.kind==='valve'&&Math.abs(n.x-x)<w/2&&Math.abs(n.z-z)<d/2);
    const signature=island.theme!=='tower'&&(island.biome!==undefined||i===0||i===2||hydraulic);
    if(signature) {
      let site=sites.find(p=>clearLandmarkFootprint(p.x,p.z)&&clearOfBuildings(p.x,p.z,1.7));
      if(!site) {
        // Deep V3 streets have no spare paving: civic buildings occupy connected side terraces.
        site=findLandmarkTerrace(island,i);
        if(site)cliff({...island,x:site.x,z:site.z,w:3.35,d:2.8},i+19);
      }
      const byBiome:Record<string,((x:number,y:number,z:number)=>void)[]>={
        harbor:[market,shipyard,house,market,stoneArch,shipyard],
        dock:[shipyard,market,shipyard,archive,stoneArch],
        garden:[greenhouse,pergola,garden,greenhouse,mirrorCourt,pergola],
        ridge:[windmill,stoneArch,house,windmill,archive,windmill],
        sluice:[waterworks,house,waterworks,market,stoneArch,greenhouse],
        observatory:[observatory,armillary,mirrorCourt,pergola,observatory,archive],
        archive:[archive,mirrorCourt,archive,pergola,armillary,archive],
        finale:[ringBeacon,stoneArch,observatory,shipyard,archive,greenhouse,windmill,mirrorCourt],
        mirror:[mirrorCourt,greenhouse,mirrorCourt,armillary],
      };
      const fallback=[market,greenhouse,windmill,waterworks,observatory,shipyard,archive,mirrorCourt];
      const variants=byBiome[island.biome||''];
      const biome=island.biome||'',ordinal=biomeOrdinals.get(biome)??0;
      const landmark=hydraulic?waterworks:variants?variants[ordinal%variants.length]:fallback[level.id%8];
      biomeOrdinals.set(biome,ordinal+1);
      if(site)landmark(site.x,y,site.z);
      const home=sites.find(p=>safe(p.x,p.z,1.4)&&clearOfBuildings(p.x,p.z,1));
      if(home&&w>5.5)house(home.x,y,home.z,1.45,1.1,1.2,i);
    } else if(island.theme==='tower') {
      let site=sites.find(p=>safe(p.x,p.z,1.2)&&clearOfBuildings(p.x,p.z,.9));
      if(!site) {site={x:x+w*.24,z:z-d/2-.62};cliff({...island,x:site.x,z:site.z,w:2.05,d:2.05},i+8);}
      lighthouse(site.x,y,site.z,.88);
      const other=sites.find(p=>Math.hypot(p.x-site!.x,p.z-site!.z)>2.05&&safe(p.x,p.z,1.2)&&clearOfBuildings(p.x,p.z,.8));
      if(other) house(other.x,y,other.z,1.5,1.25,1.22,i);
      else {
        const cottage={x:x+w*.24,z:z-d/2+.28};
        if(Math.hypot(cottage.x-site.x,cottage.z-site.z)>2.25&&safe(cottage.x,cottage.z,1.3)&&clearOfBuildings(cottage.x,cottage.z,.8))
          house(cottage.x,y,cottage.z,1.35,1.0,1.02,i+1);
      }
    } else {
      let count=0;
      for(const p of sites) if(count<2&&safe(p.x,p.z,1.45)&&clearOfBuildings(p.x,p.z,1)&& (count===0||w>5)) {
        if(island.theme==='garden'&&count===1) garden(p.x,y,p.z); else house(p.x,y,p.z,1.7,1.25,1.35+(i%2)*.5,i+count);
        count++;
      }
      if(!count) {
        const bx=x-w*.2,bz=z-d/2-.55;
        cliff({...island,x:bx,z:bz,w:2.4,d:2.15},i+7);
        house(bx,y,bz,1.75,1.3,1.55,i);
      }
    }
    const plantSpots=[{x:x-w/2+.48,z:z-d/2+.55},{x:x+w/2-.43,z:z-d/2+.45},{x:x-w/2+.43,z:z+d/2-.55},{x:x+w/2-.45,z:z+d/2-.45}];
    plantSpots.forEach((p,j)=> {if(safe(p.x,p.z,1.05)&&buildings.every(b=>Math.abs(p.x-b.x)>b.w/2+.25||Math.abs(p.z-b.z)>b.d/2+.25)) {
      if(island.theme==='garden'&&j%2===0) olive(p.x,y,p.z,.9);
      else cypress(p.x,y,p.z,1.6+(j%2)*.45);
    }});
    // Short perimeter rails leave the navigable approaches completely open.
    const railZ=z+d/2-.13;
    if(safe(x-w*.28,railZ,.8)) railing(x-w/2+.32,y,railZ,w*.22);
    if(safe(x+w*.28,railZ,.8)) railing(x+w*.16,y,railZ,w*.22);
    for(let j=0;j<3;j++) {
      const px=x+w/2-.36,pz=z-d*.2+j*.45;
      if(safe(px,pz,.88)) flowerPot(px,y,pz,.65);
    }
    if(d>8) for(let j=0;j<3;j++) {
      const side=(i+j)%2===0?-1:1,px=x+side*(w/2+.34),pz=z+(j-1)*d*.27;
      if(!safe(px,pz,1.0)||!clearOfBuildings(px,pz,.65))continue;
      // Small occupied garden bays break up a long seawall, not the playable street.
      slab(px,y-.015,pz,1.14,1.42,.18,palette.stoneLight,.20);
      box(px+side*.38,y+.12,pz,.11,.25,1.10,palette.wallShade);
      const chapterThemes=['harbor','garden','ridge','sluice','observatory','dock','archive','finale'];
      const detailTheme=island.biome==='mirror'?'observatory':chapterThemes[level.id%8];
      if(j===1&&i%3===1)olive(px,y,pz,.63);
      else streetDetail(detailTheme,px,y,pz,i+j);
    }
    // Natural shoulders interrupt the straight seawall without touching the walkable top.
    outcrop(x-w*.28,z+d*.51,w*.40,.9,.75,i*3.1);
    outcrop(x+w*.47,z+d*.20,1.15,d*.43,.92,i*2.4+1);
  });
  owner=group;activeBatches=batches;
  const first=level.islands[0];
  if(first) {
    boat(first.x-first.w*.6-1,first.z+first.d*.38,.45);
    // Mooring post and a line establish contact with the coast.
    cyl(first.x-first.w*.49,-.75,first.z+first.d*.3,.07,1.5,palette.wood,.07,8);
    beam(new THREE.Vector3(first.x-first.w*.49,-.3,first.z+first.d*.3),new THREE.Vector3(first.x-first.w*.6-.7,-1.04,first.z+first.d*.38-.55),.012,palette.woodLight,5);
    // A supported landing stage makes the boat belong to a working harbor.
    const dx=first.x-first.w*.5-.39,dz=first.z-.20,dy=-.64;
    for(let i=0;i<8;i++)box(dx,dy,dz-.7+i*.2,.78,.065,.18,palette.woodLight);
    for(const sx of [-.28,.28])for(const sz of [-.62,.62]){
      cyl(dx+sx,-1.1,dz+sz,.055,1.1,palette.wood,.055,8);
      cyl(dx+sx,dy+.15,dz+sz,.07,.06,palette.woodLight,.07,8);
    }
    for(let i=0;i<3;i++)box(dx+.22+i*.13,dy+.08+i*.11,dz-.45,.2,.12,.48,palette.stoneLight);
    if(level.id===5||level.id===7) {
      const bx=first.x-first.w*.6-1,bz=first.z+first.d*.38;
      beam(new THREE.Vector3(bx,-.98,bz),new THREE.Vector3(bx,1.13,bz),.027,palette.wood);
      const sail=new THREE.Shape();sail.moveTo(0,0);sail.lineTo(.86,.13);sail.lineTo(.03,1.65);sail.closePath();
      const sg=new THREE.ExtrudeGeometry(sail,{depth:.012,bevelEnabled:false});add(sg,palette.cream,bx,-.70,bz,0,.45);
      beam(new THREE.Vector3(bx,-.70,bz),new THREE.Vector3(bx+.78,-.57,bz-.37),.023,palette.woodLight);
    }
  }
  // Sparse asymmetric rock spines cross the waterline; never a row of floating discs.
  const left=Math.min(...level.islands.map(i=>i.x-i.w/2)),right=Math.max(...level.islands.map(i=>i.x+i.w/2));
  const far=Math.min(...level.islands.map(i=>i.z-i.d/2))-4.5;
  outcrop(left-3,far,2.6,1.5,.85,1.2);outcrop(left-1.9,far+.5,1.2,.8,.42,4.1);
  outcrop(right-4,far-1.6,3.1,1.7,1.15,5.4);outcrop(right-2.55,far-1,1.1,.8,.36,2.3);
  outcrop(right+5,far+5.8,2.2,1.4,.65,8.2);
  for(const region of regions)for(const [material,geometries] of region.batches) {
    const merged=mergeGeometries(geometries,false);
    geometries.forEach(g=>g.dispose());
    if(!merged) continue;
    const mesh=new THREE.Mesh(merged,material);mesh.castShadow=material!==palette.glass;mesh.receiveShadow=true;region.group.add(mesh);
  }
  const waterMaterial=new THREE.ShaderMaterial({
    uniforms:{uTime:{value:0},uNear:{value:new THREE.Color('#72b7ae')},uFar:{value:new THREE.Color('#9cc9bf')}},
    vertexShader:`varying vec3 vWorld; void main(){vec4 world=modelMatrix*vec4(position,1.);vWorld=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader:`precision highp float; varying vec3 vWorld; uniform float uTime; uniform vec3 uNear;uniform vec3 uFar;
      void main(){vec2 p=vWorld.xz;float t=uTime*.18;
        float broad=sin(p.x*.37+p.y*.23+t)*.5+.5;
        vec3 col=mix(uNear,uFar,smoothstep(3.,32.,length(p))*.7+broad*.08);
        float wave=sin(p.x*2.3+p.y*.8+t*2.0+sin(p.y*.8-t)*.65);
        float crest=smoothstep(.97,1.,wave)*(.5+.5*sin(p.y*4.5+p.x*.4));
        col+=vec3(.12,.15,.12)*crest*.28;
        float ripple=sin(p.y*3.2-p.x*.5-t)*sin(p.x*.7+p.y*.4+t);
        col+=ripple*.012;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  materials.push(waterMaterial);
  const water=new THREE.Mesh(new THREE.PlaneGeometry(180,180),waterMaterial);water.rotation.x=-Math.PI/2;water.position.y=-1.52;water.name='Illustrated sea';group.add(water);
  // Graphic foam strokes follow the seawall, separate from the illustrative waves.
  const foamMaterial=new THREE.MeshBasicMaterial({color:'#d3e6cf',transparent:true,opacity:.5,depthWrite:false}); materials.push(foamMaterial);
  const regionFoam=new Map<THREE.Group,THREE.BufferGeometry[]>();
  level.islands.forEach(island=>{
    const {x,z,w,d}=island,foamOwner=islandRegions.get(island)!.group;
    const foamParts=regionFoam.get(foamOwner)||[];regionFoam.set(foamOwner,foamParts);
    for(let j=0;j<3;j++) {
      const points:THREE.Vector3[]=[];
      for(let k=0;k<=12;k++){const a=(k/12)*1.1+.2+j*.27;points.push(new THREE.Vector3(x+Math.cos(a)*(w*.54+.1+j*.1),-1.49,z+Math.sin(a)*(d*.54+.1+j*.1)));}
      const curve=new THREE.CatmullRomCurve3(points);foamParts.push(new THREE.TubeGeometry(curve,18,.012,3,false));
    }
  });
  for(const [foamOwner,foamParts] of regionFoam)if(foamParts.length){const foamGeometry=mergeGeometries(foamParts,false)!;foamParts.forEach(g=>g.dispose());const foam=new THREE.Mesh(foamGeometry,foamMaterial);foam.name='Shore foam';foamOwner.add(foam);}
  return {
    group,water,
    setLit(value:boolean) {lit=value;lampMaterial.color.set(lit?'#ffe8a6':'#81765c');lampMaterial.emissiveIntensity=lit?1.3:.025;beacons.forEach(b=>b.visible=lit);},
    setMechanisms(flags:string[]) {regions.forEach(r=>{if(r.hiddenUntil)r.group.visible=flags.includes(r.hiddenUntil);});lowWater=flags.includes('water-low')||flags.includes('water_low')||flags.includes('low_tide');sluices.forEach(s=>{s.water.position.y=s.base+(lowWater?.49:.73);s.gate.position.y=s.base+(lowWater?1.05:.66);s.stream.visible=!lowWater;});},
    animate(time:number,reduced:boolean) {waterMaterial.uniforms.uTime.value=reduced?0:time;beacons.forEach((b,i)=>b.rotation.y=reduced?-.45:time*.17+i);rotors.forEach(r=>{if(reduced)r.group.rotation.z=r.phase;else if(!(lowWater&&sluices.some(s=>s.rotor===r.group)))r.group.rotation.z=r.phase+time*r.speed;});},
    dispose() {group.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});materials.forEach(m=>m.dispose());group.clear();},
  };
}
