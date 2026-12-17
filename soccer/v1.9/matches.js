import {managerScore,cupLineupCredit,noteCupPerformance} from './opportunity.js?v=190';
import {naturalChemistry,chemistryScore,chemistryTier} from './chemistry.js?v=190';
import {activeAptitudes,aptitudeMultiplier,hasGrowthAptitude,matchContext,playerRoll} from './aptitudes.js?v=190';
import {traitEffect} from './traits.js?v=190';
import {trackDevelopment} from './growth.js?v=190';
import {blankStats,recordAppearance} from './records.js?v=190';
import {FORMATIONS, TACTICS, STATS} from './data.js?v=190';
import {random, integer, pick, limit, roundTo, mean, teamRoster, suitability, tacticRating, pairKey} from './world.js?v=190';

const lanes = {GK:0,CB:1,SB:1,DM:2,CM:2,AM:3,WG:3,CF:4};
export const fatigueOf = p => roundTo(limit(100-(p.energy??100),0,100));
export function matchStamina(p,c,minutes,role=p.pos,multiplier=1) {
  const pace=.35+(100-p.stats.stamina*multiplier)*.0038+(c.manager.tactic===2 ? .095 : 0)+(role==='WG'||role==='SB' ? .038 : 0);
  return limit(100-fatigueOf(p)*.72-minutes*pace*(role==='GK' ? .35 : 1),0,100);
}
export function injuryChance(fatigue,minutes=90) {
  const risk=fatigue<20?.03:fatigue<40?.05:fatigue<60?.08:fatigue<75?.13:fatigue<90?.20:.50;
  return risk*limit(minutes/90,0,1);
}

export function fatigueLoadFactor(g,p){
  const seed=g.traitSeed??g.developmentSeed??0;
  const temperament=.89+.22*playerRoll(seed,p.id,4100);
  const laterAge=28+Math.floor(playerRoll(seed,p.id,4101)*6);
  const laterRate=.013+.010*playerRoll(seed,p.id,4102);
  const age=p.age??25;
  const earlyLoad=Math.min(.08,Math.max(0,20-age)*.018);
  const laterLoad=Math.min(.20,Math.max(0,age-laterAge)*laterRate);
  return temperament*(1+earlyLoad+laterLoad);
}

export function recoveryFactor(g,p){
  const seed=g.traitSeed??g.developmentSeed??0;
  const naturalRate=.89+.22*playerRoll(seed,p.id,4110);
  const declineAge=29+Math.floor(playerRoll(seed,p.id,4111)*6);
  const declineRate=.012+.009*playerRoll(seed,p.id,4112);
  const age=p.age??25;
  const youthBonus=Math.min(.06,Math.max(0,24-age)*.007);
  const ageDecline=Math.min(.18,Math.max(0,age-declineAge)*declineRate);
  return naturalRate*(1+youthBonus-ageDecline);
}

export const matchFatigueGain=(work,minutes,factor=1)=>
  (26-limit(work,1,120)/8)*limit(minutes/90,0,120/90)*factor;

function injuryTiming(g,entry) {
  const chance=injuryChance(entry.initialFatigue);
  const sample=random(g);
  entry.injuryAt=sample<chance ? entry.from+Math.floor(90*sample/chance)+1 : Infinity;
}

function injuryLength(g) {
  const severity=random(g);
  return severity<.85?integer(g,1,3):severity<.97?integer(g,4,9):integer(g,10,19);
}
const weatherNames = ['晴れ','曇り','雨','雪'];

function partnership(g, p, other, role, otherRole) {
  const distance=Math.abs(lanes[role]-lanes[otherRole]);
  const innate=naturalChemistry(g,p,other,distance===0)*(distance<=1?1.30:.45);
  const old=g.bonds[pairKey(p.id,other.id)];
  if(!old)return innate;
  const learned=old.kind===(distance===0?'横':'縦')?Math.min(4,old.value*.48):Math.min(1.3,old.value*.16);
  return limit(innate+learned,-1.3,4);
}

export function lineupLinks(g,players){
  const links=[];
  for(let i=0;i<players.length;i++){
    for(let j=i+1;j<players.length;j++){
      const a=players[i],b=players[j],distance=Math.abs(lanes[a.role]-lanes[b.role]);
      if(distance>1)continue;
      const key=pairKey(a.p.id,b.p.id);
      const score=chemistryScore(g,a.p,b.p,distance===0,g.bonds[key]);
      const tier=chemistryTier(score);
      links.push({from:a.p.id,to:b.p.id,score,...tier});
    }
  }
  return links;
}

