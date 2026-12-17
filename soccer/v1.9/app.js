import {APTITUDES} from './aptitudes.js?v=190';
import {TRAITS,traitCandidates} from './traits.js?v=190';
import {STYLES, POLICIES, PRIORITIES, RECRUIT, SALES, SPEND} from './data.js?v=190';
import {
  POSITIONS, STATS, TACTICS, TRAINING, SAVE_VERSION, activePlayer, advance, acceptInitial, acceptOffer,
  closeWindow, advanceMarket, marketTime, MARKET_ACTIVITY_LIMIT, nextEvent, retireUser, counterOffer, pitch, startCareer, setTraining, speakToManager,
  buyCareerService, currentHalf, clubOf, marketValue, positionRating, publicClubSummary, ranking, formatMoney,
  migrateCareer, clubBudget, depthChart, resolveClubOffer, forecast, upcomingPair, canRequestLoan, requestContractLoan, positionTrialStatus, confirmPositionChange, recruitmentNeeds, playerAptitudeStatus, specialLessonsLeft
} from './engine.js?v=190';
import {upgradeClubNames, clubReputation, teamRoster, ROSTER_LIMIT} from './world.js?v=190';

import {FIELDS, RANK_METRICS, careerFor, careerYears, leaderboard, average, rate, ratingBand} from './records.js?v=190';
import {CONSULT_TOPICS, managerReply} from './consult.js?v=190';
import {guide} from './guide.js?v=190';

import {CONTRACT_REQUESTS, contractLabels} from './contracts.js?v=190';

import {fatigueOf} from './matches.js?v=190';

const KEY='club-career.soccer.solo.v01';
const storeName='career';
const app=document.querySelector('#app');
const popup=document.querySelector('#match-popup');
const number=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:1});
const fmt=v=>number.format(v);
const escapeText=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const words=escapeText;
let game=null;
let tab='home';
let division=null;
let cupSelection=null;
let selectedClub=null;
let viewedPlayer=null;
let recordSeason=null;
let recordDivision=null;
let recordCompetition=0;
let recordMetric='goals';
let recordMode='results';
let marketActivityOpen=false;
let payDivision=0,payAge='',payPosition='';
let notice='';
let error=false;
let startingPos='CF';
let storageWarning='';
let busy=false;
const trail=[];
let popupRoute=null;
let matchDetailReturn=null;
let playerPane='status',clubPane='overview';
const dbRequest=new Promise(resolve=>{
  if(!window.indexedDB){resolve(null);return;}
  try{
    const request=window.indexedDB.open(KEY,1);
    request.onupgradeneeded=()=>request.result.createObjectStore(storeName);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>resolve(null);
    request.onblocked=()=>resolve(null);
  }catch{resolve(null);}
});

async function loadSaved(){
  try{
    const db=await dbRequest;
    const stored=db?await new Promise((resolve,reject)=>{
      const request=db.transaction(storeName).objectStore(storeName).get('main');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    }):null;
    const raw=stored??JSON.parse(localStorage.getItem(KEY)??'null');
    if(raw && (raw.v!==SAVE_VERSION || !Array.isArray(raw.clubs) || !raw.players)){
      storageWarning='現在の版で読み込めるセーブがありません。';
    }else {
      game=raw;
      if(game){upgradeClubNames(game);migrateCareer(game);}
    }
  }catch{storageWarning='セーブを読み込めませんでした。';}
}

let writeQueue=Promise.resolve();

function save(){
  const snapshot=JSON.stringify(game);
  writeQueue=writeQueue.then(async()=>{
    const db=await dbRequest;
    if(db){
      try{
        await new Promise((resolve,reject)=>{
          const transaction=db.transaction(storeName,'readwrite');
          transaction.objectStore(storeName).put(JSON.parse(snapshot),'main');
          transaction.oncomplete=resolve;
          transaction.onerror=()=>reject(transaction.error);
          transaction.onabort=()=>reject(transaction.error);
        });
        storageWarning='';
        return;
      }catch{}
    }
    try{localStorage.setItem(KEY,snapshot);storageWarning='';}
    catch{
      storageWarning='このブラウザでは進行を保存できませんでした。';
      const message=document.createElement('p');
      message.className='notice error';
      message.setAttribute('role','status');
      message.textContent=storageWarning;
      document.querySelector('#storage-failure')?.remove();
      message.id='storage-failure';
      app.prepend(message);
    }
  });
  return writeQueue;
}

function item(label,value){return '<div class="stat"><span>'+words(label)+'</span><b>'+words(value)+'</b></div>';}
function abilityItem(label,value,base=null){
  const band=value>=80?'elite':value>=65?'high':value>=50?'mid':'base';
  return '<div class="stat ability-'+band+'"><span>'+words(label)+'</span><b>'+fmt(value)+'</b>'+(base==null?'':'<span>基礎 '+fmt(base)+'</span>')+'</div>';
}
function clubButton(club,prefix=''){
  return button('club',prefix+club.name,'club-link','data-club="'+club.id+'"');
}
function button(action,label,styles='',data=''){
  return '<button type="button" class="'+styles+'" data-action="'+action+'" '+data+'>'+words(label)+'</button>';
}
function option(key,label,selected=false){
  return '<option value="'+words(key)+'"'+(selected?' selected':'')+'>'+words(label)+'</option>';
}
function updates(){
  return (notice?'<p class="notice'+(error?' error':'')+'" role="status">'+words(notice)+'</p>':'')+
    (storageWarning?'<p class="notice error" role="status">'+words(storageWarning)+'</p>':'');
}
function setNotice(text,isError=false){notice=text||'';error=isError;}
function header(p){
  const c=clubOf(game,p);
  const remaining=p.contract?Math.max(0,p.contract.expires-currentHalf(game))/2:null;
  return '<section class="hero career-hero"><div><p class="kicker">選手キャリア　シーズン '+game.season+'</p><h1>'+words(p.name)+'</h1><p>'+
    words((c?c.div+'部　'+c.name:'無所属')+'　'+p.age+'歳　'+p.pos+'　'+STYLES[p.pos][p.style][0])+'</p>'+
    (p.contract?'<dl class="hero-contract"><div><dt>年俸</dt><dd>'+formatMoney(p.contract.salary)+'</dd></div>'+
      '<div><dt>契約残り</dt><dd>'+fmt(remaining)+'年</dd></div></dl>':'')+'</div></section>';
}
function setup(){
  const last=game?.retired[0]?game.players[game.retired[0]]:null;
  return '<section class="hero"><div><p class="kicker">'+(game?'選手キャリア':'シーズン0')+'</p><h1>クラブキャリア</h1>'+
    '<p>一人の選手として、80クラブのリーグで出場機会をつかむ。ソロでは自分のペースでシーズンを進められます。</p></div></section>'+
    updates()+
    '<section class="panel"><h2>'+ (last?'次の選手を作る':'選手を作る')+'</h2>'+
    (last?'<p class="muted">'+words(last.name)+'のキャリアを記録しました。通算 '+last.totals.played+'試合。</p>':'')+
    '<form id="create-form"><div class="fields"><label>選手名<input name="name" maxlength="24" required placeholder="例：青井 蓮" autocomplete="off"></label>'+
    '<label>開始年齢<select name="age">'+[16,17,18].map(x=>option(x,x+'歳',x===17)).join('')+'</select></label>'+
    '<label>希望ポジション<select id="position" name="position">'+POSITIONS.map(x=>option(x,x,x===startingPos)).join('')+'</select></label>'+
    '<label>プレースタイル<select id="style" name="style">'+STYLES[startingPos].map(([label],i)=>option(i,label)).join('')+'</select></label></div>'+
    '<div class="button-row"><button class="primary" type="submit">最初のオファーを見る</button>'+
    button('tab','遊び方','','data-tab="guide"')+
    (game?button('tab','設定','','data-tab="settings"'):'')+'</div></form></section>';
}

function offersMarkup(list,initial=false){
  if(!list.length)return '<p class="muted">届いているオファーはありません。売り込みから接触することもできます。</p>';
  return '<div class="cards market-cards">'+list.map(offer=>{
    const c=publicClubSummary(game,offer.club);
    const loan=offer.type==='loan';
    const heading=loan?'期限付き移籍':initial?'初回オファー':offer.club===activePlayer(game).club?'契約延長':'完全移籍';
    const ready=initial||offer.stage==='terms';
    const withdrawn=offer.stage==='withdrawn';
    const blocked=offer.stage==='refused'||withdrawn||offer.stage==='signed';
    const status=offer.stage==='signed'?'契約成立':withdrawn?'取り下げ':initial?'契約候補':ready?'個人契約を交渉できる':blocked?(offer.personalBreak?'個人契約は破談':'クラブ間交渉で見送り'):'クラブ間交渉中';
    const rows=[['クラブ評価',reputationText(game.clubs[offer.club])],['戦術',c.formation+'　'+c.tactic],['施設',fmt(c.facility)+'/100']];
    if(ready){
      rows.unshift(['年俸',formatMoney(offer.salary)],['起用',offer.role],
        ['期間',loan?(offer.duration===2?'1シーズン':'半シーズン'):offer.years+'年'+(!initial&&game.window?.half%2?' ＋ 今季残り':'')]);
      const active=activePlayer(game);
      const previous=active.contract?.salary??active.latestSalary;
      if(previous&&!initial&&!loan){
        const gain=offer.salary-previous;
        rows.push(['現在／直前の年俸',formatMoney(previous)],['増減',gain===0?'同額':(gain>0?'＋':'−')+formatMoney(Math.abs(gain))]);
      }
      rows.push(...contractLabels(offer));
    }
    if(!initial)rows.push([loan?'レンタル料':'移籍金',formatMoney(offer.fee)]);
    if(!blocked&&offer.deadline!=null)rows.push(['回答期限',marketTime(offer.deadline)]);
    if(loan){
      rows.push(['年俸負担','移籍先 '+Math.round(offer.share*100)+'%']);
      if(offer.option)rows.push(['買い取り条項',formatMoney(offer.option)]);
    }
    const data='data-id="'+words(offer.id)+'"';
    return '<article class="panel offer"><p class="eyebrow">'+words(c.div+'部 / '+heading)+'</p><h3>'+clubButton(game.clubs[offer.club])+'</h3>'+
      '<p class="pill">'+words(status)+'</p>'+
      (ready?'<div class="offer-key">'+rows.slice(0,3).map(([k,v])=>item(k,v)).join('')+'</div>':'')+
      '<details><summary>契約条件とクラブ情報</summary><dl>'+
      (ready?rows.slice(3):rows).map(([k,v])=>'<dt>'+words(k)+'</dt><dd>'+words(v)+'</dd>').join('')+'</dl></details>'+
      '<p class="muted competition-note">'+words(offer.reason)+(ready&&offer.salaryReason?'　'+words(offer.salaryReason):'')+'</p>'+
      (offer.talks?.length?'<ol class="list talks">'+offer.talks.map(line=>'<li>'+words(line)+'</li>').join('')+'</ol>':'')+
      '<div class="button-row">'+(initial?button('first','このクラブに入る','primary',data):game.window?.completed||blocked?'':
      ready?button('accept','契約を確定する','primary',data)+
        (!loan&&!(offer.counter>=3)?button('terms','条件を交渉する','',data):''):
      button('club-talk','クラブ間の返答を確認','primary',data))+'</div></article>';
  }).join('')+'</div>';
}

