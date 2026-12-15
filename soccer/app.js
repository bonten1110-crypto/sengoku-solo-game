import {STYLES, POLICIES, PRIORITIES, RECRUIT, SALES, SPEND} from './data.js?v=011';
import {
  POSITIONS, STATS, TACTICS, TRAINING, SAVE_VERSION, activePlayer, advance, acceptInitial, acceptOffer,
  closeWindow, nextEvent, retireUser, counterOffer, pitch, startCareer, setTraining, speakToManager,
  buyCareerService, currentHalf, clubOf, marketValue, positionRating, publicClubSummary, ranking, formatMoney
} from './engine.js?v=011';
import {upgradeClubNames, clubReputation, teamRoster} from './world.js?v=011';

const KEY='club-career.soccer.solo.v01';
const storeName='career';
const app=document.querySelector('#app');
const number=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:1});
const fmt=v=>number.format(v);
const escapeText=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
const words=escapeText;
let game=null;
let tab='home';
let division=null;
let selectedClub=null;
let notice='';
let error=false;
let startingPos='CF';
let storageWarning='';
let busy=false;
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
      if(game) upgradeClubNames(game);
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
function abilityItem(label,value){
  const band=value>=80?'elite':value>=65?'high':value>=50?'mid':'base';
  return '<div class="stat ability-'+band+'"><span>'+words(label)+'</span><b>'+fmt(value)+'</b></div>';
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
  return '<section class="hero"><div><p class="kicker">選手キャリア　シーズン '+game.season+'</p><h1>'+words(p.name)+'</h1><p>'+
    words((c?c.div+'部　'+c.name:'無所属')+'　'+p.age+'歳　'+p.pos+'　'+STYLES[p.pos][p.style][0])+'</p></div></section>';
}
function setup(){
  const last=game?.retired[0]?game.players[game.retired[0]]:null;
  return '<section class="hero"><div><p class="kicker">選手キャリア</p><h1>クラブキャリア</h1>'+
    '<p>一人の選手として、80クラブのリーグで出場機会をつかむ。ソロでは自分のペースでシーズンを進められます。</p></div></section>'+
    updates()+
    '<section class="panel"><h2>'+ (last?'次の選手を作る':'選手を作る')+'</h2>'+
    (last?'<p class="muted">'+words(last.name)+'のキャリアを記録しました。通算 '+last.totals.played+'試合。</p>':'')+
    '<form id="create-form"><div class="fields"><label>選手名<input name="name" maxlength="24" required placeholder="例：青井 蓮" autocomplete="off"></label>'+
    '<label>開始年齢<select name="age">'+[16,17,18].map(x=>option(x,x+'歳',x===17)).join('')+'</select></label>'+
    '<label>希望ポジション<select id="position" name="position">'+POSITIONS.map(x=>option(x,x,x===startingPos)).join('')+'</select></label>'+
    '<label>プレースタイル<select id="style" name="style">'+STYLES[startingPos].map(([label],i)=>option(i,label)).join('')+'</select></label></div>'+
    '<div class="button-row"><button class="primary" type="submit">最初のオファーを見る</button></div></form></section>';
}

function offersMarkup(list,initial=false){
  if(!list.length)return '<p class="muted">現在、届いているオファーはありません。</p>';
  return '<div class="cards market-cards">'+list.map(offer=>{
    const c=publicClubSummary(game,offer.club);
    const loan=offer.type==='loan';
    const heading=loan?'期限付き移籍':initial?'初回オファー':offer.club===activePlayer(game).club?'契約延長':'完全移籍';
    const rows=[
      ['年俸',formatMoney(offer.salary)],
      ['期間',loan?(offer.duration===2?'1シーズン':'半シーズン'):offer.years+'年'+(!initial&&game.window?.half%2?' ＋ 今季残り':'')],
      ['起用',offer.role],
      ['戦術',c.formation+'　'+c.tactic],
      ['施設',fmt(c.facility)+'/100'],
      ['クラブ評価',reputationText(game.clubs[offer.club])]
    ];
    if(!initial)rows.push([loan?'レンタル料':'移籍金',formatMoney(offer.fee)]);
    if(loan)rows.push(['年俸負担','移籍先 '+Math.round(offer.share*100)+'%']);
    return '<article class="panel offer"><p class="eyebrow">'+words(c.div+'部 / '+heading)+'</p><h3>'+words(c.name)+'</h3>'+
      '<dl>'+rows.map(([k,v])=>'<dt>'+words(k)+'</dt><dd>'+words(v)+'</dd>').join('')+'</dl>'+
      '<p class="muted competition-note">'+words(offer.counterText||offer.reason)+'</p><div class="button-row">'+
      (initial||!game.window?.completed?
        button(initial?'first':'accept',initial?'このクラブに入る':'条件を受け入れる','primary','data-id="'+words(offer.id)+'"')+
        (!initial&&!loan&&!offer.counter?button('counter','年俸を再交渉','','data-id="'+words(offer.id)+'"'):''):'')+
      '</div></article>';
  }).join('')+'</div>';
}

