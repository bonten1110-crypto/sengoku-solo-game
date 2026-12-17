export const APTITUDES = Object.fromEntries([
  ['title','優勝争いに強い','終盤、首位と勝ち点6以内'],
  ['promotion','昇格争いに強い','終盤、昇格枠かプレーオフ圏と勝ち点6以内'],
  ['survival','残留争いに強い','終盤、降格ラインと勝ち点6以内'],
  ['leader','首位を守るのが得意','第20節以降、首位のリーグ戦'],
  ['chase','追い上げが得意','終盤、首位を勝ち点1〜6差で追うリーグ戦'],
  ['cup','カップ戦に強い','カップ戦'],
  ['playoff','プレーオフに強い','昇格プレーオフ'],
  ['underdog','格上に強い','相手のクラブ評価が15以上高い'],
  ['favorite','格下相手に安定','相手のクラブ評価が15以上低い'],
  ['derby','ダービーに強い','ダービー'],
  ['leading','リード時に安定','リードしている時間帯'],
  ['trailing','劣勢で奮起','ビハインドの時間帯'],
  ['close','接戦に強い','60分以降に1点差以内'],
  ['late','終盤に強い','75分以降'],
  ['sub','途中出場で力を発揮','途中出場した試合'],
  ['titleGrowth','優勝争いで伸びる','優勝争いの試合。出場に応じて成長'],
  ['promotionGrowth','昇格争いで伸びる','昇格争いの試合。出場に応じて成長'],
  ['survivalGrowth','残留争いで伸びる','残留争いの試合。出場に応じて成長'],
  ['competition','競争相手がいると伸びる','本職に同程度以上の選手がいる。出場に応じて成長'],
  ['regular','継続起用で伸びる','直近3クラブ戦で連続出場。出場に応じて成長'],
  ['youngClub','若手中心のチームに適応','所属選手の平均年齢が24歳以下'],
  ['veteranClub','ベテラン中心のチームに適応','所属選手の平均年齢が26歳以上'],
  ['newClub','新天地への適応が早い','新しいクラブの加入後8試合以内'],
  ['loyal','長期在籍で力を発揮','同じクラブで3シーズン目以降'],
  ['newManager','監督交代への適応が早い','監督交代後のリーグ8試合目まで'],
  ['pressure','重圧に強い','カップ決勝、昇格プレーオフ、リーグ最終2節の順位争い'],
  ['comeback','重圧で奮起','重要試合で後半にビハインド'],
  ['captain','主将として力を発揮','チームの出場可能選手で経験が最も豊富'],
  ['fresh','控えでも調子を維持','直近3クラブ戦で先発なし'],
  ['core','中心選手になると伸びる','直近3クラブ戦で連続先発。出場に応じて成長']
].map(([id,name,condition])=>[id,{name,condition}]));

export function playerRoll(seed,id,channel){
  let x=(seed ^ Math.imul(Number(id),0x9e3779b1) ^ Math.imul(channel+1,0x85ebca6b))>>>0;
  x=Math.imul(x^(x>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return ((x^(x>>>16))>>>0)/4294967296;
}

const ids=Object.keys(APTITUDES);
const growthIds=new Set(['titleGrowth','promotionGrowth','survivalGrowth','competition','regular','core']);

export function seedAptitudes(p,seed){
  if(p.aptitudes)return;
  p.aptitudes=ids.filter((_,i)=>playerRoll(seed,p.id,1000+i)<.05)
    .sort((a,b)=>playerRoll(seed,p.id,1100+ids.indexOf(a))-playerRoll(seed,p.id,1100+ids.indexOf(b))).slice(0,3);
}

export function matchContext(g,c,other,kind,standings,roster,cupFinal=false){
  const table=standings?.[c.div]??[];
  const rank=table.findIndex(x=>x.id===c.id);
  const points=table[rank]?.pts??c.table.pts;
  const played=table[rank]?.played??c.table.p;
  const titleGap=rank<0?Infinity:table[0].pts-points;
  const near=index=>table[index]&&Math.abs(table[index].pts-points)<=6;
  const late=kind==='league'&&played>=27;
  const title=late&&titleGap<=6;
  const promotion=late&&c.div>1&&(near(1)||near(5));
  const survival=late&&c.div<4&&near(16);
  const playoff=kind==='semi'||kind==='final';
  const pressure=playoff||cupFinal||(played>=36&&(title||promotion||survival));
  const average=roster.reduce((sum,p)=>sum+p.age,0)/Math.max(1,roster.length);
  const captain=roster.reduce((best,p)=>!p.injured&&(!best||p.experience>best.experience)?p:best,null);
  const team={
    title,promotion,survival,titleGrowth:title,promotionGrowth:promotion,survivalGrowth:survival,
    leader:kind==='league'&&played>=19&&rank===0,chase:title&&titleGap>0,cup:kind==='cup',playoff,
    underdog:other.prestige-c.prestige>=15,favorite:c.prestige-other.prestige>=15,
    derby:Math.abs(c.region-other.region)<=1,youngClub:average<=24,veteranClub:average>=26,pressure,
    newManager:c.managerSince!=null&&g.season===c.managerSince&&played-(c.managerAtGames??0)<8
  };
  const base=new Map();
  for(const p of roster){
    if(!p.aptitudes?.length)continue;
    const recent=p.recentSelection??[];
    const opening={...team,
      competition:p.aptitudes.includes('competition')&&roster.some(q=>q.id!==p.id&&q.pos===p.pos&&q.stats&&
        Object.keys(p.stats).reduce((sum,key)=>sum+q.stats[key]-p.stats[key],0)>=-50),
      regular:recent.length===3&&recent.every(Boolean),core:recent.length===3&&recent.every(x=>x===2),
      fresh:recent.length===3&&recent.every(x=>x!==2),captain:captain?.id===p.id,
      newClub:p.aptitudeClub?.id===c.id&&p.aptitudeClub.games<8,
      loyal:p.aptitudeClub?.id===c.id&&g.season-p.aptitudeClub.season>=2
    };
    base.set(p.id,p.aptitudes.filter(id=>opening[id]));
  }
  return {base,pressure};
}

export function activeAptitudes(p,context,minute=0,margin=0,sub=false){
  if(!context||!p.aptitudes?.length)return [];
  const base=context.base.get(p.id)??[];
  const situations={leading:margin>0,trailing:margin<0,close:minute>=60&&Math.abs(margin)<=1,
    late:minute>=75,sub,comeback:context.pressure&&minute>=46&&margin<0};
  return p.aptitudes.filter(id=>base.includes(id)||situations[id]);
}

export const aptitudeMultiplier=ids=>ids.length?1.1:1;
export const hasGrowthAptitude=ids=>ids.some(id=>growthIds.has(id));
