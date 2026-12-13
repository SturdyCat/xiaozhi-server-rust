/**
 * 测试台会话 hook —— 全仓**唯一**持有 server WebSocket 与本地音频桥的逻辑单元。
 *
 * 从原 `pages/TestbenchPage.tsx` 逐字迁移：连接/断开、四路 timer、五类测试动作、
 * ASR/TTS 桥接状态机、`lastBenchTab` 会话级记忆、超时文案与错误提示均保持不变。
 * `TestbenchPage` 与节点测试面板共用本 hook；两者路由互斥挂载，绝不同时出现两条
 * `/api/ws`（test_buf 是会话级缓冲，双 WS 会造成缓冲分裂）。
 *
 * 卸载时关闭 socket/bridge 并清空全部 timer，绝不泄漏。
 */

import { useEffect, useRef, useState } from "react";
import { copyText } from "@/lib/clipboard";
import { getTtsVoices, type Voice } from "@/lib/catalogueApi";
import { getConfig } from "@/lib/configApi";
import { resolveLang, sidOf, voiceOptionsOf, type VoiceOption } from "@/lib/voiceCatalog";
import {
  BridgeSocket,
  BRIDGE_UNAVAILABLE_HINT,
  TestbenchSocket,
  buildTestbenchWsUrl,
  probeTestbenchHandshakeDetail,
  resolveTestbenchToken,
  type BridgeFrame,
  type HelloWire,
  type LlmTestWire,
  type NluTestWire,
  type TtsTestParams,
  type TtsTestWire,
} from "@/lib/testbenchApi";
import { formatSeconds } from "./BenchParts";

/** tab id 常量（对齐 TestBenchPage.kt:67-71）。 */
export type BenchTabId = "connect" | "asr" | "tts" | "llm" | "nlu";

/** 五 tab 顺序与文案（迁移时逐字保留）。 */
export const BENCH_TABS: readonly { id: BenchTabId; label: string }[] = [
  { id: "connect", label: "连接" },
  { id: "asr", label: "ASR 识别" },
  { id: "tts", label: "TTS 合成" },
  { id: "llm", label: "LLM 对话" },
  { id: "nlu", label: "NLU 意图" },
];

// tab 选中态的会话级缓存（对齐旧端 benchTabs 按 Pager 缓存：切走再切回不丢选中 tab）。
let lastBenchTab: BenchTabId = "connect";

/** 连接状态（逐字保留原四态）。 */
export type BenchConnectionState = "idle" | "connecting" | "connected" | "error";

/** LLM 结果块（对齐旧端 BenchResultBlock：正文 + 耗时明细 + 复制）。 */
export interface LlmBenchState {
  prompt: string;
  busy: boolean;
  ok: boolean;
  reply: string;
  elapsedMs: number;
  copyHint: string;
}

/** NLU 结果块（对齐旧端 TestBenchState nlu* 字段组）。 */
export interface NluBenchState {
  input: string;
  busy: boolean;
  ok: boolean;
  intent: string;
  confidence: number | null;
  tokenizeMs: number;
  inferMs: number;
  text: string;
  copyHint: string;
}

const LLM_TIMEOUT_MS = 60_000; // TestBenchState.kt:346
const NLU_TIMEOUT_MS = 10_000; // TestBenchState.kt:431
const ASR_TIMEOUT_MS = 30_000; // TestBenchState.kt:247（发送识别 30s 未回恢复）
const TTS_TIMEOUT_MS = 60_000; // TestBenchState.kt:296（60s 未收到 tts stop 恢复；服务端合成链预算 30s）

/** ASR 采集阶段机（对齐旧端 TestBenchState asrPhase 五态）。 */
export type AsrPhase = "idle" | "starting" | "recording" | "recorded" | "recognizing";

/** ASR 结果块（对齐旧端 TestBenchState asr* 字段组）。 */
export interface AsrBenchState {
  phase: AsrPhase;
  /** 录音计秒（wave 事件 200ms 刷新）。 */
  recSeconds: number;
  /** 已录时长（recorded 事件，缓冲长度换算）。 */
  recDuration: number;
  /** 整段波形（64 桶 RMS；recorded 事件填充）。 */
  recWave: number[];
  recProgress: number;
  recPlaying: boolean;
  asrText: string;
  asrElapsedMs: number;
  copyHint: string;
}

const ASR_INITIAL: AsrBenchState = {
  phase: "idle",
  recSeconds: 0,
  recDuration: 0,
  recWave: [],
  recProgress: 0,
  recPlaying: false,
  asrText: "",
  asrElapsedMs: 0,
  copyHint: "",
};

/** TTS 合成模式（由服务端配置 tts.engine 派生；xfyun = 远程，其余按本地呈现）。 */
export type TtsMode = "local" | "remote";

/** 讯飞音色分组（按实测目录 gender 分组；custom = 手填 vcn）。 */
export type RemoteGroup = "female" | "male" | "custom";