function navigation() {
  return '<nav class="nav" aria-label="ゲーム画面">'+
    [['home','ホーム'],['player','選手'],['league','リーグ'],['market','契約・移籍'],['news','通知']].map(([key,label])=>
      button('tab',label,'','data-tab="'+key+'"'+(tab===key?' aria-current="page"':''))).join('')+'</nav>';
}

function latestFixture(p){
  const e=nextEvent(game);
  const c=clubOf(game,p);
  if(game.window) return '<section class="panel next turn"><div><p class="small-label">移籍期間</p>'+
    '<h2>'+(game.window.day===1?'前半戦が終了':'シーズン終了')+'</h2><p class="muted">成長とオファーを確認できます。</p></div>'+
    button('tab','移籍期間へ','primary','data-tab="market"')+'</section>';
  if(!e)return '';
  const target=e.pairs?.find(pair=>pair.includes(p.club));
  const other=target?game.clubs[target.find(x=>x!==p.club)]:null;
  const tag='シーズン '+game.season+'　'+e.day+'日目 '+e.time;
  const title=e.label??'リーグ 第'+e.step+'節';
  return '<section class="panel next turn"><div><p class="small-label">'+words(tag)+'</p><h2>'+words(title)+'</h2>'+
    '<div class="muted">'+(other?clubButton(other,'対 '):words(c?c.name+'　'+c.manager.form:'無所属・リーグを進行'))+'</div>'+
    '</div>'+button('advance',e.kind==='window'?'移籍期間へ進む':'次へ進む','primary','id="advance"')+'</section>';
}

function matchView(m){
  if(!m)return '<p class="muted">所属クラブの試合結果がここに表示されます。</p>';
  const me=m.personal;
  let title=m.label+'　'+m.weather+(m.derby?'　ダービー':'');
  if(m.penalties)title+='　PK決着 '+m.penalties.join('–');
  return '<p class="muted">'+words(title)+'</p><div class="score-box"><span class="score-title">'+words(game.clubs[m.home].name)+'</span>'+
    '<span class="score">'+m.hg+' : '+m.ag+'</span><span class="score-title">'+words(game.clubs[m.away].name)+'</span></div>'+
    (me?'<p><strong>'+words(me.minutes? (me.start?'先発 ':'途中出場 ')+me.minutes+'分　評価 '+me.rating:'出場なし')+
      '</strong>'+words(me.goals?'　'+me.goals+'得点':'')+words(me.assists?'　'+me.assists+'アシスト':'')+'</p>'+
      '<p class="muted">'+words(me.reason)+' '+words(me.weatherBonus||'')+'</p>'+
      (me.breakthrough?'<p class="notice">成長の転機　'+words(me.breakthrough)+'</p>':'')+
      (me.injury?'<p class="notice error">'+words(me.injury)+'</p>':''):'')+
    (m.goals.length?'<details><summary>得点経過</summary><ul class="list">'+m.goals.map(event=>
      '<li>'+event.minute+'分　'+words(event.name)+' ／ '+words(game.clubs[event.club].name)+
      (event.assist?'　（アシスト '+words(event.assist)+'）':'')+'</li>').join('')+'</ul></details>':'');
}

function fitView(p){
  const c=clubOf(game,p);
  if(!c) return '<p class="muted">無所属。移籍期間にクラブへ売り込めます。</p>';
  const nearby=c.roster.map(id=>game.players[id]).filter(x=>x.id!==p.id&&x.pos===p.pos)
    .sort((a,b)=>positionRating(b)-positionRating(a)).slice(0,4);
  return '<p>'+words(c.manager.name)+'監督</p><p class="muted">'+
    words(c.manager.form+'　'+TACTICS[c.manager.tactic][0]+'　'+POLICIES[c.manager.policy])+'</p>'+
    '<div class="stats-grid">'+item('現在の起用目安',publicClubSummary(game,c.id).role)+item('練習施設',fmt(c.facility)+'/100')+'</div>'+
    '<div class="button-row">'+button('club','所属クラブを見る','','data-club="'+c.id+'"')+'</div>'+
    (nearby.length?'<details><summary>同ポジションのライバル</summary><ul class="list">'+nearby.map(x=>'<li>'+
      words(x.name)+'　'+x.age+'歳　評価 '+fmt(positionRating(x))+'</li>').join('')+'</ul></details>':'')+
    '<form id="appeal-form"><label>希望する起用<select name="position">'+POSITIONS.map(x=>option(x,x,x===p.pos)).join('')+'</select></label>'+
    '<div class="button-row"><button type="submit">監督に相談する</button></div></form>';
}

