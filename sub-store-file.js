/**
 * Sub-Store 文件脚本：单源文件按客户端实时转换规则集格式
 * 源文件兼容纯文本、Clash YAML（含 classical / domain / ipcidr）、Quantumult X 写法及注释。
 *
 * 【配置步骤】
 * 在 Sub-Store 文件 -> 脚本操作 -> 远程链接 中填入本脚本地址即可（无需额外参数）。
 * 更新脚本代码后，勾选一次「关闭缓存」或在脚本链接末尾加 #noCache 保存以刷新缓存。
 *
 * 【推荐用法：在各客户端配置中通过 ?target= 显式指定格式（最稳，不受 UA 变动影响）】
 * - sing-box (source JSON v3):      .../api/file/规则名?target=singbox
 * - Mihomo / Clash (YAML):          .../api/file/规则名?target=clash
 * - Quantumult X:                   .../api/file/规则名?target=qx&policy=Global
 * - Surge / Loon / 小火箭 (纯文本): .../api/file/规则名?target=text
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
 *
 * 【注意事项】
 * - sing-box：配置中需写 "format": "source"；脚本会自动跳过不支持的 IP-ASN，将 IP-CIDR/IP-CIDR6 合并为 ip_cidr，并将 process_name 拆分为独立规则对象。
 * - Mihomo：使用 ?target=clash 时输出带 payload: 头的 YAML，配置中 format 需设为 yaml。
 * - Quantumult X：仅在传入 policy 时拼接 no-resolve，避免被误识别为策略名。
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
  // sing-box 内核拉取远程 rule_set 时默认使用 Go-http-client 作为 User-Agent
  client = 'singbox';
} else if (target === 'qx' || target === 'quantumultx' || (!target && /quantumult/i.test(ua))) {
  client = 'qx';
} else if (target === 'clash' || target === 'mihomo' || target === 'yaml' || (!target && /clash|mihomo|stash|flclash|verge|nyanpasu/i.test(ua))) {
  client = 'clash';
} else if (['text', 'surge', 'loon', 'shadowrocket', 'egern', 'surfboard'].includes(target)) {
  client = 'text';
}

// ==================== 2. 读取原始文件内容 ====================
// 多个脚本串联时上游结果在 $content，首个脚本时原始内容通常在 $files[0]
const rawContent = String($content || $files?.[0] || '').replace(/^\uFEFF/, '');

// ==================== 3. 统一解析源文件 ====================
const VALID_TYPES = new Set([
  'DOMAIN', 'DOMAIN-SUFFIX', 'DOMAIN-KEYWORD', 'DOMAIN-REGEX',
  'IP-CIDR', 'IP-CIDR6', 'IP-ASN',
  'PROCESS-NAME', 'PROCESS-PATH',
  'USER-AGENT', 'URL-REGEX',
  'DST-PORT', 'SRC-PORT', 'SRC-IP-CIDR', 'GEOIP'
]);

const IPV4_CIDR_RE = /^(?:\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/;
const IPV6_CIDR_RE = /^[0-9a-f:]+\/\d{1,3}$/i;
const DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i;
const DOMAIN_SUFFIX_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i;

const items = [];
const dedupMap = new Map();

function addItem(type, value, noResolve) {
  if (!type || !value || !VALID_TYPES.has(type)) return;
  const key = `${type}\0${value}`;
  const existing = dedupMap.get(key);
  if (existing) {
    if (noResolve) existing.noResolve = true;
    return;
  }
  const entry = { type, value, noResolve: Boolean(noResolve) };
  dedupMap.set(key, entry);
  items.push(entry);
}

for (const rawLine of rawContent.split(/\r?\n/)) {
  let line = rawLine.trim();
  if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith(';') || line === 'payload:') {
    continue;
  }

  // 剥离 YAML 列表前缀 "- "
  line = line.replace(/^-\s*/, '');

  // 成对剥离首尾引号并还原转义；仅在引号外剥离行内注释（# 或 //）
  if (line.startsWith("'")) {
    const m = line.match(/^'((?:[^']|'')*)'(?:\s*(?:#|\/\/).*)?$/);
    if (!m) continue;
    line = m[1].replace(/''/g, "'").trim();
  } else if (line.startsWith('"')) {
    const m = line.match(/^"((?:[^"\\]|\\.)*)"(?:\s*(?:#|\/\/).*)?$/);
    if (!m) continue;
    line = m[1].replace(/\\(["\\])/g, '$1').trim();
  } else {
    line = line.replace(/\s+(?:#|\/\/).*$/, '').trim();
  }

  if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith(';') || line === 'payload:') {
    continue;
  }

  const firstComma = line.indexOf(',');
  if (firstComma === -1) {
    // 兼容 Clash behavior: domain / ipcidr 格式
    if (line.startsWith('+.')) {
      const domain = line.slice(2);
      if (DOMAIN_SUFFIX_RE.test(domain)) addItem('DOMAIN-SUFFIX', domain, false);
    } else if (line.startsWith('.')) {
      const domain = line.slice(1);
      if (DOMAIN_SUFFIX_RE.test(domain)) addItem('DOMAIN-SUFFIX', domain, false);
    } else if (IPV4_CIDR_RE.test(line)) {
      addItem('IP-CIDR', line, false);
    } else if (line.includes(':') && IPV6_CIDR_RE.test(line)) {
      addItem('IP-CIDR6', line, false);
    } else if (DOMAIN_RE.test(line)) {
      addItem('DOMAIN', line, false);
    }
    continue;
  }

  let type = line.slice(0, firstComma).trim().toUpperCase();
  const rest = line.slice(firstComma + 1).trim();
  if (!rest) continue;

  // 归一化 Quantumult X 写法，方便源文件混写
  if (type === 'HOST') type = 'DOMAIN';
  else if (type === 'HOST-SUFFIX') type = 'DOMAIN-SUFFIX';
  else if (type === 'HOST-KEYWORD') type = 'DOMAIN-KEYWORD';
  else if (type === 'IP6-CIDR') type = 'IP-CIDR6';

  let value = '';
  let noResolve = false;

  if (type === 'DOMAIN-REGEX' || type === 'URL-REGEX') {
    // 正则本身可能包含逗号（如 {1,3}），不按逗号拆分
    value = rest;
  } else {
    const restParts = rest.split(',').map(s => s.trim());
    value = restParts[0];
    noResolve = restParts.slice(1).some(p => p.toLowerCase() === 'no-resolve');
  }

  addItem(type, value, noResolve);
}

// ==================== 4. 按目标客户端格式化输出 ====================
if (client === 'singbox') {
  // sing-box 明文规则集（format: "source", version: 3），自动跳过不支持的 IP-ASN
  // 注意：域名/IP 字段之间为 OR 关系，但与 process_name 为 AND 关系，必须拆分为独立规则对象
  const rule = {};
  const seenByKey = {};
  const processNames = new Set();
  const map = {
    'DOMAIN': 'domain',
    'DOMAIN-SUFFIX': 'domain_suffix',
    'DOMAIN-KEYWORD': 'domain_keyword',
    'DOMAIN-REGEX': 'domain_regex',
    'IP-CIDR': 'ip_cidr',
    'IP-CIDR6': 'ip_cidr'
  };

  for (const { type, value } of items) {
    if (type === 'PROCESS-NAME') {
      processNames.add(value);
      continue;
    }
    const key = map[type];
    if (!key) continue;
    if (!seenByKey[key]) {
      seenByKey[key] = new Set();
      rule[key] = [];
    }
    if (!seenByKey[key].has(value)) {
      seenByKey[key].add(value);
      rule[key].push(value);
    }
  }

  const rules = [];
  if (Object.keys(rule).length) rules.push(rule);
  if (processNames.size) rules.push({ process_name: Array.from(processNames) });

  $content = JSON.stringify({ version: 3, rules }, null, 2);
} else if (client === 'qx') {
  // Quantumult X 格式：TYPE,VALUE[,POLICY[,no-resolve]]
  const map = {
    'DOMAIN': 'HOST',
    'DOMAIN-SUFFIX': 'HOST-SUFFIX',
    'DOMAIN-KEYWORD': 'HOST-KEYWORD',
    'IP-CIDR': 'IP-CIDR',
    'IP-CIDR6': 'IP6-CIDR',
    'IP-ASN': 'IP-ASN'
  };
  const rawPolicy = getStringParam(query.policy) || getStringParam(args.policy);
  const policy = rawPolicy ? `,${rawPolicy}` : '';

  // 注意：QX 要求 no-resolve 位于第 4 列；未指定 policy 时不拼接 no-resolve，避免被误识别为策略名
  $content = items
    .filter(i => map[i.type])
    .map(i => `${map[i.type]},${i.value}${policy}${rawPolicy && i.noResolve ? ',no-resolve' : ''}`)
    .join('\n');
} else if (client === 'clash') {
  // Mihomo / Clash YAML 格式：规则为空时输出 payload: []，避免生成非法 payload: null
  if (items.length === 0) {
    $content = 'payload: []';
  } else {
    const lines = items.map(i => {
      // 单引号包裹并转义内部单引号，防止正则等特殊字符导致 YAML 解析报错
      const rule = `${i.type},${i.value}${i.noResolve ? ',no-resolve' : ''}`.replace(/'/g, "''");
      return `  - '${rule}'`;
    });
    $content = `payload:\n${lines.join('\n')}`;
  }
} else {
  // 通用纯文本格式（Surge / Loon / Shadowrocket / Egern / Surfboard）
  $content = items
    .map(i => `${i.type},${i.value}${i.noResolve ? ',no-resolve' : ''}`)
    .join('\n');
}