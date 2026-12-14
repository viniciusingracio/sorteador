(function(){
"use strict";
const $=id=>document.getElementById(id);
const TELAO=document.body.dataset.page==="telao";
const semMov=matchMedia("(prefers-reduced-motion:reduce)").matches;
const ls={
  get(k){try{return localStorage.getItem(k)}catch(e){return null}},
  set(k,v){try{localStorage.setItem(k,v)}catch(e){}},
  del(k){try{localStorage.removeItem(k)}catch(e){}}
};
const PADRAO={title:"Sorteio",prize:"",open:true,repeat:false};
let st=null,vistos=null,rolando=false,chave=null,ocupado=false,listaSig="",cfgSig="";

function cod(id){let h=2166136261;id=String(id);for(let i=0;i<id.length;i++){h^=id.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0).toString(36).toUpperCase().padStart(5,"0").slice(-5)}
function limpa(s){return String(s||"").replace(/\s+/g," ").trim().slice(0,40)}
function aviso(t){const el=$("aviso");el.textContent=t||"";el.hidden=!t}
function novoId(){
  if(crypto.randomUUID)return crypto.randomUUID();
  const a=new Uint8Array(16);crypto.getRandomValues(a);return Array.from(a,b=>b.toString(16).padStart(2,"0")).join("");
}
function meuId(){let id=ls.get("sorteio_id");if(!id){id=novoId();ls.set("sorteio_id",id)}return id}
function minha(){try{return JSON.parse(ls.get("sorteio_dentro")||"null")}catch(e){return null}}

async function api(path,body,admin){
  const h={};if(body)h["content-type"]="application/json";if(admin)h["x-admin-key"]=chave||"";
  const r=await fetch(path,{method:body?"POST":"GET",headers:h,body:body?JSON.stringify(body):undefined});
  let j=null;try{j=await r.json()}catch(e){}
  if(!r.ok){const er=new Error((j&&j.error)||"Não consegui falar com o servidor.");er.status=r.status;throw er}
  return j;
}

/* botão que pede confirmação no segundo clique */
function confirma(btn,fn){
  let armado=false,t=null;const rotulo=btn.textContent;
  btn.addEventListener("click",()=>{
    if(!armado){armado=true;btn.textContent="Confirmar?";t=setTimeout(()=>{armado=false;btn.textContent=rotulo},3500);return}
    clearTimeout(t);armado=false;btn.textContent=rotulo;fn();
  });
}

function confete(){
  if(semMov)return;
  const cv=$("confete"),ctx=cv.getContext("2d");
  const W=cv.width=innerWidth,H=cv.height=innerHeight,cores=["#ffd23f","#ff5d73","#5fe0a8","#eef1fb","#7aa2ff"];
  const ps=Array.from({length:170},()=>({x:Math.random()*W,y:-20-Math.random()*H*.5,vx:(Math.random()-.5)*5,vy:2+Math.random()*5,r:4+Math.random()*7,a:Math.random()*6.3,va:(Math.random()-.5)*.3,c:cores[Math.floor(Math.random()*cores.length)]}));
  const t0=performance.now();
  (function q(now){
    ctx.clearRect(0,0,W,H);
    if(now-t0>4500)return;
    for(const p of ps){p.x+=p.vx;p.y+=p.vy;p.vy+=.05;p.a+=p.va;ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a);ctx.fillStyle=p.c;ctx.fillRect(-p.r/2,-p.r/4,p.r,p.r/2);ctx.restore()}
    requestAnimationFrame(q);
  })(t0);
}

/* palco */
function souEu(s){return !TELAO&&!!minha()&&s.code===cod(meuId())}
function mostraGanhador(s,festa){
  $("palco").dataset.state="winner";
  const eu=souEu(s);
  $("rotulo-palco").textContent=eu?"Você ganhou!":"Ganhador(a)";
  $("nome-palco").textContent=s.name||"—";
  $("sub-palco").textContent=st&&st.config.prize?("Leva: "+st.config.prize):"";
  $("cod-palco").textContent="Nº "+s.code;
  if(festa&&(TELAO||eu))confete();
}
function palco(){
  if(rolando)return;
  if(!st){$("nome-palco").textContent="Carregando…";return}
  const ult=st.draws[st.draws.length-1];
  if(ult){mostraGanhador(ult,false);return}
  $("palco").dataset.state="idle";
  $("rotulo-palco").textContent="Próximo sorteio";
  $("nome-palco").textContent="Aguardando o sorteio";
  $("sub-palco").textContent=st.count===1?"1 pessoa inscrita":st.count+" pessoas inscritas";
  $("cod-palco").textContent="Nº —";
}
function tocaSorteio(s){
  if(rolando)return;
  if(semMov){mostraGanhador(s,true);return}
  const nomes=(st.entries||[]).map(e=>e.name).filter(Boolean);
  rolando=true;
  $("palco").dataset.state="rolling";$("rotulo-palco").textContent="Sorteando…";$("sub-palco").textContent="";$("cod-palco").textContent="Nº ·····";
  const t0=performance.now(),dur=4200;let i=0;
  (function passo(){
    const t=performance.now()-t0;
    if(t>=dur){rolando=false;mostraGanhador(s,true);desenha();return}
    $("nome-palco").textContent=nomes.length>1?nomes[Math.floor(Math.random()*nomes.length)]:"·".repeat(1+(i++%5));
    setTimeout(passo,nomes.length>1?60+Math.pow(t/dur,3)*320:260);
  })();
}

function aplica(dados){
  const draws=(dados.draws||[]).map(d=>({id:d.id,name:d.name,at:d.at,code:d.code||cod(d.entryId),entryId:d.entryId}));
  st={config:Object.assign({},PADRAO,dados.config||{}),entries:dados.entries||null,count:dados.entries?dados.entries.length:(dados.count||0),codes:dados.codes||null,draws,builtAt:dados.builtAt||0};
  const novos=vistos?draws.filter(d=>!vistos.has(d.id)):[];
  vistos=new Set(draws.map(d=>d.id));
  if(novos.length)tocaSorteio(novos[novos.length-1]);
  desenha();
}

function desenha(){
  if(!st)return;
  const c=st.config;
  $("titulo").textContent=c.title||PADRAO.title;
  document.title=(TELAO?"Telão · ":"")+(c.title||PADRAO.title);
  const pr=$("premio");pr.textContent=c.prize?("Prêmio: "+c.prize):"";pr.hidden=!c.prize;
  const sp=$("status");sp.dataset.s=c.open?"aberto":"fechado";sp.textContent=c.open?"Inscrições abertas":"Inscrições encerradas";
  palco();
  const og=$("ganhadores");og.textContent="";
  const mostrados=rolando?st.draws.slice(0,-1):st.draws;
  for(const s of mostrados){const li=document.createElement("li");li.textContent=s.name||"—";og.appendChild(li)}
  $("ganhadores-card").hidden=mostrados.length===0;
  if(TELAO)desenhaTelao();else desenhaInscricao();
}

/* ---------- página de inscrição ---------- */
function desenhaInscricao(){
  let eu=minha();
  /* o organizador removeu esta inscrição */
  if(eu&&st.codes&&st.builtAt>eu.at+15000&&st.codes.indexOf(cod(meuId()))<0){ls.del("sorteio_dentro");eu=null}
  $("dentro").hidden=!eu;
  if(eu){$("meu-nome").textContent=eu.name;$("meu-cod").textContent="Nº "+cod(meuId())}
  const fechado=!st.config.open;
  $("form").hidden=!!eu||fechado;
  const msg=$("insc-msg");
  if(!eu&&fechado){msg.textContent="As inscrições foram encerradas.";msg.hidden=false}
  else if(!msg.dataset.erro){msg.hidden=true}
}
function iniciaInscricao(){
  const eu=minha();if(eu)$("nome").value=eu.name;
  $("form").addEventListener("submit",ev=>{
    ev.preventDefault();
    const nome=limpa($("nome").value);if(!nome)return;
    const b=$("entrar"),msg=$("insc-msg");b.disabled=true;delete msg.dataset.erro;msg.hidden=true;
    api("/api/entrar",{id:meuId(),name:nome}).then(r=>{
      ls.set("sorteio_dentro",JSON.stringify({name:r.name,at:r.at}));
      if(st)desenha();else{$("dentro").hidden=false;$("form").hidden=true;$("meu-nome").textContent=r.name;$("meu-cod").textContent="Nº "+cod(meuId())}
    }).catch(e=>{msg.textContent=e.message;msg.dataset.erro="1";msg.hidden=false}).finally(()=>{b.disabled=false});
  });
  confirma($("sair"),()=>{
    api("/api/sair",{id:meuId()}).then(()=>{ls.del("sorteio_dentro");if(st)desenha()}).catch(e=>aviso(e.message));
  });
  const busca=()=>{
    if(document.hidden)return;
    api("/api/state").then(d=>{aviso("");aplica(d)}).catch(()=>{if(!st)aviso("Não consegui carregar o sorteio. Verifique sua internet.")});
  };
  busca();setInterval(busca,4000);
  document.addEventListener("visibilitychange",busca);
}

/* ---------- telão ---------- */
function ganhou(id){return st.draws.some(d=>d.entryId===id)}
function desenhaQR(){
  const url=location.origin+"/",cv=$("qr");
  $("qr-url").textContent=url.replace(/^https?:\/\//,"").replace(/\/$/,"");
  if(typeof qrcode!=="function"||!cv.hidden)return;
  try{
    const q=qrcode(0,"M");q.addData(url);q.make();
    const n=q.getModuleCount(),ctx=cv.getContext("2d"),s=Math.floor(cv.width/n),off=Math.floor((cv.width-s*n)/2);
    ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height);ctx.fillStyle="#0e1736";
    for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))ctx.fillRect(off+c*s,off+r*s,s,s);
    cv.hidden=false;
  }catch(e){}
}
function desenhaTelao(){
  const es=st.entries||[];
  const sig=JSON.stringify(es.map(e=>[e.id,e.name,ganhou(e.id)]));
  if(sig!==listaSig){
    listaSig=sig;
    const ul=$("lista");ul.textContent="";
    for(const e of es){
      const li=document.createElement("li");if(ganhou(e.id))li.classList.add("ganhou");
      const sp=document.createElement("span");sp.textContent=e.name||"Sem nome";li.appendChild(sp);
      const b=document.createElement("button");b.type="button";b.textContent="✕";b.setAttribute("aria-label","Remover "+(e.name||"inscrito"));
      confirma(b,()=>adm("remove",{id:e.id}));
      li.appendChild(b);ul.appendChild(li);
    }
  }
  $("total").textContent=es.length;
  $("lista-vazia").hidden=es.length>0;
  const n=es.filter(e=>st.config.repeat||!ganhou(e.id)).length;
  $("sortear").disabled=rolando||n===0;
  $("abre-fecha").disabled=false;
  $("abre-fecha").textContent=st.config.open?"Encerrar inscrições":"Reabrir inscrições";
  $("elegiveis").textContent=n+(n===1?" nome concorrendo":" nomes concorrendo");
  const cs=JSON.stringify(st.config),ativo=document.activeElement;
  if(cs!==cfgSig&&!(ativo&&ativo.form===$("form-config"))){
    cfgSig=cs;$("cfg-titulo").value=st.config.title||"";$("cfg-premio").value=st.config.prize||"";$("cfg-repete").checked=!!st.config.repeat;
  }
}
function adm(action,extra){
  ocupado=true;
  return api("/api/admin",Object.assign({action},extra||{}),true).then(d=>{aviso("");entra();aplica(d);return d})
    .catch(e=>{if(e.status===401){sai("Chave incorreta. Confira e tente de novo.")}else if(action!=="state"||!st){aviso(e.message)}})
    .finally(()=>{ocupado=false});
}
function entra(){$("porta").hidden=true;$("painel").hidden=false;desenhaQR()}
function sai(msg){chave=null;ls.del("sorteio_chave");$("painel").hidden=true;$("porta").hidden=false;$("status").textContent="Aguardando a chave";aviso(msg||"")}
function iniciaTelao(){
  const m=/^#chave=(.+)$/.exec(location.hash);
  if(m){ls.set("sorteio_chave",decodeURIComponent(m[1]));try{history.replaceState(null,"",location.pathname)}catch(e){}}
  chave=ls.get("sorteio_chave")||(m?decodeURIComponent(m[1]):null);
  $("form-chave").addEventListener("submit",ev=>{
    ev.preventDefault();chave=$("chave").value.trim();if(!chave)return;
    ls.set("sorteio_chave",chave);$("chave").value="";aviso("");adm("state");
  });
  $("sortear").addEventListener("click",()=>{if(rolando)return;$("sortear").disabled=true;adm("draw")});
  $("abre-fecha").addEventListener("click",()=>{if(st)adm("config",{open:!st.config.open})});
  $("form-manual").addEventListener("submit",ev=>{
    ev.preventDefault();const nome=limpa($("manual").value);if(!nome)return;
    adm("add",{name:nome}).then(d=>{if(d)$("manual").value=""});
  });
  $("form-config").addEventListener("submit",ev=>{
    ev.preventDefault();cfgSig="";
    adm("config",{title:$("cfg-titulo").value,prize:$("cfg-premio").value,repeat:$("cfg-repete").checked});
  });
  confirma($("limpa-ganhadores"),()=>adm("clearDraws"));
  confirma($("limpa-tudo"),()=>adm("clearEntries"));
  if(chave)adm("state");else sai("");
  setInterval(()=>{if(chave&&!ocupado&&!document.hidden)adm("state")},2000);
}

if(TELAO)iniciaTelao();else iniciaInscricao();
})();
