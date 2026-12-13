# 旧端历史文档整理与清理方案（docs/ 范围）

> **文档性质**：执行方案（本轮只产出方案，**不执行**）。作者：产品经理 许清楚（Xu）。
> **本轮纪律**：全程只读调查 —— 未删除 / 未修改任何现有文档，未执行任何 `git add` / `commit` / `reset` / `checkout`。本文件是本轮唯一写入。
> **范围**：仅 `docs/` 下 63 个 `.md` / `.mermaid`（约 18,814 行）的整理、提取与清理编排。源码 / 构建链删除清单由架构师另一路（[legacy-ui-removal-plan.md](<./legacy-ui-removal-plan.md>)）负责，本文不涉及 `client/` 源码。
> **用户决策口径**：「整理后，提取有用信息，然后清理旧文档，特别是架构相关」——**先提取、再沉淀到现行文档、最后才删旧文档**；不是简单删除。架构类文档是重点处理对象。

---

## 0. 结论速览

| 项 | 结论 |
|---|---|
| 分类统计 | A 现行有效（保留）**23**；B 旧端专属 / 历史价值、需提取后清理 **38**；C 纯过时 / 无独立价值、可直接删 **2** |
| 提取重点 | W14b 硬件桥「决策依据」、W15 软下线「三形态 / 回滚 / em 保留理由」、GearUI「通用约定极少」、research「通用洞见 5 条」 |
| 关键事实校准 | W14b-1 / W14b-2 硬件桥**已落地**（`audio.rs` / `bridge.rs` 已 commit），但 `client/admin-web/AGENTS.md` 第 3 / 183 / 216 / 219 行仍写「待 W14b / 硬件桥接进行中 / 硬件命令未做」——清理时一并更正 |
| 危险点 | ① 直接删 B 类会丢 research 通用洞见与 W14b「为什么否决 Y/Z」；② `docs/README.md`、根 `README.md`、`client/AGENTS.md`、`client/admin-web/AGENTS.md` 有大量指向 B 类的链接，删后断链 |
| 禁区 | 已暂存 **28** 项改动（含 voiceflow 4 文档）；`docs/plans/voiceflow-admin-ui-*` 4 文档只读不碰；不做任何 git 写操作 |
| 执行顺序 | 提取 → 改写现行文档 → 更新链接 → 最后删旧文档（见 §4） |

---

## 1. 分类总表（63 个文档，逐文件）

分类定义：

- **A = 现行有效（保留）**：现行事实 / 入口 / 权威真源，或设备 / 技能等非旧端现行资料。清理范围内**不动**（唯一例外：`docs/README.md` 与 `architecture.md` 作为「提取目标」需局部改写链接与补内容）。
- **B = 旧端专属 / 有历史价值但需提取信息后清理**：旧端（Kuikly / GearUI / macosApp / 旧管理台）文档、已完成方案的历史长文、过期研究。**必须先按 §2 提取，确认现行文档已覆盖后才删**。
- **C = 纯过时 / 重复、可直接删**：纯旧端图形资产，信息已被所属正文完全覆盖，无提取价值。

### 1.1 根目录现行文档

| 路径 | 行数 | 主题 | 分类 | 理由 |
|---|---:|---|---|---|
| `docs/README.md` | 92 | 文档索引与维护规则 | **A（提取目标）** | 现行入口；含指向大量 B 类的链接，删文档后须同步改表 |
| `docs/architecture.md` | 73 | 当前跨模块架构 | **A（提取目标）** | 现行架构真源；§2 建议把架构决策 / 通用洞见沉淀进来 |
| `docs/deployment.md` | 59 | Docker 部署与模型准备 | **A（提取目标）** | 现行部署；W15 回滚边界 / em 白名单可沉淀于此 |

### 1.2 designs/（功能设计长文）

| 路径 | 行数 | 主题 | 分类 | 理由 |
|---|---:|---|---|---|
| `docs/designs/admin-ui-design.md` | 400 | 旧管理台界面设计与验收 | B | 旧端 UI 信息架构；已有 W15-2 归档标注，现行由 admin-web 重写 |
| `docs/designs/gap-implementation-design.md` | 247 | 推理闸门 / TTFA / 定时 flush 设计 | B | 三项均已落地；通用洞见（闸门 / 分段指标设计）需提取后清理 |
| `docs/designs/plugin-architecture-unification.md` | 359 | 插件架构统一历史长文 | B | 描述符 / 宿主 / 护栏 / 配置约定；现行以 `plugins/*/AGENTS.md` 为准 |
| `docs/designs/soul-and-graph-memory-plan.md` | 356 | 人格与图记忆历史设计 | B | 已落地；通用洞见少，提取后清理 |
| `docs/designs/tinybert-nlu-train-pipeline.md` | 53 | TinyBERT 一键重训设计稿 | B | 未实施方案；含 NLU 训练待定决策，提取后清理 |
| `docs/designs/wasm-plugin-platform.md` | 1300 | WASM 插件 v0.1 / 方案 v4 历史 | B | 控制面 / 数据面分离铁律、设备公共能力三层架构等通用洞见需提取；契约以 `plugin.wit` 0.2 为准 |

