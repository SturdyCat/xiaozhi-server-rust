/**
 * 连接卡片（纯展示 + session 动作）：token 输入 → 手动连接/断开。
 *
 * 架构 D4：节点测试面板也内嵌本卡片，保持手动连接，不自动建连。
 * 卡片本身不持有 socket/bridge，全部状态与动作来自 `useBenchSession`。
 */

import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { connectionBadgeVariant, connectionLabel } from "./BenchParts";
import type { BenchSession } from "./useBenchSession";

/** 服务器地址与 API 同源推导；token 仅服务端设置 expected_token 时需要。 */
export function BenchConnectCard({ session }: { session: BenchSession }): ReactElement {
  return (
    <Card>
      <CardHeader>
        <CardTitle>连接</CardTitle>
        <CardDescription>
          服务器地址与 API 同源推导；仅当服务端设置 `[server].expected_token` 时需要填写
          token（浏览器 WebSocket 走 `?token=` 查询参数）。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="break-all font-mono text-xs text-muted-foreground">
          服务器：{session.wsUrl ?? "（当前环境无法推导 WS 地址）"}
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="bench-token">token（可选）</Label>
          <Input
            id="bench-token"
            type="password"
            value={session.tokenInput}
            onChange={(event) => session.setTokenInput(event.target.value)}
            placeholder="留空则沿用页面 URL 携带的令牌"
          />
        </div>
        <div className="flex items-center gap-3">
          <Button
            onClick={session.connectToggle}
            disabled={session.connectionState === "connecting"}
            variant={session.connectionState === "connected" ? "destructive" : "default"}
          >
            {session.connectionState === "connecting"
              ? "连接中…"
              : session.connectionState === "connected"
                ? "断开"
                : "连接"}
          </Button>
          <Badge variant={connectionBadgeVariant(session.connectionState)}>
            {connectionLabel(session.connectionState)}
          </Badge>
        </div>
      </CardContent>
    </Card>
  );
}