function expectedLink(g,p,role,teammates,replaced=null){
  let boost=1;
  for(const entry of teammates){
    if(entry===replaced)continue;
    const distance=Math.abs(lanes[role]-lanes[entry.role]);
    if(distance>1)continue;
    const bond=g.bonds[pairKey(p.id,entry.p.id)];
    boost=Math.max(boost,chemistryTier(chemistryScore(g,p,entry.p,distance===0,bond)).multiplier);
  }
  return boost;
}

function currentLinks(g,line,onField){
  if(onField.length===line.linkPlayers?.length&&onField.every((e,i)=>e===line.linkPlayers[i]))return line.linkBoosts;
  line.linkPlayers=onField;
  const boosts=new Map();
  for(const link of lineupLinks(g,onField)){
    for(const id of [link.from,link.to])boosts.set(id,Math.max(boosts.get(id)??1,link.multiplier));
  }
  line.linkBoosts=boosts;
  return boosts;
}

function appearancePressure(g,p,c){
  const plan=p.loan?null:p.contract?.playing;
  if(plan?.season!==g.season||plan.loanPause)return 0;
  const due=Math.max(0,plan.min-plan.apps-plan.injuries);
  const gamesLeft=Math.max(1,39-c.table.p);
  return due===0?0:due/gamesLeft;
}

function isTrialPosition(p,c,pos){
  return p.positionTrial?.club===c.id&&p.positionTrial.pos===pos;
}

function candidate(g,p,c,pos,selected,rotation=0,multiplier=1) {
  const policy=c.manager.policy;
  const fatigue=fatigueOf(p);
  const fatiguePenalty=fatigue*(policy===3?.30:.23)+Math.max(0,fatigue-32)*.34+
    Math.max(0,fatigue-58)*.48;
  const bond=selected.reduce((best,next)=>Math.max(best,partnership(g,p,next.p,pos,next.role)),0);
  const suitable=p.familiarity[pos]>=.50&&(pos==='GK')===(p.pos==='GK');
  const pressure=suitable?appearancePressure(g,p,c):0;
  const plan=p.loan?null:p.contract?.playing;
  const pendingSmallPromise=pressure>0&&plan.min<=5&&c.table.p>=19;
  const rotationPriority=pendingSmallPromise ?
    limit((c.table.p-18)*.65,0,pos==='GK'?13:10) : 0;
  const fulfillment=limit((pressure-.12)*24,0,14)+(c.table.p>=24?limit(pressure*16,0,14):0)+rotationPriority;
  const appeal=p.requested?.pos===pos && p.requested.until>=g.turn ? Math.max(0,p.form-5)*.55 : 0;
  const trial=isTrialPosition(p,c,pos)?9:0;
  return managerScore(p,c,pos)+(multiplier-1)*suitability(p,c,pos)+cupLineupCredit(p,c,pos)+(p.form-6)*2 -
    fatiguePenalty - (p.injured>0?140:0) + bond + appeal + fulfillment + trial
    +rotation*(Math.max(0,23-p.age)*.55-Math.min(9,(p.period?.minutes??0)/120))
    +traitEffect(p,pos==='GK'?'save':['CB','SB','DM'].includes(pos)?'defend':pos==='CF'?'finish':'create')*.65;
}

function lineStrength(roster, formation) {
  const roles=FORMATIONS[formation];
  return mean(roles.map(pos=> Math.max(...roster.filter(p=>p.injured===0).map(p=>(p.familiarity[pos]||0)*(p.energy+60)),0)));
}

export function chooseLineup(g,c,other,rotation=0,context=null) {
  const roster=teamRoster(g,c);
  const preferred=c.manager.form;
  const alt=c.manager.alternative;
  const variable=c.manager.flexibility;
  const useAlt=(variable>0 && lineStrength(roster,alt)>lineStrength(roster,preferred)+6)
    || (variable===2 && other.prestige>c.prestige+22 && g.turn%3===1);
  const formation=useAlt?alt:preferred;
  const used=new Set();
  const startersHelper=[];
  const roles=FORMATIONS[formation];
  const starters=roles.flatMap((role,index)=>{
    const pool=roster.filter(p=>!used.has(p.id)&&!p.injured);
    if(!pool.length) return [];
    const laterRoles=roles.slice(index+1);
    const available=pool.filter(p=>!laterRoles.some(pos=>pos!==role&&isTrialPosition(p,c,pos)));
    const adjacent=startersHelper.slice(-4);
    const candidates=available.length?available:pool;
    const sameCategory=candidates.filter(p=>(p.pos==='GK')===(role==='GK'));
    const rated=(sameCategory.length?sameCategory:candidates).map(p=>({p,value:candidate(g,p,c,role,adjacent,rotation,
      Math.max(aptitudeMultiplier(activeAptitudes(p,context)),expectedLink(g,p,role,adjacent)))}));
    const best=entries=>entries.reduce((top,next)=>next.value>top.value?next:top).p;
    let choice=best(rated);
    if(fatigueOf(choice)>=60){
      const rested=rated.filter(({p})=>fatigueOf(p)<=42&&
        (p.pos===role||(p.familiarity[role]??0)>=.50));
      if(rested.length)choice=best(rested);
    }
    used.add(choice.id);
    const entry={p:choice,role,from:0,to:90,goals:0,assists:0,reads:0,initialFatigue:fatigueOf(choice),stats:blankStats()};
    startersHelper.push(entry);
    return [entry];
  });
  return {formation,starters,used,roster,context};
}

