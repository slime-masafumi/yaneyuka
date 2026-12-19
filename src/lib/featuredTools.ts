import { FORCE_FLOW_PUBLIC } from './forceFlowGate';

/** よく使う設計ツール 8 本(分野の略称・図・短い説明) */
export const FAVORITES: Array<{ cat: string; sub: string; tag: string; art: string; desc: string }> = [
  { cat: 'detail-design', sub: 'glass-thickness', tag: '意匠', art: 'glass', desc: '風圧力に対する板厚' },
  { cat: 'detail-design', sub: 'condensation', tag: '意匠', art: 'condensation', desc: '温度分布と露点' },
  { cat: 'detail-design', sub: 'building-rainwater', tag: '意匠', art: 'roof-water', desc: '軒樋・ルーフドレン' },
  // 構造フローは公開前(src/lib/forceFlowGate.ts)。それまでは荷重計算を出す
  FORCE_FLOW_PUBLIC
    ? { cat: 'structural-design', sub: 'force-flow', tag: '構造', art: 'load', desc: '力の流れを実寸で' }
    : { cat: 'structural-design', sub: 'load-calc', tag: '構造', art: 'load', desc: '固定・積載・積雪' },
  { cat: 'structural-design', sub: 'section', tag: '構造', art: 'section', desc: '断面二次モーメント等' },
  { cat: 'mechanical', sub: 'vent-24h', tag: '設備', art: 'ventilation', desc: 'シックハウス対策の換気量' },
  { cat: 'mechanical', sub: 'vent-occupancy', tag: '設備', art: 'occupancy', desc: '在室人数から' },
  { cat: 'electrical', sub: 'elec-capacity', tag: '電気', art: 'electrical', desc: '受電・契約電力の目安' },
];
