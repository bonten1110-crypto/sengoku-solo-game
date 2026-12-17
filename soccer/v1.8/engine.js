import {managerScore,cupLineupCredit,reunionCandidate} from './opportunity.js?v=180';
import {activeAptitudes,matchContext,seedAptitudes} from './aptitudes.js?v=180';
import {cupMatches,finishCupMatch,shareCupGate,cupIncome} from './cups.js?v=180';
import {seedTraits,learnTraits} from './traits.js?v=180';
import {settleDevelopment} from './growth.js?v=180';
import {performanceWage,offerExtras,negotiateTerms,updateMarketValues} from './contracts.js?v=180';
import {POSITIONS, STATS, TACTICS, TRAINING, FORMATIONS, STYLES} from './data.js?v=180';
import {
  SAVE_VERSION, ROSTER_TARGET, ROSTER_LIMIT, MIN_SALARY, FINANCES, limit, roundTo, mean, random, integer, shuffle, createWorld,
  addPerson, makeManager, upgradeGeneratedNames, clubOf, positionRating, suitability, teamRoster, salaryFor, marketValue,
  ranking, clearStanding, addToClub, initializeSeason, gameClock, formatMoney
} from './world.js?v=180';
import {simulateMatch, recoverTick, chooseLineup, lineupLinks, fatigueOf} from './matches.js?v=180';

export {POSITIONS, STATS, TACTICS, TRAINING, SAVE_VERSION, clubOf, positionRating, ranking, formatMoney, marketValue};
export const MARKET_ACTIVITY_LIMIT=15;

const meanYear = FINANCES.wages;
const income = FINANCES.distribution;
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
  classifyElite(g);
  if(!existing){
    for(const club of g.clubs){
      const roster=teamRoster(g,club).sort((a,b)=>suitability(b,club)-suitability(a,club));
      for(const q of roster.slice(0,5)){
        const plan=playingOffer(g,q,club,0).appearance;
        if(plan)q.contract.playing=plan;
      }
    }
  }
  g.initialOffers=initialOffers(g,g.players[g.userId]);
  g.rosterVersion=1;
  return g;
}

export const activePlayer=g=>g?.players[g.userId]??null;
export const nextEvent=g=>g.schedule[g.cursor]??null;
export const currentHalf=g=>g.window?.half??(nextEvent(g)?.day===2?gameClock(g)+1:gameClock(g));

const roles=[['スター',30],['主力候補',25],['主力候補',20],['先発争い',10],['ローテーション',5],['有望株',1]];
const playerWeights=[
  [1.0,2.25,.8,.45],[.95,.8,2.1,.60],[2.45,.65,.6,.45],[1.1,.9,.65,1.65],[.9,1,.75,.85]
];

function playingOffer(g,p,c,clock=currentHalf(g)){
  const roster=teamRoster(g,c).filter(x=>x.id!==p.id);
  const position=p.pos;
  const score=managerScore(p,c,position)+cupLineupCredit(p,c,position);
  const same=roster.filter(q=>q.pos===position||q.familiarity[position]>=.75);
  const stronger=same.filter(q=>managerScore(q,c,position)+cupLineupCredit(q,c,position)>score+1).length;
  const depth=FORMATIONS[c.manager.form].filter(pos=>pos===position).length;
  const flexible=FORMATIONS[c.manager.alternative].includes(position)&&c.manager.flexibility>0;
  const half=clock%2;
  const nextSeason=Math.floor(clock/2)+1;
  const leagueMatches=half?19:38;
  const seasonFactor=half?.5:1;
  const planned=same.reduce((sum,q)=>{
    const plan=q.contract?.playing;
    if(!plan||q.contract.expires<=clock||q.loan)return sum;
    const due=half&&plan.season===nextSeason ? Math.max(0,plan.min-plan.apps-plan.injuries) : plan.annual*seasonFactor;
    return sum+due;
  },0);
  const capacity=leagueMatches*(depth+(position==='GK'?0:flexible?.36:.18));
  const open=Math.max(0,capacity-planned);
  const ability=positionRating(p);
  const tier=(c.nextDiv??c.div)-1;
  const elite=ability>=(g.eliteRatings?.[tier+1]?.[position]??[78,72,66,60][tier]);
  const leader=depth>0&&stronger<depth;
  const settled=p.club===c.id&&p.totals.minutes>900&&(p.contract?.seasonMinutes??0)>=950;
  const projection=leader?(elite||settled?.93:.72):depth>0&&stronger===depth?.43:flexible?.27:.11;
  const expected=limit(projection*leagueMatches,0,open);
  const safety=elite&&leader?.87:leader?.70:.53;
  const [role,annual]=roles.find(([label,count])=>Math.ceil(count*seasonFactor)<=expected*safety&&
    (label!=='スター'||elite))??roles.at(-1);
  const minimum=Math.ceil(annual*seasonFactor);
  const appearance=expected*safety>=minimum
    ? {season:nextSeason,min:minimum,annual,apps:0,injuries:0}
    : null;
  return {role,appearance,expected,appearanceLimit:Math.floor(expected*safety)/seasonFactor};
}

function roleDescription(g,p,c){
  return playingOffer(g,p,c).role;
}

function classifyElite(g){
  const groups=Array.from({length:5},()=>Object.fromEntries(POSITIONS.map(pos=>[pos,[]])));
  for(const p of Object.values(g.players)){
    if(!p.retired&&p.club!=null){
      const club=g.clubs[p.club];
      groups[club.nextDiv??club.div][p.pos].push(positionRating(p));
    }
  }
  g.eliteRatings=groups.map(group=>Object.fromEntries(POSITIONS.map(pos=>{
    const cohort=group[pos].sort((a,b)=>b-a);
    return [pos,cohort[Math.max(0,Math.ceil(cohort.length*.07)-1)]??100];
  })));
}

function offerPreference(g,p,c,offer){
  const [wage,playing,level,security]=playerWeights[p.preference]??playerWeights[0];
  const salary=offer?.salary??p.contract?.salary??MIN_SALARY;
  const expectancy=offer?.expected ?? (c ? playingOffer(g,p,c).expected : 0);
  const years=offer?.years??Math.max(.5,((p.contract?.expires??0)-currentHalf(g))/2);
  const status=c?(5-(c.nextDiv??c.div))*8+c.prestige*.12:0;
  const loyalty=c?.id===p.club ? (p.preference===4?15:3) : 0;
  const reunion=offer?.reunion?3:0;
  return Math.log(Math.max(MIN_SALARY,salary)/MIN_SALARY)*16*wage+
    expectancy*playing+status*level+Math.min(4,years)*3*security+loyalty+reunion;
}

