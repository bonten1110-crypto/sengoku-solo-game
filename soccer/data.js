export const POSITIONS = ['GK','CB','SB','DM','CM','AM','WG','CF'];

export const STATS = {
  finishing:'決定力', passing:'パス', dribble:'ドリブル', touch:'トラップ', crossing:'クロス',
  heading:'ヘディング', tackle:'タックル', vision:'視野', reading:'予測', decisions:'判断力',
  composure:'冷静さ', focus:'集中力', movement:'オフザボール', marking:'守備位置取り', work:'運動量',
  acceleration:'加速', speed:'最高速度', agility:'敏捷性', stamina:'持久力', strength:'筋力',
  jump:'ジャンプ力', balance:'バランス', reflex:'反応', handling:'キャッチング', rush:'飛び出し',
  oneOnOne:'1対1', kick:'キック精度'
};

export const PROFILE = {
  GK:['reflex','handling','rush','oneOnOne','focus','kick','jump'],
  CB:['marking','tackle','reading','strength','heading','jump','focus'],
  SB:['tackle','marking','crossing','stamina','speed','work','acceleration'],
  DM:['tackle','reading','marking','passing','work','strength','decisions'],
  CM:['passing','vision','decisions','touch','stamina','work','balance'],
  AM:['vision','passing','touch','dribble','movement','decisions','composure'],
  WG:['acceleration','speed','dribble','crossing','touch','agility','movement'],
  CF:['finishing','movement','composure','strength','heading','touch','acceleration']
};

export const STYLES = {
  GK:[
    ['シュート阻止型','reflex','oneOnOne','focus'],['クロス処理型','handling','jump','decisions'],
    ['飛び出し型','rush','reading','acceleration'],['ビルドアップ型','kick','passing','composure'],
    ['1対1特化型','oneOnOne','reflex','rush']
  ],
  CB:[
    ['対人守備型','tackle','strength','marking'],['空中戦型','heading','jump','strength'],
    ['カバー型','reading','marking','speed'],['配球型','passing','vision','composure'],
    ['前に出て潰す型','tackle','acceleration','work']
  ],
  SB:[
    ['対人守備型','tackle','marking','balance'],['縦突破型','speed','dribble','acceleration'],
    ['クロス供給型','crossing','passing','touch'],['中に絞る型','passing','reading','decisions'],
    ['上下動型','stamina','work','acceleration']
  ],
  DM:[
    ['ボール奪取型','tackle','work','strength'],['中央封鎖型','marking','reading','focus'],
    ['低い位置からの配球型','passing','vision','touch'],['プレス回避型','touch','balance','composure'],
    ['最終ライン補助型','heading','marking','jump']
  ],
  CM:[
    ['攻守往復型','stamina','work','acceleration'],['テンポ調整型','passing','vision','decisions'],
    ['縦パス型','passing','vision','composure'],['ボール運搬型','dribble','balance','touch'],
    ['飛び出し型','movement','finishing','acceleration']
  ],
  AM:[
    ['ラストパス型','vision','passing','composure'],['ライン間で受ける型','movement','touch','balance'],
    ['ミドルシュート型','finishing','composure','strength'],['セカンドストライカー型','movement','finishing','acceleration'],
    ['前線プレス型','work','stamina','reading']
  ],
  WG:[
    ['縦突破型','acceleration','speed','dribble'],['カットイン型','dribble','agility','finishing'],
    ['クロス供給型','crossing','passing','balance'],['裏抜け型','movement','acceleration','speed'],
    ['守備貢献型','work','stamina','tackle']
  ],
  CF:[
    ['裏抜け型','movement','acceleration','reading'],['ポストプレー型','strength','touch','passing'],
    ['ゴール前特化型','finishing','composure','movement'],['前線プレス型','work','reading','stamina'],
    ['下がって組み立てる型','passing','touch','vision']
  ]
};

export const FORMATIONS = {
  '4-3-3': ['GK','SB','CB','CB','SB','DM','CM','CM','WG','WG','CF'],
  '4-2-3-1': ['GK','SB','CB','CB','SB','DM','CM','WG','AM','WG','CF'],
  '4-4-2': ['GK','SB','CB','CB','SB','WG','CM','CM','WG','CF','CF'],
  '4-1-4-1': ['GK','SB','CB','CB','SB','DM','WG','CM','CM','WG','CF'],
  '4-3-1-2': ['GK','SB','CB','CB','SB','DM','CM','CM','AM','CF','CF'],
  '3-4-3': ['GK','CB','CB','CB','SB','CM','DM','SB','WG','WG','CF'],
  '3-5-2': ['GK','CB','CB','CB','SB','CM','DM','CM','SB','CF','CF'],
  '5-4-1': ['GK','SB','CB','CB','CB','SB','WG','CM','CM','WG','CF']
};