### 1.3 EchoMuse 设备与现行资料（非旧端，保留）

| 路径 | 行数 | 主题 | 分类 | 理由 |
|---|---:|---|---|---|
| `docs/echomuse-dot2-parity.md` | 385 | Echo Dot 2 功能对齐清单 | A | 设备侧现行参考；非旧端 |
| `docs/echomuse.md` | 325 | EchoMuse 设备入口 | A | 现行；已加 W15 口径行，`/em/` 白名单 4 文件下发 |
| `docs/echomuse/audio-states.md` | 210 | 上游音频状态模型整理 | A | 设备协议参考 |
| `docs/echomuse/configuration.md` | 229 | 上游 Dot 2 配置整理 | A | 设备协议参考 |
| `docs/echomuse/device-controller-interface.md` | 319 | 上游设备↔控制器接口整理 | A | 设备协议权威整理 |
| `docs/echomuse/led-ring-states.md` | 279 | 上游灯环状态整理 | A | 设备协议参考 |
| `docs/echomuse/listening.md` | 153 | 上游聆听规范整理 | A | 设备协议参考 |
| `docs/echomuse/voice-pipeline.md` | 185 | 上游语音管线整理 | A | 设备协议参考 |
| `docs/emos-manual-install.md` | 63 | emOS 手动安装 | A | 现行硬件安装说明 |
| `docs/model-only-skills.md` | 149 | 模型唯一识别与技能 | A | 现行 NLU 说明 |
| `docs/nlu-model-validation-20261101.md` | 229 | NLU 真实推理验证 11-01 | A | 验证数据记录，非旧端专属 |
| `docs/nlu-model-validation-20261102.md` | 91 | h288 构建修复与对照 11-02 | A | 验证数据记录 |
| `docs/node-test-samples.md` | 115 | 节点测试快照与样本 | A | 现行 |
| `docs/skill-catalog.md` | 122 | NLU 技能目录 | A | 现行 |
| `docs/weather-skill.md` | 67 | 天气技能 | A | 现行 |

### 1.4 plans/admin-web-migration/（旧端迁移研究，重点）

| 路径 | 行数 | 主题 | 分类 | 理由 |
|---|---:|---|---|---|
| `docs/plans/admin-web-migration/w12-devicehub-research.md` | 768 | W12 devicehub 研究 + 附录 A–F wire 表 | B | wire 表已沉淀进 admin-web/AGENTS.md devicehub 小节；提取残留证据后清理 |
| `docs/plans/admin-web-migration/w13-settings-research.md` | 201 | W13 Settings 6 段口径 | B | 「8→7→6 证伪链」已进 admin-web/AGENTS.md:181；提取后清理 |
| `docs/plans/admin-web-migration/w14-testbench-architecture.md` | 229 | **W14b 音频桥架构权威** | B（**重点**） | X/Y/Z 决策依据、双 WS 禁忌、v1 裸帧、超时文案；结论已进 AGENTS.md:183-186，**依据**需提取 |
| `docs/plans/admin-web-migration/w14-testbench-device-acceptance.md` | 190 | 真机验收 9 项清单（macOS） | B（**慎删**） | 9 项仍「待验」，是 W14b **新 Tauri 壳**验收清单；须先定现行落脚点再清理 |
| `docs/plans/admin-web-migration/w15-legacy-assets-research.md` | 284 | **W15 资产盘点 / 三形态 / 回滚 / em 保留** | B（**重点**） | 三形态权衡、回滚边界、em 13 文件保留理由多只在此；提取后清理 |
| `docs/plans/admin-web-migration/w15-production-build-research.md` | 297 | W15 构建链 / em 白名单 / 验收矩阵 | B | 与架构师那路重叠；从文档侧提取 em 白名单 4 文件与验收矩阵后清理 |

### 1.5 plans/ gearui 系列（纯旧端）

| 路径 | 行数 | 主题 | 分类 | 理由 |
|---|---:|---|---|---|
| `docs/plans/gearui-kit-migration-architecture.md` | 1341 | GearUI 迁移架构与文件级任务分解 | B（**重点**） | 纯旧端；material3 补丁、间距 / 字号决策等需甄别是否通用（见 §2.3） |
| `docs/plans/gearui-kit-migration-class-diagram.mermaid` | 179 | GearUI 迁移类图 | **C** | 纯旧端 UML，信息已被 architecture 正文覆盖，无独立价值 |
| `docs/plans/gearui-kit-migration-prd.md` | 484 | GearUI 迁移 PRD | B | 纯旧端；Q1 字号 / Q9 间距决策需提取一句后清理 |
| `docs/plans/gearui-kit-migration-sequence-diagram.mermaid` | 45 | GearUI 迁移时序图 | **C** | 同上，纯旧端 UML |
| `docs/plans/gearui-kit-scope-reduction.md` | 56 | 范围削减决定 | B | 纯旧端范围决策，「只保留配置 / 测试 / 设备管理」原则可提炼 |
| `docs/plans/gearui-kit-t13-acceptance.md` | 214 | T13 四端验收清单 | B | 纯旧端四端验收，已随旧端下线失效；确认无通用验收方法后清理 |