function navigation() {
  return '<nav class="nav" aria-label="ゲーム画面">'+
    [['home','ホーム'],['player','選手'],['league','リーグ'],['market','契約・移籍'],['news','通知'],['guide','遊び方'],['settings','設定']].map(([key,label])=>
      button('tab',label,'','data-tab="'+key+'"'+(tab===key?' aria-current="page"':''))).join('')+'</nav>';
}

function latestFixture(p){
  const e=nextEvent(game);
  const c=clubOf(game,p);
  if(game.window) return '<section class="panel next turn"><div><p class="small-label">移籍期間</p>'+
    '<h2>'+(game.window.day===1?'前半戦が終了':'シーズン終了')+'</h2><p class="muted">成長とオファーを確認できます。</p></div>'+
    button('tab','移籍期間へ','primary','data-tab="market"')+'</section>';
  if(!e)return '';
  const target=upcomingPair(game);
  const other=target?game.clubs[target.find(x=>x!==p.club)]:null;
  const tag='シーズン '+game.season+'　'+e.day+'日目 '+e.time;
  const title=e.label??'リーグ 第'+e.step+'節';
  return '<section class="panel next turn"><div><p class="small-label">'+words(tag)+'</p><h2>'+words(title)+'</h2>'+
    '<div class="muted">'+(other?clubButton(other,'対 '):words(c?c.name+'　'+c.manager.form:'無所属・リーグを進行'))+'</div>'+
    (target?'<div class="button-row">'+button('forecast','次節の予想フォーメーション')+'</div>':'')+
    '</div>'+button('advance',e.kind==='window'?'移籍期間へ進む':'次へ進む','primary','id="advance"')+'</section>';
}

function fatigueBadge(value){
  if(value==null)return '';
  const level=value>=70?['high','高い']:value>=40?['mid','やや高い']:['low','低い'];
  return '<span class="fatigue fatigue-'+level[0]+'">疲労 '+fmt(value)+'/100・'+level[1]+'</span>';
}

function lineupPitch(line,formation,performances=null,links=[],focus=''){
  const layout=[1,...formation.split('-').map(Number)];
  const layers=[];
  let first=0;
  const own=activePlayer(game)?.id;
  layout.forEach(count=>{
    layers.unshift(line.slice(first,first+count));
    first+=count;
  });
  const strokes=links.filter(link=>link.color).map(link=>'<i class="chem-line chem-'+link.color+'" data-from="'+words(link.from)+
    '" data-to="'+words(link.to)+'" data-color="'+link.color+'" aria-hidden="true"'+
    (focus===link.from||focus===link.to?'':' hidden')+'></i>').join('');
  return '<div class="lineup-pitch">'+strokes+layers.map(group=>'<div class="pitch-row">'+group.map(e=>{
    const mark=performances?.[e.id];
    const fatigue=mark?.fatigue??e.fatigue;
    return '<button type="button" class="pitch-player'+(e.id===own?' pitch-own':'')+'" data-action="'+
      (mark?'match-player':'person')+'" data-person="'+words(e.id)+'"><span>'+words(e.role)+'</span><strong>'+words(e.name)+'</strong>'+
      (fatigue==null?'':'<span>疲労 '+fmt(fatigue)+'</span>')+
      '<span class="pitch-grade">'+(mark?matchRating(mark,true):'評価 —')+'</span></button>';
  }).join('')+'</div>').join('')+'</div>';
}

function chemistryPanel(line,links,focus,ownId,actual){
  const names=new Map(line.map(e=>[e.id,e.name]));
  const labelByColor={gold:'金',blue:'青',green:'緑'};
  const multiplierByColor={gold:'1.20',blue:'1.10',green:'1.05'};
  const list=[...links].filter(link=>names.has(link.from)&&names.has(link.to)).sort((a,b)=>b.score-a.score);
  const fromText=actual?'通常は選手をタップすると試合スタッツを開きます。':
    '通常は選手をタップすると選手情報を開きます。';
  const controls='<div class="chem-controls" aria-label="相性ラインの表示">'+
    button('chem-pick','相性を見る','','aria-pressed="false"')+
    (focus===ownId&&ownId?button('chem-own','自分','','aria-pressed="true"'):'')+
    button('chem-all','全体','','aria-pressed="false"')+
    '</div><ul class="chem-legend" aria-label="相性の倍率">'+Object.keys(labelByColor).map(color=>
      '<li><span class="chem-dot chem-'+color+'" aria-hidden="true"></span>'+labelByColor[color]+' ×'+
      multiplierByColor[color]+'</li>').join('')+'</ul>'+
    '<p class="chem-hint muted" data-default="'+words(fromText)+'">'+fromText+'</p>';
  const rows=list.map(link=>{
    const tier=link.color;
    return '<li data-pair data-from="'+words(link.from)+'" data-to="'+words(link.to)+'"'+
      (focus===link.from||focus===link.to?'':' hidden')+'>'+
      '<span class="chem-pair-names" data-name-a="'+words(names.get(link.from))+'" data-name-b="'+words(names.get(link.to))+'">'+
      words(focus===link.from?names.get(link.to):focus===link.to?names.get(link.from):names.get(link.from)+' × '+names.get(link.to))+
      '</span><strong>'+link.score+' / 100</strong>'+
      (tier?'<span class="chem-pair-tier chem-'+tier+'">'+labelByColor[tier]+' ×'+multiplierByColor[tier]+'</span>':
        '<span class="muted">補正なし</span>')+'</li>';
  }).join('');
  return {controls,rows:'<div class="chem-results"'+(focus?'':' hidden')+'><h4 class="chem-result-title"></h4>'+
    '<p class="chem-empty muted" hidden>この選手に表示できる相性はありません。</p><ul class="chem-pairs">'+rows+'</ul></div>'};
}

function updateChemistryPanel(panel){
  const focus=panel.dataset.chemFocus;
  const mode=panel.dataset.chemMode;
  const own=panel.dataset.chemOwn;
  const players=new Map([...panel.querySelectorAll('.pitch-player')].map(e=>[e.dataset.person,e]));
  const selected=players.get(focus);
  const matches=(from,to)=>focus==='all'||(focus!==''&&(from===focus||to===focus));
  const linked=new Map();
  const rank={green:1,blue:2,gold:3};
  function markLinked(id,color){
    if((rank[color]??0)>(rank[linked.get(id)]??0))linked.set(id,color);
  }
  for(const line of panel.querySelectorAll('.chem-line')){
    line.hidden=!matches(line.dataset.from,line.dataset.to);
    if(!line.hidden){
      markLinked(line.dataset.from,line.dataset.color);
      markLinked(line.dataset.to,line.dataset.color);
    }
  }
  for(const [id,card] of players){
    card.classList.toggle('chem-selected',id===focus);
    const tier=focus==='all'?'':linked.get(id);
    if(tier)card.dataset.linkTier=tier;
    else delete card.dataset.linkTier;
    if(mode==='pick')card.setAttribute('aria-pressed',String(id===focus));
    else card.removeAttribute('aria-pressed');
  }
  for(const [action,pressed] of [['chem-pick',mode==='pick'],['chem-own',!!own&&focus===own],['chem-all',focus==='all']]){
    panel.querySelector('[data-action="'+action+'"]')?.setAttribute('aria-pressed',String(pressed));
  }
  const picker=panel.querySelector('[data-action="chem-pick"]');
  picker.textContent=mode==='pick'?'相性の選択を終了':'相性を見る';
  const hint=panel.querySelector('.chem-hint');
  hint.textContent=mode==='pick'?'ピッチ上の選手をタップすると、その選手の相性に切り替わります。':hint.dataset.default;
  const results=panel.querySelector('.chem-results');
  results.hidden=!focus;
  panel.querySelector('.chem-result-title').textContent=focus==='all'?'先発全体の相性':
    (selected?.querySelector('strong')?.textContent??'')+'の相性';
  let count=0;
  for(const row of results.querySelectorAll('[data-pair]')){
    row.hidden=!matches(row.dataset.from,row.dataset.to);
    if(row.hidden)continue;
    count++;
    const names=row.querySelector('.chem-pair-names');
    names.textContent=focus===row.dataset.from?names.dataset.nameB:
      focus===row.dataset.to?names.dataset.nameA:names.dataset.nameA+' × '+names.dataset.nameB;
  }
  panel.querySelector('.chem-empty').hidden=count>0;
}

function selectChemistry(control){
  const panel=control.closest('.forecast[data-chem-mode]');
  if(!panel)return false;
  switch(control.dataset.action){
    case 'chem-pick':
      panel.dataset.chemMode=panel.dataset.chemMode==='pick'?'stats':'pick';
      break;
    case 'chem-own':
      panel.dataset.chemFocus=panel.dataset.chemOwn;
      break;
    case 'chem-all':
      panel.dataset.chemFocus=panel.dataset.chemFocus==='all'?(panel.dataset.chemOwn??''):'all';
      break;
    default:
      if(!control.classList.contains('pitch-player')||panel.dataset.chemMode!=='pick')return false;
      panel.dataset.chemFocus=control.dataset.person;
  }
  updateChemistryPanel(panel);
  drawChemistryLines();
  return true;
}

function initializeChemistryPanels(){
  for(const panel of popup.querySelectorAll('.forecast[data-chem-mode]'))updateChemistryPanel(panel);
  drawChemistryLines();
}

