# 文档索引与维护规则

## 阅读入口与当前事实

根目录的 `docs/` 归档项目级概览、跨模块计划与历史长文；除根 `docs/`（含其子目录）与根 `README.md` 外，其他目录只保留该级 `AGENTS.md`，普通 Markdown 不再靠近源码。索引可以跨多级直达目标，不要求沿直属层级逐级跳转。

| 主题 | 阅读入口 |
|---|---|
| 项目介绍与启动 | [项目 README](<../README.md>) |
| 当前跨模块架构 | [架构概览](<architecture.md>) |
| Docker 部署、模型与构建限制 | [部署说明](<deployment.md>) |
| 服务端与客户端维护 | [服务端](<../server/AGENTS.md>)、[客户端](<../client/AGENTS.md>) |
| 配置来源、存储、预设与设备 overlay | [配置说明](<../server/src/config/AGENTS.md>)；SQLite 迁移提案见[存储说明](<../server/src/config/store/AGENTS.md>) |
| 协议与音频下行 | [协议](<../server/src/workflow/protocol/protocol/AGENTS.md>)、[下行](<../server/src/workflow/downlink/AGENTS.md>) |
| EchoMuse 设备入口（Echo Dot 2 / emOS 直连） | [EchoMuse 说明](<echomuse.md>)、[模块指引](<../server/src/device/echomuse/AGENTS.md>)、[手动安装 emOS](<emos-manual-install.md>)（脚本 `tools/emos_install.py`）、[上游 Dot 2 交互/控制文档整理](<echomuse/>) |
| 会话、推理闸门与分段延迟 | [会话](<../server/src/workflow/session/AGENTS.md>)、[推理](<../server/src/workflow/pipeline/inference/AGENTS.md>)、[指标](<../server/src/observability/metrics/AGENTS.md>) |
| HTTP、配置更新与观测接口 | [网关](<../server/src/gateway/ws/AGENTS.md>)、[配置端点](<../server/src/gateway/ws/config/AGENTS.md>) |
| 插件、注册表与能力维护 | [插件层](<../plugins/AGENTS.md>)（含[注册表](<../plugins/registry/AGENTS.md>)、[LLM](<../plugins/llm/AGENTS.md>)、[TTS](<../plugins/tts/AGENTS.md>)）；**当前契约 0.2 权威说明**：[WASM 插件平台](<../plugins/wasm/AGENTS.md>)；设备公共能力见[设备公共能力模块](<../server/src/device/capabilities/mod.rs>) |
| 人格与记忆 | [人格](<../plugins/soul/AGENTS.md>)、[记忆](<../plugins/memory/AGENTS.md>) |
| MCP、OTA、音色探测与文件管理 | [MCP](<../server/src/workflow/mcp/AGENTS.md>)、[OTA](<../server/src/device/firmware/AGENTS.md>)、[音色](<../server/src/device/voices/AGENTS.md>)、[文件管理](<../server/src/gateway/files/AGENTS.md>) |
| NLU 动态技能、模型构建与效果验收 | [模型唯一识别与完整默认技能清单](<model-only-skills.md>)、[稳定技能能力/持久任务](<../server/src/skills/AGENTS.md>)、[构建/候选测试契约](<../server/src/gateway/ws/nlu_build/AGENTS.md>)、[2026-11-01 真实验证及发布边界](<nlu-model-validation-20261101.md>)、[2026-11-02 构建修复与同输入对照](<nlu-model-validation-20261102.md>) |
| 语音主流程、节点测试与公共 SVG UI | [节点测试样本](<node-test-samples.md>)；流程节点与工作流编排见[架构概览](<architecture.md>) |
| React 管理台与 /em/ 官方页 | [admin-web 指引](<../client/admin-web/AGENTS.md>)、[em 官方页源目录](<../client/apps/h5App/em/README.md>)；旧 Kotlin/Kuikly 管理台已删除，下线形态与回滚边界见[部署说明](<deployment.md>) |
| 测试与回归 | [测试入口](<../server/tests/AGENTS.md>) |

当前行为以源码、测试和邻近维护说明为准。字段与默认值核对对应类型和[配置样例](<../server/config.example.toml>)；热生效档位由注册表元数据唯一声明，不在文档中另维护复制表。

## 文档目录结构

