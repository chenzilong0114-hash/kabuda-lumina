import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { AgentChatSidebar } from './components/AgentChatSidebar';
import { BrandDnaModal } from './components/BrandDnaModal';
import {
  BuiltinBrowserModal,
  useLiveBuiltinBrowser,
} from './components/BuiltinBrowserDock';
import type { StudioViewportHandle } from './components/CanvasWorkspace';
import { DetailPageWorkshop } from './components/DetailPageWorkshop';
import { KabudaAccountModal } from './components/KabudaAccountModal';
import { ProjectAndAssetsModal } from './components/ProjectAndAssetsModal';
import { SimpleSinglePageStage } from './components/SimpleSinglePageStage';
import { SuiteFilmstrip } from './components/SuiteFilmstrip';
import { SuiteGridBoard } from './components/SuiteGridBoard';
import { ToastHost } from './components/ToastHost';
import { TopBar } from './components/TopBar';
import { useStudioOrchestrator } from './components/useStudioOrchestrator';
import { useStudioStore } from './store/studioStore';

export const App: React.FC = () => {
  const viewportRef = useRef<StudioViewportHandle | null>(null);
  const orchestrator = useStudioOrchestrator(viewportRef);
  const builtinBrowser = useLiveBuiltinBrowser();

  const canvaViewMode = useStudioStore((s) => s.canvaViewMode);
  const suitePages = useStudioStore((s) => s.suitePages);
  const productBrief = useStudioStore((s) => s.productBrief);
  const activePageIndex = useStudioStore((s) => s.activePageIndex);
  const agentChatOpen = useStudioStore((s) => s.agentChatOpen);

  const [globalDragOver, setGlobalDragOver] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setGlobalDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setGlobalDragOver(false);
        }
      }}
      onDrop={(e) => {
        setGlobalDragOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) {
          e.preventDefault();
          void orchestrator.handleAnalyzeUploadedProduct(files);
        }
      }}
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#f5f4f0] text-[#18181b]"
    >
      {/* Minimalist Top Studio Header */}
      <TopBar
        onUploadNewProductFiles={(files) =>
          void orchestrator.handleAnalyzeUploadedProduct(files)
        }
        onCreateNewProject={() => orchestrator.handleCreateNewProject()}
        onOpenProjectsModal={(tab) => orchestrator.openProjectsVaultModal(tab)}
        projectsCount={orchestrator.savedProjects.length}
        assetsCount={orchestrator.savedAssets.length}
        activeBrandDna={orchestrator.activeBrandDna}
        onOpenBrandDnaModal={() => orchestrator.setBrandDnaModalOpen(true)}
        onOpenBuiltinBrowser={() => builtinBrowser.setExpandedModalOpen(true)}
        builtinBrowserBusy={builtinBrowser.liveState.busy}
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
      />

      {/* Pure 2-Column Body: Left Visual Stage + Right Agent */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {canvaViewMode === 'suite_grid' ? (
          <SuiteGridBoard
            regeneratingPageIndex={orchestrator.regeneratingPageIndex}
            onUploadProductFiles={(files) =>
              void orchestrator.handleAnalyzeUploadedProduct(files)
            }
            onGenerateFullSuite={() =>
              void orchestrator.handleGenerateFullSuite()
            }
            onRegenerateSinglePage={(idx, instruction) =>
              void orchestrator.handleRegenerateSinglePage(idx, instruction)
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
            onOpenDetailWorkshop={() => orchestrator.handleOpenDetailWorkshop()}
            authSession={orchestrator.authSession}
            onOpenAccountModal={() => orchestrator.setAccountModalOpen(true)}
            activeBrandDna={orchestrator.activeBrandDna}
            onOpenBrandDnaModal={() => orchestrator.setBrandDnaModalOpen(true)}
            savedProjects={orchestrator.savedProjects}
            savedAssets={orchestrator.savedAssets}
            onSwitchProject={(id) => void orchestrator.handleSwitchProject(id)}
            onOpenProjectsModal={(tab) => orchestrator.openProjectsVaultModal(tab)}
          />
        ) : canvaViewMode === 'detail_html' ? (
          <DetailPageWorkshop
            productName={productBrief?.productName ?? ''}
            brandDnaName={orchestrator.activeBrandDna?.brandName}
            hasProductBrief={Boolean(productBrief)}
            hasReusableMainPhotos={suitePages.length > 0}
            lightingPreset={orchestrator.lightingPreset}
            onChangeLightingPreset={(preset) =>
              orchestrator.handleChangeLightingPreset(preset)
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
            />
            <SuiteFilmstrip onFitToScreen={() => {}} />
          </div>
        )}

        {/* Right Zero-Onboarding Conversational Agent */}
        {agentChatOpen && (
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
            onUseGeneratedAsUnderlay={(imageUrl) =>
              orchestrator.handleUseGeneratedAsUnderlay(imageUrl)
            }
            onSendGeneratedToCanvas={(imageUrl, title) =>
              void orchestrator.handleSendGeneratedToCanvas(imageUrl, title)
            }
            onGenerateFullSuite={() =>
              void orchestrator.handleGenerateFullSuite()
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
        assets={orchestrator.savedAssets}
        onSwitchProject={(id) => void orchestrator.handleSwitchProject(id)}
        onCreateNewProject={() => orchestrator.handleCreateNewProject()}
        onDeleteProject={(id) => void orchestrator.handleDeleteProject(id)}
        onRenameProject={(id, title) => orchestrator.handleRenameProject(id, title)}
        onDuplicateProject={(id) => orchestrator.handleDuplicateProject(id)}
        onImportProjectJson={(file) => orchestrator.handleImportProjectJson(file)}
        onImportLocalAssets={(files, kind) => orchestrator.handleImportLocalAssets(files, kind)}
        onUseAssetAsUnderlay={(url) =>
          orchestrator.handleUseGeneratedAsUnderlay(url)
        }
        onSendAssetToCanvas={(url, title) =>
          void orchestrator.handleSendGeneratedToCanvas(url, title)
        }
        onDeleteAsset={(id) => void orchestrator.handleDeleteAsset(id)}
        onBatchDeleteAssets={(ids) => orchestrator.handleBatchDeleteAssets(ids)}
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
        onClose={() => orchestrator.setBrandDnaModalOpen(false)}
        activeBrandDna={orchestrator.activeBrandDna}
        customBrandDnas={orchestrator.customBrandDnas}
        extracting={orchestrator.extractingBrandDna}
        onSelectBrandDna={(dna) => orchestrator.handleSelectBrandDna(dna)}
        onExtractBrandDnaFromFiles={(files, hint) =>
          orchestrator.handleExtractBrandDnaFromFiles(files, hint)
        }
        onDeleteCustomBrandDna={(id) =>
          orchestrator.handleDeleteCustomBrandDna(id)
        }
      />

      {/* Global Window Drag Halo */}
      {globalDragOver && !orchestrator.brandDnaModalOpen && (
        <div className="pointer-events-none fixed inset-3 z-50 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[#18181b] bg-white/85 backdrop-blur-xs">
          <Upload className="h-9 w-9 text-[#18181b]" />
          <div className="mt-2.5 text-[15px] font-semibold text-[#18181b]">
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
