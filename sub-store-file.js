/**
 * Sub-Store 文件脚本：单源文件按客户端实时转换规则集格式
 * 源文件兼容纯文本（Surge 写法）、Clash YAML（含 classical / domain / ipcidr）、Quantumult X 写法及注释。
 *
 * 【配置步骤】
 * 在 Sub-Store 文件 -> 脚本操作 -> 远程链接 中填入本脚本地址即可（脚本本身无需额外参数）。
 * Node.js 部署的 Sub-Store 必须设置环境变量 SUB_STORE_FRONTEND_BACKEND_PATH（不想改路径可设为 /），否则脚本操作不会执行。
 * 更新脚本代码后，勾选一次「关闭缓存」或在脚本链接末尾加 #noCache 保存以刷新缓存。
 *
 * 【推荐用法：在各客户端配置中通过 ?target= 显式指定格式（最稳，不受 UA 变动影响）】
 * - sing-box (source JSON):         .../api/file/规则名?target=singbox
 * - Mihomo / Clash (YAML):          .../api/file/规则名?target=clash
 * - Quantumult X:                   .../api/file/规则名?target=qx&policy=Global（不传 policy 时用内置策略 proxy 占位）
 * - Surge:                          .../api/file/规则名?target=surge（保留 Surge 专有参数，并改用 Surge 的规则类型名）
 * - Loon / 小火箭等 (纯文本):       .../api/file/规则名?target=text
 *
 * 【其他用法（按优先级：?target= > #target= > #客户端简写 > User-Agent 自动识别）】
 * 1. 脚本链接锁定输出（通过 # 传参，支持与 noCache 组合）：
 *    - .../sub-store-file.js#singbox
 *    - .../sub-store-file.js#clash
 *    - .../sub-store-file.js#qx&policy=Global
 *    - .../sub-store-file.js#singbox&noCache
 * 2. 自动识别（不传参，或 target 的值认不出时）：按请求头 User-Agent 关键词匹配（不区分大小写，未命中默认输出纯文本）：
 *    - sing-box：Go-http-client（sing-box 拉取规则集时不设 UA，Go 默认发它；1.14 起若在 http_client.headers 自设了 UA，请改用 ?target=）
 *    - Quantumult X：Quantumult
 *    - Mihomo / Clash：Clash、Mihomo、Stash、FlClash、Verge、Nyanpasu（Mihomo 内核默认 UA 为 clash.meta/版本号）
 *    - Surge：Surge（UA 形如 Surge Mac/版本号、Surge iOS/版本号）
 *
 * 【注意事项】
 * - sing-box：配置中需写 "format": "source"；输出 version 1，sing-box 1.8 及以上都能读。
 *   域名与 IP 归为一个规则对象（相互为「或」）；进程、端口、来源地址与域名是「与」的关系，各自拆成独立对象。
 *   sing-box 遇到一个不合法的值会让整份规则集加载失败，所以 IP 段严格校验，RE2 不支持的正则（前后断言、反向引用等）跳过。
 *   IP-ASN、GEOIP、USER-AGENT、URL-REGEX、带通配符的进程规则会跳过；逻辑规则（AND / OR / NOT）暂未转换。跳过的条数记在 Sub-Store 日志里。
 * - Mihomo：输出带 payload: 头的 classical 规则集，配置中需写 behavior: classical（format 可省略，默认 yaml）。
 *   Mihomo 不支持的 USER-AGENT、URL-REGEX 会跳过；带通配符的进程规则改写为 PROCESS-NAME-WILDCARD / PROCESS-PATH-WILDCARD。
 * - Surge：PROCESS-NAME 的值以 / 开头时表示完整路径（以 / 结尾时按前缀匹配），转给 sing-box、Mihomo 时按进程路径处理。
 *   ?target=surge 时，DST-PORT 改写为 DEST-PORT、SRC-IP-CIDR 改写为 SRC-IP，Surge 不支持的 DOMAIN-REGEX 跳过。
 * - Quantumult X：每行都带策略列（未传 policy 时为 proxy，实际由 force-policy 覆盖）。
 *   no-resolve 沿用原写法放在第 4 列；QX 官方文档与常见 QX 规则库里没有这种写法，未经实测。
 * - 纯文本、Clash、QX 输出里若有跳过或无法识别的行，开头会多一行 # 注释写明条数，便于排查。
 * - 重复的规则合并为一条：no-resolve 只在各处都带时保留；extended-matching、include-children 任一处带即保留。
 * - DOMAIN-REGEX 行请不要带策略名（无法与正则内容区分）；行尾的 no-resolve、extended-matching 会被识别为参数。
 * - 源文件里 Clash domain 写法的 .example.com 按 DOMAIN-SUFFIX 处理（会多匹配 example.com 本身），
 *   *.example.com 按 DOMAIN-WILDCARD 处理（会多匹配多级子域）。不精确转换成通配，是因为通配规则不进域名索引、匹配更慢。
 */