function onPitch(line,minute) {
  return line.players.filter(e=>e.from<minute&&e.to>=minute);
}

function settleSub(g,line,c,minute,margin,forced=null) {
  if(line.subs.length>=3)return;
  const active=onPitch(line,minute);
  const pool=line.roster.filter(p=>!line.used.has(p.id)&&!p.injured);
  if(!pool.length)return;
  const choices=[];
  for(const out of forced?[forced]:active){
    const stamina=matchStamina(out.p,c,minute-out.from,out.role,out.multiplier);
    const fatigue=fatigueOf(out.p);
    const mustRest=(fatigue>=58&&stamina<=51)||(minute>=45&&fatigue>=45&&stamina<=36);
    if(out.role==='GK'&&!out.injury&&!(fatigue>=72&&stamina<=50))continue;
    const outAttack=lanes[out.role]>=3;
    const edge=out.stats.goals*3+out.stats.assists*2+out.stats.chances*.55;
    const tired=Math.max(0,54-stamina)*.72+fatigue*.12+Math.max(0,fatigue-38)*.22;
    const plan=margin<0&&outAttack?8:margin>0&&!outAttack&&minute>=66?5:0;
    const form=out.p.form>=6.8?3:0;
    const early=minute<53&&margin>=0&&stamina>=29&&!out.injury&&!mustRest?-11:0;
    let role=out.role;
    let best=null;
    let value=-Infinity;
    const alternate=margin<0&&minute>=58&&out.role==='DM'?'AM':
      margin>0&&minute>=69&&out.role==='AM'?'DM':null;
    for(const p of pool){
      if((out.role==='GK')!==(p.pos==='GK'))continue;
      for(const target of alternate?[out.role,alternate]:[out.role]){
        if(!(p.familiarity[target]>=.50)&&!isTrialPosition(p,c,target))continue;
        if(!out.injury&&mustRest&&fatigueOf(p)>fatigue-15)continue;
        const multiplier=Math.max(aptitudeMultiplier(activeAptitudes(p,line.context,minute,margin,true)),expectedLink(g,p,target,active,out));
        const score=candidate(g,p,c,target,active,0,multiplier)+
          traitEffect(p,'sub')*1.8+(target!==out.role?5:0)+(margin<0&&target==='CF'?p.stats.finishing*multiplier*.055:0);
        if(score<=value)continue;
        [best,role,value]=[p,target,score];
      }
    }
    if(!best&&out.injury)best=pool.find(p=>(out.role==='GK')===(p.pos==='GK'));
    if(!best)continue;
    if(!Number.isFinite(value)) value=candidate(g,best,c,role,active);
    const contrast=limit((value-candidate(g,out.p,c,out.role,active,0,out.multiplier))*.27,-7,5);
    const availablePressure=appearancePressure(g,best,c);
    const commitment=minute>=59&&margin>=0&&availablePressure>0
      ? Math.min(15,availablePressure*20+(c.table.p>=19&&best.contract.playing.min<=5?5:0)) : 0;
    const trial=minute>=53&&margin>=0&&isTrialPosition(best,c,role)?7:0;
    const score=tired+plan+contrast+early-edge-form+commitment+trial+(c.manager.policy===3?3:0)+
      (out.injury?60:mustRest?24:0);
    choices.push({out,best,role,stamina,score,plan,mustRest});
  }
  const choice=choices.sort((a,b)=>b.score-a.score)[0];
  const trigger=minute<57?20:minute<75?15:13;
  if(!choice||choice.score<trigger)return;
  const {out,best,role,stamina,plan,mustRest}=choice;
  out.to=minute;
  const why=out.injury?'負傷のため':mustRest||stamina<42||fatigueOf(out.p)>56?'疲労とスタミナ低下を考慮':
    margin<0&&plan?'反撃のため攻撃を活性化':margin>0&&plan?'リードを保つため守備を補強':'戦術とコンディションを見て交代';
  out.subReason=why;
  line.used.add(best.id);
  const replacement={p:best,role,cup:line.cup,from:minute,to:90,goals:0,assists:0,reads:0,stats:blankStats(),cameOnFor:why,initialFatigue:fatigueOf(best)};
  injuryTiming(g,replacement);
  line.players.push(replacement);
  line.subs.push({minute,out:out.p.name,in:best.name,why,club:c.id});
}

