/**
 * Original author: Keywos
 * Modified by: foriLLL (2025-08-08), refactored & bugfixed
 * 用法：Sub-Store 脚本操作添加，参数以 # 开头，多个参数用 & 连接，禁用缓存追加 #noCache
 *
 *** 主要参数
 * [in=]          指定输入识别类型：zh/cn(中文), flag/gq(国旗), quan(英文全称), en/us(英文简写)
 *                默认自动按 zh -> flag -> quan -> en 顺序识别
 * [out=]         指定输出格式：zh/cn, en/us, flag/gq, quan（默认 zh）
 * [nm]           保留未匹配到地区的节点
 *
 *** 分隔符与前缀参数
 * [fgf=]         前缀/国旗/标签分隔符（默认空格）
 * [sn=]          地区与序号分隔符（默认空格）
 * [one]          清理单节点地区的 01 序号
 * [flag]         节点前添加国旗
 * [name=]        添加机场名称前缀
 * [nf]           将 name= 前缀放在最前面（国旗之前）
 *
 *** 保留与过滤参数
 * [blkey=...]    保留自定义关键词（区分大小写），用 + 分隔；支持替换语法 原词>新词
 * [blgd]         保留固定标签（家宽、IPLC、上标倍率等），支持多标签共存
 * [bl]           正则保留倍率标识（原样保留小数位，含 1.0×、0×）
 * [nx]           仅保留 1 倍率与无倍率节点
 * [blnx]         仅保留高倍率节点（> 1x）
 * [clear]        清理广告/过期/限速等无效节点
 * [blpx]         将含特殊标识/倍率的节点分组排至末尾
 * [fkey=...]     仅保留名称（含协议类型/订阅名）包含任一关键词的节点（不区分大小写，+ 分隔），在编号前执行
 * [blockquic=]   on 阻止 QUIC；off 不阻止；不传则移除该属性
 * [add_type=]    是否追加节点协议类型（默认 true，传 false 或 0 关闭）
 * [add_sub_name] 是否追加订阅名称（默认 false）
 */

const inArg = typeof $arguments !== "undefined" ? $arguments : {};

const parseBool = (val, defaultVal = false) => {
  if (val === undefined) return defaultVal;
  if (typeof val === "boolean") return val;
  return !["false", "0", ""].includes(String(val).trim().toLowerCase());
};

const safeDecode = (val, defaultVal = "") => {
  if (val === undefined) return defaultVal;
  try {
    return decodeURIComponent(String(val));
  } catch {
    return String(val);
  }
};

const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// 布尔参数
const nx = parseBool(inArg.nx, false);
const bl = parseBool(inArg.bl, false);
const nf = parseBool(inArg.nf, false);
const blgd = parseBool(inArg.blgd, false);
const blpx = parseBool(inArg.blpx, false);
const blnx = parseBool(inArg.blnx, false);
const numone = parseBool(inArg.one, false);
const clear = parseBool(inArg.clear, false);
const addflag = parseBool(inArg.flag, false);
const nm = parseBool(inArg.nm, false);
const add_sub_name = parseBool(inArg.add_sub_name, false);
const add_type = parseBool(inArg.add_type, true);

// 字符串参数
const FGF = safeDecode(inArg.fgf, " ");
const XHFGF = safeDecode(inArg.sn, " ");
const FNAME = safeDecode(inArg.name, "");
const BLKEY = safeDecode(inArg.blkey, "");
const FKEY = safeDecode(inArg.fkey, "");
const blockquic = safeDecode(inArg.blockquic, "");

const nameMap = {
  cn: "cn",
  zh: "cn",
  us: "us",
  en: "us",
  quan: "quan",
  gq: "gq",
  flag: "gq",
};
const inname = nameMap[inArg.in] || "";
const outputName = nameMap[inArg.out] || "cn";

