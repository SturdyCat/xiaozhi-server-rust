import type { ElementType, ReactElement } from "react";
import { useEffect, useState } from "react";
import {
  ChevronRight,
  CircleAlert,
  Info,
  Moon,
  Puzzle,
  Settings2,
  SlidersHorizontal,
  Sun,
  Terminal,
} from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { getApiBaseUrl } from "@/lib/api";
import { PRIMARY_NAV, primaryKeyOf, visibleNavDescriptors } from "@/lib/nav";
import { getPluginsFull, pluginNavPath } from "@/lib/pluginsApi";
import { isTauri } from "@/lib/platform";
import { cn } from "@/lib/utils";

/** 与 index.html 首屏脚本共用的主题持久化键。 */
const THEME_STORAGE_KEY = "admin-web-theme";

/** 一级导航图标；key 与 nav.ts 的 PRIMARY_NAV.key 严格一致。 */
const PRIMARY_ICONS: Record<string, ElementType> = {
  workbench: SlidersHorizontal,
  plugins: Puzzle,
  settings: Settings2,
  logs: Terminal,
  about: Info,
};

/** 动态插件导航项（registration.menu 的 nav.main 行，插件组）。 */
interface PluginNavEntryView {
  /** 路由相对路径（plugin/:pluginId/:entryId）。 */
  key: string;
  label: string;
}

/**
 * 动态侧栏入口：拉一次插件清单，取 Active 插件的 nav.main 菜单行。
 * 静态基线 fail-open：清单不可达 / wasm 键缺失 / 回包异常时返回空数组，
 * 只渲染静态导航，绝不让动态投影污染或清空静态菜单（PluginSlots.kt 语义）。
 */
