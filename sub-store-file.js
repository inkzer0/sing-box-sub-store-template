/**
 * Sub-Store 文件脚本：单源文件按客户端实时转换规则集格式
 * 源文件兼容纯文本、Clash YAML（含 classical / domain / ipcidr）、Quantumult X 写法及注释。
 *
 * 【配置步骤】
 * 在 Sub-Store 文件 -> 脚本操作 -> 远程链接 中填入本脚本地址即可（无需额外参数）。
 * 更新脚本代码后，勾选一次「关闭缓存」或在脚本链接末尾加 #noCache 保存以刷新缓存。
 *
 * 【推荐用法：在各客户端配置中通过 ?target= 显式指定格式（最稳，不受 UA 变动影响）】
 * - sing-box (source JSON):         .../api/file/规则名?target=singbox
 * - Mihomo / Clash (YAML):          .../api/file/规则名?target=clash
 * - Quantumult X:                   .../api/file/规则名?target=qx&policy=Global
 * - Surge:                          .../api/file/规则名?target=surge（保留 include-children、extended-matching 等 Surge 专有参数）
 * - Loon / 小火箭等 (纯文本):       .../api/file/规则名?target=text
 *
 * 【其他用法（按优先级：?target= > #target= > #客户端简写 > User-Agent 自动识别）】
 * 1. 脚本链接锁定输出（通过 # 传参，支持与 noCache 组合）：
 *    - .../sub-store-file.js#singbox
 *    - .../sub-store-file.js#clash
 *    - .../sub-store-file.js#qx&policy=Global
 *    - .../sub-store-file.js#singbox&noCache
 * 2. 自动识别（不传参）：按请求头 User-Agent 关键词匹配（不区分大小写，未命中默认输出纯文本）：
 *    - sing-box：sing-box、Go-http-client、SFI、SFA、SFM、SFT
 *    - Quantumult X：Quantumult
 *    - Mihomo / Clash：Clash、Mihomo、Stash、FlClash、Verge、Nyanpasu
 *    - Surge：Surge（按 Surge 输出，保留其专有参数）
 *
 * 【注意事项】
 * - sing-box：配置中需写 "format": "source"；输出 version 1，sing-box 1.8 及以上都能读。
 *   域名与 IP 归为一个规则对象（相互为「或」）；进程、端口、来源地址与域名是「与」的关系，各自拆成独立对象。
 *   不支持的 IP-ASN、GEOIP、USER-AGENT、URL-REGEX、逻辑规则会跳过，跳过的条数记在 Sub-Store 日志里。
 * - Mihomo：输出带 payload: 头的 classical 规则集，配置中需写 behavior: classical、format: yaml。
 *   Mihomo 不支持的 USER-AGENT、URL-REGEX 会跳过；带通配符的 PROCESS-NAME 改写为 PROCESS-NAME-WILDCARD。
 * - Quantumult X：仅在传入 policy 时拼接 no-resolve，避免被误识别为策略名。
 * - 纯文本、Clash、QX 输出里若有跳过或无法识别的行，开头会多一行 # 注释写明条数，便于排查。
 * - 源文件里 Clash domain 写法的 .example.com 按 DOMAIN-SUFFIX 处理（会多匹配 example.com 本身），
 *   *.example.com 按 DOMAIN-WILDCARD 处理（会多匹配多级子域）。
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

// 支持在脚本链接末尾直接简写客户端名（如 #singbox、#clash），Sub-Store 会将其解析为 $arguments[key] = true
const aliases = [
  'singbox', 'sing-box',
  'clash', 'mihomo', 'yaml',
  'qx', 'quantumultx',
  'text', 'surge', 'loon', 'shadowrocket', 'egern', 'surfboard'
];
const hashClient = Object.keys(args).find(
  k => args[k] !== false && aliases.includes(k.toLowerCase())
) || '';

// 目标格式优先级：文件链接 ?target= > 脚本链接 #target= > 脚本链接 #客户端简写 > User-Agent 自动识别
const target = (getStringParam(query.target) || getStringParam(args.target) || hashClient).toLowerCase();

let client = 'text'; // 默认输出通用纯文本（Surge / Loon / Shadowrocket / Egern / Surfboard）
if (target === 'singbox' || target === 'sing-box' || (!target && /sing-box|go-http-client|\b(sfi|sfa|sfm|sft)\b/i.test(ua))) {
  // sing-box 内核拉取远程 rule_set 时不设 User-Agent，Go 默认发 Go-http-client/x.x
  client = 'singbox';
} else if (target === 'qx' || target === 'quantumultx' || (!target && /quantumult/i.test(ua))) {
  client = 'qx';
} else if (target === 'clash' || target === 'mihomo' || target === 'yaml' || (!target && /clash|mihomo|stash|flclash|verge|nyanpasu/i.test(ua))) {
  client = 'clash';
}
// 纯文本输出中，只有明确是 Surge 时才保留 Surge 专有参数，其他客户端可能不认识
const isSurge = client === 'text' && (target === 'surge' || (!target && /surge/i.test(ua)));

// ==================== 2. 读取原始文件内容 ====================
// 多个脚本串联时上游结果在 $content，首个脚本时原始内容通常在 $files[0]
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
// 归一化别名：Quantumult X 写法、Surge 的 DEST-PORT
const TYPE_ALIASES = {
  'HOST': 'DOMAIN',
  'HOST-SUFFIX': 'DOMAIN-SUFFIX',
  'HOST-KEYWORD': 'DOMAIN-KEYWORD',
  'HOST-WILDCARD': 'DOMAIN-WILDCARD',
  'IP6-CIDR': 'IP-CIDR6',
  'DEST-PORT': 'DST-PORT'
};
// 域名不区分大小写，去重前统一转小写
const DOMAIN_TYPES = new Set(['DOMAIN', 'DOMAIN-SUFFIX', 'DOMAIN-KEYWORD', 'DOMAIN-WILDCARD']);
// 保留的规则参数；其余列（如 QX 源文件里的策略名）一律丢弃
const KEPT_PARAMS = ['no-resolve', 'extended-matching', 'include-children'];

const LABEL = '[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?';
const DOMAIN_RE = new RegExp(`^${LABEL}(?:\\.${LABEL})+$`, 'i');
const DOMAIN_SUFFIX_RE = new RegExp(`^${LABEL}(?:\\.${LABEL})*$`, 'i');

// 返回规范化的 CIDR（不带前缀的单个地址补 /32、/128），不合法返回空串
function parseIPv4(s) {
  const m = s.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?:\/(\d{1,2}))?$/);
  if (!m || m[1].split('.').some(o => Number(o) > 255)) return '';
  const prefix = m[2] === undefined ? 32 : Number(m[2]);
  return prefix <= 32 ? `${m[1]}/${prefix}` : '';
}
function parseIPv6(s) {
  const m = s.match(/^([0-9a-f:.]+)(?:\/(\d{1,3}))?$/i);
  if (!m || (m[1].match(/:/g) || []).length < 2) return '';
  const prefix = m[2] === undefined ? 128 : Number(m[2]);
  return prefix <= 128 ? `${m[1]}/${prefix}` : '';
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
    for (const p of params) if (!existing.params.includes(p)) existing.params.push(p);
    return;
  }
  const entry = { type, value, params: params.slice() };
  dedupMap.set(key, entry);
  items.push(entry);
}

// 不带逗号的行：Clash behavior: domain / ipcidr 写法
function parseBareLine(line) {
  const v4 = parseIPv4(line);
  if (v4) return addItem('IP-CIDR', v4), true;
  const v6 = parseIPv6(line);
  if (v6) return addItem('IP-CIDR6', v6), true;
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
    /^payload:\s*(\[\s*\])?$/.test(line);
}

for (const rawLine of rawContent.split(/\r?\n/)) {
  let line = rawLine.trim();
  if (isSkippable(line)) continue;

  // 剥离 YAML 列表前缀 "- "
  line = line.replace(/^-\s*/, '');

  // 成对剥离首尾引号并还原转义；仅在引号外剥离行内注释（# 或 //）
  if (line.startsWith("'")) {
    const m = line.match(/^'((?:[^']|'')*)'(?:\s*(?:#|\/\/).*)?$/);
    if (!m) { unknownCount++; continue; }
    line = m[1].replace(/''/g, "'").trim();
  } else if (line.startsWith('"')) {
    const m = line.match(/^"((?:[^"\\]|\\.)*)"(?:\s*(?:#|\/\/).*)?$/);
    if (!m) { unknownCount++; continue; }
    line = m[1].replace(/\\(["\\])/g, '$1').trim();
  } else {
    line = line.replace(/\s+(?:#|\/\/).*$/, '').trim();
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
    // 正则本身可能包含逗号（如 {1,3}），不按逗号拆分
    addItem(type, rest);
    continue;
  }

  const parts = rest.split(',').map(s => s.trim());
  let value = parts[0];
  const params = parts.slice(1).map(p => p.toLowerCase()).filter(p => KEPT_PARAMS.includes(p));

  if (type === 'IP-CIDR' || type === 'IP-CIDR6') {
    // 按地址本身判断 v4 / v6，并补全前缀
    const v4 = parseIPv4(value);
    const v6 = v4 ? '' : parseIPv6(value);
    if (!v4 && !v6) { unknownCount++; continue; }
    type = v4 ? 'IP-CIDR' : 'IP-CIDR6';
    value = v4 || v6;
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
  const lines = summaryLines();
  if (!lines.length) return;
  const msg = `[规则集转换 → ${client}] ${lines.map(l => l.replace(/^#\s*/, '')).join('；')}`;
  if (typeof $substore !== 'undefined' && $substore && typeof $substore.info === 'function') $substore.info(msg);
  else console.log(msg);
}
const hasWildcard = v => /[*?]/.test(v);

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
    'DOMAIN-REGEX': 'domain_regex',
    'IP-CIDR': 'ip_cidr',
    'IP-CIDR6': 'ip_cidr'
  };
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
    } else if (type === 'DOMAIN-WILDCARD') {
      put('main', 'domain_regex', wildcardToRegex(value));
    } else if ((type === 'PROCESS-NAME' || type === 'PROCESS-PATH') && !hasWildcard(value)) {
      const field = type === 'PROCESS-NAME' ? 'process_name' : 'process_path';
      put(field, field, value);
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
  logSummary();
  $content = JSON.stringify({ version: 1, rules }, null, 2);
} else if (client === 'qx') {
  // Quantumult X 格式：TYPE,VALUE[,POLICY[,no-resolve]]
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
  // 去掉策略名里的逗号与换行，避免拼出多余的列或多余的行
  const rawPolicy = (getStringParam(query.policy) || getStringParam(args.policy)).replace(/[,\r\n]/g, '').trim();
  const policy = rawPolicy ? `,${rawPolicy}` : '';

  // 注意：QX 要求 no-resolve 位于第 4 列；未指定 policy 时不拼接 no-resolve，避免被误识别为策略名
  const lines = [];
  for (const i of items) {
    if (!map[i.type]) { skip(i.type); continue; }
    const noResolve = rawPolicy && i.params.includes('no-resolve') ? ',no-resolve' : '';
    lines.push(`${map[i.type]},${i.value}${policy}${noResolve}`);
  }
  logSummary();
  $content = [...summaryLines(), ...lines].join('\n');
} else if (client === 'clash') {
  // Mihomo classical 规则集；Mihomo 不认 USER-AGENT、URL-REGEX（遇到只会打警告跳过）
  const UNSUPPORTED = new Set(['USER-AGENT', 'URL-REGEX']);
  const lines = [];
  for (const i of items) {
    if (UNSUPPORTED.has(i.type)) { skip(i.type); continue; }
    let type = i.type;
    if ((type === 'PROCESS-NAME' || type === 'PROCESS-PATH') && hasWildcard(i.value)) type += '-WILDCARD';
    // 单引号包裹并转义内部单引号，防止正则等特殊字符导致 YAML 解析报错
    const rule = `${type},${i.value}${i.params.includes('no-resolve') ? ',no-resolve' : ''}`.replace(/'/g, "''");
    lines.push(`  - '${rule}'`);
  }
  logSummary();
  // 规则为空时输出 payload: []，避免生成非法 payload: null
  const body = lines.length ? `payload:\n${lines.join('\n')}` : 'payload: []';
  $content = [...summaryLines(), body].join('\n');
} else {
  // 通用纯文本格式（Surge / Loon / Shadowrocket / Egern / Surfboard）
  // 只有确定是 Surge 时才保留 include-children、extended-matching
  const lines = items.map(i => {
    const params = isSurge ? i.params : i.params.filter(p => p === 'no-resolve');
    return `${i.type},${i.value}${params.map(p => `,${p}`).join('')}`;
  });
  logSummary();
  $content = [...summaryLines(), ...lines].join('\n');
}
