/**
 * Original author: Keywos
 * Original source: https://raw.githubusercontent.com/Keywos/rule/main/rename.js
 * Modified by: foriLLL
 * Upstream: https://gist.github.com/foriLLL/f07e6063e4cd7543d2e19568fca55647
 * Upstream revision: c6e11701b7e47b9e5881b073bdff78920db06005 (2025-08-08)
 * Source snapshot imported on 2026-12-09; only attribution added.
 */
/**
 * 更新日期：2025-08-08 (已按要求修改)
 * 用法：Sub-Store 脚本操作添加
 * rename.js 以下是此脚本支持的参数，必须以 # 为开头多个参数使用"&"连接，参考上述地址为例使用参数。 禁用缓存url#noCache
 *
 *** 主要参数
 * [in=] 自动判断机场节点名类型 优先级 zh(中文) -> flag(国旗) -> quan(英文全称) -> en(英文简写)
 * 如果不准的情况, 可以加参数指定:
 *
 * [nm]    保留没有匹配到的节点
 * [in=zh] 或in=cn识别中文
 * [in=en] 或in=us 识别英文缩写
 * [in=flag] 或in=gq 识别国旗 如果加参数 in=flag 则识别国旗 脚本操作前面不要添加国旗操作 否则移除国旗后面脚本识别不到
 * [in=quan] 识别英文全称

 *
 * [out=]   输出节点名可选参数: (cn或zh ，us或en ，gq或flag ，quan) 对应：(中文，英文缩写 ，国旗 ，英文全称) 默认中文 例如 [out=en] 或 out=us 输出英文缩写
 *** 分隔符参数
 *
 * [fgf=]   节点名前缀或国旗分隔符，默认为空格；
 * [sn=]    设置国家与序号之间的分隔符，默认为空格；
 * 序号参数
 * [one]    清理只有一个节点的地区的01
 * [flag]   给节点前面加国旗
 *
 *** 前缀参数
 * [name=]  节点添加机场名称前缀；
 * [nf]     把 name= 的前缀值放在最前面
 *** 保留参数
 * [blkey=iplc+gpt+NF+IPLC] 用+号添加多个关键词 保留节点名的自定义字段 需要区分大小写!
 * 如果需要修改 保留的关键词 替换成别的 可以用 > 分割 例如 [#blkey=GPT>新名字+其他关键词] 这将把【GPT】替换成【新名字】
 * 例如      https://raw.githubusercontent.com/Keywos/rule/main/rename.js#flag&blkey=GPT>新名字+NF
 * [blgd]   保留: 家宽 IPLC ˣ² 等
 * [bl]     正则匹配保留 [0.1x, x0.2, 6x ,3倍]等标识
 * [nx]     保留1倍率与不显示倍率的
 * [blnx]   只保留高倍率
 * [clear]  清理乱名
 * [blpx]   如果用了上面的bl参数,对保留标识后的名称分组排序,如果没用上面的bl参数单独使用blpx则不起任何作用
 * [blockquic] blockquic=on 阻止; blockquic=off 不阻止
 *
 *** 过滤参数 (Filter Parameters) ***
 * [fkey=流媒体+NF] 用+号添加多个关键词，在所有操作结束后，只保留名称中包含至少一个关键词的节点（不区分大小写）。
 */

// 从外部获取参数
const inArg = $arguments; // 获取传入的参数

// 解析各种布尔参数，用于控制脚本行为
const nx = inArg.nx || false,        // 是否保留1倍率与不显示倍率的节点
  bl = inArg.bl || false,            // 是否保留倍率标识
  nf = inArg.nf || false,            // 是否将机场名称前缀放在最前面
  key = inArg.key || false,          // 控制关键词过滤
  blgd = inArg.blgd || false,        // 是否保留特定格式，如家宽、IPLC等
  blpx = inArg.blpx || false,        // 对保留标识后的名称进行分组排序
  blnx = inArg.blnx || false,        // 是否只保留高倍率节点
  numone = inArg.one || false,       // 是否清理只有一个节点的地区的序号01
  debug = inArg.debug || false,      // 调试模式
  clear = inArg.clear || false,      // 是否清理乱名节点
  addflag = inArg.flag || false,     // 是否添加国旗
  nm = inArg.nm || false,            // 是否保留没有匹配到的节点
  add_sub_name = inArg.add_sub_name || false,    // 是否保留订阅名称（如 香港 01 - knjc）
  add_type = inArg.add_type || true;             // 是否保留节点类型，默认保留

