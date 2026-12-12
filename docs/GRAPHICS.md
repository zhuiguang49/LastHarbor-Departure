# 画面与性能诊断 / Graphics and performance

在标题或暂停菜单中打开设置。**F3** 切换性能面板。进入一段实际游戏后，再从高级画面设置导出本地 JSON。菜单、全屏地图、隐藏的浏览器标签页不会进入正常游玩帧的统计窗口。报告留在浏览器本地，导出前后均无遥测请求。

Open Settings from the title or pause menu. Press **F3** for the live panel. Play a scene, pause and choose **Export local report** under Advanced graphics. Reports stay on the device. Review the GPU name and error messages before sharing them.

## 首次绘制与鼠标捕获 / First draw and mouse capture

正式战役保留浏览器合并的快速鼠标位移。切换鼠标捕获后的 50 毫秒内，若首个非零事件任一轴超过 400，仍按指针重定位过滤。

「鼠标视角」默认为「自动」。识别到 SwiftShader 等软件渲染器时使用自由光标，移动鼠标即可转向，停在画面边缘可持续转动。显卡加速时沿用原有鼠标捕获。也可手动选择「自由光标」或「捕获鼠标」。设置保存在本机。若浏览器没有指针锁定接口，仍使用自由光标。

手动选用捕获模式时，若在软件渲染器绘制新章节前跳过报幕，请按提示点击画面一次。该次点击仅恢复视角控制。若在这里出现卡顿，请记录 F3 报告中的 renderer、software、mouseLook、inputMode 与资源计数，并记录任务管理器里浏览器进程的内存。软件渲染下仍可能发生标签页崩溃。

**Mouse look** defaults to **Auto**. Detected software renderers use a free cursor with edge turning. Hardware acceleration retains normal pointer capture. Select **Capture** or **Free cursor** to override the default. The preference persists on this device. Browsers without pointer lock keep edge turning. If a briefing ends before the first software-rendered frame in Capture mode, click once when prompted to regain mouse look.

## 预设 / Presets

| 指标 / Setting | Low | Medium | High |
| --- | ---: | ---: | ---: |
| 基础渲染比例 / Base render scale | 0.70 | 0.85 | 1.00 |
| 输出 DPR 上限 / Output DPR cap | 1 | 1.5 | 2 |
| 输出像素上限 / Output pixel budget | 1.0 MP | 2.1 MP | 4.2 MP |
| 太阳阴影边长 / Sun shadow map | 1024 | 2048 | 4096 |
| 阴影更新间隔 / Shadow interval in frames | 4 | 2 | 2 |
| 水平面反射比例 / Planar reflection scale | 0 | 0.35 | 0.5 |
| MSAA 上限 / Maximum samples | 0 | 0 | 4 |
| 体积光步数 / Volumetric samples | 0 | 10 | 24 |
| 环境遮蔽 / Ambient occlusion | Off | Off | On |
| 泛光 / Bloom | Off | On | On |
| 雨滴与溅水实例比例 / Particle budget | 35% | 70% | 100% |
| 七号泊位静态合批视距 / Terminal static batch range | 100 m | 160 m | 900 m |
| 初始纹理基准 / Base texture width | 512 | 768 | 1024 |
| 湿地遮罩 / Wet mask | 640 × 1280 | 1280 × 2560 | 2560 × 5120 |
| 遮罩原始字节数 / RGBA base bytes | 3,276,800 | 13,107,200 | 52,428,800 |

- 渲染比例乘数可调至 60%–125%。实际内部像素数还受原生预算限制。检查报告中的 `render.css`、`render.output`、`render.res`，分别代表 CSS 尺寸、实际输出与内部渲染尺寸。高 DPI 设备的最终调色与抗锯齿输出也受上限约束。
- 可以单独关闭动态阴影和地面反射。降雨密度可调至预设的 25%–100%。游戏始终保留天气更新、手电筒、任务照明、碰撞和敌人行为。太阳阴影维持原视锥，保留近景细节。所有预设继续使用原生最终抗锯齿。
- 切换画质时，多数效果即时生效。纹理、湿地遮罩和软阴影采样核在重新载入时生成。设备最大纹理边长不足时按 1∶2 缩小遮罩。上表的字节数只计 RGBA 基础层，显存还包含纹理、mipmap、渲染目标和驱动开销。
- 旧版低画质遮罩宽 1280。新低画质减少 **75%** 的遮罩基础层字节数与程序纹理采样点。旧版中画质宽 2560，新中画质也减少 75%。这是资源规模的可复核变化，实际加载秒数需要在同一设备实测。
- Changing presets updates render passes immediately. Reload to rebuild procedural textures, wet masks and the fixed soft-shadow sampling kernel. Device limits can clamp the requested dimensions. `render.output` is the final drawing buffer and `render.res` is the internal render resolution.

