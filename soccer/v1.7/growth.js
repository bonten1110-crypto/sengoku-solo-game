import {playerRoll} from './aptitudes.js?v=170';
import {unlockSuddenTrait} from './traits.js?v=170';
import {GROWTH,PROFILE,STATS,TRAINING} from './data.js?v=170';
import {limit,random,roundTo,teamRoster,pairKey} from './world.js?v=170';

const attributes=Object.keys(STATS);
const physical=new Set(['speed','acceleration','agility','stamina','jump','strength']);
const roleActions={
  GK:{reflex:'saves',handling:'faced',kick:'complete',focus:'clean'},
  CB:{marking:'clearances',tackle:'tackles',heading:'clearances',reading:'interceptions'},
  SB:{crossing:'chances',stamina:'minutes',tackle:'tackles',reading:'interceptions'},
  DM:{reading:'interceptions',marking:'clearances',passing:'complete',tackle:'tackles'},
  CM:{passing:'complete',vision:'chances',decisions:'complete',work:'minutes'},
  AM:{vision:'chances',passing:'complete',movement:'shots',composure:'target'},
  WG:{dribble:'chances',crossing:'chances',movement:'shots',acceleration:'minutes'},
  CF:{finishing:'target',movement:'shots',composure:'target',touch:'complete',passing:'chances'}
};

function specialize(p,record,roll){
  const originalPosition=Object.keys(p.positionStyles??{})[0]??p.pos;
  const core=PROFILE[originalPosition];
  const trainable=originalPosition==='GK'?attributes:attributes.filter(key=>!['reflex','handling','rush','oneOnOne','kick'].includes(key));
  const primaryPool=roll(300)<.82?core:trainable;
  const primary=primaryPool[Math.floor(roll(301)*primaryPool.length)];
  const secondaryPool=trainable.filter(key=>key!==primary);
  const secondary=secondaryPool[Math.floor(roll(302)*secondaryPool.length)];
  const standout=roll(303)<.05;
  record.aptitude={primary,secondary,standout};
  for(const [key,extra] of [[primary,standout?17:5],[secondary,3]]){
    const i=attributes.indexOf(key);
    const extraCeiling=record.ceiling[i]+extra;
    const standoutCeiling=key===primary&&standout?87+Math.floor(roll(304)*11):0;
    record.ceiling[i]=Math.min(100,Math.max(extraCeiling,standoutCeiling));
  }
}

function trajectory(g,p) {
  g.developmentSeed??=g.seed;
  const roll=channel=>playerRoll(g.developmentSeed,p.id,channel);
  if(!p.development){
    const raw=p.age<=19?(p.age-16):3;
    const range=attributes.map((key,i)=>{
      const base=p.stats[key];
      const main=PROFILE[p.pos].includes(key)||p.learning===key;
      return Math.min(100,Math.round(base+(main?12:7)+raw*.5+(11*roll(i+8))+(p.talent||.6)*(main?10:8)));
    });
    p.development={bank:0,spent:0,ceiling:range,lastBreak:null};
  }
  if(!p.development.aptitude)specialize(p,p.development,roll);
  return {record:p.development,roll};
}

export function trackDevelopment(p,entry,minutes){
  const events=p.period.rolePlay??={};
  const own=events[entry.role]??={minutes:0};
  own.minutes+=minutes;
  for(const event of ['saves','faced','complete','clean','clearances','tackles','interceptions','chances','shots','target']){
    own[event]=(own[event]||0)+(entry.stats[event]||0);
  }
}

