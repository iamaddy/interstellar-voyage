import * as THREE from 'three';
import { tunnelCenter } from './blackhole.js';

export const ARCHIVE = [
  { id: 'earth', name: '地球', en: 'EARTH', ly: '0 光年', info: '人类文明的摇篮。尘暴与作物枯萎正吞噬着它的未来，我们不得不离开。', st: [['半径', '6,371 km'], ['大气', '氮 78% · 氧 21%'], ['状态', '宜居度衰退']] },
  { id: 'moon', name: '月球', en: 'THE MOON', ly: '1.3 光秒', info: '地球唯一的天然卫星，表面布满撞击坑与玄武岩月海。飞船借助它的引力完成第一次轨道修正。', st: [['半径', '1,737 km'], ['重力', '0.17 g'], ['大气', '无']] },
  { id: 'k17', name: 'K-17 小行星', en: 'ASTEROID K-17', ly: '22 光分', info: '主带中一颗直径约 900 公里的矮行星，富含水冰与金属，可作为未来航线的补给站。', st: [['直径', '≈ 900 km'], ['组成', '碳质 · 水冰'], ['自转', '9.1 h']] },
  { id: 'saturn', name: '土星', en: 'SATURN', ly: '1.3 光时', info: '巨大的气态行星，环系宽达 28 万公里，主要由冰晶构成。飞船在这里完成了引力弹弓加速。', st: [['半径', '58,232 km'], ['环系', '冰晶 · 岩屑'], ['卫星', '146 颗']] },
  { id: 'titan', name: '土卫六', en: 'TITAN', ly: '1.3 光时', info: '被浓厚橙色雾霾包裹的卫星，地表存在液态甲烷湖泊。', st: [['半径', '2,575 km'], ['大气', '氮 95%'], ['温度', '−179 °C']] },
  { id: 'helios', name: '赫利俄斯星云', en: 'HELIOS NEBULA', ly: '0.6 光年', info: '一片发光的分子云。三个引力异常信号在星云深处交汇，指向一处隐藏的时空入口。', st: [['跨度', '≈ 4 光年'], ['成分', '氢 · 尘埃'], ['温度', '8,000 K']] },
  { id: 'tartarus', name: '塔耳塔洛斯', en: 'TARTARUS · 超大质量黑洞', ly: '1.9 光年', info: '一个高速自旋的超大质量黑洞。在它附近，飞船上的一小时相当于地球上的数年。', st: [['质量', '≈ 1 亿倍太阳'], ['事件视界', '≈ 3 亿 km'], ['吸积盘', '数百万 K']] },
  { id: 'gate', name: '双子门虫洞', en: 'GEMINI GATE · WORMHOLE', ly: '1.9 光年', info: '一个稳定的球形虫洞，像一扇通往另一个星系的窗。它显然不是自然形成的。', st: [['直径', '≈ 2 km'], ['稳定性', '稳定'], ['出口', '未知星系']] },
  { id: 'eden', name: '新伊甸', en: 'NOVA EDEN', ly: '约 26 亿光年', habitable: true, info: '一颗被海洋覆盖的类地行星，拥有山脉、云层与富氧大气。人类的新家园。', st: [['海洋覆盖', '71%'], ['大气', '氧 21% · 氮 77%'], ['表面均温', '18 °C'], ['重力', '1.04 g']] },
];

const fmt = n => Math.round(n).toLocaleString('en-US');

