/**
 * Sub-Store 文件脚本：单源文件按客户端实时转换规则集格式
 * 源文件兼容纯文本、Clash YAML（含 payload:）、Quantumult X 写法及行内注释。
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
 * - sing-box：配置中需写 "format": "source"；脚本会自动跳过不支持的 IP-ASN，并将 IP-CIDR/IP-CIDR6 合并为 ip_cidr。
 * - Mihomo：使用 ?target=clash 时输出带 payload: 头的 YAML，配置中 format 需设为 yaml。
 * - Quantumult X：仅在传入 policy 时拼接 no-resolve，避免被误识别为策略名。
 */

// ==================== 1. 读取请求信息与参数 ====================
const headers = $options?._req?.headers || {};
const query = $options?._req?.query || {};
const args = typeof $arguments !== 'undefined' ? $arguments : {};
const ua = String(headers['user-agent'] || headers['User-Agent'] || '');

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
const target = String(query.target || args.target || hashClient || '').toLowerCase();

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
const rawContent = $content || $files?.[0] || '';

// ==================== 3. 统一解析源文件 ====================
// 兼容纯文本、Clash YAML（含 payload: 和 - 前缀）、引号包裹及行内注释
const items = [];
for (const rawLine of String(rawContent).split(/\r?\n/)) {
  const line = rawLine
    .replace(/\s+#.*$/, '')        // 剥离行内注释（如 "DOMAIN,a.com # 备注"）
    .trim()
    .replace(/^-\s*/, '')          // 剥离 YAML 列表前缀 "- "
    .replace(/^['"]|['"]$/g, '');  // 剥离首尾单/双引号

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

  if (type === 'DOMAIN-REGEX') {
    // 正则本身可能包含逗号（如 {1,3}），不能按逗号拆分
    value = rest;
  } else {
    const restParts = rest.split(',').map(s => s.trim());
    value = restParts[0];
    noResolve = restParts.slice(1).some(p => p.toLowerCase() === 'no-resolve');
  }

  if (!value) continue;
  items.push({ type, value, noResolve });
}

// ==================== 4. 按目标客户端格式化输出 ====================
if (client === 'singbox') {
  // sing-box 明文规则集（format: "source", version: 3），自动跳过不支持的 IP-ASN
  const rule = {};
  const map = {
    'DOMAIN': 'domain',
    'DOMAIN-SUFFIX': 'domain_suffix',
    'DOMAIN-KEYWORD': 'domain_keyword',
    'DOMAIN-REGEX': 'domain_regex',
    'IP-CIDR': 'ip_cidr',
    'IP-CIDR6': 'ip_cidr',
    'PROCESS-NAME': 'process_name'
  };

  for (const { type, value } of items) {
    const key = map[type];
    if (!key) continue;
    if (!rule[key]) rule[key] = [];
    rule[key].push(value);
  }

  $content = JSON.stringify(
    { version: 3, rules: Object.keys(rule).length ? [rule] : [] },
    null,
    2
  );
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
  const rawPolicy = query.policy || args.policy || '';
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
