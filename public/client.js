const $ = id => document.getElementById(id);
const socket = io();
const screens = ["homeScreen","soloScreen","multiScreen","roomScreen","gameScreen","resultsScreen"];
let mode = "solo", roomCode = null, roomState = null, isHost = false;
let target = null, stream = null, capturedBlob = null, capturedData = null;
let timerInterval = null, secondsLeft = 60, roundSeconds = 60, soloAttempts = 0;
let roundLive = false, submittedRound = false, foundHex = null, cdTimer = null, soloStreak = 0, soloBest = 0, currentScore = null, waitingForRoomResults = false;
const STORE_KEY = "zaustaviteMomenat.solo.v1";
const paletteNames = [
  ["crvena",0,15],["narandžasta",16,40],["žuta",41,65],["zelena",66,160],
  ["tirkizna",161,195],["plava",196,250],["ljubičasta",251,285],["roze",286,345],["crvena",346,359]
];

function showScreen(id) {
  screens.forEach(s => $(s).classList.toggle("active", s === id));
  window.scrollTo({top:0,behavior:"smooth"});
}
function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove("show"), 2500);
}
function loadStore() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {scores:[],attempts:0,streak:0}; }
  catch { return {scores:[],attempts:0,streak:0}; }
}
function saveStore(data) { try{localStorage.setItem(STORE_KEY, JSON.stringify(data));}catch{toast("Nije moguće sačuvati rezultat (puna memorija preglednika).");} }
function renderLeaderboard() {
  const data = loadStore(); const scores = data.scores || [];
  $("bestScore").innerHTML = `${scores.length ? scores[0].score.toFixed(1) : "--"}<i>${scores.length ? "%" : ""}</i>`;
  $("attemptCount").textContent = data.attempts || 0;
  $("streakCount").textContent = data.streak || 0;
  $("leaderboard").innerHTML = "";
  if (!scores.length) {
    $("leaderboard").innerHTML = '<div class="empty-board">Još nema fotografija.<br>Započni prvi izazov i napravi svoj rekord.</div>';
    return;
  }
  scores.slice(0,5).forEach((item,i) => {
    const row = document.createElement("div"); row.className = "leader-row";
    const img = document.createElement("img"); img.className="leader-thumb"; img.src=item.photo; img.alt="Tvoja fotografija";
    const rank = document.createElement("span"); rank.className="rank"+(i===0?" gold":""); rank.textContent="#"+(i+1);
    const meta=document.createElement("div");meta.className="leader-meta";
    const b=document.createElement("b");b.textContent=item.colorName;
    const sm=document.createElement("small");sm.textContent=new Date(item.date).toLocaleDateString("bs-BA");
    meta.append(b,sm);
    const score=document.createElement("strong");score.className="leader-score";score.textContent=item.score.toFixed(1)+"%";
    const del=document.createElement("button");del.className="delete-score";del.textContent="×";del.title="Obriši fotografiju";
    del.addEventListener("click",()=>{const d=loadStore();d.scores=d.scores.filter(x=>x.id!==item.id);saveStore(d);renderLeaderboard();toast("Rezultat je obrisan.");});
    row.append(rank,img,meta,score,del);$("leaderboard").append(row);
  });
}
function colorName(t){
  const {h,s,l}=t;
  let n=(l<45&&h>=10&&h<50)?"smeđa":(paletteNames.find(x=>h>=x[1]&&h<=x[2])?.[0]||"boja");
  if(n==="smeđa"||n==="roze") return n;
  return (l<40?"tamno":l>62?"svijetlo":"")+n;
}
function beep(f=660,d=.08){try{const a=beep.c||(beep.c=new (window.AudioContext||window.webkitAudioContext)());const o=a.createOscillator(),g=a.createGain();o.frequency.value=f;g.gain.value=.05;o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+d);}catch{}}
function runCountdown(ms,done){
  const el=$("countdown");if(ms<=300){done();return;}
  const end=Date.now()+ms;let last=0;clearInterval(cdTimer);
  const t=()=>{const left=Math.ceil((end-Date.now())/1000);
    if(left<=0){clearInterval(cdTimer);el.hidden=true;beep(990,.18);done();return;}
    if(left!==last){last=left;el.hidden=false;el.textContent=left;el.classList.remove("pop");void el.offsetWidth;el.classList.add("pop");beep(520);}};
  t();cdTimer=setInterval(t,150);
}
function randomTarget() {
  const h=Math.floor(Math.random()*360),s=48+Math.floor(Math.random()*43),l=31+Math.floor(Math.random()*39);
  return {h,s,l,hex:hslToHex(h,s,l),name:colorName({h,s,l})};
}
function hslToHex(h,s,l) {
  s/=100;l/=100;const k=n=>(n+h/30)%12,a=s*Math.min(l,1-l);
  const f=n=>Math.round(255*(l-a*Math.max(-1,Math.min(k(n)-3,Math.min(9-k(n),1))))).toString(16).padStart(2,"0");
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}
function hexRgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
function setTarget(t) {
  target=t;if(!t.name)t.name=colorName(t);$("targetName").textContent=t.name[0].toUpperCase()+t.name.slice(1);
  $("targetHex").textContent=t.hex;$("targetSwatch").style.background=t.hex;
}
function startTimer(seconds, onEnd, total=seconds) {
  clearInterval(timerInterval);secondsLeft=seconds;const start=Date.now(),duration=seconds*1000;
  const circle=$("timerProgress"),circ=2*Math.PI*27;circle.style.strokeDasharray=circ;circle.style.strokeDashoffset=0;
  const tick=()=>{const left=Math.max(0,Math.ceil((duration-(Date.now()-start))/1000));secondsLeft=left;
    $("timerText").textContent=left;circle.style.strokeDashoffset=circ*(1-left/total);$("timerText").classList.toggle("danger",left<=10);if(left<=5&&left>0&&roundLive)beep(440,.05);
    if(left<=0){clearInterval(timerInterval);onEnd();}};
  tick();timerInterval=setInterval(tick,200);
}
function stopCamera() {
  if(stream){stream.getTracks().forEach(t=>t.stop());stream=null;}
  $("cameraVideo").srcObject=null;
}
async function enableCamera() {
  try {
    if(!navigator.mediaDevices?.getUserMedia) throw new Error("Kamera nije dostupna. Otvori igru preko HTTPS adrese.");
    stopCamera();
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:960}},audio:false});
    $("cameraVideo").srcObject=stream;await $("cameraVideo").play();
    $("cameraPlaceholder").hidden=true;$("captureBtn").disabled=false;
  } catch(e) { toast(e.message.includes("Permission")?"Dozvoli pristup kameri u postavkama preglednika.":e.message||"Ne mogu otvoriti kameru."); }
}
function startGame(which) {
  mode=which;capturedBlob=null;capturedData=null;currentScore=null;
  $("photoCanvas").hidden=true;$("cameraVideo").hidden=false;$("analysisResult").hidden=true;
  $("retakeBtn").hidden=true;$("submitPhotoBtn").disabled=true;$("captureBtn").disabled=true;
  $("cameraPlaceholder").hidden=false;$("cameraVideo").hidden=false;
  $("gameModeLabel").textContent=which==="solo"?"SOLO IZAZOV":"MULTIPLAYER SOBA";
  $("roundLabel").textContent=which==="solo"?"RUNDA 1":`RUNDA ${roomState?.round||1}/${roomState?.totalRounds||1}`;
  roundSeconds=which==="solo"?60:(roomState?.seconds||60);
  target=which==="solo"?randomTarget():(roomState?.target||randomTarget());setTarget(target);
  showScreen("gameScreen");
  roundLive=false;submittedRound=false;
  const startIn=which==="solo"?3000:(roomState?.startIn||0);
  const remainSec=which==="solo"?roundSeconds:Math.max(1,Math.ceil(((roomState?.remaining||roundSeconds*1000)-startIn)/1000));
  $("timerText").textContent=remainSec;$("timerText").classList.remove("danger");
  const onEnd=()=>{roundLive=false;
    if(mode==="solo"){capturedData?submitSolo():finishSoloWithoutPhoto();}
    else{(capturedData&&!submittedRound)?submitMultiplayer():submitTimeout();}};
  runCountdown(startIn,()=>{roundLive=true;startTimer(remainSec,onEnd,roundSeconds);});
  enableCamera();
}
function capturePhoto() {
  if(!roundLive){toast("Sačekaj početak runde.");return;}
  const video=$("cameraVideo");if(!video.videoWidth){toast("Kamera još nije spremna.");return;}
  const canvas=$("photoCanvas"),ctx=canvas.getContext("2d");
  const side=Math.min(video.videoWidth,video.videoHeight);
  const sx=(video.videoWidth-side)/2,sy=(video.videoHeight-side)/2;
  canvas.width=480;canvas.height=480;ctx.drawImage(video,sx,sy,side,side,0,0,480,480);
  capturedData=canvas.toDataURL("image/jpeg",.78);capturedBlob=capturedData;
  $("cameraVideo").hidden=true;canvas.hidden=false;$("captureBtn").disabled=true;
  $("retakeBtn").hidden=false;$("submitPhotoBtn").disabled=false;
  analyzePhoto(canvas);
}
function rgbToLab(r,g,b) {
  r/=255;g/=255;b/=255;
  const lin=v=>v>0.04045?Math.pow((v+0.055)/1.055,2.4):v/12.92;
  r=lin(r);g=lin(g);b=lin(b);
  let x=(r*.4124+g*.3576+b*.1805)/.95047;
  let y=(r*.2126+g*.7152+b*.0722)/1;
  let z=(r*.0193+g*.1192+b*.9505)/1.08883;
  const f=v=>v>0.008856?Math.cbrt(v):(7.787*v+16/116);
  x=f(x);y=f(y);z=f(z);
  return [116*y-16,500*(x-y),200*(y-z)];
}
function analyzePhoto(canvas) {
  const W=canvas.width,d=canvas.getContext("2d",{willReadFrequently:true}).getImageData(0,0,W,W).data;
  const tl=rgbToLab(...hexRgb(target.hex)),s0=Math.floor(W*.2),e0=Math.floor(W*.8),bins=new Map(),labs=[];
  const dE=(a,b)=>Math.sqrt((.6*(a[0]-b[0]))**2+(a[1]-b[1])**2+(a[2]-b[2])**2);
  for(let y=s0;y<e0;y+=3)for(let x=s0;x<e0;x+=3){
    const i=(y*W+x)*4,r=d[i],g=d[i+1],b=d[i+2],lum=(r+g+b)/3;if(lum<12||lum>248)continue;
    const lab=rgbToLab(r,g,b),k=(lab[0]/10|0)+","+(lab[1]/10|0)+","+(lab[2]/10|0);
    const c=bins.get(k)||{n:0,r:0,g:0,b:0};c.n++;c.r+=r;c.g+=g;c.b+=b;bins.set(k,c);labs.push(lab);
  }
  let best=null;for(const c of bins.values())if(!best||c.n>best.n)best=c;
  if(!best){currentScore=0;foundHex=null;}else{
    const rgb=[best.r,best.g,best.b].map(v=>Math.round(v/best.n));
    foundHex="#"+rgb.map(v=>v.toString(16).padStart(2,"0")).join("").toUpperCase();
    const s1=Math.max(0,100-dE(rgbToLab(...rgb),tl)*1.9);
    const cov=labs.filter(l=>dE(l,tl)<16).length/labs.length*100;
    currentScore=Math.max(0,Math.min(100,s1*.75+cov*.25));
  }
  $("analysisResult").hidden=false;
  $("analysisResult").innerHTML=`<div><small>PROCJENJENA SLIČNOST</small><br><strong>${currentScore.toFixed(1)}%</strong></div><div class="cmp"><i style="background:${target.hex}" title="Tražena"></i><i style="background:${foundHex||"#333"}" title="Tvoja"></i></div><small>Tražena → tvoja dominantna boja ${foundHex||""}</small>`;
  if(navigator.vibrate)navigator.vibrate(currentScore>=75?[40,40,40]:30);
}
function finishSoloWithoutPhoto() {
  stopCamera();clearInterval(timerInterval);toast("Vrijeme je isteklo. Sljedeći put ćeš biti brži!");
  const data=loadStore();data.attempts=(data.attempts||0)+1;data.streak=0;saveStore(data);soloStreak=0;
  showSoloSummary(0,null);
}
function submitSolo() {
  if(currentScore===null||!capturedData)return;
  clearInterval(timerInterval);stopCamera();
  const data=loadStore();data.attempts=(data.attempts||0)+1;data.streak=(data.streak||0)+1;
  data.scores.push({id:Date.now()+"-"+Math.random().toString(36).slice(2),score:currentScore,photo:capturedData,colorName:target.name,date:new Date().toISOString(),hex:target.hex});
  data.scores.sort((a,b)=>b.score-a.score);data.scores=data.scores.slice(0,5);saveStore(data);
  soloAttempts=data.attempts;soloStreak=data.streak;renderLeaderboard();showSoloSummary(currentScore,capturedData);
}
function showSoloSummary(score,photo) {
  $("resultsTitle").textContent=score?"Dobar ulov!":"Vrijeme je isteklo";
  $("resultsContent").innerHTML=`<div class="results-hero"><div class="results-big">${score.toFixed(1)}%</div><div><b>${score>=90?"Nevjerovatna preciznost!":score>=75?"Odličan pogodak!":score>=50?"Dobar pokušaj!":"Svaki pokušaj je trening."}</b><p>Tražena boja: ${target.hex} · ${target.name}</p></div></div>${photo?`<div class="result-card"><span class="result-place">✓</span><img src="${photo}" alt="Tvoj ulov"><div class="result-info"><b>Tvoj pronađeni predmet</b><small>Sačuvano u najboljih 5 ako je rezultat dovoljno visok</small></div><strong class="result-score">${score.toFixed(1)}%</strong></div>`:"<div class='empty-board'>Nema fotografije za ovu rundu.</div>"}`;
  $("nextRoundBtn").textContent="Igraj ponovo ↗";$("nextRoundBtn").onclick=()=>startGame("solo");
  showScreen("resultsScreen");
}
function submitTimeout() {
  if(submittedRound)return;submittedRound=true;
  stopCamera();clearInterval(timerInterval);
  socket.emit("round:submit",{code:roomCode,similarity:0,photo:null,color:""},()=>{});
  $("cameraPlaceholder").hidden=false;toast("Vrijeme je isteklo.");
}
function submitMultiplayer() {
  if(currentScore===null||!capturedData)return;
  clearInterval(timerInterval);stopCamera();submittedRound=true;$("submitPhotoBtn").disabled=true;
  socket.emit("round:submit",{code:roomCode,similarity:currentScore,photo:capturedData,color:foundHex||target.hex},res=>{
    if(!res?.ok){submittedRound=false;toast(res?.error||"Fotografija nije poslata.");}
    else {$("analysisResult").innerHTML="<div><small>FOTOGRAFIJA POSLANA</small><br><strong>✓</strong></div><small>Čekamo ostale igrače...</small>";}
  });
}
function renderRoom(room) {
  roomState=room;$("roomCode").textContent=room.code;$("playerCount").textContent=room.players.length;
  $("roomStatus").textContent=room.status==="lobby"?"ČEKA SE":room.status==="playing"?"U TOKU":room.status==="results"?"REZULTATI":"ZAVRŠENO";
  $("playersList").innerHTML="";
  room.players.forEach((p,i)=>{
    const el=document.createElement("div");el.className="player-chip";
    const av=document.createElement("span");av.className="player-avatar";av.textContent=(p.name||"?")[0].toUpperCase();
    const name=document.createElement("b");name.textContent=p.name;
    el.append(av,name);if(p.id===room.hostId){const host=document.createElement("span");host.className="host-mark";host.textContent="★";el.append(host);}
    if(p.submitted){const ok=document.createElement("span");ok.className="host-mark";ok.textContent="✓";el.append(ok);}
    $("playersList").append(el);
  });
  isHost=room.hostId===socket.id;
  $("startRoomBtn").hidden=!isHost||room.status!=="lobby";
  $("hostHint").textContent=isHost?"Kada su svi u sobi, pokreni igru.":"Čekaš domaćina da pokrene igru.";
  if(room.status==="results"&&$("resultsScreen").classList.contains("active"))$("nextRoundBtn").hidden=!isHost;
  if(room.status==="playing"&&$("gameScreen").classList.contains("active")===false){
    startGame("multi");
  }
}
function showMultiResults(data) {
  clearInterval(timerInterval);stopCamera();showScreen("resultsScreen");
  $("resultsTitle").textContent=`Rezultati runde ${data.round}`;
  const ranking=data.ranking||[];
  $("resultsContent").innerHTML=`<div class="results-hero"><div class="results-big">✳</div><div><b>${ranking[0]?.name||"Nema pobjednika"}</b><p>Najbolji pogodak ove runde</p></div></div><div class="result-list" id="resultList"></div>`;
  const list=$("resultList");
  ranking.forEach((p,i)=>{
    const card=document.createElement("div");card.className="result-card";
    const place=document.createElement("span");place.className="result-place";place.textContent="#"+(i+1);
    const img=document.createElement("img");if(p.photo)img.src=p.photo;else img.alt="Nema fotografije";
    const info=document.createElement("div");info.className="result-info";
    const b=document.createElement("b");b.textContent=p.name;
    const sm=document.createElement("small");sm.textContent=p.submitted?`Pronađeni predmet · +${p.gained} bodova`:"Nije predao fotografiju";
    info.append(b,sm);
    const score=document.createElement("strong");score.className="result-score";score.textContent=(p.similarity??0).toFixed(1)+"%";
    card.append(place,img,info,score);list.append(card);
  });
  $("nextRoundBtn").hidden=!isHost;
  $("nextRoundBtn").textContent=data.round>=data.totalRounds?"Završi igru":"Sljedeća runda ↗";
  $("nextRoundBtn").onclick=()=>socket.emit("round:next",{code:roomCode},res=>{if(!res?.ok)toast("Ne mogu pokrenuti sljedeću rundu.");});
}
function showGameFinished(data) {
  $("resultsTitle").textContent="Konačni poredak";
  $("resultsContent").innerHTML=`<div class="results-hero"><div class="results-big">♛</div><div><b>${data.players[0]?.name||"Ekipa"}</b><p>Pobjednik cijele igre</p></div></div><div class="result-list">${data.players.map((p,i)=>`<div class="result-card"><span class="result-place">#${i+1}</span><div></div><div class="result-info"><b>${escapeHtml(p.name)}</b><small>${p.score} bodova</small></div><strong class="result-score">${p.score}</strong></div>`).join("")}</div>`;
  $("nextRoundBtn").hidden=true;
}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

