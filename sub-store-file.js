/**
 * Sub-Store 文件脚本：根据客户端自动转换规则集格式
 *
 * 使用方式（在 Sub-Store 文件 -> 脚本操作 -> 链接 中填入本脚本地址）：
 * 1. 自动识别（不加参数）：根据客户端请求的 User-Agent 自动判断输出格式
 * 2. 脚本链接指定格式（通过 # 传参，支持与 noCache 组合）：
 *    - .../sub-store-file.js#singbox            强制输出 sing-box source JSON (v3)
 *    - .../sub-store-file.js#clash              强制输出 Mihomo / Clash YAML
 *    - .../sub-store-file.js#qx&policy=Global   强制输出 Quantumult X 格式并指定策略
 *    - .../sub-store-file.js#text               强制输出纯文本（Surge / Loon / Shadowrocket 等）
 *    - .../sub-store-file.js#singbox&noCache    强制输出并跳过 Sub-Store 脚本缓存
 * 3. 订阅/文件链接指定格式（通过 ? 传参，优先级最高）：
 *    - .../api/file/Apple-Siri?target=singbox
 *    - .../api/file/Apple-Siri?target=qx&policy=Global
 */

// ==================== 1. 读取请求信息与参数 ====================
const req = typeof $options !== 'undefined' ? $options?._req : undefined;
const headers = req?.headers || {};
const query = req?.query || {};
const args = typeof $arguments !== 'undefined' && $arguments ? $arguments : {};
const ua = String(headers['user-agent'] || headers['User-Agent'] || '');

const getStrParam = (val) => (typeof val === 'string' ? val.trim() : '');

// 支持在脚本链接末尾直接简写客户端名（如 #singbox、#clash），Sub-Store 会将其解析为 $arguments[key] = true
const aliases = [
  'singbox', 'sing-box',
  'clash', 'mihomo', 'yaml',
  'qx', 'quantumultx',
  'text', 'surge', 'loon', 'shadowrocket', 'egern', 'surfboard'
];
const hashClient = Object.keys(args).find(
  k => args[k] !== false && args[k] !== 'false' && aliases.includes(k.toLowerCase())
) || '';

// 目标格式优先级：文件链接 ?target= > 脚本链接 #target= > 脚本链接 #客户端简写 > User-Agent 自动识别
const target = (getStrParam(query.target) || getStrParam(args.target) || hashClient).toLowerCase();

let client = 'text'; // 默认输出通用纯文本（Surge / Loon / Shadowrocket / Egern / Surfboard）
if (target === 'singbox' || target === 'sing-box' || (!target && /sing-box|\b(sfi|sfa|sfm|sft)\b/i.test(ua))) {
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
const rawContent =
  (typeof $content !== 'undefined' && $content) ||
  (typeof $files !== 'undefined' && $files?.[0]) ||
  '';

// ==================== 3. 统一解析源文件 ====================
// 兼容 UTF-8 BOM、纯文本、Clash YAML（含 payload: 和 - 前缀）、引号转义及行内注释
const items = [];
const seen = new Set();
const rawValueTypes = new Set(['DOMAIN-REGEX', 'AND', 'OR', 'NOT']);

for (const rawLine of String(rawContent).replace(/^\uFEFF/, '').split(/\r?\n/)) {
  let line = rawLine
    .replace(/\s+(?:#|\/\/).*$/, '') // 剥离行内 # 或 // 注释
    .trim()
    .replace(/^-\s*/, '');           // 剥离 YAML 列表前缀 "- "

  // 仅在成对包裹时剥离首尾引号并还原转义，避免误删正则末尾字符
  if (line.startsWith("'") && line.endsWith("'") && line.length >= 2) {
    line = line.slice(1, -1).replace(/''/g, "'").trim();
  } else if (line.startsWith('"') && line.endsWith('"') && line.length >= 2) {
    line = line.slice(1, -1).replace(/\\"/g, '"').trim();
  }

  // 跳过空行、整行注释及 YAML 的 payload 头
  if (!line || line.startsWith('#') || line.startsWith('//') || line === 'payload:') continue;

  const firstComma = line.indexOf(',');
  if (firstComma === -1) continue;

  let type = line.slice(0, firstComma).trim().toUpperCase();
  const rest = line.slice(firstComma + 1).trim();
  if (!rest) continue;

  // 归一化 Quantumult X 写法，方便源文件混写
  if (type === 'HOST') type = 'DOMAIN';
  if (type === 'HOST-SUFFIX') type = 'DOMAIN-SUFFIX';
  if (type === 'HOST-KEYWORD') type = 'DOMAIN-KEYWORD';
  if (type === 'IP6-CIDR') type = 'IP-CIDR6';

  let value = '';
  let noResolve = false;

  if (rawValueTypes.has(type)) {
    // 正则与复合逻辑规则（AND/OR/NOT）内部含逗号，不能按逗号拆分
    value = rest;
  } else {
    const restParts = rest.split(',').map(s => s.trim());
    value = restParts[0];
    noResolve = restParts.slice(1).some(p => p.toLowerCase() === 'no-resolve');
  }

  if (!value) continue;

  const dedupeKey = `${type}\0${value}\0${noResolve ? 1 : 0}`;
  if (seen.has(dedupeKey)) continue;
  seen.add(dedupeKey);

  items.push({ type, value, noResolve });
}

// ==================== 4. 按目标客户端格式化输出 ====================
if (client === 'singbox') {
  // sing-box Headless Rule 仅 domain* 四个字段内部为 OR，
  // 与 ip_cidr、process_name 之间均为 AND，必须拆成独立规则对象放进 rules 数组
  const domainRule = {};
  const ipCidrs = new Set();
  const processNames = new Set();
  const domainMap = {
    'DOMAIN': 'domain',
    'DOMAIN-SUFFIX': 'domain_suffix',
    'DOMAIN-KEYWORD': 'domain_keyword',
    'DOMAIN-REGEX': 'domain_regex'
  };

  for (const { type, value } of items) {
    if (type === 'IP-CIDR' || type === 'IP-CIDR6') {
      ipCidrs.add(value);
    } else if (type === 'PROCESS-NAME') {
      processNames.add(value);
    } else if (domainMap[type]) {
      const key = domainMap[type];
      if (!domainRule[key]) domainRule[key] = new Set();
      domainRule[key].add(value);
    }
  }

  const rules = [];
  if (Object.keys(domainRule).length) {
    const serialized = {};
    for (const [k, set] of Object.entries(domainRule)) {
      serialized[k] = [...set];
    }
    rules.push(serialized);
  }
  if (ipCidrs.size) rules.push({ ip_cidr: [...ipCidrs] });
  if (processNames.size) rules.push({ process_name: [...processNames] });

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
  const rawPolicy = getStrParam(query.policy) || getStrParam(args.policy);

  // QX 要求 no-resolve 位于第 4 列；未传 policy 但规则带 no-resolve 时用 PROXY 占位（供 filter_remote 的 force-policy 覆盖）
  $content = items
    .filter(i => map[i.type])
    .map(i => {
      const policy = rawPolicy || (i.noResolve ? 'PROXY' : '');
      return `${map[i.type]},${i.value}${policy ? `,${policy}` : ''}${i.noResolve ? ',no-resolve' : ''}`;
    })
    .join('\n');
} else if (client === 'clash') {
  // Mihomo / Clash YAML 格式：规则为空时输出 payload: []，避免生成非法 payload: null
  if (items.length === 0) {
    $content = 'payload: []';
  } else {
    const lines = items.map(i => {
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
