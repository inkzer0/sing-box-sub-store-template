const headers = $options?._req?.headers || {};
const query = $options?._req?.query || {};
const ua = String(headers['user-agent'] || headers['User-Agent'] || '');
const target = String(query.target || $options?.target || '').toLowerCase();

// 1. 识别客户端（URL ?target= 或脚本 #target= 优先于 User-Agent）
let client = 'text'; // 默认纯文本（Surge / Loon / Shadowrocket / Egern / Surfboard）
if (target === 'singbox' || target === 'sing-box' || (!target && /sing-box|\b(sfi|sfa|sfm)\b/i.test(ua))) {
  client = 'singbox';
} else if (target === 'qx' || target === 'quantumultx' || (!target && /quantumult/i.test(ua))) {
  client = 'qx';
} else if (target === 'clash' || target === 'mihomo' || target === 'yaml' || (!target && /clash|mihomo|stash|flclash|verge|nyanpasu/i.test(ua))) {
  client = 'clash';
} else if (['text', 'surge', 'loon', 'shadowrocket', 'egern', 'surfboard'].includes(target)) {
  client = 'text';
}

// 2. 兼容读取原始文件内容（优先 $content，兜底 $files[0]）
const rawContent = $content ?? $files?.[0] ?? '';

// 3. 统一解析源文件（兼容纯文本、Clash YAML、行内注释）
const items = [];
for (const rawLine of String(rawContent).split(/\r?\n/)) {
  const line = rawLine
    .replace(/\s+#.*$/, '')
    .trim()
    .replace(/^-\s*/, '')
    .replace(/^['"]|['"]$/g, '');
  if (!line || line.startsWith('#') || line.startsWith('//') || line === 'payload:') continue;

  const parts = line.split(',').map(s => s.trim());
  if (parts.length < 2) continue;

  let type = parts[0].toUpperCase();
  if (type === 'HOST') type = 'DOMAIN';
  if (type === 'HOST-SUFFIX') type = 'DOMAIN-SUFFIX';
  if (type === 'HOST-KEYWORD') type = 'DOMAIN-KEYWORD';
  if (type === 'IP6-CIDR') type = 'IP-CIDR6';

  const value = parts[1];
  const noResolve = parts.slice(2).some(p => p.toLowerCase() === 'no-resolve');
  items.push({ type, value, noResolve });
}

// 4. 按目标客户端输出
if (client === 'singbox') {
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
  $content = JSON.stringify({ version: 3, rules: Object.keys(rule).length ? [rule] : [] }, null, 2);
} else if (client === 'qx') {
  const map = {
    'DOMAIN': 'HOST',
    'DOMAIN-SUFFIX': 'HOST-SUFFIX',
    'DOMAIN-KEYWORD': 'HOST-KEYWORD',
    'IP-CIDR': 'IP-CIDR',
    'IP-CIDR6': 'IP6-CIDR',
    'IP-ASN': 'IP-ASN'
  };
  const policy = query.policy || $options?.policy ? `,${query.policy || $options?.policy}` : '';
  $content = items
    .filter(i => map[i.type])
    .map(i => `${map[i.type]},${i.value}${policy}${i.noResolve ? ',no-resolve' : ''}`)
    .join('\n');
} else if (client === 'clash') {
  const lines = items.map(i => {
    const rule = `${i.type},${i.value}${i.noResolve ? ',no-resolve' : ''}`.replace(/'/g, "''");
    return `  - '${rule}'`;
  });
  $content = `payload:\n${lines.join('\n')}`;
} else {
  $content = items
    .map(i => `${i.type},${i.value}${i.noResolve ? ',no-resolve' : ''}`)
    .join('\n');
}