export const TACTICS = [
  ['ポゼッション','passing','touch','vision'],
  ['速攻','speed','movement','acceleration'],
  ['ハイプレス','work','stamina','reading'],
  ['堅守カウンター','marking','tackle','reading'],
  ['サイド攻撃','crossing','speed','dribble'],
  ['中央突破','touch','passing','movement'],
  ['ロングボール','strength','heading','jump'],
  ['セットプレー重視','heading','jump','kick']
];

export const POLICIES = ['若手抜擢','実績重視','好調な選手を優先','積極的なローテーション'];
export const FLEX = ['基本形を貫く','選手層に合わせる','相手ごとに変える'];
export const RECRUIT = ['若手獲得','即戦力','在野の発掘','上位部の控えを獲得','複数ポジション重視'];
export const SPEND = ['年俸優先','補強優先','施設優先','均衡配分'];
export const SALES = ['主力維持','高値で売却','契約満了前に判断'];
export const PRIORITIES = ['出場機会','名門への挑戦','年俸','安定した契約','クラブへの愛着'];
export const TRAINING = {
  balanced:['基礎技術と判断','decisions','balance','touch','focus','passing'],
  finish:['シュートとゴール前の動き','finishing','composure','movement','touch','reading'],
  link:['パスと組み立て','passing','vision','touch','decisions','composure'],
  run:['裏抜けと走り出し','movement','acceleration','reading','speed','agility'],
  defend:['対人守備と位置取り','tackle','marking','reading','focus','decisions'],
  flank:['ドリブルとクロス','dribble','speed','crossing','acceleration','agility'],
  air:['ヘディングと競り合い','heading','jump','strength','balance','reading'],
  fit:['スタミナと運動量','stamina','work','balance','acceleration','speed'],
  keep:['GKのセーブと飛び出し','reflex','handling','oneOnOne','rush','focus']
};

export const GROWTH = [
  ['早熟型',22,2.6],['超早熟型',19,1.9],['普通型',25,4],['晩成型',28,3.5],
  ['超晩成型',30,3.4],['長期安定型',26,6.5],['早咲き持続型',22,5],
  ['二段成長型',21,3],['波型',25,4.5],['実戦成長型',26,4]
];

export const REGIONS = ['北浜','白峰','東雲','港南','夕凪','朝霞','青葉','西丘','深川','羽根','月島','桜川','風見','高原','尾花','雪代','藤波','水原','日向野','潮見'];
export const CLUB_SUFFIX = ['アルク','ヴェルデ','ノルテ','ルーチェ'];

// Ordered by the founding division and stable club ID, including after promotion.
export const PREVIOUS_CLUB_NAMES = [
  'クラウン・マンチェスター','ロンドン・キャノンズ','マージー・レッズ','ホワイトリバーFC',
  'レアル・カスティージャ','カタルニア・ブラウ','アトレティコ・マンサナレス','バスク・ロホ',
  'ミラノ・ネロブルー','AC ロッソローネ','トリノ・ビアンカ','ローマ・アウレア',
  'バイエルン・ロート','ボルシア・ウェスト','パリ・リュミエール','アムステル・アヤーン',
  'リスボア・アギア','ポルト・アズライト','グラスゴー・ハイランド','プラハ・スパルナ',
  'ノースタイン・ユナイテッド','ブルックポート・シティ','イーストケントFC','ウェストホルム・ローヴァーズ',
  'セビア・ソリス','バレンシア・ノランハ','ラシン・デルマール','レアル・シエルタ',
  'AC フィオレンツァ','ベルガモ・ステラ','ボローニャ・トッレ','ジェノヴァ・マリノ',
  'ユニオン・ヴェストベルク','1862 リンデン','ライン・アスレティック','AS ルノワール',
  'オリンピック・ベルヴァル','フェイエン・ロッテル','コルク・ハーバーズ','ウィーン・アルヴァ',
  'ノースフィールド・タウン','サウスブリッジ・アスレティック','リッジフォードFC','コーストン・ワンダラーズ',
  'UD モンテクララ','CD プエルト・ルナ','CF セロ・ブランコ','アトレティコ・ヴェルダ',
  'US ポンテロッソ','AC ベッラリーヴァ','カルチョ・ノーヴァル','AS リーヴ・デュ・ノール',
  'FC ヴァルトシュタット','SC リンデンハーフェン','SV フェルスブルク','トゥール・アヴニール',
  'コペン・ノルドFC','ブリュージュ・リーフ','SC セラ・デ・リス','クラコフ・ヴェルク',
  '北浜マリナーズ','白峰アルペンFC','東雲アローズ','港南ベイユナイテッド',
  '夕凪シーガルズ','朝霞ウィンズ','青葉フォレストFC','西丘アスレティック',
  '深川リバースFC','羽根スカイウイングス','月島アズール','桜川ブロッサムズ',
  '風見ヴェントFC','高原グリーンズ','尾花オリエント','雪代ユナイテッド',
  '藤波ヴァイオレッツ','水原アクアFC','日向野サンズ','潮見オーシャンズ'
];

