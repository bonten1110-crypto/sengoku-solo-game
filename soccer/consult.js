import {STATS,TACTICS} from './data.js?v=142';
import {depthChart,speakToManager} from './engine.js?v=142';

export const CONSULT_TOPICS={
  selection:'起用されない理由を聞く', opportunity:'先発・途中出場を相談する',
  position:'別のポジションを試したい', training:'何を伸ばせば出場できるか',
  recovery:'休養・復帰を相談する', transfer:'移籍・レンタルを相談する'
};

export function managerReply(g,p,c,topic,pos){
  const tone=c.manager.tone||0;
  const voice=lines=>lines[(tone+g.turn%lines.length)%lines.length];
  const rank=depthChart(g,c,p.pos).findIndex(q=>q.id===p.id)+1;
  const tactic=TACTICS[c.manager.tactic];
  if(topic==='selection'){
    if(p.injured)return voice(['今は回復を優先しよう。復帰後にもう一度、起用を考える。','治ってからだ。揃った状態でプレーを見たい。','まずしっかり治そう。出場時間は戻ってから考える。']);
    if(p.energy<76)return voice(['連戦の疲れがある。次の先発はコンディションを見て判断する。','今は疲れが見える。休めば次のチャンスはある。','最近の試合が詰まっている。体力を戻そう。']);
    const rival=depthChart(g,c,p.pos).find(q=>q.id!==p.id);
    return rank>1&&rival ? voice([
      p.pos+'では現在'+rank+'番手。'+rival.name+'を先に考えている。',
      '今の'+tactic[0]+'では、同じ位置で'+rival.name+'の持ち味を使っている。',
      'ポジション争いは続いている。今の序列は'+rank+'番手だ。'
    ]) : voice(['戦術や相手次第で、同じポジションでも毎試合の起用は変わる。','普段の序列は高い。相手に合わせて起用を変えることはある。','調子を維持しよう。今のところ候補から外すつもりはない。']);
  }
  if(topic==='opportunity'||topic==='position'){
    const reply=speakToManager(g,topic==='position'?pos:p.pos);
    return reply||(topic==='position'?'その位置での起用を検討する。':'出場時間を増やせるか、次の試合の編成を見て判断する。');
  }
  if(topic==='training'){
    const weakest=tactic.slice(1).sort((a,b)=>p.stats[a]-p.stats[b])[0];
    return voice([
      '今の'+tactic[0]+'では'+STATS[weakest]+'を磨いてほしい。',
      STATS[weakest]+'を練習の重点にしてみよう。今の役割で出番を増やす材料になる。',
      'まずは'+STATS[weakest]+'だ。試合で見せられれば使い方も広がる。'
    ]);
  }
  if(topic==='recovery')return p.injured
    ? voice(['回復に専念しよう。戻ったら途中出場から様子を見る。','負傷が治るまでは休養優先だ。','復帰後の調子を見て、出場時間を決めよう。'])
    : voice(['次の試合までの回復を見て決める。負荷は練習画面から下げられる。','一度練習負荷を落としてみてもいい。','無理に負荷を上げず、次節に体力を残そう。']);
  if(topic==='transfer'){
    p.wantsLoan=true;
    return c.roster.length<=15
    ? voice(['今は人数が足りない。代役が見つかるか、移籍期間に編成を見直したい。','編成に余裕がない。すぐに放出を約束するのは難しい。','後半戦を戦える人数を確保する必要がある。クラブとも相談しよう。'])
    : voice(['移籍期間にクラブへ希望を伝えよう。出場機会を求めるならレンタルも選べる。','条件が合うクラブがあれば、編成担当と話す。','移籍やレンタルを考えていることは受け止めた。クラブ間の交渉を待とう。']);
  }
  return '';
}
