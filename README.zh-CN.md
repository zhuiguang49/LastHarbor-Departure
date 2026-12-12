# 末港：今夜离港

[English](README.md) · 简体中文

**[在线试玩](https://lastharbor.zhuiguang.tech/)** · [实机视频（1 分 14 秒）](docs/media/gameplay.mp4) · [本地运行](#本地运行) · [v1.1.5 更新记录](CHANGELOG.md)

[![点击进入《末港：今夜离港》](docs/media/last-harbor-title.jpg)](https://lastharbor.zhuiguang.tech/)

**2029 年，紫金港 · 灾变第七天 · 23:47**

你是一名与队伍失散的应急维修员，在漆黑的货运港区独自醒来。撤离已经中断，远处的广播却还在一遍遍宣告，最后一艘船即将从七号泊位离港。

《末港：今夜离港》是一款**五章单人第一人称生存恐怖游戏**。穿过漆黑的集装箱堆场，重启沿途的港务设施，在天亮前赶到码头。感染者和清场人员也会互相攻击。有时，等他们交上手再动身，反而能走得更远。

## 第一次进入港区

建议使用**支持 WebGL 2 且开启硬件加速的桌面浏览器**，配合键盘和鼠标游玩。加载时就能在右上角选择 **简体中文** 或 **English**，进入游戏后也可以在设置中切换。

- **认路**　用 **WASD** 移动，鼠标转向，**Q** 开关手电，**E** 交互。按 **M** 查看地图和任务。金色菱形标记目标，蓝色十字标记补给，路线由你决定。
- **避险**　第二章有三座带绿色十字的白色岗亭。开门走进去可以补给，也能暂时甩开追兵。你可以绕过任意一座岗亭。
- **存档**　每章开始时，浏览器会自动保存当时的装备和进度。继续游戏或重试会回到该章入口。存档按浏览器和站点分别保存，清除网站数据会删除存档。
- **画面**　自动画质可选 30 或 60 FPS 目标。按 **F3** 查看性能数据，导出本地报告的方法见[画面设置](docs/GRAPHICS.md)。

<details>
<summary>完整按键表与鼠标设置</summary>

| 按键 | 操作 |
| --- | --- |
| W / A / S / D | 移动 |
| 鼠标 | 观察视角 |
| 左键 | 射击／攻击 |
| 右键 | 瞄准 |
| 1 / 2 / 3 | 步枪／P12 手枪／匕首 |
| R | 换弹 |
| Shift | 冲刺 |
| Ctrl 或 C | 蹲伏 |
| Space | 跳跃 |
| Q | 手电筒开关 |
| E | 交互 |
| P / Esc | 暂停 |
| M | 打开或关闭战术地图与任务记录 |
| N、[ 和 ] | 开关小地图、缩小和放大 |
| 地图中拖动鼠标或按方向键 | 平移 |
| 地图中滚轮或 + / − | 缩放 |
| 地图中 Space / Esc | 回到玩家位置／返回游戏 |
| F3 | 开关性能诊断 |
| 报幕中按 ← / → 或 Space | 左右键翻页，Space 前进 |
| 报幕最后一页按 Enter | 确认／继续 |

各武器需要分别拾取。报幕和对白的确认方式以画面提示为准。

在设置的「鼠标视角」中，「自动」会在检测到软件渲染时使用自由光标，在支持指针锁定的硬件加速浏览器上使用鼠标捕获。也可以手动选择模式。自由光标模式下，把鼠标停在画面边缘可持续转向。

</details>

## v1.1.5 更新

快速转身时，游戏会保留浏览器合并上报的鼠标位移。系统会在空闲时提前准备附近的场景资源，减少敌群移动时的重复计算。F3 报告新增长帧统计。感谢 [@Xymxhenry](https://github.com/Xymxhenry) 在 [PR #2](https://github.com/zhuiguang49/LastHarbor-Departure/pull/2) 中贡献的优化。

## 本地运行

**直接试玩**　从 [GitHub Releases](https://github.com/zhuiguang49/LastHarbor-Departure/releases/latest) 下载以 `-web.zip` 结尾的文件并解压。在含有 `index.html` 的目录中执行 `python3 -m http.server 4181 --bind 127.0.0.1`，然后[打开本地游戏](http://127.0.0.1:4181/)。

### 从源码构建

安装 **Git、Node.js 20 或更高版本和 npm**，然后在终端运行以下命令。

```sh
git clone https://github.com/zhuiguang49/LastHarbor-Departure.git
cd LastHarbor-Departure
npm ci
npm run dev
```

打开 [http://127.0.0.1:4181/](http://127.0.0.1:4181/)，选择「开始行动」。按 **Ctrl+C** 停止服务。修改源码后重新运行 `npm run dev`。已有构建产物时，可以直接用 `npm start` 启动。线上版和本地版各自保存进度。

### 静态部署

| 用途 | 构建命令 | 部署路径 |
| --- | --- | --- |
| 本地预览或自有网站 | `npm run build` | `/` |
| 正式域名 | `npm run build:pages` | `/`，含正式域名的 `CNAME` |
| GitHub Pages 项目站 | `npm run build:pages:project` | `/LastHarbor-Departure/` |

每次构建都会重建 `dist/`。将该目录下的**全部文件**部署到对应路径，通过 HTTP 或 HTTPS 访问，并确保服务器将 `.mjs` 作为 JavaScript 返回。直接双击 HTML 可能无法加载游戏。源码保存在 `main`，正式站点使用 `gh-pages` 的静态文件。详见[部署与上线检查](docs/DEPLOYMENT.md)。

<details>
<summary>开发与验证</summary>

构建后运行 `npm test`，检查游戏逻辑和发布包。安装 Chrome 后，在一个终端运行 `npm start`，另开终端运行 `npm run test:browser`，检查启动、语言切换、输入、音频和菜单。运行 `npm run benchmark` 可复测第一章的性能样例。

[地图导航](docs/NAVIGATION.md) · [黑箱堆场](docs/CH2-GAMEPLAY.md) · [感染者 AI](docs/INFECTED-AI.md) · [战斗](docs/COMBAT.md) · [本地化](docs/LOCALIZATION.md) · [性能对比](docs/PERFORMANCE.md)

</details>

## 致谢

本作改编自 [Felix Rieseberg](https://github.com/felixrieseberg) 在 Claude Fable 5.2 实验中创作的 [Saltline](https://saltline.games/play/index.html)，沿用了原作的港口环境、渲染和核心游戏技术。感谢**几猫汉化版**提供中文本地化。部分三维资产借助 [Tripo AI](https://www.tripo3d.ai/) 生成或处理，感染者音效由 [ElevenLabs](https://elevenlabs.io/) 生成，与原作的程序化音频和本作新增的合成音效共同使用。详见[完整致谢](CREDITS.md)。

<p><a href="https://threejs.org/"><img src="docs/media/tech-threejs.svg" width="28" height="28" alt="Three.js"></a> Three.js &nbsp; <a href="https://www.khronos.org/webgl/"><img src="docs/media/tech-webgl.svg" width="28" height="28" alt="WebGL"></a> WebGL &nbsp; <a href="https://developer.mozilla.org/en-US/docs/Web/JavaScript"><img src="docs/media/tech-javascript.svg" width="28" height="28" alt="JavaScript"></a> JavaScript</p>

## 许可

LastHarbor 的原创新增内容采用 [PolyForm Noncommercial License 1.0.0](LICENSE)。商业使用需另行取得许可。再发布时请保留 [NOTICE](NOTICE) 中的署名，并查阅[第三方声明](THIRD_PARTY_NOTICES.md)。