function prepareLine(g,c,other,rotation,context){
  const line=chooseLineup(g,c,other,rotation,context);
  for(const entry of line.starters) injuryTiming(g,entry);
  return {...line,players:[...line.starters],subs:[]};
}

function weighted(g, list, value) {
  if(!list.length) return null;
  const weights=list.map(x=>Math.max(.01,value(x)));
  let draw=random(g)*weights.reduce((a,b)=>a+b,0);
  for(let i=0;i<list.length;i++) {
    draw-=weights[i];
    if(draw<=0) return list[i];
  }
  return list[list.length-1];
}

function quality(entry,c,weather,big) {
  const p=entry.p;
  const climate=weather===2?p.rain:weather===3?p.snow:0;
  return suitability(p,c,entry.role)*(entry.multiplier??1)+climate*.75+(big?p.nerve*.28:0)+p.experience*.025
    -(100-p.energy)*.125+(p.form-6)*1.5-(p.injured?13:0)+(entry.from>0?traitEffect(p,'sub'):0)+(entry.cup?traitEffect(p,'cup'):0);
}

function aggression(c) {
  return [.95,1.08,1.03,.89,1.02,1.03,1.01,.98][c.manager.tactic];
}

function attack(g,line,defense,c,other,weather,big,home,minute) {
  const events=[];
  const d=mean(onPitch(defense,minute).map(e=>quality(e,other,weather,big)+traitEffect(e.p,'defend')-Math.max(0,47-matchStamina(e.p,other,minute-e.from,e.role,e.multiplier))*.15));
  const a=mean(onPitch(line,minute).map(e=>quality(e,c,weather,big)-Math.max(0,47-matchStamina(e.p,c,minute-e.from,e.role,e.multiplier))*.15));
  const balance=limit((a-d)*.027+(home ? .09 : 0),-.90,.85);
  {
    const attackers=line.players.filter(e=>e.from<minute&&e.to>=minute&&e.role!=='GK');
    const shooter=weighted(g,attackers,e=>([.1,.35,1,2.2,4.4][lanes[e.role]])*((e.p.stats.finishing*(e.multiplier??1)+traitEffect(e.p,'attack')*2)/50));
    if(!shooter) return events;
    const creator=weighted(g,attackers.filter(e=>e!==shooter),
      e=>(e.p.stats.passing*(e.multiplier??1)+traitEffect(e.p,'create')*3)*(.8+partnership(g,e.p,shooter.p,e.role,shooter.role)*.2));
    const shotMultiplier=shooter.multiplier??1;
    const finish=shooter.p.stats.finishing*shotMultiplier+traitEffect(shooter.p,'finish')-shooter.p.stats.composure*shotMultiplier*.14;
    const creatorBonus=creator ? partnership(g,creator.p,shooter.p,creator.role,shooter.role)*.009+traitEffect(creator.p,'create')*.002 : 0;
    const climate=weather===2?shooter.p.rain:weather===3?shooter.p.snow:0;
    const keeper=onPitch(defense,minute).find(e=>e.role==='GK');
    const keeping=keeper ? (keeper.p.stats.reflex*.65+keeper.p.stats.handling*.35)*(keeper.multiplier??1)+traitEffect(keeper.p,'save') : 23;
    const tired=Math.max(0,49-matchStamina(shooter.p,c,minute-shooter.from,shooter.role,shotMultiplier));
    const chance=limit(.185 + balance*.12+(finish-49)*.0033-(keeping-61)*.0028+creatorBonus+climate*.0024-tired*.0016,.035,.43);
    const attempt=random(g);
    shooter.stats.shots++;
    const onTarget=attempt<Math.min(.84,chance+.24+finish*.001);
    if(onTarget){
      shooter.stats.target++;
      if(keeper){
        keeper.stats.faced++;
        if(attempt>=chance) keeper.stats.saves++;
      }
    }
    if(creator){creator.stats.chances++;creator.stats.passes++;creator.stats.complete++;}
    if(attempt<chance){
      shooter.goals++;
      if(creator) creator.assists++;
      events.push({minute,name:shooter.p.name,assist:creator?.p.name??null,club:c.id,kind:'goal'});
    }
    shooter.reads++;
    if(creator) creator.reads++;
  }
  return events;
}

