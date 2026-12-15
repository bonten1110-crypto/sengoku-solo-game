import {POSITIONS, STATS, TACTICS, TRAINING, GROWTH} from './data.js?v=011';
import {
  SAVE_VERSION, limit, roundTo, mean, random, integer, shuffle, createWorld,
  addPerson, makeManager, clubOf, positionRating, suitability, teamRoster, salaryFor, marketValue,
  ranking, clearStanding, addToClub, initializeSeason, gameClock, formatMoney
} from './world.js?v=011';
import {simulateMatch, recoverTick} from './matches.js';

export {POSITIONS, STATS, TACTICS, TRAINING, SAVE_VERSION, clubOf, positionRating, ranking, formatMoney, marketValue};

const meanYear = [2350,1150,630,345];
const income = [54800,29800,17300,10200];
const growthStats = Object.keys(STATS);
const validAge = [16,17,18];

function requireSetup(setup) {
  const name=String(setup.name||'').trim().slice(0,24);
  const age=Number(setup.age);
  const style=Number(setup.style);
  if(!name || !validAge.includes(age) || !POSITIONS.includes(setup.pos) || !Number.isInteger(style) || style<0 || style>4) {
    throw new Error('名前、年齢、ポジション、スタイルを確認してください。');
  }
  return {name,age,pos:setup.pos,style};
}

export function startCareer(seed, options, existing=null) {
  const setup=requireSetup(options);
  const g=existing??createWorld(seed,setup);
  if(existing) {
    if(g.userId!==null) throw new Error('現役の選手がいます。');
    g.userId=addPerson(g,{...setup,legacy:g.retired.some(id=>g.players[id].totals.minutes>=450)}).id;
  } else {
    g.turn=0;
    g.bonds={};
    initializeSeason(g);
  }
  g.initialOffers=initialOffers(g,g.players[g.userId]);
  return g;
}

export const activePlayer=g=>g?.players[g.userId]??null;
export const nextEvent=g=>g.schedule[g.cursor]??null;
export const currentHalf=g=>g.window?.half??(nextEvent(g)?.day===2?gameClock(g)+1:gameClock(g));

function roleDescription(g,p,c) {
  const same=teamRoster(g,c).filter(x=>x.id!==p.id&&x.pos===p.pos);
  const benchmark=same.length ? Math.max(...same.map(x=>suitability(x,c))) : 42;
  const candidate=suitability(p,c);
  if(candidate>=benchmark-1) return '先発争い';
  if(candidate>=benchmark-6) return 'ローテーション';
  if(candidate>=benchmark-12) return 'カップ戦・途中出場';
  return '育成枠・カップ戦候補';
}

function initialOffers(g,p) {
  const r=random(g);
  const upper=r<.018?1:r<.135?2:r<.49?3:4;
  const tiers=upper===4?[4,4,4]:[upper,4,upper===3?4:3];
  const used=new Set();
  return tiers.map(tier=>{
    const c=g.clubs.filter(c=>c.div===tier&&!used.has(c.id))
      .map(c=>{
        const role=roleDescription(g,p,c);
        const opportunity={'先発争い':16,'ローテーション':10,'カップ戦・途中出場':4,'育成枠・カップ戦候補':0}[role];
        return {c,score:suitability(p,c)+opportunity+c.facility*.04+integer(g,0,9)+(c.manager.policy===0?4:0)};
      })
      .sort((a,b)=>b.score-a.score)[0].c;
    used.add(c.id);
    return {
      id:'first-'+c.id,club:c.id,type:'full',salary:salaryFor(g,p,c),
      years:integer(g,1,3),fee:0,role:roleDescription(g,p,c),reason:'伸びしろと戦術への適性を評価。'
    };
  });
}