export const CHAPTERS = [
  {
    n: '第一章', title: '离开地球', en: 'LEAVING EARTH', sys: '太阳系 · 地月空间', sky: 'earth', mood: 'space',
    sun: { dir: [0.55, 0.2, -0.8], color: [1.0, 0.93, 0.82], light: 3.4, size: 1700 },
    cruise: 62, boostAdd: 72, len: 7800, boundR: 700,
    enemies: { max: 1, every: 24, first: Infinity, hp: 4, fire: 3.0, dmg: 6, stay: 16, cone: 0.28 },
    tutorial: true, checkpoints: [{ at: 0.72, name: '月球轨道' }],
    objective: '飞离地球轨道 · 掠过月球 · 进入深空',
    dist: p => fmt(420 + p * 1199580) + ' km',
    build(c) {
      c.planet({ type: 'terran', radius: 1600, seed: 1.7, atmo: 0.035, atmoCol: [0.30, 0.56, 1.0], city: 1.4, clouds: 0.1, spin: 0.005 }, [0, -1880, -900], { gm: 1.6e7, name: '地球', archive: 'earth', crash: '飞船坠入了地球大气层' });
      c.planet({ type: 'moon', radius: 330, seed: 4.2, spin: 0.002 }, [-760, 260, -6300], { gm: 1.2e6, name: '月球', archive: 'moon', crash: '飞船撞上了月球表面', archiveR: 1800 });
      c.hazards({ kind: 'debris', count: 110, color: 0x9aa0a8, metal: 0.85, rough: 0.38, minS: 0.8, maxS: 3.4, fieldR: 200, damage: 14, bigChance: 0, drift: 1.5 });
      c.energy({ count: 60 });
    },
    update(W) { if (W.progress >= 1) W.complete(); },
  },
  {
    n: '第二章', title: '死亡陨石带', en: 'THE ASTEROID BELT', sys: '太阳系 · 主小行星带', sky: 'belt', mood: 'tense',
    sun: { dir: [-0.35, 0.3, -0.88], color: [1.0, 0.9, 0.78], light: 2.6, size: 900 },
    cruise: 64, boostAdd: 70, len: 8600, boundR: 420,
    enemies: { max: 2, every: 11, first: 16, hp: 6, fire: 2.2, dmg: 7 },
    checkpoints: [{ at: 0.5, name: '陨石带中段' }],
    objective: '穿越密集陨石群 · 留意橙色预警的陨石',
    dist: p => (2.20 + p * 0.95).toFixed(2) + ' AU',
    build(c) {
      c.planet({ type: 'moon', radius: 520, seed: 8.8, spin: 0.01, amb: 0.01 }, [980, 140, -4400], { gm: 1.5e6, name: 'K-17', archive: 'k17', crash: '飞船撞上了矮行星 K-17', archiveR: 1600 });
      c.hazards({ kind: 'rock', count: 950, color: 0x7a7066, minS: 1.2, maxS: 10, fieldR: 260, damage: 22, bigChance: 0.025, bigS: 36, drift: 3, safe: 900 });
      c.energy({ count: 70 });
    },
    update(W) {
      if (W.progress >= 1) W.complete();
    },
  },
  {
    n: '第三章', title: '土星之环', en: "SATURN'S RINGS", sys: '太阳系 · 土星轨道', sky: 'saturn', mood: 'space',
    sun: { dir: [-0.55, 0.42, -0.72], color: [1.0, 0.9, 0.78], light: 2.6, size: 520 },
    cruise: 66, boostAdd: 70, len: 11800, boundR: 1100,
    enemies: { max: 2, every: 10, first: 10, hp: 6, fire: 2.1, dmg: 7 },
    // entry window at 1.4 Saturn radii on the near side; the route chevrons pass through its centre
    gate: { pos: [384, -112, -5600], r: 60 },
    guide: (z, o) => { const k = Math.exp(-(((z + 5600) / 2300) ** 2)); o.x = 384 * k; o.y = -112 * k; return o; },
    objective: '穿过土星旁的<b>切入窗口</b> · 越居中弹弓加速越多',
    dist: p => (9.40 + p * 0.3).toFixed(2) + ' AU',
    build(c) {
      const sat = c.planet({ type: 'gas', radius: 1500, seed: 2.4, atmo: 0.02, atmoCol: [0.95, 0.82, 0.6], spin: 0.02, tilt: 0.32, rings: { inner: 1.25, outer: 2.4 } }, [2400, -700, -5600], { gm: 1.0e8, name: '土星', archive: 'saturn', crash: '飞船坠入了土星云层', sling: 2.15, archiveR: 4500 });
      c.planet({ type: 'titan', radius: 240, seed: 6.1, atmo: 0.07, atmoCol: [1.0, 0.62, 0.28], spin: 0.003 }, [-1000, 420, -9300], { gm: 8e5, name: '土卫六', archive: 'titan', crash: '飞船撞上了土卫六', archiveR: 1500 });
      c.hazards({ kind: 'ice', count: 320, color: 0xdbe7f2, rough: 0.28, metal: 0.1, minS: 0.7, maxS: 5, fieldR: 240, damage: 16, bigChance: 0.02, bigS: 14, drift: 1 });
      c.energy({ count: 60 });
      c.state.sat = sat;
    },
    update(W) {
      if (W.progress >= 1) W.complete();
    },
  },
  {
    n: '第四章', title: '星云迷航', en: 'LOST IN THE NEBULA', sys: '赫利俄斯星云', sky: 'nebula', mood: 'space', skyGain: 1.2,
    sun: { dir: [0.2, 0.6, -0.7], color: [1.0, 0.75, 0.6], light: 1.4, size: 0 },
    cruise: 64, boostAdd: 70, len: 99999, boundR: 900,
    enemies: { max: 3, every: 9, first: 8, hp: 6, fire: 2.0, dmg: 8, wave: 2 },
    objective: '追踪 <b>3</b> 个引力异常信号 · 锁定虫洞坐标',
    dist: (p, W) => (0.58 + W.travel * 0.000004).toFixed(4) + ' 光年',
    build(c) {
      c.nebula(170, { len: 16000, r: 1300, minS: 420, maxS: 1500 }, [[0.9, 0.42, 0.38], [0.32, 0.62, 0.72], [1.0, 0.72, 0.42], [0.55, 0.38, 0.62]]);
      c.hazards({ kind: 'rock', count: 240, color: 0x5d5750, minS: 1, maxS: 6, fieldR: 300, damage: 18, bigChance: 0.01, drift: 2 });
      c.energy({ count: 60 });
      c.beacons(3);
      c.archiveNow('helios', 4);
    },
    update(W) {
      if (W.state.found >= 3 && !W.state.done) { W.state.done = true; W.toast('虫洞坐标已锁定', 'COORDINATES LOCKED'); W.later(3.2, () => W.complete()); }
    },
  },
  {
    n: '第五章', title: '黑洞边缘', en: 'THE EDGE OF TARTARUS', sys: '塔耳塔洛斯 · 黑洞', sky: 'hole', mood: 'hole',
    sun: { dir: [0.8, 0.0, -0.6], color: [1.0, 0.7, 0.4], light: 2.0, size: 0 },
    cruise: 70, boostAdd: 78, len: 11000, boundR: 2000,
    enemies: { max: 2, every: 11, first: 10, hp: 7, fire: 2.0, dmg: 8 },
    // route bends away from the black hole, then lines up with the wormhole
    guide: (z, o) => { const u = Math.min(1, Math.max(0, -z / 11200)); o.x = -560 * Math.exp(-(((z + 5600) / 2800) ** 2)) - 260 * u ** 3; o.y = 120 * u ** 2; return o; },
    guideGain: 2, checkpoints: [{ at: 0.24, name: '黑洞外围' }, { at: 0.72, name: '黑洞后方' }],
    objective: '沿蓝色航标绕过黑洞外侧 · 抵达远方的虫洞',
    dist: p => (1.90 + p * 0.004).toFixed(3) + ' 光年',
    build(c) {
      c.blackhole({ rs: 110, pos: [950, -80, -5400], gm: 1.3e7 });
      c.wormhole({ radius: 150, pos: [-260, 120, -11200] });
      c.hazards({ kind: 'rock', count: 160, color: 0x544a42, minS: 1, maxS: 5, fieldR: 320, damage: 18, bigChance: 0, drift: 2 });
      c.energy({ count: 60 });
    },
    update(W) {},
  },
  {
    n: '第六章', title: '时空之外', en: 'BEYOND SPACETIME', sys: '虫洞内部', sky: 'tunnel', mood: 'tense', tunnel: true,
    sun: { dir: [0, 0, -1], color: [0.8, 0.9, 1.0], light: 1.6, size: 0 },
    cruise: 150, boostAdd: 60, len: 9200, boundR: 9999,
    checkpoints: [{ at: 0.5, name: '通道中段' }],
    objective: '跟随航道中心 · 避开引力奇点',
    dist: p => '∞',
    build(c) {
      c.tunnel();
      c.hazards({ kind: 'sing', count: 46, minS: 2.5, maxS: 6.5, fieldR: 26, damage: 20, bigChance: 0, drift: 0.5, axis: tunnelCenter, ahead: [200, 2600] });
      c.energy({ count: 50, axis: tunnelCenter, spread: 14 });
    },
    update(W) { if (W.progress >= 1) W.complete(); },
  },
  {
    n: '第七章', title: '新世界', en: 'A NEW WORLD', sys: '未知星系 · KX-7', sky: 'eden', mood: 'wonder',
    sun: { dir: [0.82, 0.32, 0.05], color: [1.0, 0.9, 0.74], light: 3.2, size: 1500 },
    cruise: 68, boostAdd: 70, len: 99999, boundR: 1600,
    objective: '靠近未知行星 · 进入环绕轨道',
    dist: p => '26.1 亿光年',
    build(c) {
      c.state.eden = c.planet({ type: 'eden', radius: 2100, seed: 3.3, atmo: 0.04, atmoCol: [0.36, 0.62, 1.0], clouds: 0.02, spin: 0.004 }, [-500, -1300, -10200], { gm: 2e7, name: '未知行星', crash: '飞船坠入了行星大气层', noArchive: true });
      c.planet({ type: 'ice', radius: 270, seed: 5.7, spin: 0.003 }, [1500, 700, -5200], { gm: 5e5, name: '冰卫星', crash: '飞船撞上了冰卫星' });
      c.planet({ type: 'gas', radius: 5200, seed: 7.9, atmo: 0.02, atmoCol: [0.6, 0.75, 1.0], spin: 0.01, tilt: -0.5, rings: { inner: 1.3, outer: 2.1 } }, [14000, 4200, -36000], { gm: 0, name: '' });
      c.hazards({ kind: 'ice', count: 140, color: 0xd6e2ee, rough: 0.3, metal: 0.1, minS: 0.7, maxS: 4, fieldR: 240, damage: 14, bigChance: 0, drift: 1 });
      c.energy({ count: 40 });
    },
    update(W) {
      const e = W.state.eden;
      if (!e || W.state.done) return;
      const d = W.ship.pos.distanceTo(e.group.position);
      if (d < e.radius * 1.55) { W.state.done = true; W.discover(); }
    },
  },
];

// Title-screen vista: the black hole, seen from a slow orbit
export const MENU = {
  sky: 'hole', sun: { dir: [0.8, 0.1, -0.6], color: [1, 0.75, 0.5], light: 1.6, size: 0 }, mood: 'menu', menu: true,
  build(c) { c.blackhole({ rs: 100, pos: [0, 0, 0], gm: 0, menu: true }); },
};

export const tmpV = new THREE.Vector3();
