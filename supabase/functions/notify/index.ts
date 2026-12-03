// Supabase Edge Function: pms_docs 변경 시(Database Webhook) 호출되어 웹푸시를 즉시 발송합니다.
import webpush from "npm:web-push@3.6.7";
import {diffProject,diffPlan,fill} from "./diff.js";

const env=(k:string)=>Deno.env.get(k)||"";
const URL_=env("SUPABASE_URL"),KEY=env("SUPABASE_SERVICE_ROLE_KEY");
webpush.setVapidDetails(env("VAPID_SUBJECT")||"mailto:admin@example.com",env("VAPID_PUBLIC"),env("VAPID_PRIVATE"));
const H={apikey:KEY,Authorization:"Bearer "+KEY,"Content-Type":"application/json"};

const GRP:any={daily:"dashboard",np:"projects",up:"projects",ev:"projects",jr:"projects",kt:"projects",ks:"projects",kc:"projects",us:"projects",pw:"plan",pv:"plan"};

const TGT=env("TELEGRAM_BOT_TOKEN"),SITE="https://min2786.github.io/sidpms/";
const esc=(x:string)=>String(x).replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}as any)[c]);
const enabled=(pf:any,i:any)=>pf["g:"+GRP[i.k]]!==false&&pf[i.k]!==false&&(!i.sub||pf[i.sub]!==false);
// 텔레그램: 연결된 채팅(col=tg)으로 "카드 이미지 + 버튼" 발송. 계정 알림 설정(pushprefs)을 그대로 따르고, 실패(차단 등)한 채팅은 연결 목록에서 지웁니다.
// 카드 그림 생성이 실패하면 글 메시지로 대신 보냅니다(알림이 끊기지 않게).
const ab=async(u:string)=>{const r=await fetch(u);if(!r.ok)throw new Error(u+" "+r.status);return new Uint8Array(await r.arrayBuffer())};
let _og:any=null,_fonts:any=null,_sym="";
const clean=(x:any)=>String(x??"").replace(/[^\u0020-\u007e\uAC00-\uD7A3\u3131-\u318E·…•–—→↗✓●]/g,"").replace(/\s+/g," ").trim();
const cut=(x:any,n:number)=>{const t=clean(x);return t.length>n?t.slice(0,n-1)+"…":t};
const COLORS:any={lime:["#7cb518","#4a7f0c"],red:["#e5484d","#b3262b"],teal:["#1aa39a","#0d6f69"]};
function cardOf(mine:any[],head:string){
  const hhmm=new Date(Date.now()+9*3600e3).toISOString().slice(11,16),i=mine[0],v=i.v||{};
  let c:any={col:"lime",top:"",h:"",p:"",t:hhmm};
  if(mine.length>1&&i.k!=="daily"){c.top=cut("변경 "+mine.length+"건",8);c.h=cut(head,17);c.p=cut(i.body,18)+" 외 "+(mine.length-1)+"건";return c}
  if(i.k==="np"){c.top="새 프로젝트";c.h=cut(v.프로젝트||head,17);c.p=cut(v.유지관리?"유지관리 프로젝트":"새로 등록되었습니다",24)}
  else if(i.k==="up"){const ur=i.sub==="up:긴급";if(ur)c.col="red";c.top=cut((ur?"긴급 업데이트":"새 업데이트")+" · "+(v.프로젝트||head),22);c.h=cut(v.내용||i.body,18);c.f="관리자: "+cut(i.mgr||"-",8)+" · 등록자: "+cut(i.reg||"-",8)}
  else if(i.k==="us"){c.top=cut("상태 변경 · "+(v.프로젝트||head),22);c.h=cut(v.내용||i.body,18);c.f="상태: "+cut(v.이전||"-",6)+" → "+cut(v.이후||"-",6)}
  else if(i.k==="kt"){c.top=cut("새 작업 · "+(v.프로젝트||head),22);c.h=cut(v.작업||i.body,18);c.f="담당: "+cut(i.wn||"미지정",10)}
  else if(i.k==="ks"){c.top=cut("작업 상태 · "+(v.프로젝트||head),22);c.h=cut(v.작업||i.body,18);c.f="상태: "+cut(v.상태||"",8)}
  else if(i.k==="kc"){c.top=cut("새 댓글 · "+(v.프로젝트||head),22);c.h=cut(v.내용||i.body,18);c.f="작업: "+cut(v.작업||"",10)+" · "+cut(i.reg||"-",6)}
  else if(i.k==="ev"){c.top=cut("새 일정 · "+(v.날짜||""),16);c.h=cut(v.프로젝트||head,17);c.p=cut(v.내용||i.body,24)}
  else if(i.k==="jr"){c.top="새 진행일지";c.h=cut(v.프로젝트||head,17);c.p=cut(v.내용||i.body,24)}
  else if(i.k==="pw"){c.col="teal";c.top=cut("새 일정 · "+(v.유형||""),16);c.h=cut(v.회사명||i.title,17);c.p=cut(v.기간||"",24)}
  else if(i.k==="pv"){c.col="teal";c.top="새 휴가";c.h=cut((v.이름?v.이름+" · ":"")+(v.유형||""),17);c.p=cut(v.기간||"",24)}
  else{const L=String(i.body||"").split("\n").filter((x:string)=>clean(x));c.top="오늘 알림";c.h=cut(L[0]||i.title,17);c.p=L.length>1?cut(L[1],22)+(L.length>2?" 외 "+(L.length-2)+"건":""):""}
  return c;
}
async function renderCard(c:any):Promise<Uint8Array|null>{
  try{
    if(!_og)_og=await import("https://deno.land/x/og_edge@0.0.6/mod.ts");
    if(!_fonts){
      const [b,r,sy]=await Promise.all([ab(SITE+"tg/sid-Bold.otf"),ab(SITE+"tg/sid-Regular.otf"),ab(SITE+"tg/sym-white.png")]);
      _fonts=[{name:"SID",data:b.buffer,weight:700,style:"normal"},{name:"SID",data:r.buffer,weight:400,style:"normal"}];
      let bin="";for(const x of sy)bin+=String.fromCharCode(x);_sym="data:image/png;base64,"+btoa(bin);
    }
    const [A,AD]=COLORS[c.col],k=2,px=(n:number)=>n*k+"px";
    const T=(style:any,children:any)=>({type:"div",props:{style:{display:"flex",...style},children}});
    const node=T({alignItems:"center",width:"100%",height:"100%",background:"#fff",borderRadius:px(28),border:px(2)+" solid #e3e8da",padding:px(26)+" "+px(30),fontFamily:"SID"},[
      T({alignItems:"center",justifyContent:"center",width:px(96),height:px(96),borderRadius:px(26),background:A,marginRight:px(24),flexShrink:0},{type:"img",props:{src:_sym,width:50*k,height:Math.round(50*k*1.4)}}),
      T({flexDirection:"column",flex:1,overflow:"hidden"},[
        T({justifyContent:"space-between",fontSize:px(22),fontWeight:700,color:AD},[T({},c.top),T({fontWeight:400,color:"#8a94a3",fontSize:px(21),marginLeft:px(12)},c.t)]),
        T({fontSize:px(34),fontWeight:700,color:"#1f2937",marginTop:px(6)},c.h||" "),
        T({fontSize:px(22),fontWeight:700,color:"#6b7280",marginTop:px(7)},c.f||c.p||" ")])]);
    const res=new _og.ImageResponse(node,{width:760*k,height:181*k,fonts:_fonts});
    return new Uint8Array(await res.arrayBuffer());
  }catch(e){console.error("card render failed",String(e));return null}
}
async function tgSend(chat:any,png:Uint8Array|null,caption:string,kb:any){
  const T="https://api.telegram.org/bot"+TGT+"/";
  if(png){
    const fd=new FormData();fd.append("chat_id",String(chat));fd.append("photo",new Blob([png],{type:"image/png"}),"card.png");fd.append("caption",caption.slice(0,1000));fd.append("parse_mode","HTML");fd.append("reply_markup",JSON.stringify(kb));
    const r=await fetch(T+"sendPhoto",{method:"POST",body:fd});if(r.ok||r.status===403)return r;
  }
  return fetch(T+"sendMessage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:chat,text:caption.slice(0,4000),parse_mode:"HTML",disable_web_page_preview:true,reply_markup:kb})});
}
async function tgNotify(items:any[],hash:string,head:string,authorUid:string,acct:any,ref:string){
  if(!TGT||!items.length)return 0;
  let chats:any[]=[];try{const r=await fetch(`${URL_}/rest/v1/pms_docs?col=eq.tg&select=id,data`,{headers:H});chats=r.ok?await r.json():[]}catch{return 0}
  let n=0;const memo:any={};
  await Promise.all(chats.map(async(c:any)=>{
    const d=c.data||{};if(!d.chat||d.on===false)return;
    if(authorUid&&d.uid===authorUid&&d.own===false)return;          // "내가 올린 것도 받기"를 끈 경우만 본인 글 제외
    const mine=items.filter(i=>enabled(acct[d.uid]||{},i));if(!mine.length)return;
    const key=mine.map(i=>i.k+i.sub+i.body+(i.mgr||"")+(i.reg||"")+(i.wn||"")).join("|");
    if(!memo[key])memo[key]=renderCard(cardOf(mine,head));
    const png=await memo[key];
    const caption=mine.length===1?`<b>${esc(mine[0].title)}</b>\n${esc(mine[0].body)}`:`<b>${esc(head)} · 변경 ${mine.length}건</b>\n`+mine.slice(0,6).map(i=>"• "+esc(i.body)).join("\n");
    const lbl=hash==="#plan"?"Plans 보기 ↗":hash==="#projects"?"프로젝트 보기 ↗":"앱 열기 ↗";
    const kb={inline_keyboard:[[{text:lbl,url:SITE+hash},{text:"✓ 확인 완료",callback_data:("ok:"+ref).slice(0,64)}]]};
    try{
      const r=await tgSend(d.chat,png,caption,kb);
      if(r.ok)n++;else if(r.status===403||r.status===400){await fetch(`${URL_}/rest/v1/pms_docs?col=eq.tg&id=eq.${encodeURIComponent(c.id)}`,{method:"DELETE",headers:H})}
    }catch{}
  }));
  return n;
}
// 프로필(profiles/<uid>)에서 이름 조회 — 카드의 "관리자 / 등록자" 표시용
async function profNames(ids:any[]){const u=[...new Set(ids.filter(Boolean))] as string[],o:any={};if(!u.length)return o;try{const r=await fetch(`${URL_}/rest/v1/pms_docs?col=eq.profiles&id=in.(${u.map(x=>encodeURIComponent(x)).join(",")})&select=id,data`,{headers:H});if(r.ok)for(const x of await r.json()){const d=x.data||{};o[x.id]=d.name||String(d.email||"").split("@")[0]||""}}catch{}return o}
async function acctPrefs(){const acct:any={};try{const ar=await fetch(`${URL_}/rest/v1/pms_docs?col=eq.pushprefs&select=id,data`,{headers:H});if(ar.ok)for(const a of await ar.json())acct[a.id]=(a.data&&a.data.prefs)||{}}catch{}return acct}

Deno.serve(async req=>{
  if(!env("WEBHOOK_SECRET")||req.headers.get("x-webhook-secret")!==env("WEBHOOK_SECRET"))return new Response("forbidden",{status:403});
  let p:any;try{p=await req.json()}catch{return new Response("bad request",{status:400})}
  const rec=p.record;
  // 카드 시험 발송: {cardtest:true,chat:<채팅 id>}  (웹훅 비밀값이 있어야만 호출됨)
  if(p.cardtest&&p.chat){
    const S=[[{k:"up",sub:"up:일반",title:"t",body:"b",mgr:"김관리",reg:"이등록",v:{프로젝트:"삼성서울병원 영상 제작",내용:"1차 편집본이 전달되었습니다 클라이언트 피드백 대기 중"}}],[{k:"up",sub:"up:긴급",title:"t",body:"b",mgr:"김관리",reg:"박지은",v:{프로젝트:"브랜드 필름 2차",내용:"촬영 장소가 변경되었습니다"}}],[{k:"pv",sub:"pv:연차",title:"새 휴가",body:"박지은 · 연차 24.12.24 ~ 24.12.26",v:{이름:"박지은",유형:"연차",기간:"24.12.24 ~ 24.12.26"}}]];
    const out:any[]=[];
    for(const it of S){const png=await renderCard(cardOf(it,"시험"));const r=await tgSend(p.chat,png,`<b>${esc(it[0].title==="t"?"카드 시험":it[0].title)}</b>\n${esc(it[0].body==="b"?"테스트 알림입니다":it[0].body)}`,{inline_keyboard:[[{text:"프로젝트 보기 ↗",url:SITE+"#projects"},{text:"✓ 확인 완료",callback_data:"ok:test"}]]});out.push({png:!!png,status:r.status})}
    return new Response(JSON.stringify(out),{headers:{"Content-Type":"application/json"}});
  }
  // 매일 요약(GitHub Actions가 notifs 문서를 만들면 트리거로 호출됨): 웹푸시는 이미 발송되었으므로 텔레그램만 보냅니다.
  if(p.table==="pms_docs"&&rec&&rec.col==="notifs"&&p.type==="INSERT"&&rec.data&&rec.data.k==="daily"){
    const n=await tgNotify([{k:"daily",title:rec.data.title,body:rec.data.body}],"#dashboard","SID","",await acctPrefs(),String(rec.id));
    return new Response(JSON.stringify({tg:n}),{headers:{"Content-Type":"application/json"}});
  }
  if(p.table!=="pms_docs"||!rec||(rec.col!=="projects"&&rec.col!=="plans"))return new Response("skip");
  const isPlan=rec.col==="plans";
  let who="";
  if(isPlan&&rec.data&&rec.data.kind==="vacation"&&rec.data.uid){
    try{const pr=await fetch(`${URL_}/rest/v1/pms_docs?col=eq.profiles&id=eq.${encodeURIComponent(rec.data.uid)}&select=data`,{headers:H});const pj=pr.ok?await pr.json():[];who=(pj[0]&&pj[0].data&&(pj[0].data.name||""))||""}catch{}
  }
  const raw=isPlan?diffPlan(p.old_record&&p.old_record.data,rec.data,p.type==="INSERT",who):diffProject(p.old_record&&p.old_record.data,rec.data,p.type==="INSERT");
  if(!raw.length)return new Response("no change");
  // 관리자 "양식 설정 > 웹앱 발송 양식"에서 선택한 제목/내용 양식이 있으면 적용 (없으면 기본 문구)
  let pfm:any={};
  try{const fr=await fetch(`${URL_}/rest/v1/pms_docs?col=eq.settings&id=eq.pushforms&select=data`,{headers:H});const fj=fr.ok?await fr.json():[];pfm=(fj[0]&&fj[0].data)||{}}catch{}
  const items=raw.map((i:any)=>{const id=pfm.active&&pfm.active[i.f],t=id&&(pfm.items||[]).find((x:any)=>x.id===id&&x.target===i.f);
    return t?{...i,title:fill(t.title,i.v)||i.title,body:fill(t.body,i.v)||i.body}:i});
  // 앱 안 알림 센터용 기록(notifs): 보낸 알림을 남겨 두면 앱의 종 아이콘에서 다시 볼 수 있고 읽음 처리할 수 있습니다.
  const by=rec.data&&rec.data.by,at=Date.now();
  try{
    const rows=items.map((i:any,n:number)=>({col:"notifs",id:`${at}-${String(rec.id).slice(0,20)}-${n}`,data:{k:i.k,sub:i.sub||"",title:i.title,body:i.body,url:isPlan?"./#plan":"./#projects",by:by||"",at,src:isPlan?"Plans":(rec.data.name||""),...(isPlan?{plid:rec.id}:{pid:rec.id})}}));
    await fetch(`${URL_}/rest/v1/pms_docs`,{method:"POST",headers:{...H,Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(rows)});
    const old=new Date(at-30*864e5).toISOString();   // 30일 지난 기록 정리
    await fetch(`${URL_}/rest/v1/pms_docs?col=eq.notifs&updated_at=lt.${encodeURIComponent(old)}`,{method:"DELETE",headers:H});
  }catch{}
  const r=await fetch(`${URL_}/rest/v1/pms_docs?col=eq.push&select=id,data`,{headers:H});
  const subs=r.ok?await r.json():[];
  // 계정별 알림 설정(pushprefs/<uid>): 같은 계정으로 로그인한 모든 기기가 같은 설정을 따릅니다. 없으면 기기 설정(prefs) 사용
  const acct:any=await acctPrefs();
  const authorUid=(by&&((subs.find((x:any)=>x.data&&x.data.dev===by)||{}).data||{}).uid)||"";
  // 새 업데이트 카드용: 관리자(프로젝트 만든 사람)·등록자(업데이트 올린 사람) 이름. 등록자 기록이 없는 예전 글은 변경한 기기의 계정으로 대신합니다.
  const pn=await profNames([rec.data.owner,authorUid,...items.map((i:any)=>i.ru),...items.map((i:any)=>i.wu)]);
  for(const i of items){if(i.k==="up"){i.mgr=pn[rec.data.owner]||"";i.reg=pn[i.ru||authorUid]||""}else if(i.k==="kt")i.wn=pn[i.wu]||"";else if(i.k==="kc")i.reg=pn[i.ru]||""}
  const tgSent=await tgNotify(items,isPlan?"#plan":"#projects",isPlan?"Plans":(rec.data.name||"프로젝트"),authorUid,acct,`${at}-${String(rec.id).slice(0,20)}-`);
  let sent=0,gone=0;
  await Promise.all(subs.map(async(s:any)=>{
    const d=s.data||{};if(!d.sub)return;
    if(by&&d.dev===by)return;                       // 변경한 본인 기기는 제외
    const pf=(d.uid&&acct[d.uid])||d.prefs||{};
    const mine=items.filter(i=>pf["g:"+GRP[i.k]]!==false&&pf[i.k]!==false&&(!i.sub||pf[i.sub]!==false));   // 기본값: 모두 켜짐
    if(!mine.length)return;
    const one=mine.length===1;
    const payload=JSON.stringify({
      title:one?mine[0].title:`${isPlan?"Plans":(rec.data.name||"프로젝트")} · 변경 ${mine.length}건`,
      body:one?mine[0].body:mine.slice(0,4).map(i=>"• "+i.body).join("\n"),
      url:isPlan?"./#plan":"./#projects",tag:"sid-"+rec.id+"-"+Date.now()});
    try{await webpush.sendNotification(d.sub,payload);sent++}
    catch(e:any){if(e.statusCode===404||e.statusCode===410){gone++;await fetch(`${URL_}/rest/v1/pms_docs?col=eq.push&id=eq.${encodeURIComponent(s.id)}`,{method:"DELETE",headers:H})}}
  }));
  return new Response(JSON.stringify({items:items.length,sent,gone,tg:tgSent}),{headers:{"Content-Type":"application/json"}});
});