function drawChemistryLines(){
  for(const pitch of popup.querySelectorAll('.lineup-pitch')){
    const players=new Map([...pitch.querySelectorAll('.pitch-player')].map(e=>[e.dataset.person,e]));
    const center=element=>{
      let x=element.offsetWidth/2,y=element.offsetHeight/2;
      for(let node=element;node&&node!==pitch;node=node.offsetParent){
        x+=node.offsetLeft;
        y+=node.offsetTop;
      }
      return [x,y];
    };
    for(const stroke of pitch.querySelectorAll('.chem-line:not([hidden])')){
      const a=players.get(stroke.dataset.from),b=players.get(stroke.dataset.to);
      if(!a||!b)continue;
      const [x,y]=center(a),[endX,endY]=center(b);
      const dx=endX-x,dy=endY-y;
      stroke.style.left=x+'px';
      stroke.style.top=y+'px';
      stroke.style.width=Math.hypot(dx,dy)+'px';
      stroke.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
    }
  }
}

popup.addEventListener('toggle',drawChemistryLines,true);
window.addEventListener('resize',drawChemistryLines);

function lineupsMarkup(items,actual=false,performances=null){
  const own=activePlayer(game);
  const getClub=x=>typeof x.club==='number'?game.clubs[x.club]:x.club;
  const markers=items.map(x=>{
    const links=x.links??[];
    const playerInLine=x.line.some(e=>e.id===own?.id)?own.id:'';
    const hasScores=!!links.length;
    const panel=hasScores?chemistryPanel(x.line,links,playerInLine,playerInLine,actual):null;
    return '<section class="forecast"'+(panel?' data-chem-focus="'+words(playerInLine)+
      '" data-chem-own="'+words(playerInLine)+'" data-chem-mode="stats"':'')+'><h3>'+
      words(getClub(x).name)+'　'+words(x.form)+'</h3>'+(panel?.controls??'')+
      lineupPitch(x.line,x.form,performances,links,playerInLine)+(panel?.rows??'')+'</section>';
  }).join('');
  const ownLine=items.find(x=>getClub(x).id===own?.club);
  if(actual||!ownLine)return markers;
  const starts=ownLine.line.some(e=>e.id===own.id);
  return '<p class="small-label">'+(starts?'あなたは先発見込み':'あなたは予想先発に入っていません')+'</p>'+
    '<p class="muted">当日の起用と交代はCPU監督が決めます。</p>'+markers;
}

function openPopup(title,body,animated=false){
  matchDetailReturn=null;
  popup.classList.remove('skip-animation');
  popup.innerHTML='<div class="popup-head"><h2 id="popup-title">'+words(title)+'</h2>'+
    button('close-popup','閉じる')+'</div>'+
    (animated?'<div class="popup-skip">'+button('skip-popup','演出をスキップ')+'</div>':'')+
    '<div class="popup-body'+(animated?' reveal-result':'')+'">'+body+'</div>';
  if(!popup.open)popup.showModal();
  popup.scrollTop=0;
  initializeChemistryPanels();
}

popup.addEventListener('click',event=>{
  const control=event.target.closest('button[data-action]');
  if(!control)return;
  if(selectChemistry(control))return;
  if(control.dataset.action==='skip-popup'){
    popup.classList.add('skip-animation');
    popup.querySelector('.popup-skip')?.remove();
    popup.querySelector('.popup-head button')?.focus();
    drawChemistryLines();
    return;
  }
  if(control.dataset.action==='match-player'){openMatchPlayer(control);return;}
  if(control.dataset.action==='match-return'){restoreMatchPopup();return;}
  if(control.dataset.action==='close-popup'){popup.close();return;}
  popupRoute=['club','person','tab'].includes(control.dataset.action)?{html:popup.innerHTML,top:popup.scrollTop}:null;
  popup.close();
  action(control.dataset.action,control).catch(showError);
});

function negotiationForm(offer){
  const c=game.clubs[offer.club];
  const currentGames=contractLabels(offer).find(([label])=>label==='最低出場数')?.[1];
  return '<h3>'+clubButton(c)+'</h3><p>現在の提案　年俸 '+formatMoney(offer.salary)+' ／ '+offer.years+'年'+
    (currentGames?' ／ 最低出場 '+words(currentGames):'')+'</p>'+
    '<p class="notice error">要求を一つでも拒否された場合、このオファーは破談になり、元の条件も失効します。</p>'+
    '<form id="contract-request"><input type="hidden" name="offer-id" value="'+words(offer.id)+'"><fieldset class="terms-list"><legend>要求する条件</legend>'+
    Object.entries(CONTRACT_REQUESTS).filter(([k])=>!(k==='longer'&&offer.years>=4||k==='shorter'&&offer.years<=1||
      k==='clean'&&!['GK','CB','SB'].includes(activePlayer(game).pos))).map(([k,row])=>
      '<label><input name="requirement" type="checkbox" value="'+k+'"> '+words(row.label)+'</label>').join('')+
    '</fieldset><label class="appearance-request">最低出場試合数（1シーズン）'+
    '<input type="number" name="minimum-games" min="1" max="38" step="1" inputmode="numeric" placeholder="例 10" aria-describedby="minimum-games-help"></label>'+
    '<p id="minimum-games-help" class="muted">リーグ戦とカップ戦の合計。シーズン途中の契約は今季残り分を半分にし、端数は切り上げます。</p>'+
    '<div class="button-row"><button type="submit" class="primary">この条件をクラブに要求する</button></div></form>';
}

async function clearSolo(){
  const db=await dbRequest;
  localStorage.removeItem(KEY);
  if(db)await new Promise((resolve,reject)=>{
    const transaction=db.transaction(storeName,'readwrite');
    transaction.objectStore(storeName).delete('main');
    transaction.oncomplete=resolve;
    transaction.onerror=()=>reject(transaction.error);
    transaction.onabort=()=>reject(transaction.error);
  });
  game=null;tab='home';division=null;selectedClub=null;viewedPlayer=null;
  recordSeason=null;recordDivision=null;recordCompetition=0;recordMetric='goals';startingPos='CF';marketActivityOpen=false;
  trail.length=0;popupRoute=null;storageWarning='';
  setNotice('ソロセーブを削除しました。シーズン0から始められます。');
}

function settingsView(){
  return '<section class="panel"><h2>設定</h2><h3>ソロセーブ</h3><p>シーズン0からやり直すと、このブラウザのソロの選手、成績、クラブ名編集、移籍履歴を削除します。</p>'+
    '<div class="button-row">'+(game?button('reset-confirm','シーズン0からやり直す','warn'):'<p class="muted">現在はシーズン0です。</p>')+'</div></section>';
}

function pushView(){
  const fields={};
  for(const el of app.querySelectorAll('input[name],select[name]')){
    if(el.type!=='hidden')fields[el.name]=el.value;
  }
  trail.push({tab,division,selectedClub,viewedPlayer,recordSeason,recordDivision,recordCompetition,recordMetric,playerPane,clubPane,
    top:window.scrollY,fields,details:[...app.querySelectorAll('details')].map(d=>d.open),popup:popupRoute});
  if(trail.length>45)trail.shift();
  popupRoute=null;
}

function backView(){
  const previous=trail.pop();
  if(!previous)return;
  ({tab,division,selectedClub,viewedPlayer,recordSeason,recordDivision,recordCompetition,recordMetric,playerPane,clubPane}=previous);
  setNotice('');
  render();
  [...app.querySelectorAll('details')].forEach((d,i)=>{d.open=!!previous.details[i];});
  for(const el of app.querySelectorAll('input[name],select[name]')){
    if(Object.hasOwn(previous.fields,el.name))el.value=previous.fields[el.name];
  }
  window.scrollTo(0,previous.top);
  if(previous.popup){
    popup.innerHTML=previous.popup.html;
    popup.showModal();popup.scrollTop=previous.popup.top;
    initializeChemistryPanels();
  }
}

function ratingBadge(value){
  if(value===null||value===undefined)return '';
  const [color,label]=ratingBand(value);
  return '<span class="grade grade-'+color+'">'+Number(value).toFixed(1)+'　'+label+'</span>';
}

function statDetails(stats,match=false){
  if(!stats)return '';
  const visible=['shots','target','assists','chances','passes','complete','tackles','interceptions','clearances','saves','faced'];
  if(match)visible.unshift('goals');
  if(match)visible.push('clean');
  return '<div class="stats-grid">'+visible.map(k=>item(FIELDS[k],stats[k]??0)).join('')+
    item('パス成功率',stats.passes?fmt(rate(stats.complete,stats.passes))+'%':'—')+'</div>';
}

function highlightText(stats){
  if(stats.goals>=1)return stats.goals+'得点';
  if(stats.saves>=1)return stats.saves+'セーブ';
  if(stats.assists>=1)return stats.assists+'アシスト';
  if(stats.chances>=1)return '決定機創出 '+stats.chances+'回';
  if(stats.tackles>=1)return 'タックル成功 '+stats.tackles+'回';
  if(stats.interceptions>=1)return 'インターセプト '+stats.interceptions+'回';
  return 'パス成功 '+stats.complete+'本';
}

function matchRating(mark,compact=false){
  if(!mark.minutes)return '出場なし';
  if(mark.minutes<=7||mark.rating==null)return '評価不能';
  return compact?'評価 '+Number(mark.rating).toFixed(1):ratingBadge(mark.rating);
}

function matchPlayerRows(m){
  if(!m.performances)return '';
  return '<section class="match-squads"><h3>全選手のスタッツ</h3>'+m.lineups.map(side=>{
    const ordered=[...side.squad].sort((a,b)=>{
      const order=p=>p.start?0:p.minutes?1:2;
      return order(m.performances[a.id])-order(m.performances[b.id]);
    });
    return '<details><summary>'+words(game.clubs[side.club].name)+'　'+ordered.length+'人</summary><div class="match-players">'+
      ordered.map(e=>{
        const mark=m.performances[e.id];
        return '<button type="button" class="match-player-row" data-action="match-player" data-person="'+words(e.id)+'">'+
          '<strong>'+words(e.name)+'</strong><span>'+words(e.role)+'　'+
          (mark.minutes?(mark.start?'先発 ':'途中 ') +mark.minutes+'分':'出場なし')+'</span><span>'+
          (mark.minutes?matchRating(mark):'—')+'</span></button>';
      }).join('')+'</div></details>';
  }).join('')+'</section>';
}