function trainingPartners(g,c){
  if(!c)return new Map();
  const roster=teamRoster(g,c);
  const best=new Map();
  for(let i=0;i<roster.length;i++){
    const a=roster[i];
    for(let j=i+1;j<roster.length;j++){
      const b=roster[j], bond=g.bonds[pairKey(a.id,b.id)]?.value||0;
      if(a.injured||b.injured)continue;
      const positions=[a.pos,b.pos].sort().join(':');
      const complements=['CF:CM','AM:CF','CF:WG','CB:CF','CB:DM','CB:SB','SB:WG','CM:DM'].includes(positions);
      const rapport=playerRoll(g.developmentSeed,Math.min(+a.id,+b.id),Math.max(+a.id,+b.id));
      const natural=complements&&rapport>.61 ? .19+(rapport-.61)*.74 : 0;
      const gain=limit(natural+bond/7,0,1);
      if(gain>(best.get(a.id)?.gain||0))best.set(a.id,{gain,player:b});
      if(gain>(best.get(b.id)?.gain||0))best.set(b.id,{gain,player:a});
    }
  }
  return best;
}

function roleWeights(p){
  const weights=Object.create(null);
  const total=p.period.minutes||0;
  if(!total)return weights;
  for(const [pos,row] of Object.entries(p.period.rolePlay??{})){
    for(const key of PROFILE[pos]){
      weights[key]=(weights[key]||0)+row.minutes/total*.60;
    }
    for(const [key,event] of Object.entries(roleActions[pos])){
      const share=event==='minutes'?row.minutes/1000:(row[event]||0)/(event==='complete'?100:event==='chances'?12:18);
      weights[key]=(weights[key]||0)+limit(share,0,1.7)*.82;
    }
  }
  return weights;
}

// Water-fill the period's finite budget across useful and secondary skills.
function allocate(stats, limits, weights, budget){
  const deltas=attributes.map(()=>0);
  let available=attributes.map((_,i)=>i).filter(i=>weights[i]>0&&limits[i]>0);
  let remainder=budget;
  while(available.length && remainder>.0001){
    const scale=remainder/available.reduce((sum,i)=>sum+weights[i],0);
    const capped=available.filter(i=>weights[i]*scale>limits[i]);
    if(!capped.length){
      for(const i of available)deltas[i]=weights[i]*scale;
      break;
    }
    for(const i of capped){deltas[i]=limits[i];remainder-=limits[i];}
    available=available.filter(i=>!capped.includes(i));
  }
  return deltas.map((delta,i)=>Math.min(100-stats[attributes[i]],Math.max(0,delta)));
}