function commitSigning(g,p,offer,clock) {
  const c=g.clubs[offer.club],old=clubOf(g,p);
  if(!c || p.retired) throw new Error('この契約は成立できません。');
  if(c.roster.length>=24 && p.club!==c.id) throw new Error('クラブの選手枠が埋まっています。');
  if(!Number.isFinite(offer.salary)||offer.salary<=0||c.bank<offer.fee+offer.salary*.5) {
    throw new Error('獲得先の予算に収まりません。');
  }
  if(offer.type==='loan'){
    const duration=offer.duration??1;
    if(!old||!p.contract||p.loan||p.contract.expires<clock+duration) {
      throw new Error('残り契約期間がレンタル条件を満たしません。');
    }
    p.loan={from:old.id,until:clock+duration,share:offer.share??.7,option:offer.option??null};
    addToClub(g,p,c,offer,'loan');
  } else {
    const years=Number(offer.years??1);
    const expires=clock+years*2+(clock%2);
    addToClub(g,p,c,{salary:offer.salary,start:clock,expires});
  }
  if(offer.fee){
    c.bank-=offer.fee;
    if(old&&old.id!==c.id) old.bank+=offer.fee;
  }
  return c;
}

export function acceptInitial(g,id) {
  const offer=g.initialOffers.find(x=>x.id===id);
  const p=activePlayer(g);
  if(!offer||!p||p.club!==null) return false;
  const c=commitSigning(g,p,offer,currentHalf(g));
  g.initialOffers=[];
  notify(g,c.name+'と契約しました。年俸 '+formatMoney(offer.salary)+'。');
  return true;
}

function notify(g,message) {
  g.inbox.unshift({season:g.season,turn:g.turn,message});
  g.inbox=g.inbox.slice(0,32);
}

function gameLabel(e) {
  return e.label??'リーグ 第'+e.step+'節';
}

function pairList(pool) {
  const list=[];
  for(let i=0;i+1<pool.length;i+=2) list.push([pool[i],pool[i+1]]);
  return list;
}

function schedulePairs(g,e) {
  if(e.kind==='league') return e.pairs;
  if(e.kind==='cup') return pairList(g.cup.pool);
  if(e.kind==='semi') {
    const seeds=[2,3,4].flatMap(div=>{
      const r=ranking(g,div).slice(2,6);
      return [[r[0].id,r[3].id],[r[1].id,r[2].id]];
    });
    return seeds;
  }
  return pairList(g.playoff);
}

function applyPromotion(g, playoffs) {
  const ahead=Object.fromEntries([1,2,3,4].map(d=>[d,ranking(g,d)]));
  const playWinners=new Set(playoffs.map(m=>m.winner));
  const advance=new Map();
  const report={season:g.season,champion:ahead[1][0].name,cup:g.cup.holder===null?null:g.clubs[g.cup.holder].name,
    up:[],down:[],standing:ahead[1].map(c=>({name:c.name,points:c.table.pts}))};
  for(let d=1;d<=4;d++){
    ahead[d].forEach((c,i)=>{
      const up=d>1&&(i<2||playWinners.has(c.id));
      const down=d<4&&i>=17;
      const newDiv=up?d-1:down?d+1:d;
      advance.set(c.id,newDiv);
      c.priorRank=i+1;
      c.record.unshift({season:g.season,div:d,rank:i+1});
      c.record=c.record.slice(0,18);
      c.prestige=roundTo(limit(c.prestige*.75+(92-(d-1)*17-i*.85)*.25,12,98),2);
      if(d===1&&i===0) c.trophies++;
      if(up) report.up.push(c.name+' '+d+'部→'+newDiv+'部');
      if(down) report.down.push(c.name+' '+d+'部→'+newDiv+'部');
    });
  }
  g.clubs.forEach(c=>{c.nextDiv=advance.get(c.id);});
  g.journal.unshift(report);g.journal=g.journal.slice(0,18);
  const p=activePlayer(g),club=p&&clubOf(g,p);
  if(club && club.nextDiv!==club.div) notify(g,club.name+'は来季 '+club.nextDiv+'部で戦います。');
}