function openMatchPlayer(control){
  const m=game.history[0],id=control.dataset.person;
  const mark=m?.performances?.[id]??(id===String(game.userId)?m?.personal:null);
  if(!mark)return;
  const side=m.lineups?.find(x=>x.squad?.some(e=>e.id===id)||x.line.some(e=>e.id===id));
  const player=side?.squad?.find(e=>e.id===id)??game.players[id];
  const fromPopup=popup.open;
  const restore=fromPopup?{nodes:[...popup.childNodes],top:popup.scrollTop,control}:null;
  const multiplier=mark.peakMultiplier??(mark.aptitudes?.length?1.1:1);
  const boosted=mark.abilityBase&&multiplier>1;
  openPopup(player?.name??'選手スタッツ',
    '<p class="muted">'+words(side?game.clubs[side.club].name:'')+'　'+words(mark.position??player?.role??'')+'</p>'+
    '<p class="result-personal">'+(mark.minutes?(mark.start?'先発 ':'途中出場 ')+' '+mark.minutes+'分　':'')+matchRating(mark)+'</p>'+
    '<p>'+fatigueBadge(mark.fatigue)+(mark.stamina==null?'':'　終了時スタミナ '+fmt(mark.stamina))+'</p>'+
    (mark.reason?'<p class="muted">'+words(mark.reason)+'</p>':'')+
    (mark.cupAppeal?'<p class="muted">カップ戦の活躍が今後の起用評価に反映されます。</p>':'')+
    (mark.injury?'<p class="notice error">'+words(mark.injury)+'</p>':'')+
    (mark.minutes?statDetails(mark.stats,true):'')+
    (boosted?'<details><summary>試合中の最大能力 ×'+multiplier+'</summary><p>'+
      words((mark.aptitudes??[]).map(id=>APTITUDES[id]?.name).filter(Boolean).join('・'))+
      (mark.peakLink>1?'　相性による補正 ×'+mark.peakLink:'')+
      '</p><div class="stats-grid">'+Object.entries(STATS).map(([key,label])=>abilityItem(label,mark.abilityBase[key]*multiplier,mark.abilityBase[key])).join('')+'</div></details>':''));
  matchDetailReturn=restore;
  if(restore){
    popup.querySelector('.popup-head button').outerHTML=button('match-return','試合結果に戻る');
    popup.querySelector('.popup-head button').focus();
  }
}

function restoreMatchPopup(){
  if(!matchDetailReturn)return;
  const {nodes,top,control}=matchDetailReturn;
  matchDetailReturn=null;
  popup.replaceChildren(...nodes);
  control.focus({preventScroll:true});
  popup.scrollTop=top;
  drawChemistryLines();
}

popup.addEventListener('cancel',event=>{
  if(!matchDetailReturn)return;
  event.preventDefault();
  restoreMatchPopup();
});

function matchView(m,expanded=false){
  if(!m)return '<p class="muted">所属クラブの試合結果がここに表示されます。</p>';
  const me=m.personal;
  let title=m.label+'　'+m.weather+(m.derby?'　ダービー':'');
  if(m.penalties)title+='　PK決着 '+m.penalties.join('–');
  return '<p class="muted">'+words(title)+'</p><div class="score-box"><span class="score-title">'+words(game.clubs[m.home].name)+'</span>'+
    '<span class="score">'+m.hg+' : '+m.ag+'</span><span class="score-title">'+words(game.clubs[m.away].name)+'</span></div>'+
    (m.formations?'<p class="muted">実際の先発布陣　'+words(m.formations.join(' ／ '))+'</p>':'')+
    (me?'<p class="result-personal"><strong>'+words(me.minutes? (me.start?'先発 ':'途中出場 ')+me.minutes+'分':'出場なし')+
      '</strong>'+words(me.goals?'　'+me.goals+'得点':'')+words(me.assists?'　'+me.assists+'アシスト':'')+'　'+matchRating(me)+'</p>'+
      '<p class="muted">'+words(me.reason)+' '+words(me.weatherBonus||'')+'</p>'+
      (me.minutes&&me.stamina!=null?'<p class="muted">出場終了時のスタミナ '+fmt(me.stamina)+' / 100　'+fatigueBadge(me.fatigue)+'</p>':'')+
      (me.breakthrough?'<p class="notice">成長の転機　'+words(me.breakthrough)+'</p>':'')+
      (me.injury?'<p class="notice error">'+words(me.injury)+'</p>':''):'')+
    (m.short?'<p class="competition-note result-short">'+words(m.short)+'</p>':'')+
    (m.cupGate?'<p class="muted">カップ戦入場料　各クラブ '+formatMoney(m.cupGate)+'</p>':'')+
    (m.highlights?.length?'<h3 class="competition-note">目立った選手</h3><ul class="list">'+m.highlights.map(x=>'<li>'+
      personButton(x)+'　'+ratingBadge(x.rating)+'　'+words(highlightText(x.stats))+'</li>').join('')+'</ul>':'')+
    (m.lineups?.length?'<details'+(expanded?' open':'')+'><summary>先発フォーメーション</summary>'+
      (m.performances?'<p class="muted">疲労は試合終了時。選手をタップすると詳細を表示します。</p>':'')+
      lineupsMarkup(m.lineups,true,m.performances)+'</details>':'')+
    matchPlayerRows(m)+
    (m.substitutions?.length?'<details><summary>交代と理由</summary><ul class="list">'+m.substitutions.map(e=>
      '<li>'+e.minute+'分　'+words(e.out)+' → '+words(e.in)+'<br><span class="muted">'+words(e.why)+'</span></li>'
    ).join('')+'</ul></details>':'')+
    (me?.stats?'<details><summary>自分の試合スタッツ</summary>'+statDetails(me.stats)+'</details>':'')+
    (m.goals.length?'<details><summary>得点経過</summary><ul class="list">'+m.goals.map(event=>
      '<li>'+event.minute+'分　'+words(event.name)+' ／ '+words(game.clubs[event.club].name)+
      (event.assist?'　（アシスト '+words(event.assist)+'）':'')+'</li>').join('')+'</ul></details>':'');
}

function fitView(p){
  const c=clubOf(game,p);
  if(!c) return '<p class="muted">無所属。移籍期間にクラブへ売り込めます。</p>';
  const depth=depthChart(game,c,p.pos);
  const rank=depth.findIndex(q=>q.id===p.id)+1;
  const nearby=depth.filter(q=>q.id!==p.id).slice(0,5);
  return '<p>'+words(c.manager.name)+'監督</p><p class="muted">'+
    words(c.manager.form+'　'+TACTICS[c.manager.tactic][0]+'　'+POLICIES[c.manager.policy])+'</p>'+
    '<div class="stats-grid">'+item('チーム内の序列',p.pos+' '+rank+'番手')+
    item('起用の目安',publicClubSummary(game,c.id).role)+'</div>'+
    (p.cupProof?.club===c.id&&p.cupProof.until>(p.aptitudeClub?.games??0)?'<p class="muted competition-note">カップ戦の活躍が起用評価に反映されています。</p>':'')+
    '<div class="button-row">'+button('tab','監督に相談する','primary','data-tab="consult"')+
    button('club','所属クラブを見る','','data-club="'+c.id+'"')+'</div>'+
    (p.consultation?'<p class="muted competition-note">'+words(p.consultation.reply)+'</p>':'')+
    (nearby.length?'<details><summary>同ポジションのライバル</summary><ul class="list">'+nearby.map(x=>'<li>'+
      personButton(x)+'　'+x.age+'歳　'+(depth.indexOf(x)+1)+'番手</li>').join('')+'</ul></details>':'');

}

function homeView(p){
  const m=game.history[0];
  const issues=game.inbox.filter(x=>x.type==='action'&&x.season===game.season).slice(0,2);
  const recent=m?'<div class="score-box"><span class="score-title">'+words(game.clubs[m.home].name)+'</span>'+
    '<span class="score">'+m.hg+' : '+m.ag+'</span><span class="score-title">'+words(game.clubs[m.away].name)+'</span></div>'+
    '<p class="muted">'+words(m.label)+(m.personal?'　'+matchRating(m.personal):'')+'</p>'+
    '<div class="button-row">'+button('result','試合結果を見る','primary')+'</div>':'<p class="muted">最初の試合結果をここで確認できます。</p>';
  return latestFixture(p)+
    (issues.length?'<section class="panel home-updates"><h2>お知らせ</h2><ul class="list">'+issues.map(x=>'<li>'+words(x.message)+'</li>').join('')+
      '</ul>'+button('tab','通知を開く','','data-tab="news"')+'</section>':'')+
    '<div class="split stack"><section class="panel"><h2>前回の試合</h2>'+recent+'</section>'+
    '<section class="panel"><h2>監督と起用</h2>'+fitView(p)+'</section></div>';
}

function connectionView(p){
  const entries=Object.entries(game.bonds).filter(([pair,b])=>pair.split('-').includes(p.id)&&b.value>=.45)
    .map(([pair,b])=>({other:game.players[pair.split('-').find(id=>id!==p.id)],b}))
    .filter(x=>x.other).sort((a,b)=>b.b.value-a.b.value).slice(0,6);
  return entries.length?'<ul class="list">'+entries.map(({other,b})=>'<li>'+words(other.name)+'　'+words(b.kind)+'の連携　'+
    (p.club===other.club?'同僚':'かつての仲間')+'</li>').join('')+'</ul>':'<p class="muted">共に出場した選手と連携を育てます。</p>';
}

function services(p){
  const left=specialLessonsLeft(game,p);
  return '<section class="panel"><h2>所持金の使い道</h2><p class="muted">今季の特別指導 残り <strong>'+left+' / 3回</strong></p>'+
    '<form id="service-form"><label>特別指導を受ける能力<select name="ability">'+Object.entries(STATS).map(([k,v])=>option(k,v+' '+fmt(p.stats[k]))).join('')+
    '</select></label><p class="muted" id="service-estimate"></p><div class="button-row"><button type="submit"'+(left===0?' disabled':'')+'>特別指導　1,200万円</button></div></form>'+
    '<div class="button-row">'+button('recovery','個人トレーナー　100万円')+button('analysis','映像分析　65万円')+
    button('agent','エージェント　140万円')+'</div></section>';
}