## 自动画质 / Auto

默认从中档开始。识别到软件光栅化时，运行时从低档开始。自动策略根据真实游玩帧间隔调节，使用独立的 30 或 60 FPS 目标。两者均为调节目标，不限制显示器刷新率。快速降档需要连续两个不短于 1.5 秒的采样窗口中，各有至少 24% 的帧超出目标间隔的 1.22 倍。升档需要至少八个稳定窗口，并要求 CPU 和可用的 GPU 样本仍有余量。每次只变动一档，之后冷却 4.5–5 秒。升档后很快降回时，会延长下一次升档等待时间。菜单或失焦后重新采样。

Auto starts at Medium, or moves to Low for a detected software renderer. The 30/60 FPS choice sets a target for the controller. Sustained slow frames trigger a one-step drop. Promotions require more headroom and a longer observation period. Use a fixed preset for A/B measurements. The URL option `?q=low&dynres=0&seed=4207` pins the initial quality, disables adaptation and selects a repeatable seed.

## 诊断数据 / Report fields

| JSON 字段 | 含义与限制 |
| --- | --- |
| `frames` | 最近 600 个有效游玩帧间隔，单位 ms。切换画质时清空。FPS 为 1000 除以平均帧间隔。P50、P95、P99 使用最近秩。1% Low 为最慢的向上取整 1% 帧平均耗时的倒数乘 1000。趋势取最近 48 帧。 |
| `frames.maxMs`、`frames.over50Ms` | 同一窗口内最长的帧间隔，以及严格超过 50 毫秒的间隔次数。比较不同运行时，请同时核对 `frames.frames`。 |
| `frames.cpuMs`、`frames.renderCpuMs` | 分别为主循环开始到渲染提交结束、进入渲染包装器到提交结束的主线程墙钟时间。可包含驱动阻塞和垃圾回收。 |
| `frames.gpuMs`、`gpuTimer` | F3 启用后，在支持 `EXT_disjoint_timer_query_webgl2` 的设备上每八帧尝试异步采样，最多三条未完成查询。GPU 时钟失效时丢弃样本。缺失为 `null`，无法从 CPU 时间反推出 GPU 时间。 |
| `render`、`materials`、`boot` | 原生渲染器统计、程序材质的估算尺寸、原生启动模块耗时及真实遮罩尺寸。纹理和几何数量无法换算精确 VRAM。 |
| `load`、`transitions` | 首次可操作标题距页面计时原点的时间，后续章节模型及预热状态。章节记录覆盖入口存档事件到下一帧提交，另附该帧 CPU 时间。读报幕的时间不代表章节加载耗时。 |
| `world`、`encounter` | 所在章节、区域、可见区块、存活活跃和休眠敌人、已启用遭遇段。第二章另有 AI 时长、导航查询、规划和延后次数。 |
| `lastTick` | 面板打开时的原生 AI、清场人员、狙击手、增援、第五章混战、原生寻路和射线计时。子调用嵌套，避免直接将所有毫秒相加。 |
| `peakCpuTick` | F3 本轮开启或重置采样以来，游玩中主线程提交最慢的样本。保留当时的章节、画质、绘制量和各项调用计数，暂停导出时仍可查看。可能包括驱动等待，不等同于最长帧间隔。 |
| `collision` | 累计空间查询、候选碰撞盒、对应全量候选数。反映筛选工作量，不能直接换算成 FPS。 |
| `changes`、`errors` | 画质调整原因和最近的加载、运行错误。 |

Use `window.__lastHarborGraphics.resetSamples()` at the start of a fresh measurement window. Capture `window.__lastHarborGraphics.snapshot()` during gameplay to inspect a specific AI tick. The paused export preserves recent frame intervals and the slowest CPU submission sampled since enabling diagnostics or resetting the counters. Its `peakCpuTick` can span quality changes and includes driver waits. For stable comparisons, use matching diagnostic settings in both runs. The panel itself involves instrumented calls and text updates.

## Windows 和 macOS 实机验收

在同一台设备上分别测试优化前后的版本，保留相同的浏览器、画质、分辨率、输入模式与 F3 状态。先比较同一设备两次结果，再看跨平台差异。若使用 Safari，可跳过 Chromium 专用的检查。

以下项目需要实机执行。Linux 软件渲染结果不能证明 Windows 或 macOS 的帧率。