### 1.6 plans/ 其他（历史方案与研究）

| 路径 | 行数 | 主题 | 分类 | 理由 |
|---|---:|---|---|---|
| `docs/plans/echomuse-admin-parity-design.md` | 1023 | 旧端 EchoMuse 管理界面对齐设计 | B | 纯旧端 UI 设计，已归档标注 |
| `docs/plans/echomuse-admin-parity-prd.md` | 532 | 同上 PRD | B | 纯旧端 UI 需求 |
| `docs/plans/echomuse-admin-parity-qa-report.md` | 474 | 同上 QA 报告 | B | 旧端 UI 验收；确认无通用验收方法后清理 |
| `docs/plans/esp-compat-and-latency-plan.md` | 266 | ESP 兼容与整链路延迟优化 | B | server 侧方案；含「client/ Mac app 定位验证台」旧端口径；延迟设计洞见可提取 |
| `docs/plans/nlu-iot-voice-architecture.md` | 112 | NLU iot 域控制 Tuya 架构 | B | server 侧历史设计；归档标注；通用洞见（技能目录零新增）可提取 |
| `docs/plans/nlu-iot-voice-prd.md` | 82 | 同上 PRD | B | 历史需求，已实施 |
| `docs/plans/nlu-skill-domain-architecture.md` | 119 | NLU 技能概念统一架构 | B | 现行版为 `skill-catalog.md`；归档标注 |
| `docs/plans/nlu-skill-domain-prd.md` | 66 | 同上 PRD | B | 历史需求，已实施 |
| `docs/plans/overall-implementation-plan.md` | 105 | 整体实施路线图 | B | 历史交付记录；归档标注；被多处引用，删前须改链接 |
| `docs/plans/p1-features-prd.md` | 290 | P1 增量 PRD | B | 已实施；归档标注 |
| `docs/plans/p1-round1-design.md` | 319 | P1 第一轮设计 | B | 已实施；归档标注 |
| `docs/plans/p2-round2-design.md` | 180 | 第 2 轮设计 | B | 已实施；归档标注 |
| `docs/plans/p3-round3-design.md` | 176 | P1-5 配置预设 / overlay 设计 | B | 已实施；归档标注 |
| `docs/plans/server-module-refactor-plan.md` | 240 | server 模块重组决策记录 | **A** | 状态「已实施」，server 架构决策记录，`docs/README.md:57` 列为入口；非旧端 |
| `docs/plans/tuya-integration-architecture.md` | 173 | Tuya 集成架构 | B | server + 旧端管理台页；归档标注 |
| `docs/plans/tuya-integration-prd.md` | 94 | Tuya 集成 PRD | B | 同上 |

### 1.7 plans/ voiceflow（禁区，现行真源）

| 路径 | 行数 | 主题 | 分类 | 理由 |
|---|---:|---|---|---|
| `docs/plans/voiceflow-admin-ui-architecture.md` | 674 | 当前工作流 UI 架构 | A（**禁区**） | 已暂存；当前工作流 UI 需求 / 架构真源，**只读不碰** |
| `docs/plans/voiceflow-admin-ui-class-diagram.mermaid` | 89 | 同上类图 | A（**禁区**） | 同上 |
| `docs/plans/voiceflow-admin-ui-prd.md` | 247 | 同上 PRD | A（**禁区**） | 同上 |
| `docs/plans/voiceflow-admin-ui-sequence-diagram.mermaid` | 69 | 同上时序图 | A（**禁区**） | 同上 |

### 1.8 research/（架构研究，通用洞见重点）

| 路径 | 行数 | 主题 | 分类 | 理由 |
|---|---:|---|---|---|
| `docs/research/arch-proposal-review.md` | 622 | 架构提案差距核实 + 价值审查 | B（**重点**） | 状态上报≠故障自愈、grep -E 方法论、双取消源等**通用洞见**，必须先提取 |
| `docs/research/architecture-optimization-analysis.md` | 226 | 分模块优化分析 | B（**重点**） | 三段缓冲各管一事、VAD 池化等通用洞见；提取后清理 |
| `docs/research/code-simplification-analysis.md` | 222 | 代码简化分析 | B（**重点**） | `hello.test` 判定不一致 bug、api 封装检查单来源；提取后清理 |
| `docs/research/emx-integration-analysis.md` | 294 | emOS 对接标准化分析 | B | 分析稿（未决策）；「不做 HA 转发面」结论可一行归档 |
| `docs/research/mqtt-udp-transport-assessment.md` | 597 | MQTT+UDP 承载评估 | B | 结论「现在不做」；触发条件可归档，长文清理 |
| `docs/research/wyoming-provider.md` | 1259 | Wyoming Provider 调研评估 | B | 结论「未采纳」；PCM↔Opus 转码成本判断可归档，长文清理 |

### 1.9 其他根目录现行文档

