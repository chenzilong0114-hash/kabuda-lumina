import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { AgentChatSidebar } from './components/AgentChatSidebar';
import { BrandDnaModal } from './components/BrandDnaModal';
import {
  BuiltinBrowserModal,
  useLiveBuiltinBrowser,
} from './components/BuiltinBrowserDock';
import type { StudioViewportHandle } from './components/CanvasWorkspace';
import { DetailPageWorkshop } from './components/DetailPageWorkshop';
import { Director3DModal } from './components/Director3DModal';
import { FlowWaterfallStudio } from './components/FlowWaterfallStudio';
import { KabudaAccountModal } from './components/KabudaAccountModal';
import { McpConnectModal } from './components/McpConnectModal';
import { ProjectAndAssetsModal } from './components/ProjectAndAssetsModal';
import { ProjectsAssetsPage } from './components/ProjectsAssetsPage';
import { SimpleSinglePageStage } from './components/SimpleSinglePageStage';
import { StudioMemoryModal } from './components/StudioMemoryModal';
import { SuiteFilmstrip } from './components/SuiteFilmstrip';
import { SuiteGridBoard } from './components/SuiteGridBoard';
import { ToastHost } from './components/ToastHost';
import { TopBar } from './components/TopBar';
import { UpdateModal } from './components/UpdateModal';
import { useStudioOrchestrator } from './components/useStudioOrchestrator';
import {
  apiClient,
  type McpActivityItem,
  type McpStatusView,
  type OtaUpdaterStatus,
  type WorkspaceAssetItem,
} from './services/apiClient';
import { useStudioStore } from './store/studioStore';

async function fetchImageUrlAsDataUrl(url: string): Promise<string> {
  if (url.startsWith('data:')) return url;
  const res = await fetch(url);
  const blob = await res.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(blob);
  });
}

async function fetchImageUrlAsFile(url: string, filename: string): Promise<File> {
  const res = await fetch(url);
  const blob = await res.blob();
  const safeName = filename.endsWith('.png') || filename.endsWith('.jpg') ? filename : `${filename}.png`;
  return new File([blob], safeName, { type: blob.type || 'image/png' });
}