$("soloBtn").onclick=()=>{renderLeaderboard();showScreen("soloScreen");};
$("multiBtn").onclick=()=>showScreen("multiScreen");
function goHome(){clearInterval(timerInterval);clearInterval(cdTimer);$("countdown").hidden=true;roundLive=false;stopCamera();
  if(roomCode){socket.emit("room:leave",{code:roomCode});roomCode=null;roomState=null;isHost=false;}
  showScreen("homeScreen");}
document.querySelectorAll("[data-home]").forEach(b=>b.onclick=goHome);
$("homeBrand").onclick=e=>{e.preventDefault();goHome();};
$("fileInput").onchange=e=>{const f=e.target.files[0];e.target.value="";if(!f)return;if(!roundLive){toast("Sačekaj početak runde.");return;}
  const img=new Image();img.onload=()=>{const c=$("photoCanvas"),s=Math.min(img.width,img.height);c.width=c.height=480;
    c.getContext("2d").drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,480,480);URL.revokeObjectURL(img.src);
    capturedData=c.toDataURL("image/jpeg",.78);$("cameraVideo").hidden=true;c.hidden=false;$("cameraPlaceholder").hidden=true;
    $("captureBtn").disabled=true;$("retakeBtn").hidden=false;$("submitPhotoBtn").disabled=false;analyzePhoto(c);};
  img.src=URL.createObjectURL(f);};