| 路径 | 行数 | 主题 | 分类 | 理由 |
|---|---:|---|---|---|
| `docs/voice-pipeline.md` | 116 | 语音主流程重组记录 | B | 旧 UI 归档标注；流程节点（VAD→ASR→NLU→LLM→TTS）洞见可提取后清理 |

**统计核对**：A 23（含禁区 4）/ B 38 / C 2 = **63**。

---

## 2. 信息提取清单（核心）

> 原则：**逐条确认「现行文档是否已覆盖」。已覆盖 → 直接删旧文档；未覆盖 → 先写进现行文档再删。**
> 提取目标文档优先级：`docs/architecture.md`（架构决策 / 通用洞见）> `docs/deployment.md`（部署 / 回滚 / 构建边界）> `client/admin-web/AGENTS.md`（前端运行 / wire 口径，注意该文件正在被他人改，**本轮不写**）。

### 2.1 W14b 硬件桥架构决策（`w14-testbench-architecture.md`）

| 信息 | 现行覆盖情况（`client/admin-web/AGENTS.md`） | 处理 |
|---|---|---|
| 路径 X 本地 loopback WS 桥 + 前端协议编排 + 全 Rust cpal/audiopus | **已覆盖**：:183 架构锁定、:185（W14b-1）、:186（W14b-2）逐条记录 | 无需再提，保留现行 |
| 双 WS 禁忌（`test_buf` 会话级字段，双 WS = 双 session 缓冲分裂） | **已覆盖**：:183 / :185「双 WS 禁忌红线」 | 保留现行 |
| v1 裸帧（`BinVersion::V1` 无封装头）、各超时 / 逐字文案 | **已覆盖**：:185「上行 Opus 是 v1 裸帧」、:183/:186 超时与文案 | 保留现行 |
| **X/Y/Z 三路径否决依据**（Y 四处撞墙、Z `remote.urls` 维持否决） | **部分覆盖**：remote.urls 结论在 AGENTS.md 插件小节；「Y 四处撞墙」完整论证**只在历史** | **提取**「为何否决内嵌 SPA / absolute URL」2–3 句到 `architecture.md` 新增「音频硬件桥决策」小节 |
| **音频实现路径对比**（Tauri 非 Catalyst → 旧端 `AVAudioSession` 整段不适用，原生桥需重写 + Windows 双实现，故选全 Rust） | **未覆盖**：现行只记结论不记理由 | **提取**同上小节；这是防「将来有人改回原生桥」的关键 |
| CSP 维持 `csp: null`；补 CSP 必拦 loopback WS（需放行 `ws://127.0.0.1:*`） | **未覆盖** | **提取**一句到 `architecture.md`；将来补 CSP 时的硬约束 |
| Chrome LNA 头号真机风险、M1–M11 工作量与拆波理由 | 部分覆盖（真机清单见下） | 工作量分解属过程记录，**不提取**；LNA 风险随验收清单处理 |

**丢了会怎样**：现行 AGENTS.md 只记「选了什么」，丢掉「为什么否决 Y/Z、为什么不用原生桥」，将来有人试图改用 IPC 或 Swift/ObjC 桥时会重踩同一批坑（ACL 死结、Catalyst 不适用）。

### 2.2 W14b 真机验收清单（`w14-testbench-device-acceptance.md`）

- 9 项「验证什么 / 怎么验 / 预期 / 失败时怎么办」全部**待验**，且针对的是**新 Tauri 壳**（非旧端）：LNA 拦截、ATS + `NSAllowsLocalNetworking`、cpal 全双工、TCC 弹窗、Opus 经 JS 中转抖动、端口冲突 / 多实例 / 退出释放、远程形态 LNA、`--dev` 不可用等。
- **现行未覆盖完整清单**：`AGENTS.md:183/186` 只提到「架构文档 §3 八项」「验收文档 9 项清单」并指向本文件。
- **处理**：**在真机验收完成前不得删除**。建议把清单原地保留（作为 B 类例外暂缓清理），或整体迁入 `client/admin-web` 的现行维护位置 —— 落脚点由用户拍板（§6 待拍板项 2）。

### 2.3 W15 软下线决策（`w15-legacy-assets-research.md` + `w15-production-build-research.md`）

