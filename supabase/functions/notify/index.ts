// Supabase Edge Function: pms_docs 변경 시(Database Webhook) 호출되어 웹푸시를 즉시 발송합니다.
import webpush from "npm:web-push@3.6.7";
import {diffProject,diffPlan,fill} from "./diff.js";

const env=(k:string)=>Deno.env.get(k)||"";
const URL_=env("SUPABASE_URL"),KEY=env("SUPABASE_SERVICE_ROLE_KEY");
webpush.setVapidDetails(env("VAPID_SUBJECT")||"mailto:admin@example.com",env("VAPID_PUBLIC"),env("VAPID_PRIVATE"));
const H={apikey:KEY,Authorization:"Bearer "+KEY,"Content-Type":"application/json"};

const GRP:any={daily:"dashboard",np:"projects",up:"projects",ev:"projects",jr:"projects",pw:"plan",pv:"plan"};

const TGT=env("TELEGRAM_BOT_TOKEN"),SITE="https://min2786.github.io/sidpms/";
const esc=(x:string)=>String(x).replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}as any)[c]);
const enabled=(pf:any,i:any)=>pf["g:"+GRP[i.k]]!==false&&pf[i.k]!==false&&(!i.sub||pf[i.sub]!==false);
// 텔레그램: 연결된 채팅(col=tg)으로 발송. 계정 알림 설정(pushprefs)을 그대로 따르고, 실패(차단 등)한 채팅은 연결 목록에서 지웁니다.
async function tgNotify(items:any[],hash:string,head:string,authorUid:string,acct:any){
  if(!TGT||!items.length)return 0;
  let chats:any[]=[];try{const r=await fetch(`${URL_}/rest/v1/pms_docs?col=eq.tg&select=id,data`,{headers:H});chats=r.ok?await r.json():[]}catch{return 0}
  let n=0;
  await Promise.all(chats.map(async(c:any)=>{
    const d=c.data||{};if(!d.chat||d.on===false)return;
    if(authorUid&&d.uid===authorUid&&d.own===false)return;          // "내가 올린 것도 받기"를 끈 경우만 본인 글 제외
    const mine=items.filter(i=>enabled(acct[d.uid]||{},i));if(!mine.length)return;
    const body=mine.length===1?`<b>${esc(mine[0].title)}</b>\n${esc(mine[0].body)}`:`<b>${esc(head)} · 변경 ${mine.length}건</b>\n`+mine.slice(0,6).map(i=>"• "+esc(i.body)).join("\n");
    const text=body+`\n<a href="${SITE}${hash}">앱에서 보기</a>`;
    try{
      const r=await fetch(`https://api.telegram.org/bot${TGT}/sendMessage`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:d.chat,text,parse_mode:"HTML",disable_web_page_preview:true})});
      if(r.ok)n++;else if(r.status===403||r.status===400){await fetch(`${URL_}/rest/v1/pms_docs?col=eq.tg&id=eq.${encodeURIComponent(c.id)}`,{method:"DELETE",headers:H})}
    }catch{}
  }));
  return n;
}
async function acctPrefs(){const acct:any={};try{const ar=await fetch(`${URL_}/rest/v1/pms_docs?col=eq.pushprefs&select=id,data`,{headers:H});if(ar.ok)for(const a of await ar.json())acct[a.id]=(a.data&&a.data.prefs)||{}}catch{}return acct}

Deno.serve(async req=>{
  if(!env("WEBHOOK_SECRET")||req.headers.get("x-webhook-secret")!==env("WEBHOOK_SECRET"))return new Response("forbidden",{status:403});
  let p:any;try{p=await req.json()}catch{return new Response("bad request",{status:400})}
  const rec=p.record;
  // 매일 요약(GitHub Actions가 notifs 문서를 만들면 트리거로 호출됨): 웹푸시는 이미 발송되었으므로 텔레그램만 보냅니다.
  if(p.table==="pms_docs"&&rec&&rec.col==="notifs"&&p.type==="INSERT"&&rec.data&&rec.data.k==="daily"){
    const n=await tgNotify([{k:"daily",title:rec.data.title,body:rec.data.body}],"#dashboard","SID","",await acctPrefs());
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
  const by=rec.data&&rec.data.by;
  try{
    const at=Date.now();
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
  const tgSent=await tgNotify(items,isPlan?"#plan":"#projects",isPlan?"Plans":(rec.data.name||"프로젝트"),authorUid,acct);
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