// ==================== 1. 读取请求信息与参数 ====================
const headers = $options?._req?.headers || {};
const query = $options?._req?.query || {};
const args = typeof $arguments !== 'undefined' ? $arguments : {};
const ua = String(headers['user-agent'] || headers['User-Agent'] || '');

function getStringParam(val) {
  if (Array.isArray(val)) val = val[val.length - 1];
  if (typeof val !== 'string' && typeof val !== 'number') return '';
  return String(val).trim();
}

const logMessages = [];
function log(msg) {
  if (typeof $substore !== 'undefined' && $substore && typeof $substore.info === 'function') $substore.info(msg);
  else console.log(msg);
}

// 可识别的目标格式（键为 target 的取值，值为输出格式）
const KNOWN_TARGETS = {
  'singbox': 'singbox', 'sing-box': 'singbox',
  'clash': 'clash', 'mihomo': 'clash', 'yaml': 'clash',
  'qx': 'qx', 'quantumultx': 'qx',
  'text': 'text', 'surge': 'text', 'loon': 'text', 'shadowrocket': 'text', 'egern': 'text', 'surfboard': 'text'
};

// 支持在脚本链接末尾直接简写客户端名（如 #singbox、#clash），Sub-Store 会将其解析为 $arguments[key] = true
// 链接写法里的 #singbox=false 解析出来是字符串 "false"，一并排除
const hashClient = Object.keys(args).find(
  k => args[k] !== false && args[k] !== 'false' && KNOWN_TARGETS[k.toLowerCase()]
) || '';

// 目标格式优先级：文件链接 ?target= > 脚本链接 #target= > 脚本链接 #客户端简写 > User-Agent 自动识别
const target = (getStringParam(query.target) || getStringParam(args.target) || hashClient).toLowerCase();
const targetKnown = Boolean(KNOWN_TARGETS[target]);
if (target && !targetKnown) logMessages.push(`无法识别的 target=${target}，改按 User-Agent 判断`);

let client = KNOWN_TARGETS[target];
if (!client) {
  if (/sing-box|go-http-client|\b(sfi|sfa|sfm|sft)\b/i.test(ua)) client = 'singbox';
  else if (/quantumult/i.test(ua)) client = 'qx';
  else if (/clash|mihomo|stash|flclash|verge|nyanpasu/i.test(ua)) client = 'clash';
  else client = 'text'; // 默认输出通用纯文本（Surge / Loon / Shadowrocket / Egern / Surfboard）
}
// 纯文本输出中，只有明确是 Surge 时才保留 Surge 专有参数、改用 Surge 的类型名，其他客户端可能不认识
const isSurge = client === 'text' && (target === 'surge' || (!targetKnown && /surge/i.test(ua)));

// ==================== 2. 读取原始文件内容 ====================
// Sub-Store 交给脚本的 $content 已是各来源拼接好的内容；多个脚本串联时是上一个脚本的结果。$files[0] 仅作兜底
const rawContent = String($content || $files?.[0] || '').replace(/^\uFEFF/, '');