function trainingTargets(focus){
  return (TRAINING[focus]??TRAINING.balanced).slice(1)
    .map(key=>'<span class="pill">'+words(STATS[key])+'</span>').join('');
}

function traitView(p,training=false){
  const owned=(p.traits??[]).map(id=>TRAITS[id]).filter(Boolean);
  const candidates=traitCandidates(p);
  const upcoming=['training','match'].map(source=>candidates.filter(t=>t.source===source)
    .sort((a,b)=>b.progress-a.progress)[0]).filter(Boolean);
  return '<section class="panel"><h2>特殊能力</h2>'+
    (owned.length?'<ul class="list">'+owned.map(t=>'<li><strong>'+words(t.name)+'</strong>　'+words(t.description)+
      (t.source==='innate'?'・先天限定':'')+'</li>').join('')+'</ul>':'<p class="muted">習得済みの特殊能力はありません。</p>')+
    (training&&owned.length<6&&upcoming.length?'<h3>次の習得候補</h3><ul class="list">'+upcoming.map(t=>
      '<li>'+words(t.name)+'　'+(t.source==='training'?'練習':'実戦')+' '+t.progress+'%</li>').join('')+'</ul>':'')+'</section>';
}

function paneNav(label,action,current,panes){
  return '<nav class="pane-nav" aria-label="'+words(label)+'">'+panes.map(([id,title])=>
    button(action,title,'','data-pane="'+id+'" aria-pressed="'+(id===current)+'"')).join('')+'</nav>';
}

function abilitiesView(p){
  const active=playerAptitudeStatus(game,p);
  const keys=p.aptitudes??[];
  const current=new Set(active);
  const matchNotice=active.length?'<p class="notice">次の試合で適性発動見込み ×1.1</p>':'';
  const aptitudes=keys.length?'<ul class="list">'+keys.map(id=>{
    const a=APTITUDES[id];
    return '<li><strong>'+words(a?.name)+'</strong>　'+words(a?.condition)+
      (current.has(id)?' <span class="pill">発動見込み</span>':'')+'</li>';
  }).join('')+'</ul>':'<p class="muted">保有している適性はありません。</p>';
  return '<section class="panel"><h2>適性</h2>'+matchNotice+aptitudes+'</section>'+
    (p.stats?'<section class="panel"><h2>能力値</h2><div class="stats-grid">'+Object.entries(STATS).map(([k,v])=>
      abilityItem(v,active.length?p.stats[k]*1.1:p.stats[k],active.length?p.stats[k]:null)).join('')+'</div></section>':'')+traitView(p);
}

function honorsView(p){
  const rows=p.teamHonors??[];
  return '<section class="panel"><h2>チーム実績</h2>'+
    (rows.length?'<ul class="list">'+rows.map(r=>'<li><strong>'+words(r.events.join('・'))+'</strong><br><span class="muted">'+
      careerYearLabel(p,r.season)+'　'+words(game.clubs[r.club]?.name)+'　'+r.div+'部 '+r.rank+'位　'+r.games+'試合／'+r.minutes+'分</span></li>').join('')+
      '</ul>':'<p class="muted">シーズン終了後に所属クラブでの実績が記録されます。</p>')+'</section>';
}

function trainingView(p){
  return '<section class="panel"><h2>トレーニング</h2>'+
    '<form id="train-form"><div class="fields"><label>重点<select name="focus">'+Object.entries(TRAINING).map(([k,arr])=>option(k,arr[0],p.training===k)).join('')+
    '</select></label><label>負荷<select name="load">'+[['normal','通常'],['rest','休養重視'],['intense','強度を上げる']].map(([k,v])=>option(k,v,p.load===k)).join('')+
    '</select></label></div>'+
    '<div class="training-focus" aria-live="polite"><p class="small-label">伸びやすい能力</p><div id="training-targets" class="training-targets">'+
    trainingTargets(p.training)+'</div></div>'+
    '<div class="button-row"><button type="submit" class="primary">練習方針を設定</button></div></form></section>'+
    services(p)+traitView(p,true)+growthView(p);
}

function playerView(p){
  const nav=paneNav('選手ページ','player-pane',playerPane,[['status','状態'],['abilities','能力'],['training','育成'],['career','キャリア']]);
  if(playerPane==='abilities')return nav+abilitiesView(p);
  if(playerPane==='training')return nav+trainingView(p);
  if(playerPane==='career')return nav+honorsView(p)+careerView(p)+
    '<section class="panel"><h2>年俸の推移</h2>'+item('自己最高年俸',formatMoney(p.bestSalary))+
    (p.salaryHistory?.length?'<ul class="list">'+p.salaryHistory.map(r=>'<li>'+careerYearLabel(p,r.season)+'　'+
      words(game.clubs[r.club].name)+'　'+formatMoney(r.salary)+'</li>').join('')+'</ul>':'')+'</section>'+
    '<section class="panel"><details><summary>キャリアの終了</summary><p class="muted">引退した選手の記録を残して次のキャリアを始められます。</p>'+
    '<div class="button-row">'+button('retire','引退する','warn')+'</div></details></section>';
  const recent=p.last;
  return nav+'<section class="panel"><h2>コンディション</h2><div class="stats-grid">'+
    item('疲労',fmt(fatigueOf(p))+' / 100')+item('怪我',p.injured?p.injured+'試合離脱':'なし')+
    item('調子',fmt(p.form))+item('所持金',formatMoney(p.cash))+'</div></section>'+
    '<section class="panel"><h2>起用状況</h2>'+fitView(p)+
    (recent?'<p class="competition-note">直近　'+(recent.minutes?recent.minutes+'分　':'')+matchRating(recent)+'</p>':'')+
    '</section><section class="panel"><details><summary>チーム内の連携</summary>'+connectionView(p)+'</details></section>';
}

const competitionLabel=['リーグ','カップ戦','昇格プレーオフ'];

function personButton(p){
  return button('person',p.name,'club-link','data-person="'+words(p.id)+'"');
}

function growthItems(changes){
  return '<div class="stats-grid">'+changes.map(x=>
    item(STATS[x.key],(x.change>0?'+':'')+Number(x.change.toFixed(2)).toLocaleString('ja-JP',{maximumFractionDigits:2}))
  ).join('')+'</div>';
}

function careerYearLabel(p,season,dating=careerYears(game,p)){
  return (dating.estimated?'記録上の':'')+Math.max(1,season-dating.start+1)+'年目';
}

function growthView(p){
  const growth=p.seasonGrowth;
  if(!growth)return '<section class="panel"><h2>シーズンの成長</h2><p class="muted">半シーズンが終わると、成長の記録が出ます。</p></section>';
  const changes=Object.keys(STATS).map((key,i)=>({key,change:(growth.delta?.[i]||0)/100}))
    .filter(x=>x.change!==0).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
  return '<section class="panel"><h2>'+careerYearLabel(p,growth.season)+'の成長累計</h2>'+
    (changes.length?growthItems(changes.slice(0,6))+
      (changes.length>6?'<details><summary>すべての変化</summary>'+growthItems(changes.slice(6))+'</details>':''):
      '<p class="muted">能力に変化はありませんでした。</p>')+'</section>';
}

function careerView(p){
  const rows=careerFor(game,p.id);
  const dating=careerYears(game,p);
  const mine=rows.filter(row=>row.season===game.season&&row.kind===0);
  const based=mine.reduce((n,r)=>n+r.stats.rated,0);
  const current=mine[0];
  const leagueAvg=current?leaderboard(game,{season:game.season,division:current.division,competition:0,metric:'rating'}).average:null;
  return '<details class="panel career-results"><summary>キャリア成績</summary><p class="muted">通算 '+p.totals.played+
    '試合　'+p.totals.goals+'得点　'+p.totals.assists+'アシスト</p>'+
    (based?'<p class="muted">今季のリーグ平均評価 '+(mine.reduce((n,r)=>n+r.stats.points,0)/based/10).toFixed(1)+
    (leagueAvg===null?'':' ／ '+current.division+'部の平均 '+leagueAvg.toFixed(1))+'</p>':'')+

    (rows.length?rows.map(r=>{
      const stats=r.stats;
      return '<details class="record-row"><summary>'+careerYearLabel(p,r.season,dating)+'　'+r.age+'歳　'+
        words(game.clubs[r.club].name)+'　'+words(competitionLabel[r.kind])+'　'+r.division+'部</summary>'+
        '<p class="muted">'+stats.apps+'試合（先発'+stats.starts+'）　'+stats.goals+'得点　'+stats.assists+'アシスト　平均 '+
        (average(stats)?.toFixed(1)??'—')+'</p>'+statDetails(stats)+'</details>';
    }).join(''):'<p class="muted">出場するとここに記録されます。</p>')+
    (game.legacyRecords?'<p class="muted competition-note">詳細スタッツは1.0への更新後に集計しています。</p>':'')+'</details>';
}

function personView(){
  const p=game.players[viewedPlayer]??game.cpuArchive?.find(x=>x.id===viewedPlayer);
  if(!p)return '<section class="panel"><p>この選手の詳細はありません。</p></section>';
  const c=p.club==null?null:game.clubs[p.club];
  const order=c?POSITIONS.filter(pos=>pos===p.pos||p.familiarity[pos]>=.6).map(pos=>{
    const rank=depthChart(game,c,pos).findIndex(x=>x.id===p.id)+1;
    return pos+' '+rank+'番手';
  }).join(' ／ '):'';
  return '<section class="panel"><h2>'+words(p.name)+'</h2><p class="muted">'+p.age+'歳　'+words(p.pos??'')+'　'+words(p.nationality??'')+'　'+words(order)+'</p>'+ (p.energy==null?'':fatigueBadge(fatigueOf(p)))+
    (c?clubButton(c):'')+'</section>'+abilitiesView(p)+honorsView(p)+careerView(p);
}