// 解析各种字符串参数
const FGF = inArg.fgf == undefined ? " " : decodeURI(inArg.fgf),           // 节点名前缀或国旗分隔符
  XHFGF = inArg.sn == undefined ? " " : decodeURI(inArg.sn),               // 国家与序号之间的分隔符
  FNAME = inArg.name == undefined ? "" : decodeURI(inArg.name),            // 节点添加机场名称前缀
  BLKEY = inArg.blkey == undefined ? "" : decodeURI(inArg.blkey),          // 保留节点名的自定义字段
  FKEY = inArg.fkey == undefined ? "" : decodeURI(inArg.fkey),            // [新增] 最终过滤的关键词
  blockquic = inArg.blockquic == undefined ? "" : decodeURI(inArg.blockquic), // QUIC阻止设置
  // 名称映射表，用于标准化输入和输出的格式参数
  nameMap = {
    cn: "cn",      // 中文
    zh: "cn",      // 中文(别名)
    us: "us",      // 英文缩写
    en: "us",      // 英文缩写(别名)
    quan: "quan",  // 英文全称
    gq: "gq",      // 国旗
    flag: "gq",    // 国旗(别名)
  },
  // 根据参数确定输入和输出名称类型
  inname = nameMap[inArg.in] || "",        // 输入名称类型
  outputName = nameMap[inArg.out] || "";   // 输出名称类型