function homeView(p){
  const c=clubOf(game,p);
  return latestFixture(p)+'<div class="split stack"><section class="panel"><h2>前回の試合</h2>'+matchView(game.history[0])+
    '</section><section class="panel"><h2>監督と起用</h2>'+fitView(p)+'</section></div>'+
    '<section class="panel"><h2>キャリア</h2><div class="stats-grid">'+item('通算出場',p.totals.played+'試合')+
    item('先発',p.totals.starts+'試合')+item('出場時間',p.totals.minutes+'分')+item('得点',p.totals.goals)+
    item('コンディション',p.injured?'回復中':fmt(p.energy)+' / 100')+item('市場価値',formatMoney(marketValue(p,c)))+
    '</div></section>';
}

function connectionView(p){
  const entries=Object.entries(game.bonds).filter(([pair,b])=>pair.split('-').includes(p.id)&&b.value>=.45)
    .map(([pair,b])=>({other:game.players[pair.split('-').find(id=>id!==p.id)],b}))
    .filter(x=>x.other).sort((a,b)=>b.b.value-a.b.value).slice(0,6);
  return entries.length?'<ul class="list">'+entries.map(({other,b})=>'<li>'+words(other.name)+'　'+words(b.kind)+'の連携　'+
    (p.club===other.club?'同僚':'かつての仲間')+'</li>').join('')+'</ul>':'<p class="muted">共に出場した選手と連携を育てます。</p>';
}

function services(p){
  return '<section class="panel"><h2>所持金の使い道</h2><p class="muted">個人指導は半シーズンに一度。上昇幅は能力が高いほど小さくなります。</p>'+
    '<form id="service-form"><label>特別指導を受ける能力<select name="ability">'+Object.entries(STATS).map(([k,v])=>option(k,v+' '+fmt(p.stats[k]))).join('')+
    '</select></label><p class="muted" id="service-estimate"></p><div class="button-row"><button type="submit">特別指導　1,200万円</button></div></form>'+
    '<div class="button-row">'+button('recovery','個人トレーナー　100万円')+button('analysis','映像分析　65万円')+
    button('agent','エージェント　140万円')+'</div></section>';
}

function playerView(p){
  return '<div class="split stack"><section class="panel"><h2>トレーニング</h2>'+
    '<form id="train-form"><div class="fields"><label>重点<select name="focus">'+Object.entries(TRAINING).map(([k,arr])=>option(k,arr[0],p.training===k)).join('')+
    '</select></label><label>負荷<select name="load">'+[['normal','通常'],['rest','休養重視'],['intense','強度を上げる']].map(([k,v])=>option(k,v,p.load===k)).join('')+
    '</select></label></div><div class="button-row"><button type="submit" class="primary">練習方針を設定</button></div></form></section>'+
    '<section class="panel"><h2>選手の状態</h2><div class="stats-grid">'+item('現在の年俸',p.contract?formatMoney(p.contract.salary):'—')+
    item('自己最高年俸',formatMoney(p.bestSalary))+item('所持金',formatMoney(p.cash))+item('試合経験',fmt(p.experience))+
    '</div></section></div>'+
    '<section class="panel"><h2>能力値</h2><div class="stats-grid">'+Object.entries(STATS).map(([k,v])=>abilityItem(v,p.stats[k])).join('')+'</div></section>'+
    '<section class="panel"><h2>連携</h2>'+connectionView(p)+'</section>'+services(p)+
    '<section class="panel"><h2>キャリアの終了</h2><p class="muted">引退した選手の記録を残し、同じリーグで次のキャリアを始められます。</p><div class="button-row">'+button('retire','引退する','warn')+'</div></section>';
}