export const CLUB_NAMES = [
  'ランチェスター・クナイテッド','マンチェルター・シティア','アーセノル','チェルゼア',
  'リヴァプールト','トッテナールFC','レアル・マドリードラ','バルサローナ',
  'アトレシコ・マドリダ','バイエラ・ミュンヘル','ボルシオ・ドルトムントラ','パリ・サンジェルマンテ',
  'インテルナ・ミラネ','ロッソ・ミラーノ','ユヴェンタル','ナポリオ',
  'バイレル・レヴァーク','ベンフィコ・リスボン','FC ポルタ','アヤルクス',
  'ニューカッスルド','アストン・ヴィルラ','ブライトーンFC','ウェストハール',
  'セヴィージェ','レアル・ソシダーテ','アスレティノ・ビルバオ','ヴィジャレアルト',
  'AS ローマン','ラツィアン','アタランタル','フィオレンティーナル',
  'RB ライプジハ','シュトゥットガルタ','フランクフルテ','オリンピック・マルセーユヴ',
  'オリンピック・リヨーナ','AS モナコア','スポルティン・リスボア','フェイエノールテ',
  'セルティコFC','レンジャーズ・グラス','クラブ・ブルージュン','アンデルレクタ',
  'PSV アイントホーヴェル','フィリプス・トウェンテ','コペンハーゲル','ミッティランテ',
  'ザルツブルガ','シュトゥルム・グラーツァ','スパルタ・プラーハ','スラーヴィア・プラハド',
  'ヤングボーイズ・ベルンテ','バーゼルン','ディナーモ・ザグレバ','レッドスター・ベルグラドン',
  'シャフタール・ドネツカ','ガラタサライア','フェネルバフチャ','オリンピアコル',
  '北海道サッポロノース','ヴェルダイ仙台','モンテ山方','ミトール水戸',
  '鹿城アントラス','浦輪レッズァ','大宮アルディーレ','FC 東都',
  '東京ヴェルディオ','川崎フロンターレス','横浜マリノーズF','湘南ベルマーレン',
  '清水エスパルサ','ジュビロ磐多','名古谷グランパス','京洛サンガFC',
  'ガンバル大阪','セレッサ大阪','ヴィッセル神辺','サンフレッテ広島'
];

export const FAMILY = ['神崎','宮前','片桐','七瀬','青井','大澤','竹内','小松','岩城','島崎','江藤','小田','三好','平岡','一ノ瀬','春日','北原','石渡','渡会','湊','綾部','秋山','園田','篠原','朝比奈','吉野','長谷部','桐山','川瀬','小杉','古賀','名取','結城','森下','松浦','井沢','海藤','瀬戸','三村','相良','林田','高見','岡崎','西野','野々村','原島','笹森','黒川','清宮','橋場','米田','浅井','石崎','早川','真鍋','柴山','目黒','安西','夏目','今野'];
export const FIRST = ['蓮','湊斗','颯','航','陽斗','健太','悠真','颯太','海斗','透','理人','拓真','陸','航平','結人','将也','涼真','智也','宗介','悠斗','大地','律','優人','蒼太','尚樹','澪','彰','翔吾','隼','悠希','亮','和真','蒼','慧','壮一','駿','瑛太','圭吾','遥','岳','伊吹','新','奏太','和樹','歩','奏汰','朔','歩武','樹','暁','颯介','慶','透真','将人','陽','啓','慧人','響','聡','瞬'];