// prettier-ignore
// 国旗emoji数组，与下方的英文缩写、中文名称一一对应
const FG = ['🇭🇰','🇲🇴','🇹🇼','🇯🇵','🇰🇷','🇸🇬','🇺🇸','🇬🇧','🇫🇷','🇩🇪','🇦🇺','🇦🇪','🇦🇫','🇦🇱','🇩🇿','🇦🇴','🇦🇷','🇦🇲','🇦🇹','🇦🇿','🇧🇭','🇧🇩','🇧🇾','🇧🇪','🇧🇿','🇧🇯','🇧🇹','🇧🇴','🇧🇦','🇧🇼','🇧🇷','🇻🇬','🇧🇳','🇧🇬','🇧🇫','🇧🇮','🇰🇭','🇨🇲','🇨🇦','🇨🇻','🇰🇾','🇨🇫','🇹🇩','🇨🇱','🇨🇴','🇰🇲','🇨🇬','🇨🇩','🇨🇷','🇭🇷','🇨🇾','🇨🇿','🇩🇰','🇩🇯','🇩🇴','🇪🇨','🇪🇬','🇸🇻','🇬🇶','🇪🇷','🇪🇪','🇪🇹','🇫🇯','🇫🇮','🇬🇦','🇬🇲','🇬🇪','🇬🇭','🇬🇷','🇬🇱','🇬🇹','🇬🇳','🇬🇾','🇭🇹','🇭🇳','🇭🇺','🇮🇸','🇮🇳','🇮🇩','🇮🇷','🇮🇶','🇮🇪','🇮🇲','🇮🇱','🇮🇹','🇨🇮','🇯🇲','🇯🇴','🇰🇿','🇰🇪','🇰🇼','🇰🇬','🇱🇦','🇱🇻','🇱🇧','🇱🇸','🇱🇷','🇱🇾','🇱🇹','🇱🇺','🇲🇰','🇲🇬','🇲🇼','🇲🇾','🇲🇻','🇲🇱','🇲🇹','🇲🇷','🇲🇺','🇲🇽','🇲🇩','🇲🇨','🇲🇳','🇲🇪','🇲🇦','🇲🇿','🇲🇲','🇳🇦','🇳🇵','🇳🇱','🇳🇿','🇳🇮','🇳🇪','🇳🇬','🇰🇵','🇳🇴','🇴🇲','🇵🇰','🇵🇦','🇵🇾','🇵🇪','🇵🇭','🇵🇹','🇵🇷','🇶🇦','🇷🇴','🇷🇺','🇷🇼','🇸🇲','🇸🇦','🇸🇳','🇷🇸','🇸🇱','🇸🇰','🇸🇮','🇸🇴','🇿🇦','🇪🇸','🇱🇰','🇸🇩','🇸🇷','🇸🇿','🇸🇪','🇨🇭','🇸🇾','🇹🇯','🇹🇿','🇹🇭','🇹🇬','🇹🇴','🇹🇹','🇹🇳','🇹🇷','🇹🇲','🇻🇮','🇺🇬','🇺🇦','🇺🇾','🇺🇿','🇻🇪','🇻🇳','🇾🇪','🇿🇲','🇿🇼','🇦🇩','🇷🇪','🇵🇱','🇬🇺','🇻🇦','🇱🇮','🇨🇼','🇸🇨','🇦🇶','🇬🇮','🇨🇺','🇫🇴','🇦🇽','🇧🇲','🇹🇱']
// prettier-ignore
// 国家/地区的英文缩写数组
const EN = ['HK','MO','TW','JP','KR','SG','US','GB','FR','DE','AU','AE','AF','AL','DZ','AO','AR','AM','AT','AZ','BH','BD','BY','BE','BZ','BJ','BT','BO','BA','BW','BR','VG','BN','BG','BF','BI','KH','CM','CA','CV','KY','CF','TD','CL','CO','KM','CG','CD','CR','HR','CY','CZ','DK','DJ','DO','EC','EG','SV','GQ','ER','EE','ET','FJ','FI','GA','GM','GE','GH','GR','GL','GT','GN','GY','HT','HN','HU','IS','IN','ID','IR','IQ','IE','IM','IL','IT','CI','JM','JO','KZ','KE','KW','KG','LA','LV','LB','LS','LR','LY','LT','LU','MK','MG','MW','MY','MV','ML','MT','MR','MU','MX','MD','MC','MN','ME','MA','MZ','MM','NA','NP','NL','NZ','NI','NE','NG','KP','NO','OM','PK','PA','PY','PE','PH','PT','PR','QA','RO','RU','RW','SM','SA','SN','RS','SL','SK','SI','SO','ZA','ES','LK','SD','SR','SZ','SE','CH','SY','TJ','TZ','TH','TG','TO','TT','TN','TR','TM','VI','UG','UA','UY','UZ','VE','VN','YE','ZM','ZW','AD','RE','PL','GU','VA','LI','CW','SC','AQ','GI','CU','FO','AX','BM','TL'];
// prettier-ignore
// 国家/地区的中文名称数组
const ZH = ['香港','澳门','台湾','日本','韩国','新加坡','美国','英国','法国','德国','澳大利亚','阿联酋','阿富汗','阿尔巴尼亚','阿尔及利亚','安哥拉','阿根廷','亚美尼亚','奥地利','阿塞拜疆','巴林','孟加拉国','白俄罗斯','比利时','伯利兹','贝宁','不丹','玻利维亚','波斯尼亚和黑塞哥维那','博茨瓦纳','巴西','英属维京群岛','文莱','保加利亚','布基纳法索','布隆迪','柬埔寨','喀麦隆','加拿大','佛得角','开曼群岛','中非共和国','乍得','智利','哥伦比亚','科摩罗','刚果(布)','刚果(金)','哥斯达黎加','克罗地亚','塞浦路斯','捷克','丹麦','吉布提','多米尼加共和国','厄瓜多尔','埃及','萨尔瓦多','赤道几内亚','厄立特里亚','爱沙尼亚','埃塞俄比亚','斐济','芬兰','加蓬','冈比亚','格鲁吉亚','加纳','希腊','格陵兰','危地马拉','几内亚','圭亚那','海地','洪都拉斯','匈牙利','冰岛','印度','印尼','伊朗','伊拉克','爱尔兰','马恩岛','以色列','意大利','科特迪瓦','牙买加','约旦','哈萨克斯坦','肯尼亚','科威特','吉尔吉斯斯坦','老挝','拉脱维亚','黎巴嫩','莱索托','利比里亚','利比亚','立陶宛','卢森堡','马其顿','马达加斯加','马拉维','马来','马尔代夫','马里','马耳他','毛利塔尼亚','毛里求斯','墨西哥','摩尔多瓦','摩纳哥','蒙古','黑山共和国','摩洛哥','莫桑比克','缅甸','纳米比亚','尼泊尔','荷兰','新西兰','尼加拉瓜','尼日尔','尼日利亚','朝鲜','挪威','阿曼','巴基斯坦','巴拿马','巴拉圭','秘鲁','菲律宾','葡萄牙','波多黎各','卡塔尔','罗马尼亚','俄罗斯','卢旺达','圣马力诺','沙特阿拉伯','塞内加尔','塞尔维亚','塞拉利昂','斯洛伐克','斯洛文尼亚','索马里','南非','西班牙','斯里兰卡','苏丹','苏里南','斯威士兰','瑞典','瑞士','叙利亚','塔吉克斯坦','坦桑尼亚','泰国','多哥','汤加','特立尼达和多巴哥','突尼斯','土耳其','土库曼斯坦','美属维尔京群岛','乌干达','乌克兰','乌拉圭','乌兹别克斯坦','委内瑞拉','越南','也门','赞比亚','津巴布韦','安道尔','留尼汪','波兰','关岛','梵蒂冈','列支敦士登','库拉索','塞舌尔','南极','直布罗陀','古巴','法罗群岛','奥兰群岛','百慕达','东帝汶'];
// prettier-ignore
// 国家/地区的英文全称数组
const QC = ['Hong Kong','Macao','Taiwan','Japan','Korea','Singapore','United States','United Kingdom','France','Germany','Australia','Dubai','Afghanistan','Albania','Algeria','Angola','Argentina','Armenia','Austria','Azerbaijan','Bahrain','Bangladesh','Belarus','Belgium','Belize','Benin','Bhutan','Bolivia','Bosnia and Herzegovina','Botswana','Brazil','British Virgin Islands','Brunei','Bulgaria','Burkina-faso','Burundi','Cambodia','Cameroon','Canada','CapeVerde','CaymanIslands','Central African Republic','Chad','Chile','Colombia','Comoros','Congo-Brazzaville','Congo-Kinshasa','CostaRica','Croatia','Cyprus','Czech Republic','Denmark','Djibouti','Dominican Republic','Ecuador','Egypt','EISalvador','Equatorial Guinea','Eritrea','Estonia','Ethiopia','Fiji','Finland','Gabon','Gambia','Georgia','Ghana','Greece','Greenland','Guatemala','Guinea','Guyana','Haiti','Honduras','Hungary','Iceland','India','Indonesia','Iran','Iraq','Ireland','Isle of Man','Israel','Italy','Ivory Coast','Jamaica','Jordan','Kazakstan','Kenya','Kuwait','Kyrgyzstan','Laos','Latvia','Lebanon','Lesotho','Liberia','Libya','Lithuania','Luxembourg','Macedonia','Madagascar','Malawi','Malaysia','Maldives','Mali','Malta','Mauritania','Mauritius','Mexico','Moldova','Monaco','Mongolia','Montenegro','Morocco','Mozambique','Myanmar(Burma)','Namibia','Nepal','Netherlands','New Zealand','Nicaragua','Niger','Nigeria','NorthKorea','Norway','Oman','Pakistan','Panama','Paraguay','Peru','Philippines','Portugal','PuertoRico','Qatar','Romania','Russia','Rwanda','SanMarino','SaudiArabia','Senegal','Serbia','SierraLeone','Slovakia','Slovenia','Somalia','SouthAfrica','Spain','SriLanka','Sudan','Suriname','Swaziland','Sweden','Switzerland','Syria','Tajikstan','Tanzania','Thailand','Togo','Tonga','TrinidadandTobago','Tunisia','Turkey','Turkmenistan','U.S.Virgin Islands','Uganda','Ukraine','Uruguay','Uzbekistan','Venezuela','Vietnam','Yemen','Zambia','Zimbabwe','Andorra','Reunion','Poland','Guam','Vatican','Liechtensteins','Curacao','Seychelles','Antarctica','Gibraltar','Cuba','Faroe Islands','Ahvenanmaa','Bermuda','Timor-Leste'];