function consultView(p){
  const c=clubOf(game,p);
  if(!c)return '<section class="panel"><p>所属クラブが決まると、監督に相談できます。</p></section>';
  const trial=positionTrialStatus(p);
  return '<section class="panel"><p class="small-label">'+words(c.name)+'</p><h2>監督との面談</h2><p>'+words(c.manager.name)+'監督</p>'+
    '<p class="muted">'+words(TACTICS[c.manager.tactic][0])+'　'+p.pos+' '+(depthChart(game,c,p.pos).findIndex(x=>x.id===p.id)+1)+'番手</p>'+
    '<form id="consult-form"><label>相談したいこと<select name="topic">'+Object.entries(CONSULT_TOPICS).map(([id,text])=>option(id,text,p.consultation?.topic===id)).join('')+
    '</select></label><label>希望ポジション（変更相談時）<select name="position">'+POSITIONS.map(pos=>option(pos,pos,(trial?.pos??p.pos)===pos)).join('')+'</select></label>'+
    '<div class="button-row"><button class="primary" type="submit">相談する</button>'+
    button('tab','練習へ','','data-tab="player"')+button('tab','移籍へ','','data-tab="market"')+'</div></form>'+
    (p.consultation?'<p class="notice">'+words(p.consultation.reply)+'</p>':'')+
    (trial?'<div class="notice"><strong>'+words(trial.pos)+'での出場経験</strong><p>'+trial.games+' / '+trial.requiredGames+
      '試合 ・ '+trial.minutes+' / '+trial.requiredMinutes+'分</p>'+
      (trial.ready?button('change-position',trial.pos+'を本職にする','primary'):'')+'</div>':'')+'</section>';
}

function recordsView(){
  const modes='<div class="button-row record-tabs">'+
    button('record-mode','試合成績',recordMode==='results'?'primary':'','data-mode="results"')+
    button('record-mode','年俸ランキング',recordMode==='salary'?'primary':'','data-mode="salary"')+'</div>';
  if(recordMode==='salary')return salaryRecords(modes);

  const season=recordSeason??game.season;
  const division=recordDivision??clubOf(game,activePlayer(game))?.div??1;
  const years=[...new Set([game.season,...Object.keys(game.ledger??{}).map(Number)])].sort((a,b)=>b-a);
  const r=leaderboard(game,{season,division,competition:recordCompetition,metric:recordMetric});
  const ending=recordMetric==='rating'?'':recordMetric.endsWith('Rate')?'%':'';
  const clubs=season===game.season?ranking(game,division).map(c=>({id:c.id,...c.table})):
    game.journal.find(j=>j.season===season)?.divisions?.[division]??[];
  const teams=clubs.length&&recordCompetition===0?'<section class="panel"><h2>チーム記録</h2><details><summary>得失点・無失点・連勝・ホームとアウェー</summary><ul class="list">'+
    clubs.map(c=>'<li>'+clubButton(game.clubs[c.id])+'<p class="muted">得点 '+c.gf+' ／ 失点 '+c.ga+
      ' ／ 無失点 '+(c.clean??'—')+' ／ 最長連勝 '+(c.bestWin??'—')+' ／ 最長無敗 '+(c.bestUnbeaten??'—')+
      ' ／ ホーム勝点 '+(c.home??'—')+' ／ アウェー勝点 '+(c.away??'—')+'</p></li>').join('')+'</ul></details></section>':'';
  return '<section class="panel"><h2>リーグ記録</h2>'+modes+'<form id="records-form" class="fields">'+
    '<label>シーズン<select name="season">'+option(0,'通算',season===0)+years.map(y=>option(y,y+'年目',season===y)).join('')+'</select></label>'+
    '<label>大会<select name="competition">'+competitionLabel.map((v,i)=>option(i,v,recordCompetition===i)).join('')+'</select></label>'+
    '<label>ディビジョン（リーグ戦）<select name="division">'+[1,2,3,4].map(x=>option(x,x+'部',x===division)).join('')+'</select></label>'+
    '<label>記録<select name="metric">'+Object.entries(RANK_METRICS).map(([k,v])=>option(k,v,k===recordMetric)).join('')+'</select></label></form>'+
    '<p class="muted competition-note">全出場者の平均評価 '+(r.average?.toFixed(1)??'—')+'　平均評価は450分以上が順位対象。</p>'+
    (r.table.length?'<ol class="list">'+r.table.slice(0,30).map(x=>{
      const p=game.players[x.id]??game.cpuArchive?.find(p=>p.id===x.id);
      return '<li>'+(p?personButton(p):'引退選手')+'　'+(recordMetric==='rating'?x.value.toFixed(1):fmt(x.value))+ending+'</li>';
    }).join('')+'</ol><p class="muted">上位 '+Math.min(30,r.total)+'人 / '+r.total+'人</p>':
    '<p class="muted">集計対象の記録はまだありません。</p>')+'</section>'+teams;
}

function salaryRecords(modes){
  const ages=[['','すべて'],['16','16〜19歳'],['20','20〜22歳'],['23','23〜26歳'],['27','27〜30歳'],['31','31歳以上']];
  const ageIndex=ages.findIndex(([key])=>key===payAge);
  const lower=Number(payAge),upper=Number(ages[ageIndex+1]?.[0]??Infinity);
  const candidates=Object.values(game.players).filter(p=>!p.retired&&p.contract&&
    (!payDivision||game.clubs[p.club]?.div===payDivision)&&(!payPosition||p.pos===payPosition)&&
    (!payAge||p.age>=lower&&p.age<upper)).sort((a,b)=>b.contract.salary-a.contract.salary||Number(a.id)-Number(b.id));
  const rank=p=>1+candidates.findIndex(x=>x.contract.salary===p.contract.salary);
  const own=candidates.find(p=>p.id===game.userId);
  return '<section class="panel"><h2>リーグ記録</h2>'+modes+'<form class="fields" id="salary-filters">'+
    '<label>部<select name="pay-division">'+[0,1,2,3,4].map(x=>option(x,x?x+'部':'全リーグ',payDivision===x)).join('')+'</select></label>'+
    '<label>年齢<select name="pay-age">'+ages.map(([id,label])=>option(id,label,id===payAge)).join('')+'</select></label>'+
    '<label>ポジション<select name="pay-position">'+option('','すべて',!payPosition)+POSITIONS.map(x=>option(x,x,x===payPosition)).join('')+'</select></label>'+
    '</form><p class="muted competition-note">'+(own?'自分の順位 '+rank(own)+'位 ／ ':'対象 ')+candidates.length+'人</p>'+
    (candidates.length?'<table class="pay-ranking"><thead><tr><th>順位</th><th>選手</th><th>年俸</th></tr></thead><tbody>'+
      candidates.slice(0,30).map(p=>'<tr'+(p.id===game.userId?' class="mine"':'')+'><td>'+rank(p)+'</td><td>'+personButton(p)+
        '<small>'+words(game.clubs[p.club]?.name??'')+'　'+p.age+'歳 '+p.pos+'</small></td><td>'+formatMoney(p.contract.salary)+'</td></tr>').join('')+'</tbody></table>':
      '<p class="muted">該当する選手はいません。</p>')+'</section>';
}

function guideView(){
  return '<section class="panel"><h2>遊び方</h2><ol class="list guide-list">'+guide.map(([title,body])=>
    '<li><h3>'+words(title)+'</h3><p>'+words(body)+'</p></li>').join('')+'</ol>'+
    '<div class="button-row">'+button('tab','ホームへ','primary','data-tab="home"')+'</div></section>';
}

function cupsView(p){
  if(!game.cups)return '<section class="panel"><h2>カップ戦トーナメント</h2><p>次のシーズン開幕時に新しい組み合わせを発表します。</p></section>';
  const id=cupSelection??0;
  const cup=game.cups[id];
  const own=p.club;
  let ownMatch=null;
  for(let r=cup.rounds.length-1;r>=0&&own!=null;r--){
    const index=cup.rounds[r].matches.findIndex(m=>m.teams.includes(own));
    if(index!==-1){ownMatch='cup-'+r+'-'+index;break;}
  }
  return '<section class="panel"><h2>カップ戦トーナメント</h2><div class="button-row">'+game.cups.map((t,i)=>
    button('cup-select',i===0?t.name:t.division+'部',i===id?'primary':'','data-cup="'+i+'"')).join('')+'</div><h3>'+words(cup.name)+'</h3>'+
    (cup.holder===null?'':'<p>優勝　'+clubButton(game.clubs[cup.holder])+'</p>')+
    (ownMatch?'<p><a href="#'+ownMatch+'">自クラブの試合へ</a></p>':'')+
    '<div class="cup-bracket" tabindex="0" aria-label="トーナメント表。横にスクロールできます。">'+cup.rounds.map((round,r)=>
      '<section class="cup-round"><h4>'+words(round.label)+' <span class="muted">'+round.day+'日目 '+round.time+'</span></h4>'+
      round.matches.map((m,i)=>{
        const bye=r===0&&m.teams[1]===null;
        const ownMatch=own!=null&&m.teams.includes(own);
        return '<article class="cup-match'+(ownMatch?' cup-own':'')+'" id="cup-'+r+'-'+i+'"><small>第'+(i+1)+'試合'+
          (bye?'・初戦免除':'')+'</small>'+m.teams.map((team,side)=>team===null?(bye?'':'<div>進出クラブ未定</div>'):
          '<div class="cup-team'+(m.winner===team?' cup-winner':'')+'">'+clubButton(game.clubs[team])+
          (m.hg===undefined?'':'<b>'+(side===0?m.hg:m.ag)+'</b>')+'</div>').join('')+
          (m.penalties?'<small>PK '+m.penalties.join('–')+'</small>':m.extraTime?'<small>延長</small>':'')+
          (r+1<cup.rounds.length?' <a class="cup-next" href="#cup-'+(r+1)+'-'+Math.floor(i/2)+'">次の山へ →</a>':'')+'</article>';
      }).join('')+'</section>').join('')+'</div></section>';
}

