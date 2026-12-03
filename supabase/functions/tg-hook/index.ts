// Supabase Edge Function(tg-hook): 텔레그램 봇 웹훅. 앱에서 만든 연결 코드(/start <코드>)로 계정과 채팅을 연결합니다.
// 배포: verify_jwt=false (텔레그램이 호출하므로). 비밀값: TELEGRAM_BOT_TOKEN, WEBHOOK_SECRET(기존).
const env=(k:string)=>Deno.env.get(k)||"";
const URL_=env("SUPABASE_URL"),KEY=env("SUPABASE_SERVICE_ROLE_KEY"),TOKEN=env("TELEGRAM_BOT_TOKEN");
const H={apikey:KEY,Authorization:"Bearer "+KEY,"Content-Type":"application/json"};
const hex=async(s:string)=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,"0")).join("");
const tg=(m:string,b:any)=>fetch(`https://api.telegram.org/bot${TOKEN}/${m}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)});
const say=(chat:number,text:string)=>tg("sendMessage",{chat_id:chat,text,parse_mode:"HTML",disable_web_page_preview:true});
const rest=(p:string,o:any={})=>fetch(`${URL_}/rest/v1/pms_docs${p}`,{headers:H,...o});
const esc=(s:string)=>String(s).replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}as any)[c]);

Deno.serve(async req=>{
  if(!TOKEN)return new Response("no token",{status:500});
  const sec=env("WEBHOOK_SECRET"),tsec=(await hex(sec)).slice(0,48);
  const u=new URL(req.url);
  // 최초 1회: 웹훅 등록 (…/tg-hook?setup=<해시 앞 16자>)
  if(req.method==="GET"&&u.searchParams.get("setup")===tsec.slice(0,16)){
    const r=await tg("setWebhook",{url:`${URL_}/functions/v1/tg-hook`,secret_token:tsec,allowed_updates:["message","callback_query"],drop_pending_updates:true});
    await tg("setMyCommands",{commands:[{command:"start",description:"계정 연결"},{command:"stop",description:"연결 해제"},{command:"help",description:"도움말"}]});
    return new Response(JSON.stringify(await r.json()),{headers:{"Content-Type":"application/json"}});
  }
  if(req.method!=="POST"||req.headers.get("x-telegram-bot-api-secret-token")!==tsec)return new Response("forbidden",{status:403});
  let up:any;try{up=await req.json()}catch{return new Response("ok")}
  // "✓ 확인 완료" 버튼: 앱의 알림 읽음 처리(notifreads)와 연결하고, 버튼은 링크 하나만 남깁니다.
  const cq=up.callback_query;
  if(cq&&typeof cq.data==="string"&&cq.data.startsWith("ok:")&&cq.message){
    const prefix=cq.data.slice(3).replace(/[^A-Za-z0-9_\-]/g,""),chat=cq.message.chat.id;
    try{
      const tr=await rest(`?col=eq.tg&id=eq.${chat}&select=data`);const tj=tr.ok?await tr.json():[];const uid=tj[0]&&tj[0].data&&tj[0].data.uid;
      if(uid&&prefix&&prefix!=="test"){
        const nr=await rest(`?col=eq.notifs&id=like.${encodeURIComponent(prefix)}*&select=id`);const ids=(nr.ok?await nr.json():[]).map((x:any)=>x.id);
        if(ids.length){
          const rr=await rest(`?col=eq.notifreads&id=eq.${encodeURIComponent(uid)}&select=data`);const rj=rr.ok?await rr.json():[];const d=(rj[0]&&rj[0].data)||{};
          const merged=[...new Set([...(d.ids||[]),...ids])];
          await rest("",{method:"POST",headers:{...H,Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify([{col:"notifreads",id:uid,data:{...d,ids:merged,at:Date.now()}}])});
        }
      }
      const keep=((cq.message.reply_markup&&cq.message.reply_markup.inline_keyboard||[])[0]||[]).filter((b:any)=>b.url);
      await tg("editMessageReplyMarkup",{chat_id:chat,message_id:cq.message.message_id,reply_markup:{inline_keyboard:[keep]}});
    }catch(e){console.error(e)}
    await tg("answerCallbackQuery",{callback_query_id:cq.id,text:"확인했습니다"});
    return new Response("ok");
  }
  const m=up.message;if(!m||!m.chat||m.chat.type!=="private"||typeof m.text!=="string")return new Response("ok");
  const chat=m.chat.id,text=m.text.trim(),name=[m.from&&m.from.first_name,m.from&&m.from.last_name].filter(Boolean).join(" ")||(m.from&&m.from.username)||"텔레그램";
  const cmd=text.split(/\s+/)[0].replace(/@.*$/,"").toLowerCase(),arg=text.split(/\s+/)[1]||"";
  try{
    if(cmd==="/start"&&/^[a-z0-9]{8,24}$/i.test(arg)){
      const r=await rest(`?col=eq.tglink&id=eq.${encodeURIComponent(arg)}&select=data`);const j=r.ok?await r.json():[];const d=j[0]&&j[0].data;
      if(!d||!d.uid||d.exp<Date.now()){await say(chat,"연결 코드가 없거나 만료되었습니다.\n앱 <b>설정 → 알림 → 텔레그램 연결</b>에서 다시 시도해 주세요.");return new Response("ok")}
      let nm="";try{const pr=await rest(`?col=eq.profiles&id=eq.${encodeURIComponent(d.uid)}&select=data`);const pj=pr.ok?await pr.json():[];nm=(pj[0]&&pj[0].data&&pj[0].data.name)||""}catch{}
      await rest("",{method:"POST",headers:{...H,Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify([{col:"tg",id:String(chat),data:{uid:d.uid,chat,name,on:true,own:true,at:Date.now()}}])});
      await rest(`?col=eq.tglink&id=eq.${encodeURIComponent(arg)}`,{method:"DELETE"});
      await rest(`?col=eq.tglink&updated_at=lt.${encodeURIComponent(new Date(Date.now()-864e5).toISOString())}`,{method:"DELETE"});   // 오래된 코드 정리
      await say(chat,`✅ <b>연결되었습니다</b>${nm?` (${esc(nm)}님 계정)`:""}\n앱 알림 설정에서 켜 둔 항목이 이 대화로도 옵니다.\n연결 해제: /stop`);
    }else if(cmd==="/stop"){
      await rest(`?col=eq.tg&id=eq.${chat}`,{method:"DELETE"});await say(chat,"연결을 해제했습니다. 다시 받으려면 앱에서 연결해 주세요.");
    }else{
      await say(chat,"SID 알림 봇입니다.\n앱 <b>설정 → 알림 → 텔레그램 연결</b> 버튼을 누르면 이 대화가 계정과 연결됩니다.\n연결 해제: /stop");
    }
  }catch(e){console.error(e)}
  return new Response("ok");
});