1. 记录 CPU、GPU、驱动版本、浏览器版本、外接屏、供电与电源模式。接入电源，关闭录屏和重负载后台标签页。固定窗口尺寸、系统显示缩放及浏览器缩放。首次记录保留用户原配置。
2. 在 Chrome 的 `chrome://gpu` 或 Edge 的 `edge://gpu` 读取 WebGL 2 和 ANGLE 渲染器。与 F3 面板 GPU 名称核对。出现 SwiftShader、软件渲染、图形加速被禁用或意外集显时，单独记录该组结果。
3. 若浏览器未启用可用的图形加速，启用后完整重启浏览器。双显卡机器可在 Windows 的系统显示图形设置中分别测试节能与高性能 GPU。每次只改变一个条件，重启后再次核对实际 GPU。不必绕过驱动黑名单。远程桌面与本地会话分开测量。
4. 在旧版和本版分别运行相同的测试场景。固定种子、路线、画质、窗口、浏览器缩放与 DPR。优先使用 1280 × 720、DPR 1，再复测 16∶10 与高 DPI。将冷启动、暖缓存启动和第二次进入同一场景分开记录。每组至少三次，取中位数并保留所有异常。
5. 记录标题就绪、第一章岗亭外、第二章货道与群体追击、进入安全屋前后、第三章清场区、第四章增援、第五章混战。逐段固定镜头或复走同一路线，先预热，再采集 30 秒。记录帧时间、最低 1%、CPU/GPU、调用数、三角形数、实际分辨率和 AI 查询次数。
6. 确认三类画质下照明、可见敌人数量、碰撞、任务路线、安全屋标识和手电功能一致。打开地图，验证暂停期间敌人、任务和战斗计时不推进。通过浏览器性能记录检查地图打开和缩放时的主线程任务，留意后台 3D 冻结画面的重绘频率。
7. 连续死亡重试五次，重复打开地图、切换语言和切换画质，再恢复初始画质。等待纹理重新上传后记录 `render.geos`、`render.tex`、`render.programs` 与浏览器进程内存。区分一次性缓存和每轮持续增长。若图形上下文丢失，验证重新载入指引与章节入口恢复。

### 如何区分卡顿来源

- 降低渲染比例后 GPU 时间和帧时间同步下降，优先比较输出像素、反射、阴影、MSAA 和后处理。若在低分辨率仍然卡顿，检查绘制调用和场景提交。
- CPU 时间随敌人苏醒、导航或射线查询显著增加时，捕获对应帧的诊断数据，分别检查 `encounter`、`lastTick` 和 `collision`。
- 首次出现某个材质或角色时才卡顿，比较首次与第二次进入的程序数和纹理数。结合浏览器性能记录检查编译与上传，不能仅凭数量认定原因。
- 首次加载很慢时，比较网络请求瀑布与 `boot.modulesMs`，分别检查资源传输、地面生成和初始化开销。持续内存增长、上下文丢失或软件渲染应单列为兼容性问题。

## 实现与验证

- `graphics-adapters.mjs` 只替换哈希和 AST 边界校验过的节点。原生渲染器继续管理帧循环、材质、镜面相机和渲染目标。动态调节由单一控制器负责。
- `graphics.mjs` 复用原生世界矩阵，避免镜面、主相机和近景分别遍历整个场景。暂停时保留输入、HUD 和地图更新，静态背景最多每秒重绘四次，尺寸或设置改变时立即刷新。
- `performance-spatial.mjs` 仅缩小原生碰撞求解器的候选范围。半径不超过 1 米的查询从带边距的 2 米 XZ 网格取按添加顺序排列的碰撞盒。超过范围的查询回到全量扫描。门的高度始终读取实时值，离港工作艇始终参与查询。若推挤跨格，从当前碰撞盒之后恢复完整有序扫描。修改静态碰撞盒 XZ 坐标后应调用原生 `physics.build()`，新增和删除会自动失效。
- `graphics-visibility.mjs` 为货柜和道具逐实例检查包围盒。每个相机单独判定，镜面或阴影仍能使用主相机看不见的物体。地面完全离开视野时才省略地面反射，手电熄灭时保留原阴影贴图。
- `graphics-warmup.mjs` 在硬件渲染、支持浏览器空闲回调的环境中，利用标题和章节卡的空闲时间预上传附近小贴图。每次回调最多一张，每轮上限 16 张、8 MiB 和 2 秒，全程上限 32 MiB。进入游戏即停止预热，不延迟开场。
- `campaign-m1.mjs` 复用固定灯位数组与向量，保留原有 85 米区块判定。旧七号泊位的静态合批按区域边缘额外剔除。天气、角色、关卡逻辑和动态设施继续运行。
- 运行 `node --test scripts/harbor/graphics.check.mjs scripts/harbor/graphics-visibility.check.mjs scripts/harbor/graphics-warmup.check.mjs scripts/harbor/mouse-input.check.mjs scripts/harbor/performance-spatial.check.mjs` 可检查画质、自适应、帧统计、GPU 缺失、切换和销毁、真实原生碰撞行为一致性。第二章实景 AI 线程耗时见 [INFECTED-AI.md](INFECTED-AI.md)。