// prettier-ignore
const FG = ['🇭🇰','🇲🇴','🇹🇼','🇯🇵','🇰🇷','🇸🇬','🇺🇸','🇬🇧','🇫🇷','🇩🇪','🇦🇺','🇦🇪','🇦🇫','🇦🇱','🇩🇿','🇦🇴','🇦🇷','🇦🇲','🇦🇹','🇦🇿','🇧🇭','🇧🇩','🇧🇾','🇧🇪','🇧🇿','🇧🇯','🇧🇹','🇧🇴','🇧🇦','🇧🇼','🇧🇷','🇻🇬','🇧🇳','🇧🇬','🇧🇫','🇧🇮','🇰🇭','🇨🇲','🇨🇦','🇨🇻','🇰🇾','🇨🇫','🇹🇩','🇨🇱','🇨🇴','🇰🇲','🇨🇬','🇨🇩','🇨🇷','🇭🇷','🇨🇾','🇨🇿','🇩🇰','🇩🇯','🇩🇴','🇪🇨','🇪🇬','🇸🇻','🇬🇶','🇪🇷','🇪🇪','🇪🇹','🇫🇯','🇫🇮','🇬🇦','🇬🇲','🇬🇪','🇬🇭','🇬🇷','🇬🇱','🇬🇹','🇬🇳','🇬🇾','🇭🇹','🇭🇳','🇭🇺','🇮🇸','🇮🇳','🇮🇩','🇮🇷','🇮🇶','🇮🇪','🇮🇲','🇮🇱','🇮🇹','🇨🇮','🇯🇲','🇯🇴','🇰🇿','🇰🇪','🇰🇼','🇰🇬','🇱🇦','🇱🇻','🇱🇧','🇱🇸','🇱🇷','🇱🇾','🇱🇹','🇱🇺','🇲🇰','🇲🇬','🇲🇼','🇲🇾','🇲🇻','🇲🇱','🇲🇹','🇲🇷','🇲🇺','🇲🇽','🇲🇩','🇲🇨','🇲🇳','🇲🇪','🇲🇦','🇲🇿','🇲🇲','🇳🇦','🇳🇵','🇳🇱','🇳🇿','🇳🇮','🇳🇪','🇳🇬','🇰🇵','🇳🇴','🇴🇲','🇵🇰','🇵🇦','🇵🇾','🇵🇪','🇵🇭','🇵🇹','🇵🇷','🇶🇦','🇷🇴','🇷🇺','🇷🇼','🇸🇲','🇸🇦','🇸🇳','🇷🇸','🇸🇱','🇸🇰','🇸🇮','🇸🇴','🇿🇦','🇪🇸','🇱🇰','🇸🇩','🇸🇷','🇸🇿','🇸🇪','🇨🇭','🇸🇾','🇹🇯','🇹🇿','🇹🇭','🇹🇬','🇹🇴','🇹🇹','🇹🇳','🇹🇷','🇹🇲','🇻🇮','🇺🇬','🇺🇦','🇺🇾','🇺🇿','🇻🇪','🇻🇳','🇾🇪','🇿🇲','🇿🇼','🇦🇩','🇷🇪','🇵🇱','🇬🇺','🇻🇦','🇱🇮','🇨🇼','🇸🇨','🇦🇶','🇬🇮','🇨🇺','🇫🇴','🇦🇽','🇧🇲','🇹🇱'];
// prettier-ignore
const EN = ['HK','MO','TW','JP','KR','SG','US','GB','FR','DE','AU','AE','AF','AL','DZ','AO','AR','AM','AT','AZ','BH','BD','BY','BE','BZ','BJ','BT','BO','BA','BW','BR','VG','BN','BG','BF','BI','KH','CM','CA','CV','KY','CF','TD','CL','CO','KM','CG','CD','CR','HR','CY','CZ','DK','DJ','DO','EC','EG','SV','GQ','ER','EE','ET','FJ','FI','GA','GM','GE','GH','GR','GL','GT','GN','GY','HT','HN','HU','IS','IN','ID','IR','IQ','IE','IM','IL','IT','CI','JM','JO','KZ','KE','KW','KG','LA','LV','LB','LS','LR','LY','LT','LU','MK','MG','MW','MY','MV','ML','MT','MR','MU','MX','MD','MC','MN','ME','MA','MZ','MM','NA','NP','NL','NZ','NI','NE','NG','KP','NO','OM','PK','PA','PY','PE','PH','PT','PR','QA','RO','RU','RW','SM','SA','SN','RS','SL','SK','SI','SO','ZA','ES','LK','SD','SR','SZ','SE','CH','SY','TJ','TZ','TH','TG','TO','TT','TN','TR','TM','VI','UG','UA','UY','UZ','VE','VN','YE','ZM','ZW','AD','RE','PL','GU','VA','LI','CW','SC','AQ','GI','CU','FO','AX','BM','TL'];
// prettier-ignore
const ZH = ['香港','澳门','台湾','日本','韩国','新加坡','美国','英国','法国','德国','澳大利亚','阿联酋','阿富汗','阿尔巴尼亚','阿尔及利亚','安哥拉','阿根廷','亚美尼亚','奥地利','阿塞拜疆','巴林','孟加拉国','白俄罗斯','比利时','伯利兹','贝宁','不丹','玻利维亚','波斯尼亚和黑塞哥维那','博茨瓦纳','巴西','英属维京群岛','文莱','保加利亚','布基纳法索','布隆迪','柬埔寨','喀麦隆','加拿大','佛得角','开曼群岛','中非共和国','乍得','智利','哥伦比亚','科摩罗','刚果(布)','刚果(金)','哥斯达黎加','克罗地亚','塞浦路斯','捷克','丹麦','吉布提','多米尼加共和国','厄瓜多尔','埃及','萨尔瓦多','赤道几内亚','厄立特里亚','爱沙尼亚','埃塞俄比亚','斐济','芬兰','加蓬','冈比亚','格鲁吉亚','加纳','希腊','格陵兰','危地马拉','几内亚','圭亚那','海地','洪都拉斯','匈牙利','冰岛','印度','印尼','伊朗','伊拉克','爱尔兰','马恩岛','以色列','意大利','科特迪瓦','牙买加','约旦','哈萨克斯坦','肯尼亚','科威特','吉尔吉斯斯坦','老挝','拉脱维亚','黎巴嫩','莱索托','利比里亚','利比亚','立陶宛','卢森堡','马其顿','马达加斯加','马拉维','马来','马尔代夫','马里','马耳他','毛利塔尼亚','毛里求斯','墨西哥','摩尔多瓦','摩纳哥','蒙古','黑山共和国','摩洛哥','莫桑比克','缅甸','纳米比亚','尼泊尔','荷兰','新西兰','尼加拉瓜','尼日尔','尼日利亚','朝鲜','挪威','阿曼','巴基斯坦','巴拿马','巴拉圭','秘鲁','菲律宾','葡萄牙','波多黎各','卡塔尔','罗马尼亚','俄罗斯','卢旺达','圣马力诺','沙特阿拉伯','塞内加尔','塞尔维亚','塞拉利昂','斯洛伐克','斯洛文尼亚','索马里','南非','西班牙','斯里兰卡','苏丹','苏里南','斯威士兰','瑞典','瑞士','叙利亚','塔吉克斯坦','坦桑尼亚','泰国','多哥','汤加','特立尼达和多巴哥','突尼斯','土耳其','土库曼斯坦','美属维尔京群岛','乌干达','乌克兰','乌拉圭','乌兹别克斯坦','委内瑞拉','越南','也门','赞比亚','津巴布韦','安道尔','留尼汪','波兰','关岛','梵蒂冈','列支敦士登','库拉索','塞舌尔','南极','直布罗陀','古巴','法罗群岛','奥兰群岛','百慕达','东帝汶'];
// prettier-ignore
const QC = ['Hong Kong','Macao','Taiwan','Japan','Korea','Singapore','United States','United Kingdom','France','Germany','Australia','United Arab Emirates','Afghanistan','Albania','Algeria','Angola','Argentina','Armenia','Austria','Azerbaijan','Bahrain','Bangladesh','Belarus','Belgium','Belize','Benin','Bhutan','Bolivia','Bosnia and Herzegovina','Botswana','Brazil','British Virgin Islands','Brunei','Bulgaria','Burkina Faso','Burundi','Cambodia','Cameroon','Canada','Cape Verde','Cayman Islands','Central African Republic','Chad','Chile','Colombia','Comoros','Congo-Brazzaville','Congo-Kinshasa','Costa Rica','Croatia','Cyprus','Czech Republic','Denmark','Djibouti','Dominican Republic','Ecuador','Egypt','El Salvador','Equatorial Guinea','Eritrea','Estonia','Ethiopia','Fiji','Finland','Gabon','Gambia','Georgia','Ghana','Greece','Greenland','Guatemala','Guinea','Guyana','Haiti','Honduras','Hungary','Iceland','India','Indonesia','Iran','Iraq','Ireland','Isle of Man','Israel','Italy','Ivory Coast','Jamaica','Jordan','Kazakhstan','Kenya','Kuwait','Kyrgyzstan','Laos','Latvia','Lebanon','Lesotho','Liberia','Libya','Lithuania','Luxembourg','Macedonia','Madagascar','Malawi','Malaysia','Maldives','Mali','Malta','Mauritania','Mauritius','Mexico','Moldova','Monaco','Mongolia','Montenegro','Morocco','Mozambique','Myanmar','Namibia','Nepal','Netherlands','New Zealand','Nicaragua','Niger','Nigeria','North Korea','Norway','Oman','Pakistan','Panama','Paraguay','Peru','Philippines','Portugal','Puerto Rico','Qatar','Romania','Russia','Rwanda','San Marino','Saudi Arabia','Senegal','Serbia','Sierra Leone','Slovakia','Slovenia','Somalia','South Africa','Spain','Sri Lanka','Sudan','Suriname','Swaziland','Sweden','Switzerland','Syria','Tajikistan','Tanzania','Thailand','Togo','Tonga','Trinidad and Tobago','Tunisia','Turkey','Turkmenistan','U.S. Virgin Islands','Uganda','Ukraine','Uruguay','Uzbekistan','Venezuela','Vietnam','Yemen','Zambia','Zimbabwe','Andorra','Reunion','Poland','Guam','Vatican','Liechtenstein','Curacao','Seychelles','Antarctica','Gibraltar','Cuba','Faroe Islands','Aland Islands','Bermuda','Timor-Leste'];

