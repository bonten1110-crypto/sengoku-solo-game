import {seedAptitudes} from './aptitudes.js?v=170';
import {openCups} from './cups.js?v=170';
import {seedTraits} from './traits.js?v=170';
import {
  POSITIONS, STATS, PROFILE, STYLES, FORMATIONS, TACTICS, GROWTH, PRIORITIES, REGIONS,
  CLUB_NAMES, PREVIOUS_CLUB_NAMES, CLUB_SUFFIX, RECRUIT, SPEND, SALES, POLICIES, FLEX, FAMILY, FIRST
} from './data.js?v=170';

export const SAVE_VERSION = 1;
export const ROSTER_TARGET = 22;
export const MIN_SALARY = 300;
export const ROSTER_LIMIT = 25;
export const FINANCES = {
  wages:[3000,1500,800,400], distribution:[70000,33000,18000,9500],
  admission:[30000,15000,8000,4500], operating:[25000,13000,7500,4500]
};
export const limit = (v, min, max) => Math.max(min, Math.min(max, v));
export const roundTo = (v, places = 1) => Number(v.toFixed(places));
export const mean = values => values.reduce((a,b) => a+b, 0) / Math.max(1, values.length);

export function random(g) {
  g.seed = (g.seed + 0x6d2b79f5) >>> 0;
  let t = g.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const integer = (g,a,b) => Math.floor(random(g) * (b-a+1)) + a;
export const pick = (g,list) => list[integer(g,0,list.length-1)];

export function shuffle(g, entries) {
  const copy = [...entries];
  for (let i=copy.length-1; i>0; i--) {
    const j = integer(g,0,i);
    [copy[i],copy[j]] = [copy[j],copy[i]];
  }
  return copy;
}

export function positionRating(p, pos = p.pos) {
  const fit = p.familiarity[pos] || 0;
  return mean(PROFILE[pos].map(key => p.stats[key])) * (0.76 + fit * 0.24);
}

export function tacticRating(p, c, pos = p.pos) {
  const t = TACTICS[c.manager.tactic].slice(1);
  if (pos === 'GK') return positionRating(p,pos) * .82 + p.stats.kick * .18;
  return mean(t.map(key => p.stats[key]));
}

export function suitability(p,c,pos=p.pos) {
  return positionRating(p,pos) * .76 + tacticRating(p,c,pos) * .24;
}

const domesticFamily=[...new Set([...FAMILY,'相沢','秋庭','浅田','有馬','石垣','石森','伊沢','市川','糸井','岩佐','上原','内田','梅原','榎本','大崎','岡島','小笠原','笠井','風間','片瀬','金森','川瀬','河村','木下','岸本','北原','栗田','黒木','小泉','小西','小宮','近藤','酒井','桜井','佐久間','篠田','白井','新藤','杉浦','瀬戸','高瀬','高村','田代','千葉','徳永','中崎','永峰','野崎','橋口','早川','平川','藤岡','古川','堀田','松崎','三浦','森岡','八木','山根'])];
const domesticFirst=[...new Set([...FIRST,'蒼真','悠生','大智','律希','瑛太','康介','晴翔','涼太','蒼太','昴','樹','凌介','直哉','隼也','幸也','宏哉','圭吾','謙介','拓斗','怜央','錬','琉生','光樹','颯佑','壮太','洋平','新太','陽大','蒼介','智晴','悠里','大祐','凛太郎','良輔','直人','智之','雅也','悠成','耀','尚也','諒','篤志','航太','稜','恭平','拓史','俊介','健吾','勇生','馨','飛鳥'])];

const nameGroups = [
  ['日本', domesticFamily, domesticFirst, true],
  ['韓国', ['キム','イ','パク','チェ','チョン','ハン','ユン','ソ','イム','シン','カン','ムン','ナ','ペ','チャン','ホン'],
    ['ミンジェ','ジュンソ','テユン','ヒョヌ','シウ','ジェヒョン','ソンミン','ドンヒョン','ユジン','ミンソク','ヨンウ','ジホ'], true],
  ['ブラジル', ['シウバ','ソウザ','コスタ','サントス','モレイラ','アウヴェス','フェレイラ','ペレイラ','リマ','リベイロ','カルヴァーリョ','マルティンス','バルボーザ'],
    ['ルーカス','マテウス','ブルーノ','ラファエル','レオナルド','ガブリエウ','ジョアン','アンドレ','ウーゴ','ヴィニシウス','フェリペ','カイオ']],
  ['スペイン', ['ガルシア','モレノ','ロペス','マルティン','ソレール','カブレラ','ビダル','オルテガ','メンデス','ロメロ','レオン','カストロ','サラス'],
    ['アドリアン','ウーゴ','マルコス','イバン','ハビエル','ダニエル','ラウル','アルバロ','セルヒオ','ニコラス','ミゲル','オスカル']],
  ['フランス', ['ルフェーブル','デュボワ','ベルナール','モロー','ルロワ','カロン','ブラン','ルノー','ペラン','ジラール','ロラン','マルタン'],
    ['ジュリアン','ノア','アドリアン','ルカ','ロマン','マクシム','テオ','アンドレ','ガブリエル','マチス','エンゾ','シモン']]
];

const usedNamesByWorld = new WeakMap();
function occupiedNames(g){
  let names=usedNamesByWorld.get(g);
  if(!names){
    names=new Set([...Object.values(g.players),...(g.cpuArchive??[])].map(p=>p.name));
    usedNamesByWorld.set(g,names);
  }
  return names;
}

function generatedName(g,source=g){
  const occupied=occupiedNames(g);
  const index=random(source)<.14?integer(source,1,nameGroups.length-1):0;
  for(let step=0;step<nameGroups.length;step++){
    const [nationality,family,first,familyFirst]=nameGroups[(index+step)%nameGroups.length];
    const size=family.length*first.length;
    const offset=integer(source,0,size-1);
    for(let i=0;i<size;i++){
      const slot=(offset+i)%size;
      const surname=family[slot%family.length], given=first[Math.floor(slot/family.length)];
      const name=familyFirst ? surname+' '+given : given+' '+surname;
      if(!occupied.has(name)) {occupied.add(name);return {name,nationality};}
    }
  }
  // Very long careers can exhaust every combination. Player IDs distinguish namesakes.
  return {name:pick(source,domesticFamily)+' '+pick(source,domesticFirst),nationality:'日本'};
}

export function upgradeGeneratedNames(g){
  if(g.playerNamesVersion>=1)return;
  const controlled=new Set([g.userId,...(g.retired??[])]);
  for(const p of [...Object.values(g.players),...(g.cpuArchive??[])]){
    if(controlled.has(p.id))continue;
    const [surname,given,suffix,...rest]=p.name.split(' ');
    if(rest.length||!FAMILY.includes(surname)||!FIRST.includes(given)||suffix!==String(Number(p.id)+1))continue;
    const names=occupiedNames(g);
    const original=surname+' '+given;
    if(!names.has(original)){
      p.name=original;
      names.add(original);
    }else{
      const replacement=generatedName(g,{seed:(Number(p.id)^0x16b4d)>>>0});
      p.name=replacement.name;
      p.nationality=replacement.nationality;
    }
  }
  g.playerNamesVersion=1;
}

export function makePerson(g, options = {}) {
  const id = String(g.nextPlayer++);
  const age = options.age ?? integer(g,16,35);
  const pos = options.pos ?? pick(g,POSITIONS);
  const style = options.style ?? integer(g,0,4);
  const original = STYLES[pos][style];
  const starting = age <= 18;
  const startingBase = 36 + (age-16)*2;
  const baseline = starting ? startingBase : options.base ?? integer(g,37,59);
  const keys = Object.keys(STATS);
  const stats = Object.fromEntries(keys.map(key=>[key,baseline]));
  for (const key of PROFILE[pos]) stats[key] += 9;
  for (const key of original.slice(1)) stats[key] += 8;
  if (!starting) {
    for (const key of keys) stats[key] = limit(stats[key]+integer(g,-4,4),1,96);
  } else {
    const variation = shuffle(g,keys);
    for (let i=0;i+1<variation.length;i+=2) {
      const amount = integer(g,-3,3);
      stats[variation[i]] += amount;
      stats[variation[i+1]] -= amount;
    }
  }
  if (options.legacy && starting) {
    const improved = original[1];
    const tradeoff = keys.find(key=>key!==improved && !PROFILE[pos].includes(key));
    stats[improved] = roundTo(stats[improved] + .2);
    stats[tradeoff] = roundTo(stats[tradeoff] - .2);
  }
  const growth = integer(g,0,GROWTH.length-1);
  const talentRoll = random(g);
  const talent = talentRoll < .012 ? 1.72 : .35 + talentRoll * .92;
  const alternate = {GK:null,CB:'DM',SB:'WG',DM:'CB',CM:'DM',AM:'CM',WG:'AM',CF:'AM'}[pos];
  return {
    id,...(options.name ? {name:options.name,nationality:'日本'} : generatedName(g)),
    careerStart:g.season,age,pos,style,stats, growth,talent, learning:pick(g,Object.keys(STATS)),
    rain:integer(g,-8,10), snow:integer(g,-8,10), nerve:integer(g,-7,10),
    preference:integer(g,0,PRIORITIES.length-1), discipline:integer(g,0,100),
    familiarity:alternate ? {[pos]:1,[alternate]:.57} : {GK:1},
    experience:starting ? integer(g,0,5) : integer(g,16,95), form:6, energy:100, injured:0,
    club:null, contract:null, training:'balanced', load:'normal', cash:0, bestSalary:0, specialAt:-1,
    totals:{played:0,starts:0,minutes:0,goals:0,assists:0},
    period:{minutes:0, games:0, grades:0, actions:{}}, origin:null, requested:null,
    last:null, retired:false
  };
}

export function makeManager(g,previous=null) {
  const formations = Object.keys(FORMATIONS);
  const form = pick(g,formations);
  const {name,nationality}=generatedName(g);
  return {
    name:name===previous?.name ? generatedName(g).name : name,nationality,
    tactic:integer(g,0,TACTICS.length-1), policy:integer(g,0,POLICIES.length-1),
    flexibility:integer(g,0,FLEX.length-1), form, alternative:pick(g,formations.filter(f=>f!==form)),
    tone:integer(g,0,2)
  };
}

export function freshWorld(seed) {
  return {
    v:SAVE_VERSION, clubNamesVersion:2, playerNamesVersion:1, seed:seed>>>0, season:1, nextPlayer:1,
    players:{}, clubs:[], userId:null, cursor:0, schedule:[], cup:[], playoff:[],
    window:null, initialOffers:[], history:[], inbox:[], latest:[], journal:[],
    retired:[], cpuArchive:[]
  };
}

export function addPerson(g, options) {
  const person=makePerson(g,options);
  seedTraits(person,g.traitSeed??=g.seed);
  seedAptitudes(person,g.traitSeed);
  g.players[person.id]=person;
  if(options?.name)occupiedNames(g).add(person.name);
  return person;
}

export function upgradeClubNames(g) {
  if (g.clubNamesVersion >= 2) return;
  const renamed = new Map();
  for (const club of g.clubs) {
    const oldName = REGIONS[club.id % 20] + ' ' + CLUB_SUFFIX[Math.floor(club.id / 20)];
    const newName = CLUB_NAMES[club.id];
    if (!newName || club.name===newName || (club.name !== oldName && club.name !== PREVIOUS_CLUB_NAMES[club.id])) continue;
    renamed.set(club.name, newName);
    club.name = newName;
  }
  const updateName = name => renamed.get(name) ?? name;
  const updateMessage = message => {
    for (const [oldName,newName] of renamed) message = message.replaceAll(oldName,newName);
    return message;
  };
  for (const notice of g.inbox) notice.message = updateMessage(notice.message);
  for (const season of g.journal) {
    season.champion = updateName(season.champion);
    season.cup = updateName(season.cup);
    season.up = season.up.map(updateMessage);
    season.down = season.down.map(updateMessage);
    for (const row of season.standing) row.name = updateName(row.name);
  }
  g.clubNamesVersion = 2;
}

export function clubReputation(club) {
  const labels = ['新興','地域密着','地域の有力クラブ','成長株','中堅','上位常連','有力','名門','強豪名門','最高峰'];
  const index = Math.min(9, Math.floor(limit((club.prestige - 12) / 86, 0, 1) * 10));
  return { level:index+1, label:labels[index] };
}

export function clubOf(g,p) {
  return p.club===null ? null : g.clubs[p.club];
}

export function teamRoster(g, club) {
  return club.roster.map(id=>g.players[id]).filter(Boolean);
}

export function formatMoney(amount) {
  return Math.round(amount).toLocaleString('ja-JP')+'万円';
}

export function salaryFor(g,p,c,division=c.div) {
  const standard = FINANCES.wages[division-1];
  const score = suitability(p,c);
  const valuation = standard * limit(.72+(score-(72-(division-1)*6))*.033,.50,2.35);
  return Math.max(MIN_SALARY,Math.round(valuation * (.94+random(g)*.12)/10)*10);
}

export function marketValue(p) {
  const value=positionRating(p);
  // Interpolate by ability between the fee anchors for reserve and starting roles.
  const anchors=[[38,250],[46,650],[52,1400],[58,2750],[64,4750],[70,6500],[78,13000],[86,26000],[100,43000]];
  const upper=anchors.findIndex(([rating])=>rating>=value);
  let base=anchors[0][1];
  if(upper>0){
    const [lo,minimum]=anchors[upper-1], [hi,maximum]=anchors[upper];
    base=minimum+(maximum-minimum)*(value-lo)/(hi-lo);
  }
  const growth=(p.seasonGrowth?.delta??[]).reduce((sum,change)=>sum+change,0)/100;
  const age=limit(1.14-(p.age-19)*.016+limit(growth*.012,0,.11),.80,1.25);
  return Math.max(10,Math.round(base*age*(p.valuePerformance??1)/10)*10);
}

export function clearStanding(c) {
  c.table={p:0,w:0,d:0,l:0,gf:0,ga:0,pts:0};
}

export function ranking(g, division) {
  return g.clubs.filter(c=>c.div===division).sort((a,b) =>
    b.table.pts-a.table.pts ||
    (b.table.gf-b.table.ga)-(a.table.gf-a.table.ga) ||
    b.table.gf-a.table.gf || a.id-b.id);
}

export function addToClub(g,p,club,terms,moveType='full') {
  const previous = clubOf(g,p);
  if (previous && previous.id!==club.id) previous.roster=previous.roster.filter(id=>id!==p.id);
  if (!club.roster.includes(p.id)) club.roster.push(p.id);
  if(previous?.id!==club.id){
    p.aptitudeClub={id:club.id,season:g.season,games:0};
    p.recentSelection=[];
  }
  const memberships=p.seasonClubs?.season===g.season?p.seasonClubs.ids:[];
  p.seasonClubs={season:g.season,ids:[...new Set([...memberships,club.id])]};
  p.club=club.id;
  if (moveType==='full') {
    p.contract={club:club.id, salary:Math.max(MIN_SALARY,terms.salary), expires:terms.expires, start:terms.start};
    p.bestSalary=Math.max(p.contract.salary,p.bestSalary);
    p.loan=null;
    p.origin ??= club.id;
  }
}

export function createWorld(seed, setup) {
  const g=freshWorld(seed);
  const rosterPositions=['GK','GK','CB','CB','CB','CB','SB','SB','SB','DM','DM','CM','CM','CM','AM','WG','WG','WG','CF','CF','AM','CF'];
  const weights=shuffle(g, Array.from({length:80},(_,i)=>i));
  for(let i=0;i<80;i++) {
    const tier=Math.floor(i/20)+1;
    const location=i%20;
    const mod=weights[i];
    const club={
      id:i,name:CLUB_NAMES[i],region:location,div:tier,
      prestige:limit(88-(tier-1)*18+integer(g,-8,8),12,98),
      facility:limit(81-(tier-1)*17+integer(g,-14,11),22,98),
      bank:[94000,54000,28000,15500][tier-1]+integer(g,-6300,6900),
      recruit:mod%RECRUIT.length, spend:Math.floor(mod/5)%SPEND.length,
      sales:Math.floor(mod/20)%SALES.length, manager:makeManager(g),
      roster:[], priorRank:location+1, record:[], trophies:0
    };
    clearStanding(club);
    g.clubs.push(club);
    for(const [slot,pos] of rosterPositions.entries()) {
      const prospect = (slot+i*3)%8===3;
      const age=prospect?integer(g,17,18):integer(g,19,35);
      const p=addPerson(g,{age,pos,base:integer(g,57-(tier-1)*6,74-(tier-1)*7)});
      addToClub(g,p,club,{salary:salaryFor(g,p,club),start:0,expires:integer(g,1,4)*2});
    }
  }
  for(let i=0;i<299;i++) addPerson(g,{age:integer(g,16,36),base:integer(g,30,58)});
  const person=addPerson(g,setup);
  g.userId=person.id;
  return g;
}

export function fixtures(ids) {
  const rotated=[...ids];
  const first=[];
  for (let r=0;r<ids.length-1;r++) {
    first.push(rotated.slice(0,rotated.length/2).map((id,i)=>{
      const pair=[id,rotated[rotated.length-1-i]];
      return (r+i)%2 ? pair.reverse() : pair;
    }));
    rotated.splice(1,0,rotated.pop());
  }
  return [...first,...first.map(round=>round.map(([a,b])=>[b,a]))];
}

function twoDigits(x) { return String(x).padStart(2,'0'); }

export const gameClock = g => (g.season-1)*2;
export const pairKey = (a,b) => Number(a)<Number(b) ? a+'-'+b : b+'-'+a;

export function initializeSeason(g) {
  const divs=[1,2,3,4].map(d=>g.clubs.filter(c=>c.div===d));
  const calendars=divs.map(list=>fixtures(shuffle(g,list.map(c=>c.id))));
  const first=[],second=[];
  for(let step=0;step<38;step++) {
    const list=step<19?first:second;
    const minute=420+(step%19)*30;
    const time=twoDigits(Math.floor(minute/60))+':'+twoDigits(minute%60);
    list.push({kind:'league',step:step+1,time,day:step<19?1:2,pairs:calendars.flatMap(x=>x[step])});
  }
  const round=(kind,day,time,label)=>({kind,day,time,label});
  g.cup={holder:null};
  const cups=openCups(g,shuffle);
  g.playoff=[];
  g.cursor=0;
  g.schedule=[
    ...first,...second,...cups,round('window',1,'19:00','シーズン中 移籍期間'),
    round('semi',2,'18:00','昇格プレーオフ 準決勝'),
    round('final',2,'18:30','昇格プレーオフ 決勝'),round('window',2,'19:00','シーズン終了 移籍期間')
  ].sort((a,b)=>a.day-b.day||a.time.localeCompare(b.time));
}