export function updateBonds(g, line) {
  const players=line.players??line.starters;
  for(let i=0;i<players.length;i++){
    for(let j=i+1;j<players.length;j++){
      const a=players[i],b=players[j];
      const overlap=Math.min(a.to??90,b.to??90)-Math.max(a.from??0,b.from??0);
      if(overlap<=0)continue;
      const aLevel=lanes[a.role],bLevel=lanes[b.role];
      if(Math.abs(aLevel-bLevel)>1) continue;
      const key=pairKey(a.p.id,b.p.id);
      const entry=g.bonds[key]??{value:0,turn:g.turn,kind:aLevel===bLevel?'横':'縦'};
      const original=entry.value;
      const complement=Math.abs(a.p.stats.passing-b.p.stats.passing)*.024+
        Math.abs(a.p.stats.reading-b.p.stats.reading)*.018;
      const sameVenture=a.role==='CB'&&b.role==='CB'&&a.p.style===4&&b.p.style===4;
      const innate=naturalChemistry(g,a.p,b.p,aLevel===bLevel);
      const rate=sameVenture?.025:.052+complement*.065;
      const gain=rate*(1+.60*innate)*Math.min(1.2,overlap/90);
      entry.value=roundTo(limit(entry.value+gain,0,9),3);
      entry.turn=g.turn;
      if(entry.value!==original) g.bonds[key]=entry;
    }
  }
}

function playOpenField(g,line){
  for(const e of line.players){
    const available=(e.to-e.from)/90;
    const p=e.p;
    const multiplier=1+(e.bonusMinutes??0)/Math.max(1,e.to-e.from);
    const exchanges=Math.round(available*(lanes[e.role]===2?45:e.role==='GK'?15:29)*(.65+random(g)*.7));
    for(let i=0;i<exchanges;i++){
      e.stats.passes++;
      if(random(g)<limit(.46+p.stats.passing*multiplier*.0043,.52,.92)) e.stats.complete++;
    }
    const actions=Math.round(available*(lanes[e.role]<=2&&e.role!=='GK'?8:3)*(.62+random(g)*.8));
    for(let i=0;i<actions;i++){
      const r=random(g);
      if(r<p.stats.tackle*multiplier*.0034)e.stats.tackles++;
      else if(r<.24+p.stats.reading*multiplier*.0044)e.stats.interceptions++;
      else if(lanes[e.role]===1&&r<.85)e.stats.clearances++;
    }
  }
}

function sharedMatchChemistry(g,entries,player){
  const minutes=player.to-player.from;
  if(minutes<=0)return 0;
  let best=0,second=0;
  for(const teammate of entries){
    if(teammate===player||Math.abs(lanes[teammate.role]-lanes[player.role])>1)continue;
    const overlap=Math.min(player.to,teammate.to)-Math.max(player.from,teammate.from);
    if(overlap<=0)continue;
    const coordinated=partnership(g,player.p,teammate.p,player.role,teammate.role);
    const value=coordinated*overlap/(4*minutes);
    if(value>best){second=best;best=value;}
    else if(value>second)second=value;
  }
  return .72*best+.28*second;
}

