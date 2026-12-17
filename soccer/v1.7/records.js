export const FIELDS = {
  apps:'出場', starts:'先発', minutes:'出場時間', goals:'ゴール', assists:'アシスト',
  shots:'シュート', target:'枠内シュート', chances:'決定機創出', passes:'パス試行',
  complete:'パス成功', tackles:'タックル成功', interceptions:'インターセプト',
  clearances:'クリア', saves:'セーブ', faced:'枠内被シュート', clean:'無失点試合'
};
const keys=Object.keys(FIELDS);
const index=Object.fromEntries(keys.map((k,i)=>[k,i]));
const ratingCount=keys.length;
const ratingPoints=keys.length+1;

export const blankStats=()=>Object.fromEntries(keys.map(k=>[k,0]));

export function recordAppearance(g,p,club,kind,mark){
  if(!mark.minutes)return;
  const season=(g.ledger??={})[g.season]??={};
  const person=season[p.id]??={};
  const key=[club.id,club.div,kind,p.age].join(':');
  const values=person[key]??=Array(keys.length+2).fill(0);
  const stats=mark.stats;
  for(const field of keys)values[index[field]]+=stats[field]||0;
  if(mark.rating!=null){
    values[ratingCount]++;
    values[ratingPoints]+=Math.round(mark.rating*10);
  }
}

function unpack(values){
  return {...Object.fromEntries(keys.map((key,i)=>[key,values[i]||0])),
    rated:values[ratingCount], points:values[ratingPoints]};
}

export function careerFor(g,id){
  const entries=[];
  for(const [season,persons] of Object.entries(g.ledger??{}).reverse()){
    for(const [key,values] of Object.entries(persons[id]??{})){
      const [club,division,kind,age]=key.split(':').map(Number);
      entries.push({season:Number(season),club,division,kind,age,stats:unpack(values)});
    }
  }
  return entries;
}

export function careerYears(g,p){
  if(Number.isInteger(p.careerStart)&&p.careerStart>=1)return {start:p.careerStart,estimated:false};
  const seasons=[
    ...Object.keys(g.ledger??{}).filter(year=>g.ledger[year]?.[p.id]).map(Number),
    ...(p.salaryHistory??[]).map(r=>r.season),
    p.seasonGrowth?.season,
    Number.isFinite(p.contract?.start)?Math.floor(p.contract.start/2)+1:null
  ].filter(year=>Number.isInteger(year)&&year>=1);
  return {start:seasons.length?Math.min(...seasons):g.season,estimated:true};
}

export function average(stats){return stats.rated?stats.points/stats.rated/10:null;}
export function rate(yes,total){return total ? yes/total*100 : null;}

export const RANK_METRICS={
  goals:'得点', assists:'アシスト', minutes:'出場時間', apps:'出場数', starts:'先発',
  subs:'途中出場', shots:'シュート', target:'枠内シュート', chances:'決定機創出',
  complete:'パス成功数', passRate:'パス成功率', tackles:'タックル成功',
  interceptions:'インターセプト', clearances:'クリア', saves:'セーブ',
  clean:'無失点', saveRate:'セーブ率', rating:'平均評価点'
};

export function leaderboard(g,{season, division, competition, metric}){
  const rows=new Map();
  let rated=0,points=0;
  for(const [year,people] of Object.entries(g.ledger??{})){
    if(season && Number(year)!==season)continue;
    for(const [id,groups] of Object.entries(people)){
      for(const [key,values] of Object.entries(groups)){
        const [club,div,kind]=key.split(':').map(Number);
        if(competition===0 && (kind!==0||div!==division) || competition!==0&&kind!==competition)continue;
        const row=rows.get(id)??{id,clubs:new Set(),...blankStats(),rated:0,points:0};
        for(const field of keys)row[field]+=values[index[field]];
        row.rated+=values[ratingCount];row.points+=values[ratingPoints];row.clubs.add(club);
        rated+=values[ratingCount];points+=values[ratingPoints];
        rows.set(id,row);
      }
    }
  }
  const get=row=>{
    if(metric==='rating')return row.minutes>=450?average(row):null;
    if(metric==='passRate')return row.passes>=40?rate(row.complete,row.passes):null;
    if(metric==='saveRate')return row.faced>=12?rate(row.saves,row.faced):null;
    return metric==='subs'?row.apps-row.starts:row[metric];
  };
  const table=[...rows.values()].map(r=>({...r,value:get(r)}))
    .filter(r=>Number.isFinite(r.value)&&r.value>0)
    .sort((a,b)=>b.value-a.value||b.minutes-a.minutes||Number(a.id)-Number(b.id));
  return {table,total:table.length,average:rated?points/rated/10:null};
}

export function ratingBand(value){
  if(value>=8.5)return ['purple','圧巻'];
  if(value>=7.5)return ['blue','試合で際立った'];
  if(value>=6.9)return ['green','好プレー'];
  if(value>=6.2)return ['yellow','標準的'];
  if(value>=6)return ['orange','やや低調'];
  return ['red','苦戦'];
}
