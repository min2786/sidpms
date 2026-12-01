// Supabase Edge Function: pms_docs 변경 시(Database Webhook) 호출되어 웹푸시를 즉시 발송합니다.
import webpush from "npm:web-push@3.6.7";
import {diffProject,diffPlan,fill} from "./diff.js";

const env=(k:string)=>Deno.env.get(k)||"";
const URL_=env("SUPABASE_URL"),KEY=env("SUPABASE_SERVICE_ROLE_KEY");
webpush.setVapidDetails(env("VAPID_SUBJECT")||"mailto:admin@example.com",env("VAPID_PUBLIC"),env("VAPID_PRIVATE"));
const H={apikey:KEY,Authorization:"Bearer "+KEY,"Content-Type":"application/json"};

const GRP:any={daily:"dashboard",np:"projects",up:"projects",ev:"projects",jr:"projects",pw:"plan",pv:"plan"};

Deno.serve(async req=>{
  if(!env("WEBHOOK_SECRET")||req.headers.get("x-webhook-secret")!==env("WEBHOOK_SECRET"))return new Response("forbidden",{status:403});
  let p:any;try{p=await req.json()}catch{return new Response("bad request",{status:400})}
  const rec=p.record;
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
  const acct:any={};
  try{const ar=await fetch(`${URL_}/rest/v1/pms_docs?col=eq.pushprefs&select=id,data`,{headers:H});if(ar.ok)for(const a of await ar.json())acct[a.id]=(a.data&&a.data.prefs)||{}}catch{}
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
  return new Response(JSON.stringify({items:items.length,sent,gone}),{headers:{"Content-Type":"application/json"}});
});