function updateParticipants(g,line,c,won,drew,weather,big,kind,conceded,rival) {
  const opponentGap=rival.prestige-c.prestige;
  const listed=new Map(line.players.map(e=>[e.p.id,e]));
  const performances={};
  for(const p of line.roster) {
    const injuredBefore=p.injured;
    if(injuredBefore>0) p.injured--;
    const promise=p.loan?null:p.contract?.playing;
    if(kind!==2&&promise?.season===g.season&&injuredBefore>0) promise.injuries++;
    const e=listed.get(p.id);
    let mark={fatigue:fatigueOf(p),minutes:0,start:false,rating:null,goals:0,assists:0,reason:'今節はローテーションでベンチ。'};
    if(!e){
      mark.reason=injuredBefore>0?'回復を優先して欠場。':p.energy<74?'連戦の疲れを考え、今節は休養。':
        !FORM_SLOT(line.formation,p.pos)?'この布陣では本職の枠が少ない。':'戦術との相性や直近の出来を踏まえ、別の選手を起用。';
    } else {
      const minutes=e.to-e.from;
      const impact=(won ? .32 : drew ? .08 : -.22)+e.goals*.59+e.assists*.36+
        e.stats.saves*.135+e.stats.chances*.11+e.stats.tackles*.059+e.stats.interceptions*.057+
        (e.role==='GK'?-.12*conceded:0);
      const weatherFit=weather===2?p.rain:weather===3?p.snow:0;
      const jitter=(random(g)-.51)*1.22;
      const multiplier=1+(e.bonusMinutes??0)/Math.max(1,minutes);
      e.multiplier=multiplier;
      const rating=roundTo(limit(6.04+impact+jitter+(quality(e,c,weather,big)-65)*.012,4.2,10));
      Object.assign(e.stats,{apps:1,starts:+(e.from===0),minutes,goals:e.goals,assists:e.assists,
        clean:+(e.role==='GK'&&conceded===0&&minutes>=90)});
      mark={minutes,start:e.from===0,rating:minutes>=8?rating:null,aptitudes:e.triggered?[...e.triggered]:[],peakMultiplier:e.peakMultiplier??1,peakLink:e.peakLink??1,goals:e.goals,assists:e.assists,position:e.role,stats:e.stats,
        reason:e.from>0?e.from+'分から投入。'+e.cameOnFor+'。'+(e.to<90?e.to+'分に交代。'+e.subReason+'。':''):
          e.to<90?e.to+'分に交代。'+e.subReason+'。':
          tacticRating(p,c,e.role)>68?'得意なプレーが今節の戦術に合い、先発。':'コンディションと役割を踏まえて先発。',
        entered:e.from,left:e.to,stamina:roundTo(matchStamina(p,c,minutes,e.role,multiplier)),fatigueBefore:fatigueOf(p)};
      if(weatherFit>=7 && rating>=6.8) mark.weatherBonus=weatherNames[weather]+'でも持ち味を発揮した。';
      if(minutes>=8)p.form=roundTo(p.form*.78+rating*.22,2);
      const load=matchFatigueGain(p.stats.work*multiplier,minutes,fatigueLoadFactor(g,p));
      const reduction=traitEffect(p,'energy')*minutes/90;
      p.energy=roundTo(limit(p.energy-Math.max(0,load-reduction),0,100),3);
      mark.fatigue=fatigueOf(p);
      if(e.injury){
        p.injured=Math.max(1,e.injury-(p.recoveryUntil>=g.turn?1:0));
        mark.injury='負傷で'+p.injured+'試合離脱。';
      }
      if(kind!==2&&promise?.season===g.season&&minutes>=15) promise.apps++;
      p.experience=roundTo(limit(p.experience+minutes/90*(big?1.34:1)*.21,0,100),2);
      if(isTrialPosition(p,c,e.role)&&minutes>0){
        p.positionTrial.games++;
        p.positionTrial.minutes+=minutes;
      }
      p.familiarity[e.role]=roundTo(limit((p.familiarity[e.role]||.12)+minutes*.00029,0,1),3);
      if(p.contract){
        const clause=p.contract.clauses??{};
        p.periodBonus=(p.periodBonus||0)+(e.from===0?p.contract.startBonus||0:0)+(clause.appearance||0)+
          (clause.goal||0)*e.goals+(clause.assist||0)*e.assists+
          (['GK','CB','SB'].includes(e.role)&&minutes>=60&&conceded===0?clause.clean||0:0);
        if(kind===0&&!p.loan)p.contract.seasonMinutes=(p.contract.seasonMinutes||0)+minutes;
      }
      p.totals.played++; if(e.from===0) p.totals.starts++;
      p.totals.minutes+=minutes;p.totals.goals+=e.goals;p.totals.assists+=e.assists;
      p.period.minutes+=minutes;p.period.games++;
      if(minutes>=8){p.period.rated=(p.period.rated??0)+1;p.period.grades+=rating;}
      p.period.aptitudeMinutes=(p.period.aptitudeMinutes??0)+(e.growthMinutes??0);
      trackDevelopment(p,e,minutes,{kind,opponentGap,division:c.div,opponentDivision:rival.div,rating:mark.rating,
        chemistry:sharedMatchChemistry(g,line.players,e)});
      if(kind===1&&noteCupPerformance(g,p,c,mark,opponentGap))mark.cupAppeal=true;
      recordAppearance(g,p,c,kind,mark);
    }
    if(injuredBefore>0)p.period.injuryGames=(p.period.injuryGames??0)+1;
    (p.recentSelection??=[]).push(mark.start?2:mark.minutes?1:0);
    if(p.recentSelection.length>3)p.recentSelection.shift();
    if(p.aptitudeClub?.id===c.id)p.aptitudeClub.games++;
    else p.aptitudeClub={id:c.id,season:g.season,games:1};
    p.last=mark;
    performances[p.id]=mark;
  }
  updateBonds(g,line);
  return performances;
}

function FORM_SLOT(formation,pos) { return FORMATIONS[formation].includes(pos); }

