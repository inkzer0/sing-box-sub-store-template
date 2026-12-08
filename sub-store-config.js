/**
 * Sub-Store 文件脚本：将订阅节点注入 sing-box 模板配置
 *
 * 【配置步骤】
 * 在 Sub-Store 文件 -> 脚本操作 -> 远程链接 中填入本脚本地址并附带参数：
 * - 使用已有订阅：.../sub-store-config.js#name=机场名
 * - 使用组合订阅：.../sub-store-config.js#type=组合订阅&name=组合名
 * - 使用远程链接：.../sub-store-config.js#url=订阅链接（URL 参数中需 encodeURIComponent，前端可视化参数栏无需编码）
 *
 * 【节点插入规则（outbound 参数）】
 * - 省略 outbound：将全部订阅节点插入模板中每个 selector 和 urltest 分组。
 * - 指定 outbound：按组筛选插入，格式为 `🕳组名正则🏷节点名正则`（可多段拼接，`ℹ️` 表示忽略大小写，仅作用于 selector / urltest 分组）。
 *   示例：#name=机场&outbound=🕳^hk$🏷ℹ️香港|hk
 *
 * 【可选参数】
 * - includeUnsupportedProxy=true：保留不受支持的协议（如 SSR、Snell）。
 * - noCache：刷新脚本缓存（更新脚本后可加一次 #noCache）。
 *
 * 【自动兜底机制】
 * - 若某个分组插入后仍为空，会自动创建 COMPATIBLE (direct) 出站填入，防止 sing-box 启动报错。
 * - 若 selector 分组的 default 不在最终成员列表中，会自动移除该 default 避免校验失败。
 * - 自动跳过与模板已有 tag 重名的订阅节点，排除 shadowtls 辅助出站进入分组；仅在订阅包含 WireGuard 等 endpoint 时写入 endpoints 字段。
 */

log(`🚀 开始`)

const args = typeof $arguments !== 'undefined' ? $arguments : {}
let { type, name, outbound, includeUnsupportedProxy, url } = args

log(`传入参数 type: ${type}, name: ${name}, outbound: ${outbound}`)

if (!url && !name) {
  throw new Error('请传入订阅名称 (name) 或远程订阅链接 (url)')
}

type = /^1$|col|组合/i.test(String(type || '')) ? 'collection' : 'subscription'
const includeUnsupported = includeUnsupportedProxy === true || String(includeUnsupportedProxy).toLowerCase() === 'true'

const parser = ProxyUtils.JSON5 || JSON
log(`① 使用 ${ProxyUtils.JSON5 ? 'JSON5' : 'JSON'} 解析配置文件`)
let config
try {
  config = parser.parse($content || $files?.[0])
} catch (e) {
  log(`${e.message ?? e}`)
  throw new Error(`配置文件不是合法的 ${ProxyUtils.JSON5 ? 'JSON5' : 'JSON'} 格式`)
}

log(`② 获取订阅`)
let data = {}
if (url) {
  log(`读取远程订阅`)
  data = await produceArtifact({
    type: 'subscription',
    platform: 'sing-box',
    produceOpts: {
      'include-unsupported-proxy': includeUnsupported,
    },
    subscription: {
      name: name || 'remote-subscription',
      url,
      source: 'remote',
    },
  })
} else {
  log(`将读取名称为 ${name} 的 ${type === 'collection' ? '组合' : ''}订阅`)
  data = await produceArtifact({
    name,
    type,
    platform: 'sing-box',
    produceOpts: {
      'include-unsupported-proxy': includeUnsupported,
    },
  })
}

data = JSON.parse(data)
if (!Array.isArray(config.outbounds)) {
  config.outbounds = []
}

// 过滤与模板已有 tag 冲突或订阅内重复的节点，避免 sing-box 报 duplicate tag
const existingTags = new Set(
  [...config.outbounds, ...(Array.isArray(config.endpoints) ? config.endpoints : [])]
    .map(item => item?.tag)
    .filter(Boolean)
)
const outbounds = (data.outbounds ?? []).filter(
  item => item?.tag && !existingTags.has(item.tag) && existingTags.add(item.tag)
)
const endpoints = (data.endpoints ?? []).filter(
  item => item?.tag && !existingTags.has(item.tag) && existingTags.add(item.tag)
)
const proxies = [...outbounds, ...endpoints]
log(`获取到 ${outbounds.length} 个有效节点, ${endpoints.length} 个有效端点`)

log(`③ outbound 规则解析`)
const outboundStr = typeof outbound === 'string' ? outbound : ''
const rules = outboundStr
  .split('🕳')
  .map(rule => rule.trim())
  .filter(Boolean)
  .map(rule => {
    const sepIndex = rule.indexOf('🏷')
    const groupPattern = sepIndex === -1 ? rule : rule.slice(0, sepIndex)
    const nodePattern = sepIndex === -1 ? '.*' : rule.slice(sepIndex + '🏷'.length)
    return { group: createRegExp(groupPattern), node: createRegExp(nodePattern) }
  })

log(`④ outbound 插入节点`)
const allTags = proxies
  .filter(proxy => proxy.type !== 'shadowtls')
  .map(proxy => proxy.tag)
let fallbackTag
for (const group of config.outbounds.slice()) {
  if (group.type !== 'selector' && group.type !== 'urltest') continue

  let tags = allTags
  if (rules.length) {
    const matches = group.tag ? rules.filter(rule => rule.group.test(group.tag)) : []
    tags = []
    for (const rule of matches) {
      for (const tag of allTags) {
        if (rule.node.test(tag)) tags.push(tag)
      }
    }
  }

  const members = new Set(group.outbounds ?? [])
  for (const tag of tags) members.add(tag)
  if (members.size === 0) {
    if (!fallbackTag) {
      const used = new Map(
        [...config.outbounds, ...(Array.isArray(config.endpoints) ? config.endpoints : []), ...proxies]
          .map(item => [item.tag, item.type])
      )
      fallbackTag = 'COMPATIBLE'
      while (used.has(fallbackTag) && used.get(fallbackTag) !== 'direct') fallbackTag += '-direct'
      if (!used.has(fallbackTag)) config.outbounds.push({ type: 'direct', tag: fallbackTag })
    }
    members.add(fallbackTag)
  }
  if (group.type === 'selector' && group.default && !members.has(group.default)) {
    delete group.default
  }
  group.outbounds = [...members]
}

config.outbounds.push(...outbounds)
if (endpoints.length) {
  if (!Array.isArray(config.endpoints)) {
    config.endpoints = []
  }
  config.endpoints.push(...endpoints)
}

$content = JSON.stringify(config, null, 2)

function log(v) {
  console.log(`[📦 sing-box 模板脚本] ${v}`)
}
function createRegExp(pattern) {
  return new RegExp(pattern.replace(/ℹ️/g, ''), pattern.includes('ℹ️') ? 'i' : undefined)
}

log(`🔚 结束`)