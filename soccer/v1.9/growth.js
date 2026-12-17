import {naturalChemistry} from './chemistry.js?v=190';
import {playerRoll} from './aptitudes.js?v=190';
import {unlockSuddenTrait} from './traits.js?v=190';
import {GROWTH,PROFILE,STATS,TRAINING} from './data.js?v=190';
import {limit,random,roundTo,teamRoster,pairKey} from './world.js?v=190';

const attributes=Object.keys(STATS);
const divisionBonus=[0,.12,.08,.04,0];
const actionRates={goals:.36,assists:.32,saves:2.4,faced:3.5,complete:26,clean:.35,
  clearances:2,tackles:2,interceptions:2,chances:1.4,shots:2,target:.9};
const physical=new Set(['speed','acceleration','agility','stamina','jump','strength']);
const roleActions={
  GK:{reflex:'saves',handling:'saves',kick:'complete',focus:'clean'},
  CB:{marking:'clearances',tackle:'tackles',heading:'clearances',reading:'interceptions'},
  SB:{crossing:'chances',stamina:'minutes',tackle:'tackles',reading:'interceptions'},
  DM:{reading:'interceptions',marking:'clearances',passing:'complete',tackle:'tackles'},
  CM:{passing:'complete',vision:['chances','assists'],decisions:'complete',work:'minutes'},
  AM:{vision:'chances',passing:'complete',movement:'shots',composure:'target'},
  WG:{dribble:'chances',crossing:'chances',movement:'shots',acceleration:'minutes'},
  CF:{finishing:['target','goals'],movement:'shots',composure:'goals',touch:'complete',passing:['chances','assists']}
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

export function trackDevelopment(p,entry,minutes,{kind=0,opponentGap=0,division=4,opponentDivision=division,rating=null,chemistry=0}={}){
  if(minutes<=0)return;
  const period=p.period;
  if(!period.matchLearning){
    const previousMinutes=Math.max(0,period.minutes-minutes);
    const previousRated=Math.max(0,(period.rated??0)-(rating==null?0:1));
    const previousGrade=previousRated?((period.grades??0)-(rating??0))/previousRated:6.3;
    period.matchLearning={minutes:previousMinutes,performance:previousMinutes*(previousGrade-6.3)};
  }
  const challenge=limit(1+opponentGap*.004,.88,1.16);
  const competition=[1,.97,1.12][kind]??1;
  const weight=minutes*challenge*competition;
  const clubBonus=divisionBonus[division]??0;
  const levelBonus=kind===1?(clubBonus+(divisionBonus[opponentDivision]??0))/2:clubBonus;
  period.matchLearning.minutes+=weight;
  period.matchLearning.divisionBonus=(period.matchLearning.divisionBonus??0)+weight*levelBonus;
  period.matchLearning.chemistry=(period.matchLearning.chemistry??0)+chemistry*minutes;
  if(rating!=null)period.matchLearning.performance+=weight*(rating-6.3);
  const events=p.period.rolePlay??={};
  const own=events[entry.role]??={minutes:0};
  own.minutes+=minutes;
  for(const event of Object.keys(actionRates)){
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
      const affinity=naturalChemistry(g,a,b,a.pos===b.pos);
      const natural=affinity*((complements||a.pos===b.pos) ? .56 : .26);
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
      const actions=Array.isArray(event)?event:[event];
      const quality=actions.reduce((sum,type)=>sum+(type==='minutes'?1:
        (row[type]??0)/Math.max(.01,actionRates[type]*(row.minutes+180)/90)),0)/actions.length;
      weights[key]=(weights[key]||0)+row.minutes/total*limit(quality,0,2.1)*1.16;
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

function individualGrowthProfile(type,roll){
  const [label,typicalPeak,typicalWidth]=type;
  const peakStart=typicalPeak+(roll(570)-.5)*6;
  const plateau=label.includes('長期')?2.7:label.includes('超早熟')?1.1:1.9;
  const peakEnd=peakStart+plateau*(.42+roll(571)*1.86);
  return {
    label,peakStart,peakEnd,
    risingWidth:typicalWidth*(.70+roll(572)*.60),
    fallingWidth:typicalWidth*(.65+roll(573)*.70),
    pace:.76+roll(574)*.48,
    matchResponse:.74+roll(581)*.52,
    secondPeak:peakStart+5.2+roll(575)*3.4
  };
}

function ageCurve(age,profile){
  const distance=age<profile.peakStart?(profile.peakStart-age)/profile.risingWidth:
    Math.max(0,age-profile.peakEnd)/profile.fallingWidth;
  const curve=.18+.82*Math.exp(-distance*distance*.43);
  if(profile.label!=='二段成長型')return curve;
  const secondDistance=(age-profile.secondPeak)/(profile.risingWidth*.75);
  return Math.max(curve,.75*Math.exp(-secondDistance*secondDistance*.43));
}

function skillGrowthWeight(index,age,season,day,profile,roll){
  const identity=2100+index*4;
  const peak=profile.peakStart+(roll(identity)-.5)*8;
  const width=2.3+roll(identity+1)*3.4;
  const distance=(age-peak)/width;
  const phase=.74+(.38+roll(identity+2)*.26)*Math.exp(-distance*distance*.5);
  const year=150000+season*256+index*4;
  const seasonal=.76+roll(year)*.48;
  const half=.88+roll(year+day)*.24;
  return phase*seasonal*half;
}

function matchGrowth(p,profile,curve){
  const period=p.period;
  const minutes=period.matchLearning?.minutes??period.minutes??0;
  const rated=period.rated??period.games??0;
  const grade=rated?(period.grades??0)/rated:6.3;
  const performance=period.matchLearning?.performance??minutes*(grade-6.3);
  const volume=Math.min(1.55,Math.log1p(minutes/520)/Math.log1p(1300/520));
  const quality=limit(performance/(minutes+260),-1.1,1.45);
  const age=limit(1.66-(p.age-16)*.054,.72,1.66);
  const matchStyle=profile.label==='実戦成長型'?1.18:1;
  const divisionFactor=1+(period.matchLearning?.divisionBonus??0)/Math.max(1,minutes);
  const exposure=volume*matchStyle*limit(1+quality*.26,.73,1.38)*divisionFactor;
  return {exposure,credit:6.2*exposure*age*profile.matchResponse*(.56+.44*curve)*
    (1+.16*limit((period.matchLearning?.chemistry??0)/Math.max(1,period.minutes??0),0,1))};
}

function matchMaintenance(g,p,roll){
  const earlier=p.firstHalfWork?.season===g.season?p.firstHalfWork:null;
  const workload=(p.period.minutes??0)+(earlier?.minutes??0);
  const injuries=(p.period.injuryGames??0)+(earlier?.injuries??0);
  const chemistry=(p.period.matchLearning?.chemistry??0)+(earlier?.chemistry??0);
  const connection=limit(chemistry/Math.max(1,workload),0,1);
  const regularity=1-Math.exp(-workload/1440);
  const ageFit=limit(1-Math.abs(p.age-29)*.08,0,1);
  const recovery=1-Math.min(.42,injuries*.026+Math.max(0,workload-3900)/6000+
    Math.max(0,58-p.energy)/240);
  const experiencedPeak=regularity*ageFit*(.58+.42*connection)*recovery;
  return {workload,injuries,connection,regularity,
    extension:experiencedPeak*(2.2+roll(576)*1.5)};
}

function development(g,p,c,day,partner){
  const {record,roll}=trajectory(g,p);
  const profile=individualGrowthProfile(GROWTH[p.growth],roll);
  const activity=matchMaintenance(g,p,roll);
  const {label,peakStart}=profile;
  const peakEnd=profile.peakEnd+activity.extension;
  const curve=ageCurve(p.age,{...profile,peakEnd});
  const wave=label==='波型'? .52+random(g)*.94 : .82+roll(40+g.season*2+day)*.36;
  const focus=TRAINING[p.training]??TRAINING.balanced;
  const playing=limit((p.period.minutes||0)/1300,0,1.5);
  const match=matchGrowth(p,profile,curve);
  const practice=p.load==='intense'?1.12:p.load==='rest' ? .87 : 1;
  const facility=(c?.facility??32)/100;
  const readiness=limit(.77+p.energy/440,.80,1);
  const links=partner?.gain||0;
  const potential=p.talent||.65;
  const careerCap=55+potential*44+roll(4)*42;
  const available=Math.max(0,careerCap-record.spent);
  const adaptation=Math.min(1.45,(p.period.aptitudeMinutes??0)/900);
  const trainingCredit=(3.5+3.2*practice*facility+1.15*links+adaptation)*curve;
  const potentialCredit=(trainingCredit+match.credit)*profile.pace*(.58+potential*.46)*readiness*wave*1.06;
  const delayedTalent=roll(6)<.08;
  const quietEarly=(roll(5)<.17||delayedTalent)&&p.age<Math.round(peakStart+1);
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
    const timing=skillGrowthWeight(i,p.age,g.season,day,profile,roll);
    return (.12+focused+practiced+(role[key]||0)*Math.min(1.85,match.exposure*1.25)+.42*taught+(key===p.learning ? .34 : 0))*
      aptitude*applied*timing*(.70+roll(i+200)*.60)*limit((100-p.stats[key])/46,.045,1.12);
  });
  const draw=Math.min(available,potentialCredit*pause);
  record.bank=roundTo(limit(record.bank+Math.max(0,potentialCredit-draw),0,70),3);
  // Sudden development uses accumulated headroom and the same career budget.
  const turningAge=Math.round(peakEnd);
  const breakoutBudget=Math.min(record.bank+draw,available,70);
  const burstWidth=limit(Math.floor(breakoutBudget/3.05),14,21);
  const burstGroup=ceiling.map((cap,i)=>({cap,i})).filter(x=>x.cap>=3&&p.stats[attributes[x.i]]<82)
    .sort((a,b)=> (roll(b.i+260)+weights[b.i]*.13)-(roll(a.i+260)+weights[a.i]*.13)).slice(0,burstWidth);
  const turning=delayedTalent&&p.age>=turningAge-2&&p.age<=turningAge+3&&
    record.lastBreak===null&&record.bank>=43&&available>=51&&
    match.exposure>=.85&&facility+links*.35>=.54&&burstGroup.length>=14&&random(g)<.21;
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
  if(applied&&!turning){
    const index=attributes.indexOf(applied);
    const remaining=Math.max(0,available-deltas.reduce((sum,value)=>sum+value,0));
    deltas[index]+=Math.min(1,remaining,Math.max(0,ceiling[index]-deltas[index]));
  }
  const spent=deltas.reduce((sum,x)=>sum+x,0);
  record.spent=roundTo(record.spent+spent,3);
  record.bank=roundTo(Math.max(0,record.bank-Math.max(0,spent-draw)),3);
  if(turning&&spent>=30)record.lastBreak=g.season;
  const changes=[];
  const annual=day===2?annualEvents(g,p,targets):null;
  const pastPeak=p.age-peakEnd;
  const {workload,injuries,regularity,connection}=activity;
  if(day===1)p.firstHalfWork={season:g.season,minutes:p.period.minutes??0,
    injuries:p.period.injuryGames??0,chemistry:p.period.matchLearning?.chemistry??0};
  else delete p.firstHalfWork;
  const maintenance=Math.min(.67,(c?.facility??32)*.0024+regularity*(.23+.12*connection)+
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
  const matchFocus=Object.entries(role).filter(([key,weight])=>weight>=.65&&changes.some(change=>change.key===key&&change.change>0))
    .sort((a,b)=>b[1]-a[1]).slice(0,3).map(([key])=>STATS[key]);
  return {changes,minutes,matchFocus,peakMaintenance:activity.extension>=.55&&p.age>=profile.peakStart,focus:focus[0],facility:c?.facility??null,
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