| 信息 | 现行覆盖情况 | 处理 |
|---|---|---|
| 形态②「软下线归档」结论 | **已覆盖**：根 `README.md:139`、`client/AGENTS.md:3/18-21`、`architecture.md:57/71`、client/admin-web/AGENTS.md | 保留现行 |
| **三形态对比**（①彻底删除 / ②软下线 / ③并行灰度的回滚难度、与真机验收前置关系） | **未覆盖**：现行只写「已选②」，不写「为何不选①③」 | **提取**一张精简对照表到 `docs/deployment.md` 新增「旧端下线形态与回滚边界」小节 |
| **回滚口径**：`XIAOZHI_ADMIN_DIR=../client/apps/h5App/web` 即刻切回；git 可恢复源码，但 `nativevue2.js`(3.89MB) / `h5App.js`(352KB) / `web/em/` 被 gitignore、**需重跑 publishWeb**，而 publishWeb 依赖 `:shared`（若删则无法重建） | **未覆盖** | **提取**到 `deployment.md` 同小节；这是「以为能回滚实际不能」的高风险点 |
| **em 源 13 文件保留理由**：em 与 Kuikly 管理台是两个独立文档、W12 已接入 devicehub iframe、**不随旧端删**；运行时最小集 4 文件（index.html + static 三 js）；生产下发白名单 4 文件（`scripts/sync-em.mjs`） | **部分覆盖**：`README.md:15`、`client/AGENTS.md:20`、`echomuse.md`、`admin-web/AGENTS.md:51/67` 有「13 文件保留 / 白名单 4 文件」结论 | **提取**「为何不能随旧端删 + 白名单理由（规避 dashboard.jsx 648KB 与 tests/ 5 个 .cjs 扩散）」2–3 句到 `deployment.md` |
| 47 个 md 文档口径全量改 | 部分完成（多数已加归档标注）；`client/admin-web/AGENTS.md:229` 仍写「归 W15-2 独立波」 | 本方案即收口；完成后更新该行 |

**丢了会怎样**：回滚时不知道 gitignore 产物不可恢复、不知道 em 为何单列保留，可能误删 em 源导致 `/em/` iframe 断供，或误判回滚可行性。

### 2.4 GearUI 组件库迁移史（`gearui-kit-migration-*.md` 6 份）

**结论：对 server 纯净 / 新版 React UI 仍必需的通用约定几乎没有。** 逐项甄别：

| 信息 | 是否通用 | 处理 |
|---|---|---|
| material3 补丁随 `:sharedCompose` 删除（死模块）、`patchFrameworkForCatalyst`、macosArm64 framework 归档 | **纯旧端** | 不提取，随旧端清理 |
| `AdminSpace` → `GearUiSpace` 数值不变（防布局漂移）、字号由主题决定不搞「主题 + 自研 token」两套 | **弱通用原则**（React/Tailwind 侧以主题变量单一来源落实，非直接复用） | 若需保留，仅在 `architecture.md` 用**一句**概括「UI 间距常量化、字号走主题单一来源」；否则不提取 |
| 范围削减原则：「项目主要是配置与测试、设备管理与调试，其他简化移除」 | **产品决策，已被 admin-web 继承**（导航收敛为 6 段等） | 不单独提取 |
| 四端验收清单 / 类图 / 时序图 | **纯旧端** | 不提取，清理 |

**处理**：GearUI 系列 6 份（含 2 份 mermaid）以清理为主；是否用一句话保留间距 / 字号原则见 §6 待拍板项 3。

### 2.5 research 架构系列通用洞见（与旧端无关，须保留）

> 这是「架构相关重点」里最容易被误删的部分：**文档主题是过期的，但洞见是通用的**。建议统一在 `docs/architecture.md` 新增「设计原则与未采纳提案（证据链摘要）」小节，用 5 条内联保留，**不再保留原文链接**（因原文要删）。

| # | 洞见 | 来源 | 现行覆盖 | 建议落点 |
|---|---|---|---|---|
| 1 | **「状态上报」≠「故障自愈」**：`Phase` 是观测面（如实上报 Degraded）不是控制面；熔断 + 自动 Fallback 三层（探测→决策→切换）当前全缺，且只有 LLM/TTS 值得做（ASR/VAD 纯本地无备胎） | `arch-proposal-review.md` §3.1 | 未覆盖 | `architecture.md` 新小节 |
| 2 | **`grep` 方法论教训**：BSD/zsh `grep "A\|B"` 静默吞掉交替语法且退出码 0；所有「零命中」必须用 `grep -E` 复核 | `arch-proposal-review.md` §3.2 | 未覆盖 | `docs/README.md` 维护规则 / 根 `AGENTS.md` 一句纪律 |
| 3 | **双取消源风险**：会话级 `abort`（barge-in）与引擎内 `cancelled`（流读取终止）无统一契约；「统一取消」应统一契约而非换类型，且广播语义无法表达 ASR 侧刻意不查 abort 的不对称语义 | `arch-proposal-review.md` §1/§2 | 未覆盖 | `architecture.md` 新小节（并标注「待核源码是否已修」） |
| 4 | **三段缓冲各管一事**：DownlinkPacer（实时节拍）/ Reservoir（多秒缓冲）/ StreamingFramer（跨分片复用重采样与 Opus）不可互相替代；Pacer 针对 ESP 20 包硬约束 | `architecture-optimization-analysis.md`、`code-simplification-analysis.md` | 部分覆盖（`architecture.md:45` 仅指向下行维护） | `architecture.md` 新小节补一句 |
| 5 | **`hello.test` 判定不一致**（历史发现：`mod.rs` 用 `== Some(true)`、`ws.rs` 用 `!= Some(false)`，缺省 `{}` 会被误判为测试会话） | `code-simplification-analysis.md` | 未覆盖 | `architecture.md` 标注「历史发现，清理前核对源码现状」；若已修则仅留教训 |
| 6 | 未采纳提案的**触发条件**一句话归档：MQTT+UDP（设备侧有需求、服务端空白，触发见原 §7.3）、Wyoming（未采纳）、emOS 不做 HA 转发面 | 三个 research 文档 | 未覆盖 | `architecture.md` 新小节各一句；原文可删 |