根 `docs/` 只放**当前说明**；仍有效的架构决策与通用洞见已内联进 `architecture.md` / `deployment.md`，旧端历史长文已清理。契约类当前事实以 `server/wit/plugin.wit` 与 `plugins/wasm/AGENTS.md` 为唯一权威：

```
docs/
├── README.md                 索引与维护规则（本文件）
├── architecture.md           当前跨模块架构
├── deployment.md             Docker 部署与模型准备
├── echomuse.md               EchoMuse 设备入口（Echo Dot 2 / emOS）
├── emos-manual-install.md    Echo Dot 2 手动安装 emOS
├── node-test-samples.md      节点测试：快照、输入与样本
├── voice-pipeline.md         语音主流程重组与验证记录
├── echomuse/                 上游 EchoMuse Dot 2 交互/控制文档（中文整理版）
├── plans/                    仍有效的跨模块决策记录
└── voiceflow-*               当前工作流 UI 需求/架构/图（现行真源）
```

### plans/ 计划与决策记录

| 文档 | 内容 |
|---|---|
| [server 模块重构方案](<plans/server-module-refactor-plan.md>) | 按业务功能模块重组 `server/src` 的决策记录（已实施） |
| [工作流管理台 PRD](<plans/voiceflow-admin-ui-prd.md>)、[架构](<plans/voiceflow-admin-ui-architecture.md>) | 当前工作流 UI（`VAD → ASR → NLU → LLM → TTS` 与过渡节点跳转配置）需求与架构真源 |

旧端设计长文、已完成轮次方案与过期提案调研已清理；其中仍有效的架构决策与通用洞见（音频桥 X/Y/Z 取舍、状态上报≠故障自愈、双取消源、三段缓冲、未采纳提案触发条件）见[架构概览](<architecture.md>)「设计原则与证据链摘要」，旧端下线形态与回滚边界见[部署说明](<deployment.md>)。证据原文可从 git 历史检索。

## 文档维护规则

1. **不要为了拆分而拆分。** 同一范围的说明与长文合计不超过 **400 行**时保留在一个文档里；更长的设计、历史与跨模块记录统一归档到根 `docs/`（当前说明留根层，历史资料进 `plans/` `designs/` `research/`），由相关 `AGENTS.md` 直接引用。跨模块接线、取舍和交付记录保留完整语境。**每个目录的维护指引必须是该目录唯一的 `AGENTS.md`**，`docs/` 之外的目录不出现其他普通 Markdown，也不写只有"见链接"的纯导航文件。
2. **仅根目录保留 `docs/`。** 普通 Markdown 只允许出现在根 `docs/`（含其子目录）与根 `README.md`；`docs/` 之外的目录（技能库、第三方依赖、构建产物与插件源交付面 `plugins-src/*/README.md` 除外）不新建普通 Markdown 或模块 `docs/`，只保留该级 `AGENTS.md`。插件 README 由 `plugins/plugin_docs_tests.rs` 结构检查强制，属显式豁免。
3. **维护指引统一使用大写 `AGENTS.md`。** 根目录 README 保留项目介绍与使用入口；各级指引维护适用范围内的职责和约束，可以直接引用跨多级的相关说明，不重复堆积已经有权威出处的细节。
4. **同一事实只保留一处权威。** 字段与默认值在类型和样例，协议字节布局在源码与测试，热生效在注册表，维护约束在对应指引；其他资料以链接解释关联。行为改变时同步更新当前说明，不把历史提案改写成已实现事实。
5. **迁移保留正文与可追溯性。** 移动或合并时重算相对链接，保留有价值的背景、取舍和验收记录；同主题的多份记录合并时在文件头注明来源与状态。引用旧 `§N` 时说明原章节范围，实际跳转使用目标文件链接。
6. **历史记录明确时点与边界。** 不把旧行号、文件计数、编译 warning 快照、过期路径或历史提交安排当作现行规则；勘误和未落地事项保留，当前状态重新核对源码与测试。过期提案文档在标题下标注状态与结论一句话。
7. **控制修改范围。** 不覆盖无关工作区变更，不自动 `git add` 或 `git commit`；文档整理不借机改动业务行为。

技能库、第三方依赖和构建产物按自身格式维护，不纳入项目说明改名或布局规则。