// 特殊格式正则表达式，用于识别带倍率和特殊线路类型的节点
const specialRegex = [
  /(\d\.)?\d+×/,  // 匹配倍率，如 2×, 0.5×, 10× 等
  /IPLC|IEPL|Kern|Edge|Pro|Std|Exp|Biz|Fam|Game|Buy|Zx|LB|Game/,  // 匹配特殊线路类型和套餐类型
];

// 用于清理节点名称中无用信息的正则表达式   去掉「流量/机场」加入「限速」
const nameclear =
  /(限速|套餐|到期|有效|剩余|版本|已用|过期|失联|测试|官方|网址|备用|群|TEST|客服|网站|获取|订阅|下次|官址|联系|邮箱|工单|学术|USE|USED|TOTAL|EXPIRE|EMAIL)/i;
//   /(套餐|到期|有效|剩余|版本|已用|过期|失联|测试|官方|网址|备用|群|TEST|客服|网站|获取|订阅|流量|机场|下次|官址|联系|邮箱|工单|学术|USE|USED|TOTAL|EXPIRE|EMAIL)/i;

// prettier-ignore
// 特殊标识的正则表达式数组，用于匹配节点名称中的特殊标识
const regexArray=[
  /ˣ²/, /ˣ³/, /ˣ⁴/, /ˣ⁵/, /ˣ⁶/, /ˣ⁷/, /ˣ⁸/, /ˣ⁹/, /ˣ¹⁰/, /ˣ²⁰/, /ˣ³⁰/, /ˣ⁴⁰/, /ˣ⁵⁰/,  // 上标倍率
  /IPLC/i, /IEPL/i, /核心/, /边缘/, /高级/, /标准/, /实验/, /商宽/, /家宽/,  // 线路类型和质量标识
  /游戏|game/i, /购物/, /专线/, /LB/, /cloudflare/i, /\budp\b/i, /\bgpt\b/i,/udpn\b/  // 特殊用途标识
];