**丢了会怎样**：`arch-proposal-review.md` 是「提案被否」的证据链，其中「状态上报≠故障自愈」「双取消源」是**尚未落地的真实缺口**，删掉后团队会失去 backlog 依据；`grep -E` 教训会导致未来再次产出错误的「零命中」结论。

---

## 3. 事实校准：必须一并更正的滞后口径

> 以下为「清理时同步更正」项，**本轮不改**（.team-lead 明确要求本轮只读）。但方案必须列出，否则清理会漏。

### 3.1 `client/admin-web/AGENTS.md` W14b 滞后行

事实：`W14b-1` / `W14b-2` 硬件桥**已落地**（`src-tauri/bridge.rs`、`audio.rs` 已 commit）；同文件 :185 / :186 已写「已落地、硬件桥接全部完成」。但以下行仍是旧口径：

| 行 | 现文（摘录） | 应更正为 |
|---|---|---|
| 3 | 「ASR / TTS 诚实占位**待 W14b 硬件桥接**」 | ASR/TTS 已由 W14b-1/-2 真实现（见 :185-186）；占位口径作废 |
| 183 | 「W14b，架构已锁定…」「占位说明『需 Tauri 桌面环境的硬件桥接（**架构深化中，延后接入**）』」 | 架构已落地并实施完成；「延后接入」删除 |
| 216 | 「1. 硬件命令实现（麦克风 / Opus / 播放 / mDNS）」列在「本阶段明确未做」 | 麦克风 / Opus / 播放**已做**（W14b-1/-2）；仅 **mDNS** 仍未做 |
| 219 | 「**W14b 硬件桥接进行中**」 | W14b 硬件桥接已完成 |
| 225 | bundle 演进记录末段 | 属演进史，可保留但标注「历史增量记录，非现行约束」 |
| 229 | 「47 个 md 文档口径全量同步归 W15-2 独立波」 | 本清理方案收口后更新为「已同步」 |

### 3.2 其他需核对的现行口径（文档层面，源码改动归架构师）

- `docs/deployment.md:48-49` 仍写 Web 阶段 Gradle / Kotlin / Node 内存上限口径；若构建链已切到 `admin-web/dist`，需由架构师确认后同步文档。
- 根 `README.md:138-139`、`client/AGENTS.md:20-21` 的「旧端 W15 软下线归档、保留不构建」口径**正确**，保留；但 §4 链接扫描后须确认指向的归档文档是否仍存在。

---

## 4. 清理执行方案

### 4.1 分阶段顺序（严格按序，禁止跳步）

```
阶段 0  只读盘点与冻结
        - 确认工作区 28 项暂存改动原样保留（见 §5 禁区）
        - 复制/记录本方案分类表为执行基线；不碰 voiceflow 4 文档
阶段 1  先提取（§2 五组）
        - 把 W14b 决策依据 / 通用洞见写入 docs/architecture.md
        - 把 W15 三形态 / 回滚 / em 保留写入 docs/deployment.md
        - grep -E 核对每条「现行是否已覆盖」，未覆盖则不进阶段 2
阶段 2  再改现行文档
        - 更正 client/admin-web/AGENTS.md 第 3/183/216/219/229 行（需该文件 owner 配合，避开其并行改动）
        - 更新 docs/README.md 索引表、目录结构与归档说明
        - 更新根 README.md / client/AGENTS.md 的链接指向
阶段 3  更新所有指向旧文档的链接（§4.2 扫描）
        - 先改链接，再删文档；保证任一时刻无断链
阶段 4  最后删旧文档
        - 先删 C 类 2 份 mermaid
        - 再按 B 类分组删：gearui → echomuse-parity → plans 历史 → admin-web-migration → designs → research
        - 每删一组重跑一次 §4.2 扫描，确认零断链
阶段 5  验收
        - 63 → 25（A 23 + 本方案文档 1 + 视落脚点新增的验收清单文档）
        - docs/README.md 目录树与实际文件一致；全仓无指向已删文档的链接
```

### 4.2 跨文档引用扫描方法

**扫描范围**：`docs/`、`AGENTS.md`（根）、`README.md`（根）、`client/`、`server/`、`plugins/`、`tools/` 下的 `.md` / `.mermaid` / `.toml` / `.sh` / 源文件注释。

**命令模板（注意 `grep -E`，勿用 `"A\|B"`——见 §2.5 洞见 2）**：