function assessPromises(g){
  if(g.promiseAssessment===g.season)return;
  g.promiseAssessment=g.season;
  const breaches=new Map();
  for(const p of Object.values(g.players)){
    const plan=p.contract?.playing;
    if(!plan||plan.season!==g.season||p.loan||plan.loanPause)continue;
    const missing=Math.max(0,plan.min-plan.injuries-plan.apps);
    if(!missing)continue;
    p.contract.freeTransfer=true;
    const club=p.contract.club;
    const status=breaches.get(club)??{count:0,warned:false};
    status.count++;
    status.warned||=!!plan.warned;
    breaches.set(club,status);
    if(p.id===g.userId)notify(g,'出場条項が未達です。移籍金なしで移籍できます。','action');
  }
  g.lastPromiseReport={season:g.season,breaches:[...breaches.values()].reduce((total,status)=>total+status.count,0),penalties:0};
  for(const [id,status] of breaches){
    if(status.count<2||!status.warned)continue;
    const club=g.clubs[id];
    club.table.pts-=2;
    club.table.deduction=(club.table.deduction||0)+2;
    g.lastPromiseReport.penalties++;
    if(activePlayer(g)?.club===id)notify(g,'出場条項の複数違反により、クラブに勝ち点−2。','action');
  }
}

function warnPromises(g){
  const p=activePlayer(g);
  for(const person of Object.values(g.players)){
    const plan=person.contract?.playing;
    if(plan?.season!==g.season||plan.warned||person.loan)continue;
    const remaining=plan.min-plan.injuries-plan.apps;
    const seasonLeft=38-g.clubs[person.club].table.p;
    if(remaining>0&&remaining>=seasonLeft*.78){
      plan.warned=true;
      if(person.id===p?.id)notify(g,'出場条項まであと'+remaining+'試合。起用の見通しを確認できます。','action');
    }
  }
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
        const opportunity={'スター':20,'主力候補':18,'先発争い':16,'ローテーション':10,'有望株':3}[role];
        return {c,score:suitability(p,c)+opportunity+c.facility*.04+integer(g,0,9)+(c.manager.policy===0?4:0)};
      })
      .sort((a,b)=>b.score-a.score)[0].c;
    used.add(c.id);
    return {
      id:'first-'+c.id,club:c.id,type:'full',salary:salaryFor(g,p,c),
      years:integer(g,1,3),fee:0,...playingOffer(g,p,c,currentHalf(g)),reason:'伸びしろと戦術への適性を評価。'
    };
  });
}

