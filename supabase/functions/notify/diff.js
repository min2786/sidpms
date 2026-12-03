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
    if(!o)out.push({k:"up",ru:u.ru||"",sub:"up:"+(u.urg||u.status==="긴급"?"긴급":"일반"),f:"up",v:{프로젝트:nm,구분:(u.urg||u.status==="긴급")?"🚨 긴급 업데이트":"새 업데이트",내용:cut(u.text)},title:`${nm} · ${(u.urg||u.status==="긴급")?"🚨 긴급 업데이트":"새 업데이트"}`,body:cut(u.text)});
    else if(o.status!==u.status&&o.status!=="긴급"&&u.status!=="긴급"){   // 긴급 표시는 상태 변화 알림에서 제외 / 대기→접수 이름 변경은 변화로 보지 않음
      const nz=s=>s==="대기"?"접수":s||"-",a=nz(o.status),b=nz(u.status);
      if(a!==b)out.push({k:"us",f:"us",v:{프로젝트:nm,내용:cut(u.text,40),이전:a,이후:b},title:`${nm} · 세부 프로젝트 상태`,body:`${cut(u.text,40)}: ${a} → ${b}`});
    }
  }
  // (새 버전은 알림에서 제외)
  const oe=ids(oldD.events);
  for(const e of newD.events||[])if(!oe.has(e.id))out.push({k:"ev",f:"ev",v:{프로젝트:nm,날짜:e.day||"",내용:cut(e.t)},title:`${nm} · 새 일정 (${e.day||""})`,body:cut(e.t)});
  const oj=ids(oldD.journal);
  for(const x of newD.journal||[])if(x.id&&!oj.has(x.id))out.push({k:"jr",f:"jr",v:{프로젝트:nm,날짜:x.day||"",내용:cut(x.t)},title:`${nm} · 새 진행일지`,body:cut(x.t)});
  // 작업 보드(칸반): 새 작업 / 상태(열) 이동 / 새 댓글
  const oT=new Map((oldD.tasks||[]).map(x=>[x.id,x])),SL={todo:"할 일",doing:"진행 중",done:"완료"};
  for(const k of newD.tasks||[]){
    const o=oT.get(k.id),tt=cut(k.t,40)||"제목 없음";
    if(!o){out.push({k:"kt",f:"kt",wu:k.who||"",v:{프로젝트:nm,작업:tt},title:`${nm} · 새 작업`,body:tt});continue}
    if(o.s!==k.s)out.push({k:"ks",f:"ks",v:{프로젝트:nm,작업:tt,상태:SL[k.s]||k.s},title:`${nm} · 작업 상태`,body:`${tt} → ${SL[k.s]||k.s}`});
    const oc=new Set((o.cm||[]).map(c=>c.id));
    for(const c of k.cm||[])if(!oc.has(c.id))out.push({k:"kc",f:"kc",ru:c.u||"",v:{프로젝트:nm,작업:tt,내용:cut(c.m)},title:`${nm} · 새 댓글`,body:`${tt}: ${cut(c.m,50)}`});
  }
  if(oldD.mstate&&newD.mstate&&oldD.mstate!==newD.mstate)out.push({k:"st",f:"ps",v:{프로젝트:nm,이전:oldD.mstate,이후:newD.mstate},title:`${nm} · 프로젝트 상태`,body:`${oldD.mstate} → ${newD.mstate}`});
  return out;
}

// Plans(일정/휴가) 문서: "정식 등록된 순간"(새로 생성되거나 휴가 계획이 발행됨)만 알림으로 만듭니다.
export function diffPlan(oldD,newD,isInsert,who){
  if(!newD||!newD.start||!newD.end||newD.plan)return [];
  if(!(isInsert||!oldD||oldD.plan))return [];
  const d=x=>String(x).slice(2).replace(/-/g,"."),r=newD.start===newD.end?d(newD.start):`${d(newD.start)} ~ ${d(newD.end)}`;
  if(newD.kind==="vacation"){const ty=newD.type+(newD.type==="반차"&&newD.half?`(${newD.half})`:"");return [{k:"pv",sub:"pv:"+(newD.type||"기타"),f:"pv",v:{이름:who||"",유형:ty,기간:r},title:"새 휴가",body:`${who?who+" · ":""}${ty} ${r}`}]}
  return [{k:"pw",sub:"pw:"+(newD.type||"기타"),f:"pw",v:{회사명:newD.title||"",유형:newD.type||"",기간:r},title:"새 일정",body:`${newD.title||""}${newD.type?" · "+newD.type:""}\n${r}`}];
}
