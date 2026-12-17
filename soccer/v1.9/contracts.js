import {MIN_SALARY,limit,formatMoney,positionRating} from './world.js?v=190';
import {FIELDS} from './records.js?v=190';

const wageCaps=[12000,6500,3400,1900];

export function recentSeason(g,p){
  const grouped=Object.values(g.ledger?.[g.season]?.[p.id]??{});
  const prior=grouped.reduce((n,row)=>n+(row[2]||0),0)<900;
  const samples=[...grouped.map(row=>[row,1]),
    ...(prior?Object.values(g.ledger?.[g.season-1]?.[p.id]??{}).map(row=>[row,.55]):[])];
  const keys=[...Object.keys(FIELDS),'rated','points'];
  const totals=Object.fromEntries(keys.map((k,i)=>[k,samples.reduce((n,[v,w])=>n+(v[i]||0)*w,0)]));
  return {...totals,average:totals.rated>=3?totals.points/totals.rated/10:6.1};
}

export function updateMarketValues(g){
  const cohorts=new Map();
  for(const p of Object.values(g.players)){
    if(p.retired)continue;
    const stats=recentSeason(g,p);
    const own=g.clubs[p.club];
    const key=(own?.div??4)+':'+p.pos;
    const roleImpact=p.pos==='GK'?stats.saves*.06+stats.clean*.22:
      ['CB','DM','SB'].includes(p.pos)?stats.tackles*.028+stats.interceptions*.034+stats.clearances*.015+stats.assists*.16:
      stats.goals*.46+stats.assists*.34+stats.chances*.02;
    const score=stats.average+roleImpact*90/Math.max(1,stats.minutes);
    const cohort=cohorts.get(key)??[];
    cohort.push({p,stats,score});
    cohorts.set(key,cohort);
  }
  for(const cohort of cohorts.values()){
    const samples=cohort.filter(x=>x.stats.minutes>=450).sort((a,b)=>b.score-a.score);
    const factors=[[0,1.9],[.10,1.41],[.33,1.10],[.75,.90],[1,.75]];
    for(const row of cohort)row.p.valuePerformance=1;
    for(const [rank,row] of samples.entries()){
      const fraction=(rank+.5)/samples.length;
      const edge=factors.findIndex(([threshold])=>threshold>=fraction);
      const [from,maximum]=factors[edge-1], [until,minimum]=factors[edge];
      const performance=maximum+(minimum-maximum)*(fraction-from)/(until-from);
      const reliability=limit(row.stats.minutes/1250,0,1);
      row.p.valuePerformance=1+(performance-1)*reliability;
    }
  }
}

export function performanceWage(g,p,club,base,role,{renewing=false,quality=positionRating(p)}={}){
  const stats=recentSeason(g,p);
  const use=limit(stats.minutes/2250,0,1);
  const reliability=limit(stats.minutes/950,0,1);
  const impact=p.pos==='GK'? stats.saves*.005+stats.clean*.018:
    p.pos==='CB'||p.pos==='SB'||p.pos==='DM'?stats.interceptions*.004+stats.tackles*.004+stats.assists*.046:
    stats.goals*.035+stats.assists*.027+stats.chances*.0025;
  const rating=limit((stats.average-6.15)*.17,-.035,.30)*reliability;
  const contribution=limit(use*.19+impact+rating,0,.65);
  const destination=club.nextDiv??club.div;
  const promoted=destination<club.div;
  const stableRole=['スター','主力候補','先発争い','ローテーション'].includes(role);
  const cap=wageCaps[destination-1];
  const elite=destination===1&&quality>=72&&p.totals.played>=32 ?
    Math.min(.96,(quality-72)*.068+Math.max(0,stats.average-6.1)*.17) : 0;
  const increase=stats.average>=7.3?.25:stats.average>=6.9?.17:stats.average>=6?.075:0;
  const floor=renewing&&stableRole&&stats.minutes>=450&&destination<=club.div ? (p.contract?.salary||0)*(1+increase) : 0;
  const salary=limit(Math.round(Math.max(floor,base*(1+contribution+elite))/10)*10,MIN_SALARY,cap);
  const why=[];
  if(promoted)why.push('昇格後の部を基準に査定');
  if(use>=.52)why.push('先発・出場時間を評価');
  if(impact>=.16)why.push(p.pos==='GK'?'セーブと無失点を評価':p.pos==='CB'||p.pos==='SB'||p.pos==='DM'?'守備での貢献を評価':'得点やチャンス創出を評価');
  if(rating>=.07)why.push('シーズンの評価点を考慮');
  if(elite>=.22)why.push('上位部の主力として査定');
  return {salary,why:why.join('・')||'能力と予定される役割を基準に査定'};
}

export function offerExtras(offer){
  const c=offer.clauses??{};
  return {
    signing:c.signing||0,
    annual:(offer.startBonus||0)*23+(c.appearance||0)*24+(c.goal||0)*8+(c.assist||0)*7+
      (c.clean||0)*9+(c.promotionBonus||0)*.31+(c.loyalty||0)*.18
  };
}

