# Sub-Store自用脚本仓库

收录 Sub-Store 自用脚本，用于生成 sing-box 配置、转换规则集和批量重命名订阅节点。

## 生成 sing-box 配置

`sub-store-config.js` 把订阅里的节点和端点填入模板已有的 `selector` 和 `urltest` 策略组，生成完整配置。

1. 在 Sub-Store 的「文件管理」里选用你的 sing-box JSON 模板。
2. 在「脚本操作」中填入下面的链接，再用参数编辑器把订阅链接填到 `url`。

   ```text
   https://raw.githubusercontent.com/inkzer0/substore-script-shelf/main/sub-store-config.js
   ```

此脚本改自 [xream/scripts 的 sing-box 模板脚本](https://github.com/xream/scripts/blob/main/surge/modules/sub-store-scripts/sing-box/template.js)。

## 转换规则集

`sub-store-file.js` 把同一份规则列表转换成不同客户端使用的格式。

1. 在 Sub-Store 新建普通文件，填入 `DOMAIN-SUFFIX,example.com` 这类规则，每行一条。
2. 在「脚本操作」中填入下面的链接。

   ```text
   https://raw.githubusercontent.com/inkzer0/substore-script-shelf/main/sub-store-file.js
   ```

3. 可在复制出的文件链接 [https://example.com/api/file/XXX](https://example.com/api/file/XXX) 中用 `target` 指定输出格式，例如下面的链接会返回 sing-box 规则集。

   ```text
   https://example.com/api/file/XXX?target=singbox
   ```

   上面的下载链接仅为示例，请使用你从 Sub-Store 复制的文件链接。

## singbox配置

示例配置：
   ```text
   https://raw.githubusercontent.com/inkzer0/substore-script-shelf/refs/heads/main/singbox-config.json
   ```
该配置的用法：使用substore的脚本注入订阅

1.在substore打开file（文件），内容选远程，填入上方json链接

2.脚本处理处，填入`sub-store-config.js` 


## 节点批量重命名

`rename.js` 用于识别节点地区、添加国旗、自动编号、保留或过滤关键词等。在 Sub-Store 的订阅或组合订阅中添加「脚本操作」，填入以下链接，按脚本头部说明设置 `#` 后的参数。

```text
https://raw.githubusercontent.com/inkzer0/substore-script-shelf/main/rename.js
```

来源：[Keywos 原版](https://raw.githubusercontent.com/Keywos/rule/main/rename.js)，[foriLLL 修改版（2025-08-08）](https://gist.github.com/foriLLL/f07e6063e4cd7543d2e19568fca55647/c6e11701b7e47b9e5881b073bdff78920db06005)。本仓库保存该版本的源码，仅增加来源注释。