// 特殊格式排序用正则（兼容 fgf=_）
const specialRegex = [
  /(?<![A-Za-z0-9])\d+(?:\.\d+)?\s*[×xX倍]/,
  /(?<![A-Za-z0-9])(IPLC|IEPL|Kern|Edge|Pro|Std|Exp|Biz|Fam|Game|Buy|Zx|LB)(?![A-Za-z0-9])/i,
];

// 无用节点清理正则（收窄“群”并为英文词加词边界）
const nameclear =
  /(限速|套餐|到期|有效|剩余|版本|已用|过期|失联|测试|官方|网址|备用|群组|TG群|交流群|电报群|客服|网站|获取|订阅|下次|官址|联系|邮箱|工单|学术|\b(TEST|USE|USED|TOTAL|EXPIRE|EMAIL)\b)/i;

// 固定标签保留规则
const fixedTagRules = [
  [/ˣ²/, "2×"], [/ˣ³/, "3×"], [/ˣ⁴/, "4×"], [/ˣ⁵/, "5×"], [/ˣ⁶/, "6×"],
  [/ˣ⁷/, "7×"], [/ˣ⁸/, "8×"], [/ˣ⁹/, "9×"], [/ˣ¹⁰/, "10×"], [/ˣ²⁰/, "20×"],
  [/ˣ³⁰/, "30×"], [/ˣ⁴⁰/, "40×"], [/ˣ⁵⁰/, "50×"],
  [/IPLC/i, "IPLC"], [/IEPL/i, "IEPL"], [/核心/, "Kern"], [/边缘/, "Edge"],
  [/高级/, "Pro"], [/标准/, "Std"], [/实验/, "Exp"], [/商宽/, "Biz"],
  [/家宽/, "Fam"], [/游戏|\bgame\b/i, "Game"], [/购物/, "Buy"], [/专线/, "Zx"],
  [/\bLB\b/, "LB"], [/cloudflare/i, "CF"], [/\budp\b/i, "UDP"],
  [/\bgpt\b/i, "GPT"], [/\budpn\b/i, "UDPN"],
];