// ==================== 3. 统一解析源文件 ====================
const VALID_TYPES = new Set([
  'DOMAIN', 'DOMAIN-SUFFIX', 'DOMAIN-KEYWORD', 'DOMAIN-REGEX', 'DOMAIN-WILDCARD',
  'IP-CIDR', 'IP-CIDR6', 'IP-ASN', 'GEOIP',
  'PROCESS-NAME', 'PROCESS-PATH',
  'USER-AGENT', 'URL-REGEX',
  'DST-PORT', 'SRC-PORT', 'SRC-IP-CIDR',
  'AND', 'OR', 'NOT'
]);
// 归一化别名：Quantumult X 写法、Surge 写法
const TYPE_ALIASES = {
  'HOST': 'DOMAIN',
  'HOST-SUFFIX': 'DOMAIN-SUFFIX',
  'HOST-KEYWORD': 'DOMAIN-KEYWORD',
  'HOST-WILDCARD': 'DOMAIN-WILDCARD',
  'IP6-CIDR': 'IP-CIDR6',
  'DEST-PORT': 'DST-PORT',
  'SRC-IP': 'SRC-IP-CIDR'
};
// 域名不区分大小写，去重前统一转小写
const DOMAIN_TYPES = new Set(['DOMAIN', 'DOMAIN-SUFFIX', 'DOMAIN-KEYWORD', 'DOMAIN-WILDCARD']);
// 保留的规则参数；其余列（如 QX 源文件里的策略名）一律丢弃
const KEPT_PARAMS = ['no-resolve', 'extended-matching', 'include-children'];

const LABEL = '[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?';
const DOMAIN_RE = new RegExp(`^${LABEL}(?:\\.${LABEL})+$`, 'i');
const DOMAIN_SUFFIX_RE = new RegExp(`^${LABEL}(?:\\.${LABEL})*$`, 'i');

// IP 校验与 Go 的 netip 一致（sing-box、Mihomo 都用它）：IPv4 每段不许前导零，IPv6 段数与 :: 严格检查
function isIPv4(s) {
  const parts = s.split('.');
  return parts.length === 4 && parts.every(p => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255);
}
function isIPv6(s) {
  if (!/^[0-9a-f:.]+$/i.test(s)) return false;
  let head = s;
  const lastColon = s.lastIndexOf(':');
  if (lastColon === -1) return false;
  if (s.slice(lastColon + 1).includes('.')) {
    // 末尾内嵌 IPv4（如 ::ffff:1.2.3.4）按两段计
    if (!isIPv4(s.slice(lastColon + 1))) return false;
    head = s.slice(0, lastColon + 1) + '0:0';
  }
  const halves = head.split('::');
  if (halves.length > 2) return false;
  const groups = h => (h === '' ? [] : h.split(':'));
  const all = groups(halves[0]).concat(halves.length === 2 ? groups(halves[1]) : []);
  if (!all.every(g => /^[0-9a-f]{1,4}$/i.test(g))) return false;
  return halves.length === 2 ? all.length <= 7 : all.length === 8;
}
// 返回规范化的 CIDR（不带前缀的单个地址补 /32、/128）与类型，不合法返回 null
function parseCIDR(s) {
  const m = String(s).match(/^([^/]+)(?:\/(\d{1,3}))?$/);
  if (!m) return null;
  if (m[2] !== undefined && !/^(0|[1-9]\d*)$/.test(m[2])) return null; // 前缀长度不许前导零
  if (isIPv4(m[1])) {
    const prefix = m[2] === undefined ? 32 : Number(m[2]);
    return prefix <= 32 ? { v6: false, cidr: `${m[1]}/${prefix}` } : null;
  }
  if (isIPv6(m[1])) {
    const prefix = m[2] === undefined ? 128 : Number(m[2]);
    return prefix <= 128 ? { v6: true, cidr: `${m[1]}/${prefix}` } : null;
  }
  return null;
}

const items = [];
const dedupMap = new Map();
let unknownCount = 0; // 无法识别、被忽略的行数

function addItem(type, value, params = []) {
  if (!value) return;
  if (DOMAIN_TYPES.has(type)) value = value.toLowerCase();
  const key = `${type}\0${value}`;
  const existing = dedupMap.get(key);
  if (existing) {
    // no-resolve 收窄匹配：只在每一处都带时保留；其余参数放宽匹配：任一处带即保留
    if (!params.includes('no-resolve')) existing.params = existing.params.filter(p => p !== 'no-resolve');
    for (const p of params) if (p !== 'no-resolve' && !existing.params.includes(p)) existing.params.push(p);
    return;
  }
  const entry = { type, value, params: params.slice() };
  dedupMap.set(key, entry);
  items.push(entry);
}