function usePluginNavEntries(): PluginNavEntryView[] {
  const [entries, setEntries] = useState<PluginNavEntryView[]>([]);
  useEffect(() => {
    let cancelled = false;
    getPluginsFull()
      .then((data) => {
        if (cancelled || data.wasm === null) {
          return;
        }
        // 合并口径与 PluginSlots.mergeNav 一致：按 order 升序（coerceIn(0,999)），
        // 同序号按 pluginId / entryId 稳定排序，落在「插件管理」组。
        const dynamic = data.wasm.navEntries
          .slice()
          .sort(
            (a, b) =>
              a.order - b.order ||
              a.pluginId.localeCompare(b.pluginId) ||
              a.entryId.localeCompare(b.entryId),
          )
          .map((entry) => ({
            key: pluginNavPath(entry),
            label: entry.label,
          }));
        if (!cancelled) {
          setEntries(dynamic);
        }
      })
      .catch(() => {
        // 静态基线 fail-open：清单加载失败不报错、不加动态入口。
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return entries;
}

/** 侧边栏 + 内容区骨架：一级 5 项（截图式组织），二级入口在所属分组激活时展开。 */
export function AppShell(): ReactElement {
  const tauriEnv: boolean = isTauri();
  const items = visibleNavDescriptors(tauriEnv);
  const pluginEntries = usePluginNavEntries();
  const apiBaseUrl: string = getApiBaseUrl();
  const location = useLocation();

  // HashRouter 下 pathname 形如 /config? —— search 独立，pathname 只有路径本身。
  const activeRouteKey: string = location.pathname.replace(/^\//, "");
  const activePrimary: string | null = primaryKeyOf(activeRouteKey);

  // 首屏 .dark 由 index.html 内联脚本写入，这里直接读取，避免切换按钮状态与页面不同步。
  const [dark, setDark] = useState<boolean>(() =>
    document.documentElement.classList.contains("dark"),
  );

  /** 切换主题并持久化；存储不可用时只影响下次打开，不阻断当前切换。 */
  const toggleTheme = (): void => {
    const nextDark: boolean = !dark;
    setDark(nextDark);
    document.documentElement.classList.toggle("dark", nextDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextDark ? "dark" : "light");
    } catch {
      // 隐私模式等场景 localStorage 可能抛错，静默降级为仅本次会话生效。
    }
  };

  const activeGroup = PRIMARY_NAV.find((group) => group.key === activePrimary);

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-sidebar text-sidebar-foreground">
        {/* 品牌区：图标 + 产品名（对齐截图的顶部标识位）。 */}
        <div className="flex h-16 shrink-0 items-center gap-3 px-5">
          <img src="/logo.png" alt="小智" className="size-9 shrink-0 rounded-lg object-cover" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">智能语音管理系统</p>
            <p className="truncate text-xs text-muted-foreground">管理控制台</p>
          </div>
        </div>
        <Separator />

        {/* 一级导航：5 项平铺（与截图一致）；所属分组激活时在其下展开二级入口。 */}
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {PRIMARY_NAV.map((group) => {
            const Icon: ElementType = PRIMARY_ICONS[group.key] ?? CircleAlert;
            const groupActive: boolean = activePrimary === group.key;
            const groupItems = items.filter((item) => group.children.includes(item.key));
            const hasDynamicPlugins: boolean = group.key === "plugins" && pluginEntries.length > 0;
            const expanded: boolean = groupActive && (groupItems.length > 1 || hasDynamicPlugins);

            return (
              <div key={group.key} className="space-y-0.5">
                <NavLink
                  to={`/${group.route}`}
                  aria-current={groupActive ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                    groupActive
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="truncate">{group.label}</span>
                  {expanded ? (
                    <ChevronRight aria-hidden="true" className="ml-auto size-3.5 shrink-0" />
                  ) : null}
                </NavLink>

                {/* 二级入口：只在所属一级激活且多于 1 项时展开，默认态保持 5 项平铺。 */}
                {expanded ? (
                  <div className="ml-6 space-y-0.5 border-l border-border pl-2">
                    {groupItems.map((item) => (
                      <NavLink
                        key={item.key}
                        to={`/${item.key}`}
                        className={({ isActive }) =>
                          cn(
                            "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors",
                            isActive
                              ? "bg-accent font-medium text-accent-foreground"
                              : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                          )
                        }
                      >
                        <span className="truncate">{item.label}</span>
                        {item.tauriOnly ? (
                          <Badge variant="outline" className="ml-auto shrink-0">
                            桌面
                          </Badge>
                        ) : null}
                      </NavLink>
                    ))}
                    {/* 动态插件页归入「插件管理」组。 */}
                    {group.key === "plugins"
                      ? pluginEntries.map((entry) => (
                          <NavLink
                            key={entry.key}
                            to={`/${entry.key}`}
                            className={({ isActive }) =>
                              cn(
                                "flex items-center gap-2 rounded-md px-2 py-1.5 text-xs transition-colors",
                                isActive
                                  ? "bg-accent font-medium text-accent-foreground"
                                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                              )
                            }
                          >
                            <Puzzle aria-hidden="true" className="size-3 shrink-0" />
                            <span className="truncate">{entry.label}</span>
                          </NavLink>
                        ))
                      : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>
        <Separator />

        {/* 底部状态区：运行中 + 版本（对齐截图左下角）。 */}
        <div className="space-y-2 p-4">
          <div className="flex items-center gap-2 text-xs">
            <span aria-hidden="true" className="size-2 rounded-full bg-emerald-500" />
            <span>运行中</span>
            <span className="ml-auto text-muted-foreground">v1.0.0</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">运行环境</span>
            <Badge variant="secondary">{tauriEnv ? "Tauri 桌面端" : "Web 浏览器"}</Badge>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* 顶栏：左标题 + 当前分组，右工具区（API / 主题 / 刷新 / 头像）。 */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border px-6">
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold">小智服务端管理台</h1>
            <p className="truncate text-xs text-muted-foreground">
              {activeGroup ? `${activeGroup.label} · ` : ""}
              React + shadcn/ui + Tauri 2
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Badge variant="outline" className="hidden sm:inline-flex">
              API {apiBaseUrl}
            </Badge>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={dark ? "切换到浅色主题" : "切换到暗色主题"}
              title={dark ? "切换到浅色主题" : "切换到暗色主题"}
              onClick={toggleTheme}
            >
              {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
              刷新
            </Button>
            <div
              aria-label="当前用户"
              title="当前用户"
              className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-medium"
            >
              管
            </div>
          </div>
        </header>

        {/* 内容区：工作流条已收敛到 /config 主界面内部，不再全局悬挂。 */}
        <main className="flex-1 bg-muted/30 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