// 地区别名规范化规则
const aliasRules = [
  [/\bUK\b/g, "GB"],
  [/\bUAE\b|Dubai/gi, "United Arab Emirates"],
  [/Moscow/gi, "Russia"],
  [/Chuncheon|Seoul/gi, "Korea"],
  [/Hongkong|HONG KONG/gi, "Hong Kong"],
  [/London|Great Britain/gi, "United Kingdom"],
  [/USA|Los Angeles|San Jose|Silicon Valley|Michigan/gi, "United States"],
  [/Taipei/gi, "Taiwan"],
  [/Tokyo|Osaka/gi, "Japan"],
  [/Mumbai/gi, "India"],
  [/Frankfurt/gi, "Germany"],
  [/Zurich/gi, "Switzerland"],
  [/澳洲|墨尔本|悉尼|土澳|(?:深|沪|呼|京|广|杭)澳/g, "澳大利亚"],
  [/(?:深|沪|呼|京|广|杭)德(?!.*(?:I|线))|法兰克福|滬德/g, "德国"],
  [/(?:深|沪|呼|京|广|杭)港(?!.*(?:I|线))/g, "香港"],
  [/(?:深|沪|呼|京|广|杭|中|辽)日(?!.*(?:I|线))|东京|大阪/g, "日本"],
  [/狮城|(?:深|沪|呼|京|广|杭)新/g, "新加坡"],
  [/(?:深|沪|呼|京|广|杭)美|波特兰|芝加哥|哥伦布|纽约|硅谷|俄勒冈|西雅图/g, "美国"],
  [/波黑共和国/g, "波斯尼亚和黑塞哥维那"],
  [/印度尼西亚|雅加达/g, "印尼"],
  [/孟买/g, "印度"],
  [/迪拜|阿拉伯联合酋长国/g, "阿联酋"],
  [/孟加拉(?!国)/g, "孟加拉国"],
  [/捷克共和国/g, "捷克"],
  [/新台|新北|台(?!湾|.*线)/g, "台湾"],
  [/春川|首尔|韩(?!国)/g, "韩国"],
  [/伦敦/g, "英国"],
  [/莫斯科/g, "俄罗斯"],
  [/伊斯坦布尔/g, "土耳其"],
  [/泰國|曼谷/g, "泰国"],
  [/巴黎/g, "法国"],
];