// prettier-ignore
// 特殊标识的替换值数组，与上方的正则表达式数组一一对应
const valueArray= [ 
  "2×","3×","4×","5×","6×","7×","8×","9×","10×","20×","30×","40×","50×",  // 倍率表示
  "IPLC","IEPL","Kern","Edge","Pro","Std","Exp","Biz","Fam",  // 线路类型和质量
  "Game","Buy","Zx","LB","CF","UDP","GPT","UDPN"  // 特殊用途标识
];

// 用于匹配高倍率的正则表达式
const nameblnx = /(高倍|(?!1)2+(x|倍)|ˣ²|ˣ³|ˣ⁴|ˣ⁵|ˣ¹⁰)/i;

// 用于匹配任何倍率的正则表达式
const namenx = /(高倍|(?!1)(0\.|\d)+(x|倍)|ˣ²|ˣ³|ˣ⁴|ˣ⁵|ˣ¹⁰)/i;

// 用于匹配常见地区标识的正则表达式
const keya =
  /港|Hong|HK|新加坡|SG|Singapore|日本|Japan|JP|美国|United States|US|韩|土耳其|TR|Turkey|Korea|KR|🇸🇬|🇭🇰|🇯🇵|🇺🇸|🇰🇷|🇹🇷/i;

// 用于过滤掉特定序号的节点的正则表达式
const keyb =
  /(((1|2|3|4)\d)|(香港|Hong|HK) 0[5-9]|((新加坡|SG|Singapore|日本|Japan|JP|美国|United States|US|韩|土耳其|TR|Turkey|Korea|KR) 0[3-9]))/i;

// 地区名称规范化映射对象，用于统一各种不同写法的地区名称
const rurekey = {
  GB: /UK/g,  // 英国标准缩写
  "B-G-P": /BGP/g,  // 边界网关协议
  "Russia Moscow": /Moscow/g,  // 俄罗斯莫斯科
  "Korea Chuncheon": /Chuncheon|Seoul/g,  // 韩国春川/首尔
  "Hong Kong": /Hongkong|HONG KONG/gi,  // 香港的英文写法统一
  "United Kingdom London": /London|Great Britain/g,  // 英国伦敦
  "Dubai United Arab Emirates": /United Arab Emirates/g,  // 阿联酋迪拜
  "Taiwan TW 台湾 🇹🇼": /(台|Tai\s?wan|TW).*?🇨🇳|🇨🇳.*?(台|Tai\s?wan|TW)/g,  // 台湾地区标识修正
  "United States": /USA|Los Angeles|San Jose|Silicon Valley|Michigan/g,  // 美国及其城市
  // 以下是各种地区名称的不同写法统一
  澳大利亚: /澳洲|墨尔本|悉尼|土澳|(深|沪|呼|京|广|杭)澳/g,
  德国: /(深|沪|呼|京|广|杭)德(?!.*(I|线))|法兰克福|滬德/g,
  香港: /(深|沪|呼|京|广|杭)港(?!.*(I|线))/g,
  日本: /(深|沪|呼|京|广|杭|中|辽)日(?!.*(I|线))|东京|大坂/g,
  新加坡: /狮城|(深|沪|呼|京|广|杭)新/g,
  美国: /(深|沪|呼|京|广|杭)美|波特兰|芝加哥|哥伦布|纽约|硅谷|俄勒冈|西雅图|芝加哥/g,
  波斯尼亚和黑塞哥维那: /波黑共和国/g,
  印尼: /印度尼西亚|雅加达/g,
  印度: /孟买/g,
  阿联酋: /迪拜|阿拉伯联合酋长国/g,
  孟加拉国: /孟加拉/g,
  捷克: /捷克共和国/g,
  台湾: /新台|新北|台(?!.*线)/g,
  Taiwan: /Taipei/g,
  韩国: /春川|韩|首尔/g,
  Japan: /Tokyo|Osaka/g,
  英国: /伦敦/g,
  India: /Mumbai/g,
  Germany: /Frankfurt/g,
  Switzerland: /Zurich/g,
  俄罗斯: /莫斯科/g,
  土耳其: /伊斯坦布尔/g,
  泰国: /泰國|曼谷/g,
  法国: /巴黎/g,
  G: /\d\s?GB/gi,  // 流量单位标准化
  Esnc: /esnc/gi,  // 其他特殊标识
};

