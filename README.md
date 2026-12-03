# 折光群岛 · Foldlight Islands

**把世界折起，让远方靠近。**

[在线游玩 · 魔搭](https://www.modelscope.cn/studios/xiaolv/foldlight-islands) · [下载 v4.1.0 游戏与部署包](https://github.com/xiaolvtongxue-zt/foldlight-islands/releases/tag/v4.1.0) · [贡献指南](CONTRIBUTING.md) · [版本记录](CHANGELOG.md) · [MIT License](LICENSE)

当前版本为 **4.1.0**，新增带二次确认的本机进度清空与旧标签页隔离。109 项本地测试、GitHub CI、本地及魔搭官方全屏视图的八章主线复测、清空专项均已通过；线上 HTML 与本地产物一致。具体覆盖范围见 [验收记录](docs/validation-report.md)。

![星图花园的弧形海域](docs/images/overview.png)

Foldlight Islands is an open-source exploration puzzle game built with Three.js and TypeScript. Switch between 2D and 3D to connect distant paths, discover eight hidden areas, and solve six kinds of puzzles across eight chapters. The build is a self-contained, offline-capable HTML file. The current in-game language is Simplified Chinese.

在平面与空间之间穿行的原创海岛探索游戏。以 Three.js + TypeScript 实现，最终构建为一个自包含 HTML 页面：八章不同形态的海域、六类共 21 个可操作机关、地图之外的隐藏区域、居民委托和航记收藏，以及一段把灯光送回海上的旅程。

暖白建筑、陶土屋顶、青绿海面和黄铜灯塔组成程序化场景。游戏以 3D 视角开始；切换至 2D 可以连起错开的断桥，回到 3D 才能走向纵深、找到灯芯与机关。

## 本地开发和单页游玩

无需开发环境也能游玩：下载 [foldlight-islands-v4.1.0.html](https://github.com/xiaolvtongxue-zt/foldlight-islands/releases/download/v4.1.0/foldlight-islands-v4.1.0.html)，双击后用支持 WebGL 2 的浏览器打开。各版本附件见 [Releases](https://github.com/xiaolvtongxue-zt/foldlight-islands/releases)。Static ZIP 可直接解压上传创空间；源码 ZIP 和仓库用于修改与重新构建。

需要 Node.js 22 或更高的兼容版本、npm，以及支持 WebGL 2 的现代浏览器。开发依赖已记录在锁文件中。

```sh
npm ci
npm run dev
```

打开终端显示的本地地址。生产构建、规则测试和发布打包：

```sh
npm test
npm run build
node scripts/package.mjs
```

`dist/index.html` 是 Vite 生成的单文件游戏；`release/modelscope-static/index.html` 是保留完整第三方许可声明的分发版本，可直接打开游玩。所有脚本和样式均内联，不需要联网下载 Three.js、模型或字体。仓库根目录的 `index.html` 是开发入口，不能直接当作部署产物。

也可通过 HTTP 预览生产版本：

```sh
npm run preview
```

## 操作与通关

| 输入 | 行为 |
| --- | --- |
| 点击可达石板 | 沿当前维度的最短可达路径行走 |
| WASD / 方向键 | 左右与前后单步行走 |
| 空格 / 维度切换按钮 | 折成 2D 或展开 3D |
| E / 互动按钮 | 与居民互动、操作机关、阅读笔记或调查环境；通常需 3D |
| J / 任务手册 | 查看主支线、背包、已读推理笔记、机关记录与航记 |
| V / 查看全图 | 在角色跟随与全图观察之间切换 |
| M / 小地图 | 打开可点击的探索地图与地点索引 |
| R | 重来当前章节 |
| H | 打开分层提示，由玩家点击决定展开到哪一步 |
| Esc | 暂停 / 继续 |
| 鼠标滚轮、加减按钮 | 缩放场景 |
| 拖动场景 | 在 3D 中左右转动观察；⌖ 恢复默认视角 |

触屏可点击石板，也可以使用屏幕方向键和维度按钮。点击小地图或按 M 打开整章海图，在地图或地点索引中选择可达地点即可寻路。镜头默认跟随信使，按 V 查看整章 3D 场景。音效默认关闭，通过右上角按钮开启；旅途手册提供轻盈画质和减少动态效果选项。

| 章节 | 可探索地点 / 岛屿 | 主线旅程 |
| --- | --- | --- |
| 潮汐邮港 | 102 / 6 | 找灯芯，修复 3×3 配电盘，请邮差标记航路 |
| 风栖庭院 | 102 / 6 | 敲风铃，校正温室光路，寻找灯芯修好提灯 |
| 云尽灯塔 | 119 / 7 | 海图折返盖印，整理笔记推理门牌，登高校准 |
| 潮汐水闸 | 119 / 7 | 调水位取齿轮，修闸并破解 4×4 联动电路 |
| 星图花园 | 119 / 7 | 校正光路、阅读星图碑文，再用排序排除推理门牌 |
| 远航灯塔 | 136 / 8 | 海图、潮位与装卸平衡台串联镜阵和门牌 |
| 回声档案馆 | 136 / 8 | 找回目录，推理四位门牌，校正索引齿轮与反射走廊 |
| 万象归航 | 136 / 8 | 输水管、海图、6×6 镜阵、水位与四位门牌协同 |

上表为每章正常探索范围。另有 **8 处真正隐藏的区域、56 个隐藏节点**，通过环境观察与互动发现后才加入世界和海图。全部内容合计 **1025 个地点、65 座岛、21 个逻辑机关、38 项主线步骤、16 个普通支线和 8 项隐秘任务、32 篇航记、8 件独特纪念品**。每章还藏有一段独立故事；线索与故事笔记共 37 份。

每章都必须持有灯芯、满足本章主线条件，并在 **3D** 中抵达灯塔圆环。2D 中不能沿纯纵深方向行走；常规居民与机关需 3D 互动，某些环境观测却需要换到平面才能看清。发现入口不会预先在地图上标出答案，隐藏区域及任务也不会提前显示。

电路联动翻转灯片，镜片改变光线的真实传播，密码结合分散笔记推理；齿轮让多枚刻度环一起转动，天平要求重量与力臂配合，管路需要接通并避免泄漏。后期主线分别引入平衡、齿轮和输水，隐藏区另有实际装置与世界内操作，避免反复完成同一类交付。

密码不要求先读齐笔记才允许尝试，答案符合规则即可完成。每个机关提供三层可选提示：观察、推理方向、具体帮助，默认不展示解答。

水闸需要往返同一阀门切换高低水位；星图顺序见碑文，按错会重置当轮符文进度。可选支线与航记不阻碍主线通关。每篇航记记录一段具体的人物与地点故事，可在任务手册重读。无需跳跃或拼反应，错误路线不会扣除生命，可随时重来。

## 自动存档与清空进度

进度保存在**当前浏览器、当前站点**的本地存储中，不属于魔搭或 GitHub 账号；登录同一账号也不会跨浏览器、跨设备或跨站点同步。分享 HTML 文件不会分享你的存档。禁用本地存储时仍可游玩，但进度可能无法保留。

自动存档记录当前节点、维度、任务与永久发现标记、收集物、符文进度、机关面板状态、已读笔记和已探索地点；通过首页“继续上次的旅程”恢复最近检查点。存档也保存章节解锁、航记最佳数量与已完成支线。章节菜单会继续有检查点的章节，其余已解锁章节可重游。

| 操作 | 影响 |
| --- | --- |
| 按 R，确认重来当前章节 | 本章的位置、机关和本次收集进度重新开始；已解锁章节和通关收藏记录保留 |
| 设置 → 清空本机全部进度 → 再次确认 | 清除当前浏览器、当前站点的全部旅程进度，包括章节解锁、通关收藏、支线记录和检查点，从全新旅程开始；不可撤销 |
| 在二次确认中取消 | 保留原进度，继续当前旅程 |

清空后，其他已打开的新版标签页会在发现旅程已更换时停止写回旧进度，并提示刷新；请刷新后再继续。清空只作用于本浏览器的这个游戏站点，不会清除其他设备、其他站点或账号的数据。

若浏览器无法写入清空标记，会提示“暂时无法清空”并保留原有进度。旅程隔离防止清空前的旧进度写回；未清空时，同一旅程的多个标签页仍以最后一次保存为准。

通关后可以选择“留在本章，继续探索支线”，保留已有机关、发现与收藏；即使尚未离开灯塔就刷新，也会恢复自由探索。补全后再回灯塔可更新收藏记录。

首次启用 4.1.0 的新存档目录时，会迁入有效的 `foldlight-v4` 存档及兼容检查点。旧 `foldlight-v1` / `foldlight-v2` / `foldlight-v3` 仍仅迁移章节解锁和航记数量；旧地图检查点和旧支线完成标记不会直接套用到 V4 地图，迁移后从相应章节起点继续。

新存档使用 `foldlight:active-journey` 记录当前旅程标识，并存放在 `foldlight:journey:<generation>` 中；游戏存档数据 schema 仍为 4。清空会建立新的旅程标记，阻止再次从旧格式导入进度。即使清空前打开的旧版本页面后来又写入 `foldlight-v4`，也不会让旧旅程重新出现；升级后请刷新或关闭这些旧页面。

## 部署与复制

项目创空间位于 [xiaolv/foldlight-islands](https://www.modelscope.cn/studios/xiaolv/foldlight-islands)，采用公开可复制设置与 MIT 许可证。你也可以自行构建 Static 产物或使用 Docker 部署，依据见 [部署调研](docs/modelscope-research.md)。

### Static：推荐用于单页游戏

完成构建与打包后，在魔搭创建 Static 类型创空间，将 `release/modelscope-static` 内的四个文件放入空间仓库根目录：

```text
index.html
ms_deploy.json
README.md
THIRD_PARTY_NOTICES.txt
```

不要连同外层文件夹一起上传，也不要上传未经构建的源码入口。Static 不执行 npm 或 TypeScript 编译。当前配置包含实时 schema 要求的 `base_image`；创建时应核对平台仍然提供相应选项。游戏在浏览器渲染，不需要 GPU 云资源或 API Key。

### Docker：在空间内从源码构建

根目录 `Dockerfile` 以 Node 构建游戏，再用 Nginx 提供文件，监听 `0.0.0.0:7860`。平台 Docker 方式需要阿里云账号绑定及实名认证。创建空间选择 Docker；如果使用上传配置方式，将 `deploy/ms_deploy.docker.json` 复制到上传目录根部并命名为 `ms_deploy.json`。

```sh
docker build -t foldlight-islands .
docker run --rm -p 7860:7860 foldlight-islands
```

打开 `http://localhost:7860`。Docker 构建依赖镜像仓库与 npm 网络可达。正式上线应继续检查构建/运行日志及真实空间页面的 WebGL、音频、触控和存档。

## 工程与素材

- `src/logic.ts`：导航图、模式切换与通关条件。
- `src/levels.ts`：八章地图、居民委托、推理笔记、机关定义和独立航记。
- `src/secrets.ts`：环境发现、隐藏区域、纪念品及后期机制变化。
- `src/puzzles.ts`：六类机关规则、面板状态和解法验证。
- `src/world.ts`：原创程序化建筑、岛屿、海面和装饰。
- `src/main.ts`：渲染、输入、相机、UI、声音和存档。
- `docs/`：调研、美术设计与部署依据。

使用 3dviz-pro-max 的构造、光照、海岸探索及模型审阅指导；具体参考和自创部分见 [设计规范](docs/design-system.md)。模型、贴图替代材质、角色与关卡由本项目程序化构造，没有打包第三方模型或纹理资产。

本轮范围与规则见 [V4 海域与隐藏探索设计](docs/v4-design.md)（含发现路线说明）。实际测试覆盖与结果以 [验收记录](docs/validation-report.md) 为准；旧版验收不能代替新版通关与隐藏内容验证。一键重建发布目录可运行 `npm run package`。

游戏代码与原创程序化内容采用 [MIT 许可证](LICENSE)，允许在保留版权和许可声明的前提下使用、复制、修改和分发。Three.js 及其 RoundedBoxGeometry 插件亦使用 MIT 许可证；项目与第三方的完整声明保存在 [THIRD_PARTY_NOTICES.txt](deploy/THIRD_PARTY_NOTICES.txt)，打包脚本会将其嵌入分发 HTML。

欢迎通过 Issue 报告卡关、显示问题或提出新关卡想法，也欢迎提交 Pull Request。开发约定、验证方法和问题复现格式见 [CONTRIBUTING.md](CONTRIBUTING.md)。GitHub CI 会运行依赖安装、全部测试、TypeScript 检查和单 HTML 构建。