// 提取节点倍率数值（未命中返回 null）
const SUPERSCRIPT_MAP = {
  "ˣ²": 2, "ˣ³": 3, "ˣ⁴": 4, "ˣ⁵": 5, "ˣ⁶": 6,
  "ˣ⁷": 7, "ˣ⁸": 8, "ˣ⁹": 9, "ˣ¹⁰": 10, "ˣ²⁰": 20,
  "ˣ³⁰": 30, "ˣ⁴⁰": 40, "ˣ⁵⁰": 50,
};

const MULTIPLIER_REGEX =
  /(?:(?<![A-Za-z0-9])(\d+(?:\.\d+)?)\s*(?:倍|[xX×])(?![A-Za-z0-9]))|(?:(?<![A-Za-z0-9])(?:倍率|[xX×])\s*(\d+(?:\.\d+)?)(?![A-Za-z0-9]))/;

function extractMultiplier(name) {
  for (const [sym, val] of Object.entries(SUPERSCRIPT_MAP)) {
    if (name.includes(sym)) return val;
  }
  const m = name.match(MULTIPLIER_REGEX);
  if (m) {
    const num = parseFloat(m[1] ?? m[2]);
    if (!Number.isNaN(num)) return num;
  }
  if (/高倍/.test(name)) return 2;
  return null;
}

