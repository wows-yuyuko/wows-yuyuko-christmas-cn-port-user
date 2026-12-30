# 战舰世界船池提交

油猴脚本：读取官网的账号ID与港口战舰ID，提交到 [wows.shinoaki.com](https://wows.shinoaki.com)，用于统计玩家的圣诞船池与掉落概率。

支持国服、亚服、美服、欧服、莱服五个服务器，在任意一个区的军械库页面使用。

## 支持的服务器

| 服务器 | 军械库                                                                    |
|--------|---------------------------------------------------------------------------|
| 国服   | [armory.wowsgame.cn](https://armory.wowsgame.cn/zh-cn/)                   |
| 亚服   | [armory.worldofwarships.asia](https://armory.worldofwarships.asia/zh-sg/) |
| 美服   | [armory.worldofwarships.com](https://armory.worldofwarships.com/zh-sg/)   |
| 欧服   | [armory.worldofwarships.eu](https://armory.worldofwarships.eu/zh-sg/)     |
| 莱服   | [armory.korabli.su](https://armory.korabli.su/ru/)                        |

只支持军械库：账号信息与船池都能在军械库页面拿到，指挥官日志（logbook）没有额外能力，脚本不再注入那里。

语言前缀按当前页面地址自动识别，例如 `/zh-sg/`、`/en/`、`/zh-cn/`；莱服固定 `/ru/`。

## 采集内容

| 数据       | 说明                                                                                     |
|------------|------------------------------------------------------------------------------------------|
| 账号ID     |                                                                                          |
| 战舰ID列表 |                                                                                          |
| 未开箱箱子 |                                                                                          |
| 资源余额   |                                                                                          |
| 服务器     | 由当前页面域名判断（`cn` / `asia` / `na` / `eu` / `ru`），用于本地缓存分键，并随提交上报 |

- 仅在你点击「获取我的数据」后才发起请求，页面加载时不联网
- 不会采集密码、令牌、战绩、聊天等任何其他信息
- 数据按服务器分开缓存在浏览器本地，切换服务器不会串数据
- 资源余额与未开箱箱子只在当次获取后提交时上传；从缓存提交只更新船池，不会把旧数据当新数据

## 安装

### B张视频教程 https://www.bilibili.com/video/BV15KyLz8E4R/

### 第一步：安装 Tampermonkey

| 浏览器  | 官方地址                                                                                        |
|---------|-------------------------------------------------------------------------------------------------|
| Chrome  | https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo          |
| Edge    | https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd |
| Firefox | https://addons.mozilla.org/firefox/addon/tampermonkey/                                          |

官网：https://www.tampermonkey.net/

### 第二步：安装脚本

打开安装链接，在 Tampermonkey 提示页点击「安装」：

```
https://cdn.jsdelivr.net/gh/wows-yuyuko/wows-yuyuko-christmas-cn-port-user@main/wows-christmas-cn-port.user.js
```

国内备用下载地址(更新会慢一点)

```
https://replay-wows.shinoaki.com/nahida-static/wows-christmas-cn-port.user.js
```

脚本带 `@updateURL` / `@downloadURL`，发布新版本后 Tampermonkey 会自动检查更新（默认每 24 小时一次，也可在管理面板手动「检查脚本更新」）。

### 第三步：开启用户脚本权限（Chrome / Edge 必做）

新版 Chrome / Edge 默认关闭了 Tampermonkey 执行用户脚本的权限，不开会导致脚本完全不会注入（页面上没有任何面板）。

Edge：

1. 地址栏输入 `edge://extensions/?id=iikmkjmpaadaobahmlepeloendndfphd`
2. 打开「允许用户脚本」
3. 「站点访问权限」选择「在所有网站上」
4. 需要在 InPrivate 窗口使用的话，再打开「在 InPrivate 中允许」

![Edge 开启允许用户脚本](images/edge-allow-user-scripts.png)

Chrome：

1. 地址栏输入 `chrome://extensions/?id=dhdgffkkebhmkfjojejmpbldmpobfkfo`
2. 打开「允许运行用户脚本」
3. 「有权访问的网站」选择「在所有网站上」
4. 需要在无痕模式使用的话，再打开「在无痕模式下启用」

![Chrome 开启允许运行用户脚本](images/chrome-allow-user-scripts.png)

Firefox 的 Tampermonkey 默认就允许运行用户脚本，无需此步骤。

## 使用

1. 在浏览器中登录对应服务器的官网
2. 打开该区的军械库，例如 <https://armory.worldofwarships.asia/zh-sg/>
3. 左上角面板点击「获取我的数据」，脚本会请求账号信息与港口数据
4. 确认数量无误后点击「提交到网站」

面板挡视线时可以点标题栏的 `×` 收起：会缩成左侧边缘的一个小图标，点一下展开，按住可以沿左边上下拖动。收起状态和图标位置会记住，下次打开还是原样。

限制：

- 账号需先在站内查询过战绩，否则提交会提示 `accountId不存在`
- 同一账号两次提交需间隔 10 秒

## 目录结构

```
.
├── wows-christmas-cn-port.user.js   # 油猴脚本
└── images/                          # README 安装说明截图
    ├── edge-allow-user-scripts.png
    └── chrome-allow-user-scripts.png
```

## 自动更新

发布新版本时：

1. 修改脚本头部的 `@version`
2. 推送到 `main` 分支

jsDelivr 对 `@main` 约有 12 小时缓存。推送后想让更新立刻生效，在浏览器里打开一次下面的缓存刷新链接（页面返回 JSON 即表示已清除）：

```
https://purge.jsdelivr.net/gh/wows-yuyuko/wows-yuyuko-christmas-cn-port-user@main/wows-christmas-cn-port.user.js
```

之后再让 Tampermonkey 检查脚本更新即可。