export function advance(g) {
  const who=activePlayer(g);
  if(!who || g.initialOffers.length || g.window) return null;
  const e=nextEvent(g);
  if(!e) throw new Error('日程がありません。');
  g.cursor++;
  if(e.kind==='window') {
    settlePeriod(g,e.day);
    return {window:true,event:e,label:gameLabel(e)};
  }
  g.turn++;
  recoverTick(g);
  const pairs=schedulePairs(g,e);
  const records=pairs.map(pair=>simulateMatch(g,pair,e.kind));
  if(e.kind==='cup'){
    const winners=records.map(m=>m.winner);
    if(g.cup.bye.length) {
      g.cup.pool=shuffle(g,[...winners,...g.cup.bye]);
      g.cup.bye=[];
    } else g.cup.pool=winners;
    if(winners.length===1){
      g.cup.holder=winners[0];
      g.clubs[g.cup.holder].bank+=6000;
      g.clubs[g.cup.holder].trophies++;
    }
  }
  if(e.kind==='semi') g.playoff=records.map(m=>m.winner);
  if(e.kind==='final') applyPromotion(g,records);
  const small=records.map(({performances,...result})=>result);
  const my=records.find(m=>m.home===who.club||m.away===who.club);
  if(my) {
    const index=records.indexOf(my), performance=my.performances[who.id];
    const record={...small[index], label:gameLabel(e),day:e.day,time:e.time,
      season:g.season, side:who.club, personal:performance??null};
    g.history.unshift(record);
    g.history=g.history.slice(0,48);
    if(performance?.breakthrough) notify(g,'転機の一戦。'+performance.breakthrough+'。');
    if(performance?.injury) notify(g,performance.injury);
  }
  g.latest=small.slice(0,48);
  return {window:false,event:e,label:gameLabel(e),count:records.length};
}

function statGrowth(g,p,c,day) {
  const [label,peak,width]=GROWTH[p.growth];
  const ageDistance=(p.age-peak)/width;
  let profile=.24+.76*Math.exp(-ageDistance*ageDistance*.44);
  if(label==='二段成長型') profile+=.46*Math.exp(-((p.age-28)**2)/7);
  if(label==='波型') profile*=.55+random(g)*.93;
  const focus=TRAINING[p.training]??TRAINING.balanced;
  const facility=(c?.facility??32)/100;
  const practice=(p.load==='intense'?1.16:p.load==='rest' ? .86 : 1);
  const games=p.period.minutes;
  const analysisEffect=((p.analysisAt??-1)===gameClock(g)+day-1) ? 1.10 : 1;
  const exposure=Math.min(1.55,games/1280)*(label==='実戦成長型'?1.25:1)*analysisEffect;
  const grade=p.period.games?p.period.grades/p.period.games:6;
  const changes=[];
  for(const key of growthStats) {
    const old=p.stats[key];
    const emphasis=focus.includes(key)?1.5:0;
    const actions=Math.min(.36,(p.period.actions[key]||0)*.075);
    const actual=(practice*(.035+emphasis*.31)*(.43+facility*.78) +
      exposure*(.04+emphasis*.14+actions)*(1+(grade-6)*.19)) *
      Math.max(.22,p.talent) * profile * (p.learning===key?1.24:1) *
      limit(1.24-old/105,.17,1.05) * (.72+random(g)*.61);
    const physical=['speed','acceleration','agility','stamina','jump'].includes(key);
    const decline=day===2?Math.max(0,p.age-(physical?29:34))*(physical?.19:.075)*(label.includes('安定')?.68:1):0;
    p.stats[key]=roundTo(limit(old+actual-decline,1,100),2);
    const diff=roundTo(p.stats[key]-old);
    if(Math.abs(diff)>=.2) changes.push({key,change:diff});
  }
  changes.sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
  p.period={minutes:0,games:0,grades:0,actions:{}};
  return {changes:changes.slice(0,7),minutes:games,focus:focus[0],facility:c?.facility??null};
}