/** TTS 结果块（对齐旧端 TestBenchState tts* 字段组；TestbenchPage:188-217 逐字段）。 */
export interface TtsBenchState {
  text: string;
  /** 语速输入（字符串承载输入中间态；发送时 parseFloat 失败回 1.0，对齐旧端 toDoubleOrNull）。 */
  speed: string;
  mode: TtsMode;
  lang: "auto" | "zh" | "en";
  /** 本地（Kokoro）：音色性别筛选 + 音色 id + sid（三者联动，对齐旧端 selectVoice）。 */
  voiceGender: "female" | "male" | "en";
  voiceId: string;
  speaker: number;
  /** 远程（讯飞）：服务商固定 xfyun（服务端 vcn 覆盖仅对讯飞有意义，bench.rs:168-209）。 */
  remoteGroup: RemoteGroup;
  remoteType: string;
  remoteVcn: string;
  remoteCustomVcn: string;
  /** 合成中（发送 → tts stop / error / 超时）。 */
  busy: boolean;
  /** 下行音频流进行中（tts start → tts stop；二进制中转的开关）。 */
  speaking: boolean;
  /** 合成完成且本地缓冲排空（tts_done）——波形与回听就绪。 */
  ready: boolean;
  engine: string;
  /** 服务端合成耗时（ok 帧 text="…ms" 解析）。 */
  elapsedMs: number;
  error: string;
  wave: number[];
  duration: number;
  progress: number;
  playing: boolean;
}

const TTS_INITIAL: TtsBenchState = {
  text: "",
  speed: "1.0",
  mode: "local",
  lang: "auto",
  voiceGender: "female",
  voiceId: "zf_001",
  speaker: 3,
  remoteGroup: "female",
  remoteType: "classic",
  remoteVcn: "",
  remoteCustomVcn: "",
  busy: false,
  speaking: false,
  ready: false,
  engine: "",
  elapsedMs: 0,
  error: "",
  wave: [],
  duration: 0,
  progress: 0,
  playing: false,
};

/** 复制目标（结果块各自持有 copyHint）。 */
export type BenchCopyTarget = "llm" | "nlu" | "asr";

/** hook 暴露给纯展示 Panel 的完整会话 API（原页面状态 + 动作，逐字段迁移）。 */
export interface BenchSession {
  /** 当前 tab（会话级缓存驱动的初值）。 */
  tab: BenchTabId;
  selectTab(value: string): void;
  connectionState: BenchConnectionState;
  statusMsg: string;
  /** 连接卡片的 token 输入（保留原「输入框 → resolveTestbenchToken」流程）。 */
  tokenInput: string;
  setTokenInput(token: string): void;
  llm: LlmBenchState;
  nlu: NluBenchState;
  asr: AsrBenchState;
  tts: TtsBenchState;
  /** 服务端音色目录（TTS tab 首次打开时拉取；null = 未拉取）。 */
  voices: readonly Voice[] | null;
  voiceCatalogueHint: string;
  /** 服务器 WS 地址（用于连接卡片展示）。 */
  wsUrl: string | null;
  connect(token: string): void;
  connectToggle(): void;
  disconnect(): void;
  testLlm(): void;
  testNlu(): void;
  asrButton(): void;
  asrRecognize(): void;
  asrPlayback(): void;
  ttsSynthesize(): void;
  ttsPlayback(): void;
  selectVoiceGender(g: "female" | "male" | "en"): void;
  selectVoice(id: string): void;
  /** 各 Panel 的输入框直写（保持原 React 受控输入行为）。 */
  setLlmPrompt(text: string): void;
  setNluInput(text: string): void;
  setTtsText(text: string): void;
  setTtsSpeed(text: string): void;
  setTtsLang(value: "auto" | "zh" | "en"): void;
  setTtsRemoteGroup(value: "female" | "male" | "custom"): void;
  setTtsRemoteType(value: string): void;
  setTtsRemoteVcn(value: string): void;
  setTtsRemoteCustomVcn(value: string): void;
  /** 复制结果文本并回写对应结果块的 copyHint（三级降级 copyText）。 */
  copyResult(text: string, target: BenchCopyTarget): void;
  /** NLU 详情整段文本（详情面板与复制共用）。 */
  nluResultText(): string;
  /** 按 gender × type 过滤远程音色目录。 */
  remoteGroupVoices(): readonly Voice[];
}

/** 按性别落第一个音色并联动语言（对齐旧端 selectVoice + 性别联动，TestBenchAsrTtsPage.kt:228-232）。 */
function pickVoice(gender: "female" | "male" | "en"): { voiceId: string; speaker: number } {
  const first: VoiceOption | undefined = voiceOptionsOf(gender)[0];
  return { voiceId: first?.id ?? "zf_001", speaker: first?.sid ?? 3 };
}