// 不带逗号的行：Clash behavior: domain / ipcidr 写法
function parseBareLine(line) {
  const ip = parseCIDR(line);
  if (ip) return addItem(ip.v6 ? 'IP-CIDR6' : 'IP-CIDR', ip.cidr), true;
  if (line.startsWith('+.') || line.startsWith('.')) {
    const domain = line.replace(/^\+?\./, '');
    return DOMAIN_SUFFIX_RE.test(domain) ? (addItem('DOMAIN-SUFFIX', domain), true) : false;
  }
  if (line.startsWith('*.')) {
    return DOMAIN_SUFFIX_RE.test(line.slice(2)) ? (addItem('DOMAIN-WILDCARD', line), true) : false;
  }
  return DOMAIN_RE.test(line) ? (addItem('DOMAIN', line), true) : false;
}

function isSkippable(line) {
  return !line || line.startsWith('#') || line.startsWith('//') || line.startsWith(';') ||
    line === '---' || line === '...' || /^payload:\s*(\[\s*\])?$/.test(line);
}

for (const rawLine of rawContent.split(/\r?\n/)) {
  let line = rawLine.trim();
  if (isSkippable(line)) continue;

  // 剥离 YAML 列表前缀 "- "
  line = line.replace(/^-(?:\s+|$)/, '');

  // 成对剥离首尾引号并还原转义；仅在引号外剥离行内注释（# 或 // 或 ;，前面须有空白）
  if (line.startsWith("'")) {
    const m = line.match(/^'((?:[^']|'')*)'(?:\s*(?:#|\/\/|;).*)?$/);
    if (!m) { unknownCount++; continue; }
    line = m[1].replace(/''/g, "'").trim();
  } else if (line.startsWith('"')) {
    const m = line.match(/^"((?:[^"\\]|\\.)*)"(?:\s*(?:#|\/\/|;).*)?$/);
    if (!m) { unknownCount++; continue; }
    line = m[1].replace(/\\(["\\])/g, '$1').trim();
  } else {
    line = line.replace(/\s+(?:#|\/\/|;).*$/, '').trim();
  }

  if (isSkippable(line)) continue;

  const firstComma = line.indexOf(',');
  if (firstComma === -1) {
    if (!parseBareLine(line)) unknownCount++;
    continue;
  }

  let type = line.slice(0, firstComma).trim().toUpperCase();
  type = TYPE_ALIASES[type] || type;
  const rest = line.slice(firstComma + 1).trim();
  if (!rest || !VALID_TYPES.has(type)) { unknownCount++; continue; }

  if (type === 'AND' || type === 'OR' || type === 'NOT') {
    // 逻辑规则整段保留到最后一个右括号（之后若有策略名等一并丢弃）
    const end = rest.lastIndexOf(')');
    if (!rest.startsWith('(') || end === -1) { unknownCount++; continue; }
    addItem(type, rest.slice(0, end + 1));
    continue;
  }

  if (type === 'DOMAIN-REGEX' || type === 'URL-REGEX') {
    // 正则本身可能包含逗号（如 {1,3}），不按逗号拆分；只剥离行尾已知参数
    let value = rest;
    const params = [];
    let m;
    while ((m = value.match(/,\s*(no-resolve|extended-matching)\s*$/i))) {
      params.unshift(m[1].toLowerCase());
      value = value.slice(0, m.index).trim();
    }
    addItem(type, value, params);
    continue;
  }

  const parts = rest.split(',').map(s => s.trim());
  let value = parts[0];
  const params = parts.slice(1).map(p => p.toLowerCase()).filter(p => KEPT_PARAMS.includes(p));

  if (type === 'IP-CIDR' || type === 'IP-CIDR6' || type === 'SRC-IP-CIDR') {
    // 按地址本身判断 v4 / v6，补全前缀；不合法的丢弃（否则 sing-box 整份规则集加载失败）
    const ip = parseCIDR(value);
    if (!ip) { unknownCount++; continue; }
    if (type !== 'SRC-IP-CIDR') type = ip.v6 ? 'IP-CIDR6' : 'IP-CIDR';
    value = ip.cidr;
  } else if (type === 'DOMAIN-SUFFIX') {
    // classical 写法里的 DOMAIN-SUFFIX,.example.com：Mihomo 永远不命中、sing-box 只匹配子域，统一去掉前导点
    value = value.replace(/^\+?\./, '');
  } else if (type === 'PROCESS-NAME' && value.startsWith('/')) {
    // Surge 写法：以 / 开头是完整路径（以 / 结尾按前缀匹配），内部统一按进程路径处理
    type = 'PROCESS-PATH';
  }

  if (!value) { unknownCount++; continue; }
  addItem(type, value, params);
}

// ==================== 4. 按目标客户端格式化输出 ====================
const skipped = {}; // 本格式不支持而跳过的规则：类型 -> 条数
function skip(type) { skipped[type] = (skipped[type] || 0) + 1; }
function summaryLines() {
  const lines = [];
  const entries = Object.entries(skipped);
  if (entries.length) lines.push(`# 已跳过本格式不支持的规则：${entries.map(([t, n]) => `${t} ${n} 条`).join('，')}`);
  if (unknownCount) lines.push(`# 源文件另有 ${unknownCount} 行无法识别，已忽略`);
  return lines;
}
function logSummary() {
  const lines = logMessages.concat(summaryLines().map(l => l.replace(/^#\s*/, '')));
  if (lines.length) log(`[规则集转换 → ${isSurge ? 'surge' : client}] ${lines.join('；')}`);
}
const hasWildcard = v => /[*?]/.test(v);
// 进程路径规则：以 / 结尾的前缀写法等价于末尾加 *
const processPathPattern = v => (v.endsWith('/') ? `${v}*` : v);

let output;
if (client === 'singbox') {
  // sing-box 明文规则集（format: "source"）。只用到 version 1 就有的字段，所以写 1，兼容 1.8 及以上
  // 同一对象内：域名类与 ip_cidr 互为「或」，与进程、端口、来源地址等为「与」，所以后者各自拆成独立对象
  const ORDER = ['main', 'process_name', 'process_path', 'port', 'source_port', 'source_ip_cidr'];
  const groups = {};
  const put = (group, field, value) => {
    const obj = groups[group] || (groups[group] = {});
    (obj[field] || (obj[field] = new Set())).add(value);
  };
  const MAIN_KEYS = {
    'DOMAIN': 'domain',
    'DOMAIN-SUFFIX': 'domain_suffix',
    'DOMAIN-KEYWORD': 'domain_keyword',
    'IP-CIDR': 'ip_cidr',
    'IP-CIDR6': 'ip_cidr'
  };
  // sing-box 的正则是 Go 的 RE2：不支持前后断言、原子组、反向引用，遇到会让整份规则集加载失败
  const RE2_UNSUPPORTED = /\(\?(?:=|!|<=|<!|>)|\\[1-9]/;
  // 通配符转正则：* 匹配任意个字符（含点），? 匹配单个字符，与 Surge、Mihomo 的 DOMAIN-WILDCARD 一致
  const wildcardToRegex = p =>
    '^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$';
  const parsePorts = value => {
    const out = [];
    for (const seg of String(value).split('/')) {
      let m;
      if ((m = seg.match(/^(\d{1,5})$/)) && Number(m[1]) <= 65535) out.push({ port: Number(m[1]) });
      else if ((m = seg.match(/^(\d{1,5})-(\d{1,5})$/)) && Number(m[1]) <= Number(m[2]) && Number(m[2]) <= 65535) out.push({ range: `${m[1]}:${m[2]}` });
      else return null;
    }
    return out;
  };

  for (const { type, value } of items) {
    if (MAIN_KEYS[type]) {
      put('main', MAIN_KEYS[type], value);
    } else if (type === 'DOMAIN-REGEX') {
      if (RE2_UNSUPPORTED.test(value)) skip(type);
      else put('main', 'domain_regex', value);
    } else if (type === 'DOMAIN-WILDCARD') {
      // Surge 的通配还支持 [...] 字符类，含方括号的不转换
      if (/[[\]]/.test(value)) skip(type);
      else put('main', 'domain_regex', wildcardToRegex(value));
    } else if (type === 'PROCESS-NAME' && !hasWildcard(value)) {
      put('process_name', 'process_name', value);
    } else if (type === 'PROCESS-PATH' && !hasWildcard(processPathPattern(value))) {
      put('process_path', 'process_path', value);
    } else if (type === 'SRC-IP-CIDR') {
      put('source_ip_cidr', 'source_ip_cidr', value);
    } else if (type === 'DST-PORT' || type === 'SRC-PORT') {
      const ports = parsePorts(value);
      if (!ports) { skip(type); continue; }
      const group = type === 'DST-PORT' ? 'port' : 'source_port';
      for (const p of ports) {
        if (p.range) put(group, `${group}_range`, p.range);
        else put(group, group, p.port);
      }
    } else {
      skip(type);
    }
  }

  const rules = ORDER.filter(g => groups[g]).map(g => {
    const obj = {};
    for (const [field, set] of Object.entries(groups[g])) obj[field] = Array.from(set);
    return obj;
  });
  output = JSON.stringify({ version: 1, rules }, null, 2);
} else if (client === 'qx') {
  // Quantumult X 格式：TYPE,VALUE,POLICY[,no-resolve]
  const map = {
    'DOMAIN': 'HOST',
    'DOMAIN-SUFFIX': 'HOST-SUFFIX',
    'DOMAIN-KEYWORD': 'HOST-KEYWORD',
    'DOMAIN-WILDCARD': 'HOST-WILDCARD',
    'IP-CIDR': 'IP-CIDR',
    'IP-CIDR6': 'IP6-CIDR',
    'IP-ASN': 'IP-ASN',
    'GEOIP': 'GEOIP',
    'USER-AGENT': 'USER-AGENT'
  };
  // 去掉策略名里的逗号与换行，避免拼出多余的列或多余的行；未传时用 QX 内置策略 proxy 占位（官方远程资源示例即如此）
  const policy = (getStringParam(query.policy) || getStringParam(args.policy)).replace(/[,\r\n]/g, '').trim() || 'proxy';

  const lines = [];
  for (const i of items) {
    if (!map[i.type]) { skip(i.type); continue; }
    const noResolve = i.params.includes('no-resolve') ? ',no-resolve' : '';
    lines.push(`${map[i.type]},${i.value},${policy}${noResolve}`);
  }
  output = [...summaryLines(), ...lines].join('\n');
} else if (client === 'clash') {
  // Mihomo classical 规则集；Mihomo 不认 USER-AGENT、URL-REGEX（遇到只会打警告跳过）
  const UNSUPPORTED = new Set(['USER-AGENT', 'URL-REGEX']);
  const lines = [];
  for (const i of items) {
    if (UNSUPPORTED.has(i.type)) { skip(i.type); continue; }
    let type = i.type;
    let value = i.value;
    if (type === 'PROCESS-PATH') value = processPathPattern(value);
    if ((type === 'PROCESS-NAME' || type === 'PROCESS-PATH') && hasWildcard(value)) type += '-WILDCARD';
    // 单引号包裹并转义内部单引号，防止正则等特殊字符导致 YAML 解析报错
    const rule = `${type},${value}${i.params.includes('no-resolve') ? ',no-resolve' : ''}`.replace(/'/g, "''");
    lines.push(`  - '${rule}'`);
  }
  // 规则为空时输出 payload: []，避免生成非法 payload: null
  const body = lines.length ? `payload:\n${lines.join('\n')}` : 'payload: []';
  output = [...summaryLines(), body].join('\n');
} else {
  // 通用纯文本格式（Surge / Loon / Shadowrocket / Egern / Surfboard）
  // 进程路径一律写回 Surge 的 PROCESS-NAME,/路径 写法；明确是 Surge 时另外改用 Surge 的类型名、保留专有参数
  const SURGE_NAMES = { 'DST-PORT': 'DEST-PORT', 'SRC-IP-CIDR': 'SRC-IP' };
  const lines = [];
  for (const i of items) {
    if (isSurge && i.type === 'DOMAIN-REGEX') { skip(i.type); continue; }
    let type = i.type === 'PROCESS-PATH' ? 'PROCESS-NAME' : i.type;
    if (isSurge && SURGE_NAMES[type]) type = SURGE_NAMES[type];
    const params = isSurge ? i.params : i.params.filter(p => p === 'no-resolve');
    lines.push(`${type},${i.value}${params.map(p => `,${p}`).join('')}`);
  }
  output = [...summaryLines(), ...lines].join('\n');
}

logSummary();
// 末尾补换行：Mihomo 读到只有一行且没有换行的内容（如 payload: []）会报「缺少 payload」
$content = `${output}\n`;