function leagueView(p){
  const c=clubOf(game,p);
  const d=division??c?.div??4;
  const list=ranking(game,d);
  const past=game.journal[0];
  return '<section class="panel"><h2>'+d+'部 順位表</h2><div class="button-row">'+[1,2,3,4].map(x=>
    button('division',x+'部',d===x?'primary':'','data-div="'+x+'"')).join('')+'</div>'+
    '<table class="stack"><thead><tr><th>順</th><th>クラブ</th><th>試</th><th class="compact-col">勝</th><th>得失</th><th>勝点</th></tr></thead><tbody>'+
    list.map((x,i)=>'<tr'+(x.id===p.club?' class="mine"':'')+'><td>'+(i+1)+'</td><td>'+clubButton(x)+'</td><td>'+x.table.p+
      '</td><td class="compact-col">'+x.table.w+'</td><td>'+(x.table.gf-x.table.ga)+'</td><td>'+x.table.pts+'</td></tr>').join('')+
    '</tbody></table></section>'+
    (past?'<section class="panel"><h2>シーズン '+past.season+' の結果</h2><p>リーグ優勝　'+words(past.champion)+'</p>'+
      '<p>カップ優勝　'+words(past.cup||'—')+'</p><details><summary>昇格・降格</summary><ul class="list">'+
      [...past.up,...past.down].map(x=>'<li>'+words(x)+'</li>').join('')+'</ul></details></section>':'')+
    (c?'<section class="panel"><h2>クラブの経営</h2><p>'+words(RECRUIT[c.recruit]+' / '+SPEND[c.spend]+' / '+SALES[c.sales])+'</p></section>':'');
}

function reputationText(club) {
  const evaluation=clubReputation(club);
  return evaluation.level+' / 10　'+evaluation.label;
}

function clubView(){
  const club=game.clubs[selectedClub];
  const placing=ranking(game,club.div).findIndex(c=>c.id===club.id)+1;
  const roster=teamRoster(game,club);
  return '<section class="panel"><p class="small-label">'+club.div+'部</p><h2>'+words(club.name)+'</h2>'+
    '<div class="stats-grid">'+item('クラブ評価',reputationText(club))+
    item('今季の成績',placing+'位・勝点 '+club.table.pts)+item('練習施設',fmt(club.facility)+'/100')+
    item('基本フォーメーション',club.manager.form)+'</div>'+
    '<p class="muted competition-note">クラブ評価は過去の実績と近年の成績を反映します。</p>'+
    '<p class="competition-note">'+words(club.manager.name+'監督　'+TACTICS[club.manager.tactic][0])+'</p>'+
    '<p class="muted">'+words(RECRUIT[club.recruit]+' / '+SPEND[club.spend]+' / '+SALES[club.sales])+'</p>'+
    '<details><summary>クラブ名を変更</summary><form id="club-name-form"><label>クラブ名'+
    '<input name="club-name" maxlength="32" required value="'+words(club.name)+'"></label>'+
    '<div class="button-row"><button type="submit">クラブ名を保存</button></div></form></details>'+
    '<div class="button-row">'+button('tab','順位表へ','','data-tab="league"')+'</div></section>'+
    '<section class="panel"><h2>所属選手 <span class="muted">'+roster.length+'人</span></h2>'+
    '<p class="muted">選手名を開くと能力値が見られます。</p>'+
    (roster.length?[...POSITIONS].map(pos=>{
      const group=roster.filter(p=>p.pos===pos);
      if(!group.length)return '';
      return '<div class="club-group"><h3>'+pos+'</h3>'+group.map(p=>
        '<details class="roster-player"><summary>'+words(p.name)+' <span class="muted">'+p.age+'歳　'+
        words(STYLES[p.pos][p.style][0])+'</span></summary><div class="stats-grid">'+
        Object.entries(STATS).map(([key,label])=>abilityItem(label,p.stats[key])).join('')+'</div></details>'
      ).join('')+'</div>';
    }).join(''):'<p class="muted">所属選手はいません。</p>')+'</section>';
}