// 用于跟踪是否已经获取了键映射
let GetK = false,
  // 存储键映射的数组
  AMK = [];

/**
 * 将映射对象转换为键值对数组
 * @param {Object} i - 包含键值对映射的对象
 */
function ObjKA(i) {
  GetK = true; // 标记已获取键映射
  AMK = Object.entries(i); // 将对象转换为[key, value]格式的数组，存放在全局变量 AMK 中
}

/**
 * 主要处理函数，对代理列表进行处理和重命名
 * @param {Array} pro - 代理节点数组
 * @returns {Array} - 处理后的代理节点数组
 */
function operator(pro) {
  // 创建地区名称映射对象
  const Allmap = {};
  // 获取输出格式的地区名称列表
  const outList = getList(outputName);
  let inputList,
    retainKey = "";
  
  // 确定输入格式的地区名称列表
  if (inname !== "") {
    // 如果指定了输入类型，只使用该类型
    inputList = [getList(inname)];
  } else {
    // 否则使用所有类型的列表（中文、国旗、英文全称、英文缩写）
    inputList = [ZH, FG, QC, EN];
  }

  // 构建完整的地区名称映射表
  inputList.forEach((arr) => {
    arr.forEach((value, valueIndex) => {      // 假设没有指定输入类型，输出类型为中文
      Allmap[value] = outList[valueIndex];    // Allmap['香港'] = '香港' Allmap['HK'] = '香港' Allmap['🇭🇰'] = '香港'
    });
  });

  // 根据参数过滤节点
  if (clear || nx || blnx || key) {
    pro = pro.filter((res) => {
      const resname = res.name;
      // 多条件过滤
      const shouldKeep =
        !(clear && nameclear.test(resname)) &&                   // 清理乱名节点
        !(nx && namenx.test(resname)) &&                         // 保留1倍率与不显示倍率的节点
        !(blnx && !nameblnx.test(resname)) &&                    // 只保留高倍率节点
        !(key && !(keya.test(resname) && /2|4|6|7/i.test(resname))); // 关键词过滤
      return shouldKeep;
    });
  }

  // 处理自定义关键词保留
  const BLKEYS = BLKEY ? BLKEY.split("+") : "";

  // 遍历处理每个代理节点
  pro.forEach((e) => {
    let bktf = false,  // 标记是否已处理过关键词
      ens = e.name;    // 保存原始名称
    
    // 预处理：规范化地区名称
    Object.keys(rurekey).forEach((ikey) => {
      if (rurekey[ikey].test(e.name)) {
        // 替换匹配到的地区名称为标准名称
        e.name = e.name.replace(rurekey[ikey], ikey);
        
        // 如果指定了保留关键词，进行关键词处理
        if (BLKEY) {
          bktf = true;
          let BLKEY_REPLACE = "",
            re = false;
          
          // 处理每个关键词
          BLKEYS.forEach((i) => {
            // 处理替换型关键词（格式：原关键词>新关键词）
            if (i.includes(">") && ens.includes(i.split(">")[0])) {
              if (rurekey[ikey].test(i.split(">")[0])) {
                e.name += " " + i.split(">")[0];
              }
              if (i.split(">")[1]) {
                BLKEY_REPLACE = i.split(">")[1];
                re = true;
              }
            } else {
              // 处理普通关键词
              if (ens.includes(i)) {
                e.name += " " + i;
              }
            }
            // 设置保留的关键词
            retainKey = re
              ? BLKEY_REPLACE
              : BLKEYS.filter((items) => e.name.includes(items));
          });
        }
      }
    });
    
    // 处理QUIC阻止设置
    if (blockquic == "on") {
      e["block-quic"] = "on";
    } else if (blockquic == "off") {
      e["block-quic"] = "off";
    } else {
      delete e["block-quic"];
    }

    // 处理未在地区名称中处理过的自定义关键词
    if (!bktf && BLKEY) {
      let BLKEY_REPLACE = "",
        re = false;
      BLKEYS.forEach((i) => {
        if (i.includes(">") && e.name.includes(i.split(">")[0])) {
          if (i.split(">")[1]) {
            BLKEY_REPLACE = i.split(">")[1];
            re = true;
          }
        }
      });
      retainKey = re
        ? BLKEY_REPLACE
        : BLKEYS.filter((items) => e.name.includes(items));
    }

    let ikey = "",    // 存储匹配到的倍率信息
      ikeys = "";     // 存储特殊格式信息
      
    // 保留固定格式和倍率信息
    if (blgd) {
      regexArray.forEach((regex, index) => {
        if (regex.test(e.name)) {
          ikeys = valueArray[index];
        }
      });
    }

    // 正则匹配倍率信息
    if (bl) {
      const match = e.name.match(
        /((倍率|X|x|×)\D?((\d{1,3}\.)?\d+)\D?)|((\d{1,3}\.)?\d+)(倍|X|x|×)/
      );
      if (match) {
        const rev = match[0].match(/(\d[\d.]*)/)[0]; // 提取倍率数值
        if (rev !== "1") { // 如果倍率不是1，则保留
          const newValue = rev + "×";
          ikey = newValue;
        }
      }
    }

    // 首次调用时初始化键映射
    !GetK && ObjKA(Allmap);
    
    // 在地区映射中查找匹配当前节点名称的键
    const findKey = AMK.find(([key]) => e.name.includes(key));

    let firstName = "",  // 前缀名称
      nNames = "";       // 后缀名称

    // 根据nf参数决定机场名称的位置
    if (nf) {
      firstName = FNAME; // 放在最前面
    } else {
      nNames = FNAME;    // 放在地区名称后面
    }
    
    // 如果找到匹配的地区名称
    if (findKey?.[1]) {
      const findKeyValue = findKey[1];
      let keyover = [],    // 存储最终节点名称的各部分
        usflag = "";       // 存储国旗
        
      // 如果需要添加国旗
      if (addflag) {
        const index = outList.indexOf(findKeyValue);
        if (index !== -1) {
          usflag = FG[index];
          // 台湾地区使用中国国旗
          usflag = usflag === "🇹🇼" ? "🇨🇳" : usflag;
        }
      }
      
      // 组合节点名称的各个部分，并过滤掉空值
      keyover = keyover
        .concat(firstName, usflag, nNames, findKeyValue, retainKey, ikey, ikeys)
        .filter((k) => k !== "");
        
      // 用指定分隔符连接各部分
      e.name = keyover.join(FGF);
    } else {
      // 没找到匹配的地区名称
      if (nm) {
        // 如果保留未匹配的节点，添加前缀
        e.name = FNAME + FGF + e.name;
      } else {
        // 否则设为null，稍后将被过滤掉
        e.name = null;
      }
    }
  });
  
  // 过滤掉name为null的节点
  pro = pro.filter((e) => e.name !== null);
  
  // 为同地区节点添加序号
  jxh(pro);
  
  // 处理其他可选操作
  numone && oneP(pro);  // 如果开启了numone，清理只有一个节点的地区的序号01
  blpx && (pro = fampx(pro));  // 如果开启了blpx，对节点进行分组排序
  key && (pro = pro.filter((e) => !keyb.test(e.name)));  // 如果开启了key，过滤掉特定序号的节点

  /**** 自定义操作 *****/
  if (add_type) {
    pro.forEach(p => {
      if (p.type) {
        p.name += ' ' + p.type;
      }
    })
  }
  if (add_sub_name) {
    pro.forEach(p => {
      if (p._subName) {
        p.name += ' - ' + p._subName;
      }
    })
  }
  
  // +++ 新增的关键词过滤功能 +++
  if (FKEY) {
      const filterKeywords = FKEY.split("+").filter(k => k); // .filter(k=>k) 避免 "a++b"产生空关键词
      if (filterKeywords.length > 0) {
          pro = pro.filter(p => {
              const nodeNameLower = p.name.toLowerCase();
              return filterKeywords.some(keyword => nodeNameLower.includes(keyword.toLowerCase()));
          });
      }
  }
  // +++ 功能结束 +++
  
  return pro;
}