function recordTable(home,away,h,a){
  home.table.p++;away.table.p++;
  home.table.gf+=h;home.table.ga+=a;away.table.gf+=a;away.table.ga+=h;
  for(const [club,scored,against,venue] of [[home,h,a,'home'],[away,a,h,'away']]){
    const t=club.table;
    t.clean=(t.clean||0)+ +(against===0);
    t[venue]=(t[venue]||0)+(scored>against?3:scored===against?1:0);
    t.streakWin=scored>against?(t.streakWin||0)+1:0;
    t.streakUnbeaten=scored>=against?(t.streakUnbeaten||0)+1:0;
    t.bestWin=Math.max(t.bestWin||0,t.streakWin);
    t.bestUnbeaten=Math.max(t.bestUnbeaten||0,t.streakUnbeaten);
  }
  if(h===a){ home.table.d++;away.table.d++;home.table.pts++;away.table.pts++; }
  else{
    const win=h>a?home:away,loss=h>a?away:home;
    win.table.w++;loss.table.l++;win.table.pts+=3;
  }
}

export function simulateMatch(g,pair,kind,cupRound=null,standings=null) {
  const home=g.clubs[pair[0]],away=g.clubs[pair[1]];
  const derby=home.region===away.region || Math.abs(home.region-away.region)===1;
  const cup=kind!=='league', big=cup||derby;
  const roll=random(g);
  const weather=roll<.06?3:roll<.29?2:roll<.53?1:0;
  const rotation=(c,other)=>cupRound&&!cupRound.final
    ? limit((cupRound.division?.8:.5)+(other.div-c.div)*.17+(c.manager.policy===0?.23:0),.18,1.4):0;
  const prepare=(c,other)=>prepareLine(g,c,other,rotation(c,other),
    matchContext(g,c,other,kind,standings,teamRoster(g,c),cupRound?.final));
  const h=prepare(home,away),a=prepare(away,home);
  for(const line of [h,a]){
    line.kickoffLinks=lineupLinks(g,line.starters);
    line.cup=kind==='cup';
    for(const entry of line.starters)entry.cup=line.cup;
  }
  const hEvents=[],aEvents=[],timeline=[];
  function applyAptitudes(minute){
    for(const [line,margin] of [[h,hEvents.length-aEvents.length],[a,aEvents.length-hEvents.length]]){
      const onField=onPitch(line,minute);
      const boosts=currentLinks(g,line,onField);
      for(const entry of onField){
        const active=activeAptitudes(entry.p,line.context,minute,margin,entry.from>0);
        const link=boosts.get(entry.p.id)??1;
        entry.multiplier=Math.max(link,aptitudeMultiplier(active));
        entry.bonusMinutes=(entry.bonusMinutes??0)+entry.multiplier-1;
        entry.peakMultiplier=Math.max(entry.peakMultiplier??1,entry.multiplier);
        entry.peakLink=Math.max(entry.peakLink??1,link);
        if(!active.length)continue;
        const triggered=entry.triggered??=new Set();
        for(const id of active)triggered.add(id);
        if(hasGrowthAptitude(active))entry.growthMinutes=(entry.growthMinutes??0)+1;
      }
    }
  }
  for(const [side,c,line] of [[0,home,h],[1,away,a]]){
    const attempts=limit(Math.round((6.7+integer(g,-3,3))*aggression(c)*line.starters.length/11),1,14);
    for(let i=0;i<attempts;i++)timeline.push({minute:integer(g,3,90),side,kind:'attack'});
    for(const base of [43,51,59,66,73,80,86]){
      timeline.push({minute:base+integer(g,-3,3),side,kind:'coach'});
    }
  }
  timeline.sort((x,y)=>x.minute-y.minute || Number(y.kind==='attack')-Number(x.kind==='attack'));
  let index=0;
  const relevantMinutes=new Set(timeline.map(e=>e.minute));
  for(let minute=1;minute<=90;minute++){
    applyAptitudes(minute);
    if(!relevantMinutes.has(minute)&&!h.players.some(e=>e.injuryAt===minute)&&!a.players.some(e=>e.injuryAt===minute))continue;
    for(const [line,c,margin] of [[h,home,hEvents.length-aEvents.length],[a,away,aEvents.length-hEvents.length]]){
      for(const injured of onPitch(line,minute).filter(entry=>entry.injuryAt===minute)){
        injured.injury=injuryLength(g);
        if(minute<90)settleSub(g,line,c,minute,margin,injured);
        injured.to=minute;
        injured.subReason='負傷のため';
      }
    }
    while(timeline[index]?.minute===minute){
    const {side,kind:eventKind}=timeline[index++];
    const [line,defense,c,rival,goals,opposition]=side===0?[h,a,home,away,hEvents,aEvents]:[a,h,away,home,aEvents,hEvents];
    if(eventKind==='coach')settleSub(g,line,c,minute,goals.length-opposition.length);
    else goals.push(...attack(g,line,defense,c,rival,weather,big,side===0,minute));
    }
  }
  const extraTime=!!cupRound&&hEvents.length===aEvents.length;
  if(extraTime){
    for(const line of [h,a]){
      for(const entry of line.players)if(entry.to===90&&!entry.injury)entry.to=120;
    }
    const extraAttacks=[[h,a,home,away,hEvents,true],[a,h,away,home,aEvents,false]]
      .flatMap(side=>Array.from({length:integer(g,1,3)},()=>({side,minute:integer(g,91,120)})))
      .sort((a,b)=>a.minute-b.minute);
    for(let minute=91;minute<=120;minute++){
      applyAptitudes(minute);
      for(const line of [h,a])for(const entry of onPitch(line,minute)){
        if(entry.injuryAt!==minute)continue;
        entry.injury=injuryLength(g);
        entry.to=minute;
        entry.subReason='負傷のため';
      }
      for(const event of extraAttacks.filter(event=>event.minute===minute)){
        const [line,defense,c,rival,goals,isHome]=event.side;
        goals.push(...attack(g,line,defense,c,rival,weather,big,isHome,minute));
      }
    }
  }
  const hg=hEvents.length,ag=aEvents.length;
  const tied=hg===ag;
  let winner=tied?null:hg>ag?home.id:away.id;
  let penalties=null;
  if(tied && cup) {
    const penaltySkill=line=>mean(line.players.filter(e=>e.to===(extraTime?120:90)).map(e=>e.p.stats.composure*(e.multiplier??1)));
    const win=limit(.5+(penaltySkill(h)-penaltySkill(a))*.009,.30,.70);
    winner=random(g)<win?home.id:away.id;
    const lower=integer(g,2,4);
    penalties=winner===home.id?[lower+1,lower]:[lower,lower+1];
  }
  if(!cup) recordTable(home,away,hg,ag);
  playOpenField(g,h);playOpenField(g,a);
  const category=kind==='league'?0:kind==='cup'?1:2;
  const performances={
    ...updateParticipants(g,h,home,winner===home.id,tied&&winner===null,weather,big,category,ag,away),
    ...updateParticipants(g,a,away,winner===away.id,tied&&winner===null,weather,big,category,hg,home)
  };
  const entries=Object.entries(performances).filter(([,p])=>p.rating!=null);
  const highlights=entries.sort((a,b)=>b[1].rating-a[1].rating).slice(0,3)
    .map(([id,mark])=>({id,name:g.players[id].name,rating:mark.rating,stats:mark.stats}));
  const scorers=[...hEvents,...aEvents].sort((x,y)=>x.minute-y.minute);
  const winnerName=winner===null?'':g.clubs[winner].name;
  const last=scorers.at(-1);
  const short=penalties?(extraTime?'延長戦でも決着せず、PK戦へ。':'90分で決着せず、PK戦へ。'):
    extraTime?winnerName+' が延長戦を制した。':
    hg===0&&ag===0?'両チームともゴールを割れず、無得点で終了した。':
    hg===ag?'両チームが得点を重ねたが、勝ち越し点は生まれなかった。':
    scorers[0]?.club!==winner?'先に失点した '+winnerName+' が逆転した。':
    Math.abs(hg-ag)>=3?winnerName+' が攻撃で上回り、得点差を広げた。':
    Math.abs(hg-ag)===1&&last?.minute>=75?winnerName+' が '+last.minute+'分のゴールで接戦を制した。':
    Math.abs(hg-ag)===1?'1点差の接戦を '+winnerName+' が制した。':
    winnerName+' が2点差で勝利した。';
  return {home:home.id,away:away.id,hg,ag,winner,penalties,extraTime,weather:weatherNames[weather],derby,short,highlights,
    formations:[h.formation,a.formation], goals:scorers,performances,
    substitutions:[...h.subs,...a.subs].sort((x,y)=>x.minute-y.minute),
    lineups:[[home,h],[away,a]].map(([c,line])=>({club:c.id,form:line.formation,links:line.kickoffLinks,
      line:line.starters.map(e=>({id:e.p.id,name:e.p.name,role:e.role,fatigue:e.initialFatigue})),
      squad:line.roster.map(p=>({id:p.id,name:p.name,role:performances[p.id].position??p.pos}))}))};
}

export function recoverTick(g,amount=14) {
  for(const p of Object.values(g.players)) {
    if(!p.retired)p.energy=roundTo(limit(p.energy+amount*recoveryFactor(g,p),0,100),3);
  }
}