export const App: React.FC = () => {
  const viewportRef = useRef<StudioViewportHandle | null>(null);
  const orchestrator = useStudioOrchestrator(viewportRef);
  const builtinBrowser = useLiveBuiltinBrowser();

  const canvaViewMode = useStudioStore((s) => s.canvaViewMode);
  const setCanvaViewMode = useStudioStore((s) => s.setCanvaViewMode);
  const suitePages = useStudioStore((s) => s.suitePages);
  const productBrief = useStudioStore((s) => s.productBrief);
  const activePageIndex = useStudioStore((s) => s.activePageIndex);
  const agentChatOpen = useStudioStore((s) => s.agentChatOpen);
  const selectedDetailFontPreset = useStudioStore((s) => s.selectedDetailFontPreset);

  const [globalDragOver, setGlobalDragOver] = useState(false);
  const dragOverWatchdogRef = useRef<number | null>(null);

  const clearGlobalDragOverlay = useCallback(() => {
    if (dragOverWatchdogRef.current !== null) {
      window.clearTimeout(dragOverWatchdogRef.current);
      dragOverWatchdogRef.current = null;
    }
    setGlobalDragOver(false);
  }, []);

  const bumpGlobalDragOverlay = useCallback(() => {
    setGlobalDragOver(true);
    if (dragOverWatchdogRef.current !== null) {
      window.clearTimeout(dragOverWatchdogRef.current);
    }
    // Auto-clear if OS drag leaves the Electron window or drops into a child zone calling stopPropagation()
    dragOverWatchdogRef.current = window.setTimeout(() => {
      dragOverWatchdogRef.current = null;
      setGlobalDragOver(false);
    }, 380);
  }, []);

  useEffect(() => {
    const onCaptureReset = () => clearGlobalDragOverlay();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearGlobalDragOverlay();
    };
    window.addEventListener('drop', onCaptureReset, true);
    window.addEventListener('dragend', onCaptureReset, true);
    window.addEventListener('blur', onCaptureReset);
    window.addEventListener('mousedown', onCaptureReset, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('drop', onCaptureReset, true);
      window.removeEventListener('dragend', onCaptureReset, true);
      window.removeEventListener('blur', onCaptureReset);
      window.removeEventListener('mousedown', onCaptureReset, true);
      window.removeEventListener('keydown', onKeyDown);
      if (dragOverWatchdogRef.current !== null) {
        window.clearTimeout(dragOverWatchdogRef.current);
      }
    };
  }, [clearGlobalDragOverlay]);

  // Persistent Disk Flow Assets + Live MCP Status & Real-Time SSE Bridge
  const [flowAssets, setFlowAssets] = useState<WorkspaceAssetItem[]>([]);
  const [loadingFlowAssets, setLoadingFlowAssets] = useState(true);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [brandDnaDirectEdit, setBrandDnaDirectEdit] = useState(false);
  const [projectsPageSection, setProjectsPageSection] = useState<'projects' | 'assets'>('projects');
  const openProjectsAssetsPage = useCallback(
    (section: 'projects' | 'assets' = 'projects') => {
      setProjectsPageSection(section);
      setCanvaViewMode('projects_assets');
    },
    [setCanvaViewMode],
  );
  const openBrandDnaModal = useCallback(
    (directEdit = false) => {
      setBrandDnaDirectEdit(directEdit);
      orchestrator.setBrandDnaModalOpen(true);
    },
    [orchestrator],
  );
  const [mcpStatus, setMcpStatus] = useState<McpStatusView | null>(null);
  const [mcpActivity, setMcpActivity] = useState<McpActivityItem[]>([]);
  const [loadingMcp, setLoadingMcp] = useState(false);
  const [director3DTarget, setDirector3DTarget] = useState<{
    imageUrl: string;
    title: string;
    fromSingleEditor: boolean;
  } | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [updaterStatus, setUpdaterStatus] = useState<OtaUpdaterStatus | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);

  const handleCheckForUpdates = useCallback(
    async (opts?: { silent?: boolean; autoApplyIfEnabled?: boolean }) => {
      setCheckingUpdate(true);
      try {
        const next = await apiClient.checkForUpdates({
          autoApplyIfEnabled: Boolean(opts?.autoApplyIfEnabled),
        });
        setUpdaterStatus(next);
        if (!opts?.silent) {
          if (next.readyToRestart) {
            orchestrator.pushToast(
              'success',
              `新版本 v${next.pendingVersion} 已热更新就绪`,
              '点击「立即重启应用生效」即可无缝切换',
            );
          } else if (next.updateAvailable && next.remoteManifest) {
            orchestrator.pushToast(
              'info',
              `发现新版本 v${next.remoteManifest.version}`,
              '点击顶部更新按钮即可一键热更新',
            );
          } else if (next.lastError) {
            orchestrator.pushToast('warning', '暂未连上更新服务器', next.lastError);
          } else {
            orchestrator.pushToast('success', '当前已是最新版本');
          }
        } else if (next.readyToRestart) {
          orchestrator.pushToast(
            'success',
            `后台已自动下载新版本 v${next.pendingVersion}`,
            '点击顶部「更新就绪 · 重启」立即生效',
          );
        }
      } catch (err) {
        if (!opts?.silent) {
          orchestrator.pushToast(
            'error',
            '检查更新失败',
            err instanceof Error ? err.message : String(err),
          );
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [orchestrator],
  );

  const handleApplyRemoteUpdate = useCallback(async () => {
    setApplyingUpdate(true);
    const poll = window.setInterval(() => {
      void apiClient
        .getUpdaterStatus()
        .then((s) => setUpdaterStatus(s))
        .catch(() => {});
    }, 350);
    try {
      const next = await apiClient.applyRemoteUpdate();
      setUpdaterStatus(next);
      orchestrator.pushToast(
        'success',
        `新版本 v${next.pendingVersion ?? ''} 热更新完成`,
        '点击「立即重启应用生效」完成切换',
      );
    } catch (err) {
      orchestrator.pushToast(
        'error',
        '热更新失败',
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      window.clearInterval(poll);
      setApplyingUpdate(false);
    }
  }, [orchestrator]);

  const handleRestartForUpdate = useCallback(async () => {
    try {
      const res = await apiClient.restartAppForUpdate();
      orchestrator.pushToast('info', res.message);
    } catch (err) {
      orchestrator.pushToast(
        'error',
        '触发重启失败',
        err instanceof Error ? err.message : String(err),
      );
    }
  }, [orchestrator]);

  const handleToggleAutoUpdate = useCallback(
    async (enabled: boolean) => {
      try {
        const next = await apiClient.updateUpdaterSettings({ autoUpdateEnabled: enabled });
        setUpdaterStatus(next);
        orchestrator.pushToast(
          'success',
          enabled ? '已开启启动自动热更新' : '已切换为手动检查更新',
        );
      } catch {
        orchestrator.pushToast('error', '保存自动更新设置失败');
      }
    },
    [orchestrator],
  );

  useEffect(() => {
    void apiClient
      .getUpdaterStatus()
      .then((s) => setUpdaterStatus(s))
      .catch(() => {});

    // Silent startup check (4s after launch) + periodic 4-hour background check
    const initialTimer = window.setTimeout(() => {
      void handleCheckForUpdates({ silent: true, autoApplyIfEnabled: true });
    }, 4000);
    const periodicTimer = window.setInterval(() => {
      void handleCheckForUpdates({ silent: true, autoApplyIfEnabled: true });
    }, 4 * 60 * 60 * 1000);

    const onMenuOpenUpdater = () => {
      setUpdateModalOpen(true);
      void handleCheckForUpdates({ silent: true, autoApplyIfEnabled: false });
    };
    window.addEventListener('lumina:open-updater', onMenuOpenUpdater);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(periodicTimer);
      window.removeEventListener('lumina:open-updater', onMenuOpenUpdater);
    };
  }, [handleCheckForUpdates]);

  const refreshFlowAssets = useCallback(async () => {
    setLoadingFlowAssets(true);
    try {
      const res = await apiClient.listWorkspaceAssets({ limit: 160 });
      setFlowAssets(res.assets ?? []);
    } catch {
      // ignore initial offline error
    } finally {
      setLoadingFlowAssets(false);
    }
  }, []);

  const refreshMcpStatus = useCallback(async () => {
    setLoadingMcp(true);
    try {
      const status = await apiClient.getMcpStatus();
      setMcpStatus(status);
      setMcpActivity(status.recentActivity ?? []);
    } catch {
      // ignore
    } finally {
      setLoadingMcp(false);
    }
  }, []);

  useEffect(() => {
    void refreshFlowAssets();
    void refreshMcpStatus();

    const es = new EventSource('/api/mcp/events');
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data) as {
          type?: string;
          asset?: WorkspaceAssetItem;
          assetId?: string;
          activity?: McpActivityItem;
        };
        if (msg.type === 'asset_created' && msg.asset) {
          const incoming = msg.asset;
          setFlowAssets((prev) => [incoming, ...prev.filter((a) => a.id !== incoming.id)]);
          if (incoming.source === 'mcp') {
            orchestrator.pushToast(
              'success',
              `MCP 新图已到达 · ${incoming.callerLabel || '外部智能体'}`,
              incoming.title,
            );
            void orchestrator.refreshGatewayStatus(true);
          }
        } else if (msg.type === 'asset_deleted' && msg.assetId) {
          setFlowAssets((prev) => prev.filter((a) => a.id !== msg.assetId));
        } else if (msg.type === 'mcp_activity' && msg.activity) {
          const act = msg.activity;
          setMcpActivity((prev) => [act, ...prev.filter((x) => x.id !== act.id)].slice(0, 50));
        }
      } catch {
        // ignore malformed SSE event
      }
    };
    return () => {
      es.close();
    };
  }, [refreshFlowAssets, refreshMcpStatus]);

  const handleRegenerateMcpToken = useCallback(async () => {
    await apiClient.regenerateMcpToken();
    await refreshMcpStatus();
  }, [refreshMcpStatus]);

  const handleSendFlowAssetToSingleEditor = useCallback(
    async (imageUrl: string, title: string) => {
      try {
        const dataUrl = await fetchImageUrlAsDataUrl(imageUrl);
        await orchestrator.handleSendGeneratedToCanvas(dataUrl, title);
      } catch {
        orchestrator.pushToast('error', '无法加载图片进入精修画布');
      }
    },
    [orchestrator],
  );

  const handleApplyDirector3DToCanvas = useCallback(
    async (imageUrl: string, title: string) => {
      try {
        const dataUrl = await fetchImageUrlAsDataUrl(imageUrl);
        if (director3DTarget?.fromSingleEditor) {
          const store = useStudioStore.getState();
          const curDoc = store.document;
          const pageIdx = store.activePageIndex;
          const baseLayer = curDoc.layers.find((l) => l.type === 'raster');
          const textLayers = curDoc.layers.filter((l) => l.type === 'vector_text');
          store.updateSuitePageAt(pageIdx, (cur) => ({
            ...cur,
            layers: [
              {
                ...(baseLayer ?? {
                  id: `bg_3d_${Date.now().toString(36)}`,
                  name: title,
                  type: 'raster' as const,
                  role: 'background' as const,
                  visible: true,
                  locked: false,
                  opacity: 1,
                  blendMode: 'normal' as const,
                  transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
                }),
                id: `bg_3d_${Date.now().toString(36)}`,
                imageDataUrl: dataUrl,
                originalImageDataUrl: dataUrl,
                naturalWidth: cur.width,
                naturalHeight: cur.height,
                transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
              },
              ...textLayers,
            ],
          }));
          orchestrator.pushToast('success', '已将 3D 导演台成片应用到当前精修画布');
        } else {
          await orchestrator.handleSendGeneratedToCanvas(dataUrl, title);
        }
      } catch {
        orchestrator.pushToast('error', '应用 3D 成片到画布失败');
      }
    },
    [director3DTarget?.fromSingleEditor, orchestrator],
  );

  const handlePromoteFlowAssetToEcommerce = useCallback(
    async (imageUrl: string, title: string) => {
      try {
        const file = await fetchImageUrlAsFile(imageUrl, title);
        setCanvaViewMode('suite_grid');
        await orchestrator.handleAnalyzeUploadedProduct([file]);
      } catch {
        orchestrator.pushToast('error', '转为电商套图失败');
      }
    },
    [orchestrator, setCanvaViewMode],
  );

  const notifyFlow = useCallback(
    (type: 'success' | 'error' | 'info', message: string) => {
      orchestrator.pushToast(type, message);
    },
    [orchestrator],
  );

  // Unified Assets list merging persistent disk assets (Flow / MCP / Suite / Detail) with IndexedDB assets
  const mergedLibraryAssets = useMemo(() => {
    const diskConverted = flowAssets.map((a) => ({
      id: a.id,
      kind: (a.source === 'mcp'
        ? 'mcp_remote'
        : a.kind === 'suite_page'
          ? 'generated_suite'
          : a.kind === 'detail_page'
            ? 'detail_slice'
            : a.kind === 'product_ref'
              ? 'uploaded_product'
              : 'flow_single') as
        | 'flow_single'
        | 'mcp_remote'
        | 'generated_suite'
        | 'detail_slice'
        | 'uploaded_product'
        | 'chat_underlay'
        | 'brand_kv',
      title: a.title,
      imageUrl: a.localUrl,
      projectTitle: a.callerLabel || (a.source === 'mcp' ? 'MCP 远程任务' : '灵感瀑布流'),
      createdAt: a.createdAt,
    }));
    const seen = new Set(diskConverted.map((x) => x.id));
    return [...diskConverted, ...orchestrator.savedAssets.filter((x) => !seen.has(x.id))];
  }, [flowAssets, orchestrator.savedAssets]);

  const handleUnifiedDeleteAsset = useCallback(
    async (assetId: string) => {
      if (assetId.startsWith('ast_')) {
        try {
          await apiClient.deleteWorkspaceAsset(assetId);
          setFlowAssets((prev) => prev.filter((a) => a.id !== assetId));
        } catch {
          orchestrator.pushToast('error', '删除磁盘图片失败');
        }
        return;
      }
      await orchestrator.handleDeleteAsset(assetId);
    },
    [orchestrator],
  );

  const handleUnifiedBatchDeleteAssets = useCallback(
    async (assetIds: string[]) => {
      const diskIds = assetIds.filter((id) => id.startsWith('ast_'));
      const idbIds = assetIds.filter((id) => !id.startsWith('ast_'));
      if (diskIds.length > 0) {
        await Promise.all(diskIds.map((id) => apiClient.deleteWorkspaceAsset(id).catch(() => null)));
        const rm = new Set(diskIds);
        setFlowAssets((prev) => prev.filter((a) => !rm.has(a.id)));
      }
      if (idbIds.length > 0) {
        await orchestrator.handleBatchDeleteAssets(idbIds);
      }
    },
    [orchestrator],
  );

  return (
    <div
      onDragOver={(e) => {
        if (e.defaultPrevented) {
          clearGlobalDragOverlay();
          return;
        }
        if (
          canvaViewMode !== 'flow_waterfall' &&
          canvaViewMode !== 'projects_assets' &&
          e.dataTransfer.types.includes('Files')
        ) {
          e.preventDefault();
          bumpGlobalDragOverlay();
        }
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget || e.currentTarget === e.target) {
          clearGlobalDragOverlay();
        }
      }}
      onDrop={(e) => {
        clearGlobalDragOverlay();
        if (e.defaultPrevented) return;
        if (canvaViewMode === 'flow_waterfall' || canvaViewMode === 'projects_assets') return;
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) {
          e.preventDefault();
          void orchestrator.handleAnalyzeUploadedProduct(files);
        }
      }}
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#f8f9fb] text-[#18181b]"
    >
      {/* Unified Kabuda AI Top Studio Header */}
      <TopBar
        onUploadNewProductFiles={(files) =>
          void orchestrator.handleAnalyzeUploadedProduct(files)
        }
        onCreateNewProject={() => {
          orchestrator.handleCreateNewProject();
          setCanvaViewMode('suite_grid');
        }}
        onOpenProjectsModal={(tab) => openProjectsAssetsPage(tab)}
        projectsCount={orchestrator.savedProjects.length}
        assetsCount={mergedLibraryAssets.length}
        activeBrandDna={orchestrator.activeBrandDna}
        onOpenBrandDnaModal={() => openBrandDnaModal(false)}
        onEditActiveBrandDna={() => openBrandDnaModal(true)}
        onOpenBuiltinBrowser={() => builtinBrowser.setExpandedModalOpen(true)}
        builtinBrowserBusy={builtinBrowser.liveState.busy}
        mcpOnline={mcpStatus?.online ?? true}
        onOpenMcpModal={() => {
          setMcpModalOpen(true);
          void refreshMcpStatus();
        }}
        memoryCount={orchestrator.studioMemory?.entries.length ?? 0}
        onOpenMemoryModal={() => {
          orchestrator.setMemoryModalOpen(true);
          void orchestrator.refreshStudioMemory();
        }}
        hasDetailPage={Boolean(orchestrator.detailPage?.sections?.length || orchestrator.detailPage?.html)}
        detailStreaming={orchestrator.detailStreamState.active}
        onOpenDetailTab={() => orchestrator.handleOpenDetailWorkshop()}
        onExportCurrentPng={() =>
          void orchestrator.handleExportSinglePagePng(activePageIndex)
        }
        onExportAllSuitePngs={(cleanNoText) =>
          void orchestrator.handleExportAllSuitePngs(cleanNoText)
        }
        onRunAllConsistencyChecks={() =>
          void orchestrator.handleRunAllConsistencyChecks()
        }
        onRefreshGateway={() => void orchestrator.refreshGatewayStatus(false)}
        authSession={orchestrator.authSession}
        onOpenAccountModal={() => orchestrator.setAccountModalOpen(true)}
        updaterStatus={updaterStatus}
        onOpenUpdateModal={() => {
          setUpdateModalOpen(true);
          void handleCheckForUpdates({ silent: true, autoApplyIfEnabled: false });
        }}
      />

      {/* Main Visual Stage + Optional Right Conversational Agent */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {canvaViewMode === 'flow_waterfall' ? (
          <FlowWaterfallStudio
            assets={flowAssets}
            loadingAssets={loadingFlowAssets}
            authSession={orchestrator.authSession}
            onRefreshAssets={refreshFlowAssets}
            onAssetsCreated={(created) =>
              setFlowAssets((prev) => {
                const seen = new Set(created.map((c) => c.id));
                return [...created, ...prev.filter((p) => !seen.has(p.id))];
              })
            }
            onAssetDeleted={(assetId) =>
              setFlowAssets((prev) => prev.filter((a) => a.id !== assetId))
            }
            onSendToSingleEditor={(url, title) =>
              void handleSendFlowAssetToSingleEditor(url, title)
            }
            onOpenDirector3D={(url, title) =>
              setDirector3DTarget({ imageUrl: url, title, fromSingleEditor: false })
            }
            onPromoteToEcommerceSuite={(url, title) =>
              void handlePromoteFlowAssetToEcommerce(url, title)
            }
            onSwitchToEcommerceMode={() => setCanvaViewMode('suite_grid')}
            onOpenAccountModal={() => orchestrator.setAccountModalOpen(true)}
            onOpenMcpModal={() => {
              setMcpModalOpen(true);
              void refreshMcpStatus();
            }}
            onNotify={notifyFlow}
            onRefreshBalance={() => void orchestrator.refreshGatewayStatus(true)}
          />
        ) : canvaViewMode === 'suite_grid' ? (
          <SuiteGridBoard
            regeneratingPageIndex={orchestrator.regeneratingPageIndex}
            onUploadProductFiles={(files) =>
              void orchestrator.handleAnalyzeUploadedProduct(files)
            }
            onGenerateFullSuite={() =>
              void orchestrator.handleGenerateFullSuite()
            }
            onGenerateFullSuiteAndDetail={() =>
              void orchestrator.handleGenerateFullSuiteAndDetail()
            }
            onRegenerateSinglePage={(idx, instruction) =>
              void orchestrator.handleRegenerateSinglePage(idx, instruction)
            }
            onRemoveSuitePageAndRole={(idx) =>
              orchestrator.handleRemoveSuitePageAndRole(idx)
            }
            onAddAndShootSingleRole={(role) =>
              void orchestrator.handleAddAndShootSingleRole(role)
            }
            onClearAllSuiteTextOverlays={() =>
              orchestrator.handleClearAllSuiteTextOverlays()
            }
            onAutoFixInconsistency={(idx) =>
              void orchestrator.handleAutoFixInconsistency(idx)
            }
            onOpenSplitResizeForPage={(idx) =>
              void orchestrator.handleStartSplitResize(idx)
            }
            onExportAllSuitePngs={() =>
              void orchestrator.handleExportAllSuitePngs(false)
            }
            onExportSinglePagePng={(idx) =>
              void orchestrator.handleExportSinglePagePng(idx)
            }
            lightingPreset={orchestrator.lightingPreset}
            onChangeLightingPreset={(preset) =>
              orchestrator.handleChangeLightingPreset(preset)
            }
            hasDetailPage={Boolean(orchestrator.detailPage?.sections?.length || orchestrator.detailPage?.html)}
            detailStreaming={orchestrator.detailStreamState.active}
            detailStreamProgress={orchestrator.detailStreamState.progress}
            detailStreamLabel={orchestrator.detailStreamState.stageLabel}
            detailPreviewPhotos={(orchestrator.detailPage?.photos ?? [])
              .map((p) => p.imageUrl)
              .filter((u): u is string => Boolean(u))}
            detailSectionCount={orchestrator.detailPage?.sections?.length ?? 0}
            onGenerateDetailPageNow={() => {
              // Always open Detail Workshop & trigger Reverse Fact-Collection Gate first when no verified specs exist yet (zero fabrication!)
              orchestrator.handleOpenDetailWorkshop();
            }}
            onOpenDetailWorkshop={() => orchestrator.handleOpenDetailWorkshop()}
            authSession={orchestrator.authSession}
            onOpenAccountModal={() => orchestrator.setAccountModalOpen(true)}
            activeBrandDna={orchestrator.activeBrandDna}
            onSelectBrandDna={(dna) => orchestrator.handleSelectBrandDna(dna)}
            onSaveBrandDnaDefaultRoles={(roles) =>
              orchestrator.handleSaveBrandDnaDefaultRoles(roles)
            }
            onOpenBrandDnaModal={() => openBrandDnaModal(false)}
            onEditActiveBrandDna={() => openBrandDnaModal(true)}
            onEditSpecificBrandDna={(dna) => {
              orchestrator.handleSelectBrandDna(dna);
              openBrandDnaModal(true);
            }}
            onCreateDefaultBrandDnaFromCurrentProduct={() =>
              void orchestrator.handleCreateDefaultBrandDnaFromCurrentProduct()
            }
            extractingBrandDna={orchestrator.extractingBrandDna}
            savedProjects={orchestrator.savedProjects}
            savedAssets={mergedLibraryAssets}
            onSwitchProject={(id) => void orchestrator.handleSwitchProject(id)}
            onOpenProjectsModal={(tab) => openProjectsAssetsPage(tab)}
          />
        ) : canvaViewMode === 'projects_assets' ? (
          <ProjectsAssetsPage
            initialSection={projectsPageSection}
            activeProjectId={orchestrator.activeProjectId}
            projects={orchestrator.savedProjects}
            assets={mergedLibraryAssets}
            onSwitchProject={(id) => {
              void orchestrator.handleSwitchProject(id).then(() => {
                setCanvaViewMode('suite_grid');
              });
            }}
            onOpenProjectDetail={(id) => {
              void orchestrator.handleSwitchProject(id).then(() => {
                setCanvaViewMode('detail_html');
              });
            }}
            onCreateNewProject={() => {
              orchestrator.handleCreateNewProject();
              setCanvaViewMode('suite_grid');
            }}
            onDeleteProject={(id) => void orchestrator.handleDeleteProject(id)}
            onRenameProject={(id, title) => orchestrator.handleRenameProject(id, title)}
            onDuplicateProject={(id) => orchestrator.handleDuplicateProject(id)}
            onImportProjectJson={(file) => orchestrator.handleImportProjectJson(file)}
            onImportLocalAssets={(files, kind) => orchestrator.handleImportLocalAssets(files, kind)}
            onUseAssetAsUnderlay={(url) => {
              orchestrator.handleUseGeneratedAsUnderlay(url);
              setCanvaViewMode('suite_grid');
            }}
            onSendAssetToCanvas={(url, title) =>
              void handleSendFlowAssetToSingleEditor(url, title)
            }
            onOpenDirector3D={(url, title) =>
              setDirector3DTarget({ imageUrl: url, title, fromSingleEditor: false })
            }
            onDeleteAsset={(id) => void handleUnifiedDeleteAsset(id)}
            onBatchDeleteAssets={(ids) => handleUnifiedBatchDeleteAssets(ids)}
          />
        ) : canvaViewMode === 'detail_html' ? (
          <DetailPageWorkshop
            onBackToSuiteGrid={() => setCanvaViewMode('suite_grid')}
            productName={productBrief?.productName ?? ''}
            brandDnaName={orchestrator.activeBrandDna?.brandName}
            hasProductBrief={Boolean(productBrief)}
            hasReusableMainPhotos={suitePages.length > 0}
            lightingPreset={orchestrator.lightingPreset}
            onChangeLightingPreset={(preset) =>
              orchestrator.handleChangeLightingPreset(preset)
            }
            fontPreset={orchestrator.detailPage?.fontPreset ?? selectedDetailFontPreset}
            onChangeFontPreset={(preset) =>
              orchestrator.handleChangeDetailFontPreset(preset)
            }
            detailPage={orchestrator.detailPage}
            streamState={orchestrator.detailStreamState}
            selectedTarget={orchestrator.selectedDetailTarget}
            editingSectionId={orchestrator.editingDetailSectionId}
            reshootingSlotKey={orchestrator.reshootingDetailSlotKey}
            exportingMode={orchestrator.exportingDetailMode}
            onSelectTargetForAgent={(target, opts) =>
              orchestrator.handleSelectDetailTarget(target, opts)
            }
            onDirectEditSectionText={(secId, elPath, nextText) =>
              orchestrator.handleDirectEditDetailSectionText(secId, elPath, nextText)
            }
            onQuickSendTargetEdit={(target, inst) =>
              orchestrator.handleQuickSendDetailTargetEdit(target, inst)
            }
            onTriggerAgentIntake={() => void orchestrator.handleTriggerDetailIntake()}
            onStartGenerate={(opts) =>
              orchestrator.handleStartGenerateDetailPage(opts)
            }
            onUpdateHtmlManual={(nextHtml) =>
              orchestrator.handleUpdateDetailHtmlManual(nextHtml)
            }
            onReshootPhotoSlot={(slotKey, inst) =>
              orchestrator.handleReshootDetailPhotoSlot(slotKey, inst)
            }
            onReplacePhotoSlotLocal={(slotKey, file) =>
              orchestrator.handleReplaceDetailPhotoSlotLocal(slotKey, file)
            }
            onExportPng={(mode) => orchestrator.handleExportDetailPng(mode)}
          />
        ) : (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <SimpleSinglePageStage
              editMode={orchestrator.singleEditMode}
              onChangeEditMode={(mode) => orchestrator.setSingleEditMode(mode)}
              splitSession={orchestrator.splitSession}
              onUpdateSplitSession={(patch) =>
                orchestrator.updateSplitSession(patch)
              }
              onStartSplitResize={() => orchestrator.handleStartSplitResize()}
              onConfirmSplitReblend={(note) =>
                orchestrator.handleConfirmSplitReblend(note)
              }
              onApplySplitDirectWithoutAi={() =>
                orchestrator.handleApplySplitDirectWithoutAi()
              }
              onCancelSplitResize={() => orchestrator.handleCancelSplitResize()}
              onConfirmRegionInpaint={(maskCanvas, prompt, options) =>
                orchestrator.handleConfirmRegionInpaint(maskCanvas, prompt, options)
              }
              onRegenerateThisPage={(instruction) =>
                orchestrator.handleRegenerateSinglePage(
                  activePageIndex,
                  instruction,
                )
              }
              onDownloadThisPage={() =>
                orchestrator.handleExportSinglePagePng(activePageIndex)
              }
              onUploadProductFiles={(files) =>
                orchestrator.handleAnalyzeUploadedProduct(files)
              }
              onOpenDirector3D={(url, title) =>
                setDirector3DTarget({ imageUrl: url, title, fromSingleEditor: true })
              }
            />
            <SuiteFilmstrip onFitToScreen={() => {}} />
          </div>
        )}

        {/* Right Zero-Onboarding Conversational Agent (auto-hidden on full-page Projects & Assets hub for maximum gallery width) */}
        {agentChatOpen && canvaViewMode !== 'projects_assets' && (
          <AgentChatSidebar
            activeBrandDnaId={orchestrator.activeBrandDna?.id}
            onApplyExtractedBrandDna={(dna) =>
              orchestrator.handleApplyExtractedBrandDna(dna)
            }
            liveBrowserState={builtinBrowser.liveState}
            miniBrowserVisible={builtinBrowser.miniPreviewVisible}
            onExpandBuiltinBrowser={() =>
              builtinBrowser.setExpandedModalOpen(true)
            }
            onCloseMiniBrowser={() =>
              builtinBrowser.setMiniPreviewVisible(false)
            }
            onUploadProductFile={(fileOrFiles) =>
              void orchestrator.handleAnalyzeUploadedProduct(fileOrFiles)
            }
            onUploadStyleReferenceFile={(file) =>
              void orchestrator.handleUploadStyleReferenceFile(file)
            }
            onClearStyleReference={() => orchestrator.handleClearStyleReference()}
            onSubmitChatAttachments={(items, text) =>
              void orchestrator.handleSubmitChatAttachments(items, text)
            }
            onAbortActiveTask={() => void orchestrator.handleAbortAllActiveTasks(false)}
            onUseGeneratedAsUnderlay={(imageUrl) =>
              orchestrator.handleUseGeneratedAsUnderlay(imageUrl)
            }
            onSendGeneratedToCanvas={(imageUrl, title) =>
              void orchestrator.handleSendGeneratedToCanvas(imageUrl, title)
            }
            onOpenSoulModal={() => orchestrator.setMemoryModalOpen(true)}
            onGenerateFullSuite={() =>
              void orchestrator.handleGenerateFullSuite()
            }
            onGenerateFullSuiteAndDetail={() =>
              void orchestrator.handleGenerateFullSuiteAndDetail()
            }
            onSendChatMessage={(text) =>
              void orchestrator.handleSendAgentChat(text)
            }
            selectedDetailTarget={
              canvaViewMode === 'detail_html' ? orchestrator.selectedDetailTarget : null
            }
            detailComposerFocusSeq={orchestrator.detailComposerFocusSeq}
            onClearSelectedDetailTarget={() =>
              orchestrator.handleSelectDetailTarget(null)
            }
            onUpdateDetailIntakeMessage={(msgId, updater) =>
              orchestrator.handleUpdateDetailIntakeMessage(msgId, updater)
            }
            onUploadDetailIntakeAsset={(msgId, slotKey, file) =>
              orchestrator.handleUploadDetailIntakeAsset(msgId, slotKey, file)
            }
            onSubmitDetailIntake={(msgId, reuseMainPhotos) =>
              orchestrator.handleSubmitDetailIntake(msgId, reuseMainPhotos)
            }
            detailGenerating={orchestrator.detailStreamState.active}
            onOpenMemoryModal={() => {
              orchestrator.setMemoryModalOpen(true);
              void orchestrator.refreshStudioMemory();
            }}
            onCancelHarnessRun={(id) => void orchestrator.handleCancelHarnessRun(id)}
            onResumeHarnessRun={(id, p) => orchestrator.handleResumeHarnessRun(id, p)}
          />
        )}
      </div>

      {/* Persistent Project Files & Media Assets Library Modal */}
      <ProjectAndAssetsModal
        open={orchestrator.projectsModalOpen}
        initialTab={orchestrator.projectsModalTab}
        onClose={() => orchestrator.setProjectsModalOpen(false)}
        activeProjectId={orchestrator.activeProjectId}
        projects={orchestrator.savedProjects}
        assets={mergedLibraryAssets}
        onSwitchProject={(id) => void orchestrator.handleSwitchProject(id)}
        onCreateNewProject={() => {
          orchestrator.handleCreateNewProject();
          setCanvaViewMode('suite_grid');
        }}
        onDeleteProject={(id) => void orchestrator.handleDeleteProject(id)}
        onRenameProject={(id, title) => orchestrator.handleRenameProject(id, title)}
        onDuplicateProject={(id) => orchestrator.handleDuplicateProject(id)}
        onImportProjectJson={(file) => orchestrator.handleImportProjectJson(file)}
        onImportLocalAssets={(files, kind) => orchestrator.handleImportLocalAssets(files, kind)}
        onUseAssetAsUnderlay={(url) =>
          orchestrator.handleUseGeneratedAsUnderlay(url)
        }
        onSendAssetToCanvas={(url, title) =>
          void handleSendFlowAssetToSingleEditor(url, title)
        }
        onDeleteAsset={(id) => void handleUnifiedDeleteAsset(id)}
        onBatchDeleteAssets={(ids) => handleUnifiedBatchDeleteAssets(ids)}
      />

      {/* Kabuda AI Account Login, API Key Binding & Card Recharge Center */}
      <KabudaAccountModal
        open={orchestrator.accountModalOpen}
        onClose={() => orchestrator.setAccountModalOpen(false)}
        session={orchestrator.authSession}
        loading={orchestrator.authLoading}
        onLoginAccount={(p) => orchestrator.handleLoginKabudaAccount(p)}
        onRegisterAccount={(p) => orchestrator.handleRegisterKabudaAccount(p)}
        onBindApiKey={(p) => orchestrator.handleBindKabudaApiKey(p)}
        onRedeemCard={(code) => orchestrator.handleRedeemKabudaCard(code)}
        onLogout={() => orchestrator.handleLogoutKabuda()}
        onRefresh={() => orchestrator.refreshGatewayStatus(false)}
      />

      {/* Persistent Local Art-Director SOUL.md & E-Commerce Studio Memory Modal */}
      <StudioMemoryModal
        open={orchestrator.memoryModalOpen}
        initialTab="soul"
        onClose={() => orchestrator.setMemoryModalOpen(false)}
        memory={orchestrator.studioMemory}
        onAddMemory={(req) => orchestrator.handleAddStudioMemory(req)}
        onTogglePinMemory={(id, pinned) => orchestrator.handleTogglePinStudioMemory(id, pinned)}
        onDeleteMemory={(id) => orchestrator.handleDeleteStudioMemory(id)}
        onSaveStoreProfile={(patch) => orchestrator.handleSaveStoreProfile(patch)}
      />

      {/* Stateless Self-Healing MCP Connect Center (Feishu / OpenClaw / DSH / Codex / Antigravity) */}
      <McpConnectModal
        open={mcpModalOpen}
        onClose={() => setMcpModalOpen(false)}
        status={mcpStatus}
        liveActivity={mcpActivity}
        loading={loadingMcp}
        onRefresh={refreshMcpStatus}
        onRegenerateToken={handleRegenerateMcpToken}
        onNotify={notifyFlow}
      />

      {/* Cross-Platform Interactive Built-In Browser Modal (Windows & macOS) */}
      <BuiltinBrowserModal
        open={builtinBrowser.expandedModalOpen}
        onClose={() => builtinBrowser.setExpandedModalOpen(false)}
        liveState={builtinBrowser.liveState}
        onNavigate={(url) => builtinBrowser.navigateTo(url)}
        onInteract={(payload) => builtinBrowser.sendInteraction(payload)}
        onExtractCurrentPageBrandDna={() =>
          void orchestrator.handleSendAgentChat(
            '拆解我现在浏览器打开的页面风格并生成品牌 DNA',
          )
        }
        onUseCurrentFrameAsUnderlay={(frameUrl) =>
          orchestrator.handleUseGeneratedAsUnderlay(frameUrl)
        }
      />

      {/* Brand DNA KV Profile Extractor & Selector Modal */}
      <BrandDnaModal
        open={orchestrator.brandDnaModalOpen}
        initialEditActive={brandDnaDirectEdit}
        onClose={() => {
          setBrandDnaDirectEdit(false);
          orchestrator.setBrandDnaModalOpen(false);
        }}
        activeBrandDna={orchestrator.activeBrandDna}
        customBrandDnas={orchestrator.customBrandDnas}
        extracting={orchestrator.extractingBrandDna}
        hasProductImages={Boolean(
          (productBrief?.referenceImageUrls?.length ?? 0) > 0 || suitePages.length > 0,
        )}
        onSelectBrandDna={(dna) => orchestrator.handleSelectBrandDna(dna)}
        onSaveBrandDnaProfile={(dna) => orchestrator.handleSaveBrandDnaProfile(dna)}
        onExtractBrandDnaFromFiles={(files, hint) =>
          orchestrator.handleExtractBrandDnaFromFiles(files, hint)
        }
        onCreateDefaultFromCurrentProduct={(hint) =>
          orchestrator.handleCreateDefaultBrandDnaFromCurrentProduct(hint)
        }
        onDeleteCustomBrandDna={(id) =>
          orchestrator.handleDeleteCustomBrandDna(id)
        }
      />

      {/* Unified 3D Director Stage Modal (3D Studio Relighting + 3D Camera Orbit) */}
      <Director3DModal
        open={Boolean(director3DTarget)}
        sourceImageUrl={director3DTarget?.imageUrl ?? ''}
        sourceTitle={director3DTarget?.title}
        productContextZh={productBrief?.visualIdentityAnchor || productBrief?.productName}
        onApplyToCanvas={handleApplyDirector3DToCanvas}
        onAssetCreated={(asset) =>
          setFlowAssets((prev) => [asset, ...prev.filter((a) => a.id !== asset.id)])
        }
        onRefreshBalance={() => void orchestrator.refreshGatewayStatus(true)}
        onNotify={notifyFlow}
        onClose={() => setDirector3DTarget(null)}
      />

      {/* Remote Hot-Update & Auto-Update Modal */}
      <UpdateModal
        open={updateModalOpen}
        onClose={() => setUpdateModalOpen(false)}
        status={updaterStatus}
        checking={checkingUpdate}
        applying={applyingUpdate}
        onCheckNow={() => handleCheckForUpdates({ silent: false, autoApplyIfEnabled: false })}
        onApplyUpdate={handleApplyRemoteUpdate}
        onRestartNow={handleRestartForUpdate}
        onToggleAutoUpdate={handleToggleAutoUpdate}
      />

      {/* Global Window Drag Halo (E-Commerce Mode) */}
      {globalDragOver && !orchestrator.brandDnaModalOpen && canvaViewMode !== 'flow_waterfall' && (
        <div className="pointer-events-none fixed inset-3 z-50 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[#2563eb] bg-white/88 backdrop-blur-xs">
          <Upload className="h-10 w-10 text-[#2563eb]" />
          <div className="mt-3 text-[16px] font-semibold text-[#18181b]">
            松手即可导入商品照片（当前项目已自动保存，支持多图 & HEIC）
          </div>
        </div>
      )}

      <ToastHost
        toasts={orchestrator.toasts}
        onDismiss={orchestrator.dismissToast}
      />
    </div>
  );
};

export default App;
