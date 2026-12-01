// 프로젝트 문서의 이전/이후를 비교해 "새로 생긴 것"만 알림 항목으로 만듭니다. (순수 함수, 테스트 가능)
const cut=(t,n=60)=>{t=String(t||"").replace(/\s+/g," ").trim();return t.length>n?t.slice(0,n-1)+"…":t};
// 관리자가 "양식 설정"에서 만든 알림 양식의 {변수}를 채웁니다. 값이 빈 줄은 빠집니다.
export const fill=(tpl,vars)=>String(tpl).replace(/\{([^{}\n]+)\}/g,(m,n)=>n in vars?String(vars[n]??""):m).split("\n").map(l=>l.replace(/\s*·\s*$/,"").replace(/\s+$/,"")).filter(l=>l.replace(/[\s·]/g,"")!=="").join("\n");
export function diffProject(oldD,newD,isInsert){
  const out=[]; // {k: np|up|vr|ev|st, title, body}
  if(!newD)return out;
  const nm=newD.name||"프로젝트",mt=newD.type==="maintenance";
  if(isInsert||!oldD){out.push({k:"np",f:"np",v:{프로젝트:nm,유지관리:mt?"(유지관리)":""},title:"새 프로젝트",body:`${nm}${mt?" (유지관리)":""}`});return out}
  const ids=a=>new Set((a||[]).map(x=>x.id)),oldU=new Map((oldD.updates||[]).map(x=>[x.id,x]));
  for(const u of newD.updates||[]){
    const o=oldU.get(u.id);
    if(!o)out.push({k:"up",f:"up",v:{프로젝트:nm,구분:u.status==="긴급"?"🚨 긴급 업데이트":"새 업데이트",내용:cut(u.text)},title:`${nm} · ${u.status==="긴급"?"🚨 긴급 업데이트":"새 업데이트"}`,body:cut(u.text)});
    else if(o.status!==u.status)out.push({k:"st",f:"st",v:{프로젝트:nm,내용:cut(u.text,40),이전:o.status||"-",이후:u.status||"-"},title:`${nm} · 상태 변경`,body:`${cut(u.text,40)}: ${o.status||"-"} → ${u.status||"-"}`});
  }
  const ov=ids(oldD.versions);
  for(const v of newD.versions||[])if(!ov.has(v.id))out.push({k:"vr",f:"vr",v:{프로젝트:nm,버전:v.ver||"",내용:cut(v.t)},title:`${nm} · 새 버전 ${v.ver||""}`,body:cut(v.t)});
  const oe=ids(oldD.events);
  for(const e of newD.events||[])if(!oe.has(e.id))out.push({k:"ev",f:"ev",v:{프로젝트:nm,날짜:e.day||"",내용:cut(e.t)},title:`${nm} · 새 일정 (${e.day||""})`,body:cut(e.t)});
  if(oldD.mstate&&newD.mstate&&oldD.mstate!==newD.mstate)out.push({k:"st",f:"ps",v:{프로젝트:nm,이전:oldD.mstate,이후:newD.mstate},title:`${nm} · 프로젝트 상태`,body:`${oldD.mstate} → ${newD.mstate}`});
  return out;
}