/**
 * 根据参数获取对应的地区名称列表
 * @param {string} arg - 地区类型参数
 * @returns {Array} - 对应类型的地区名称列表
 */
function getList(arg) {
  switch (arg) {
    case "us":
      return EN;     // 英文缩写
    case "gq":
      return FG;     // 国旗
    case "quan":
      return QC;     // 英文全称
    default:
      return ZH;     // 默认中文
  }
}

/**
 * 为同地区的节点添加序号（01, 02, 03...）
 * @param {Array} e - 节点数组
 * @returns {Array} - 处理后的节点数组
 */
function jxh(e) {
  // 使用reduce对相同名称的节点分组并添加序号
  const n = e.reduce((e, n) => {
    const t = e.find((e) => e.name === n.name);
    if (t) {
      // 节点名称已存在，增加计数并添加序号
      t.count++;
      t.items.push({
        ...n,
        name: `${n.name}${XHFGF}${t.count.toString().padStart(2, "0")}`,
      });
    } else {
      // 节点名称首次出现，创建新分组
      e.push({
        name: n.name,
        count: 1,
        items: [{ ...n, name: `${n.name}${XHFGF}01` }],
      });
    }
    return e;
  }, []);
  
  // 将分组后的节点展平成一维数组
  const t =
    typeof Array.prototype.flatMap === "function"
      ? n.flatMap((e) => e.items)  // 使用ES2019的flatMap方法
      : n.reduce((acc, e) => acc.concat(e.items), []);  // 兼容旧版本
      
  // 替换原数组内容
  e.splice(0, e.length, ...t);
  return e;
}