/** 从配置根/配置段读取子段（JsonObject → 普通对象）。 */
function configSection(
  root: Record<string, unknown> | null,
  key: string,
): Record<string, unknown> | null {
  const value = root?.[key];
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/** 配置段的字符串字段（缺失/非串按 ""）。 */
function configString(section: Record<string, unknown> | null, key: string): string {
  const value = section?.[key];
  return typeof value === "string" ? value : "";
}

/** 配置段的数字字段（缺失/非有限数按 null）。 */
function configNumber(section: Record<string, unknown> | null, key: string): number | null {
  const value = section?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * 测试会话：唯一 WS/桥持有者。
 *
 * 所有状态与 refs 与迁移前逐字段一致；卸载时 close + clearTimeout 全量清理。
 */
export function useBenchSession(): BenchSession {
  const [tab, setTab] = useState<BenchTabId>(lastBenchTab);
  const [connectionState, setConnectionState] = useState<BenchConnectionState>("idle");
  const [tokenInput, setTokenInput] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [llm, setLlm] = useState<LlmBenchState>({
    prompt: "你好，请用一句话介绍你自己",
    busy: false,
    ok: false,
    reply: "",
    elapsedMs: 0,
    copyHint: "",
  });
  const [nlu, setNlu] = useState<NluBenchState>({
    input: "把客厅的灯打开",
    busy: false,
    ok: false,
    intent: "",
    confidence: null,
    tokenizeMs: 0,
    inferMs: 0,
    text: "",
    copyHint: "",
  });
  const [asr, setAsr] = useState<AsrBenchState>(ASR_INITIAL);
  const [tts, setTts] = useState<TtsBenchState>(TTS_INITIAL);
  // 服务端配置快照（TTS tab 打开时拉一次；模式/默认值派生用，不改配置）。
  const [voices, setVoices] = useState<readonly Voice[] | null>(null);
  const [voiceCatalogueHint, setVoiceCatalogueHint] = useState("");

  const socketRef = useRef<TestbenchSocket | null>(null);
  const llmTimerRef = useRef<number | null>(null);
  const nluTimerRef = useRef<number | null>(null);
  // 本地音频桥（按需连接：首次「开始录音」或 TTS 下行时建立，保持复用；断开不自动重连）。
  const bridgeRef = useRef<BridgeSocket | null>(null);
  const asrTimerRef = useRef<number | null>(null);
  const ttsTimerRef = useRef<number | null>(null);
  // 「发送识别」起点时间戳：识别耗时 = 发送 asr_test stop → 收到 stt 的本端往返。
  const asrSentAtRef = useRef<number | null>(null);
  // 下行采样率（server hello audio_params；默认 24k——服务端 [audio].downlink_sample_rate 默认值）。
  const downlinkSrRef = useRef<number>(24_000);
  // 下行音频流开关（tts start → tts stop；二进制中转的闸门）。
  const speakingRef = useRef<boolean>(false);
  // 服务端回报的引擎名（tts_test ok 帧；tts_done 时拼「可回听」文案用）。
  const ttsEngineRef = useRef<string>("");
  // 试听/回放来源（play_state 路由：duration>0 的帧按此分发到 ASR 或 TTS 状态）。
  const playbackSourceRef = useRef<"rec" | "tts" | null>(null);

  // tab 切换写会话级缓存。
  const selectTab = (value: string): void => {
    if (BENCH_TABS.some((item) => item.id === value)) {
      lastBenchTab = value as BenchTabId;
      setTab(lastBenchTab);
    }
  };

  // 卸载时关连接、清超时定时器（不自动重连）。
  useEffect(() => {
    return () => {
      socketRef.current?.close();
      socketRef.current = null;
      bridgeRef.current?.close();
      bridgeRef.current = null;
      for (const timer of [llmTimerRef, nluTimerRef, asrTimerRef, ttsTimerRef]) {
        if (timer.current !== null) {
          window.clearTimeout(timer.current);
        }
      }
    };
  }, []);

  // TTS tab 打开时拉一次服务端配置快照（只读；模式与本地默认值派生，不改配置）。
  // 音色目录一并拉取（GET /api/tts/voices 只读；探测动作本身在「配置管理」页 TTS 段）。
  useEffect(() => {
    if (tab !== "tts" || voices !== null || voiceCatalogueHint !== "") {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const config = await getConfig();
        if (cancelled) {
          return;
        }
        const ttsSection = configSection(config, "tts");
        const engine = configString(ttsSection, "engine");
        const kokoro = configSection(ttsSection, "kokoro");
        const xfyun = configSection(ttsSection, "xfyun");
        const speaker = configNumber(ttsSection, "speaker");
        const lang = configString(kokoro, "lang");
        const vcn = configString(xfyun, "voice");
        setTts((previous) => {
          // 配置 sid ↔ 音色目录联动（voiceId/gender 从 sid 反推；未知 sid 保留默认）。
          let voiceId = previous.voiceId;
          let voiceGender = previous.voiceGender;
          if (speaker !== null) {
            for (const gender of ["female", "male", "en"] as const) {
              const match = voiceOptionsOf(gender).find((option) => option.sid === speaker);
              if (match) {
                voiceId = match.id;
                voiceGender = gender;
                break;
              }
            }
          }
          const langValue = lang === "zh" || lang === "en" ? lang : "auto";
          return {
            ...previous,
            mode: engine === "xfyun" ? "remote" : "local",
            voiceId,
            voiceGender,
            speaker: speaker ?? previous.speaker,
            lang: langValue,
            remoteVcn: vcn !== "" ? vcn : previous.remoteVcn,
          };
        });
      } catch {
        // 配置读取失败：按本地默认呈现，不阻塞测试台（模式可在发送时被服务端纠正）。
      }
      try {
        const result = await getTtsVoices();
        if (cancelled) {
          return;
        }
        setVoices(result.voices);
      } catch {
        if (cancelled) {
          return;
        }
        setVoices([]);
        setVoiceCatalogueHint(
          "音色目录不可用（服务端未启用音色目录能力或尚未探测）；TTS 凭据与音色目录探测在「配置管理」页 TTS 段维护。",
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab, voices, voiceCatalogueHint]);

  /** 本地桥事件帧 → ASR/TTS 状态机推进。 */
  const handleBridgeFrame = (frame: BridgeFrame): void => {
    switch (frame.type) {
      case "started": {
        // 录音真正开始（原生确认，非猜测延时）：发 asr_test start 进入缓冲，计秒开始。
        const sent = socketRef.current?.sendAsrTest("start") ?? false;
        if (!sent) {
          bridgeRef.current?.stopCapture();
          setConnectionState("error");
          setAsr((previous) => ({ ...previous, phase: "idle" }));
          setStatusMsg("请先在「连接」卡片建立连接");
          return;
        }
        setAsr((previous) => ({ ...previous, phase: "recording", recSeconds: 0 }));
        setStatusMsg("录音中…说完点「停止录音」");
        break;
      }
      case "wave":
        // 录音中计秒（200ms 推送）；波形只在停止后整段展示（对齐旧端）。
        setAsr((previous) => ({ ...previous, recSeconds: frame.seconds }));
        break;
      case "recorded":
        setAsr((previous) => ({
          ...previous,
          phase: "recorded",
          recDuration: frame.seconds,
          recWave: frame.buckets,
          recProgress: 0,
          recPlaying: false,
        }));
        setStatusMsg(`已停止（录了 ${formatSeconds(frame.seconds)}），可试听后点「发送识别」`);
        break;
      case "play_state":
        // duration=0 是 TTS 下行直播会话的节流帧（流式时长未知，UI 不消费）；
        // duration>0 是试听/回放进度，按发起来源分发（单播放器语义，对齐旧端）。
        if (frame.duration <= 0) {
          break;
        }
        if (playbackSourceRef.current === "tts") {
          setTts((previous) => ({
            ...previous,
            playing: frame.playing,
            progress: frame.playing && frame.duration > 0 ? frame.position / frame.duration : 0,
          }));
        } else {
          setAsr((previous) => ({
            ...previous,
            recPlaying: frame.playing,
            recProgress: frame.playing && frame.duration > 0 ? frame.position / frame.duration : 0,
          }));
        }
        break;
      case "tts_done":
        // TTS 下行缓冲排空：整段波形 + 时长就绪（对齐旧端 tts stop 回调的
        // 「播放完成，可回听」+ refreshWave，晚一次尾帧冲刷，已登记差异）。
        playbackSourceRef.current = "tts";
        setTts((previous) => ({
          ...previous,
          ready: true,
          wave: frame.buckets,
          duration: frame.seconds,
          progress: 0,
          playing: false,
        }));
        setStatusMsg(`TTS 播放完成，可回听（${ttsEngineRef.current || "未知引擎"}）`);
        break;
      case "error":
        // 权限拒绝/设备不可用：phase 回 idle，Rust 侧锚点文案逐字呈现。
        setAsr((previous) =>
          previous.phase === "recognizing" ? previous : { ...previous, phase: "idle" },
        );
        setStatusMsg(`录音启动失败：${frame.message}`);
        break;
    }
  };

  /**
   * 按需建立本地桥连接（ASR 录音与 TTS 下行共用一条桥连接）；就绪后回调 onReady。
   * 失败（桥未注入 / 连接失败）如实提示并回退调用方的状态。
   */
  const ensureBridge = (onReady: (bridge: BridgeSocket) => void): void => {
    if (bridgeRef.current?.isOpen) {
      onReady(bridgeRef.current);
      return;
    }
    const bridge = new BridgeSocket({
      onOpen: () => {
        if (bridgeRef.current !== null) {
          onReady(bridgeRef.current);
        }
      },
      onClose: (code) => {
        bridgeRef.current = null;
        setAsr((previous) =>
          previous.phase === "starting" || previous.phase === "recording"
            ? { ...previous, phase: "idle", recSeconds: 0 }
            : previous,
        );
        if (speakingRef.current) {
          speakingRef.current = false;
          setTts((previous) => ({ ...previous, speaking: false, busy: false }));
        }
        setStatusMsg(`连接失败: 本地音频桥已断开（close code ${code}）`);
      },
      onFrame: (frame) => handleBridgeFrame(frame),
      onBinary: (data) => {
        // 上行 Opus 帧中转：唯一 server WS 会话（双 /api/ws = test_buf 缓冲分裂，绝对禁止）。
        socketRef.current?.sendBinary(data);
      },
    });
    const opened = bridge.open();
    if (!opened) {
      // 桥未注入：按调用方场景回退（ASR 空闲态 / TTS 取消下行闸门）。
      setAsr((previous) => ({ ...previous, phase: "idle" }));
      speakingRef.current = false;
      setTts((previous) => ({ ...previous, speaking: false }));
      setStatusMsg(`录音启动失败：${BRIDGE_UNAVAILABLE_HINT}`);
      return;
    }
    bridgeRef.current = bridge;
  };

  /** 手动断开：录音中先停本地桥采集、TTS 下行中先停播放（二进制无处可转）。 */
  const disconnect = (): void => {
    if (asr.phase === "recording") {
      bridgeRef.current?.stopCapture();
      setAsr((previous) => ({ ...previous, phase: "idle", recSeconds: 0 }));
    }
    if (speakingRef.current) {
      speakingRef.current = false;
      bridgeRef.current?.stopPlayback();
      setTts((previous) => ({ ...previous, speaking: false, busy: false }));
    }
    socketRef.current?.close();
    socketRef.current = null;
    setConnectionState("idle");
    setStatusMsg("已断开");
  };

  /** 建立连接（token 由连接卡片输入框提供；文案与失败提示逐字保留）。 */
  const connect = (token: string): void => {
    const resolvedToken = resolveTestbenchToken(token);
    const url = buildTestbenchWsUrl(resolvedToken);
    if (url === null) {
      setConnectionState("error");
      setStatusMsg("连接失败: 无法推导 WS 地址（当前环境无窗口）");
      return;
    }
    setConnectionState("connecting");
    setStatusMsg("连接中…");
    const socket = new TestbenchSocket(url, {
      onOpen: () => {
        setConnectionState("connected");
        setStatusMsg("已连接");
      },
      onHandshakeFailure: () => {
        setConnectionState("error");
        setStatusMsg("连接失败: WebSocket 握手失败");
        // dev 模式下握手被 401/503 拦：借 dev guard 的 JSON 原文透出真实原因（见探针注释）。
        void probeTestbenchHandshakeDetail(resolvedToken).then((detail) => {
          if (detail !== null) {
            setStatusMsg(`连接失败: ${detail}`);
          }
        });
      },
      onUnexpectedClose: (code) => {
        setConnectionState("error");
        setStatusMsg(`连接失败: 连接已中断（close code ${code}）`);
        // server WS 断开时若在录音：本地桥立即停采集（二进制无处可转，避免悬挂录音）。
        setAsr((previous) => {
          if (previous.phase === "recording") {
            bridgeRef.current?.stopCapture();
            return { ...previous, phase: "idle", recSeconds: 0 };
          }
          return previous;
        });
        // TTS 下行中：停桥播放会话（音频流已断，残留会话只会静音）。
        if (speakingRef.current) {
          speakingRef.current = false;
          bridgeRef.current?.stopPlayback();
          setTts((previous) => ({ ...previous, speaking: false, busy: false }));
        }
        if (ttsTimerRef.current !== null) {
          window.clearTimeout(ttsTimerRef.current);
          ttsTimerRef.current = null;
        }
      },
      onHello: (hello: HelloWire) => {
        // server hello 携带下行音频参数（gateway/ws/mod.rs:435-446）：
        // 下行采样率由服务端配置决定，解码与 tts_begin 以此为准（缺省按默认 24k）。
        if (hello.audio !== null) {
          downlinkSrRef.current = hello.audio.sampleRate;
        }
      },
      onLlmTestResult: (result: LlmTestWire) => {
        if (llmTimerRef.current !== null) {
          window.clearTimeout(llmTimerRef.current);
          llmTimerRef.current = null;
        }
        const ok = result.state === "ok";
        const elapsedMs = result.elapsedMs ?? 0;
        // state=ok 但正文为空是合法回包（模型只回工具调用等）——单独提示，不冒充成功正文。
        const reply =
          (result.text ?? "").trim() === "" && ok ? "（LLM 返回了空回复）" : (result.text ?? "");
        setLlm((previous) => ({ ...previous, busy: false, ok, reply, elapsedMs }));
        setStatusMsg(ok ? `LLM 正常（服务端耗时 ${elapsedMs}ms）` : `LLM 测试失败：${reply}`);
      },
      onNluTestResult: (result: NluTestWire) => {
        if (nluTimerRef.current !== null) {
          window.clearTimeout(nluTimerRef.current);
          nluTimerRef.current = null;
        }
        if (result.state === "ok") {
          const intent = result.intent ?? "";
          const reason = result.text ?? "";
          setNlu((previous) => ({
            ...previous,
            busy: false,
            ok: true,
            intent,
            confidence: result.confidence,
            tokenizeMs: result.tokenizeMs ?? 0,
            inferMs: result.inferMs ?? 0,
            text: reason,
          }));
          setStatusMsg(
            intent === ""
              ? `未命中意图：${reason}`
              : `命中意图 ${intent}（分词 ${result.tokenizeMs ?? 0}ms / 推理 ${result.inferMs ?? 0}ms）`,
          );
        } else {
          const reason =
            (result.text ?? "").trim() === "" ? "（服务端未返回原因）" : (result.text ?? "");
          setNlu((previous) => ({
            ...previous,
            busy: false,
            ok: false,
            intent: "",
            confidence: null,
            tokenizeMs: 0,
            inferMs: 0,
            text: reason,
          }));
          setStatusMsg(`NLU 测试失败：${reason}`);
        }
      },
      onSttResult: (result) => {
        if (asrTimerRef.current !== null) {
          window.clearTimeout(asrTimerRef.current);
          asrTimerRef.current = null;
        }
        // 识别耗时 = 发送 asr_test stop → 收到 stt 的本端往返（server Stt 帧不带耗时）。
        const elapsed = asrSentAtRef.current === null ? 0 : Date.now() - asrSentAtRef.current;
        asrSentAtRef.current = null;
        setAsr((previous) => ({
          ...previous,
          phase: previous.phase === "recognizing" ? "recorded" : "idle",
          asrText: result.text,
          asrElapsedMs: elapsed,
        }));
        setStatusMsg(elapsed > 0 ? `识别完成（耗时 ${elapsed}ms）` : "识别完成");
      },
      onTtsState: ({ state }: { state: "start" | "stop" }) => {
        if (state === "start") {
          // 下行音频流开始：置 speaking 闸门（二进制中转开）→ 桥就绪后发 tts_begin
          //（下行率取 server hello audio_params；Rust 建解码器 + 输出流等数据）。
          speakingRef.current = true;
          setTts((previous) => ({
            ...previous,
            speaking: true,
            ready: false,
            progress: 0,
            playing: false,
            wave: [],
            duration: 0,
          }));
          ensureBridge((bridge) => {
            bridge.ttsBegin(downlinkSrRef.current);
          });
          return;
        }
        // tts stop：合成收尾（ok 帧已先到，引擎名/耗时已记）；通知 Rust 缓冲排空后回
        // tts_done（波形与「播放完成」文案在那时展示，比旧端 stop 帧晚一次尾帧冲刷）。
        speakingRef.current = false;
        setTts((previous) => ({ ...previous, speaking: false, busy: false }));
        bridgeRef.current?.ttsEnd();
      },
      onTtsTestResult: (result: TtsTestWire) => {
        const engine = result.engine ?? "";
        ttsEngineRef.current = engine;
        if (result.state === "error") {
          // 服务端合成失败（引擎切换失败/凭据错误/网络等，含 30s 预算超时原文）：
          // 错误原文如实呈现（对齐旧端 ttsError / statusMsg）。
          if (ttsTimerRef.current !== null) {
            window.clearTimeout(ttsTimerRef.current);
            ttsTimerRef.current = null;
          }
          speakingRef.current = false;
          bridgeRef.current?.stopPlayback(); // 清掉可能残留的下行会话
          const error = result.text ?? "合成失败";
          setTts((previous) => ({
            ...previous,
            busy: false,
            speaking: false,
            engine,
            error,
          }));
          setStatusMsg(`TTS 失败：${error}`);
          return;
        }
        // ok 帧：只记引擎名与耗时（音频还在流式下发；按钮在 tts stop 解锁，对齐旧端）。
        const elapsedMs = Number.parseInt(result.text ?? "", 10);
        setTts((previous) => ({
          ...previous,
          engine,
          elapsedMs: Number.isFinite(elapsedMs) ? elapsedMs : 0,
          error: "",
        }));
      },
      onBinary: (data: ArrayBuffer) => {
        // 下行 Opus 中转：tts start → tts stop 之间的二进制帧 → 本地桥解码播放。
        // （唯一 server WS 会话；本地桥只走音频数据，双 /api/ws 绝对禁止。）
        if (speakingRef.current) {
          bridgeRef.current?.sendBinary(data);
        }
      },
    });
    socketRef.current = socket;
    socket.open();
  };

  /** 三态连接按钮：未连=连接、连接中=菊花拦截、已连=断开。 */
  const connectToggle = (): void => {
    if (connectionState === "connecting") {
      return;
    }
    if (connectionState === "connected") {
      disconnect();
      return;
    }
    connect(tokenInput);
  };

  /** LLM 测试：前置校验 → 发帧 → 超时兜底（文案逐字）。 */
  const testLlm = (): void => {
    if (llm.busy) {
      return;
    }
    if (connectionState !== "connected") {
      setStatusMsg("请先在「连接」卡片建立连接");
      return;
    }
    if (llm.prompt.trim() === "") {
      setStatusMsg("请输入测试提示词");
      return;
    }
    setLlm((previous) => ({
      ...previous,
      busy: true,
      ok: false,
      reply: "",
      elapsedMs: 0,
      copyHint: "",
    }));
    setStatusMsg("LLM 测试中…");
    const sent = socketRef.current?.sendLlmTest(llm.prompt) ?? false;
    if (!sent) {
      setLlm((previous) => ({ ...previous, busy: false }));
      setConnectionState("error");
      setStatusMsg("请先在「连接」卡片建立连接");
      return;
    }
    llmTimerRef.current = window.setTimeout(() => {
      llmTimerRef.current = null;
      setLlm((previous) => ({ ...previous, busy: false }));
      setStatusMsg("LLM 测试超时：请检查 api_base/api_key 或服务器日志");
    }, LLM_TIMEOUT_MS);
  };

  /** NLU 测试：前置校验 → 发帧 → 超时兜底（文案逐字）。 */
  const testNlu = (): void => {
    if (nlu.busy) {
      return;
    }
    if (connectionState !== "connected") {
      setStatusMsg("请先在「连接」卡片建立连接");
      return;
    }
    if (nlu.input.trim() === "") {
      setStatusMsg("请输入测试文本");
      return;
    }
    setNlu((previous) => ({
      ...previous,
      busy: true,
      ok: false,
      intent: "",
      confidence: null,
      tokenizeMs: 0,
      inferMs: 0,
      text: "",
      copyHint: "",
    }));
    setStatusMsg("NLU 测试中…");
    const sent = socketRef.current?.sendNluTest(nlu.input) ?? false;
    if (!sent) {
      setNlu((previous) => ({ ...previous, busy: false }));
      setConnectionState("error");
      setStatusMsg("请先在「连接」卡片建立连接");
      return;
    }
    nluTimerRef.current = window.setTimeout(() => {
      nluTimerRef.current = null;
      setNlu((previous) => ({ ...previous, busy: false }));
      setStatusMsg("NLU 测试超时：请检查连接或服务器日志");
    }, NLU_TIMEOUT_MS);
  };

  /** 结果整段文本（NLU 详情面板与复制共用，对齐旧端 nluResultText）。 */
  const nluResultText = (): string => {
    if (!nlu.ok) {
      return nlu.text;
    }
    const headLines: string[] = [`意图：${nlu.intent === "" ? "（未命中）" : nlu.intent}`];
    if (nlu.confidence !== null) {
      headLines.push(`置信度：${Math.round(nlu.confidence * 1000) / 1000}`);
    }
    headLines.push(`耗时：分词 ${nlu.tokenizeMs}ms / 推理 ${nlu.inferMs}ms`);
    const head = headLines.join("\n");
    return nlu.text === "" ? head : `${head}\n${nlu.text}`;
  };

  /** 复制（三级降级 copyText；卡片内 hint 反馈，对齐旧端 finishCopy 语义）。 */
  const copyResult = (text: string, target: BenchCopyTarget): void => {
    const trimmed = text.trim();
    const setHint = (hint: string): void => {
      if (target === "llm") {
        setLlm((previous) => ({ ...previous, copyHint: hint }));
      } else if (target === "nlu") {
        setNlu((previous) => ({ ...previous, copyHint: hint }));
      } else {
        setAsr((previous) => ({ ...previous, copyHint: hint }));
      }
    };
    if (trimmed === "") {
      setHint("没有可复制的内容");
      return;
    }
    void copyText(trimmed).then((ok) => {
      setHint(ok ? `已复制 ${trimmed.length} 字` : "复制失败");
    });
  };

  // ====================================================================
  // ASR（W14b-1：本地音频桥 + asr_test 编排；状态机对齐 TestBenchState.kt:182-253）
  // ====================================================================

  /** ASR 主按钮：承载 开始/停止/重新录音 三种动作（starting/recognizing 禁用）。 */
  const asrButton = (): void => {
    if (asr.phase === "starting" || asr.phase === "recording" || asr.phase === "recognizing") {
      if (asr.phase === "recording") {
        bridgeRef.current?.stopCapture(); // recorded 事件推进状态机
      }
      return;
    }
    if (connectionState !== "connected") {
      setStatusMsg("请先在「连接」卡片建立连接");
      return;
    }
    // idle / recorded → 重新开始（recorded 时 Rust 侧 start 会清旧缓冲，对齐旧端 startAsr 复位）。
    setAsr((previous) => ({
      ...ASR_INITIAL,
      phase: "starting",
      recWave: previous.phase === "recorded" ? [] : previous.recWave,
    }));
    setStatusMsg("正在启动录音…");
    if (bridgeRef.current?.isOpen) {
      bridgeRef.current.startCapture();
    } else {
      ensureBridge((bridge) => {
        bridge.startCapture();
      });
    }
  };

  /** 发送识别（仅已录时出现）：asr_test stop → 30s 超时兜底 → stt 回包（见 onSttResult）。 */
  const asrRecognize = (): void => {
    if (asr.phase !== "recorded") {
      return;
    }
    setAsr((previous) => ({ ...previous, phase: "recognizing" }));
    setStatusMsg("识别中…");
    asrSentAtRef.current = Date.now();
    const sent = socketRef.current?.sendAsrTest("stop") ?? false;
    if (!sent) {
      asrSentAtRef.current = null;
      setAsr((previous) => ({ ...previous, phase: "recorded" }));
      setConnectionState("error");
      setStatusMsg("请先在「连接」卡片建立连接");
      return;
    }
    asrTimerRef.current = window.setTimeout(() => {
      asrTimerRef.current = null;
      asrSentAtRef.current = null;
      setAsr((previous) => ({ ...previous, phase: "recorded" }));
      setStatusMsg("识别超时：请检查服务器日志或重试");
    }, ASR_TIMEOUT_MS);
  };

  /** 试听/停止播放（单播放器语义；进度由 play_state 推送驱动）。 */
  const asrPlayback = (): void => {
    if (asr.phase === "recording" || asr.phase === "starting") {
      return;
    }
    if (asr.recPlaying) {
      bridgeRef.current?.stopPlayback();
    } else {
      playbackSourceRef.current = "rec";
      bridgeRef.current?.playRecorded();
    }
  };

  // ====================================================================
  // TTS（W14b-2：tts_test 编排 + 下行中转 + 回放；对齐 TestBenchState.kt:259-304）
  // ====================================================================

  /** 远程模式实际下发的 vcn（custom 组 = 手填；目录组 = 选中发音人）。 */
  const effectiveVcn = (): string => {
    if (tts.mode !== "remote") {
      return "";
    }
    return tts.remoteGroup === "custom" ? tts.remoteCustomVcn : tts.remoteVcn;
  };

  /** 发起合成：前置校验（文案逐字）→ tts_test → 60s 超时兜底。 */
  const ttsSynthesize = (): void => {
    if (tts.busy || tts.speaking) {
      return;
    }
    if (connectionState !== "connected") {
      setStatusMsg("请先在「连接」卡片建立连接");
      return;
    }
    if (tts.text.trim() === "") {
      setStatusMsg("请输入要合成的文字");
      return;
    }
    setTts((previous) => ({
      ...previous,
      busy: true,
      ready: false,
      error: "",
      progress: 0,
      playing: false,
      wave: [],
      duration: 0,
    }));
    setStatusMsg("合成中…");
    // 语速解析失败回 1.0（对齐旧端 toDoubleOrNull ?: 1.0，TestBenchState.kt:272）。
    const speed = Number.parseFloat(tts.speed);
    const baseParams: TtsTestParams = {
      text: tts.text,
      speaker: tts.speaker,
      lang: resolveLang(tts.lang),
      speed: Number.isFinite(speed) && speed > 0 ? speed : 1.0,
    };
    // 远程音色随请求下发（无需先保存配置，对齐旧端 speak 调用点语义）。
    const vcn = effectiveVcn().trim();
    const params: TtsTestParams =
      tts.mode === "remote" && vcn !== "" ? { ...baseParams, vcn } : baseParams;
    const sent = socketRef.current?.sendTtsTest(params) ?? false;
    if (!sent) {
      setTts((previous) => ({ ...previous, busy: false }));
      setConnectionState("error");
      setStatusMsg("请先在「连接」卡片建立连接");
      return;
    }
    ttsTimerRef.current = window.setTimeout(() => {
      ttsTimerRef.current = null;
      speakingRef.current = false;
      bridgeRef.current?.stopPlayback();
      setTts((previous) => ({
        ...previous,
        busy: false,
        speaking: false,
        error: "未收到服务器结果，请查看服务器日志",
      }));
      setStatusMsg("合成超时：未收到服务器结果，请查看服务器日志（可重试）");
    }, TTS_TIMEOUT_MS);
  };

  /** TTS 回放/停止（tts_done 后可用；进度由 play_state 推送驱动）。 */
  const ttsPlayback = (): void => {
    if (!tts.ready || tts.busy) {
      return;
    }
    if (tts.playing) {
      bridgeRef.current?.stopPlayback();
    } else {
      playbackSourceRef.current = "tts";
      bridgeRef.current?.playTts();
    }
  };

  /** 本地音色联动（对齐旧端 selectVoice + 性别联动语言）。 */
  const selectVoiceGender = (gender: "female" | "male" | "en"): void => {
    const picked = pickVoice(gender);
    setTts((previous) => ({
      ...previous,
      voiceGender: gender,
      voiceId: picked.voiceId,
      speaker: picked.speaker,
      lang: gender === "en" ? "en" : "zh",
    }));
  };

  /** 本地音色选择（sid 同步）。 */
  const selectVoice = (id: string): void => {
    const sid = sidOf(id);
    setTts((previous) => ({
      ...previous,
      voiceId: id,
      speaker: sid ?? previous.speaker,
    }));
  };

  /** 远程音色分组切换（custom = 手填；否则按 gender×type 过滤目录）。 */
  const remoteGroupVoices = (): readonly Voice[] => {
    if (voices === null || tts.remoteGroup === "custom") {
      return [];
    }
    return voices.filter(
      (voice) => voice.gender === tts.remoteGroup && voice.type === tts.remoteType,
    );
  };

  return {
    tab,
    selectTab,
    connectionState,
    statusMsg,
    tokenInput,
    setTokenInput,
    llm,
    nlu,
    asr,
    tts,
    voices,
    voiceCatalogueHint,
    wsUrl: buildTestbenchWsUrl(null),
    connect,
    connectToggle,
    disconnect,
    testLlm,
    testNlu,
    asrButton,
    asrRecognize,
    asrPlayback,
    ttsSynthesize,
    ttsPlayback,
    selectVoiceGender,
    selectVoice,
    setLlmPrompt: (text) => setLlm((previous) => ({ ...previous, prompt: text })),
    setNluInput: (text) => setNlu((previous) => ({ ...previous, input: text })),
    setTtsText: (text) => setTts((previous) => ({ ...previous, text })),
    setTtsSpeed: (text) => setTts((previous) => ({ ...previous, speed: text })),
    setTtsLang: (value) => setTts((previous) => ({ ...previous, lang: value })),
    setTtsRemoteGroup: (value) => {
      if (value !== "female" && value !== "male" && value !== "custom") {
        return;
      }
      // 切组回落该组第一个可用音色（无目录时清空 vcn，避免带旧值合成）。
      const group = value;
      const first = (voices ?? []).find(
        (voice) => voice.gender === group && voice.type === tts.remoteType,
      );
      setTts((previous) => ({
        ...previous,
        remoteGroup: group,
        remoteType:
          group === "custom"
            ? previous.remoteType
            : (voices ?? []).some(
                  (voice) => voice.gender === group && voice.type === previous.remoteType,
                )
              ? previous.remoteType
              : ((voices ?? []).find((voice) => voice.gender === group)?.type ??
                previous.remoteType),
        remoteVcn: first?.vcn ?? "",
      }));
    },
    setTtsRemoteType: (value) => {
      const first = (voices ?? []).find(
        (voice) => voice.gender === tts.remoteGroup && voice.type === value,
      );
      setTts((previous) => ({ ...previous, remoteType: value, remoteVcn: first?.vcn ?? "" }));
    },
    setTtsRemoteVcn: (value) => setTts((previous) => ({ ...previous, remoteVcn: value })),
    setTtsRemoteCustomVcn: (value) =>
      setTts((previous) => ({ ...previous, remoteCustomVcn: value })),
    copyResult,
    nluResultText,
    remoteGroupVoices,
  };
}
