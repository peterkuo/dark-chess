'use strict';

// Curated Taiwan Dark Chess classic endgames and full study games.
// Every startCode and move sequence is validated by tests/dark-chess.test.mjs.
const DarkChessClassics = (() => {
  const ITEMS = [
    {
      id: 'pawn-slays-general',
      category: 'endgame',
      title: {
        'zh-TW': '兵卒擒將・以小博大',
        'zh-CN': '兵卒擒将・以小博大',
        en: 'Pawn Slays General'
      },
      summary: {
        'zh-TW': '紅兵直接威脅黑將，利用「兵吃將、將不可吃兵」完成一擊必殺。',
        'zh-CN': '红兵直接威胁黑将，利用“兵吃将、将不可吃兵”完成一击必杀。',
        en: 'Red Pawn captures the Black General directly, exploiting the classic Giant-Killer rule.'
      },
      startCode: 'DC1|..k...../..P...../......../....K...|r|-|0|c0del50f1|',
      moves: ['C2xC1']
    },
    {
      id: 'cannon-screen-strike',
      category: 'endgame',
      title: {
        'zh-TW': '隔山打牛・砲架狙殺',
        'zh-CN': '隔山打牛・炮架狙杀',
        en: 'Cannon Screen Strike'
      },
      summary: {
        'zh-TW': '紅炮借中路棋子當砲架，遠距飛吃黑將鎖定勝局。',
        'zh-CN': '红炮借中路棋子当炮架，远距飞吃黑将锁定胜局。',
        en: 'Red Cannon jumps over a single screen piece to capture the Black General from afar.'
      },
      startCode: 'DC1|C..p...k/......../....R.../........|r|-|0|c0del50f1|',
      moves: ['A1xH1', 'D1-D2', 'E3-E2', 'D2-C2', 'E2-D2']
    },
    {
      id: 'twin-chariots-trap',
      category: 'endgame',
      title: {
        'zh-TW': '雙俥封角・絕殺困馬',
        'zh-CN': '双车封角・绝杀困马',
        en: 'Twin Chariots Corner Trap'
      },
      summary: {
        'zh-TW': '雙俥聯手壓縮黑馬逃生格，三步收網無路可退。',
        'zh-CN': '双车联手压缩黑马逃生格，三步收网无路可退。',
        en: 'Two Red Chariots coordinate to trap the Black Horse in the corner.'
      },
      startCode: 'DC1|n......./..R...../.R....../........|r|-|0|c0del50f1|',
      moves: ['C2-B2', 'A1-A2', 'B3-A3', 'A2-A1', 'B2-B1', 'A1-A2', 'A3xA2']
    },
    {
      id: 'cannon-chain-double',
      category: 'tactic',
      title: {
        'zh-TW': '連環炮雙殺（砲連吃）',
        'zh-CN': '连环炮双杀（炮连吃）',
        en: 'Double Cannon Chain Capture'
      },
      summary: {
        'zh-TW': '開啟「砲連吃」規則時，紅炮一回合連續隔子跳吃黑將與黑車。',
        'zh-CN': '开启“炮连吃”规则时，红炮一回合连续隔子跳吃黑将与黑车。',
        en: 'With Cannon Chain enabled, Red Cannon jumps twice in a single turn.'
      },
      startCode: 'DC1|C.P.k.../......../....p.../....r...|r|-|0|c1del50f1|',
      moves: ['A1xE1', 'E1xE4']
    },
    {
      id: 'advisor-corner-squeeze',
      category: 'endgame',
      title: {
        'zh-TW': '紅仕逼角・單騎制勝',
        'zh-CN': '红仕逼角・单骑制胜',
        en: 'Advisor Corner Squeeze'
      },
      summary: {
        'zh-TW': '紅仕搭配紅相切斷退路，將黑車逼入死角吃掉。',
        'zh-CN': '红仕搭配红相切断退路，将黑车逼入死角吃掉。',
        en: 'Red Advisor and Elephant cut off escape squares to capture the Black Chariot.'
      },
      startCode: 'DC1|r.A...../..B...../......../........|r|-|0|c0del50f1|',
      moves: ['C1-B1', 'A1-A2', 'B1-A1', 'A2-A3', 'C2-B2', 'A3-A4', 'B2-B3']
    },
    {
      id: 'dark-cannon-ambush',
      category: 'tactic',
      title: {
        'zh-TW': '暗吃奇襲・隔子翻打',
        'zh-CN': '暗吃奇袭・隔子翻打',
        en: 'Dark Cannon Ambush'
      },
      summary: {
        'zh-TW': '台灣暗吃規則示範：紅炮隔子直打暗子，翻開為黑將當場擊落。',
        'zh-CN': '台湾暗吃规则示范：红炮隔子直打暗子，翻开为黑将当场击落。',
        en: 'Taiwan Dark Capture: Red Cannon shoots a face-down square over a screen and eliminates the Black General.'
      },
      startCode: 'DC1|C..P..?k./......../....K.../....p...|r|-|0|c0del50f1|',
      moves: ['A1*G1']
    },
    {
      id: 'opening-center-flip',
      category: 'opening',
      title: {
        'zh-TW': '實戰名局・中腹首翻攻防',
        'zh-CN': '实战名局・中腹首翻攻防',
        en: 'Master Game: Center Opening'
      },
      summary: {
        'zh-TW': '示範標準台灣暗棋開局：首翻定色、避開危險鄰格翻子與砲架搶先。',
        'zh-CN': '示范标准台湾暗棋开局：首翻定色、避开危险邻格翻子与炮架抢先。',
        en: 'Classic opening demonstrating first-flip color assignment, safe flipping, and cannon tempo.'
      },
      startCode: 'DC1|?P?p?N?n?R?r?B?b/?C?c?A?a?K?k?P?p/?p?P?n?N?r?R?b?B/?c?C?a?A?P?p?P?p|-|-|0|c0del50f1|',
      moves: ['F:D2', 'F:E2', 'F:C2', 'F:F2', 'F2xE2', 'F:B2', 'F:G2', 'C2xD2']
    },
    {
      id: 'general-vs-chariot-pawn',
      category: 'endgame',
      title: {
        'zh-TW': '帥避卒鋒・以車護駕',
        'zh-CN': '帅避卒锋・以车护驾',
        en: 'Guard the General'
      },
      summary: {
        'zh-TW': '黑卒逼近紅帥！紅方先以俥清卒，化解被兵卒絕殺的危機。',
        'zh-CN': '黑卒逼近红帅！红方先以车清卒，化解被兵卒绝杀的危机。',
        en: 'Black Pawn threatens the Red General; Red Chariot eliminates the Pawn immediately.'
      },
      startCode: 'DC1|..K.p.../....R.../......../.....a..|r|-|0|c0del50f1|',
      moves: ['E2xE1', 'F4-F3', 'C1-D1', 'F3-E3', 'D1-D2']
    }
  ];

  function localized(obj, lang) {
    if (!obj) return '';
    return obj[lang] || obj['zh-TW'] || obj.en || '';
  }

  return { ITEMS, localized };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DarkChessClassics;
}