function development(g,p,c,day,partner){
  const {record,roll}=trajectory(g,p);
  const [label,peak,width]=GROWTH[p.growth];
  const offset=(roll(1)-.5)*4.2;
  const ageDistance=(p.age-peak-offset-Math.min(Math.max(p.age-peak-offset,0),2+roll(2)))/width;
  let curve=.18+.82*Math.exp(-ageDistance*ageDistance*.43);
  if(label==='二段成長型')curve=Math.max(curve,.75*Math.exp(-((p.age-29-offset)**2)/8));
  const wave=label==='波型'? .52+random(g)*.94 : .82+roll(40+g.season*2+day)*.36;
  const focus=TRAINING[p.training]??TRAINING.balanced;
  const playing=limit((p.period.minutes||0)/1300,0,1.5);
  const grade=(p.period.grades||0)/Math.max(1,p.period.rated??p.period.games??0);
  const exposure=playing*(label==='実戦成長型'?1.16:1)*limit(1+(grade-6)*.08,.84,1.13);
  const practice=p.load==='intense'?1.12:p.load==='rest' ? .87 : 1;
  const facility=(c?.facility??32)/100;
  const readiness=limit(.77+p.energy/440,.80,1);
  const links=partner?.gain||0;
  const potential=p.talent||.65;
  const careerCap=55+potential*44+roll(4)*42;
  const available=Math.max(0,careerCap-record.spent);
  const adaptation=Math.min(1.45,(p.period.aptitudeMinutes??0)/900);
  const ledger=3.5+3.2*practice*facility+1.15*links+4.5*exposure+adaptation;
  const potentialCredit=ledger*(.58+potential*.46)*curve*readiness*wave*1.06;
  const delayedTalent=roll(6)<.08;
  const quietEarly=(roll(5)<.17||delayedTalent)&&p.age<Math.round(peak+1+offset);
  const pause=quietEarly?(delayedTalent ? .25 : .49):roll(g.season*2+day+130)<.15 ? .61 : 1;
  const ceiling=attributes.map((key,i)=>Math.max(0,record.ceiling[i]-p.stats[key]));
  const role=roleWeights(p);
  const targets=focus.slice(1);
  const {primary,secondary,standout}=record.aptitude;
  const weights=attributes.map((key,i)=>{
    const taught=partner?limit((partner.player.stats[key]-p.stats[key])/22,0,1)*links:0;
    const emphasis=targets.indexOf(key);
    const focused=emphasis<0?0:emphasis<3?1.0:.64;
    const practiced=(PROFILE[p.pos].includes(key) ? .23 : 0);
    const aptitude=key===primary?(standout?2.45:1.3):key===secondary?1.17:1;
    const applied=key===primary&&standout&&(emphasis>=0||(role[key]||0)>=.35)?1.38:1;
    return (.12+focused+practiced+(role[key]||0)*exposure+.42*taught+(key===p.learning ? .34 : 0))*
      aptitude*applied*(.70+roll(i+200)*.60)*limit((100-p.stats[key])/46,.045,1.12);
  });
  const draw=Math.min(available,potentialCredit*pause);
  record.bank=roundTo(limit(record.bank+Math.max(0,potentialCredit-draw),0,70),3);
  // Sudden development uses accumulated headroom and the same career budget.
  const turningAge=Math.round(peak+offset+2.5);
  const breakoutBudget=Math.min(record.bank+draw,available,70);
  const burstWidth=limit(Math.floor(breakoutBudget/3.05),14,21);
  const burstGroup=ceiling.map((cap,i)=>({cap,i})).filter(x=>x.cap>=3&&p.stats[attributes[x.i]]<82)
    .sort((a,b)=> (roll(b.i+260)+weights[b.i]*.13)-(roll(a.i+260)+weights[a.i]*.13)).slice(0,burstWidth);
  const turning=delayedTalent&&p.age>=turningAge-2&&p.age<=turningAge+3&&
    record.lastBreak===null&&record.bank>=43&&available>=51&&
    exposure>=.85&&facility+links*.35>=.54&&burstGroup.length>=14&&random(g)<.21;
  const released=turning?Math.min(record.bank,available,70):Math.min(record.bank,available-draw,pause===1?draw*.13:0);
  const selected=new Set(burstGroup.map(x=>x.i));
  const weight=turning?weights.map((w,i)=>selected.has(i)?1+Math.min(.16,w*.035):0):weights;
  const limits=ceiling.map((v,i)=>{
    const level=p.stats[attributes[i]];
    const highLevel=level>=88?.07+Math.max(0,potential-1)*.11:
      level>=85?.15:level>=82?.25:level>=78?.43:targets.includes(attributes[i])?1.22:.9;
    const exceptional=standout&&attributes[i]===primary;
    const individualLimit=exceptional?Math.max(highLevel,level<82?2.35:level<91?.86:.38):highLevel;
    return Math.min(v,turning?Math.min(5,87-level):individualLimit);
  });
  const before={...p.stats};
  const deltas=allocate(p.stats,limits,weight,Math.min(available,draw+released));
  const applied=targets.filter(key=>playing>=.35&&(role[key]||0)>=.35)
    .sort((a,b)=>(role[b]||0)-(role[a]||0))[0];
  if(applied){
    const index=attributes.indexOf(applied);
    deltas[index]+=Math.min(1,Math.max(0,ceiling[index]-deltas[index]));
  }
  const spent=deltas.reduce((sum,x)=>sum+x,0);
  record.spent=roundTo(record.spent+spent,3);
  record.bank=roundTo(Math.max(0,record.bank-Math.max(0,spent-draw)),3);
  if(turning&&spent>=30)record.lastBreak=g.season;
  const changes=[];
  const annual=day===2?annualEvents(g,p,targets):null;
  const pastPeak=p.age-(peak+offset+2+roll(2));
  const workload=(p.period.minutes??0)+(p.firstHalfWork?.season===g.season?p.firstHalfWork.minutes:0);
  const injuries=(p.period.injuryGames??0)+(p.firstHalfWork?.season===g.season?p.firstHalfWork.injuries:0);
  if(day===1)p.firstHalfWork={season:g.season,minutes:p.period.minutes??0,injuries:p.period.injuryGames??0};
  else delete p.firstHalfWork;
  const maintenance=Math.min(.6,(c?.facility??32)*.0024+Math.min(.25,workload/10000)+
    (p.load==='rest'?.12:p.load==='normal'?.07:.02));
  const recoveryPenalty=1+Math.min(.25,injuries*.018)+Math.max(0,workload-3400)/12000+
    Math.max(0,65-p.energy)/220;
  for(let i=0;i<attributes.length;i++){
    const key=attributes[i];
    const body=physical.has(key)||key==='work'||key==='reflex';
    const over=Math.max(0,pastPeak-(body?0:3));
    const pattern=Math.floor(roll(516)*4);
    const pace=pattern===0?1.5+over*.09:pattern===1?.93:
      pattern===2?.48:over<3?.46:Math.floor(over)%3===0?2.25:.73;
    const decline=day===2?over*(body?.27:.11)*pace*(.74+roll(520+i)*.52)*
      recoveryPenalty*(1-maintenance*(targets.includes(key)?1.25:1)):0;
    p.stats[key]=roundTo(limit(before[key]+deltas[i]-decline+(annual?.bonus[key]??0),1,100),3);
    const diff=roundTo(p.stats[key]-before[key],2);
    if(Math.abs(diff)>=.01)changes.push({key,change:diff});
  }
  changes.sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
  const totals=p.seasonGrowth?.season===g.season?p.seasonGrowth.delta:Array(attributes.length).fill(0);
  for(let i=0;i<attributes.length;i++)totals[i]+=Math.round((p.stats[attributes[i]]-before[attributes[i]])*100);
  p.seasonGrowth={season:g.season,delta:totals};
  const minutes=p.period.minutes||0;
  p.period={minutes:0,games:0,grades:0,actions:{}};
  return {changes,minutes,focus:focus[0],facility:c?.facility??null,
    partner:links>=.30?partner.player.name:null,breakthrough:turning&&spent>=30,events:annual?.messages??[]};
}

