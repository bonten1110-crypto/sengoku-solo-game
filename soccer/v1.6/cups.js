const crownTimes=[[1,'08:15'],[1,'10:15'],[1,'12:15'],[1,'14:15'],[2,'09:15'],[2,'12:15'],[2,'17:30']];
const divisionTimes=[[1,'09:15'],[1,'11:15'],[1,'15:15'],[2,'10:15'],[2,'16:30']];

export function openCups(g,shuffle){
  function draw(name,division,clubs,times){
    const drawn=shuffle(g,[...clubs]);
    const width=2**times.length;
    const byes=width-drawn.length;
    const rounds=times.map(([day,time],index)=>{
      const size=width/2**index;
      const label=index===0?'初戦':size===2?'決勝':size===4?'準決勝':size===8?'準々決勝':'ベスト'+size;
      return {day,time,label,matches:Array.from({length:size/2},()=>({teams:[null,null]}))};
    });
    const play=new Set(shuffle(g,rounds[0].matches.map((_,i)=>i)).slice(byes));
    rounds[0].matches.forEach((match,i)=>{
      const first=drawn.shift();
      const second=play.has(i)?drawn.shift():null;
      match.teams=[first,second];
      if(second===null){
        match.winner=first;
        rounds[1].matches[Math.floor(i/2)].teams[i%2]=first;
      }
    });
    return {name,division,rounds,holder:null};
  }
  const clubs=g.clubs.map(c=>c.id);
  g.cups=[draw('クラウンカップ',0,clubs,crownTimes),
    ...[1,2,3,4].map(d=>draw(d+'部 ディビジョンカップ',d,g.clubs.filter(c=>c.div===d).map(c=>c.id),divisionTimes))];
  return [...crownTimes.map(([day,time],round)=>({kind:'cup',day,time,round,series:[0],label:'クラウンカップ '+g.cups[0].rounds[round].label})),
    ...divisionTimes.map(([day,time],round)=>({kind:'cup',day,time,round,series:[1,2,3,4],label:'ディビジョンカップ '+g.cups[1].rounds[round].label}))];
}

export function cupMatches(g,event){
  return event.series.flatMap(id=>{
    const cup=g.cups[id];
    return cup.rounds[event.round].matches.flatMap((match,index)=>
      match.teams.every(team=>team!==null)&&match.winner===undefined?[{cup,match,index}]:[]);
  });
}

export function finishCupMatch(g,event,{cup,match,index},result){
  const {winner,hg,ag,penalties,extraTime}=result;
  Object.assign(match,{winner,hg,ag,penalties,extraTime});
  const next=cup.rounds[event.round+1];
  if(next){next.matches[Math.floor(index/2)].teams[index%2]=winner;return;}
  cup.holder=winner;
  g.clubs[winner].bank+=cup.division?[1500,1000,650,400][cup.division-1]:6000;
  g.clubs[winner].trophies++;
}
