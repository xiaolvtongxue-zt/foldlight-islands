# 魔搭创空间部署调研

调研日期：2026-12-03（Asia/Shanghai）。本文先记录官方公开资料的核对结果，再补充同日实际发布时的界面与运行结果。资料中的 schema 配置与创建界面并不完全一致，差异见下文。

## 本游戏的部署选择

**本项目已采用自包含 `index.html` 的 Static 创空间部署；另附 Docker 方案供源码构建使用。** Static 不运行 `npm install` 或 TypeScript 编译，只托管已经生成的静态内容；Docker 可以运行项目构建。二者均为官方支持的类型。[官方部署工作流](https://github.com/modelscope/modelscope-skills/blob/main/skills/ms-studio-deploy/references/deployment-workflow.md)

这是一项项目架构判断：游戏在玩家的浏览器使用 WebGL 渲染，托管端只提供文件，因此无需模型推理、GPU 云资源、API Key 或 Python SDK。游戏存档使用浏览器本地存储即可。避免运行时依赖外部 CDN、远程字体、远程模型贴图，可提高国内网络和嵌入场景的可用性；这些是本项目工程选择，非平台明文强制规定。

## 已核对的约束

| 范围 | 当前可核实要求 | 本项目处理 |
| --- | --- | --- |
| Static 入口 | 已构建的 `index.html` 必须位于上传仓库根目录，平台不执行构建 | 上传 `release/modelscope-static` 内的四件套，不能上传含 `/src/main.ts` 的开发入口 |
| Docker 入口 | 仓库根目录 `Dockerfile`；服务使用 `0.0.0.0:7860` | Nginx 监听 7860，复制本地或镜像内构建产物 |
| 保留端口 | 8080 被平台占用 | 不使用 8080 |
| Docker 账户前提 | 绑定阿里云账号且完成实名 | 实际发布前由账户状态确认 |
| 大文件 | 超过 100 MB 的文件使用 Git LFS | 单HTML目标远低于该值 |
| 运行持久化 | 容器重启默认丢失写盘数据；持久化路径为 `/mnt/workspace` | 游戏不依赖服务器写盘 |

入口及构建规则见 [官方工作流](https://github.com/modelscope/modelscope-skills/blob/main/skills/ms-studio-deploy/references/deployment-workflow.md)；端口、账户、大文件和持久化规则见 [官方 Docker 模板说明](https://github.com/modelscope/modelscope-skills/blob/main/skills/ms-studio-deploy/references/docker-templates.md)。

## `ms_deploy.json`：schema 快照与创建界面的差异

调研时直接读取了平台公开的 [deploy_schema.json](https://www.modelscope.cn/api/v1/studios/deploy_schema.json)。当日读取的 schema 支持 `gradio`、`streamlit`、`static`、`docker`；通用必填项为 `sdk_type`、`resource_configuration`。**该快照的条件校验要求 Static 也填写 `base_image`**。下面是符合当时 schema 字段约束的 Static 配置，也是本项目发布包内保留的配置：

```json
{
  "$schema": "https://modelscope.cn/api/v1/studios/deploy_schema.json",
  "sdk_type": "static",
  "resource_configuration": "platform/2v-cpu-16g-mem",
  "base_image": "ubuntu22.04-py311-torch2.9.1-modelscope1.35.0"
}
```

Docker 配置：

```json
{
  "$schema": "https://modelscope.cn/api/v1/studios/deploy_schema.json",
  "sdk_type": "docker",
  "resource_configuration": "platform/2v-cpu-16g-mem",
  "port": 7860
}
```

同一 schema 的 Docker 文字说明要求 7860，但 `port` 的 JSON 校验允许若干非保留端口；本项目选 7860，兼容这两层规则。该 schema 列出免费 CPU 档和需资格的 xGPU 档；实际账户可用资源与免费额度以创建时平台返回为准。

### 本次真实发布观察

2026-12-03 通过魔搭创建界面发布时，选择 **Static、免费 CPU 2 vCPU / 8 GB、OAuth 关闭**。创建界面显示的 8 GB 与上述 schema 中的 `platform/2v-cpu-16g-mem` 枚举名称不一致。发布包保留符合已读取 schema 的 16 GB 名称，实际创建则采用界面提供的 8 GB 档位，并成功进入运行状态。这仅证明本次 UI 创建与上传流程可运行，不证明 16 GB 名称代表真实分配了 16 GB，也不证明其他 API/CLI 会自动进行相同映射。

空间入口为 [折光群岛创空间](https://www.modelscope.cn/studios/xiaolv/foldlight-islands)，游戏直达地址为 [匿名访问游戏](https://xiaolv-foldlight-islands.ms.show/)。无认证 HTTP 请求返回 200，线上 HTML 与本地发布 HTML 的字节及 SHA-256 完全一致。OAuth 关闭适用于本游戏的公开匿名游玩需求；游戏仍只在当前浏览器与站点保存进度。

重新部署时应同时核对 schema 与创建界面，记录实际选中的规格和运行结果；不要仅凭枚举中的 `16g` 声称资源大小。免费额度、资源可选项和持续运行政策可能变化，本次成功不构成永久免费或可用性承诺。

## Docker 实施模板

以下为本项目建议的静态服务方案，具体 Node/Nginx 版本按工程锁定版本调整。端口依据上面的官方规则；Nginx 方案是工程实现建议。

```dockerfile
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && node scripts/package.mjs

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/release/modelscope-static/index.html /usr/share/nginx/html/index.html
COPY --from=build /app/release/modelscope-static/THIRD_PARTY_NOTICES.txt /usr/share/nginx/html/THIRD_PARTY_NOTICES.txt
EXPOSE 7860
CMD ["nginx", "-g", "daemon off;"]
```

```nginx
server {
  listen 7860;
  server_name _;
  root /usr/share/nginx/html;
  index index.html;
  location / { try_files $uri $uri/ =404; }
}
```

只需托管编译后的游戏文件及许可声明；不需要在运行镜像保留 Node、源码和 `node_modules`。本机没有 Docker，尚未执行镜像构建与容器运行验证；本次线上成功使用的是 Static。Docker 构建还受平台镜像仓库和 npm 网络可达性影响，应独立验收。

## README 与平台入口

[创空间目录](https://www.modelscope.cn/studios_beta) 提供“创建创空间”入口，包括“游戏”“趣味娱乐”“创意创作”等应用场景分类。早期网页正文提取未成功获取 [魔搭首页](https://www.modelscope.cn/)，后续已通过真实浏览器完成创空间创建；正文提取结果不能代表实际浏览器可用性。

未找到可靠的官方证据证明创空间必须使用 Hugging Face 风格 `sdk:`、`app_file:` README YAML 才能部署；不应把其他平台的规范作为魔搭要求。官方 API/CLI 在创建或设置空间时单独指定 `sdk_type`、描述、展示名、许可证等信息。[官方 Hub 客户端](https://github.com/modelscope/modelscope_hub)

官方组织的 `ms-cookbook` 部署脚本生成 README 时使用 `license`、`language`、`tags` YAML 作为介绍卡元数据，可以参考，但这属于已运行实例而非强制 schema。[官方 cookbook 部署源码](https://github.com/modelscope/ms-cookbook/blob/main/scripts/deploy-modelscope.mjs)

本项目 README 应明确：游戏名称/简介、操作方式、2D/3D 规则、支持设备、本地启动与构建、Static 上传范围、Docker 监听端口、存档位置、依赖和原创资产声明。可加入截图作为空间封面，但没有查到强制的游戏 UI、字体、画风、配色规范；审美规范由游戏设计系统定义。

## 交付验收与验证边界

本地应验证：TypeScript 编译、生产构建、`dist/index.html` 确实可独立打开、没有外部资源请求、键盘/触控操作、窄屏布局、iframe 中交互以及从开始到结局的真实通关。HTML 文件内脚本应已编译，不引用 `.ts` 路径。

准备发布时，将预构建产物作为 Static 仓库根目录；或者上传源码并选 Docker。官方工作流要求在部署后查看状态与日志直到 Running，并给出真实空间 URL。[官方工作流](https://github.com/modelscope/modelscope-skills/blob/main/skills/ms-studio-deploy/references/deployment-workflow.md)

本次 Static 已实际运行，并核对公开入口、匿名访问和线上产物一致性；完整测试与浏览器通关结果见 [当前验收报告](validation-report.md) 和 [结构化验证摘要](verification.json)。Docker、完整浏览器兼容性矩阵、长期资源额度和持续运行情况不在此次成功范围内。音频、触控与存档等本地专项结果不能自动代表每一种线上设备或 iframe 策略均已验证。
