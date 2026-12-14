/**
 * 导航描述符单一数据源：侧边栏与路由表共用，避免「能点到但没路由」或
 * 「有路由但入口隐藏」。`tauriOnly` 与现有 Kuikly `NavDescriptor.macOnly` 同构。
 */
export interface NavDescriptor {
  /** 路由相对路径（HashRouter 下对应 /#/{key}）。 */
  readonly key: string;
  readonly label: string;
  readonly description: string;
  /** 仅在 Tauri 桌面环境可见。 */
  readonly tauriOnly: boolean;
}

export const NAV_DESCRIPTORS: readonly NavDescriptor[] = [
  {
    key: "overview",
    label: "总览",
    description: "设备在线状态、会话统计与服务运行概况。",
    tauriOnly: false,
  },
  {
    key: "devices",
    label: "设备管理",
    description: "设备列表、绑定关系、在线状态与固件版本。",
    tauriOnly: false,
  },
  {
    key: "devicehub",
    label: "设备中心",
    description: "EchoMuse 与涂鸦设备的接入、运行面板与扩展工具。",
    tauriOnly: false,
  },
  {
    key: "config",
    label: "配置管理",
    description: "服务端参数与配置热生效档位。",
    tauriOnly: false,
  },
  {
    key: "settings",
    label: "全局配置",
    description:
      "部署级参数：能力总览、预设、AIUI 全链路、服务、Tuya 接入与 OTA；无流程节点，与语音流程共用一份表单。",
    tauriOnly: false,
  },
  {
    key: "echomuse",
    label: "EchoMuse",
    description: "官方 /em/ 页面后续以 iframe 方式接入。",
    tauriOnly: false,
  },
  {
    key: "console",
    label: "控制台",
    description: "实时日志、WebSocket 会话与调试信息。",
    tauriOnly: false,
  },
  {
    key: "files",
    label: "文件管理",
    description: "固件、音频与静态资源的上传和管理。",
    tauriOnly: false,
  },
  {
    key: "plugins",
    label: "插件",
    description: "WASM 插件上传、生命周期管理与动态运行页。",
    tauriOnly: false,
  },
  {
    key: "testbench",
    label: "硬件测试台",
    description:
      "连接服务端测试 LLM 对话与 NLU 意图；录音识别与 TTS 合成待硬件桥接（仅 Tauri 桌面环境）。",
    tauriOnly: true,
  },
];

/** 按运行环境过滤导航项；路由器与侧边栏都必须使用此函数。 */
export function visibleNavDescriptors(tauriEnv: boolean): NavDescriptor[] {
  return NAV_DESCRIPTORS.filter((item) => !item.tauriOnly || tauriEnv);
}

// ============================================================
// 主界面组织：一级导航（参考截图的 5 项分组）+ 二级入口
// ============================================================
//
// 只改变「入口如何分组呈现」，不改变路由、不改页面组件：
// - 5 个一级项对应截图的工作流管理 / 插件管理 / 全局配置 / 日志查看 / 关于；
// - 原 10 个路由全部保留为二级入口，挂在语义最接近的一级项下，功能零丢失；
// - `primaryKeyOf(key)` 由二级 key 反查所属一级，供侧栏高亮与面包屑使用。

/** 一级导航项：一个分组，自身是默认落地路由，并可带若干二级入口。 */
export interface PrimaryNavGroup {
  /** 一级 key（同时用于高亮分组）。 */
  readonly key: string;
  readonly label: string;
  /** 默认落地路由（相对 HashRouter 根，不带前导 /）。 */
  readonly route: string;
  /** 归入本组的二级路由 key（与 NAV_DESCRIPTORS 的 key 一致）。 */
  readonly children: readonly string[];
}

export const PRIMARY_NAV: readonly PrimaryNavGroup[] = [
  // 硬件测试台本质是工作流测试，归入「工作流管理」；Web 下由 tauriOnly 过滤隐藏。
  { key: "workbench", label: "工作流管理", route: "config", children: ["config", "testbench"] },
  { key: "plugins", label: "插件管理", route: "plugins", children: ["plugins"] },
  {
    key: "settings",
    label: "全局配置",
    route: "settings",
    children: ["settings", "devices", "devicehub", "echomuse", "files"],
  },
  { key: "logs", label: "日志查看", route: "console", children: ["console"] },
  // 「关于」复用总览页（版本、服务状态、能力健康、设备与插件概况），不新增路由。
  { key: "about", label: "关于", route: "overview", children: ["overview"] },
];

/** 二级路由 key → 所属一级 key；未登记（如动态插件页）返回 null。 */
const PRIMARY_OF_CHILD = new Map<string, string>(
  PRIMARY_NAV.flatMap((group) => group.children.map((child) => [child, group.key] as const)),
);

/** 由当前路由 key 反查所属一级分组；动态插件页归入「插件管理」。 */
export function primaryKeyOf(routeKey: string): string | null {
  if (PRIMARY_OF_CHILD.has(routeKey)) {
    return PRIMARY_OF_CHILD.get(routeKey) ?? null;
  }
  if (routeKey.startsWith("plugin/")) {
    return "plugins";
  }
  return null;
}