function leagueView(p){
  const c=clubOf(game,p);
  const d=division??c?.div??4;
  const list=ranking(game,d);
  const past=game.journal[0];
  return '<section class="panel"><h2>'+d+'部 順位表</h2><div class="button-row">'+button('tab','リーグ記録','primary','data-tab="records"')+button('tab','カップ戦','','data-tab="cups"')+[1,2,3,4].map(x=>
    button('division',x+'部',d===x?'primary':'','data-div="'+x+'"')).join('')+'</div>'+
    '<table class="stack"><thead><tr><th>順</th><th>クラブ</th><th>試</th><th class="compact-col">勝</th><th>得失</th><th>勝点</th></tr></thead><tbody>'+
    list.map((x,i)=>'<tr'+(x.id===p.club?' class="mine"':'')+'><td>'+(i+1)+'</td><td>'+clubButton(x)+'</td><td>'+x.table.p+
      '</td><td class="compact-col">'+x.table.w+'</td><td>'+(x.table.gf-x.table.ga)+'</td><td>'+x.table.pts+'</td></tr>').join('')+
    '</tbody></table></section>'+
    (past?'<section class="panel"><h2>シーズン '+past.season+' の結果</h2><p>リーグ優勝　'+words(past.champion)+'</p>'+
      '<p>カップ優勝　'+words(past.cup||'—')+'</p>'+ (past.divisionCups??[]).map((name,i)=>'<p>'+ (i+1)+'部カップ優勝　'+words(name??'—')+'</p>').join('')+'<details><summary>昇格・降格</summary><ul class="list">'+
      [...past.up,...past.down].map(x=>'<li>'+words(x)+'</li>').join('')+'</ul></details></section>':'')+
    (c?'<section class="panel"><h2>クラブの経営</h2><p>'+words(RECRUIT[c.recruit]+' / '+SPEND[c.spend]+' / '+SALES[c.sales])+'</p></section>':'');
}

function reputationText(club) {
  const evaluation=clubReputation(club);
  return evaluation.level+' / 10　'+evaluation.label;
}

function clubView(){
  const club=game.clubs[selectedClub];
  const roster=teamRoster(game,club);
  const top='<section class="panel section-heading"><p class="small-label">'+club.div+'部</p><h2>'+words(club.name)+'</h2></section>'+
    paneNav('クラブページ','club-pane',clubPane,[['overview','概要'],['squad','選手'],['recruit','補強'],['finance','財政']]);
  if(clubPane==='finance'){
    const budget=clubBudget(game,club);
    const cup=club.cupIncome?.season===game.season?club.cupIncome:null;
    return top+'<section class="panel"><h2>クラブの財政</h2><div class="stats-grid">'+
      item('資金残高',formatMoney(budget.cash))+item('年俸総額',formatMoney(budget.wages))+item('補強余力の目安',formatMoney(budget.market))+
      item('今季のカップ戦入場料',formatMoney(cup?.gate??0))+item('今季のカップ戦優勝賞金',formatMoney(cup?.prize??0))+
      (budget.latest?item('直近の分配金',formatMoney(budget.latest.distribution))+item('直近のリーグ入場料',formatMoney(budget.latest.gate))+
        item('直近の運営費',formatMoney(budget.latest.operating??0)):'')+'</div></section>';
  }
  if(clubPane==='recruit'){
    const needs=recruitmentNeeds(game,club).filter(n=>n.score>0).slice(0,3);
    return top+'<section class="panel"><h2>補強ポイント</h2>'+
      (needs.length?'<ul class="list">'+needs.map(n=>'<li><strong>'+n.pos+'</strong>　'+words(n.reason)+'</li>').join('')+'</ul>':
        '<p class="muted">優先するポジションはありません。</p>')+'</section>';
  }
  if(clubPane==='squad')return top+
    '<section class="panel"><h2>所属選手 <span class="muted">'+roster.length+' / '+ROSTER_LIMIT+'人</span></h2>'+
    '<p class="muted">'+(roster.length<17?'選手層が薄くなっています。 ':'')+words('本職不在 '+(POSITIONS.filter(pos=>!roster.some(p=>p.pos===pos)).join('・')||'なし'))+'　選手名を開くと能力値が見られます。</p>'+
    (roster.length?[...POSITIONS].map(pos=>{
      const group=roster.filter(p=>p.pos===pos);
      if(!group.length)return '';
      return '<div class="club-group"><h3>'+pos+'</h3>'+group.map(p=>
        '<div class="roster-row">'+personButton(p)+' <span class="muted">'+p.age+'歳</span> '+fatigueBadge(fatigueOf(p))+'</div>'
      ).join('')+'</div>';
    }).join(''):'<p class="muted">所属選手はいません。</p>')+'</section>';

  const placing=ranking(game,club.div).findIndex(c=>c.id===club.id)+1;
  return top+'<section class="panel"><h2>今季のクラブ</h2><div class="stats-grid">'+
    item('クラブ評価',reputationText(club))+item('今季の成績',placing+'位・勝点 '+club.table.pts)+
    item('練習施設',fmt(club.facility)+'/100')+item('基本フォーメーション',club.manager.form)+'</div>'+
    '<p class="competition-note">'+words(club.manager.name+'監督　'+TACTICS[club.manager.tactic][0])+'</p>'+
    '<p class="muted">'+words(RECRUIT[club.recruit]+' / '+SPEND[club.spend]+' / '+SALES[club.sales])+'</p>'+
    '<details><summary>クラブ名を変更</summary><form id="club-name-form"><label>クラブ名'+
    '<input name="club-name" maxlength="32" required value="'+words(club.name)+'"></label>'+
    '<div class="button-row"><button type="submit">クラブ名を保存</button></div></form></details>'+
    '<div class="button-row">'+button('tab','順位表へ','','data-tab="league"')+'</div></section>';
}

function marketActivityView(){
  const entries=(game.marketActivity??[]).slice(0,MARKET_ACTIVITY_LIMIT);
  if(!entries.length)return '';
  const team=id=>id==null?'無所属':game.clubs[id]?clubButton(game.clubs[id]):'クラブ不明';
  return '<details id="market-activity" class="panel"'+(marketActivityOpen?' open':'')+'>'+
    '<summary>移籍市場の動き <span class="muted">直近'+entries.length+'件</span></summary><ul class="list">'+
    entries.map(entry=>{
      const player=game.players[entry.playerId]??game.cpuArchive?.find(p=>p.id===entry.playerId);
      const person=player?personButton(player):'選手';
      const destination=team(entry.toClubId);
      let content;
      switch(entry.kind){
        case 'transfer':
        case 'loan':
          content=person+' <span class="muted">'+(entry.kind==='loan'?'期限付き移籍':entry.fromClubId==null?'加入':'完全移籍')+
            '</span><div class="market-activity-route">'+team(entry.fromClubId)+' → '+destination+'</div>'+
            (entry.reunion?'<p class="muted">推薦した元同僚 '+words(entry.reunion)+'</p>':'');
          break;
        case 'renewal': content=person+'　'+destination+'で契約更新';break;
        case 'offer': content=destination+'から'+person+'にオファー';break;
        case 'withdrawn': content=destination+'が'+person+'へのオファーを取り下げ';break;
        default: content=words(entry.message);
      }
      const label=entry.season?'シーズン'+entry.season+(entry.day===1?' 前半終了':' シーズン末')+'　':'';
      return '<li><small class="muted">'+words(label)+'<time>'+words(entry.time)+'</time></small>'+
        '<div>'+content+'</div></li>';
    }).join('')+'</ul></details>';
}

function marketView(p){
  const w=game.window;
  const c=clubOf(game,p);
  const left=p.contract?p.contract.expires-currentHalf(game):0;
  const title='<section class="panel"><h2>契約・移籍</h2><div class="stats-grid">'+item('所属',c?.name??'無所属')+
    item('年俸',p.contract?formatMoney(p.contract.salary):'—')+item('残り契約',left>0?fmt(left/2)+'年':'—')+
    item('市場価値',formatMoney(marketValue(p,c)))+'</div>'+
    (p.loan?'<p class="notice">レンタル元 '+words(game.clubs[p.loan.from].name)+'</p>':'')+
    (p.contract&&contractLabels(p.contract).length?'<details><summary>現在の契約条項</summary><ul class="list">'+
    contractLabels(p.contract).map(([label,val])=>'<li>'+words(label)+'　'+words(val)+'</li>').join('')+'</ul></details>':'')+'</section>';
  if(!w) return title+'<section class="panel"><p class="muted">移籍市場は1日目と2日目の19:00に開きます。</p></section>'+marketActivityView();
  const growth=w.growth;
  const marketOpen=(w.minute??0)<710;
  return title+(canRequestLoan(p,w.half)?'<section class="panel">'+button('contract-loan','出場不足条項でレンタル希望を提出')+'</section>':'')+'<section class="panel next turn"><div><p class="small-label">移籍期間 '+marketTime(w.minute??0)+' ／ 締切 07:00</p><h2>'+
    (w.day===2?'シーズンを終える':'後半戦を始める')+'</h2><p class="muted">'+
    (w.completed?'契約が成立しました。':'オファーは本人の承諾で成立します。')+'</p></div>'+
    '<div class="button-row">'+(marketOpen?button('market-tick','10分進める','primary')+
      button('market-hour','1時間進める'):'')+button('close-window','移籍期間を終える')+'</div></section>'+
    '<section class="panel"><h2>届いたオファー</h2>'+offersMarkup(w.offers)+'</section>'+marketActivityView()+
    '<section class="panel"><h2>半シーズンの成長</h2>'+
    (growth?'<p class="muted">重点 '+words(growth.focus)+'　出場 '+growth.minutes+'分'+
      (growth.partner?'　練習で好連携 '+words(growth.partner):'')+'</p>':'')+
    (growth?.peakMaintenance?'<p class="muted competition-note">実戦経験がピークの維持に役立っています。</p>':'')+
    (growth?.matchFocus?.length?'<p class="muted competition-note">試合で磨いた能力　'+words(growth.matchFocus.join('・'))+'</p>':'')+
    (growth?.events??[]).map(event=>'<p class="notice">'+words(event)+'</p>').join('')+
    (growth?.breakthrough?'<p class="notice">成長の転機が訪れました。</p>':'')+
    (growth?.changes.length?growthItems(growth.changes.slice(0,8))+
      (growth.changes.length>8?'<details><summary>すべての変化</summary>'+growthItems(growth.changes.slice(8))+'</details>':''):
      '<p class="muted">能力に変化はありませんでした。</p>')+'</section>'+
    (!w.completed?'<section class="panel"><h2>クラブに売り込む</h2><form id="pitch-form"><label>希望クラブ<select name="club">'+
    game.clubs.filter(x=>x.id!==p.club).slice().sort((a,b)=>a.div-b.div||a.id-b.id).map(x=>option(x.id,x.div+'部 '+x.name)).join('')+
    '</select></label><div class="button-row"><button type="submit">売り込む</button></div></form></section>':'');
}