function unlink(g,p) {
  const c=clubOf(g,p);
  if(c) c.roster=c.roster.filter(id=>id!==p.id);
  p.club=null;
}

function expireAndReturn(g,clock) {
  for(const p of Object.values(g.players)) {
    if(p.retired||!p.contract) continue;
    if(p.contract.expires<=clock) {
      unlink(g,p);p.contract=null;p.loan=null;
      if(p.id===g.userId) notify(g,'契約満了。現在は無所属です。');
      continue;
    }
    if(p.loan?.until<=clock) {
      const c=g.clubs[p.loan.from];
      p.loan=null;
      addToClub(g,p,c,{},'loan');
      if(p.id===g.userId) notify(g,'レンタル期間が終了し、'+c.name+'へ戻りました。');
    }
  }
}

function finance(g) {
  for(const c of g.clubs) {
    const recent=c.table.p?c.table.pts/(c.table.p*3):.42;
    const gate=c.prestige*36;
    c.bank+=Math.round(income[c.div-1]*(.36+recent*.21)+gate);
  }
  for(const p of Object.values(g.players)) {
    if(p.retired||!p.contract||p.club===null) continue;
    const half=p.contract.salary/2;
    p.cash+=half;
    const payer=g.clubs[p.contract.club];
    if(p.loan){
      const borrower=g.clubs[p.club];
      borrower.bank-=half*p.loan.share;
      payer.bank-=half*(1-p.loan.share);
    } else payer.bank-=half;
  }
  for(const c of g.clubs) {
    if(c.spend===2&&c.bank>income[c.div-1]*1.1&&c.facility<96){
      c.bank-=950;c.facility=roundTo(c.facility+.7);
    }
    c.bank=roundTo(c.bank);
  }
}

function transferOffer(g,p,c,clock,force=false) {
  if(c.roster.length>=24 && p.club!==c.id) return null;
  const here=clubOf(g,p), renewing=here?.id===c.id;
  if(p.loan && !renewing) return null;
  const finalYear=p.contract?Math.max(0,p.contract.expires-clock):0;
  const loan=!renewing&&p.contract&&p.age<=24&&finalYear>=1&&here.div<c.div&&random(g)<.42;
  const value=marketValue(p,here);
  const role=roleDescription(g,p,c);
  const salary=loan?p.contract.salary:salaryFor(g,p,c);
  const fee=renewing||!p.contract?0:loan?Math.round(value*.045/10)*10 :
    Math.round((value*(.57+finalYear*.105+(here.sales===0?.18:0)))/10)*10;
  if(c.bank<fee+salary*.5 || c.bank<meanYear[c.div-1] * (force?1.0:2.4)) return null;
  const years=limit((p.age>=32?1:integer(g,1,3))+(p.preference===3?1:0),1,4);
  return {id:'w'+clock+'-'+c.id+'-'+(loan?'loan':'full'),club:c.id,type:loan?'loan':'full',
    years,duration:loan&&finalYear>=2&&random(g)<.28?2:1,fee,salary,role,share:.65,
    reason:renewing?'クラブから契約延長の打診。':loan?'出場経験を積める期限付き移籍。':force?'あなたの売り込みにクラブが応じた。':'編成と戦術への適性を評価。'};
}

function findOffers(g,p,clock) {
  const here=clubOf(g,p);
  const offers=[];
  if(here&&!p.loan&&p.contract.expires-clock<=4) {
    const renewal=transferOffer(g,p,here,clock);
    if(renewal) offers.push(renewal);
  }
  const ranked=g.clubs.filter(c=>c.id!==p.club)
    .map(c=>({c,score:suitability(p,c)+random(g)*20-
      Math.abs((here?.div??4)-c.div)*6+(c.recruit===0&&p.age<=22?5:0) -
      Math.max(0,roleDescription(g,p,c)==='育成枠・カップ戦候補'?7:0)}))
    .sort((a,b)=>b.score-a.score);
  const allowance=p.club===null?4:p.form>=6.7?3:2;
  for(const item of ranked.slice(0,16)){
    if(offers.length>=allowance+(here?1:0)) break;
    const offer=transferOffer(g,p,item.c,clock);
    if(offer) offers.push(offer);
  }
  return offers;
}

