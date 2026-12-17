import {playerRoll} from './aptitudes.js?v=180';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const temperaments=new WeakMap();

function temperament(g,p){
  const seed=g.traitSeed??g.developmentSeed??0;
  const cached=temperaments.get(p);
  if(cached?.seed===seed)return cached.traits;
  const roll=channel=>playerRoll(seed,p.id,channel);
  const discipline=(p.discipline??50)/100;
  const nerve=((p.nerve??0)+7)/17;
  const traits={
    pace:.7*roll(900)+.3*(1-discipline),
    initiative:.7*roll(901)+.3*nerve,
    communication:.75*roll(902)+.25*discipline
  };
  temperaments.set(p,{seed,traits});
  return traits;
}

// Shared pace and communication help peers coordinate, while initiative can complement nearby roles.
export function naturalChemistry(g,p,other,horizontal){
  if(p.id===other.id)return 0;
  const a=temperament(g,p),b=temperament(g,other);
  const rhythm=1-2*Math.abs(a.pace-b.pace);
  const understanding=1-2*Math.abs(a.communication-b.communication);
  const initiative=horizontal?1-2*Math.abs(a.initiative-b.initiative):
    1-2*Math.abs(a.initiative+b.initiative-1);
  return clamp(1.7*(.40*rhythm+.30*understanding+.30*initiative-.61),-1,1);
}

export function chemistryScore(g,p,other,horizontal,bond){
  const innate=Math.round(clamp(53+naturalChemistry(g,p,other,horizontal)*55,0,86));
  // Only a sufficiently close pair with an established bond can reach gold.
  const learned=bond?.value??0;
  const effective=learned*(bond?.kind===(horizontal?'横':'縦')?1:.55);
  const ceiling=innate>=72&&effective>=4?100:89;
  return Math.min(ceiling,Math.round(innate+Math.min(24,effective*3)));
}

export function chemistryTier(score){
  if(score>=90)return {color:'gold',multiplier:1.2};
  if(score>=70)return {color:'blue',multiplier:1.1};
  if(score>=50)return {color:'green',multiplier:1.05};
  return {color:null,multiplier:1};
}