function getList(arg) {
  switch (arg) {
    case "us": return EN;
    case "gq": return FG;
    case "quan": return QC;
    default: return ZH;
  }
}

// 构建地区匹配器：组间按 zh -> flag -> quan -> en 优先级，组内按长度降序防止短词截胡
function buildMatchers(inType, outType) {
  const outList = getList(outType);
  const groups = inType
    ? [{ type: inType, list: getList(inType) }]
    : [
        { type: "cn", list: ZH },
        { type: "gq", list: FG },
        { type: "quan", list: QC },
        { type: "us", list: EN },
      ];

  const matchers = [];
  for (const { type, list } of groups) {
    const entries = list.map((key, idx) => ({
      key,
      out: outList[idx],
      flag: FG[idx],
      regex:
        type === "us"
          ? new RegExp(`(?<![A-Za-z])${escapeRegExp(key)}(?![A-Za-z])`)
          : type === "quan"
          ? new RegExp(`(?<![A-Za-z])${escapeRegExp(key)}(?![A-Za-z])`, "i")
          : null,
    }));
    entries.sort((a, b) => b.key.length - a.key.length);
    matchers.push(...entries);
  }
  return matchers;
}

// 解析自定义保留关键词
function parseBlKeys(raw) {
  if (!raw) return [];
  return raw
    .split("+")
    .filter(Boolean)
    .map((item) => {
      const sepIdx = item.indexOf(">");
      if (sepIdx !== -1) {
        return {
          match: item.slice(0, sepIdx),
          output: item.slice(sepIdx + 1) || item.slice(0, sepIdx),
        };
      }
      return { match: item, output: item };
    })
    .filter((k) => k.match);
}

