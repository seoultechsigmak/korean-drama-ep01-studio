// Stage coordinates are metres. The set is fixed for the whole scene; only the lens moves.
(function(root) {
  'use strict';
  const site = scene => {
    const title = scene.title || '', setting = scene.stage?.setting;
    if (/도서관\s*(앞|외부|밖|정문)/.test(title) || scene.id==='E2-1-S06') return 'library-front';
    if (setting==='lawn'||/붕어방.*잔디/.test(title)) return 'lawn';
    if (setting==='concert'||/카페.*공연|공연.*카페/.test(title)) return 'concert';
    if (setting==='avenue'||scene.id==='S304'||/향학로/.test(title)) return 'avenue';
    if (setting==='campus' && /학교\s*(앞|주변)\s*거리/.test(title)) return 'rain';
    if (/로비/.test(title)) return 'lobby';
    if (/복도/.test(title)) return /국제교류|국제관|강의실/.test(title)?'institute':'hallway';
    if (/학생\s*식당/.test(title)) return 'canteen';
    if (/도서관|열람실/.test(title)) return 'library';
    if (/붕어방|연못/.test(title)) return 'pond';
    if (/(기숙사|생활관)\s*(앞|외부|밖)/.test(title)) return 'dorm-front';
    if (/강의실|교실/.test(title)) return 'classroom';
    if (/생활관|기숙사|침실/.test(title) || (setting==='room-night' && /에필로그|유튜브/.test(title))) return 'dorm';
    if (/카페|커피숍/.test(title)) return 'cafe';
    return setting || 'room';
  };
  const locations = {
    dorm:['생활관 방 · 낮'], cafe:['학교 앞 카페'], 'library-front':['중앙도서관 정문 정면','중앙도서관 정문 전경'], library:['도서관 1','도서관 2'],
    classroom:['한국어 강의실'], pond:['붕어방 장소','붕어방 입구'],
    canteen:['학생식당 장소','학생식당 창가'], hallway:['기숙사 복도 1','기숙사 복도 2']
  };
  const privatePhotos = {rain:'학교 앞 거리',lawn:'붕어방 잔디',
    store:'올리브영',institute:'국제관',field:'운동장벤치',avenue:'향학로',lobby:'기숙사 로비',concert:'카페 공연'};
  function references(scene) {
    const key = site(scene);
    // A generic set (a counter, corridor, lobby, etc.) is not evidence that
    // the script is set at a particular photographed address.
    const title=scene.title||'';
    const match={store:/올리브영/,lobby:/기숙사|생활관/,institute:/국제교류|국제관/,
      lawn:/붕어방/,cafe:/카페|커피숍/,canteen:/학생\s*식당|구내식당/,pond:/붕어방/,
      dorm:/생활관|기숙사|에필로그|유튜브/,classroom:/강의실|교실/};
    if(match[key]&&!match[key].test(title))return [];
    if(privatePhotos[key])return [{label:privatePhotos[key],private:true}];
    if (key==='hallway' && !/기숙사|생활관/.test(scene.title)) return [];
    const library = root.StudioReferenceLibrary || [];
    const onCampus=key==='cafe' && /(?:교내|구내|(?:학교|캠퍼스|교정|과기대)\s*(?:안|내부|내))\s*(?:카페|커피숍)/.test(title);
    const names=onCampus?['교내 카페']:locations[key]||[];
    return names.map(prefix=>library.find(r=>r.label.startsWith(prefix))).filter(Boolean);
  }

  // Cards use the same registered views as staging. Extra views get their
  // final numeric tags at submission, after any user-added image slots.
  function cardReferences(scene, refs) {
    if(!scene) return refs;
    const photos=references(scene);
    if(!photos.length) return refs;
    let index=0;
    const result=refs.map(r=>{
      if(r.category!=='location'||index>=photos.length) return r;
      const photo=photos[index++];
      return {...r,label:photo.label,url:photo.url||'',filename:photo.filename||'',
        locationPhoto:photo.private?photo.label:''};
    });
    for(const photo of photos.slice(index)){
      result.push({...photo,tag:'추가 장소',kind:'image',locationPhoto:photo.private?photo.label:''});
    }
    return result;
  }

  function draw(ctx, view, stage, screen, polygon, clip) {
    const {project,eye}=view, key=stage.site;
    const out=['lawn','avenue','campus','field','rain','park','street','pond','library-front','dorm-front'].includes(key);
    const wet=stage.rain, night=stage.setting==='room-night', dark=key==='cafe'||key==='concert';
    const ground = ({lawn:'#a1bf65',avenue:'#92a06d',concert:'#775845',lobby:'#d5ccc0',institute:'#b5ae9f',dorm:night?'#404d67':'#8c9db6',cafe:'#bea18b',canteen:'#e7e2dc',
      library:'#ddc680',classroom:'#d3c2ab',pond:'#94b569',field:'#86ac77',store:'#dedcda'})[key]
      || (wet?'#7e8e9a':out?'#c5c5ba':'#d9d5cb');
    const ceiling=night?'#485167':dark?'#504651':'#f2f0e9';
    const sky=ctx.createLinearGradient(0,0,0,screen.height);
    sky.addColorStop(0,out?(wet?'#8397ae':'#a5d7ef'):ceiling);
    sky.addColorStop(.68,out?(wet?'#c4d2db':'#fff7dd'):night?'#788295':'#f6eddf');
    sky.addColorStop(1,ground);
    ctx.fillStyle=sky;ctx.fillRect(0,0,screen.width,screen.height);
    function face(points,color) {
      const pts=clip(points,screen);
      if(pts.length<3 || pts.every(p=>p.x<0) || pts.every(p=>p.x>screen.width) ||
        pts.every(p=>p.y<0) || pts.every(p=>p.y>screen.height))return;
      polygon(ctx,pts,color);
    }
    const flat=(x,y,r,b,z,color)=>face([project(x,y,z),project(r,y,z),project(r,b,z),project(x,b,z)],color);
    const plane=(x,y,dx,dy)=>(l,r,b,t,color)=>face([project(x+l*dx,y+l*dy,b),
      project(x+r*dx,y+r*dy,b),project(x+r*dx,y+r*dy,t),project(x+l*dx,y+l*dy,t)],color);
    flat(-65,-35,65,42,0,ground);
    if (out) {
      // The reverse angle faces the far side of campus, not an empty horizon.
      const south=plane(0,17,1,0);
      for(let i=-3;i<5;i++) {
        const x=6*i,height=5+(i+5)%3;
        south(x,x+5.99,0,height,wet?'#607077':i%2?'#c7b3a1':'#c4c6bc');
        for(let z=1;z<height-.65;z+=1.5){
          south(x+.25,x+5.75,z,z+.78,wet?'#485a69':'#6f909e');
          for(let j=1;j<=5;j++)south(x+j,x+j+.19,z,z+.78,wet?'#acaca1':'#cdd2cb');
        }
      }
      for(const edge of [plane(0,10,1,0),plane(-6,0,0,1),plane(16,0,0,1)]){
        edge(-12,22,0,.7,wet?'#536b69':'#6e925e');
        for(let i=-4;i<=7;i++){
          const x=i*3.2;
          edge(x,x+.17,0,2.5,'#756752');
          edge(x-.87,x+1.42,1.65,3.28,wet?'#647579':'#6e995d');
          edge(x-.43,x+.84,3.28,3.71+Math.sin(i)*.34,wet?'#728286':'#89b477');
        }
      }
      const skyline=plane(0,-14,1,0);
      for (let n=-5;n<=6;n++) {
        const x=n*5.5, h=5+Math.cos(n*5.56)*1.62;
        skyline(x,x+5.48,0,h,wet?'#677d8a':'#c6c9bb');
        skyline(x,x+5.48,h-.22,h,wet?'#4f656f':'#a2aea7');
        for (let z=1; z<h-.6; z+=1.4) {
          skyline(x+.3,x+5.2,z,z+.76,wet?'#475e70':'#879fa7');
          for(let j=1;j<=5;j++)skyline(x+j-.15,x+j,z,z+.76,wet?'#b6b499':'#c6d4d4');
        }
      }
      const trees=plane(0,-7,1,0);
      for(let i=-7;i<11;i++) {
        const x=2.5*i, z=2.75+Math.sin(i*4)*.8;
        trees(x-.13,x+.14,0,z,wet?'#495962':'#766955');
        for(const [off,w,b,h,c] of [[-.52,2.1,-.93,1.43,0],[.52,1.85,-.7,1.72,1],[-.2,1.75,.38,1.08,2]]) {
          trees(x+off-w/2,x+off+w/2,z+b,z+b+h,(wet?['#536e6e','#68847e','#77908a']:['#597c58','#739960','#89ab69'])[c]);
        }
      }
      if(key==='avenue'){
        const walk=(x,y,z)=>project(5+x*.73+y*.68,3-x*.68+y*.73,z);
        const strip=(a,b,shade)=>face([walk(a,-26,0),walk(b,-26,0),walk(b,26,0),walk(a,26,0)],shade);
        strip(-2.85,2.85,'#b58069');strip(-3.01,-2.85,'#e4d8bf');strip(2.85,3.01,'#e4d8bf');
        strip(3.8,8,'#65757a');strip(4.1,4.17,'#e5bf7d');
        for(let z=9;z>=0;z--)for(const s of [-1,1])for(const dir of [-1,1]){
          const x=s*3.38, y=(1+z*2.42)*dir;
          const plant=(w,b,h,color)=>face([walk(x-w,y,b),walk(x+w,y,b),walk(x+w,y,b+h),walk(x-w,y,b+h)],color);
          plant(.119,0,3.31,'#584e3e');plant(1.6,2.56,1.55,'#40704e');plant(1.87,3.35,1.43,'#58863b');
          plant(1.36,4.43,1,'#85a64c');
        }
      } else if(key==='lawn'){
        const sculpture=plane(0,-1.4,1,0);
        for(let k of [1.42,8.8]) {
          flat(k-.84,-2.14,k+.85,-.79,0,'#758c4d');
          face([project(k-.34,-1.46,.02),project(k+.34,-1.46,.02),
            project(k+.91,-1.46,2.45),project(k-.94,-1.46,2.72)],k<5?'#693930':'#884336');
          for(let j=0;j<4;j++)sculpture(k-.38,k+.39,1.46+j*.26,1.475+j*.26,'#bd9075');
        }
        for (let x of [3.24,5.7,7.3]){
          sculpture(x-.124,x+.123,0,3.9,'#534437');
          sculpture(x-1.14,x+1.38,2.26,4.12,'#476c45');sculpture(x-.72,x+.9,3.74,5,'#78994a');
        }
      } else if(key==='rain'){
        const shop=plane(0,-.86,1,0);
        flat(-18,-.7,25,6.42,0,wet?'#7d8896':'#aaa59f');
        for(let x=-7;x<=18;x+=.71)flat(x,-.52,x+.012,6.54,0,'#616d7b65');
        for(let y=-.5;y<6.6;y+=.64)flat(-18,y,25,y+.012,0,'#616d7b65');
        flat(-18,4.68,18,5.04,0,'#c6a15b');flat(8.82,-.26,9.22,6.6,0,'#c6a15b');
        flat(-18,6.63,25,15,0,'#555d67');
        for(let x=6;x<10;x+=.83)flat(x,6.72,x+.41,12,0,'#d9d8cb');
        for(let i=-2;i<=3;i++){
          const a=i*4.7;
          shop(a,a+4.68,0,6,i%2?'#9e9288':'#85838b');
          shop(a+.12,a+4.57,.15,2.34,wet?'#445568':'#5b6471');
          for(let x=a+.25;x<a+4.6;x+=.81)shop(x,x+.073,.12,2.43,'#c7c6c6');
          shop(a+.04,a+4.62,2.27,2.98,i===0?'#70558a':i===1?'#b4ae69':'#4e667e');
          shop(a+.61,a+3.76,3.28,4.86,'#526577');
          shop(a+.38,a+2.84,.31,.44,'#b3aaa1');shop(a+.38,a+2.84,.53,1.03,'#81949b');
        }
        shop(1.62,3.15,2.49,2.76,'#b6ca42');shop(1.02,3.58,2.12,2.36,'#453a4e');
        shop(8.68,8.84,0,6,'#555354');
      } else if(key==='pond'){
        flat(-40,-6.9,45,-.65,0,'#679a9e');
        for(let i=0;i<46;i++) {
          const x=(i*2.69)%17-3,y=-1-(i*3.7)%5.7;
          flat(x,y,x+.25+(i%4)*.18,y+.037,0,i%3?'#87b7b9':'#a5ccbf');
        }
        const bridge=plane(0,-5.9,1,0);
        for (let i=-14;i<23;i++)bridge(i,i+.09,0,1.45,'#6d4b38');
        for (let z of [.31,.72,1.31]) bridge(-14,23,z,z+.087,'#976a4e');
        for (let k=-9;k<=9;k++) {
          ctx.beginPath();
          for(let j=0;j<=14;j++) {
            const t=j/14,p=project(6.55+k*.21*t,-4.6,.09+4*t*(1-t)*(1.72-.117*Math.abs(k)));
            if(p.depth>.15)ctx.lineTo(p.x,p.y);
          }
          ctx.lineWidth=1.5;ctx.strokeStyle='#e8fbffc4';ctx.stroke();
        }
      } else if(key==='field') {
        flat(-48,-4,48,.87,0,'#be735c');
        for(let n=-4;n<1;n++)flat(-48,n-.17,48,n-.115,0,'#f6e6d2');
        flat(-48,1,48,1.12,0,'#e2e9c9');
        const fence=plane(0,-4.2,1,0);
        for(let n=-14;n<23;n+=1.8)fence(n,n+.062,0,1.55,'#4d706f');
        for(let n of [.45,1.46])fence(-14,23,n,n+.065,'#668480');
        for(let y=7.3;y<8.6;y+=.4){
          const seats=plane(0,y,1,0), h=(y-7.3)*.75;
          seats(-10,20,h,h+.28,'#85959a');
          for(let i=-10;i<20;i+=.62)seats(i,i+.56,h+.28,h+.49,i%4>0?'#49749a':'#91afc8');
        }
        flat(-32,6.55,32,7.35,0,'#baa18b');
      } else if(key==='library-front'||key==='dorm-front'){
        const outer=plane(0,-.18,1,0);
        outer(-12,22,0,8,wet?'#697887':key==='dorm-front'?'#925c48':'#b8afa4');
        if(key==='dorm-front') for(let x=-8;x<18;x+=1.4)outer(x,x+.84,3.75,5.61,'#c6d9e2');
        if(key==='library-front'){
          outer(-12,22,0,10,wet?'#587581':'#77a2a5');
          for(let x=-12;x<22;x+=1.08)outer(x,x+.038,0,10,wet?'#889a9e':'#acc4ba');
          for(let z=0;z<10;z+=.62){
            outer(-12,22,z,z+.073,wet?'#bbbec0':'#d9d9ce');
            outer(-12,22,z+.073,z+.17,'#384d574d');
          }
          outer(2.43,7.47,.06,6.15,wet?'#394f5a':'#4a747b');
          for(let x of [2.19,7.39])outer(x,x+.32,0,6.22,'#dcdad1');
          outer(2.19,7.71,6.03,6.35,'#dcdad1');
          for(let x of [-.45,8.2])flat(x,0,x+2.92,4.25,0,wet?'#6d8057':'#a5aa6d');
          // The entrance has a central tactile strip on an ochre path, flanked by white kerbs.
          flat(2.46,.22,7.46,8,0,wet?'#85634e':'#bd8248');
          for(const x of [2.39,7.40])flat(x,.22,x+.13,8,0,'#e7e4de');
          flat(4.76,.22,5.16,8,0,wet?'#bc9954':'#ffda7e');
          for(let y=.3;y<8;y+=.39)flat(4.76,y,5.16,y+.013,0,'#87642970');
          return;
        }
        outer(.65,9.35,.12,2.92,wet?'#364a59':'#455d69');
        for(let i=1;i<9;i+=.95)outer(i,i+.042,.12,2.92,'#b7c7cb');
        outer(.18,9.8,2.77,3.42,'#425a68');outer(.18,9.8,2.76,2.86,'#e7e0cf');
        for(let x of [-.3,9.63])outer(x,x+.6,0,7,'#c8c3b9');
        for(let y=.35;y<6;y+=.74)flat(-9,y,18,y+.018,0,'#61778166');
      } else {
        flat(-42,-5,52,.7,0,wet?'#495c6b':'#929a9d');
        for(let x=-15;x<25;x+=1.75)flat(x,-1.4,x+1.1,-1.32,0,'#ebd09e');
        flat(-28,.7,32,.87,0,'#d8d5c8');
        if(wet)for(let i=0;i<30;i++)flat(-4+i*.62,.95+(i%3)*.79,-3.93+i*.62,5.32,0,'#d0dee026');
      }
      return;
    }
    const [left,right,back,front,h] = key==='dorm'?[2.63,7.37,-.06,6.2,2.68]:
      key==='classroom'?[-.12,8.87,-.08,6.2,2.85]:['hallway','institute'].includes(key)?[2.55,7.45,-6,10,2.9]:
      [-.21,10.25,-.26,6.45,3.22];
    if (dark) flat(-1,-1,2.2,8,0,'#96735c');
    if (key==='library') {
      flat(1.55,-.35,3,7,0,'#5998b9');flat(1.55,4.95,12,6.8,0,'#71a5ba');
    }
    if(key!=='dorm'){
      for(let x=left;x<right;x+=dark?.55:1.06)flat(x,back,x+.009,front,0,'#4d392a21');
      for(let y=back;y<front;y+=dark?2.2:1.06)flat(left,y,right,y+.009,0,'#4d392a22');
    }else{
      for(let x=left;x<right;x+=.075)flat(x,back,x+.009,front,0,'#313d531d');
    }
    // Window light on the floor stays put when the camera turns.
    if(!night&&['dorm','cafe','classroom','library','canteen'].includes(key)){
      for(let i=0;i<4;i++){
        const a=dark?[0,1+i*.97]:[left+.65+i*(right-left)*.21,0];
        const end=dark?[2.55,.89]:[(right-left)*.195,2.35];
        flat(...a,a[0]+end[0],a[1]+end[1],0,'#fff6cf33');
      }
    }
    if(eye.z<h){
      flat(left,back,right,front,h,ceiling);
      const narrow=key==='dorm'||key==='hallway';
      for(let y=back+.56;y<front;y+=dark?.91:1.88) {
        for(let x=narrow?4.64:left+.6;x<right;x+=narrow?4:dark?1.12:2.4) {
          const w=dark?.14:narrow?.72:1.85;
          flat(x-.04,y-.04,x+w+.04,y+(dark?.18:.39),h-.026,dark?'#846a58':'#c7c6bf');
          flat(x,y,x+w,y+(dark?.14:.35),h-.028,night?'#98a1b1':dark?'#ffdda3':'#fffefa');
        }
      }
    }
    const wall=(side,x,y,dx,dy,length)=>{
      const f=plane(x,y,dx,dy);
      const paint=night?'#727e95':dark?'#6c615e':key==='canteen'&&side==='north'?'#963134':
        key==='library'?'#eae9df':key==='classroom'?'#e6dfce':key==='dorm'?'#ddcbb4':'#e4e1da';
      f(0,length,0,h,paint);
      f(0,length,0,.11,night?'#48546a':'#83796e');
      f(0,length,h-.09,h,dark?'#382e30':night?'#657085':'#c1b9aa');
      if(key==='concert') {
        for(let z=.14;z<h;z+=.16)f(0,length,z,z+.012,'#4e4540');
        for(let i=0;i<length;i+=.44)for(let j=0;j<10;j++){
          f(i,i+.012,.14+j*.32,.30+j*.32,'#54493e');
          f(i+.22,i+.233,.30+j*.32,.46+j*.32,'#54493e');
        }
      }else if(dark) {
        if(side==='north'){
          f(.26,length-.45,.12,2.76,'#c59763');
          for(let i=.32;i<length-.47;i+=.24) f(i,i+.014,.12,2.76,'#a67e54');
          f(4.84,9.16,.95,2.33,'#423430');f(4.96,9.04,1.03,2.21,'#936c50');
          f(5,9,1.42,1.48,'#55443d');f(5,9,2.08,2.13,'#ffdfa3');
          for(let i=5;i<8.8;i+=.37)f(i,i+.2,1.5,1.64+(i%1)*.2,'#ddd0b9');
          for(let i=.41;i<4.6;i+=.84)f(i,i+.72,.21,2.28,'#ecce9a');
        }else{
          for(let z=.2;z<h;z+=.18)f(0,length,z,z+.013,'#514847');
          for(let i=0;i<length;i+=.62)for(let j=0;j<8;j++){
            f(i,i+.01,.2+j*.36,.38+j*.36,'#584e4c');f(i+.31,i+.32,.38+j*.36,.56+j*.36,'#584e4c');
          }
        }
      }else if(key==='canteen' && side==='east'){
        f(0,length,0,2.85,'#956653');f(0,length,1,2.27,'#3b393a');
        for(let i=.12;i<length;i+=2.02){
          f(i,i+.12,.6,2.35,'#af856a');f(i+.12,i+1.84,.13,1.03,'#d9d2c7');
          f(i+.22,i+1.81,2.1,2.26,'#292b31');f(i+.72,i+1.26,2.15,2.19,'#ebe7d4');
        }
        f(.06,length,2.6,2.68,'#fce3bc');
      }else if(key==='dorm'){
        for(let i=.12;i<length;i+=.92)f(i,i+.012,.09,h-.1,night?'#667389':'#bead99');
        if(side==='north') {
          f(.31,length-.31,0,h-.18,night?'#5a6274':'#b5a493');
          for(let i of [.59,length-1.38])for(let j=0;j<8;j++)
            f(i+j*.094,i+j*.094+.077,.1,h-.21,night?'#525e72':['#e0d4c6','#cdc1b4'][j%2]);
        }
        if(side==='east'||side==='west'){
          f(2.22,4.74,.9,1.92,night?'#566581':'#ba9a79');
          f(2.22,4.74,1.87,1.95,night?'#8791a1':'#fff1cb');
          f(2.22,4.74,2,2.45,night?'#354559':'#827061');
          for(let i=2.22;i<=4.78;i+=.62)f(i,i+.037,1.97,2.46,night?'#6f7487':'#ddc8ae');
        }
      }else if(key==='classroom'){
        f(0,length,.1,.78,'#ae8b64');f(0,length,.77,.8,'#77624f');
        for(let u=.03;u<length;u+=.78)f(u,u+.018,.11,.76,'#967455');
        if(side==='east')f(.34,length-.4,.82,h-.08,'#f6f3eb');
      }else if(key==='lobby'){
        f(0,length,.1,h-.12,'#d3c5b8');
        for(let i=0;i<length;i+=1.16)f(i,i+.015,.1,h-.12,'#bdb0a3');
        if(side==='north') {
          f(0,2.22,.1,h,'#c79f75');f(3.07,4.71,2.2,2.28,'#fff7cf');
          f(6.46,9.94,.03,2.85,'#adc4c2');f(6.46,9.94,.1,.84,'#71986e');
          for(let x of [6.46,7.6,8.79,9.88])f(x,x+.064,0,2.84,'#e6e4dc');
        }
      }else if(key==='institute'){
        f(0,length,.12,h-.14,'#d5ccbe');
        if(side==='south'||side==='north'||side==='west'){
          f(.16,length-.14,.11,2.66,'#77969c');f(.16,length-.14,.21,.77,'#4b7a70');
          for(let i=.16;i<length;i+=.86)f(i,i+.046,.12,2.66,'#334e51');
          for(let j of [.85,1.86,2.16])f(.15,length-.14,j,j+.035,'#384956');
          f(.2,length-.2,2.17,2.55,'#426669');f(length*.26,length*.74,2.3,2.42,'#c8d1c6');
        }
      }else if(key==='hallway'){
        f(0,length,.1,1.04,'#a58d78');
        if(side==='north') {
          f(length/2-.65,length/2+.65,0,2.28,'#6a6969');
          f(length/2-.23,length/2+.23,2.34,2.47,'#4d9777');
        }else if(side!=='south'){
          for(let i=1;i<length-1;i+=3.48){
            f(i,i+1.07,.02,2.23,'#756c68');f(i+.065,i+1,.02,2.16,'#c7c2bd');
            f(i+.71,i+.95,1.1,1.19,'#494e53');f(i+.34,i+.8,1.65,1.81,'#f4f0e8');
          }
        }
      }else if(key==='store'){
        f(0,length,2.48,2.77,'#aec344');f(0,length,2.41,2.47,'#556748');
        for(let z=.31;z<2.21;z+=.44) {
          f(0,length,z,z+.04,'#c1c3b6');
          for(let i=0;i<length;i+=.4) f(i,i+.32,z+.055,z+.33,['#fffaf6','#ebc8af','#98bdb7','#f2dfb6'][Math.floor(i*5+z)%4]);
        }
      }else if(key==='library'){
        f(0,length,.11,.79,'#b48d60');
        if(side==='south'||side==='east') {
          f(.1,length-.1,.92,2.53,'#b8834b');
          for(let z=1;z<2.51;z+=.1)f(.11,length-.11,z,z+.057,'#e5ad6b');
        }
      }
    };
    // Cull the wall pierced by the camera, never relocate a window to another wall.
    if(eye.y>back) wall('north',left,back,1,0,right-left);
    if(eye.y<front) wall('south',left,front,1,0,right-left);
    if(eye.x>left) wall('west',left,back,0,1,front-back);
    if(eye.x<right) wall('east',right,back,0,1,front-back);
  }
  root.StudioLocations={site,references,cardReferences,draw};
})(globalThis);