export function contractLabels(offer){
  const c=offer.clauses??{};
  const entries=[
    ['契約金',c.signing],['先発給',offer.startBonus],['出場給',c.appearance],
    ['得点給',c.goal],['アシスト給',c.assist],['無失点給',c.clean],
    ['昇格ボーナス',c.promotionBonus],['契約満了時ボーナス',c.loyalty],['契約解除金',c.release]
  ].filter(([,amount])=>amount).map(([label,amount])=>[label,formatMoney(amount)]);
  if(offer.appearance?.min>0){
    const {min,annual}=offer.appearance;
    entries.push(['最低出場数',(min===annual?annual+'試合':'今季残り'+min+'試合 ／ 通年'+annual+'試合')+'（リーグ・カップ）']);
  }
  if(offer.playing?.min>0)entries.push(['最低出場数',offer.playing.apps+' / '+Math.max(0,offer.playing.min-offer.playing.injuries)+'試合']);
  if(offer.freeTransfer)entries.push(['出場条項','移籍金なしで移籍可能']);
  if(c.promotionRaise)entries.push(['昇格時の年俸','＋'+Math.round(c.promotionRaise*100)+'%']);
  if(c.relegationRelease)entries.push(['降格時解除金',formatMoney(c.relegationRelease)]);
  if(c.loanRequest)entries.push(['出場不足時','レンタル希望を正式提出できる']);
  if(c.extension)entries.push(['契約延長','シーズン出場時間により自動延長']);
  return entries;
}

const value=(base,portion,min=1)=>Math.max(min,Math.round(base*portion));
export const CONTRACT_REQUESTS={
  salary:{label:'固定年俸を10%上げる',set:o=>{o.salary=Math.min(12000,Math.round(o.salary*1.1/10)*10);}},
  shorter:{label:'契約を1年短くする',set:o=>{o.years=Math.max(1,o.years-1);}},
  longer:{label:'契約を1年延ばす',set:o=>{o.years=Math.min(4,o.years+1);}},
  signing:{label:'契約金',set:o=>{o.clauses.signing=value(o.salary,.22,30);}},
  bonus:{label:'先発給',set:o=>{o.startBonus=value(o.salary,.008,4);}},
  appearance:{label:'出場給',set:o=>{o.clauses.appearance=value(o.salary,.0045,2);}},
  goal:{label:'得点給',set:o=>{o.clauses.goal=value(o.salary,.012,3);}},
  assist:{label:'アシスト給',set:o=>{o.clauses.assist=value(o.salary,.010,3);}},
  clean:{label:'無失点給（GK・DF）',set:o=>{o.clauses.clean=value(o.salary,.010,3);}},
  promotionBonus:{label:'昇格ボーナス',set:o=>{o.clauses.promotionBonus=value(o.salary,.20,40);}},
  promotionRaise:{label:'昇格時の自動昇給',set:o=>{o.clauses.promotionRaise=.20;}},
  loyalty:{label:'契約満了時ボーナス',set:o=>{o.clauses.loyalty=value(o.salary,.19,35);}},
  release:{label:'契約解除金を設定',set:(o,market)=>{o.clauses.release=Math.max(100,Math.round(market*1.15/10)*10);}},
  relegationRelease:{label:'降格時の低い解除金',set:(o,market)=>{o.clauses.relegationRelease=Math.max(100,Math.round(market*.67/10)*10);}},
  loanRequest:{label:'出場不足時のレンタル希望権',set:o=>{o.clauses.loanRequest=true;}},
  extension:{label:'出場による自動1年延長',set:o=>{o.clauses.extension=true;}}
};

export function negotiateTerms(offer,keys,club,player,market,budget,role,appearanceRequest=null){
  if(!Array.isArray(keys)||!keys.length&&!appearanceRequest||keys.some(k=>!Object.hasOwn(CONTRACT_REQUESTS,k)))
    return {invalid:'要求を一つ以上選んでください。'};
  if(keys.includes('shorter')&&keys.includes('longer'))return {invalid:'契約延長と短縮は同時に選べません。'};
  const proposal={...offer,clauses:{...(offer.clauses??{})}};
  for(const key of new Set(keys))CONTRACT_REQUESTS[key].set(proposal,market);
  const reasons=[];
  if(appearanceRequest){
    const {annual,limit:maximum,season,part}=appearanceRequest;
    if(annual>maximum)reasons.push('選手層と既存の契約を踏まえると、年間'+annual+'試合の出場は確約できません');
    proposal.appearance={season,annual,min:Math.ceil(annual*part),apps:0,injuries:0};
  }
  const extras=offerExtras(proposal);
  const oldExtras=offerExtras(offer);
  const annual=proposal.salary+extras.annual;
  const oldAnnual=offer.salary+oldExtras.annual;
  const increased=annual-oldAnnual+Math.max(0,extras.signing-oldExtras.signing)/proposal.years;
  const isProspect=role==='有望株';
  const flexibility=club.spend===0?.30:club.spend===3?.24:.18;
  if(budget.market<proposal.fee+extras.signing+annual*.5||club.bank<proposal.fee+extras.signing+annual*.5)
    reasons.push('移籍金と給与を含めた補強予算に収まりません');
  if(increased>Math.max(24,oldAnnual*flexibility)*(isProspect?.73:1))
    reasons.push('現在の起用想定では、固定報酬と出来高を合わせた金額を出せません');
  if(proposal.years>2&&player.age>=34)reasons.push('長期契約の期間に合意できません');
  if(proposal.clauses.release&&club.sales===0&&proposal.clauses.release<market*1.25)
    reasons.push('主力維持を優先し、契約解除金の条件を受け入れません');
  if(proposal.clauses.relegationRelease&&club.div===1&&club.prestige>=84&&club.sales===0)
    reasons.push('降格時の解除金条項をクラブが拒否しました');
  if(keys.includes('clean')&&!['GK','CB','SB'].includes(player.pos))
    reasons.push('想定ポジションと無失点給の条件が合いません');
  const requested=[...new Set(keys)].map(k=>CONTRACT_REQUESTS[k].label);
  if(appearanceRequest)requested.push('最低出場 年間'+appearanceRequest.annual+'試合');
  return {proposal,reasons,summary:requested.join('・')};
}