function newsView(){
  const pending=game.window?.completed?[]:(game.window?.offers??[]).filter(x=>['clubs','terms'].includes(x.stage));
  const action=game.inbox.filter(x=>x.type==='action');
  const history=game.inbox.filter(x=>x.type!=='action');
  const entries=rows=>rows.map(x=>'<li><span class="small-label">シーズン '+x.season+
    '</span><br>'+words(x.message)+'</li>').join('');
  return '<section class="panel"><h2>通知</h2>'+
    (pending.length?'<h3>返答期限のあるオファー</h3><ul class="list">'+pending.map(x=>'<li>'+
      words(game.clubs[x.club].name)+'　'+(x.deadline==null?'':marketTime(x.deadline)+'まで')+'</li>').join('')+'</ul>'+
      button('tab','契約・移籍を開く','primary','data-tab="market"'):'')+
    (action.length?'<h3>重要なお知らせ</h3><ul class="list">'+entries(action)+'</ul>':'')+
    (history.length?'<details'+(!pending.length&&!action.length?' open':'')+'><summary>その他の通知</summary><ul class="list">'+entries(history)+'</ul></details>':'')+
    (!pending.length&&!action.length&&!history.length?'<p class="muted">通知はありません。</p>':'')+'</section>';
}

function render() {
  const activity=app.querySelector('#market-activity');
  if(activity)marketActivityOpen=activity.open;
  try{renderPage(activePlayer(game));}finally{
    if(trail.length)app.insertAdjacentHTML('beforeend',button('back','← 戻る','sticky-back'));
  }
}
function renderPage(p){
  if(tab==='settings'&&(!p||game.initialOffers.length)){app.innerHTML=updates()+settingsView();return;}
  if(tab==='guide'&&(!p||game.initialOffers.length)){app.innerHTML=guideView();return;}
  if(!p){app.innerHTML=setup();return;}
  if(game.initialOffers.length&&tab!=='club'){
    app.innerHTML=header(p)+updates()+'<section class="panel"><h2>最初のオファー</h2><p class="muted">年俸だけでなく、練習施設と起用方針を比べて選んでください。</p></section>'+
      '<div class="stack">'+offersMarkup(game.initialOffers,true)+'</div>';
    return;
  }
  const pages={home:homeView,player:playerView,league:leagueView,cups:cupsView,club:clubView,market:marketView,news:newsView,consult:consultView,person:personView,records:recordsView,guide:guideView,settings:settingsView};
  app.innerHTML=header(p)+navigation()+updates()+pages[tab](p)+'<p class="bottom-info">ソロ進行 · このブラウザに自動保存</p>';
  refreshEstimate();
}

function refreshEstimate(){
  const element=document.querySelector('#service-estimate');
  const form=document.querySelector('#service-form');
  if(!element||!form) return;
  const p=activePlayer(game),key=new FormData(form).get('ability');
  const value=p.stats[key];
  const range=value<60?'＋3〜4':value<75?'＋2〜3':value<90?'＋0.3〜0.8':value<100?'＋0.1〜0.3':'上限に到達';
  element.textContent='上昇見込み '+range+'　所持金 '+formatMoney(p.cash);
}

function selectTab(target){
  if(target!==tab)pushView();
  tab=target;
  setNotice('');
  render();
  window.scrollTo(0,0);
}

async function action(name,element){
  if(busy) return;
  setNotice('');
  if(name==='back'){backView();return;}
  if(name==='match-player'){openMatchPlayer(element);return;}
  if(name==='result'){openPopup('試合結果',matchView(game.history[0],true));return;}
  if(name==='player-pane'){playerPane=element.dataset.pane;render();app.querySelector('[data-action="player-pane"][aria-pressed="true"]')?.focus({preventScroll:true});return;}
  if(name==='club-pane'){clubPane=element.dataset.pane;render();app.querySelector('[data-action="club-pane"][aria-pressed="true"]')?.focus({preventScroll:true});return;}
  if(name==='tab'){selectTab(element.dataset.tab);return;}
  if(name==='reset-confirm'){
    openPopup('シーズン0からやり直す','<p>このブラウザのソロセーブを削除します。消したデータは元に戻せません。</p>'+
      '<div class="button-row">'+button('reset','ソロセーブを削除する','warn')+'</div>');
    return;
  }
  if(name==='reset'){
    busy=true;
    try{await clearSolo();}
    finally{busy=false;render();window.scrollTo(0,0);}
    return;
  }
  if(name==='terms'){
    const offer=game.window?.offers.find(o=>o.id===element.dataset.id);
    if(offer?.stage==='terms'&&!game.window.completed)openPopup('個人契約の交渉',negotiationForm(offer));
    return;
  }
  if(name==='contract-loan'){setNotice(requestContractLoan(game));await saveAndRender();return;}
  if(name==='forecast'){
    const items=forecast(game);
    if(items)openPopup('次節の予想フォーメーション',lineupsMarkup(items),true);
    return;
  }
  if(name==='person'){pushView();viewedPlayer=element.dataset.person;tab='person';render();window.scrollTo(0,0);return;}
  if(name==='cup-select'){cupSelection=Number(element.dataset.cup);render();return;}
  if(name==='record-mode'){recordMode=element.dataset.mode;render();return;}
  if(name==='division'){division=Number(element.dataset.div);render();return;}
  if(name==='club'){
    const id=Number(element.dataset.club);
    if(!game.clubs[id])return;
    pushView();
    selectedClub=id;clubPane='overview';
    division=game.clubs[id].div;
    tab='club';render();
    window.scrollTo(0,0);
    return;
  }
  if(name==='retire'&&!window.confirm('この選手を引退させますか？ 現在のキャリアは終了します。'))return;
  switch(name){
    case 'first': acceptInitial(game,element.dataset.id);tab='home';division=null;trail.length=0;break;
    case 'advance':{
      const result=advance(game);
      if(result?.window)tab='market';
      await saveAndRender();
      if(result?.ownFixture)openPopup('試合結果',matchView(game.history[0],true),true);
      return;
    }
    case 'accept': if(acceptOffer(game,element.dataset.id))setNotice('合意しました。');break;
    case 'club-talk': resolveClubOffer(game,element.dataset.id);break;
    case 'change-position': if(confirmPositionChange(game))setNotice('本職を変更しました。');break;
    case 'market-tick': advanceMarket(game);break;
    case 'market-hour': advanceMarket(game,6);break;
    case 'close-window': closeWindow(game);tab='home';division=null;break;
    case 'retire': retireUser(game);tab='home';trail.length=0;break;
    case 'recovery': case 'analysis': case 'agent':
      setNotice(buyCareerService(game,name));break;
    default:return;
  }
  await saveAndRender();
}

async function saveAndRender(){
  busy=true;
  try{await save();}
  finally{busy=false;render();}
}

function showError(e){
  setNotice(e.message,true);
  render();
}

app.addEventListener('click',event=>{
  const btn=event.target.closest('button[data-action]');
  if(!btn)return;
  if(btn.dataset.action==='advance'){
    if(busy)return;
    busy=true;btn.disabled=true;btn.textContent='試合を処理中…';
    window.setTimeout(()=>{
      busy=false;
      action(btn.dataset.action,btn).catch(showError);
    },25);
    return;
  }
  action(btn.dataset.action,btn).catch(showError);
});

app.addEventListener('change',event=>{
  if(event.target.id==='position'){
    startingPos=event.target.value;
    document.querySelector('#style').innerHTML=STYLES[startingPos].map(([label],i)=>option(i,label)).join('');
  }
  const filters=event.target.closest('form#records-form');
  if(filters){
    const values=new FormData(filters);
    recordSeason=Number(values.get('season'));
    recordDivision=Number(values.get('division'));
    recordCompetition=Number(values.get('competition'));
    recordMetric=values.get('metric');
    render();
  }
  const payFilters=event.target.closest('form#salary-filters');
  if(payFilters){
    const data=new FormData(payFilters);
    payDivision=Number(data.get('pay-division'));
    payAge=data.get('pay-age');
    payPosition=data.get('pay-position');
    render();
  }
  if(event.target.name==='ability') refreshEstimate();
  if(event.target.name==='focus')document.querySelector('#training-targets').innerHTML=trainingTargets(event.target.value);
});

app.addEventListener('submit',async event=>{
  event.preventDefault();
  if(busy) return;
  const form=event.target, data=new FormData(form);
  try{
    if(form.id==='create-form'){
      const n=new Uint32Array(1);crypto.getRandomValues(n);
      game=startCareer(n[0],{name:data.get('name'),age:data.get('age'),pos:data.get('position'),style:data.get('style')},game);
      tab='home';division=null;
    } else if(form.id==='club-name-form'){
      const name=String(data.get('club-name')??'').trim();
      if(!name||name.length>32){setNotice('クラブ名は1〜32文字で入力してください。',true);render();return;}
      if(game.clubs.some(c=>c.id!==selectedClub&&c.name===name)){
        setNotice('同じ名前のクラブがあります。',true);render();return;
      }
      game.clubs[selectedClub].name=name;
      setNotice('クラブ名を保存しました。');
    } else if(form.id==='train-form'){
      setTraining(game,data.get('focus'),data.get('load'));setNotice('練習方針を設定しました。');
    } else if(form.id==='consult-form'){
      const p=activePlayer(game),topic=data.get('topic'),c=clubOf(game,p);
      const reply=managerReply(game,p,c,topic,data.get('position'));
      if(reply)p.consultation={topic,reply};

    } else if(form.id==='pitch-form'){
      setNotice(pitch(game,Number(data.get('club'))));
    } else if(form.id==='service-form'){
      const p=activePlayer(game);
      if(p.cash>=1200&&!window.confirm(STATS[data.get('ability')]+'の特別指導に1,200万円を支払いますか？'))return;
      setNotice(buyCareerService(game,'special',data.get('ability')));
    } else return;
    await saveAndRender();
  } catch(e){showError(e);}
});

popup.addEventListener('submit',async event=>{
  if(event.target.id!=='contract-request')return;
  event.preventDefault();
  if(busy)return;
  const data=new FormData(event.target);
  try{
    if(counterOffer(game,data.get('offer-id'),data.getAll('requirement'),data.get('minimum-games'))){
      popup.close();
      await saveAndRender();
    }
  }catch(e){
    let error=popup.querySelector('.terms-error');
    if(!error){error=document.createElement('p');error.className='notice error terms-error';error.setAttribute('role','alert');event.target.append(error);}
    error.textContent=e.message;
  }
});

loadSaved().then(render);