function cpuMarket(g,clock,yearEnd) {
  const pool=shuffle(g,Object.values(g.players).filter(p=>p.club===null&&!p.retired&&p.id!==g.userId)).slice(0,145);
  const order=shuffle(g,g.clubs);
  for(const c of order){
    if(!yearEnd&&c.roster.length>=18&&random(g)>.27) continue;
    const target=yearEnd?20:19;
    const limitSignings=Math.max(c.roster.length<target?1:0,target-c.roster.length);
    for(let signed=0;signed<limitSignings;signed++){
      const roster=teamRoster(g,c);
      const counts=Object.fromEntries(POSITIONS.map(pos=>[pos,roster.filter(p=>p.pos===pos).length]));
      const needKeeper=counts.GK<2;
      const choice=pool.filter(p=>p.club===null&&(needKeeper?p.pos==='GK':p.pos!=='GK'||counts.GK<3))
        .map(p=>({p,score:suitability(p,c)-(counts[p.pos]||0)*3.8+
          (c.recruit===0&&p.age<23?7:0)+(p.preference===1?c.prestige*.12:0)}))
        .sort((a,b)=>b.score-a.score)
        .find(x=>x.score>27);
      if(!choice) break;
      const offer=transferOffer(g,choice.p,c,clock);
      if(!offer) break;
      commitSigning(g,choice.p,offer,clock);
    }
    // Financially weak clubs can sustain match registration with low-wage academy contracts.
    while(c.roster.length<18||!teamRoster(g,c).some(p=>p.pos==='GK')){
      const roster=teamRoster(g,c);
      const weakest=POSITIONS.find(pos=>!roster.some(p=>p.pos===pos))??'CM';
      const person=addPerson(g,{age:integer(g,16,18),pos:weakest});
      addToClub(g,person,c,{salary:100,start:clock,expires:clock+2+(clock%2)});
    }
  }
  const sellable=shuffle(g,Object.values(g.players).filter(p=>p.club!==null&&p.id!==g.userId&&!p.loan&&p.age<25));
  for(const p of sellable.slice(0,yearEnd?14:7)){
    const here=clubOf(g,p);
    if(here.roster.length<=19) continue;
    const following=order.find(c=>c.div===here.div+1&&c.roster.length<21&&c.bank>meanYear[c.div-1]*5);
    if(!following) continue;
    const offer=transferOffer(g,p,following,clock);
    if(offer&&offer.type==='loan') commitSigning(g,p,offer,clock);
  }
}

function settlePeriod(g,day) {
  const clock=gameClock(g)+day;
  const p=activePlayer(g);
  let ownGrowth;
  for(const person of Object.values(g.players)) {
    if(person.retired) continue;
    const own=statGrowth(g,person,clubOf(g,person),day);
    if(person.id===g.userId) ownGrowth=own;
  }
  finance(g);
  // CPU renewals share the same budget checks and contract changes as player renewals.
  for(const c of g.clubs) {
    const renewing=teamRoster(g,c).filter(p=>p.contract?.expires===clock&&p.id!==g.userId&&!p.loan);
    for(const person of renewing){
      const chance=.79-(c.bank<0?.31:0)-(person.age>33?.24:0)+
        (person.preference===4?.12:0)+(c.sales===0?.08:0);
      if(random(g)>chance) continue;
      const offer=transferOffer(g,person,c,clock);
      if(offer) commitSigning(g,person,offer,clock);
    }
  }
  expireAndReturn(g,clock);
  cpuMarket(g,clock,day===2);
  g.window={half:clock,day,offers:findOffers(g,p,clock),growth:ownGrowth,completed:false,pitches:[]};
  notify(g,day===1?'移籍期間。前半戦の成長とクラブからのオファーを確認できます。':'シーズン終了。成長と来季の契約を確認できます。');
}

