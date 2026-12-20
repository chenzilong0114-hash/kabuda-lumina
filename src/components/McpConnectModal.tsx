import React, { useMemo, useState } from 'react';
import {
  Activity,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FolderOpen,
  Plug,
  RefreshCw,
  ShieldCheck,
  Terminal,
  X,
  XCircle,
} from 'lucide-react';
import type { McpActivityItem, McpStatusView } from '../services/apiClient';
import { KabudaBrandMark } from './KabudaBrandMark';

interface McpConnectModalProps {
  open: boolean;
  onClose: () => void;
  status: McpStatusView | null;
  liveActivity: McpActivityItem[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onRegenerateToken: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

type ClientTab = 'feishu' | 'codex' | 'antigravity' | 'claude_cursor';

async function copySafe(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const McpConnectModal: React.FC<McpConnectModalProps> = ({
  open,
  onClose,
  status,
  liveActivity,
  loading,
  onRefresh,
  onRegenerateToken,
  onNotify,
}) => {
  const [clientTab, setClientTab] = useState<ClientTab>('feishu');
  const [showFullToken, setShowFullToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);

  const mcpUrl = status?.mcpUrl || 'http://127.0.0.1:8787/mcp';
  const token = status?.token || '<启动后自动生成>';
  const maskedToken = status?.maskedToken || 'kbl_••••••••';
  const stdioPath = status?.stdioScriptPath || '~/kabuda-lumina/scripts/mcp-stdio.mjs';

  const snippets = useMemo(() => {
    const feishuJson = JSON.stringify(
      {
        mcpServers: {
          'kabuda-lumina': {
            transport: 'streamable-http',
            url: mcpUrl,
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        },
      },
      null,
      2,
    );

    const feishuStdioJson = JSON.stringify(
      {
        mcpServers: {
          'kabuda-lumina': {
            command: 'node',
            args: [stdioPath],
          },
        },
      },
      null,
      2,
    );

    const codexToml = `[mcp_servers.kabuda_lumina]
url = "${mcpUrl}"
http_headers = { Authorization = "Bearer ${token}" }

# 如偏好免断连自愈 Stdio 桥接（客户端未开也不报错）：
# [mcp_servers.kabuda_lumina]
# command = "node"
# args = ["${stdioPath}"]`;

    const antigravityJson = JSON.stringify(
      {
        mcpServers: {
          'kabuda-lumina': {
            serverUrl: mcpUrl,
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        },
      },
      null,
      2,
    );

    const claudeCursorJson = JSON.stringify(
      {
        mcpServers: {
          'kabuda-lumina': {
            url: mcpUrl,
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        },
      },
      null,
      2,
    );

    const feishuWorkflowPrompt = `你已接入本机 Kabuda Lumina MCP（生图与资产收集载体）。当收到飞书消息或多维表格生图任务时：
1. 若要生成单张/多张创意图、海报或透明底素材，调用 generate_image（可传 referenceImages 本机路径/URL，并设 returnPublicUrl: true 与 callerLabel: "飞书 / OpenClaw"）。
2. 若要批量做电商主图套图，调用 generate_ecommerce_suite；要做 6 屏详情页切片，调用 generate_detail_page（exportPng: true）。
3. 拿到返回的 localFilePath（本机高清文件）与 publicImageUrl（直链）后，直接回填至飞书群卡片或飞书多维表格附件字段；随时可用 list_assets 按标签批量收集历史作品。`;

    return {
      feishuJson,
      feishuStdioJson,
      codexToml,
      antigravityJson,
      claudeCursorJson,
      feishuWorkflowPrompt,
    };
  }, [mcpUrl, token, stdioPath]);

  if (!open) return null;

  const doCopy = async (id: string, text: string, label: string) => {
    const ok = await copySafe(text);
    if (ok) {
      setCopiedKey(id);
      onNotify('success', `已复制 ${label}`);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } else {
      onNotify('error', '复制失败，请手动选中复制');
    }
  };

  const handleRotate = async () => {
    setRotating(true);
    try {
      await onRegenerateToken();
      onNotify('success', '已轮换 MCP Bearer Token 并同步写入本机运行时文件');
    } finally {
      setRotating(false);
    }
  };

  const displaySnippet =
    clientTab === 'feishu'
      ? snippets.feishuJson
      : clientTab === 'codex'
        ? snippets.codexToml
        : clientTab === 'antigravity'
          ? snippets.antigravityJson
          : snippets.claudeCursorJson;

  const previewSnippet =
    showFullToken || !status?.token
      ? displaySnippet
      : displaySnippet.split(status.token).join(maskedToken);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/50 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-[820px] flex-col overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-[0_28px_90px_rgba(15,23,42,0.25)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e5e7eb] bg-[#f8f9fb] px-6 py-5">
          <div className="flex items-center gap-3.5">
            <KabudaBrandMark size={40} />
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-[17px] font-bold tracking-tight text-[#18181b]">
                  MCP 智能体接入中心
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                  <span className="h-2 w-2 rounded-full bg-[#10b981]" />
                  <span>在线 · 无状态免断连</span>
                </span>
              </div>
              <p className="mt-0.5 text-[13px] text-[#52525b]">
                让飞书 + OpenClaw / DSH / Codex / Antigravity 直接操控本软件出图并自动收集回填
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void onRefresh()}
              className="flex h-9 items-center gap-1.5 rounded-full border border-[#d1d5db] bg-white px-3.5 text-[13px] font-medium text-[#18181b] hover:border-[#2563eb]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>刷新</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#71717a] hover:bg-[#e5e7eb] hover:text-[#18181b]"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
          {/* Endpoint & Token Card */}
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            <div className="rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-4">
              <div className="flex items-center justify-between text-[13px] font-semibold text-[#52525b]">
                <span className="inline-flex items-center gap-1.5">
                  <Plug className="h-4 w-4 text-[#2563eb]" />
                  Streamable HTTP 端点
                </span>
                <button
                  type="button"
                  onClick={() => void doCopy('url', mcpUrl, 'MCP 端点地址')}
                  className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#2563eb] hover:underline"
                >
                  {copiedKey === 'url' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>复制</span>
                </button>
              </div>
              <div className="mt-2 truncate rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-2 font-mono text-[13.5px] font-semibold text-[#18181b]">
                {mcpUrl}
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-[12px] text-[#71717a]">
                <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  落盘目录：{status?.assetsDirectory || '~/.kabuda-lumina/workspace-assets'}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-4">
              <div className="flex items-center justify-between text-[13px] font-semibold text-[#52525b]">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-[#10b981]" />
                  本机 Bearer Token
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowFullToken((v) => !v)}
                    className="text-[#52525b] hover:text-[#18181b]"
                    title={showFullToken ? '隐藏 Token' : '显示 Token'}
                  >
                    {showFullToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void doCopy('token', token, 'MCP Bearer Token')}
                    className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#2563eb] hover:underline"
                  >
                    {copiedKey === 'token' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>复制</span>
                  </button>
                  <button
                    type="button"
                    disabled={rotating}
                    onClick={() => void handleRotate()}
                    className="text-[12.5px] font-medium text-[#71717a] hover:text-red-600"
                  >
                    重置
                  </button>
                </div>
              </div>
              <div className="mt-2 truncate rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-2 font-mono text-[13px] text-[#18181b]">
                {showFullToken ? token : maskedToken}
              </div>
              <div className="mt-2 text-[12px] text-[#71717a]">
                持久化于本机配置，重启客户端不断连；切勿公开截图泄露
              </div>
            </div>
          </div>

          {/* Client Selector & One-Click Copy Config */}
          <div className="rounded-2xl border border-[#e5e7eb] bg-white p-4.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f3f5f8] p-1">
                {(
                  [
                    ['feishu', '飞书 / OpenClaw / DSH'],
                    ['codex', 'Codex'],
                    ['antigravity', 'Antigravity'],
                    ['claude_cursor', 'Claude Code / Cursor'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setClientTab(id)}
                    className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-all ${
                      clientTab === id
                        ? 'bg-[#18181b] text-white shadow-xs'
                        : 'text-[#52525b] hover:text-[#18181b]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => void doCopy(`cfg_${clientTab}`, displaySnippet, 'MCP 配置代码')}
                className="flex h-9 items-center gap-1.5 rounded-full bg-[#2563eb] px-4 text-[13px] font-semibold text-white hover:bg-[#1d4ed8]"
              >
                {copiedKey === `cfg_${clientTab}` ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                <span>一键复制配置</span>
              </button>
            </div>

            <pre className="mt-3 overflow-x-auto rounded-2xl bg-[#121318] p-4 font-mono text-[12.5px] leading-relaxed text-[#e4e4e7]">
              {previewSnippet}
            </pre>

            {clientTab === 'feishu' && (
              <div className="mt-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-[#dbeafe] bg-[#eff6ff]/70 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#1d4ed8]">
                      <Bot className="h-4 w-4" />
                      飞书机器人 / OpenClaw 联动提示词
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void doCopy('feishu_prompt', snippets.feishuWorkflowPrompt, '飞书机器人联动规则')
                      }
                      className="text-[12.5px] font-semibold text-[#2563eb] hover:underline"
                    >
                      {copiedKey === 'feishu_prompt' ? '已复制 ✓' : '复制规则'}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#3f3f46]">
                    粘贴给 OpenClaw / DSH / 飞书 Agent 的系统提示词后，在飞书群发一句“帮我出 4 张极简香水海报并回填表格”，成片会同步出现在本软件瀑布流并自动回填飞书！
                  </p>
                </div>

                <div className="rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#18181b]">
                      <Terminal className="h-4 w-4 text-[#2563eb]" />
                      自愈 Stdio 桥接（可选）
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void doCopy('stdio_cfg', snippets.feishuStdioJson, 'Stdio 自愈桥接配置')
                      }
                      className="text-[12.5px] font-semibold text-[#2563eb] hover:underline"
                    >
                      {copiedKey === 'stdio_cfg' ? '已复制 ✓' : '复制 Stdio'}
                    </button>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#52525b]">
                    支持仅支持 Stdio 的老版客户端；即使 Kabuda Lumina 暂未打开，桥接也会保持待机不报错，打开软件后自动接通。
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* 15 Exposed MCP Tools Summary */}
          <div className="rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-4">
            <div className="text-[13.5px] font-bold text-[#18181b]">
              已开放 15 个 MCP 工具（全自动 Harness 闭环 + 本地电商记忆 + 飞书回填）
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {[
                ['run_autonomous_mission', '⚡ 一句话全自动闭环 + 质检修复'],
                ['get_mission_status', '查询 / 断点续跑任务'],
                ['get_studio_memory', '读取本机店铺记忆'],
                ['save_studio_memory', '写入永久电商规则'],
                ['generate_image', '单/批量出图 + 透明底'],
                ['generate_ecommerce_suite', '5 张电商主图套图'],
                ['generate_detail_page', '6 屏详情页 + 切片导出'],
                ['list_assets', '检索/批量收集资产'],
                ['get_asset', '取本地路径/公网直链'],
              ].map(([name, desc]) => (
                <div
                  key={name}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-3 py-1 text-[12.5px]"
                >
                  <code className="font-mono font-semibold text-[#2563eb]">{name}</code>
                  <span className="text-[#52525b]">· {desc}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Live MCP Activity Feed */}
          <div className="rounded-2xl border border-[#e5e7eb] bg-white p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[14px] font-bold text-[#18181b]">
                <Activity className="h-4 w-4 text-[#2563eb]" />
                <span>实时 MCP 调用记录</span>
              </div>
              <span className="text-[12.5px] text-[#71717a]">
                共 {liveActivity.length} 条记录
              </span>
            </div>

            {liveActivity.length === 0 ? (
              <div className="mt-3 rounded-xl bg-[#f8f9fb] px-4 py-6 text-center text-[13.5px] text-[#71717a]">
                等待外部智能体（飞书 / OpenClaw / DSH / Codex / Antigravity）连接调用…
                连接后每次生图与回填都会在此实时显示
              </div>
            ) : (
              <div className="mt-3 max-h-48 space-y-2 overflow-y-auto">
                {liveActivity.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3.5 py-2.5 text-[13px]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {item.status === 'ok' ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10b981]" />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0 text-red-500" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <code className="font-mono font-semibold text-[#18181b]">
                            {item.toolName}
                          </code>
                          <span className="rounded-full bg-[#eff6ff] px-2 py-0.5 text-[11.5px] font-semibold text-[#2563eb]">
                            {item.callerLabel}
                          </span>
                        </div>
                        <p className="truncate text-[12.5px] text-[#52525b]">{item.summary}</p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[12px] text-[#71717a]">
                      {item.latencySec !== undefined && <div>{item.latencySec}s</div>}
                      {item.costCny !== undefined && item.costCny > 0 && (
                        <div className="text-[#2563eb]">¥{item.costCny.toFixed(2)}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