function marketView(p){
  const w=game.window;
  const c=clubOf(game,p);
  const left=p.contract?p.contract.expires-currentHalf(game):0;
  const title='<section class="panel"><h2>契約・移籍</h2><div class="stats-grid">'+item('所属',c?.name??'無所属')+
    item('年俸',p.contract?formatMoney(p.contract.salary):'—')+item('残り契約',left>0?fmt(left/2)+'年':'—')+
    item('市場価値',formatMoney(marketValue(p,c)))+'</div>'+
    (p.loan?'<p class="notice">レンタル元 '+words(game.clubs[p.loan.from].name)+'</p>':'')+'</section>';
  if(!w) return title+'<section class="panel"><p class="muted">移籍市場は1日目と2日目の19:00に開きます。</p></section>';
  const growth=w.growth;
  return title+'<section class="panel next turn"><div><p class="small-label">移籍期間</p><h2>'+
    (w.day===2?'シーズンを終える':'後半戦を始める')+'</h2><p class="muted">'+
    (w.completed?'契約が成立しました。':'オファーは本人の承諾で成立します。')+'</p></div>'+
    button('close-window','移籍期間を終える','primary')+'</section>'+
    '<section class="panel"><h2>半シーズンの成長</h2>'+
    (growth?'<p class="muted">重点 '+words(growth.focus)+'　出場 '+growth.minutes+'分</p>':'')+
    (growth?.changes.length?'<div class="stats-grid">'+growth.changes.map(x=>item(STATS[x.key],(x.change>0?'+':'')+fmt(x.change))).join('')+
      '</div>':'<p class="muted">目立った変化はありません。</p>')+'</section>'+
    '<section class="panel"><h2>届いたオファー</h2>'+offersMarkup(w.offers)+'</section>'+
    (!w.completed?'<section class="panel"><h2>クラブに売り込む</h2><form id="pitch-form"><label>希望クラブ<select name="club">'+
    game.clubs.filter(x=>x.id!==p.club).slice().sort((a,b)=>a.div-b.div||a.id-b.id).map(x=>option(x.id,x.div+'部 '+x.name)).join('')+
    '</select></label><div class="button-row"><button type="submit">売り込む</button></div></form></section>':'');
}

function newsView(){
  return '<div class="split stack"><section class="panel"><h2>通知</h2>'+ (game.inbox.length?
    '<ul class="list">'+game.inbox.map(x=>'<li><span class="small-label">シーズン '+x.season+
      '</span><br>'+words(x.message)+'</li>').join('')+'</ul>':'<p class="muted">通知はありません。</p>')+'</section>'+
    '<section class="panel"><h2>最近の試合</h2><ul class="list">'+game.history.slice(0,10).map(x=>'<li>'+
    words(x.label)+'　'+words(game.clubs[x.home].name)+' '+x.hg+'–'+x.ag+' '+words(game.clubs[x.away].name)+
    '</li>').join('')+'</ul></section></div>';
}

function render() {
  const p=activePlayer(game);
  if(!p){app.innerHTML=setup();return;}
  if(game.initialOffers.length){
    app.innerHTML=header(p)+updates()+'<section class="panel"><h2>最初のオファー</h2><p class="muted">年俸だけでなく、練習施設と起用方針を比べて選んでください。</p></section>'+
      '<div class="stack">'+offersMarkup(game.initialOffers,true)+'</div>';
    return;
  }
  const pages={home:homeView,player:playerView,league:leagueView,club:clubView,market:marketView,news:newsView};
  app.innerHTML=header(p)+navigation()+updates()+pages[tab](p)+'<p class="bottom-info">ソロ進行 · このブラウザに自動保存</p>';
  refreshEstimate();
}

function refreshEstimate(){
  const element=document.querySelector('#service-estimate');
  const form=document.querySelector('#service-form');
  if(!element||!form) return;
  const p=activePlayer(game),key=new FormData(form).get('ability');
  const value=p.stats[key];
  const range=value<60?'＋2〜3':value<75?'＋1〜2':value<90?'＋0.3〜0.8':value<100?'＋0.1〜0.3':'上限に到達';
  element.textContent='上昇見込み '+range+'　所持金 '+formatMoney(p.cash);
}

function selectTab(target){
  tab=target;
  setNotice('');
  render();
}

async function action(name,element){
  if(busy) return;
  setNotice('');
  if(name==='tab'){selectTab(element.dataset.tab);return;}
  if(name==='division'){division=Number(element.dataset.div);render();return;}
  if(name==='club'){
    const id=Number(element.dataset.club);
    if(!game.clubs[id])return;
    selectedClub=id;
    division=game.clubs[id].div;
    selectTab('club');
    window.scrollTo(0,0);
    return;
  }
  if(name==='retire'&&!window.confirm('この選手を引退させますか？ 現在のキャリアは終了します。'))return;
  switch(name){
    case 'first': acceptInitial(game,element.dataset.id);tab='home';division=null;break;
    case 'advance':{
      const result=advance(game);
      if(result?.window)tab='market';
      break;
    }
    case 'accept': if(acceptOffer(game,element.dataset.id))setNotice('合意しました。');break;
    case 'counter': counterOffer(game,element.dataset.id,element.dataset.condition);break;
    case 'close-window': closeWindow(game);tab='home';division=null;break;
    case 'retire': retireUser(game);tab='home';break;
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
  if(event.target.name==='ability') refreshEstimate();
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
    } else if(form.id==='appeal-form'){
      setNotice(speakToManager(game,data.get('position')));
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

loadSaved().then(render);