function operator(proxies) {
  const matchers = buildMatchers(inname, outputName);
  const blKeyRules = parseBlKeys(BLKEY);
  const fkeyList = FKEY
    ? FKEY.split("+").filter(Boolean).map((k) => k.toLowerCase())
    : [];

  // 1. 前置过滤
  let pro = proxies.filter((p) => {
    const name = p.name || "";
    if (clear && nameclear.test(name)) return false;
    if (nx || blnx) {
      const mult = extractMultiplier(name);
      if (nx && mult !== null && mult !== 1) return false;
      if (blnx && (mult === null || mult <= 1)) return false;
    }
    return true;
  });

  // 2. 逐节点重命名
  const renamed = [];
  for (const e of pro) {
    const rawName = e.name || "";

    // QUIC 设置
    if (blockquic === "on") {
      e["block-quic"] = "on";
    } else if (blockquic === "off") {
      e["block-quic"] = "off";
    } else {
      delete e["block-quic"];
    }

    // 地区别名规范化（在副本上操作，避免污染原始关键词提取）
    let normalized = rawName;
    for (const [regex, replacement] of aliasRules) {
      normalized = normalized.replace(regex, replacement);
    }

    // 自定义保留关键词（基于原始名称匹配，支持多词与替换共存）
    const retainKeys = [];
    for (const rule of blKeyRules) {
      if (rawName.includes(rule.match) && !retainKeys.includes(rule.output)) {
        retainKeys.push(rule.output);
      }
    }

    // 固定标签保留（收集全部命中项，去重）
    const fixedTags = [];
    if (blgd) {
      for (const [regex, tag] of fixedTagRules) {
        if (regex.test(rawName) && !fixedTags.includes(tag)) {
          fixedTags.push(tag);
        }
      }
    }

    // 倍率标识保留（原样保留小数位，包含 1.0× 与 0×）
    let multTag = "";
    if (bl) {
      const m = rawName.match(MULTIPLIER_REGEX);
      if (m) {
        multTag = `${m[1] ?? m[2]}×`;
      } else {
        const mult = extractMultiplier(rawName);
        if (mult !== null) multTag = `${mult}×`;
      }
    }

    // 地区匹配
    const matched = matchers.find((m) =>
      m.regex ? m.regex.test(normalized) : normalized.includes(m.key)
    );

    if (matched) {
      const parts = [
        nf ? FNAME : "",
        addflag ? matched.flag : "",
        nf ? "" : FNAME,
        matched.out,
        ...retainKeys,
        multTag,
        ...fixedTags.filter((t) => t !== multTag),
      ].filter(Boolean);
      e.name = parts.join(FGF);
      renamed.push(e);
    } else if (nm) {
      e.name = FNAME ? `${FNAME}${FGF}${rawName}` : rawName;
      renamed.push(e);
    }
  }

  pro = renamed;

  // 3. FKEY 过滤（置于编号之前避免跳号，同时兼顾协议类型与订阅名）
  if (fkeyList.length > 0) {
    pro = pro.filter((p) => {
      const target = [
        p.name,
        add_type ? p.type : "",
        add_sub_name ? p._subName : "",
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return fkeyList.some((kw) => target.includes(kw));
    });
  }

  // 4. 同名节点编号（O(N)）
  pro = jxh(pro);

  // 5. 清理单节点地区的 01 序号
  if (numone) {
    oneP(pro);
  }

  // 6. 特殊格式分组排序（O(N log N)）
  if (blpx) {
    pro = fampx(pro);
  }

  // 7. 追加协议类型与订阅名称
  if (add_type) {
    for (const p of pro) {
      if (p.type) p.name += ` - ${p.type}`;
    }
  }
  if (add_sub_name) {
    for (const p of pro) {
      if (p._subName) p.name += ` - ${p._subName}`;
    }
  }

  // 8. 最终重名兜底，防止 sing-box / Mihomo 加载报 duplicate tag
  const seen = new Set();
  for (const p of pro) {
    let candidate = p.name;
    let seq = 2;
    while (seen.has(candidate)) {
      candidate = `${p.name}${XHFGF}${String(seq++).padStart(2, "0")}`;
    }
    p.name = candidate;
    seen.add(candidate);
  }

  return pro;
}

// O(N) 分组编号
function jxh(list) {
  const groups = new Map();
  for (const item of list) {
    const key = item.name;
    let group = groups.get(key);
    if (!group) {
      group = [];
      groups.set(key, group);
    }
    group.push(item);
  }

  const result = [];
  for (const [baseName, items] of groups.entries()) {
    items.forEach((item, idx) => {
      item.name = `${baseName}${XHFGF}${String(idx + 1).padStart(2, "0")}`;
      result.push(item);
    });
  }
  return result;
}

// 精准清理单节点分组末尾的 `${XHFGF}01`
function oneP(list) {
  const suffixRe = new RegExp(`${escapeRegExp(XHFGF)}\\d+$`);
  const oneSuffixRe = new RegExp(`${escapeRegExp(XHFGF)}01$`);
  const groups = new Map();

  for (const item of list) {
    const base = item.name.replace(suffixRe, "");
    let group = groups.get(base);
    if (!group) {
      group = [];
      groups.set(base, group);
    }
    group.push(item);
  }

  for (const items of groups.values()) {
    if (items.length === 1 && oneSuffixRe.test(items[0].name)) {
      items[0].name = items[0].name.replace(oneSuffixRe, "");
    }
  }
  return list;
}

// O(N log N) 特殊格式分组排序
function fampx(pro) {
  const wis = [];
  const wnout = [];

  for (const proxy of pro) {
    const idx = specialRegex.findIndex((regex) => regex.test(proxy.name));
    if (idx !== -1) {
      wis.push({ proxy, idx });
    } else {
      wnout.push(proxy);
    }
  }

  wis.sort(
    (a, b) => a.idx - b.idx || a.proxy.name.localeCompare(b.proxy.name)
  );

  return wnout.concat(wis.map((item) => item.proxy));
}