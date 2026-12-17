// Each group uses a match effect and a compatible training focus.
const groups=[
  ['finish','finish','ゴール前の決定力','ワンタッチ|弾丸シュート|コントロールシュート|ボレー職人|冷静なフィニッシュ|ゴール前の嗅覚'],
  ['air','finish','ゴール前の空中戦から得点を狙う','打点の高いヘッド|叩きつけヘッド|飛び込みヘッド|競り勝つヘッド|ニアへの飛び込み|ファーの伏兵'],
  ['link','create','チャンスを作るパス','スルーパス|ワンタッチパス|逆サイド展開|縦パス職人|テンポメーカー|ラストパス'],
  ['flank','create','サイドからのチャンスメイク','早いクロス|深い位置からの折り返し|カットイン|縦突破|切り返し|両足クロス'],
  ['run','attack','攻撃参加と前線への抜け出し','裏抜け|斜めの走り|飛び出し|ラインブレイク|おとりの動き|カウンターの起点'],
  ['defend','defend','守備時のチーム力','対人守備|ボール奪取|カバーリング|コース遮断|戻りの速さ|守備の指揮'],
  ['keep','save','GKのシュート対応','至近距離反応|片手セーブ|正面の安定感|角度を消す|低弾道対応|ハイボール対応'],
  ['fit','energy','出場後の疲労を軽減','鉄人|持久走|省エネ走法|連戦慣れ|終盤の脚|ペース配分'],
  ['balanced','sub','途中出場時のプレー','スーパーサブ|即応力|交代直後の集中|流れを変える|切り札|短時間の運動量'],
  ['balanced','cup','カップ戦でのプレー','大舞台|一発勝負|トーナメント巧者|決勝の集中|番狂わせの立役者|カップ戦の顔']
];
const positions=[
  ['CF','WG','AM'],['CF','CB'],['DM','CM','AM'],['SB','WG'],['WG','AM','CF'],
  ['CB','SB','DM','CM'],['GK'],['SB','DM','CM','WG'],['SB','DM','CM','AM','WG','CF'],['GK','CB','SB','DM','CM','AM','WG','CF']
];
export const TRAITS=Object.fromEntries(groups.flatMap(([focus,effect,description,names],group)=>
  names.split('|').map((name,index)=>[group+'-'+index,{
    name:name.trim(),focus,effect,description,positions:positions[group],amount:[1,1.4,1.8,2.2,2.6,3][index],
    source:index===5?'innate':index===4?'match':'training'
  }])));
const entries=Object.entries(TRAITS);

function roll(seed,id){
  let n=Math.imul((seed>>>0)^Number(id),0x45d9f3b);
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  return (n^(n>>>16))>>>0;
}

export function seedTraits(p,seed){
  if(p.traits)return;
  p.traits=[];
  const choices=entries.filter(([,trait])=>trait.positions.includes(p.pos));
  const value=roll(seed,p.id);
  if(value%100>=68||!choices.length)return;
  const index=(value>>>8)%choices.length;
  p.traits.push(choices[index][0]);
  if(value%100<12&&choices.length>1)p.traits.push(choices[(index+1+(value>>>19)%(choices.length-1))%choices.length][0]);
}

export function traitEffect(p,effect){
  return Math.min(4,(p.traits??[]).reduce((sum,id)=>sum+(TRAITS[id]?.effect===effect?TRAITS[id].amount:0),0));
}

export function traitCandidates(p){
  return entries.filter(([id,t])=>!(p.traits??[]).includes(id)&&t.positions.includes(p.pos)&&
    (t.source==='match'||(t.source==='training'&&t.focus===(p.training??'balanced'))))
    .map(([id,t])=>({id,...t,progress:p.traitProgress?.[id]??0}));
}

export function learnTraits(p,facility){
  const capacity=6+(p.suddenTraits??0);
  if((p.traits??[]).length>=capacity)return [];
  const learned=[];
  for(const source of ['training','match']){
    const options=traitCandidates(p).filter(t=>t.source===source).sort((a,b)=>b.progress-a.progress);
    const target=options[0];
    if(!target)continue;
    const actions=Object.values(p.period.rolePlay??{});
    const skills={finish:'target',create:'chances',attack:'shots',defend:'tackles',save:'saves'};
    const event=skills[target.effect];
    const impact=event?actions.reduce((total,role)=>total+(role[event]??0),0):0;
    const gain=source==='match'?Math.min(28,(p.period.minutes??0)/55+impact*.65):
      (17+facility*.10)*(p.load==='rest'?.72:p.load==='intense'?1.17:1)/(1+(p.traits?.length??0)*.13);
    if(gain<=0)continue;
    const progress=Math.round(target.progress+gain);
    if(progress>=100){
      (p.traits??=[]).push(target.id);
      if(p.traitProgress)delete p.traitProgress[target.id];
      learned.push(target.name);
      if(p.traits.length>=capacity)break;
    }else (p.traitProgress??={})[target.id]=progress;
  }
  return learned;
}

export function unlockSuddenTrait(p,selection){
  if((p.suddenTraits??0)>=2)return null;
  const options=entries.filter(([id,t])=>t.source!=='innate'&&t.positions.includes(p.pos)&&!(p.traits??[]).includes(id));
  if(!options.length)return null;
  const [id,trait]=options[Math.floor(selection*options.length)];
  (p.traits??=[]).push(id);
  p.suddenTraits=(p.suddenTraits??0)+1;
  if(p.traitProgress)delete p.traitProgress[id];
  return trait.name;
}