export function acceptOffer(g,id) {
  const w=g.window,p=activePlayer(g);
  const offer=w?.offers.find(o=>o.id===id);
  if(!offer||w.completed||!p) return false;
  const club=commitSigning(g,p,offer,w.half);
  w.completed=true;
  notify(g,club.name+'と'+(offer.type==='loan'?'期限付き移籍':'完全契約')+'の合意に達しました。');
  return true;
}

export function counterOffer(g,id,condition) {
  const offer=g.window?.offers.find(o=>o.id===id);
  if(!offer||offer.counter||g.window.completed||offer.type==='loan') return false;
  const c=g.clubs[offer.club],p=activePlayer(g);
  offer.counter=true;
  const salary=condition==='salary'?Math.round(offer.salary*1.10/10)*10:offer.salary;
  const years=condition==='shorter'?Math.max(1,offer.years-1):offer.years;
  const fit=roleDescription(g,p,c);
  if(c.bank<offer.fee+salary||(condition==='salary'&&c.spend!==0&&fit==='育成枠・カップ戦候補')){
    offer.counterText='クラブは現在の条件を維持しました。';
  } else {
    offer.years=years;offer.salary=salary;offer.counterText='クラブが対案を受け入れました。';
  }
  return true;
}

export function pitch(g,clubId) {
  const w=g.window,p=activePlayer(g),c=g.clubs[clubId];
  if(!w||w.completed||!c||p.club===clubId||w.pitches.includes(clubId)) return '';
  w.pitches.push(clubId);
  if(w.offers.some(o=>o.club===clubId)) return 'このクラブからはすでにオファーが届いています。';
  const threshold=48+(4-c.div)*5;
  const agent=p.agentUntil>=g.turn?5:0;
  const appeal=suitability(p,c)+(p.form-6)*3+agent+integer(g,-5,6);
  const offer=appeal>=threshold?transferOffer(g,p,c,w.half,true):null;
  if(offer){
    w.offers.unshift(offer);
    notify(g,c.name+'が売り込みに応じ、オファーを提示しました。');
    return 'オファーが届きました。';
  }
  return '今回は戦術との相性か、補強予算が合いませんでした。';
}

function retirement(g,p,controlled=false) {
  unlink(g,p);
  p.retired=true;p.contract=null;p.loan=null;
  if(controlled) g.retired.unshift(p.id);
  else {
    g.cpuArchive??=[];
    g.cpuArchive.unshift({id:p.id,name:p.name,age:p.age,totals:p.totals});
    if(g.cpuArchive.length>120) g.cpuArchive.pop();
    delete g.players[p.id];
  }
}

export function retireUser(g) {
  const p=activePlayer(g);
  if(!p) return false;
  retirement(g,p,true);
  g.userId=null;g.initialOffers=[];g.history=[];g.window=null;
  if(!nextEvent(g)){
    finishYear(g);
  }
  return true;
}

function finishYear(g) {
  for(const p of Object.values(g.players)) {
    if(p.retired) continue;
    p.age++;
    if(p.id!==g.userId && p.age>=34){
      const recent= p.club!==null && p.last?.minutes>0;
      const choice=limit((p.age-34)*.097+(p.contract?-.16:.26)+(recent?-.12:.09),.01,.97);
      if(random(g)<choice) retirement(g,p);
    }
  }
  for(const c of g.clubs){
    const season=c.record[0];
    if(season&&season.rank>=17&&random(g)<(c.bank<0?.35:.22)){
      c.manager=makeManager(g,c.manager);
      if(activePlayer(g)?.club===c.id) notify(g,'監督交代。'+c.manager.name+'監督が就任しました。');
    }
    c.div=c.nextDiv??c.div;
    delete c.nextDiv;
    clearStanding(c);
  }
  const active=Object.values(g.players).filter(p=>!p.retired&&p.club===null);
  for(let i=active.length;i<300;i++) addPerson(g,{age:integer(g,16,21)});
  // Preserve old bonds while making unused pair familiarity fade gradually.
  for(const [key,bond] of Object.entries(g.bonds)) {
    if(key.split('-').some(id=>!g.players[id])){delete g.bonds[key];continue;}
    if(g.turn-bond.turn>55) bond.value=roundTo(bond.value*.78,3);
    if(bond.value<.025 && g.turn-bond.turn>65) delete g.bonds[key];
  }
  g.season++;
  initializeSeason(g);
}

