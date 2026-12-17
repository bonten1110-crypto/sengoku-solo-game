import {FORMATIONS} from './data.js?v=190';
import {chemistryScore} from './chemistry.js?v=190';
import {limit,pairKey,positionRating,suitability,tacticRating,teamRoster} from './world.js?v=190';

export function managerScore(p,c,pos=p.pos){
  const policy=c.manager.policy;
  const policyFit=policy===0?Math.max(0,24-p.age)*.43:
    policy===1?p.experience*.025:policy===2?(p.form-6)*2.2:0;
  const tacticalFit=(tacticRating(p,c,pos)-positionRating(p,pos))*.14;
  return suitability(p,c,pos)+policyFit+tacticalFit;
}

// The appeal follows appearances by the player's club, even if the league has other fixtures.
export function cupLineupCredit(p,c,pos){
  const proof=p.cupProof;
  if(p.aptitudeClub?.id!==c.id||proof?.club!==c.id)return 0;
  const remaining=proof.until-p.aptitudeClub.games;
  return remaining>0?proof.credit*Math.min(1,remaining/3)*(proof.pos===pos?1:.35):0;
}

export function noteCupPerformance(g,p,c,mark,opponentGap){
  if(mark.minutes<15||mark.rating==null)return false;
  const threshold=opponentGap>=12?7.2:7.55;
  if(mark.rating<threshold)return false;
  const credit=limit(3+(mark.rating-threshold)*2.4+Math.max(0,opponentGap)*.065,3,8);
  p.cupProof={club:c.id,pos:mark.position,until:(p.aptitudeClub?.id===c.id?p.aptitudeClub.games:0)+6,credit,season:g.season};
  if(p.cupScouting?.season!==g.season||credit>p.cupScouting.credit)p.cupScouting={season:g.season,credit};
  return true;
}

export function reunionCandidate(g,p,c){
  if(c.id===p.club)return null;
  if(!FORMATIONS[c.manager.form].includes(p.pos)&&
    !(c.manager.flexibility>0&&FORMATIONS[c.manager.alternative].includes(p.pos)))return null;
  let best=null;
  for(const teammate of teamRoster(g,c)){
    if(teammate.injured>=9)continue;
    const bond=g.bonds[pairKey(p.id,teammate.id)];
    if(!bond||bond.value<4)continue;
    const score=chemistryScore(g,p,teammate,bond.kind==='横',bond);
    if(score>=90&&(!best||score>best.score))best={id:teammate.id,name:teammate.name,score};
  }
  return best;
}