```bash
# 1) 按旧文档文件名精确扫描（删除前逐个确认命中）
grep -rniE "w12-devicehub-research|w13-settings-research|w14-testbench-architecture|w14-testbench-device-acceptance|w15-legacy-assets-research|w15-production-build-research" docs AGENTS.md README.md client server plugins tools
grep -rniE "gearui-kit-migration|gearui-kit-scope-reduction|gearui-kit-t13-acceptance|echomuse-admin-parity" docs AGENTS.md README.md client server plugins tools
grep -rniE "arch-proposal-review|architecture-optimization-analysis|code-simplification-analysis|wyoming-provider|mqtt-udp-transport-assessment|emx-integration-analysis" docs AGENTS.md README.md client server plugins tools
grep -rniE "admin-ui-design|plugin-architecture-unification|soul-and-graph-memory-plan|wasm-plugin-platform|gap-implementation-design|tinybert-nlu-train-pipeline|overall-implementation-plan|p1-features-prd|p[123]-round|server-module-refactor-plan|tuya-integration|nlu-iot-voice|nlu-skill-domain|voice-pipeline.md" docs AGENTS.md README.md client server plugins tools

# 2) 按旧端口径词扫描（找需更正的表述，非删文档）
grep -rniE "Kuikly|GearUI|gearuiKit|client/shared|publishWeb|h5App/web|sharedCompose|macosApp|Mac Catalyst|AdminSpace|GearUiSpace" docs AGENTS.md README.md client server plugins tools
```

**_link 断链判定**：`grep` 命中即视为有引用；删除对应文档前，须把该引用改为「现行文档链接」或「删除该句」。相对路径需重算（跨目录时尤其 `../` 层级）。

### 4.3 必须修改的链接入口

| 入口 | 命中内容 | 动作 |
|---|---|---|
| `docs/README.md:23` | 指向 `w15-legacy-assets-research.md` | 改为指向 `client/AGENTS.md` / `docs/deployment.md` 新小节 |
| `docs/README.md:51-57`（plans 表） | `overall-implementation-plan.md`、`p1-features-prd.md`、`p[123]-round*-design.md`、`esp-compat-and-latency-plan.md`、`server-module-refactor-plan.md` | 删除已清理行的链接；保留 `server-module-refactor-plan.md` |
| `docs/README.md:63-68`（designs 表）、`:76-80`（research 表） | 6 份 designs + 5 份 research 全部链接 | 全表重建；只保留 A 类与「证据链摘要」所在 `architecture.md` |
| `docs/architecture.md:31/57/71` | 指向 `designs/wasm-plugin-platform.md`、`admin-web/AGENTS.md` 的历史表述 | 保留现行入口，去掉指向将删文档的历史链接或改为内联摘要 |
| 根 `README.md:138-139` | 旧端目录树说明（归档口径正确） | 保留文字；确认无指向已删文档的链接 |
| `client/AGENTS.md:3/20-21/30-31` | 指向 `w15-legacy-assets-research.md`、旧端 AGENTS | 改为指向 `docs/deployment.md` 新小节 |
| `client/admin-web/AGENTS.md:51/179/183/185-186/219/225/229` | 指向 w12/w13/w14 架构与验收文档 + W14b 滞后口径 | 改链接 + 按 §3.1 更正口径 |
| `docs/echomuse.md:144` 附近 | 旧 Kotlin 管理台 UI 实现描述 | 已加 W15 口径行，确认措辞为「已归档」 |
| `plugins/health/AGENTS.md`、`plugins/registry/AGENTS.md`、`README.md`（根） | `overall-implementation-plan.md` 等链接 | 删链接或改指向现行 `architecture.md` |

### 4.4 删除后会导致断链的文档（重点）

| 被删文档 | 断链来源（至少） |
|---|---|
| `w15-legacy-assets-research.md` | `docs/README.md`、`client/AGENTS.md`、几乎全部 B 类文档的归档说明头部、`client/admin-web/AGENTS.md` |
| `w14-testbench-architecture.md` / `w14-testbench-device-acceptance.md` | `client/admin-web/AGENTS.md:183/186`、`w15-legacy-assets-research.md` |
| `overall-implementation-plan.md` | `docs/README.md`、`README.md`（根）、`plugins/health/AGENTS.md`、`p1-features-prd.md` |
| `arch-proposal-review.md` 等 research | `docs/README.md:76-80`、research 文档互链、`w15-legacy-assets-research.md:167` |
| `gearui-kit-migration-architecture.md` | `gearui-kit-scope-reduction.md`、`w15-legacy-assets-research.md` |
| `admin-ui-design.md` | `docs/README.md`、`plugin-architecture-unification.md`、`soul-and-graph-memory-plan.md`、`p1-round1-design.md`、`docs/voice-pipeline.md`、`client/shared/.../admin/AGENTS.md` |

> **强烈建议**：删 B 类前，先跑阶段 3 把所有「归档说明头部」里的 `w15-legacy-assets-research.md` 链接统一替换——这些头部是 W15-2 批量加的，数量最多，最容易漏。

---

## 5. 「架构相关重点」的理解澄清

**本文的理解**：用户所说「特别是架构相关」= **优先处理旧端架构类文档**，具体为：