$("startSoloBtn").onclick=()=>startGame("solo");
$("enableCameraBtn").onclick=enableCamera;
$("captureBtn").onclick=capturePhoto;
$("retakeBtn").onclick=()=>{capturedData=null;currentScore=null;$("photoCanvas").hidden=true;$("cameraVideo").hidden=false;$("retakeBtn").hidden=true;$("submitPhotoBtn").disabled=true;$("analysisResult").hidden=true;$("cameraPlaceholder").hidden=!!stream;$("captureBtn").disabled=!stream;};
$("submitPhotoBtn").onclick=()=>mode==="solo"?submitSolo():submitMultiplayer();
$("createRoomBtn").onclick=()=>{
  $("roomError").textContent="";
  socket.emit("room:create",{name:$("hostName").value||"Igrač",seconds:$("roundLength").value,rounds:$("roundCount").value},res=>{
    if(!res?.ok){$("roomError").textContent=res?.error||"Greška pri kreiranju sobe.";return;}
    roomCode=res.code;roomState=res.room;isHost=true;showScreen("roomScreen");renderRoom(res.room);
  });
};
$("joinRoomBtn").onclick=()=>{
  $("roomError").textContent="";
  socket.emit("room:join",{code:$("joinCode").value,name:$("joinName").value||"Igrač"},res=>{
    if(!res?.ok){$("roomError").textContent=res?.error||"Ne mogu se pridružiti.";return;}
    roomCode=res.room.code;showScreen("roomScreen");renderRoom(res.room);
  });
};
$("joinCode").addEventListener("input",e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,5));
$("copyCodeBtn").onclick=async()=>{try{await navigator.clipboard.writeText(roomCode);toast("Kod sobe je kopiran.");}catch{toast("Kod sobe: "+roomCode);}};
$("startRoomBtn").onclick=()=>socket.emit("room:start",{code:roomCode},res=>{if(!res?.ok)toast(res?.error||"Ne mogu pokrenuti igru.");});
socket.on("room:update",room=>{if(roomCode===room.code){renderRoom(room);}});
socket.on("round:results",showMultiResults);
socket.on("game:finished",showGameFinished);
socket.on("connect",()=>{});
socket.on("disconnect",()=>toast("Veza je prekinuta. Pokušavam ponovo..."));
renderLeaderboard();
$("soloPreview").style.background="linear-gradient(135deg,#a78bfa,#d7f36a)";