export function closeWindow(g) {
  if(!g.window) return false;
  const yearEnd=g.window.day===2;
  g.window=null;
  recoverTick(g,true);
  if(yearEnd) finishYear(g);
  return true;
}

export function setTraining(g,focus,load) {
  const p=activePlayer(g);
  if(!p||!(focus in TRAINING)||!['rest','normal','intense'].includes(load)) return false;
  p.training=focus;p.load=load;
  return true;
}

export function speakToManager(g,pos) {
  const p=activePlayer(g);
  if(!p||p.club===null||!POSITIONS.includes(pos)) return '';
  if(p.requested?.until>=g.turn) return '前回の相談に対する起用判断が続いています。';
  p.requested={pos,until:g.turn+4};
  const c=clubOf(g,p);
  const words=[
    '次の数試合で、選手層と相手を見ながら考えよう。',
    '調子を維持できれば候補に入れるよ。',
    '分かった。その位置で何ができるか見せてほしい。'
  ];
  notify(g,c.manager.name+'監督「'+words[c.manager.tone]+'」');
  return words[c.manager.tone];
}

export function buyCareerService(g,type,key) {
  const p=activePlayer(g);
  if(!p) return '';
  if(type==='special'){
    if(!Object.hasOwn(STATS,key)||p.stats[key]>=100) return 'この能力は指導対象外です。';
    const half=currentHalf(g);
    if(p.specialAt===half) return 'この半シーズンの特別指導は利用済みです。';
    if(p.cash<1200) return '所持金が足りません。';
    const value=p.stats[key];
    const range=value<60?[2,3]:value<75?[1,2]:value<90?[.3,.8]:[.1,.3];
    p.stats[key]=roundTo(limit(value+range[0]+random(g)*(range[1]-range[0]),1,100),2);
    p.cash-=1200;p.specialAt=half;
    const message=STATS[key]+' ＋'+roundTo(p.stats[key]-value,2)+'。個人指導を受けました。';
    notify(g,message);return message;
  }
  const services={
    recovery:{cost:100,key:'recoveryUntil',turns:8,label:'個人トレーナー'},
    analysis:{cost:65,key:'analysisUntil',turns:8,label:'映像分析'},
    agent:{cost:140,key:'agentUntil',turns:22,label:'エージェント'}
  };
  const service=services[type];
  if(!service) return '';
  if(p[service.key]>=g.turn) return 'このサービスは利用期間中です。';
  if(p.cash<service.cost) return '所持金が足りません。';
  p.cash-=service.cost;p[service.key]=g.turn+service.turns;
  if(type==='analysis') p.analysisAt=currentHalf(g);
  const output=service.label+'を依頼しました。';
  notify(g,output);return output;
}

export function publicClubSummary(g,clubId) {
  const c=g.clubs[clubId];
  if(!c) return null;
  const p=activePlayer(g);
  return {name:c.name,manager:c.manager.name,formation:c.manager.form,tactic:TACTICS[c.manager.tactic][0],
    facility:c.facility,div:c.div,strength:roundTo(mean(teamRoster(g,c).map(x=>positionRating(x)))),
    role:p?roleDescription(g,p,c):null};
}
