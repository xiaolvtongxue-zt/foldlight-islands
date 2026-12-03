import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Original miniature quest objects. +z is the front; the origin sits on the paving. */
export function createQuestProp(kind:string):THREE.Group {
  const group=new THREE.Group();group.name=`Quest: ${kind}`;
  const materials=new Map<string,THREE.MeshStandardMaterial>();
  const batches=new Map<THREE.Material,THREE.BufferGeometry[]>();
  const transform=new THREE.Object3D();
  function material(color:string,metalness=0) {
    const key=color+metalness;
    if(!materials.has(key))materials.set(key,new THREE.MeshStandardMaterial({color,roughness:metalness?.42:.82,metalness}));
    return materials.get(key)!;
  }
  const ink=()=>material('#244a43'), cream=()=>material('#f3dfb8'), brass=()=>material('#b79851',.65);
  const teal=()=>material('#478b7d'), clay=()=>material('#cc7951'), stone=()=>material('#a4b3a2');
  function add(g:THREE.BufferGeometry,m:THREE.Material,x=0,y=0,z=0,rx=0,ry=0,rz=0,sx=1,sy=1,sz=1) {
    transform.position.set(x,y,z);transform.rotation.set(rx,ry,rz);transform.scale.set(sx,sy,sz);transform.updateMatrix();
    const f=g.index?g.toNonIndexed():g;if(f!==g)g.dispose();f.deleteAttribute('uv');f.applyMatrix4(transform.matrix);
    const list=batches.get(m)||[];list.push(f);batches.set(m,list);
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,m:THREE.Material,rx=0,ry=0,rz=0) {add(new THREE.BoxGeometry(w,h,d),m,x,y,z,rx,ry,rz);}
  function cylinder(x:number,y:number,z:number,r:number,h:number,m:THREE.Material,top=r,sides=12) {add(new THREE.CylinderGeometry(top,r,h,sides),m,x,y,z);}
  function orb(x:number,y:number,z:number,r:number,m:THREE.Material,sx=1,sy=1,sz=1) {add(new THREE.SphereGeometry(r,12,8),m,x,y,z,0,0,0,sx,sy,sz);}
  function line(a:THREE.Vector3,b:THREE.Vector3,r:number,m:THREE.Material) {
    const dir=b.clone().sub(a),g=new THREE.CylinderGeometry(r,r,dir.length(),6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize()));
    const center=a.clone().add(b).multiplyScalar(.5);add(g,m,center.x,center.y,center.z);
  }
  const v=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z);
  if(kind==='npc') {
    // A resident postkeeper: articulated boots, cuffed coat, scarf and a strapped mailbag.
    for(const sign of [-1,1]) {
      box(sign*.073,.075,.022,.095,.15,.10,ink());
      orb(sign*.073,.039,.065,.063,ink(),.9,.65,1.4);
    }
    cylinder(0,.31,0,.155,.36,teal(),.112,12);
    cylinder(0,.145,0,.16,.035,cream(),.16,12);
    box(0,.31,.135,.018,.27,.014,cream());
    for(const sign of [-1,1]) {
      line(v(sign*.11,.45,0),v(sign*.175,.25,.03),.046,teal());
      orb(sign*.175,.235,.035,.043,material('#d8a77f'),.9,1.1,.9);
      box(sign*.078,.26,.127,.060,.066,.022,ink());
    }
    cylinder(0,.50,0,.065,.085,material('#d8a77f'));
    orb(0,.611,0,.115,material('#e7b993'),.96,1.09,.93);
    for(const sign of [-1,1])orb(sign*.11,.60,0,.025,material('#d8a77f'));
    for(const sign of [-1,1])orb(sign*.038,.623,.099,.012,ink(),.8,1.2,.8);
    orb(0,.59,.11,.018,material('#d8a77f'),.8,1,1.2);
    // A genuine brim and crown, with a ribbon and a tiny postal badge.
    cylinder(0,.71,0,.218,.028,cream(),.218,24);
    cylinder(0,.754,0,.133,.076,cream(),.115,16);
    cylinder(0,.728,0,.134,.026,teal(),.134,16);
    add(new THREE.OctahedronGeometry(.024),brass(),.07,.729,.119,0,0,Math.PI/4);
    cylinder(0,.495,0,.105,.045,clay(),.107,12);
    box(.065,.43,.118,.055,.13,.022,clay(),0,0,.18);
    box(0,.35,-.134,.24,.25,.095,material('#9b6d48'));
    box(0,.45,-.158,.26,.065,.115,material('#b58d64'),.10);
    for(const sign of [-1,1]) {
      box(sign*.09,.4,-.19,.026,.19,.017,cream());
      line(v(sign*.085,.49,-.13),v(sign*.09,.38,.1),.013,material('#9b6d48'));
    }
    box(0,.37,-.193,.045,.06,.018,brass());
  } else if(kind==='parcel') {
    box(0,.15,0,.36,.28,.30,material('#d7b785'));
    box(0,.29,0,.37,.025,.31,material('#e7c99c'));
    box(0,.307,0,.034,.012,.32,cream());
    box(0,.309,0,.38,.012,.028,cream());
    for(const sign of [-1,1]) {
      box(0,.15,sign*.155,.034,.28,.009,cream());
      box(sign*.185,.15,0,.009,.28,.028,cream());
    }
    const knot=new THREE.TorusGeometry(.027,.009,4,10);add(knot,cream(),.023,.328,0,Math.PI/2,0,.3);
    add(new THREE.TorusGeometry(.027,.009,4,10),cream(),-.023,.328,0,Math.PI/2,0,-.3);
    box(.102,.22,.159,.077,.071,.009,teal(),0,0,-.1);
    add(new THREE.OctahedronGeometry(.024),cream(),.102,.22,.17,0,0,Math.PI/4);
    box(-.08,.1,.155,.075,.012,.012,material('#a7875b'));
  } else if(kind==='shell') {
    // A scallop shell: radial corrugations belong to its continuous fan surface.
    const points:number[]=[],indices:number[]=[],steps=28,rings=6;
    for(let r=0;r<=rings;r++)for(let i=0;i<=steps;i++) {
      const t=i/steps*Math.PI-Math.PI/2,rad=.23*r/rings;
      const rib=Math.cos(i/steps*Math.PI*14)*.010*(r/rings);
      points.push(Math.sin(t)*rad,.055+Math.sin(Math.PI*r/rings)*.057+rib,Math.cos(t)*rad-.08);
    }
    for(let r=0;r<rings;r++)for(let i=0;i<steps;i++) {
      const a=r*(steps+1)+i,b=a+steps+1;indices.push(a,b,a+1,a+1,b,b+1);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.setIndex(indices);g.computeVertexNormals();
    const nacre=material('#f0d0b4');nacre.side=THREE.DoubleSide;add(g,nacre,0,.03,0,-.22);
    for(let i=0;i<8;i++) {
      const a=i/7*Math.PI-Math.PI/2;
      line(v(0,.085,-.08),v(Math.sin(a)*.205,.093,Math.cos(a)*.205-.08),.006,material('#c3937d'));
    }
    orb(0,.081,-.09,.045,material('#e0af97'),1.4,.4,1);
  } else if(kind==='valve') {
    cylinder(0,.09,0,.21,.18,stone(),.18,8);
    cylinder(0,.30,0,.10,.28,teal(),.085,12);
    cylinder(0,.46,0,.16,.055,brass(),.16,12);
    // Handwheel and shaft are visibly connected to the gearbox.
    line(v(0,.40,0),v(0,.60,.072),.035,brass());
    add(new THREE.TorusGeometry(.153,.019,6,24),clay(),0,.65,.078,-.13);
    for(let i=0;i<4;i++) {
      const a=i*Math.PI/2;
      line(v(0,.65,.08),v(Math.cos(a)*.145,.65+Math.sin(a)*.145,.08),.012,brass());
    }
    cylinder(.105,.23,.02,.045,.22,brass(),.045,8);
    orb(0,.65,.09,.038,brass(),1,1,.55);
    box(0,.32,.10,.095,.075,.022,ink());
    box(0,.33,.115,.062,.012,.012,cream());
  } else if(kind==='rune') {
    const shape=new THREE.Shape();shape.moveTo(-.18,0);shape.lineTo(.18,0);shape.lineTo(.2,.40);shape.lineTo(.09,.63);shape.lineTo(-.12,.60);shape.lineTo(-.2,.31);shape.closePath();
    add(new THREE.ExtrudeGeometry(shape,{depth:.12,bevelEnabled:true,bevelSize:.022,bevelThickness:.025,bevelSegments:1}),stone(),0,.035,-.06);
    cylinder(0,.04,0,.23,.08,material('#829a8d'),.21,8);
    const strokes=[[v(-.07,.2,.098),v(.07,.34,.098)],[v(.07,.34,.098),v(-.07,.46,.098)],[v(-.07,.46,.098),v(.02,.55,.098)],[v(-.07,.2,.098),v(.06,.2,.098)]];
    for(const [a,b] of strokes)line(a,b,.013,brass());
    orb(-.13,.11,.10,.043,teal(),1,.45,1);
    orb(.14,.10,-.05,.035,teal(),1,.5,1);
  } else if(kind==='beacon') {
    cylinder(0,.05,0,.21,.1,stone(),.18,8);
    cylinder(0,.21,0,.045,.27,brass(),.035,8);
    for(let i=0;i<3;i++) {const a=i/3*Math.PI*2;line(v(Math.cos(a)*.15,.08,Math.sin(a)*.15),v(0,.30,0),.018,teal());}
    cylinder(0,.34,0,.145,.055,brass(),.145,8);
    cylinder(0,.68,0,.16,.055,teal(),.14,8);
    for(let i=0;i<6;i++) {const a=i/6*Math.PI*2;line(v(Math.cos(a)*.12,.37,Math.sin(a)*.12),v(Math.cos(a)*.12,.66,Math.sin(a)*.12),.014,brass());}
    const glow=material('#f8d58c');glow.emissive.set('#d7a65c');glow.emissiveIntensity=.22;
    add(new THREE.OctahedronGeometry(.105),glow,0,.51,0,0,Math.PI/4,0,1,1.6,1);
    cylinder(0,.75,0,.17,.13,teal(),.025,8);
    orb(0,.84,0,.026,brass());
  } else if(kind==='__circuit') {
    cylinder(0,.065,0,.28,.13,stone(),.25,8);
    cylinder(0,.26,0,.095,.28,teal(),.08,10);
    box(0,.45,0,.57,.14,.40,material('#725c45'));
    box(0,.527,0,.52,.018,.35,ink());
    // Conductive routes join real terminals; ceramic insulators separate the contacts.
    const terminals=[[-.19,-.1],[0,-.1],[.19,-.1],[-.19,.1],[0,.1],[.19,.1]];
    for(const [x,z] of terminals) {
      cylinder(x,.551,z,.035,.027,cream(),.035,10);
      cylinder(x,.573,z,.018,.018,brass(),.018,8);
    }
    for(const [a,b] of [[0,1],[1,4],[4,5],[3,4],[2,5]])line(v(terminals[a][0],.546,terminals[a][1]),v(terminals[b][0],.546,terminals[b][1]),.009,brass());
    for(let i=0;i<3;i++) {
      const lever=new THREE.Group();lever.name=`switch-${i}`;lever.position.set(-.18+i*.18,.58,0);
      const handle=new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,.15,6),material('#b79851',.65));handle.rotation.x=-.55;handle.position.set(0,.06,.035);
      const cap=new THREE.Mesh(new THREE.SphereGeometry(.025,10,6),clay());cap.position.set(0,.124,.075);lever.add(handle,cap);group.add(lever);
    }
    box(0,.425,.215,.25,.043,.013,brass());
    for(const s of [-1,1])orb(s*.22,.46,.209,.018,brass(),1,1,.5);
  } else if(kind==='__mirrors') {
    cylinder(0,.06,0,.27,.12,stone(),.23,8);
    for(let i=0;i<3;i++){const a=i/3*Math.PI*2;line(v(Math.cos(a)*.20,.10,Math.sin(a)*.20),v(0,.43,0),.026,brass());}
    cylinder(0,.43,0,.045,.27,teal(),.035,12);
    const head=new THREE.Group();head.name='mirror-head';head.position.y=.69;
    const frame=new THREE.Mesh(new THREE.BoxGeometry(.47,.40,.045),brass());head.add(frame);
    const face=new THREE.Mesh(new THREE.BoxGeometry(.395,.325,.015),material('#aed6cc',.30));face.position.z=.031;head.add(face);
    const reflection=new THREE.Mesh(new THREE.PlaneGeometry(.025,.30),cream());reflection.position.set(-.08,.01,.041);reflection.rotation.z=-.4;head.add(reflection);
    const rear=new THREE.Mesh(new THREE.CylinderGeometry(.065,.065,.12,10),teal());rear.rotation.x=Math.PI/2;rear.position.z=-.09;head.add(rear);
    group.add(head);
    for(const s of [-1,1])line(v(s*.255,.69,0),v(s*.255,.42,0),.022,brass());
    line(v(-.255,.42,0),v(.255,.42,0),.022,brass());
    cylinder(0,.17,0,.11,.025,cream(),.11,16);
  } else if(kind==='__code') {
    cylinder(0,.07,0,.28,.14,stone(),.25,8);
    box(0,.29,0,.35,.34,.24,teal());
    box(0,.52,0,.61,.23,.29,material('#765e45'));
    box(0,.52,.152,.56,.19,.018,brass());
    for(let i=0;i<3;i++) {
      const dial=new THREE.Group();dial.name=`dial-${i}`;dial.position.set(-.18+i*.18,.52,.175);
      const disk=new THREE.Mesh(new THREE.CylinderGeometry(.071,.071,.035,20),cream());disk.rotation.x=Math.PI/2;dial.add(disk);
      const hub=new THREE.Mesh(new THREE.CylinderGeometry(.018,.018,.065,8),teal());hub.rotation.x=Math.PI/2;hub.position.z=.015;dial.add(hub);
      for(let j=0;j<8;j++) {
        const a=j/8*Math.PI*2,mark=new THREE.Mesh(new THREE.BoxGeometry(.009,.017,.006),ink());
        mark.position.set(Math.sin(a)*.052,Math.cos(a)*.052,.021);mark.rotation.z=-a;dial.add(mark);
      }
      const needle=new THREE.Mesh(new THREE.BoxGeometry(.009,.038,.010),clay());needle.position.set(0,.025,.029);dial.add(needle);group.add(dial);
      box(-.18+i*.18,.675,.12,.018,.04,.02,clay());
    }
    box(0,.714,0,.66,.06,.35,cream());
    box(0,.27,.13,.16,.11,.02,material('#244a43'));
    add(new THREE.TorusGeometry(.035,.008,5,12),brass(),0,.27,.15);
  } else if(kind==='__gears') {
    box(0,.055,0,.83,.11,.35,stone());
    box(0,.43,-.08,.79,.66,.08,material('#725c45'));
    // Distinct meshing toothed wheels on supported shafts; each axle can be driven from puzzle state.
    for(let i=0;i<3;i++) {
      const radius=i===1?.132:.105,cx=-.25+i*.25,cy=i===1?.48:.46;
      const wheel=new THREE.Group();wheel.name=`gear-${i}`;wheel.position.set(cx,cy,.015);
      const ring=new THREE.Mesh(new THREE.TorusGeometry(radius-.018,.023,5,20),i===1?teal():brass());wheel.add(ring);
      for(let tooth=0;tooth<12;tooth++) {
        const a=tooth/12*Math.PI*2,t=new THREE.Mesh(new THREE.BoxGeometry(.038,.031,.055),i===1?teal():brass());
        t.position.set(Math.sin(a)*(radius+.005),Math.cos(a)*(radius+.005),0);t.rotation.z=-a;wheel.add(t);
      }
      for(let spoke=0;spoke<3;spoke++) {const bar=new THREE.Mesh(new THREE.BoxGeometry(.019,radius*1.8,.035),brass());bar.rotation.z=spoke*Math.PI/3;wheel.add(bar);}
      const hub=new THREE.Mesh(new THREE.CylinderGeometry(.032,.032,.10,10),cream());hub.rotation.x=Math.PI/2;hub.position.z=.028;wheel.add(hub);group.add(wheel);
      cylinder(cx,.21,-.015,.037,.30,teal(),.037,8);
    }
    box(0,.79,-.055,.88,.065,.14,cream());
    for(const s of [-1,1])box(s*.37,.43,-.055,.045,.65,.13,teal());
    add(new THREE.TorusGeometry(.055,.011,5,16),clay(),.31,.73,.025);
  } else if(kind==='__balance') {
    cylinder(0,.055,0,.25,.11,stone(),.22,8);
    cylinder(0,.39,0,.046,.61,brass(),.036,12);
    add(new THREE.OctahedronGeometry(.065),teal(),0,.69,0,0,0,0,1,.75,.8);
    const arm=new THREE.Group();arm.name='balance-arm';arm.position.set(0,.73,0);
    const cross=new THREE.Mesh(new THREE.BoxGeometry(.77,.037,.045),brass());arm.add(cross);
    const center=new THREE.Mesh(new THREE.CylinderGeometry(.043,.043,.09,10),teal());center.rotation.x=Math.PI/2;arm.add(center);
    for(const side of [-1,1]) {
      const panGroup=new THREE.Group();panGroup.name=side<0?'balance-pan-left':'balance-pan-right';panGroup.position.x=side*.33;
      for(const offset of [-.07,.07]) {const cord=new THREE.Mesh(new THREE.CylinderGeometry(.006,.006,.28,5),brass());cord.position.set(offset,-.145,0);panGroup.add(cord);}
      const pan=new THREE.Mesh(new THREE.CylinderGeometry(.116,.075,.045,12),cream());pan.position.y=-.30;panGroup.add(pan);
      const weight=new THREE.Mesh(new THREE.CylinderGeometry(.043,.05,.075,10),teal());weight.position.y=-.24;panGroup.add(weight);arm.add(panGroup);
    }
    group.add(arm);
    box(0,.26,.06,.26,.075,.09,cream());
    box(0,.27,.112,.012,.045,.012,clay());
  } else if(kind==='__pipes') {
    box(0,.055,0,.75,.11,.39,stone());
    box(0,.46,-.04,.72,.71,.13,teal());
    box(0,.46,.035,.65,.63,.025,ink());
    for(const side of [-1,1])for(const row of [-1,1])orb(side*.31,.46+row*.29,.061,.018,brass());
    // Each bent copper section has a separate named center for 90-degree state rotations.
    for(let i=0;i<4;i++) {
      const turn=new THREE.Group();turn.name=i===0?'pipe-knob':`pipe-knob-${i}`;turn.position.set((i%2-.5)*.29,.46+(Math.floor(i/2)-.5)*.26,.093);
      const joint=new THREE.Mesh(new THREE.TorusGeometry(.062,.021,7,14,Math.PI/2),brass());turn.add(joint);
      for(const [xx,yy,angle] of [[.062,-.035,0],[-.035,.062,Math.PI/2]]) {
        const pipe=new THREE.Mesh(new THREE.CylinderGeometry(.021,.021,.075,7),brass());pipe.position.set(xx,yy,0);pipe.rotation.z=angle;turn.add(pipe);
      }
      const bearing=new THREE.Mesh(new THREE.CylinderGeometry(.034,.034,.035,12),cream());bearing.rotation.x=Math.PI/2;bearing.position.set(0,0,.02);turn.add(bearing);group.add(turn);
    }
    line(v(-.36,.32,.105),v(-.27,.32,.105),.025,clay());line(v(.27,.60,.105),v(.36,.60,.105),.025,cream());
    box(0,.86,-.04,.80,.06,.19,cream());
  } else if(kind==='__clue') {
    cylinder(0,.035,0,.19,.07,stone(),.18,8);
    cylinder(0,.22,0,.055,.36,material('#806248'),.043,8);
    box(0,.416,0,.44,.042,.32,material('#806248'),-.28);
    // Two page blocks open around a stitched spine; short engraved lines remain legible at close range.
    for(const side of [-1,1]) {
      box(side*.108,.45,0,.211,.035,.285,cream(),-.28,0,side*.075);
      for(let row=0;row<4;row++)box(side*.108,.475+row*.013,-.07+row*.048,.13-row*.012,.006,.009,material('#9d947c'),-.28);
    }
    box(0,.466,0,.018,.016,.29,material('#b78b5c'),-.28);
    box(.12,.455,.17,.022,.014,.12,clay(),-.22);
  } else {
    // Unknown quest kinds still have a visible, compact physical marker.
    cylinder(0,.06,0,.19,.12,stone(),.19,8);
    add(new THREE.OctahedronGeometry(.14),brass(),0,.30,0);
  }
  for(const [m,parts] of batches) {
    const geometry=mergeGeometries(parts,false);parts.forEach(g=>g.dispose());if(!geometry)continue;
    const mesh=new THREE.Mesh(geometry,m);mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
  }
  // Preserve named moving assemblies while batching their screws/ticks by material.
  for(const assembly of [...group.children])if(assembly instanceof THREE.Group) {
    const local=new Map<THREE.Material,THREE.BufferGeometry[]>();
    for(const part of [...assembly.children])if(part instanceof THREE.Mesh&&!Array.isArray(part.material)) {
      part.updateMatrix();const source=part.geometry as THREE.BufferGeometry;
      const geometry=source.index?source.toNonIndexed():source.clone();geometry.deleteAttribute('uv');geometry.applyMatrix4(part.matrix);
      const list=local.get(part.material)||[];list.push(geometry);local.set(part.material,list);assembly.remove(part);source.dispose();
    }
    for(const [material,parts] of local){const geometry=mergeGeometries(parts,false);parts.forEach(g=>g.dispose());if(geometry){const mesh=new THREE.Mesh(geometry,material);mesh.castShadow=true;mesh.receiveShadow=true;assembly.add(mesh);}}
  }
  return group;
}

export function createPuzzleProp(kind:'circuit'|'mirrors'|'code'|'gears'|'balance'|'pipes'):THREE.Group {
  const prop=createQuestProp(`__${kind}`);prop.name=`Puzzle: ${kind}`;return prop;
}

export function createClueProp():THREE.Group {
  const prop=createQuestProp('__clue');prop.name='Open field journal';return prop;
}