1. `docs/plans/*architecture*.md`（`gearui-kit-migration-architecture.md`、`tuya-integration-architecture.md`、`nlu-iot/iot-voice-architecture.md`、`voiceflow-admin-ui-architecture.md`〔禁区除外〕）；
2. `docs/research/*arch*`、`arch-proposal-review.md`、`code-simplification-analysis.md` 等架构研究；
3. `admin-web-migration/w14-testbench-architecture.md`（W14b 音频桥架构）；
4. 处理方式：**把其中仍然有效的架构决策与通用洞见提取进现行 `docs/architecture.md`，再清理旧文档**。

**若用户实际意图不同**（例如指「全仓所有架构文档都重做」或「只删不提」），请在 §6 拍板时指出，本方案可据以调整；但基于「先整理提取、再清理」的原话，本文按上述理解编排。

---

## 6. 工作区保护（禁区路径）

**执行清理时必须遵守**：

| 禁区 | 具体内容 | 约束 |
|---|---|---|
| 已暂存 28 项改动 | 24 个 `client/admin-web/src/...` 源码（`components/testbench/*`、`components/workflow/*`、`lib/workflow*.ts`、`AppShell.tsx`、`ConfigWorkspace.tsx`、`ConfigPage.tsx`、`TestbenchPage.tsx` 等）+ 4 个 `docs/plans/voiceflow-admin-ui-*` | **原样保留**；不取消暂存、不改写、不覆盖 |
| voiceflow 4 文档 | `docs/plans/voiceflow-admin-ui-prd.md` / `-architecture.md` / `-class-diagram.mermaid` / `-sequence-diagram.mermaid` | **只读可以，绝不修改 / 删除 / 取消暂存**；是「等到当前工作流 UI 需求/架构真源」 |
| 架构师另一路文档 | `docs/plans/legacy-ui-removal-plan.md` | 不碰、不调查其范围、不与其冲突 |
| git 操作 | 全部 | **不执行** `git add` / `commit` / `reset` / `checkout`（本轮与执行轮都须用户单独授权） |
| 现行有效文档 | A 类 23（含 `docs/README.md`、`architecture.md`、`deployment.md`、根 AGENTS/README、client 各级 AGENTS、server 模块 AGENTS） | 保留；仅按 §2/§3 做**局部补充与链接修正**，不重写 |

---

## 7. 待用户拍板项

| # | 决策点 | 选项 | 建议 |
|---|---|---|---|
| 1 | research 架构文档是「删」还是「保留为证据链索引」 | ① 全部提取后删；② 保留原文只加归档标注 | **①**，但必须先把 §2.5 六条通用洞见内联进 `architecture.md`；否则洞见丢失 |
| 2 | W14b 真机验收 9 项清单（仍待验）的落脚点 | ① 原位保留（暂缓清理）；② 迁入 `client/admin-web` 现行位置；③ 并入 `architecture.md` | **①**，真机验收完成前不删；验收后再定归并 |
| 3 | GearUI「间距常量化 / 字号主题单一来源」是否用一句保留 | ① 在 `architecture.md` 写一句；② 不保留 | **②**（React/Tailwind 侧已用主题变量落实，无直接价值）；若用户重视设计纪律则选① |
| 4 | B 类中「非旧端历史方案」（NLU / tuya / ESP / p1–p3）是否纳入本轮 | ① 全纳入（按分类表）；② 仅清理旧端强相关子集 | **①**（用户口径是「旧端 + 架构相关」，这些多为已实施历史长文，提取后清理收益大）；但要接受改动面较大 |
| 5 | C 类是否扩大 | ① 维持 2 份 mermaid；② 把纯旧端 QA / T13 验收也纳入直接删 | **①**保守；验收 / QA 类先按 B 处理，确认无通用方法后再降为 C |
| 6 | 实际删除与改链接的执行时机 | ① 本轮只出方案，另开执行波；② 立即执行 | **①**；本方案交付后由用户单独授权执行波，且与架构师那路排期协调 |
| 7 | `docs/README.md` 的 research/ 目录是否保留 | ① 保留目录（空或仅存摘要）；② 整体移除 research/ | **①**，避免目录结构剧变；若洞见已全部内联，可在目录说明里标注「历史研究已归档至 architecture.md」 |

---

## 8. 方案自检（对齐 team-lead 派单点）

- [x] 63 个文档逐文件分类，表格给出「路径 / 行数 / 主题 / 分类 / 理由」，重点覆盖 admin-web-migration 全部、gearui 系列、research 架构系列、顶层 architecture.md
- [x] B 类逐份信息提取清单，含 W14b 架构决策、W15 三形态 / 回滚 / em 保留、GearUI 甄别、research 通用洞见，并逐条指明提取目标文档
- [x] 清理执行方案：分阶段顺序 + grep 关键词 / 断链入口 + 删除后断链文档
- [x] 「架构相关重点」理解澄清（§5）
- [x] 工作区保护：28 暂存 + voiceflow 4 禁区 + 不 git 操作（§6）
- [x] 事实校准：W14b 已落地 vs AGENTS.md 第 3/183/216/219 行滞后口径（§3）
- [x] 本轮只读、未改任何现有文件、未做 git 操作；唯一写入为本文件
