import { FORCE_FLOW_PUBLIC } from './forceFlowGate';
/**
 * 設計ツールのメニュー定義（分野7 / ツール41）。
 *
 * 左カラム（Sidebar の Ⅳ）と中央の DesignTools が同じ並びを出す必要があるので、
 * ラベルだけをここに置いて唯一の定義にする。ツール本体（React コンポーネント）は
 * DesignTools.tsx 側が id で引き当てる。ここには import しない。
 * ここへ import すると、左カラムを描くだけで全ツールのコードが配信されてしまう。
 */

export type DesignToolEntry = {
  id: string;
  label: string;
  title: string;
  description: string;
};

export type DesignToolCategory = DesignToolEntry & {
  subTabs: DesignToolEntry[];
};

const ALL_MENU: DesignToolCategory[] = [
  {
    id: 'design-planning',
    label: '設計計画',
    title: '設計計画',
    description: '物件管理・工程計画・面積集計など、プロジェクトの基本管理ツール',
    subTabs: [
      { id: 'property-card', label: '物件カルテ', title: '物件カルテ', description: '建築設計の事前確認項目を物件ごとに管理' },
      { id: 'schedule', label: '工程表', title: '工程表', description: 'テンプレートと稼働日で設計・工事の工程を組み、前工程・進捗・遅れを見ながら A3 / A4 で印刷・共有する' },
      { id: 'area-table', label: '面積表', title: '面積表', description: '室ごとの面積・坪と、延べ面積・建蔽率・容積率を表計算のテンプレートで作る' },
    ],
  },
  {
    id: 'basic-design',
    label: '基本設計',
    title: '基本設計',
    description: '',
    subTabs: [
      { id: 'use-zone', label: '用途地域', title: '用途地域 建築物制限', description: '用途地域を選択して建築物の制限を確認' },
      { id: 'building-regulations', label: '建蔽容積率', title: '建蔽率・容積率計算', description: '用途地域ごとの建蔽率・容積率から可能建築面積を算出' },
      { id: 'fire-equipment', label: '消防設備', title: '消防設備判定', description: '防火対象物区分・面積・階数から消防設備の設置要否を簡易判定' },
      { id: 'color-palette', label: '配色パレット', title: '配色パレット', description: '基準色から調和する色の組み合わせを提案' },
      { id: 'jpma-search', label: '日塗工番号検索', title: '日塗工番号検索', description: '日塗工番号から近似色・マンセル値を検索' },
      { id: 'shadow-diagram', label: '日影図', title: '日影図(DXF 入出力)', description: 'DXF の敷地・建物外形から時刻日影図・等時間日影線・5m / 10m の線を描き、同じ座標の DXF で返す(多角形・段のある建物)' },
      { id: 'shadow-regulation', label: '日影規制', title: '日影規制', description: '直方体の建物の日影時間を冬至日の真太陽時で数え、別表第 4 の規制時間(5m・10m の線)と比べる' },
      { id: 'setback-regulation', label: '斜線制限', title: '斜線制限', description: '道路斜線・隣地斜線・北側斜線で、建物の面で許される高さを出す(法 56 条・別表第 3。後退距離の緩和つき)' },
      { id: 'volume-study', label: 'ボリューム検討', title: 'ボリューム検討', description: '敷地条件を 1 回入れるだけで、建蔽率・容積率・斜線・絶対高さ・日影の目安から、建てられる延べ面積と階数、どの制限が効くかを出す' },
    ],
  },
  {
    // id は URL（?c=detail-design）に出ているので変えない。表示名だけ「意匠設計」
    id: 'detail-design',
    label: '意匠設計',
    title: '意匠設計',
    description: '',
    subTabs: [
      { id: 'glass-thickness', label: 'ガラス厚計算', title: 'ガラス厚計算', description: '風圧力に対するガラス厚の検証（NSG技術資料準拠）' },
      { id: 'daylight', label: '採光計算', title: '採光計算', description: '居室ごとに窓の採光補正係数と有効採光面積を出し、令 19 条の割合(1/5・1/7・1/10、照明による緩和)と比べる。逆から窓の面積・境界線からの距離・床面積の上限も出す' },
      { id: 'handrail', label: '手すり強度', title: '手すりの強度検討', description: '金属の支柱・笠木と、ガラス手すり(自立型・はめ込み、強化合わせガラス)の曲げとたわみを BL・アルミ手摺工業会の荷重で判定。逆から支柱ピッチ・高さ・荷重の上限、必要な断面・ガラスの構成も出す' },
      { id: 'condensation', label: '結露検討', title: '結露検討', description: '多層壁体・土間の温度分布・露点から表面結露・内部結露を判定' },
      { id: 'building-rainwater', label: '建物雨水', title: '建物雨水排水', description: '降雨強度に基づく軒樋・ルーフドレンの設計検証' },
    ],
  },
  {
    id: 'structural-design',
    label: '構造設計',
    title: '構造設計',
    description: '',
    subTabs: [
      { id: 'section', label: '断面性能', title: '断面性能計算', description: 'H 形鋼(HW・HM・HN のカタログ)・角形鋼管・鋼管・溝形鋼・山形鋼・軽量形鋼・T 形・木材・組み合わせ・多角形の断面性能(主軸・塑性断面係数・ねじり定数まで)と断面図。幅厚比の種別、必要な Zx・Ix から規格の断面を逆引き' },
      { id: 'portal', label: 'ラーメン解析', title: '門型ラーメン解析', description: 'D値法による門型ラーメンの応力・変位を計算' },
      { id: 'force-flow', label: '構造フロー', title: '構造フロービューア', description: '壁・梁の力の流れを実寸・実材料で可視化。案の比較、説明用の出力、物件カルテへの保存ができる（構造計算の代替ではなく参考表示）' },
      { id: 'beam', label: '梁の検討', title: '梁の検討', description: '単純梁・片持ち・両端固定・連続梁(5 スパンまで)・跳ね出しを任意の荷重で解き、木材(告示1452号の全樹種)・集成材・鋼材(横座屈)の曲げ・せん断・たわみ・めり込みを長期・短期で判定。必要な断面・最大スパン・耐えられる荷重も出す' },
      { id: 'nvalue', label: 'N値計算', title: 'N値計算', description: '木造軸組の柱頭柱脚の金物を N値計算法(告示1460号)で判定。通り 1 本を 1 階・2 階まとめて入れると、全部の柱の N値・金物・引張力と立面図を出す。筋かいの補正値は向きから自動' },
      { id: 'formulas', label: '公式集', title: '構造公式集', description: '構造計算でよく使う公式・係数のリファレンス' },
      { id: 'unit-weight-calc', label: '単位体積算定', title: '単位体積重量計算', description: '建材・土木資材の寸法から重量を算出' },
      { id: 'density-list', label: '密度一覧', title: '材料密度一覧', description: '各種建材・資材の単位体積重量の参考データ' },
      { id: 'load-calc', label: '荷重計算', title: '荷重計算', description: '床・屋根の 1 m² あたりの荷重を、固定(令 84 条)・積載(令 85 条)・積雪(令 86 条)の表から積み上げる' },
    ],
  },
  {
    id: 'mechanical',
    label: '機械設備',
    title: '機械設備',
    description: '',
    subTabs: [
      { id: 'vent-24h', label: '24h換気', title: '24時間換気計算', description: 'シックハウス対策の必要換気量を算出' },
      { id: 'vent-fire', label: '火気使用室', title: '火気使用室換気', description: 'ガス機器の発熱量から必要換気量を算出' },
      { id: 'vent-occupancy', label: '居室換気', title: '居室換気計算', description: '在室人数に基づく必要換気量を算出' },
      { id: 'aircon-home', label: '住宅空調', title: '住宅用空調選定', description: '部屋の広さ・構造から住宅用エアコン能力を選定' },
      { id: 'aircon-business', label: '業務空調', title: '業務用空調選定', description: '用途・面積から業務用エアコンの必要能力を算出' },
      { id: 'duct-sizing', label: 'ダクト径', title: 'ダクト径選定', description: '風量・許容圧損からダクト径を算出' },
      { id: 'duct-insulation', label: 'ダクト結露', title: 'ダクト結露・保温判定', description: 'ダクト表面の結露リスクと必要保温厚を判定' },
      { id: 'duct-outlet', label: '吹出口', title: '吹出口・NC値', description: '吹出口のサイズ選定とNC値の確認' },
      { id: 'plumbing', label: '給排水計算', title: '給排水計算', description: '給水は器具給水負荷単位から同時使用流量と必要内径、排水は器具排水負荷単位から横枝管・立て管の管径と最小勾配' },
    ],
  },
  {
    id: 'electrical',
    label: '電気設備',
    title: '電気設備',
    description: '',
    subTabs: [
      { id: 'illumination', label: '照度計算', title: '照度計算', description: '光束法で必要台数と平均照度を出し、室指数と配置の目安を見せる(JIS Z 9110 の推奨照度つき)' },
      { id: 'elec-capacity', label: '電気容量計算', title: '電気容量計算', description: '電灯・コンセントを内線規程の標準負荷で想定し、動力と合わせて最大需要電力・受電の区分・変圧器容量の目安を出す' },
      { id: 'trunk-size', label: '幹線サイズ', title: '幹線サイズ選定', description: '設計電流の許容電流(IV・CVT)と電圧降下の両方を満たす最小の太さを選ぶ' },
    ],
  },
  {
    id: 'exterior-design',
    label: '外構設計',
    title: '外構設計',
    description: '',
    subTabs: [
      { id: 'plant-selection', label: '植栽選定', title: '植栽選定', description: '条件に合った樹種を検索・選定' },
      { id: 'exterior-rainwater', label: '外構雨水', title: '外構雨水', description: '雨水管渠の排水能力（マニング公式）と、埋設管が上を通る車に耐えるか（耐荷重）を判定' },
      { id: 'slope-calc', label: '勾配計算', title: '勾配計算', description: '高低差・水平距離・勾配の換算(% / 1:n / 角度 / 寸)と、傾斜路・車路・水勾配の基準' },
      { id: 'pavement', label: '舗装設計', title: '舗装設計', description: 'アスファルト舗装の構成を TA 法（舗装設計便覧）で決める。使われ方と路床の CBR から必要な厚さを出し、構成を判定' },
    ],
  },
];

/** 構造フローは構造設計者のレビューが済むまで出さない(src/lib/forceFlowGate.ts) */
export const DESIGN_TOOL_MENU: DesignToolCategory[] = ALL_MENU.map((c) => ({
  ...c,
  subTabs: c.subTabs.filter((t) => t.id !== 'force-flow' || FORCE_FLOW_PUBLIC),
}));