function commitSigning(g,p,offer,clock) {
  const c=g.clubs[offer.club],old=clubOf(g,p);
  if(!c || p.retired) throw new Error('この契約は成立できません。');
  if(c.roster.length>=ROSTER_LIMIT && p.club!==c.id) throw new Error('クラブの選手枠が埋まっています。');
  offer.salary=Math.max(MIN_SALARY,offer.salary);
  const extras=offerExtras(offer);
  if(!Number.isFinite(offer.salary)||offer.salary<=0||c.bank<(offer.fee||0)+extras.signing+(offer.salary+extras.annual)*.5) {
    throw new Error('獲得先の予算に収まりません。');
  }
  if(offer.type==='loan'){
    const duration=offer.duration??1;
    if(!old||!p.contract||p.loan||p.contract.expires<clock+duration) {
      throw new Error('残り契約期間がレンタル条件を満たしません。');
    }
    p.loan={from:old.id,until:clock+duration,share:offer.share??.7,option:offer.option??null};
    if(p.contract.playing?.season===g.season)p.contract.playing.loanPause=true;
    addToClub(g,p,c,offer,'loan');
  } else {
    const years=Number(offer.years??1);
    const expires=clock+years*2+(clock%2);
    addToClub(g,p,c,{salary:offer.salary,start:clock,expires});
    if(offer.startBonus)p.contract.startBonus=offer.startBonus;
    if(offer.clauses)p.contract.clauses={...offer.clauses};
    p.contract.seasonMinutes=0;
    if(offer.appearance?.min>0)p.contract.playing={...offer.appearance};
    p.latestSalary=offer.salary;
    if(extras.signing){c.bank-=extras.signing;p.cash+=extras.signing;}
    (p.salaryHistory??=[]).unshift({season:g.season,club:c.id,salary:offer.salary});
  }
  if(offer.fee){
    c.bank-=offer.fee;
    if(old&&old.id!==c.id) old.bank+=offer.fee;
  }
  if(p.positionTrial&&p.positionTrial.club!==c.id)p.positionTrial=null;
  const kind=old?.id===c.id?'renewal':offer.type==='loan'?'loan':'transfer';
  logMarket(g,{kind,playerId:p.id,fromClubId:old?.id??null,toClubId:c.id,reunion:offer.reunion?.name});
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

function notify(g,message,type='info') {
  g.inbox.unshift({season:g.season,turn:g.turn,message,type});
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
  if(e.kind==='cup') return e.series?cupMatches(g,e).map(({match})=>match.teams):pairList(g.cup.pool);
  if(e.kind==='semi') {
    const seeds=[2,3,4].flatMap(div=>{
      const r=ranking(g,div).slice(2,6);
      return [[r[0].id,r[3].id],[r[1].id,r[2].id]];
    });
    return seeds;
  }
  return pairList(g.playoff);
}

function standingsSnapshot(g){
  return [null,...[1,2,3,4].map(d=>ranking(g,d).map(c=>({id:c.id,pts:c.table.pts,played:c.table.p})))];
}

function matchCupRound(g,event){
  if(!event.series)return null;
  return {division:event.series[0]!==0,final:event.round===g.cups[event.series[0]].rounds.length-1};
}

function recordSeasonHonors(g,results){
  const ledger=g.ledger?.[g.season]??{};
  for(const p of [...Object.values(g.players),...(g.cpuArchive??[])]){
    const membership=p.seasonClubs?.season===g.season?p.seasonClubs.ids:[];
    const clubs=new Set(membership);
    if(p.club!=null)clubs.add(p.club);
    const stats=new Map();
    for(const [key,values] of Object.entries(ledger[p.id]??{})){
      const id=Number(key.split(':',1)[0]);
      clubs.add(id);
      const counts=stats.get(id)??[0,0];
      counts[0]+=values[0];
      counts[1]+=values[2];
      stats.set(id,counts);
    }
    for(const id of clubs){
      const outcome=results.get(id);
      if(!outcome?.events.length)continue;
      const [games,minutes]=stats.get(id)??[0,0];
      (p.teamHonors??=[]).unshift({season:g.season,club:id,...outcome,games,minutes});
    }
    if(p.seasonClubs?.season===g.season)delete p.seasonClubs;
  }
}

function applyPromotion(g, playoffs) {
  const ahead=Object.fromEntries([1,2,3,4].map(d=>[d,ranking(g,d)]));
  const playWinners=new Set(playoffs.map(m=>m.winner));
  const advance=new Map(),honors=new Map();
  const report={season:g.season,champion:ahead[1][0].name,divisionCups:g.cups?.slice(1).map(c=>g.clubs[c.holder]?.name??null),cup:g.cup.holder===null?null:g.clubs[g.cup.holder].name,
    up:[],down:[],standing:ahead[1].map(c=>({name:c.name,points:c.table.pts})),
    divisions:Object.fromEntries([1,2,3,4].map(d=>[d,ahead[d].map(c=>({id:c.id,...c.table}))]))};
  for(let d=1;d<=4;d++){
    ahead[d].forEach((c,i)=>{
      const up=d>1&&(i<2||playWinners.has(c.id));
      const down=d<4&&i>=17;
      const newDiv=up?d-1:down?d+1:d;
      advance.set(c.id,newDiv);
      const events=[];
      if(i===0)events.push('リーグ優勝');
      if(up)events.push('昇格');
      if(down)events.push('降格を経験');
      if(d>1&&i>=2&&i<=5)events.push('昇格プレーオフ進出');
      if(d<4&&newDiv===d&&i>0)events.push('残留');
      if(g.cup.holder===c.id)events.push(g.cups?'クラウンカップ優勝':'カップ優勝');
      if(g.cups?.[d]?.holder===c.id)events.push('ディビジョンカップ優勝');
      honors.set(c.id,{div:d,rank:i+1,events});
      c.priorRank=i+1;
      c.record.unshift({season:g.season,div:d,rank:i+1});
      c.record=c.record.slice(0,18);
      c.prestige=roundTo(limit(c.prestige*.75+(92-(d-1)*17-i*.85)*.25,12,98),2);
      if(d===1&&i===0) c.trophies++;
      if(up) report.up.push(c.name+' '+d+'部→'+newDiv+'部');
      if(down) report.down.push(c.name+' '+d+'部→'+newDiv+'部');
    });
  }
  recordSeasonHonors(g,honors);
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
  const previous=g.schedule[g.cursor-2];
  const minute=time=>Number(time.slice(0,2))*60+Number(time.slice(3));
  const recovery=previous?.day===e.day?14*Math.min(1,(minute(e.time)-minute(previous.time))/30):14;
  recoverTick(g,recovery);
  if(e.kind==='semi')assessPromises(g);
  if(e.kind==='league'&&e.step===32)warnPromises(g);
  const bracket=e.series?cupMatches(g,e):null;
  const pairs=bracket?bracket.map(({match})=>match.teams):schedulePairs(g,e);
  const standings=standingsSnapshot(g);
  const round=matchCupRound(g,e);
  const records=pairs.map(pair=>{
    for(const id of pair) provisionMatch(g,g.clubs[id],gameClock(g)+e.day-1);
    const result=simulateMatch(g,pair,e.kind,round,standings);
    if(e.kind==='cup')result.cupGate=shareCupGate(g,e,result,FINANCES.admission);
    return result;
  });
  if(bracket){
    records.forEach((result,index)=>finishCupMatch(g,e,bracket[index],result));
    g.cup.holder=g.cups[0].holder;
  }else if(e.kind==='cup'){
    const winners=records.map(m=>m.winner);
    if(g.cup.bye.length) {
      g.cup.pool=shuffle(g,[...winners,...g.cup.bye]);
      g.cup.bye=[];
    } else g.cup.pool=winners;
    if(winners.length===1){
      g.cup.holder=winners[0];
      g.clubs[g.cup.holder].bank+=6000;
      cupIncome(g,g.clubs[g.cup.holder]).prize+=6000;
      g.clubs[g.cup.holder].trophies++;
    }
  }
  if(e.kind==='semi') g.playoff=records.map(m=>m.winner);
  if(e.kind==='final') applyPromotion(g,records);
  const small=records.map(({performances,...result})=>result);
  const my=records.find(m=>m.home===who.club||m.away===who.club);
  if(my) {
    const index=records.indexOf(my), performance=my.performances[who.id];
    const snapshot=Object.fromEntries(Object.entries(my.performances).map(([id,mark])=>[id,{
      ...mark,abilityBase:(mark.peakMultiplier>1||mark.aptitudes?.length)?{...g.players[id].stats}:undefined
    }]));
    const record={...small[index],performances:snapshot,label:gameLabel(e),day:e.day,time:e.time,
      season:g.season, side:who.club, personal:performance??null};
    g.history=[record];
    if(performance?.breakthrough) notify(g,'転機の一戦。'+performance.breakthrough+'。');
    if(performance?.cupAppeal)notify(g,'カップ戦で活躍。今後の起用や他クラブの評価に反映されます。');
    if(performance?.injury) notify(g,performance.injury,'action');
  }
  g.latest=small.slice(0,48).map(({lineups,substitutions,...m})=>m);
  return {window:false,event:e,label:gameLabel(e),count:records.length,ownFixture:!!my};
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
      p.latestSalary=p.contract.salary;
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

export function clubBudget(g,c){
  let wages=0;
  for(const p of Object.values(g.players)){
    if(!p.contract||p.retired)continue;
    if(p.loan){
      if(p.club===c.id) wages+=p.contract.salary*p.loan.share;
      if(p.contract.club===c.id) wages+=p.contract.salary*(1-p.loan.share);
    } else if(p.club===c.id) wages+=p.contract.salary;
  }
  return {cash:c.bank,wages:Math.round(wages),market:Math.max(0,Math.round(c.bank-wages*.5)),latest:c.financePeriod??null};
}

function finance(g,clock) {
  for(const c of g.clubs) {
    const tier=c.div-1;
    const gate=Math.round(FINANCES.admission[tier]/2*limit(.88+(c.prestige-(82-tier*17))*.016,.72,1.32));
    const distribution=FINANCES.distribution[tier]/2;
    const operating=FINANCES.operating[tier]/2;
    c.financePeriod={distribution,gate,operating};
    c.bank+=distribution+gate-operating;
  }
  for(const p of Object.values(g.players)) {
    if(p.retired||!p.contract||p.club===null) continue;
    const provider=g.clubs[p.contract.club];
    const clauses=p.contract.clauses??{};
    const promoted=clock%2===0&&provider.nextDiv<provider.div;
    if(p.contract.expires===clock&&clauses.extension&&(p.contract.seasonMinutes||0)>=1500){
      p.contract.expires+=2;
      clauses.extension=false;
      if(p.id===g.userId)notify(g,'出場時間の条件を満たし、契約が1年延長されました。');
    }
    const loyalty=p.contract.expires===clock?(clauses.loyalty||0):0;
    const promotion=promoted?(clauses.promotionBonus||0):0;
    const half=p.contract.salary/2+(p.periodBonus||0)+loyalty+promotion;
    p.periodBonus=0;
    if(p.contract.expires>clock&&promoted&&clauses.promotionRaise){
      const old=p.contract.salary;
      p.contract.salary=Math.min(12000,Math.round(old*(1+clauses.promotionRaise)));
      p.bestSalary=Math.max(p.bestSalary||0,p.contract.salary);
      if(p.contract.salary>old)(p.salaryHistory??=[]).unshift({season:g.season+1,club:provider.id,salary:p.contract.salary});
      if(p.id===g.userId&&p.contract.salary>old)notify(g,'昇格条項により、来季の年俸が '+formatMoney(p.contract.salary)+' に上がります。');
    }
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

const recruitmentFit=(p,pos)=>(p.pos===pos||(p.familiarity[pos]??0)>=.75)&&((pos==='GK')===(p.pos==='GK'));

export function recruitmentNeeds(g,c){
  const roster=teamRoster(g,c);
  const formation=FORMATIONS[c.manager.form];
  const positions=POSITIONS.filter(pos=>formation.includes(pos));
  // Allocate each player once across both the starting eleven and its cover.
  const allocate=players=>{
    const used=new Set(),assigned=Object.fromEntries(positions.map(pos=>[pos,[]]));
    const pools=Object.fromEntries(positions.map(pos=>[pos,players.filter(p=>recruitmentFit(p,pos))
      .sort((a,b)=>suitability(b,c,pos)-suitability(a,c,pos))]));
    for(let round=0;round<2;round++){
      const slots=[...formation].sort((a,b)=>pools[a].filter(p=>!used.has(p.id)).length-
        pools[b].filter(p=>!used.has(p.id)).length);
      while(slots.length){
        const pos=slots.shift();
        const p=pools[pos].find(p=>!used.has(p.id));
        if(p){used.add(p.id);assigned[pos].push(p);}
      }
    }
    return assigned;
  };
  const all=allocate(roster),available=allocate(roster.filter(p=>!p.injured));
  const benchmark=[81,72,64,56][(c.nextDiv??c.div)-1];
  return positions.map(pos=>{
    const slots=formation.filter(x=>x===pos).length;
    const starters=all[pos].slice(0,slots);
    const quality=starters.length?mean(starters.map(p=>suitability(p,c,pos))):0;
    let score=0,reason='必要な選手層を確保';
    if(available[pos].length<slots){score=90;reason='負傷などで起用可能な選手が先発枠に不足';}
    else if(all[pos].length<slots*2){score=65;reason='基本布陣に対して控えが不足';}
    else if(available[pos].length<slots*2&&all[pos].some(p=>p.injured>=4)){
      score=60;reason='長期離脱で控えが不足';
    }else if(quality<benchmark-5){score=40+Math.min(14,benchmark-5-quality);reason='所属部の水準に向けて先発を強化';}
    else if(starters.length&&starters.every(p=>p.age>=31)){
      score=25;reason='主力の高齢化に備える後継者';
    }
    return {pos,score,reason,slots,depth:all[pos].length,available:available[pos].length,quality};
  }).sort((a,b)=>b.score-a.score);
}

function recruitmentValue(p,c,needs){
  return Math.max(0,...needs.filter(n=>recruitmentFit(p,n.pos)&&
    (n.score>=60||suitability(p,c,n.pos)>n.quality+2))
    .map(n=>n.score/4+(c.recruit===0&&n.score===25&&p.age<23?5:0)));
}

function transferOffer(g,p,c,clock,force=false,reunion=null) {
  if(c.roster.length>=ROSTER_LIMIT && p.club!==c.id) return null;
  const here=clubOf(g,p), renewing=here?.id===c.id;
  if(p.loan && !renewing) return null;
  const finalYear=p.contract?Math.max(0,p.contract.expires-clock):0;
  const loan=!renewing&&p.contract&&!p.contract.freeTransfer&&(p.age<=24||p.wantsLoan)&&finalYear>=1&&here.div<=c.div&&(p.periodLoanRight||random(g)<(p.wantsLoan?.68:.33));
  const value=marketValue(p);
  const plan=playingOffer(g,p,c,clock);
  const {role}=plan;
  const division=c.nextDiv??c.div;
  const quote=loan?{salary:p.contract.salary,why:'所属元の年俸を維持'}:
    performanceWage(g,p,c,salaryFor(g,p,c,division),role,{renewing,quality:suitability(p,c)});
  const premium=p.preference===2&&plan.expected<15&&c.spend!==2 ? 1.12 : 1;
  const salary=loan?quote.salary:Math.round(quote.salary*premium/10)*10;
  const depthNeed=teamRoster(g,c).filter(q=>q.pos===p.pos&&!q.injured).length;
  const demand=limit(.86+plan.expected*.010+(depthNeed===0?.13:0)+(c.spend===1?.07:0),.80,1.40);
  const durationFactors=[0,.40,.70,.85,1,1.08,1.15,1.20,1.25];
  const rights=!!p.contract?.freeTransfer&&!renewing&&!loan;
  const estimate=renewing||!p.contract||rights?0:loan?Math.round(value*.045/10)*10 :
    Math.round(value*(durationFactors[Math.min(finalYear,8)]??1)*demand/10)*10;
  const clauses=p.contract?.clauses??{};
  const relegated=here&&(here.nextDiv>here.div||here.relegatedSeason===g.season);
  const release=renewing||loan?0:relegated&&clauses.relegationRelease?
    Math.min(clauses.release||Infinity,clauses.relegationRelease):(clauses.release||0);
  const fee=release&&!rights?Math.min(estimate,release):estimate;
  if(c.bank<fee+salary*.5 || c.bank<meanYear[c.div-1] * (force?1.0:2.4)) return null;
  const years=limit((p.age>=32?1:integer(g,1,3))+(p.preference===3?1:0),1,4);
  const budget=clubBudget(g,c);
  const divisionIndex=division-1;
  const recurring=FINANCES.distribution[divisionIndex]+FINANCES.admission[divisionIndex]-FINANCES.operating[divisionIndex];
  const annualCost=budget.wages+(renewing?salary-(p.contract?.salary??0):loan?salary*.65:salary);
  const futureShortfall=Math.max(0,annualCost-recurring)*Math.min(years,3);
  if(!renewing&&budget.market<fee+salary*.5+futureShortfall*.65)return null;
  const payrollLimit=recurring*.91+limit(c.bank*.025,0,recurring*.07);
  if(c.roster.length>=ROSTER_TARGET-2&&annualCost>payrollLimit&&
    (!renewing||salary>p.contract.salary))return null;
  return {id:'w'+clock+'-'+c.id+'-'+(loan?'loan':'full'),club:c.id,type:loan?'loan':'full',
    stage:renewing||!p.contract||rights?'terms':'clubs',talks:[],
    salaryReason:quote.why,releaseTriggered:!!release&&fee>=release,
    ...plan,years,duration:loan&&finalYear>=2&&random(g)<.28?2:1,fee,salary,role,share:.65,
    option:loan&&random(g)<.34?Math.round(value*.95/10)*10:null,
    reunion,
    reason:reunion?reunion.name+'がクラブに推薦。過去の連携と新天地での起用を評価。':
      renewing?'クラブから契約延長の打診。':loan?'出場経験を積める期限付き移籍。':force?'あなたの売り込みにクラブが応じた。':p.cupScouting?.season===g.season?'カップ戦での活躍と戦術への適性を評価。':'編成と戦術への適性を評価。'};
}

function findOffers(g,p,clock,includeRenewal=true) {
  const here=clubOf(g,p);
  const offers=[];
  if(includeRenewal&&here&&!p.loan&&p.contract.expires-clock<=4) {
    const renewal=transferOffer(g,p,here,clock);
    if(renewal) offers.push(renewal);
  }
  if(p.loan)return offers;
  const ranked=g.clubs.filter(c=>c.id!==p.club&&c.roster.length<ROSTER_LIMIT).map(c=>{
    const reunion=reunionCandidate(g,p,c);
    const need=recruitmentValue(p,c,recruitmentNeeds(g,c));
    const score=managerScore(p,c)+random(g)*14+need+(reunion?14:0)-
      Math.abs((here?.div??4)-c.div)*6+(c.recruit===0&&p.age<=22?5:0);
    return {c,score,need,reunion};
  }).filter(x=>x.c.roster.length<=ROSTER_TARGET||x.need>=15||(x.reunion&&x.need>=7))
    .sort((a,b)=>Number(!!b.reunion)-Number(!!a.reunion)||b.score-a.score);
  const cup=p.cupScouting?.season===g.season?p.cupScouting.credit:0;
  const interest=positionRating(p)+Math.min(9,p.totals.played*.10)+
    Math.min(10,p.totals.goals*.36+p.totals.assists*.28)+(p.form-6)*5+cup*.85;
  const allowance=limit(Math.floor((interest-49)/4)+integer(g,-2,2)+(p.club===null?2:0),0,10);
  let contacted=0;
  for(const {c,reunion} of ranked.slice(0,25)){
    if(contacted>=allowance&&(!reunion||contacted>=Math.max(1,allowance)))continue;
    const offer=transferOffer(g,p,c,clock,false,reunion);
    if(offer){offers.push(offer);contacted++;}
  }
  return offers;
}

function fillRosters(g,clock,yearEnd,batch) {
  const pool=Object.values(g.players).filter(p=>p.club===null&&!p.retired&&p.id!==g.userId);
  const order=g.clubs.filter(c=>c.id%6===batch).map(c=>{
    const division=c.nextDiv??c.div;
    const funds=clubBudget(g,c).market;
    const reach=(4-division)*8+limit(funds/income[division-1]*7,0,12);
    return {c,priority:reach+c.prestige*.055+random(g)*14};
  }).sort((a,b)=>b.priority-a.priority).map(item=>item.c);
  for(const c of order){
    if(c.roster.length>=ROSTER_LIMIT)continue;
    const urgent=recruitmentNeeds(g,c).some(n=>n.score>=60);
    if(!yearEnd&&c.roster.length>=ROSTER_TARGET-1&&!urgent&&random(g)>.27) continue;
    const target=ROSTER_TARGET;
    const limitSignings=Math.min(ROSTER_LIMIT-c.roster.length,Math.max(urgent?1:0,target-c.roster.length));
    for(let signed=0;signed<limitSignings;signed++){
      const roster=teamRoster(g,c);
      const needs=recruitmentNeeds(g,c);
      const counts=Object.fromEntries(POSITIONS.map(pos=>[pos,roster.filter(p=>p.pos===pos).length]));
      const needKeeper=counts.GK<2;
      const division=c.nextDiv??c.div;
      const candidates=pool.filter(p=>p.club===null&&(needKeeper?p.pos==='GK':p.pos!=='GK'||counts.GK<3)&&
          (roster.length<target||recruitmentValue(p,c,needs)>=15))
        .map(p=>({p,score:suitability(p,c)+recruitmentValue(p,c,needs)-(counts[p.pos]||0)*3.8+
          (c.recruit===0&&p.age<23?7:0)+(p.preference===1?c.prestige*.12:0)-
          Math.max(0,positionRating(p)-[81,72,64,56][division-1])*.9-
          Math.max(0,p.age-30)*.35}))
        .filter(x=>x.score>27).sort((a,b)=>b.score-a.score).slice(0,24);
      let choice=null;
      for(const {p} of candidates){
        const offer=transferOffer(g,p,c,clock);
        if(!offer)continue;
        choice={p,offer};
        break;
      }
      if(!choice)break;
      commitSigning(g,choice.p,choice.offer,clock);
    }

  }
}
  
function tradeRound(g,clock){
  const candidates=Object.values(g.players).filter(p=>p.club!==null&&p.id!==g.userId&&!p.loan&&!p.retired);
  const p=candidates.length?candidates[integer(g,0,candidates.length-1)]:null;
  if(!p)return;
  const here=clubOf(g,p);
  const offers=findOffers(g,p,clock,false).map(offer=>({offer,c:g.clubs[offer.club]}));
  const stay=offerPreference(g,p,here,null);
  const choices=offers.map(x=>({...x,score:offerPreference(g,p,x.c,x.offer)})).sort((a,b)=>b.score-a.score);
  for(const {c,offer,score} of choices){
    if(score<stay+2)break;
    if(offer.stage==='clubs')sellerDecision(g,p,offer);
    if(offer.stage!=='terms')continue;
    if(c.bank<offer.fee+offer.salary*.5)continue;
    commitSigning(g,p,offer,clock);
    return;
  }
}

function settlePeriod(g,day) {
  const clock=gameClock(g)+day;
  const p=activePlayer(g);
  for(const person of Object.values(g.players)){
    if(person.retired)continue;
    if(person.injured>0){
      person.injured=Math.max(0,person.injured-3);
      if(person.id===g.userId)notify(g,person.injured===0?'移籍期間の休養で怪我が治りました。':
        '移籍期間の休養で離脱期間が3試合分短縮。残り'+person.injured+'試合です。');
    }
    const learned=learnTraits(person,clubOf(g,person)?.facility??32);
    if(person.id===g.userId)for(const name of learned)notify(g,'特殊能力「'+name+'」を習得しました。','action');
  }
  const ownGrowth=settleDevelopment(g,day);
  updateMarketValues(g);
  classifyElite(g);
  for(const event of ownGrowth?.events??[])notify(g,event,'action');
  if(ownGrowth?.breakthrough)notify(g,'成長の転機。練習と出場経験が重なり、多くの能力が伸びました。');
  finance(g,clock);
  if(day===1){
    for(let div=1;div<=4;div++){
      for(const c of ranking(g,div).slice(16)){
        if(c.table.p>=19&&c.table.pts/c.table.p<1.03&&random(g)<.16)replaceManager(g,c,g.season);
      }
    }
  }
  // CPU renewals share the same budget checks and contract changes as player renewals.
  for(const c of g.clubs) {
    const renewing=teamRoster(g,c).filter(p=>p.contract?.expires===clock&&p.id!==g.userId&&!p.loan);
    for(const person of renewing){
      const chance=.79-(c.bank<0?.31:0)-(person.age>33?.24:0)+
        (person.preference===4?.12:0)+(c.sales===0?.08:0);
      if(random(g)>chance) continue;
      const offer=transferOffer(g,person,c,clock);
      if(offer&&offerPreference(g,person,c,offer)>=offerPreference(g,person,c,null)-8) commitSigning(g,person,offer,clock);
    }
  }
  const formerBorrower=p.loan?.until===clock&&p.loan.option&&p.contract.expires>clock ? clubOf(g,p):null;
  const purchasePrice=formerBorrower?p.loan.option:null;
  expireAndReturn(g,clock);
  const purchase=formerBorrower&&p.form>=6.4&&formerBorrower.roster.length<ROSTER_LIMIT&&
    clubBudget(g,formerBorrower).market>purchasePrice+meanYear[formerBorrower.div-1]?
    {id:'buy-'+clock,club:formerBorrower.id,type:'full',stage:'terms',fee:purchasePrice,
      salary:performanceWage(g,p,formerBorrower,salaryFor(g,p,formerBorrower),roleDescription(g,p,formerBorrower)).salary,
      years:2,role:roleDescription(g,p,formerBorrower),
      reason:'貸出契約の買い取り条項を行使。本人との契約交渉へ進みます。',talks:[]}:null;
  const offers=findOffers(g,p,clock);
  g.window={half:clock,day,offers:[],pendingOffers:offers,
    growth:ownGrowth,completed:false,pitches:[],minute:0};
  const first=purchase??g.window.pendingOffers.shift();
  if(first){
    g.window.pendingOffers=g.window.pendingOffers.filter(o=>o.club!==first.club);
    addWindowOffer(g,first);
  }
  notify(g,day===1?'移籍期間。前半戦の成長とクラブからのオファーを確認できます。':'シーズン終了。成長と来季の契約を確認できます。');
}

export function marketTime(minute){
  const hour=(19+Math.floor(minute/60))%24;
  return String(hour).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
}

function logMarket(g,entry){
  const w=g.window;
  if(!w)return;
  const log=g.marketActivity??=[];
  log.unshift({season:g.season,day:w.day,time:marketTime(w.minute??0),...entry});
  if(log.length>MARKET_ACTIVITY_LIMIT)log.length=MARKET_ACTIVITY_LIMIT;
}

function addWindowOffer(g,offer){
  const w=g.window;
  offer.deadline=Math.min(720,(w.minute??0)+integer(g,10,24)*10);
  w.offers.unshift(offer);
  logMarket(g,{kind:'offer',playerId:g.userId,toClubId:offer.club});
}

export function advanceMarket(g,steps=1){
  const w=g.window,p=activePlayer(g);
  if(!w||!p)return false;
  for(let step=0;step<steps&&(w.minute??0)<710;step++){
    w.minute=(w.minute??0)+10;
    for(const offer of w.offers){
      if(!['clubs','terms'].includes(offer.stage))continue;
      const buyer=g.clubs[offer.club];
      const vacated=p.club===buyer.id||buyer.roster.length<ROSTER_LIMIT;
      if(!vacated||(offer.deadline!=null&&w.minute>=offer.deadline)){
        offer.stage='withdrawn';
        offer.talks??=[];
        offer.talks.push(vacated?'返答期限を過ぎたため、提示を取り下げました。':'他の補強で登録枠が埋まったため、提示を取り下げました。');
        logMarket(g,{kind:'withdrawn',playerId:p.id,toClubId:buyer.id});
      }else if(offer.stage==='clubs')sellerDecision(g,p,offer);
    }
    if(w.minute%20===0)tradeRound(g,w.half);
    if(w.minute%120===0||w.minute===710){
      fillRosters(g,w.half,w.day===2,Math.floor(w.minute/120)-(w.minute===710?0:1));
    }
    if(!w.completed&&w.pendingOffers?.length&&w.minute%30===0){
      const offer=w.pendingOffers.shift();
      const club=g.clubs[offer.club];
      if(club.id===p.club||club.roster.length<ROSTER_LIMIT)addWindowOffer(g,offer);
    }
  }
  return true;
}

export function resolveClubOffer(g,id) {
  const offer=g.window?.offers.find(o=>o.id===id);
  const p=activePlayer(g);
  if(!offer||!p||g.window.completed||offer.stage!=='clubs')return false;
  return sellerDecision(g,p,offer);
}

function sellerDecision(g,p,offer){
  const seller=clubOf(g,p), buyer=g.clubs[offer.club];
  if(!seller||!buyer)return false;
  offer.talks??=[];
  if(offer.releaseTriggered||p.contract?.freeTransfer&&offer.type==='full'){
    offer.stage='terms';
    offer.talks.push('契約解除条項の金額を満たしました。本人との交渉に進めます。');
    return true;
  }
  if(offer.type==='loan'&&p.wantsLoan&&canRequestLoan(p,g.window?.half??currentHalf(g))&&p.periodLoanRight===true){
    offer.stage='terms';
    offer.talks.push('出場不足条項に基づく希望をクラブが受け入れ、レンタル条件に合意しました。');
    return true;
  }
  const same=teamRoster(g,seller).filter(q=>q.id!==p.id&&q.pos===p.pos&&!q.injured);
  const few=same.length===0||seller.roster.length<=15;
  const lead=ranking(g,seller.div).findIndex(c=>c.id===seller.id)<6;
  const central=['スター','主力候補','先発争い'].includes(roleDescription(g,p,seller));
  const poor=clubBudget(g,seller).market < income[seller.div-1]*.15;
  if((few&&!poor)||(offer.type==='loan'&&central&&lead)){
    offer.stage='refused';
    offer.talks.push(few?'所属クラブ「同じポジションの代役が足りず、放出できません。」':
      '所属クラブ「昇格争いで必要な選手なので、レンタルには応じられません。」');
    return true;
  }
  if(!few&&central&&lead&&seller.sales===0&&offer.type==='full'&&offer.fee<marketValue(p)*1.25){
    offer.stage='refused';
    offer.talks.push('昇格・残留に向けて主力を維持するため、放出を見送りました。');
    return true;
  }
  const asking=Math.round(offer.fee*(poor ? .93 : central&&lead ? 1.27 : seller.sales===0 ? 1.16 : 1.04)/10)*10;
  if(asking>offer.fee){
    offer.talks.push('所属クラブ「'+formatMoney(asking)+'なら合意を検討します。」');
    if(clubBudget(g,buyer).market<asking+offer.salary||asking>offer.fee*(buyer.spend===1?1.38:1.18)){
      offer.stage='refused';
      offer.talks.push('獲得クラブ「提示された金額では、今期の補強予算に収まりません。」');
      return true;
    }
    offer.fee=asking;
  }
  offer.stage='terms';
  offer.talks.push(poor?'所属クラブは財政と移籍収入を考慮し、放出に合意しました。':
    '両クラブが条件に合意しました。獲得クラブが本人との契約交渉を希望しています。');
  return true;
}

export function migrateCareer(g){
  upgradeGeneratedNames(g);
  g.traitSeed??=g.seed;
  for(const c of g.clubs)c.manager.name=c.manager.name.replace(/\s*[0-9０-９]+$/u,'').trim();
  g.history=g.history.slice(0,1);
  if(!g.marketActivity&&g.window?.log){
    g.marketActivity=g.window.log.slice(0,MARKET_ACTIVITY_LIMIT)
      .map(entry=>({season:g.season,day:g.window.day,...entry}));
    delete g.window.log;
  }
  if(!g.ledger){
    if(g.season>1||g.clubs.some(c=>c.table.p))g.legacyRecords=true;
    g.ledger={};
  }
  for(const p of Object.values(g.players)){
    seedTraits(p,g.traitSeed);
    seedAptitudes(p,g.traitSeed);
    if(p.club!=null&&!p.aptitudeClub)p.aptitudeClub={id:p.club,season:Math.floor((p.contract?.start??gameClock(g))/2)+1,games:g.clubs[p.club].table.p};
    if(p.specialAt>=0&&!p.specialUse)p.specialUse={season:Math.floor(p.specialAt/2)+1,count:1};
    if(p.period&&p.period.rated==null)p.period.rated=p.period.games??0;
    if(p.contract&&p.contract.salary<MIN_SALARY)p.contract.salary=MIN_SALARY;
  }
  if(!g.rosterVersion){
    for(const c of g.clubs){
      while(c.roster.length<ROSTER_TARGET){
        const p=addPerson(g,{age:integer(g,17,22),pos:c.roster.some(id=>g.players[id]?.pos==='GK')?'CM':'GK',
          base:integer(g,43-(c.div-1)*3,57-(c.div-1)*4)});
        addToClub(g,p,c,{salary:salaryFor(g,p,c),start:currentHalf(g),expires:currentHalf(g)+2});
      }
    }
    g.rosterVersion=1;
  }
  for(const offer of g.window?.offers??[]){
    offer.stage??=activePlayer(g)?.contract&&offer.club!==activePlayer(g).club?'clubs':'terms';
    offer.talks??=[];
  }
  return g;
}

function provisionMatch(g,c,half){
  const eligible=teamRoster(g,c).filter(p=>!p.injured);
  while(eligible.length<11){
    const position=eligible.some(p=>p.pos==='GK')?'CM':'GK';
    const p=addPerson(g,{age:17,pos:position});
    addToClub(g,p,c,{salary:MIN_SALARY,start:half,expires:half+1});
    eligible.push(p);
  }
}

export function depthChart(g,c,pos){
  const score=p=>managerScore(p,c,pos)+cupLineupCredit(p,c,pos)+(p.form-6)*2;
  return teamRoster(g,c)
    .filter(p=>p.pos===pos||p.familiarity[pos]>=.6)
    .sort((a,b)=>score(b)-score(a));
}

export function upcomingPair(g){
  const p=activePlayer(g),e=nextEvent(g);
  if(!e||e.kind==='window'||p?.club==null)return null;
  return schedulePairs(g,e).find(pair=>pair.includes(p.club))??null;
}

export function forecast(g){
  const pair=upcomingPair(g);
  if(!pair)return null;
  return pair.map((id,i)=>{
    const c=g.clubs[id];
    const other=g.clubs[pair[1-i]];
    const event=nextEvent(g),round=matchCupRound(g,event);
    const context=matchContext(g,c,other,event.kind,standingsSnapshot(g),teamRoster(g,c),round?.final);
    const rotation=round&&!round.final?limit((round.division?.8:.5)+(other.div-c.div)*.17+(c.manager.policy===0?.23:0),.18,1.4):0;
    const line=chooseLineup(g,c,other,rotation,context);
    return {club:c,form:line.formation,links:lineupLinks(g,line.starters),line:line.starters.map(x=>({id:x.p.id,name:x.p.name,role:x.role,fatigue:fatigueOf(x.p)}))};
  });
}

export function playerAptitudeStatus(g,p){
  if(p.club==null||!p.aptitudes?.length)return [];
  const event=nextEvent(g);
  if(!event||g.window||event.kind==='window')return [];
  const c=g.clubs[p.club];
  const pair=schedulePairs(g,event).find(ids=>ids.includes(c.id));
  if(!pair)return [];
  const other=g.clubs[pair[0]===c.id?pair[1]:pair[0]];
  return activeAptitudes(p,matchContext(g,c,other,event.kind,standingsSnapshot(g),teamRoster(g,c),matchCupRound(g,event)?.final));
}

export function acceptOffer(g,id) {
  const w=g.window,p=activePlayer(g);
  const offer=w?.offers.find(o=>o.id===id);
  if(!offer||w.completed||!p||offer.stage!=='terms') return false;
  const club=commitSigning(g,p,offer,w.half);
  w.completed=true;
  offer.stage='signed';
  for(const other of w.offers)if(other!==offer&&['clubs','terms'].includes(other.stage))other.stage='withdrawn';
  notify(g,club.name+'と'+(offer.type==='loan'?'期限付き移籍':'完全契約')+'の合意に達しました。');
  return true;
}

export function canRequestLoan(p,half){
  return !!p?.contract?.clauses?.loanRequest&&!p.loan&&half>p.contract.start&&
    (p.contract.seasonMinutes||0)<(half%2?600:1200);
}

export function requestContractLoan(g){
  const p=activePlayer(g),clock=g.window?.half;
  if(clock==null||!canRequestLoan(p,clock))return '現在は出場不足時のレンタル希望を提出できません。';
  p.wantsLoan=true;p.periodLoanRight=true;
  notify(g,'出場不足条項に基づき、レンタル希望を正式に提出しました。');
  return 'レンタル希望を正式に提出しました。他クラブへ売り込めます。';
}

export function counterOffer(g,id,conditions,minimumGames='') {
  const offer=g.window?.offers.find(o=>o.id===id);
  if(!offer||offer.stage!=='terms'||offer.counter>=3||g.window.completed||offer.type==='loan') return false;
  const c=g.clubs[offer.club],p=activePlayer(g);
  const keys=Array.isArray(conditions)?conditions:[conditions];
  const clock=g.window.half;
  const plan=playingOffer(g,p,c,clock);
  const requested=String(minimumGames??'').trim();
  let appearanceRequest=null;
  if(requested){
    const annual=Number(requested);
    if(!/^\d+$/.test(requested)||annual<1||annual>38)throw new Error('最低出場試合数は1〜38の整数で入力してください。');
    appearanceRequest={annual,limit:Math.max(plan.appearanceLimit,offer.appearance?.annual??0),
      season:Math.floor(clock/2)+1,part:clock%2?.5:1};
  }
  const decision=negotiateTerms(offer,keys,c,p,marketValue(p,clubOf(g,p)),clubBudget(g,c),plan.role,appearanceRequest);
  if(decision.invalid)throw new Error(decision.invalid);
  const {proposal,reasons,summary}=decision;
  offer.talks??=[];
  offer.talks.push('本人からの要求　'+summary+'。');
  offer.counter=(Number(offer.counter)||0)+1;
  if(reasons.length){
    offer.stage='refused';
    offer.personalBreak=true;
    offer.counterText='クラブの返答　'+reasons.join('。')+'。交渉は破談となりました。';
  }else{
    Object.assign(offer,{years:proposal.years,salary:proposal.salary,startBonus:proposal.startBonus,clauses:proposal.clauses,appearance:proposal.appearance});
    offer.counterText='クラブが提示した要求をすべて受け入れました。';
  }
  offer.talks.push(offer.counterText);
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
    addWindowOffer(g,offer);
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
    g.cpuArchive.unshift({id:p.id,name:p.name,age:p.age,careerStart:p.careerStart,pos:p.pos,nationality:p.nationality,stats:p.stats,totals:p.totals,traits:p.traits,aptitudes:p.aptitudes,teamHonors:p.teamHonors,seasonClubs:p.seasonClubs});
    delete g.players[p.id];
  }
}

export function retireUser(g) {
  const p=activePlayer(g);
  if(!p) return false;
  retirement(g,p,true);
  g.userId=null;g.initialOffers=[];g.history=[];g.window=null;
  if(!nextEvent(g))finishYear(g);
  return true;
}

function replaceManager(g,club,season){
  club.manager=makeManager(g,club.manager);
  club.managerSince=season;
  club.managerAtGames=season===g.season?club.table.p:0;
  if(activePlayer(g)?.club===club.id)notify(g,'監督交代。'+club.manager.name+'監督が就任し、起用を見直します。','action');
}

function finishYear(g) {
  for(const p of Object.values(g.players)) {
    if(p.retired) continue;
    p.age++;
    if(p.contract){
      p.contract.seasonMinutes=0;
      const plan=p.contract.playing;
      if(plan&&plan.season<=g.season)p.contract.playing={...plan,season:g.season+1,min:plan.annual,apps:0,injuries:0,warned:false,loanPause:false};
    }
    if(p.id!==g.userId && p.age>=34){
      const recent= p.club!==null && p.last?.minutes>0;
      const choice=limit((p.age-34)*.097+(p.contract?-.16:.26)+(recent?-.12:.09),.01,.97);
      if(random(g)<choice) retirement(g,p);
    }
  }
  for(const c of g.clubs){
    const season=c.record[0];
    if(season&&season.rank>=17&&random(g)<(c.bank<0?.35:.22)){
      replaceManager(g,c,g.season+1);
    }
    if(c.nextDiv>c.div)c.relegatedSeason=g.season+1;
    c.div=c.nextDiv??c.div;
    delete c.nextDiv;
    clearStanding(c);
  }
  g.season++;
  for(const p of Object.values(g.players)){
    if(!p.retired&&p.club!=null)p.seasonClubs={season:g.season,ids:[p.club]};
  }
  // Replenish the shared market with developed players as well as youth prospects.
  for(const [count,low,high] of [[22,66,78],[24,54,64],[24,43,51],[20,38,46]]){
    for(let i=0;i<count;i++){
      addPerson(g,{age:integer(g,19,25),base:integer(g,low,high)});
    }
  }
  for(const c of g.clubs){
    // Clubs can miss their transfer targets. Internal promotions keep the season playable.
    while(c.roster.length<ROSTER_TARGET){
      const counts=Object.fromEntries(POSITIONS.map(pos=>[pos,c.roster.filter(id=>g.players[id]?.pos===pos).length]));
      const position=counts.GK<2?'GK':POSITIONS.slice(1).sort((a,b)=>counts[a]-counts[b])[0];
      const [ageLow,ageHigh,abilityLow,abilityHigh]=[[19,22,56,68],[19,21,47,58],[17,19,36,49],[17,19,36,49]][c.div-1];
      const player=addPerson(g,{age:integer(g,ageLow,ageHigh),pos:position,base:integer(g,abilityLow,abilityHigh)});
      const half=gameClock(g);
      addToClub(g,player,c,{salary:MIN_SALARY,start:half,expires:half+2});
    }
  }
  const active=Object.values(g.players).filter(p=>!p.retired&&p.club===null);
  for(let i=active.length;i<300;i++) addPerson(g,{age:integer(g,16,21)});
  // Preserve old bonds while making unused pair familiarity fade gradually.
  for(const [key,bond] of Object.entries(g.bonds)) {
    if(key.split('-').some(id=>!g.players[id])){delete g.bonds[key];continue;}
    if(g.turn-bond.turn>55) bond.value=roundTo(bond.value*.78,3);
    if(bond.value<.025 && g.turn-bond.turn>65) delete g.bonds[key];
  }
  initializeSeason(g);
}

export function closeWindow(g) {
  if(!g.window) return false;
  const yearEnd=g.window.day===2;
  advanceMarket(g,72);
  g.window=null;
  if(yearEnd) finishYear(g);
  for(const p of Object.values(g.players))p.periodLoanRight=false;
  return true;
}

export function setTraining(g,focus,load) {
  const p=activePlayer(g);
  if(!p||!(focus in TRAINING)||!['rest','normal','intense'].includes(load)) return false;
  p.training=focus;p.load=load;
  return true;
}

const positionTrialGames=3;
const positionTrialMinutes=150;

export function requestPositionTrial(g,pos){
  const p=activePlayer(g);
  const club=p&&clubOf(g,p);
  if(!club||!POSITIONS.includes(pos))return '';
  if(pos===p.pos)return 'すでにそのポジションが本職です。';
  if((pos==='GK')!==(p.pos==='GK'))return 'GKとフィールドプレーヤーのコンバートはできません。';
  if(!FORMATIONS[club.manager.form].includes(pos)&&
    !(club.manager.flexibility>0&&FORMATIONS[club.manager.alternative].includes(pos)))
    return '今のチームが使う布陣にはそのポジションがない。';
  if(p.positionTrial?.pos===pos&&p.positionTrial.club===club.id)return pos+'での起用を試しているところだ。';
  p.positionTrial={pos,club:club.id,games:0,minutes:0};
  return '先発や途中出場で'+pos+'を試そう。実戦経験を積めば本職に変更できる。';
}

export function positionTrialStatus(p){
  const trial=p.positionTrial;
  if(!trial||trial.club!==p.club)return null;
  return {...trial,requiredGames:positionTrialGames,requiredMinutes:positionTrialMinutes,
    ready:trial.games>=positionTrialGames&&trial.minutes>=positionTrialMinutes};
}

export function confirmPositionChange(g){
  const p=activePlayer(g);
  const trial=p&&positionTrialStatus(p);
  if(!trial?.ready)return false;
  const previous=p.pos;
  const styles=p.positionStyles??={};
  styles[previous]=p.style;
  p.pos=trial.pos;
  const styleFit=style=>mean(style.slice(1).map(key=>p.stats[key]));
  p.style=styles[p.pos]??STYLES[p.pos].map((style,index)=>({index,fit:styleFit(style)}))
    .sort((a,b)=>b.fit-a.fit)[0].index;
  p.familiarity[p.pos]=Math.max(.75,p.familiarity[p.pos]??0);
  p.positionTrial=null;
  if(p.consultation?.topic==='position')p.consultation=null;
  notify(g,'本職を'+previous+'から'+p.pos+'に変更しました。');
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

export function specialLessonsLeft(g,p){
  return 3-(p.specialUse?.season===g.season?p.specialUse.count:0);
}

export function buyCareerService(g,type,key) {
  const p=activePlayer(g);
  if(!p) return '';
  if(type==='special'){
    if(!Object.hasOwn(STATS,key)||p.stats[key]>=100) return 'この能力は指導対象外です。';
    if(specialLessonsLeft(g,p)<=0)return '今シーズンの特別指導は3回利用済みです。';
    if(p.cash<1200) return '所持金が足りません。';
    const value=p.stats[key];
    const range=value<60?[3,4]:value<75?[2,3]:value<90?[.3,.8]:[.1,.3];
    p.stats[key]=roundTo(limit(value+range[0]+random(g)*(range[1]-range[0]),1,100),2);
    p.cash-=1200;
    p.specialUse={season:g.season,count:4-specialLessonsLeft(g,p)};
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