/**
 * 清理只有一个节点的地区的序号01
 * @param {Array} e - 节点数组
 * @returns {Array} - 处理后的节点数组
 */
function oneP(e) {
  // 按去除序号后的名称分组
  const t = e.reduce((e, t) => {
    // 移除序号部分
    const n = t.name.replace(/[^A-Za-z0-9\u00C0-\u017F\u4E00-\u9FFF]+\d+$/, "");
    if (!e[n]) {
      e[n] = [];
    }
    e[n].push(t);
    return e;
  }, {});
  
  // 处理只有一个节点的分组
  for (const e in t) {
    if (t[e].length === 1 && t[e][0].name.endsWith("01")) {
      /* const n = t[e][0]; n.name = e;*/ 
      // 移除序号01
      t[e][0].name = t[e][0].name.replace(
        /[^.]01/,
        ""
      );
    }
  }
  return e;
}

/**
 * 对节点进行分组排序，特殊格式的节点会被单独分组
 * @param {Array} pro - 节点数组
 * @returns {Array} - 排序后的节点数组
 */
function fampx(pro) {
  const wis = [];    // 包含特殊格式的节点
  const wnout = [];  // 不包含特殊格式的节点
  
  // 分离特殊格式节点和普通节点
  for (const proxy of pro) {
    const fan = specialRegex.some((regex) => regex.test(proxy.name));
    if (fan) {
      wis.push(proxy);
    } else {
      wnout.push(proxy);
    }
  }
  
  // 获取每个特殊节点匹配到的特殊格式的索引
  const sps = wis.map((proxy) =>
    specialRegex.findIndex((regex) => regex.test(proxy.name))
  );
  
  // 对特殊格式节点进行排序：先按特殊格式类型排序，相同类型按名称排序
  wis.sort(
    (a, b) =>
      sps[wis.indexOf(a)] - sps[wis.indexOf(b)] || a.name.localeCompare(b.name)
  );
  
  // 普通节点保持原有顺序
  wnout.sort((a, b) => pro.indexOf(a) - pro.indexOf(b));
  
  // 返回排序后的结果：普通节点在前，特殊格式节点在后
  return wnout.concat(wis);
}