export function annualEvents(g,p,targets){
  const roll=channel=>playerRoll(g.developmentSeed??g.seed,p.id,50000+g.season*64+channel);
  const bonus={},messages=[];
  const draw=roll(0);
  if(draw<.08){
    const big=draw<.01;
    for(const [index,key] of targets.entries())bonus[key]=big?4+roll(index+4)*2:2.5+roll(index+4)*2.5;
    messages.push(big?'大きな才能開花。重点練習の能力が伸びました。':'才能開花。重点練習の能力が伸びました。');
  }
  if(roll(1)<.30){
    const key=attributes[Math.floor(roll(2)*attributes.length)];
    const amount=roundTo(1.5+roll(3)*1.5,2);
    bonus[key]=(bonus[key]??0)+amount;
    messages.push(STATS[key]+'が追加で＋'+amount+'。');
  }
  if(roll(12)<.01){
    const trait=unlockSuddenTrait(p,roll(13));
    if(trait)messages.push('特殊能力「'+trait+'」を突然習得しました。');
  }
  return {bonus,messages};
}

export function settleDevelopment(g,day){
  g.developmentSeed??=g.seed;
  const partners=new Map();
  for(const c of g.clubs)for(const [id,partner] of trainingPartners(g,c))partners.set(id,partner);
  let own;
  for(const p of Object.values(g.players)){
    if(p.retired)continue;
    const c=p.club===null?null:g.clubs[p.club];
    const result=development(g,p,c,day,partners.get(p.id));
    if(p.id===g.userId)own=result;
  }
  return own;
}
