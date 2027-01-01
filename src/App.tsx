import React, { useState, useEffect, useCallback, useRef } from 'react';
import { getLayoutDimensions, getPreviewDimensions, PAPER_SPECS } from './domain/layout';
import { calculatePrintCosts, isColorPage } from './domain/pricing';
import { WordCraftEditorTab, WordCraftEditorHandle } from './components/WordCraftEditorTab';
import { EditorFilesSidebar, EditorSidebarAsset } from './components/EditorFilesSidebar';
import { PricingModal } from './components/PricingModal';
import { MobileImportModal } from './components/MobileImportModal';
import { AdvancedSettingsModal } from './components/AdvancedSettingsModal';
import {
  PrintIcon,
  ScanIcon,
  DocIcon,
  ReportIcon,
  PhoneIcon,
  UploadIcon,
  SlidersIcon,
  TagIcon,
  EyeIcon,
  FolderIcon,
  ReceiptIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
  MinusIcon,
  PlusIcon,
  FitIcon,
  VerticalIcon,
  HorizontalIcon,
  CloseIcon,
  SunIcon,
  MoonIcon,
  RotateLeftIcon,
  RotateRightIcon,
  TrashIcon,
  DownloadIcon,
} from './components/Icons';
import uploadFormats from '../upload_formats.json';
import versionManifest from '../version.json';

declare global {
  interface Window {
    electronAPI: {
      getIP: () => Promise<string>;
      getNetworkInfo: () => Promise<{
        hotspotIp: string;
        hasActiveHotspotAdapter: boolean;
        wifiIp: string;
        preferredLocalIp: string;
        port: number;
        uploadPath: string;
        hotspot?: {
          supported: boolean;
          state: string;
          ssid?: string;
          password?: string;
          clients?: number;
          ip?: string;
          error?: string;
        };
      }>;
      getHotspotInfo: () => Promise<any>;
      toggleHotspot: (enable: boolean) => Promise<any>;
      getUploadPath: () => Promise<string>;
      getPrinters: () => Promise<Array<{ name: string; isDefault?: boolean }>>;
      generateQR: (text: string) => Promise<string>;
      analyzeImage: (filePath: string) => Promise<{
        image_path: string;
        esColor: boolean;
        cobertura: number;
        pctColor: number;
        esAltaDensidadBN: boolean;
      }>;
      saveSale: (saleData: any) => Promise<any>;
      getCorte: () => Promise<any>;
      printCorteTicket?: (printerName?: string) => Promise<{ success: boolean; reason?: string }>;
      exportCorteCSV?: () => Promise<{ success: boolean; filePath?: string; canceled?: boolean; error?: string }>;
      selectFiles: () => Promise<string[]>;
      convertOffice: (filePath: string) => Promise<any>;
      openWordCraft: (filePath?: string) => Promise<{ success: boolean; message?: string }>;
      analyzeWordCraftPages?: (pages: Array<{ pageIndex: number; base64Png: string }>) => Promise<Array<{
        pageIndex: number;
        image_path: string;
        esColor: boolean;
        cobertura: number;
        pctColor: number;
        esAltaDensidadBN: boolean;
      }>>;
      copyImageToClipboard?: (filePath: string) => Promise<{ success: boolean; error?: string }>;
      readFileBytes?: (filePath: string, options?: { asPng?: boolean }) => Promise<{ success: boolean; name?: string; base64?: string; error?: string }>;
      printTicket: (saleData: any, printerName?: string) => Promise<any>;
      printDocument: (jobData: any) => Promise<any>;
      getLearningModel: () => Promise<any>;
      savePriceCorrection: (correctionData: any) => Promise<any>;
      resetLearningModel: () => Promise<any>;
      getAppVersion?: () => Promise<{ version: string; productName?: string; [key: string]: any }>;
      getPathForFile: (file: any) => string;
      onFileReceived: (callback: (filePath: string) => void) => () => void;
      onTunnelUrl: (callback: (url: string) => void) => () => void;
      onTunnelInfo: (callback: (info: { url: string; password?: string }) => void) => () => void;
      checkForUpdates?: () => Promise<any>;
      downloadUpdate?: () => Promise<any>;
      quitAndInstall?: () => Promise<any>;
      onUpdateAvailable?: (callback: (info: { version: string; releaseDate?: string; releaseNotes?: string }) => void) => () => void;
      onUpdateProgress?: (callback: (progress: { percent: number; bytesPerSecond?: number; transferred?: number; total?: number }) => void) => () => void;
      onUpdateDownloaded?: (callback: (info: { version: string }) => void) => () => void;
      onUpdateError?: (callback: (err: string) => void) => () => void;
    };
  }
}

interface PageAnalysis {
  path: string;
  pageIndex: number;
  imagePath: string;
  esColor: boolean;
  cobertura: number;
  pctColor?: number;
  esAltaDensidadBN: boolean;
  isDocumentPage: boolean;
  rotation: number;
  quantity: number;
  copiesPerPage: number;
  colorOverride?: 'color' | 'bw' | null;
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tif', 'tiff', 'heic', 'heif', 'avif']);
const EDITABLE_DOC_EXTS = new Set(['docx', 'doc', 'odt', 'rtf', 'txt', 'md', 'html']);
const WORDCRAFT_DOC_PATH = 'wordcraft://Documento_WordCraft.docx';

const App: React.FC = () => {
  // Navigation & Theme
  const [activeTab, setActiveTab] = useState<'scan' | 'editor' | 'history'>('scan');
  const [hasOpenedEditor, setHasOpenedEditor] = useState<boolean>(false);
  const [isEditorFullscreen, setIsEditorFullscreen] = useState<boolean>(false);
  const [isSyncingWordCraft, setIsSyncingWordCraft] = useState<boolean>(false);
  const [wordCraftDirty, setWordCraftDirty] = useState<boolean>(false);
  const wordCraftRef = useRef<WordCraftEditorHandle | null>(null);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => (
    (localStorage.getItem('theme') as 'dark' | 'light') || 'dark'
  ));

  // Figma Modals
  const [showPricingModal, setShowPricingModal] = useState<boolean>(false);
  const [showMobileImportModal, setShowMobileImportModal] = useState<boolean>(false);
  const [showAdvancedModal, setShowAdvancedModal] = useState<boolean>(false);
  const [isDragOverDropzone, setIsDragOverDropzone] = useState<boolean>(false);

  // Business Configuration (Saved in localStorage)
  const [costBase, setCostBase] = useState<number>(() => Number(localStorage.getItem('costBase') || '3'));
  const [costBW, setCostBW] = useState<number>(() => Number(localStorage.getItem('costBW') || '1'));
  const [costBWHigh, setCostBWHigh] = useState<number>(() => Number(localStorage.getItem('costBWHigh') || '2'));
  const [costColor, setCostColor] = useState<number>(() => Number(localStorage.getItem('costColor') || '5'));
  const [pricingMode, setPricingMode] = useState<'fixed' | 'smart'>(
    () => (localStorage.getItem('pricingMode') as 'fixed' | 'smart') || 'smart'
  );
  const [printColorMode, setPrintColorMode] = useState<'auto' | 'color' | 'bw'>(
    () => (localStorage.getItem('printColorMode') as 'auto' | 'color' | 'bw') || 'auto'
  );

  // AI Adaptive Learning Model
  const [learningModel, setLearningModel] = useState({
    tier1_rate: 1.0,
    tier2_rate: 0.8,
    tier3_rate: 0.5,
    tier4_rate: 0.4,
    color_rate: 3.0,
    color_high_rate: 5.0,
    cost_bw_high: 2.0,
    cost_base: 0.0,
    tuning_factor: 1.0,
    total_corrections: 0,
  });

  // Manual Price Correction
  const [correctedTotal, setCorrectedTotal] = useState<number | null>(null);
  const [isEditingPrice, setIsEditingPrice] = useState<boolean>(false);
  const [priceCorrectionInput, setPriceCorrectionInput] = useState<string>('');

  // Auto-updater State
  const [updateStatus, setUpdateStatus] = useState<'idle' | 'available' | 'downloading' | 'downloaded' | 'error'>('idle');
  const [updateVersion, setUpdateVersion] = useState<string>('');
  const [updateChangelog, setUpdateChangelog] = useState<string>('');
  const [updateProgress, setUpdateProgress] = useState<number>(0);
  const [updateSpeed, setUpdateSpeed] = useState<string>('');
  const [updateDismissed, setUpdateDismissed] = useState<boolean>(false);

  // Mobile Transfer State
  const [connectionMode, setConnectionMode] = useState<'hotspot' | 'wifi' | 'internet'>('hotspot');
  const [hotspotInfo, setHotspotInfo] = useState<{
    supported: boolean;
    state: string;
    ssid?: string;
    password?: string;
    clients?: number;
    ip?: string;
  } | null>(null);
  const [isTogglingHotspot, setIsTogglingHotspot] = useState<boolean>(false);
  const [wifiIp, setWifiIp] = useState<string>('');
  const [hotspotIp, setHotspotIp] = useState<string>('192.168.137.1');
  const [uploadRoute, setUploadRoute] = useState<string>('/upload');

  const [wifiConnectQr, setWifiConnectQr] = useState<string>('');
  const [hotspotUploadQr, setHotspotUploadQr] = useState<string>('');
  const [wifiUploadQr, setWifiUploadQr] = useState<string>('');
  const [tunnelUploadQr, setTunnelUploadQr] = useState<string>('');
  const [publicUploadUrl, setPublicUploadUrl] = useState<string>('');
  const [tunnelPassword, setTunnelPassword] = useState<string>('');

  // Big QR & Toast
  const [showBigQrModal, setShowBigQrModal] = useState<boolean>(false);
  const [bigQrData, setBigQrData] = useState<{
    title: string;
    subtitle: string;
    qr?: string;
    helpText?: string;
    tipText?: string;
    isDual?: boolean;
    dualQrs?: {
      qr1: string;
      title1: string;
      subtitle1: string;
      qr2: string;
      title2: string;
      subtitle2: string;
    };
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);

  const showToast = useCallback((text: string, type: 'error' | 'success' | 'info' = 'info') => {
    setToastMessage({ text, type });
    window.setTimeout(() => {
      setToastMessage((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }, []);

  // Files & Analysis
  const [files, setFiles] = useState<string[]>([]);
  const [analysisResults, setAnalysisResults] = useState<PageAnalysis[]>([]);
  const [selectedPage, setSelectedPage] = useState<PageAnalysis | null>(null);

  // Print Job Params
  const [printers, setPrinters] = useState<Array<{ name: string; isDefault?: boolean }>>([]);
  const [selectedPrinter, setSelectedPrinter] = useState<string>('');
  const [isLoadingPrinters, setIsLoadingPrinters] = useState<boolean>(true);
  const [paperSize, setPaperSize] = useState<string>('Carta');
  const [copies, setCopies] = useState<number>(1);
  const [imageLayout, setImageLayout] = useState<number>(1);
  const [fitOption, setFitOption] = useState<'fit' | 'fill'>('fit');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<string>('');
  const [previewPage, setPreviewPage] = useState<number>(1);
  const [previewZoom, setPreviewZoom] = useState<number>(1);

  // Daily Summary (Corte Diario)
  const [corteSummary, setCorteSummary] = useState<any>({ total_tinta: 0, total_general: 0, num_ventas: 0 });
  const [corteSales, setCorteSales] = useState<any[]>([]);

  // Ticket Modal State
  const [showTicketModal, setShowTicketModal] = useState<boolean>(false);
  const [activeTicketData, setActiveTicketData] = useState<any | null>(null);
  const [ticketQr, setTicketQr] = useState<string>('');

  const openEditorTab = useCallback(() => {
    setHasOpenedEditor(true);
    setActiveTab('editor');
  }, []);

  // Persist Settings
  useEffect(() => {
    localStorage.setItem('costBase', costBase.toString());
    localStorage.setItem('costBW', costBW.toString());
    localStorage.setItem('costBWHigh', costBWHigh.toString());
    localStorage.setItem('costColor', costColor.toString());
    localStorage.setItem('pricingMode', pricingMode);
  }, [costBase, costBW, costBWHigh, costColor, pricingMode]);

  useEffect(() => {
    localStorage.setItem('printColorMode', printColorMode);
  }, [printColorMode]);

  useEffect(() => {
    localStorage.setItem('theme', theme);
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Load AI learning model
  useEffect(() => {
    const loadLearningModel = async () => {
      try {
        if (window.electronAPI && typeof window.electronAPI.getLearningModel === 'function') {
          const model = await window.electronAPI.getLearningModel();
          if (model && Object.keys(model).length > 0) {
            setLearningModel((prev) => ({ ...prev, ...model }));
          }
        }
      } catch (e) {
        console.warn('Error al cargar modelo de aprendizaje:', e);
      }
    };
    loadLearningModel();
  }, []);

  const refreshAllQrs = async (netInfo?: any, currentHotspot?: any) => {
    try {
      const up = netInfo?.uploadPath || uploadRoute || '/upload';
      const hIp = netInfo?.hotspotIp || hotspotIp || '192.168.137.1';
      const wIp = netInfo?.wifiIp || wifiIp;
      const hs = currentHotspot || hotspotInfo;

      const hsUrl = `http://${hIp}:3500${up}`;
      const hsUpload = await window.electronAPI.generateQR(hsUrl);
      setHotspotUploadQr(hsUpload);

      if (hs?.ssid && hs?.password) {
        const escapeWifiVal = (v: string) => (v || '').replace(/([\\;,:"])/g, '\\$1');
        const wifiStr = `WIFI:S:${escapeWifiVal(hs.ssid)};T:WPA;P:${escapeWifiVal(hs.password)};;`;
        const wifiQr = await window.electronAPI.generateQR(wifiStr);
        setWifiConnectQr(wifiQr);
      }

      if (wIp && wIp !== 'localhost') {
        const wifiUrl = `http://${wIp}:3500${up}`;
        const wUpload = await window.electronAPI.generateQR(wifiUrl);
        setWifiUploadQr(wUpload);
      }
    } catch (e) {
      console.error('Error generating QRs:', e);
    }
  };

  const openDualBigQrModal = () => {
    setBigQrData({
      title: 'Conexión Directa Móvil (Sin Wi-Fi Externo)',
      subtitle: 'Sigue estos 2 sencillos pasos con la cámara de tu celular para transferir tus archivos:',
      isDual: true,
      dualQrs: {
        qr1: wifiConnectQr,
        title1: '1. Conectar al Wi-Fi de la PC',
        subtitle1: hotspotInfo?.password
          ? `Red: ${hotspotInfo.ssid || 'PrintStudio'} · Clave: ${hotspotInfo.password}`
          : `Red: ${hotspotInfo?.ssid || 'PrintStudio'}`,
        qr2: hotspotUploadQr,
        title2: '2. Subir Archivos a la PC',
        subtitle2: `Enlace directo: http://${hotspotIp}:3500${uploadRoute}`,
      },
      tipText: 'Si tu celular pregunta "¿Mantener conexión sin internet?", selecciona SÍ. Si tienes datos móviles (4G/5G) activos y el paso 2 no abre, desactívalos temporalmente.',
    });
    setShowBigQrModal(true);
  };

  const handleToggleHotspot = async () => {
    setIsTogglingHotspot(true);
    try {
      const shouldEnable = hotspotInfo?.state !== 'On';
      const result = await window.electronAPI.toggleHotspot(shouldEnable);
      if (result) {
        setHotspotInfo(result);
        if (result.ip) setHotspotIp(result.ip);
        await refreshAllQrs({ hotspotIp: result.ip || hotspotIp, wifiIp, uploadPath: uploadRoute }, result);

        const reachedExpected = shouldEnable ? result.state === 'On' : result.state === 'Off';
        if (result.success && reachedExpected) {
          showToast(
            shouldEnable ? 'Zona móvil de la PC activada con éxito.' : 'Zona móvil desactivada.',
            'success'
          );
        } else {
          showToast(
            result.error || 'No se pudo cambiar el estado de la zona móvil. Verifica que el Wi-Fi esté encendido.',
            'error'
          );
        }
      }
    } catch (e: any) {
      showToast('Error al cambiar estado de zona móvil: ' + (e.message || e), 'error');
    } finally {
      setIsTogglingHotspot(false);
    }
  };

  const playFileReceivedChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(523.25, now);
      gain1.gain.setValueAtTime(0.07, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.15);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(659.25, now + 0.1);
      gain2.gain.setValueAtTime(0.07, now + 0.1);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.1);
      osc2.stop(now + 0.28);
    } catch {}
  };

  // Hotspot live status polling
  useEffect(() => {
    if (connectionMode !== 'hotspot') return;
    let isMounted = true;
    const checkHotspot = async () => {
      try {
        const info = await window.electronAPI.getHotspotInfo();
        if (isMounted && info && info.supported) {
          setHotspotInfo((prev) => {
            if (!prev || prev.state !== info.state || prev.clients !== info.clients || prev.ssid !== info.ssid) {
              return info;
            }
            return prev;
          });
        }
      } catch {}
    };
    checkHotspot();
    const interval = setInterval(checkHotspot, 6000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [connectionMode]);

  const fetchCorteDiario = async () => {
    try {
      const data = await window.electronAPI.getCorte();
      if (data) {
        setCorteSummary({
          total_tinta: data.resumen?.total_tinta || 0,
          total_general: data.resumen?.total_general || 0,
          num_ventas: data.resumen?.num_ventas || 0,
        });
        setCorteSales(data.ventas || []);
      }
    } catch (e) {
      console.error('Error fetching corte:', e);
    }
  };

  const analyzeFile = async (filePath: string) => {
    const fileName = filePath.split(/[\\/]/).pop() || 'Archivo';
    const ext = filePath.split('.').pop()?.toLowerCase() || '';

    const validDocExts = uploadFormats.documents;
    const validImgExts = uploadFormats.images;

    if (!validDocExts.includes(ext) && !validImgExts.includes(ext)) {
      showToast(`No se puede agregar ${fileName}: formato no compatible.`, 'error');
      return;
    }

    setIsAnalyzing(true);
    setAnalysisProgress(`Analizando ${fileName}...`);

    try {
      const isDoc = validDocExts.includes(ext);

      if (isDoc) {
        const response = await window.electronAPI.convertOffice(filePath);
        if (response.status === 'success') {
          const newPages: PageAnalysis[] = response.pages.map((p: any, idx: number) => ({
            path: filePath,
            pageIndex: idx,
            imagePath: p.image_path,
            esColor: p.esColor,
            cobertura: p.cobertura,
            pctColor: p.pctColor,
            esAltaDensidadBN: p.esAltaDensidadBN,
            isDocumentPage: true,
            rotation: 0,
            quantity: 1,
            copiesPerPage: 1,
          }));

          setAnalysisResults((prev) => {
            const updated = [...prev, ...newPages];
            if (updated.length > 0 && !selectedPage) {
              setSelectedPage(updated[0]);
            }
            return updated;
          });
        } else {
          showToast(`No se pudo procesar ${fileName}: ${response.message || 'Error de conversión'}`, 'error');
        }
      } else {
        const result = await window.electronAPI.analyzeImage(filePath);
        const newPage: PageAnalysis = {
          path: filePath,
          pageIndex: 0,
          imagePath: result.image_path,
          esColor: result.esColor,
          cobertura: result.cobertura,
          pctColor: result.pctColor,
          esAltaDensidadBN: result.esAltaDensidadBN,
          isDocumentPage: false,
          rotation: 0,
          quantity: 1,
          copiesPerPage: 1,
        };

        setAnalysisResults((prev) => {
          const updated = [...prev, newPage];
          if (!selectedPage) {
            setSelectedPage(newPage);
          }
          return updated;
        });
      }
    } catch (err: any) {
      showToast(`Error al procesar ${fileName}: ${err?.message || err}`, 'error');
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress('');
    }
  };

  // Mount Setup
  useEffect(() => {
    const setupApp = async () => {
      try {
        const netInfo = await window.electronAPI.getNetworkInfo();
        if (netInfo) {
          setWifiIp(netInfo.wifiIp || '');
          setHotspotIp(netInfo.hotspotIp || '192.168.137.1');
          setUploadRoute(netInfo.uploadPath || '/upload');
          if (netInfo.hotspot) {
            setHotspotInfo(netInfo.hotspot);
          }
          await refreshAllQrs(netInfo, netInfo.hotspot);
        }
      } catch (err) {
        console.error('Error setting up mobile import server QR:', err);
      }

      try {
        setIsLoadingPrinters(true);
        let list = await window.electronAPI.getPrinters();
        if (!Array.isArray(list) || list.length === 0) {
          await new Promise((r) => setTimeout(r, 700));
          list = await window.electronAPI.getPrinters();
        }
        if (Array.isArray(list) && list.length > 0) {
          setPrinters(list);
          const defaultP = list.find((p: any) => p.isDefault) || list[0];
          if (defaultP) setSelectedPrinter(defaultP.name);
        }
      } catch (pErr) {
        console.error('Error loading system printers:', pErr);
      } finally {
        setIsLoadingPrinters(false);
      }

      fetchCorteDiario();
    };

    setupApp();

    const cleanups: Array<(() => void) | undefined> = [];
    let receivedBatchCount = 0;
    let batchToastTimer: any = null;

    cleanups.push(
      window.electronAPI.onFileReceived((filePath) => {
        setFiles((prev) => (prev.includes(filePath) ? prev : [...prev, filePath]));
        receivedBatchCount++;
        playFileReceivedChime();
        if (batchToastTimer) clearTimeout(batchToastTimer);
        batchToastTimer = setTimeout(() => {
          const count = receivedBatchCount;
          receivedBatchCount = 0;
          showToast(
            count === 1
              ? 'Nuevo archivo recibido desde el celular.'
              : `Se recibieron ${count} archivos desde el celular.`,
            'success'
          );
        }, 450);
        void analyzeFile(filePath);
      })
    );

    cleanups.push(
      window.electronAPI.onTunnelInfo((info: { url: string; password?: string }) => {
        setPublicUploadUrl(info.url);
        if (info.password) setTunnelPassword(info.password);
        window.electronAPI
          .generateQR(info.url)
          .then((qr) => setTunnelUploadQr(qr))
          .catch((e) => console.error('QR gen failed for tunnel URL', e));
      })
    );

    cleanups.push(
      window.electronAPI.onTunnelUrl((url: string) => {
        setPublicUploadUrl(url);
        window.electronAPI
          .generateQR(url)
          .then((qr) => setTunnelUploadQr(qr))
          .catch((e) => console.error('QR gen failed for tunnel URL', e));
      })
    );

    if (window.electronAPI?.onUpdateAvailable) {
      cleanups.push(
        window.electronAPI.onUpdateAvailable((info) => {
          setUpdateVersion(info.version || '');
          setUpdateChangelog(info.releaseNotes || '');
          setUpdateStatus('available');
          setUpdateDismissed(false);
        })
      );
    }

    if (window.electronAPI?.onUpdateProgress) {
      cleanups.push(
        window.electronAPI.onUpdateProgress((progress) => {
          setUpdateStatus('downloading');
          setUpdateProgress(Math.round(progress.percent || 0));
          if (progress.bytesPerSecond) {
            const speedMB = (progress.bytesPerSecond / (1024 * 1024)).toFixed(1);
            setUpdateSpeed(`${speedMB} MB/s`);
          }
        })
      );
    }

    if (window.electronAPI?.onUpdateDownloaded) {
      cleanups.push(
        window.electronAPI.onUpdateDownloaded((info) => {
          setUpdateVersion(info.version || '');
          setUpdateStatus('downloaded');
          setUpdateProgress(100);
        })
      );
    }

    if (window.electronAPI?.onUpdateError) {
      cleanups.push(
        window.electronAPI.onUpdateError((err) => {
          console.warn('Auto-updater background check info:', err);
        })
      );
    }

    return () => {
      cleanups.forEach((cleanup) => {
        try {
          if (typeof cleanup === 'function') cleanup();
        } catch {}
      });
    };
  }, []);

  // Updater Handlers
  const handleDownloadUpdate = async () => {
    setUpdateStatus('downloading');
    try {
      if (window.electronAPI?.downloadUpdate) {
        await window.electronAPI.downloadUpdate();
      }
    } catch (e) {
      console.error('Error starting update download:', e);
      setUpdateStatus('error');
    }
  };

  const handleQuitAndInstall = () => {
    if (window.electronAPI?.quitAndInstall) {
      window.electronAPI.quitAndInstall();
    }
  };

  // Preview & Transform Helpers
  const getPrintItemsForPreview = () => {
    const items: { imagePath: string; rotation: number; name: string; originalPage: PageAnalysis }[] = [];
    analysisResults.forEach((analysis) => {
      const quantity = Math.max(1, analysis.quantity || 1);
      for (let i = 0; i < quantity; i++) {
        items.push({
          imagePath: analysis.imagePath,
          rotation: (analysis.rotation || 0) % 360,
          name: analysis.path.split(/[\\/]/).pop() || 'Archivo',
          originalPage: analysis,
        });
      }
    });
    return items;
  };

  const updateSelectedRotation = (newRot: number) => {
    if (!selectedPage) return;
    const normalized = ((newRot % 360) + 360) % 360;
    setAnalysisResults((prev) =>
      prev.map((p) =>
        p.path === selectedPage.path && p.pageIndex === selectedPage.pageIndex
          ? { ...p, rotation: normalized }
          : p
      )
    );
    setSelectedPage((prev) => (prev ? { ...prev, rotation: normalized } : null));
  };

  const rotateAllImages = (delta: number) => {
    setAnalysisResults((prev) =>
      prev.map((p) => ({
        ...p,
        rotation: (((p.rotation || 0) + delta) % 360 + 360) % 360,
      }))
    );
    setSelectedPage((prev) =>
      prev
        ? { ...prev, rotation: (((prev.rotation || 0) + delta) % 360 + 360) % 360 }
        : null
    );
  };

  const resetAllRotations = () => {
    setAnalysisResults((prev) => prev.map((p) => ({ ...p, rotation: 0 })));
    setSelectedPage((prev) => (prev ? { ...prev, rotation: 0 } : null));
  };

  const updateSelectedQuantity = (newQty: number) => {
    if (!selectedPage) return;
    const val = Math.max(1, newQty);
    setAnalysisResults((prev) =>
      prev.map((p) =>
        p.path === selectedPage.path && p.pageIndex === selectedPage.pageIndex
          ? { ...p, quantity: val }
          : p
      )
    );
    setSelectedPage((prev) => (prev ? { ...prev, quantity: val } : null));
  };

  const updatePageQuantity = (page: PageAnalysis, newQty: number) => {
    const val = Math.max(1, newQty);
    setAnalysisResults((prev) =>
      prev.map((item) =>
        item.path === page.path && item.pageIndex === page.pageIndex
          ? { ...item, quantity: val }
          : item
      )
    );
    setSelectedPage((prev) =>
      prev && prev.path === page.path && prev.pageIndex === page.pageIndex
        ? { ...prev, quantity: val }
        : prev
    );
  };

  const handleSelectFiles = async () => {
    const selected = (await window.electronAPI.selectFiles()) || [];
    if (selected.length > 0) {
      setFiles((prev) => {
        const newFiles = [...prev];
        selected.forEach((s) => {
          if (!newFiles.includes(s)) newFiles.push(s);
        });
        return newFiles;
      });
      for (const f of selected) {
        await analyzeFile(f);
      }
    }
  };

  const handleDropFiles = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOverDropzone(false);
    const droppedFiles = Array.from(event.dataTransfer.files);
    const paths: string[] = [];
    for (const file of droppedFiles) {
      let p = '';
      if (window.electronAPI?.getPathForFile) {
        try {
          p = window.electronAPI.getPathForFile(file);
        } catch (e) {
          console.warn('Error en getPathForFile:', e);
        }
      }
      if (!p && (file as any).path) {
        p = (file as any).path;
      }
      if (p) paths.push(p);
    }
    if (paths.length === 0) {
      showToast('No se pudieron leer las rutas de los archivos arrastrados. Haz clic para seleccionarlos.', 'error');
      return;
    }
    setFiles((prev) => Array.from(new Set([...prev, ...paths])));
    for (const filePath of paths) {
      await analyzeFile(filePath);
    }
  };

  const handleClearAll = () => {
    setFiles([]);
    setAnalysisResults([]);
    setSelectedPage(null);
    setCopies(1);
    setCorrectedTotal(null);
    setPreviewPage(1);
  };

  // WordCraft <-> Print Manager
  const editorSidebarAssets: EditorSidebarAsset[] = React.useMemo(() => {
    const seen = new Set<string>();
    const assets: EditorSidebarAsset[] = [];

    const addPath = (filePath: string, previewImg?: string) => {
      if (!filePath || filePath === WORDCRAFT_DOC_PATH || seen.has(filePath)) return;
      seen.add(filePath);
      const name = filePath.split(/[\\/]/).pop() || filePath;
      const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
      assets.push({
        path: filePath,
        name,
        imagePath: previewImg,
        isImage: IMAGE_EXTS.has(ext),
        isEditableDoc: EDITABLE_DOC_EXTS.has(ext),
      });
    };

    analysisResults.forEach((p) => {
      if (p.path !== WORDCRAFT_DOC_PATH && !seen.has(p.path)) {
        addPath(p.path, p.imagePath);
      }
    });
    files.forEach((f) => addPath(f));
    return assets;
  }, [files, analysisResults]);

  const syncWordCraftToScanner = useCallback(
    async (forceNotify = false) => {
      if (!hasOpenedEditor || !wordCraftRef.current || !window.electronAPI?.analyzeWordCraftPages) {
        return;
      }
      if (!forceNotify && !wordCraftRef.current.isReady() && !wordCraftDirty) {
        return;
      }
      setIsSyncingWordCraft(true);
      try {
        const rendered = await wordCraftRef.current.renderPages();
        if (!rendered.ok || !rendered.pages || rendered.pages.length === 0) {
          if (forceNotify) {
            showToast(rendered.error || 'No hay páginas en el editor para previsualizar.', 'info');
          }
          return;
        }
        const analyzed = await window.electronAPI.analyzeWordCraftPages(rendered.pages);
        if (!analyzed || analyzed.length === 0) return;

        const wcPages: PageAnalysis[] = analyzed.map((p, idx) => ({
          path: WORDCRAFT_DOC_PATH,
          pageIndex: typeof p.pageIndex === 'number' ? p.pageIndex : idx,
          imagePath: p.image_path,
          esColor: Boolean(p.esColor),
          cobertura: Number(p.cobertura || 0),
          pctColor: Number(p.pctColor || 0),
          esAltaDensidadBN: Boolean(p.esAltaDensidadBN),
          isDocumentPage: true,
          rotation: 0,
          quantity: 1,
          copiesPerPage: 1,
        }));

        setAnalysisResults((prev) => {
          const others = prev.filter((item) => item.path !== WORDCRAFT_DOC_PATH);
          return [...wcPages, ...others];
        });
        setSelectedPage(wcPages[0]);
        setPreviewPage(1);
        setWordCraftDirty(false);

        if (forceNotify) {
          showToast(
            `Documento sincronizado (${wcPages.length} ${wcPages.length === 1 ? 'página' : 'páginas'}) con vista previa y precio.`,
            'success'
          );
        }
      } catch (err: any) {
        if (forceNotify) {
          showToast(`Error al sincronizar el editor: ${err?.message || err}`, 'error');
        }
      } finally {
        setIsSyncingWordCraft(false);
      }
    },
    [hasOpenedEditor, wordCraftDirty, showToast]
  );

  const switchToScanTab = useCallback(async () => {
    const comingFromEditor = activeTab === 'editor';
    setActiveTab('scan');
    if (comingFromEditor && hasOpenedEditor) {
      await syncWordCraftToScanner(false);
    }
  }, [activeTab, hasOpenedEditor, syncWordCraftToScanner]);

  const handleSyncAndPreviewFromEditor = useCallback(async () => {
    setActiveTab('scan');
    await syncWordCraftToScanner(true);
  }, [syncWordCraftToScanner]);

  const handleCopyAssetImage = useCallback(
    async (filePath: string) => {
      if (!window.electronAPI?.copyImageToClipboard) return;
      const res = await window.electronAPI.copyImageToClipboard(filePath);
      if (res.success) {
        showToast('Imagen copiada al portapapeles. Pégala en el editor con Ctrl+V.', 'success');
      } else {
        showToast(`No se pudo copiar la imagen: ${res.error || 'Error desconocido'}`, 'error');
      }
    },
    [showToast]
  );

  const handleInsertAssetImage = useCallback(
    async (filePath: string) => {
      if (!wordCraftRef.current) return;
      const ok = await wordCraftRef.current.insertImageFromPath(filePath);
      if (ok) {
        showToast('Imagen insertada en el documento.', 'success');
      } else {
        await handleCopyAssetImage(filePath);
      }
    },
    [handleCopyAssetImage, showToast]
  );

  const handleOpenAssetDocument = useCallback(
    async (filePath: string) => {
      if (!wordCraftRef.current) return;
      const ok = await wordCraftRef.current.openDocumentFromPath(filePath);
      if (ok) {
        showToast('Documento cargado en WordCraft.', 'success');
      } else {
        showToast('No se pudo abrir el documento en WordCraft.', 'error');
      }
    },
    [showToast]
  );

  const handleCanvasDropAsset = useCallback(
    async (asset: { path: string; name: string; isImage: boolean; isEditableDoc: boolean }) => {
      if (asset.isImage) {
        await handleInsertAssetImage(asset.path);
      } else if (asset.isEditableDoc) {
        await handleOpenAssetDocument(asset.path);
      }
    },
    [handleInsertAssetImage, handleOpenAssetDocument]
  );

  const handleAddExternalFilesFromEditorSidebar = useCallback(async (droppedPaths: string[]) => {
    if (!droppedPaths.length) return;
    setFiles((prev) => Array.from(new Set([...prev, ...droppedPaths])));
    for (const p of droppedPaths) {
      await analyzeFile(p);
    }
  }, []);

  // Pricing Calculations (Strictly untouched domain logic)
  const isPageColor = (page: PageAnalysis): boolean => isColorPage(page, printColorMode);

  const togglePageColor = (page: PageAnalysis) => {
    const currentIsColor = isPageColor(page);
    const newOverride: 'color' | 'bw' = currentIsColor ? 'bw' : 'color';
    setAnalysisResults((prev) =>
      prev.map((p) =>
        p.path === page.path && p.pageIndex === page.pageIndex
          ? { ...p, colorOverride: newOverride }
          : p
      )
    );
    if (selectedPage?.path === page.path && selectedPage?.pageIndex === page.pageIndex) {
      setSelectedPage((prev) => (prev ? { ...prev, colorOverride: newOverride } : null));
    }
    if (correctedTotal !== null) setCorrectedTotal(null);
  };

  const costsBase = calculatePrintCosts(
    analysisResults,
    { costBase, costBW, costBWHigh, costColor, pricingMode, printColorMode, copies },
    learningModel
  );
  const costs = {
    ...costsBase,
    total: correctedTotal !== null ? correctedTotal : costsBase.calculatedTotal,
    isCorrected: correctedTotal !== null,
  };
  const { totalBwImpressions, totalColorImpressions, bwTier } = costsBase;

  const getPageUnitCost = (page: PageAnalysis) => {
    const single = calculatePrintCosts(
      [{ ...page, quantity: 1 }],
      { costBase: 0, costBW, costBWHigh, costColor, pricingMode, printColorMode, copies: 1 },
      learningModel
    );
    return single.subtotalTinta;
  };

  const handleApplyPriceCorrection = async () => {
    const newPrice = parseFloat(priceCorrectionInput);
    if (isNaN(newPrice) || newPrice < 0) {
      showToast('Por favor escribe un precio válido.', 'error');
      return;
    }

    setCorrectedTotal(newPrice);
    setIsEditingPrice(false);

    try {
      const correctionData = {
        archivo: analysisResults[0]?.path ? analysisResults[0].path.split(/[\\/]/).pop() : 'Trabajo',
        total_paginas: analysisResults.length,
        total_copias: copies,
        copias_bn: totalBwImpressions,
        copias_color: totalColorImpressions,
        cobertura_promedio:
          analysisResults.reduce((acc, p) => acc + p.cobertura, 0) / (analysisResults.length || 1),
        precio_calculado: costs.calculatedTotal,
        precio_corregido: newPrice,
        costo_fijo: costs.baseFee,
        detalles: {
          printColorMode,
          paperSize,
          copies,
          pages: analysisResults.length,
          costBW,
          costColor,
        },
      };

      if (window.electronAPI && typeof window.electronAPI.savePriceCorrection === 'function') {
        const res = await window.electronAPI.savePriceCorrection(correctionData);
        if (res && res.success) {
          setLearningModel(res.model);
          showToast(
            `El sistema aprendió tu corrección ($${newPrice.toFixed(2)} vs $${costs.calculatedTotal.toFixed(2)}) para futuras tarifas.`,
            'success'
          );
        }
      }
    } catch (e) {
      console.error('Error al guardar corrección de precio:', e);
    }
  };

  const handleResetLearning = async () => {
    try {
      if (window.electronAPI && typeof window.electronAPI.resetLearningModel === 'function') {
        const defaults = await window.electronAPI.resetLearningModel();
        setLearningModel(defaults);
        showToast('Tarifas aprendidas restablecidas a valores de fábrica.', 'info');
      }
    } catch (e) {
      console.error('Error al restablecer aprendizaje:', e);
    }
  };

  // Print & Register Sale
  const handlePrintAndRegister = async () => {
    if (analysisResults.length === 0) return;

    try {
      const printItems: Array<{
        path: string;
        imagePath: string;
        rotation: number;
        isBW: boolean;
        esColor: boolean;
      }> = [];

      for (const analysis of analysisResults) {
        const itemQuantity = analysis.quantity || 1;
        const isPageBw = !isPageColor(analysis);
        for (let i = 0; i < itemQuantity; i++) {
          printItems.push({
            path: analysis.path,
            imagePath: analysis.imagePath,
            rotation: analysis.rotation || 0,
            isBW: isPageBw,
            esColor: !isPageBw,
          });
        }
      }

      const jobData = {
        printer: selectedPrinter,
        pages: printItems,
        copies,
        paperSize,
        imageLayout,
        isColorPrint:
          printColorMode === 'color' ||
          (printColorMode === 'auto' && analysisResults.some((r) => isPageColor(r))),
        fitOption,
        orientation,
      };

      setAnalysisProgress('Enviando trabajo a la impresora...');
      setIsAnalyzing(true);

      const printResult = await window.electronAPI.printDocument(jobData);

      setIsAnalyzing(false);
      setAnalysisProgress('');

      if (!printResult.success) {
        throw new Error(printResult.message || 'Error desconocido al imprimir');
      }

      const firstFilePath = files[0] || analysisResults[0]?.path || 'Documento_WordCraft';
      const mainFile = firstFilePath.split(/[\\/]/).pop() || 'Varios';
      const { rows: printRows, cols: printCols } = getLayoutDimensions(imageLayout, orientation);
      const pagesPerSheet = printRows * printCols;
      const sheetsPerSet = Math.max(1, Math.ceil(printItems.length / pagesPerSheet));
      const totalPages = sheetsPerSet * copies;

      const desgloses = analysisResults.map((r, i) => ({
        pagina: i + 1,
        esColor: r.esColor,
        cobertura: r.cobertura,
        esAltaDensidadBN: r.esAltaDensidadBN,
      }));

      const saleData = {
        archivo: files.length > 1 ? `${mainFile} (+${files.length - 1} más)` : mainFile,
        paginas: totalPages,
        copias: copies,
        costo_tinta: costs.subtotalTinta,
        costo_fijo: costs.baseFee,
        total: costs.total,
        tipo_impresion: pricingMode === 'smart' ? 'Tarifa Inteligente' : 'Tarifa Fija',
        detalles: desgloses,
      };

      const result = await window.electronAPI.saveSale(saleData);
      const completedSale = { ...saleData, id: result.lastInsertRowid };

      const preferredIp = wifiIp || hotspotIp || '192.168.137.1';
      const a = encodeURIComponent(completedSale.archivo || 'Trabajo');
      const baseTicketUrl = publicUploadUrl
        ? `${publicUploadUrl.replace(/\/upload.*$/, '')}/ticket/${completedSale.id}`
        : `http://${preferredIp}:3500/ticket/${completedSale.id}`;
      const ticketUrl = `${baseTicketUrl}?a=${a}&p=${completedSale.paginas}&c=${completedSale.copias}&t=${completedSale.total.toFixed(2)}&ti=${completedSale.costo_tinta.toFixed(2)}&f=${completedSale.costo_fijo.toFixed(2)}`;

      const qrDataURL = await window.electronAPI.generateQR(ticketUrl);
      setTicketQr(qrDataURL);
      setActiveTicketData({ ...completedSale, ticketUrl });
      setShowTicketModal(true);

      fetchCorteDiario();
      handleClearAll();
    } catch (e: any) {
      setIsAnalyzing(false);
      setAnalysisProgress('');
      console.error(e);
      showToast('Error al imprimir: ' + (e.message || 'Error desconocido'), 'error');
    }
  };

  const handlePhysicalPrint = async () => {
    if (!activeTicketData) return;
    if (!selectedPrinter) {
      showToast('Por favor selecciona una impresora.', 'error');
      return;
    }
    try {
      const result = await window.electronAPI.printTicket(activeTicketData, selectedPrinter);
      if (!result?.success) {
        throw new Error(result?.reason || 'La impresora rechazó el ticket.');
      }
      showToast(`Ticket enviado a "${selectedPrinter}".`, 'success');
    } catch (e) {
      console.error(e);
      showToast('No se pudo imprimir el ticket físicamente (revisa tu impresora).', 'error');
    }
  };

  const handlePrintHistoryTicket = async (sale: any) => {
    let parsedDetalles = [];
    try {
      parsedDetalles = typeof sale.detalles === 'string' ? JSON.parse(sale.detalles) : sale.detalles;
    } catch {}

    const completedSale = {
      id: sale.id,
      archivo: sale.archivo,
      paginas: sale.paginas,
      copias: sale.copias,
      costo_tinta: sale.costo_tinta,
      costo_fijo: sale.costo_fijo,
      total: sale.total,
      detalles: parsedDetalles,
    };

    const preferredIp = wifiIp || hotspotIp || '192.168.137.1';
    const a = encodeURIComponent(completedSale.archivo || 'Trabajo');
    const baseTicketUrl = publicUploadUrl
      ? `${publicUploadUrl.replace(/\/upload.*$/, '')}/ticket/${completedSale.id}`
      : `http://${preferredIp}:3500/ticket/${completedSale.id}`;
    const ticketUrl = `${baseTicketUrl}?a=${a}&p=${completedSale.paginas}&c=${completedSale.copias}&t=${completedSale.total.toFixed(2)}&ti=${completedSale.costo_tinta.toFixed(2)}&f=${completedSale.costo_fijo.toFixed(2)}`;

    const qrDataURL = await window.electronAPI.generateQR(ticketUrl);
    setTicketQr(qrDataURL);
    setActiveTicketData({ ...completedSale, ticketUrl });
    setShowTicketModal(true);
  };

  const handlePrintCorteTicket = async () => {
    if (!selectedPrinter) {
      showToast('Por favor selecciona una impresora antes de imprimir el corte.', 'error');
      return;
    }
    try {
      if (window.electronAPI?.printCorteTicket) {
        const res = await window.electronAPI.printCorteTicket(selectedPrinter);
        if (res?.success) {
          showToast('Ticket de corte diario enviado a la impresora.', 'success');
        } else {
          showToast('No se pudo imprimir el corte: ' + (res?.reason || 'Error desconocido'), 'error');
        }
      }
    } catch (e: any) {
      showToast('Error al imprimir corte: ' + (e.message || e), 'error');
    }
  };

  const handleExportCorteCSV = async () => {
    try {
      if (window.electronAPI?.exportCorteCSV) {
        const res = await window.electronAPI.exportCorteCSV();
        if (res?.success) {
          showToast('Reporte CSV exportado con éxito.', 'success');
        } else if (res?.error) {
          showToast('Error al exportar CSV: ' + res.error, 'error');
        }
      }
    } catch (e: any) {
      showToast('Error al exportar: ' + (e.message || e), 'error');
    }
  };

  // ==================== SCAN / PRINT WORKSPACE ====================
  const renderScanTab = () => {
    const printItems = getPrintItemsForPreview();
    const { rows: rowsPerPage, cols: colsPerPage } = getLayoutDimensions(imageLayout, orientation);
    const cellsPerPage = rowsPerPage * colsPerPage;
    const totalPages = Math.max(1, Math.ceil(printItems.length / cellsPerPage));
    const activePreviewPage = Math.min(previewPage, totalPages);

    const startIndex = (activePreviewPage - 1) * cellsPerPage;
    const itemsOnThisPage = printItems.slice(startIndex, startIndex + cellsPerPage);
    const previewDims = getPreviewDimensions(paperSize, orientation, { maxW: 460, maxH: 430 });

    const sheetsPerSet = Math.max(1, Math.ceil(printItems.length / cellsPerPage));
    const totalSheets = analysisResults.length === 0 ? 0 : sheetsPerSet * copies;

    const shortPrinter = selectedPrinter
      ? selectedPrinter.length > 22
        ? `${selectedPrinter.slice(0, 22)}…`
        : selectedPrinter
      : 'Sin seleccionar';

    return (
      <div className="ps-page-view ps-fade-in">
        {/* Job Header */}
        <header className="ps-job-header">
          <div className="ps-job-heading">
            <span className="ps-eyebrow">CENTRO DE IMPRESIÓN</span>
            <h1 className="ps-title">Preparar impresión</h1>
            <p className="ps-subtitle">
              Agrega archivos, revisa la vista previa y confirma el total.
            </p>
          </div>
          <div className="ps-job-actions">
            <button
              type="button"
              className="ps-btn ps-btn-secondary ps-btn-lg"
              onClick={() => setShowMobileImportModal(true)}
            >
              <PhoneIcon size={17} />
              <span>Importar desde celular</span>
            </button>
            <button
              type="button"
              className="ps-btn ps-btn-primary ps-btn-lg"
              onClick={handleSelectFiles}
            >
              <UploadIcon size={17} />
              <span>Agregar archivos</span>
            </button>
          </div>
        </header>

        {/* 3-Column Figma Grid */}
        <div className="ps-workspace-grid">
          {/* LEFT COLUMN: Configuración + Precios y tarifas */}
          <div className="ps-col-left">
            <section className="ps-card ps-config-card">
              <div className="ps-card-header">
                <div className="ps-card-title-wrap">
                  <SlidersIcon size={18} className="ps-accent-icon" />
                  <h2 className="ps-card-title">Configuración</h2>
                </div>
              </div>

              <div className="ps-divider" />

              {/* Impresora */}
              <div className="ps-field">
                <label className="ps-label" htmlFor="ps-printer-select">Impresora</label>
                <div className="ps-select-wrap has-leading">
                  <PrintIcon size={15} className="ps-select-lead" />
                  <select
                    id="ps-printer-select"
                    className="ps-select"
                    value={selectedPrinter}
                    onChange={(e) => setSelectedPrinter(e.target.value)}
                    disabled={isLoadingPrinters || printers.length === 0}
                  >
                    {isLoadingPrinters ? (
                      <option value="">Cargando impresoras...</option>
                    ) : printers.length === 0 ? (
                      <option value="">No se encontraron impresoras</option>
                    ) : (
                      printers.map((p) => (
                        <option key={p.name} value={p.name}>
                          {p.name} {p.isDefault ? '(Predeterminada)' : ''}
                        </option>
                      ))
                    )}
                  </select>
                  <ChevronDownIcon size={15} className="ps-select-chev" />
                </div>
              </div>

              {/* Tamaño de papel */}
              <div className="ps-field">
                <label className="ps-label" htmlFor="ps-paper-select">Tamaño de papel</label>
                <div className="ps-select-wrap">
                  <select
                    id="ps-paper-select"
                    className="ps-select"
                    value={paperSize}
                    onChange={(e) => setPaperSize(e.target.value)}
                  >
                    <option value="Carta">Carta · 8.5 × 11 in</option>
                    <option value="Oficio">Oficio · 8.5 × 14 in</option>
                    <option value="Oficio México">Oficio México · 8.5 × 13.4 in</option>
                    <option value="A4">A4 · 210 × 297 mm</option>
                    <option value="Doble Carta / Tabloide">Tabloide · 11 × 17 in</option>
                  </select>
                  <ChevronDownIcon size={15} className="ps-select-chev" />
                </div>
              </div>

              {/* Orientación */}
              <div className="ps-field">
                <label className="ps-label">Orientación</label>
                <div
                  className="ps-segmented"
                  role="group"
                  aria-label="Orientación del papel"
                  onWheel={(e) => {
                    e.preventDefault();
                    setOrientation((prev) => (prev === 'portrait' ? 'landscape' : 'portrait'));
                  }}
                >
                  <button
                    type="button"
                    className={`ps-seg-btn ${orientation === 'portrait' ? 'active' : ''}`}
                    onClick={() => setOrientation('portrait')}
                  >
                    <VerticalIcon size={13} />
                    <span>Vertical</span>
                  </button>
                  <button
                    type="button"
                    className={`ps-seg-btn ${orientation === 'landscape' ? 'active' : ''}`}
                    onClick={() => setOrientation('landscape')}
                  >
                    <HorizontalIcon size={13} />
                    <span>Horizontal</span>
                  </button>
                </div>
              </div>

              {/* Modo de impresión */}
              <div className="ps-field">
                <label className="ps-label">Modo de impresión</label>
                <div className="ps-segmented" role="group" aria-label="Modo de impresión">
                  <button
                    type="button"
                    className={`ps-seg-btn ${printColorMode === 'auto' ? 'active' : ''}`}
                    onClick={() => setPrintColorMode('auto')}
                  >
                    Automático
                  </button>
                  <button
                    type="button"
                    className={`ps-seg-btn ${printColorMode === 'color' ? 'active' : ''}`}
                    onClick={() => setPrintColorMode('color')}
                  >
                    Color
                  </button>
                  <button
                    type="button"
                    className={`ps-seg-btn ${printColorMode === 'bw' ? 'active' : ''}`}
                    onClick={() => setPrintColorMode('bw')}
                  >
                    B/N
                  </button>
                </div>
              </div>

              {/* Copias por página */}
              <div className="ps-field">
                <label className="ps-label" htmlFor="ps-copies-input">Copias por página</label>
                <div
                  className="ps-stepper"
                  onWheel={(e) => {
                    e.preventDefault();
                    const delta = e.deltaY < 0 ? 1 : -1;
                    setCopies((prev) => Math.max(1, prev + delta));
                  }}
                >
                  <button
                    type="button"
                    className="ps-stepper-btn"
                    onClick={() => setCopies((c) => Math.max(1, c - 1))}
                    disabled={copies <= 1}
                    aria-label="Reducir copias"
                  >
                    <MinusIcon size={15} />
                  </button>
                  <input
                    id="ps-copies-input"
                    type="number"
                    className="ps-stepper-value"
                    min={1}
                    value={copies}
                    onChange={(e) => setCopies(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  />
                  <button
                    type="button"
                    className="ps-stepper-btn accent"
                    onClick={() => setCopies((c) => c + 1)}
                    aria-label="Aumentar copias"
                  >
                    <PlusIcon size={15} />
                  </button>
                </div>
              </div>

              {/* Ajustes avanzados trigger */}
              <div className="ps-advanced-trigger-wrap">
                <button
                  type="button"
                  className="ps-advanced-trigger"
                  onClick={() => setShowAdvancedModal(true)}
                >
                  <span>Ajustes avanzados</span>
                  <ChevronRightIcon size={15} />
                </button>
                <p className="ps-field-hint">
                  Diseño de página ({imageLayout} {imageLayout === 1 ? 'foto' : 'fotos'}/hoja), ajuste, rotación y cantidad por imagen.
                </p>
              </div>
            </section>

            {/* Precios y tarifas trigger card */}
            <button
              type="button"
              className="ps-card ps-pricing-trigger-card"
              onClick={() => setShowPricingModal(true)}
            >
              <div className="ps-pricing-trigger-icon">
                <TagIcon size={17} />
              </div>
              <div className="ps-pricing-trigger-text">
                <span className="ps-pricing-trigger-title">Precios y tarifas</span>
                <span className="ps-pricing-trigger-sub">
                  {pricingMode === 'smart' ? 'Tarifa inteligente' : 'Tarifa fija'}
                </span>
              </div>
              <ChevronRightIcon size={16} className="ps-muted-icon" />
            </button>
          </div>

          {/* CENTER COLUMN: Vista previa */}
          <div className="ps-col-center">
            <section className="ps-card ps-preview-card">
              <div className="ps-preview-header">
                <div className="ps-card-title-wrap">
                  <EyeIcon size={19} className="ps-accent-icon" />
                  <h2 className="ps-card-title">Vista previa</h2>
                </div>

                <div className="ps-preview-controls">
                  {selectedPage && (
                    <>
                      <button
                        type="button"
                        className="ps-icon-btn"
                        onClick={() => updateSelectedRotation((selectedPage.rotation || 0) - 90)}
                        title="Girar imagen a la izquierda"
                        aria-label="Girar a la izquierda"
                      >
                        <RotateLeftIcon size={15} />
                      </button>
                      <button
                        type="button"
                        className="ps-icon-btn"
                        onClick={() => updateSelectedRotation((selectedPage.rotation || 0) + 90)}
                        title="Girar imagen a la derecha"
                        aria-label="Girar a la derecha"
                      >
                        <RotateRightIcon size={15} />
                      </button>
                      <span className="ps-v-divider" />
                    </>
                  )}
                  <button
                    type="button"
                    className="ps-icon-btn"
                    onClick={() => setPreviewZoom((z) => Math.max(0.7, +(z - 0.1).toFixed(2)))}
                    title="Alejar"
                    aria-label="Alejar vista previa"
                  >
                    <MinusIcon size={15} />
                  </button>
                  <span className="ps-zoom-label">{Math.round(previewZoom * 100)}%</span>
                  <button
                    type="button"
                    className="ps-icon-btn"
                    onClick={() => setPreviewZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}
                    title="Acercar"
                    aria-label="Acercar vista previa"
                  >
                    <PlusIcon size={15} />
                  </button>
                  <button
                    type="button"
                    className="ps-icon-btn"
                    onClick={() => setPreviewZoom(1)}
                    title="Ajustar a pantalla"
                    aria-label="Restablecer zoom"
                  >
                    <FitIcon size={15} />
                  </button>
                </div>
              </div>

              {/* Preview Stage */}
              <div
                className={`ps-preview-stage ${isDragOverDropzone ? 'is-drag-over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOverDropzone(true);
                }}
                onDragLeave={() => setIsDragOverDropzone(false)}
                onDrop={handleDropFiles}
              >
                {isAnalyzing ? (
                  <div className="ps-analyzing-state">
                    <div className="ps-spinner" />
                    <div className="ps-analyzing-title">{analysisProgress || 'Procesando archivos...'}</div>
                    <div className="ps-analyzing-sub">Analizando páginas y detectando cobertura de tinta...</div>
                  </div>
                ) : printItems.length === 0 ? (
                  <div className="ps-empty-preview">
                    <div className="ps-empty-icon-box">
                      <DocIcon size={26} />
                    </div>
                    <h3 className="ps-empty-title">Tu vista previa aparecerá aquí</h3>
                    <p className="ps-empty-desc">
                      Agrega un archivo para ver cómo quedará en papel.
                    </p>
                    <button
                      type="button"
                      className="ps-btn ps-btn-primary"
                      onClick={handleSelectFiles}
                    >
                      Agregar archivos
                    </button>
                  </div>
                ) : (
                  <div
                    className="ps-paper-sheet"
                    style={{
                      width: `${previewDims.width}px`,
                      height: `${previewDims.height}px`,
                      transform: `scale(${previewZoom})`,
                    }}
                  >
                    <div
                      className="ps-paper-grid"
                      style={{
                        gridTemplateColumns: `repeat(${colsPerPage}, 1fr)`,
                        gridTemplateRows: `repeat(${rowsPerPage}, 1fr)`,
                      }}
                    >
                      {itemsOnThisPage.map((item, index) => {
                        const rot = (item.rotation || 0) % 360;
                        const isRot90 = rot === 90 || rot === 270;
                        const cellWidthPx = Math.max(
                          10,
                          Math.floor((previewDims.width - 24 - (colsPerPage - 1) * 4) / colsPerPage)
                        );
                        const cellHeightPx = Math.max(
                          10,
                          Math.floor((previewDims.height - 24 - (rowsPerPage - 1) * 4) / rowsPerPage)
                        );
                        const isSelected =
                          selectedPage?.path === item.originalPage.path &&
                          selectedPage?.pageIndex === item.originalPage.pageIndex;

                        return (
                          <div
                            key={`${item.originalPage.path}-${item.originalPage.pageIndex}-${index}`}
                            className={`ps-paper-cell ${isSelected ? 'is-selected' : ''}`}
                            onClick={() => setSelectedPage(item.originalPage)}
                            title="Haz clic para seleccionar esta imagen"
                          >
                            <div
                              className="ps-paper-rotator"
                              style={{
                                width: isRot90 ? `${cellHeightPx}px` : '100%',
                                height: isRot90 ? `${cellWidthPx}px` : '100%',
                                transform: `rotate(${rot}deg)`,
                              }}
                            >
                              <img
                                src={item.imagePath}
                                alt={`Vista previa ${index + 1}`}
                                style={{
                                  objectFit: fitOption === 'fill' ? 'cover' : 'contain',
                                  filter: isPageColor(item.originalPage)
                                    ? 'none'
                                    : 'grayscale(100%) contrast(105%)',
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}

                      {Array.from({ length: Math.max(0, cellsPerPage - itemsOnThisPage.length) }).map(
                        (_, emptyIdx) => (
                          <div key={`empty-${emptyIdx}`} className="ps-paper-cell is-empty">
                            <span>+ Libre</span>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Preview Footer */}
              <div className="ps-preview-footer">
                <div className="ps-preview-meta">
                  <DocIcon size={15} className="ps-muted-icon" />
                  <span>
                    {paperSize}
                    {PAPER_SPECS[paperSize]
                      ? ` (${orientation === 'landscape'
                          ? `${PAPER_SPECS[paperSize].heightInches}×${PAPER_SPECS[paperSize].widthInches}"`
                          : `${PAPER_SPECS[paperSize].widthInches}×${PAPER_SPECS[paperSize].heightInches}"`})`
                      : ''}{' '}
                    · {orientation === 'portrait' ? 'Vertical' : 'Horizontal'} · {imageLayout}{' '}
                    {imageLayout === 1 ? 'foto/hoja' : 'fotos/hoja'}
                  </span>
                </div>

                {printItems.length > 0 && (
                  <div className="ps-pagination">
                    <button
                      type="button"
                      className="ps-icon-btn"
                      disabled={activePreviewPage <= 1}
                      onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                      aria-label="Página anterior"
                    >
                      <ChevronLeftIcon size={15} />
                    </button>
                    <span className="ps-pagination-text">
                      {activePreviewPage} de {totalPages}
                    </span>
                    <button
                      type="button"
                      className="ps-icon-btn"
                      disabled={activePreviewPage >= totalPages}
                      onClick={() => setPreviewPage((p) => Math.min(totalPages, p + 1))}
                      aria-label="Página siguiente"
                    >
                      <ChevronRightIcon size={15} />
                    </button>
                  </div>
                )}
              </div>
            </section>

            <p className="ps-preview-footnote">
              {printItems.length === 0
                ? 'Formatos compatibles: PDF, Word, Excel, PowerPoint, JPG, PNG y HEIC.'
                : 'La vista previa refleja el tamaño, la orientación y el ajuste seleccionados.'}
            </p>
          </div>

          {/* RIGHT COLUMN: Archivos + Resumen de cobro */}
          <div className="ps-col-right">
            {/* Archivos Card */}
            <section className="ps-card ps-files-card">
              <div className="ps-card-header">
                <div className="ps-card-title-wrap">
                  <FolderIcon size={18} className="ps-accent-icon" />
                  <h2 className="ps-card-title">Archivos</h2>
                </div>
                <div className="ps-files-header-right">
                  <span className="ps-pill-badge">
                    {analysisResults.length}{' '}
                    {analysisResults.length === 1 ? 'archivo' : 'archivos'}
                  </span>
                  {analysisResults.length > 0 && (
                    <button
                      type="button"
                      className="ps-clear-link"
                      onClick={handleClearAll}
                      title="Limpiar todos los archivos"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
              </div>

              {analysisResults.length === 0 ? (
                <p className="ps-files-empty-text">Todavía no hay archivos en este trabajo.</p>
              ) : (
                <div className="ps-files-list">
                  {analysisResults.map((page, idx) => {
                    const isSelected =
                      selectedPage?.path === page.path &&
                      selectedPage?.pageIndex === page.pageIndex;
                    const name = page.path.split(/[\\/]/).pop() || 'Archivo';
                    const pageIsColor = isPageColor(page);

                    return (
                      <div
                        key={`${page.path}-${page.pageIndex}`}
                        className={`ps-file-item ${isSelected ? 'is-selected' : ''}`}
                        onClick={() => setSelectedPage(page)}
                      >
                        <div className="ps-file-thumb">
                          {page.imagePath ? (
                            <img
                              src={page.imagePath}
                              alt={`Miniatura ${idx + 1}`}
                              style={{
                                transform: `rotate(${page.rotation || 0}deg)`,
                                filter: pageIsColor ? 'none' : 'grayscale(100%) contrast(105%)',
                              }}
                            />
                          ) : (
                            <DocIcon size={17} />
                          )}
                        </div>

                        <div className="ps-file-meta">
                          <div className="ps-file-name" title={name}>
                            {page.isDocumentPage ? `Pág. ${page.pageIndex + 1} · ` : ''}
                            {name}
                          </div>
                          <div className="ps-file-subrow">
                            <button
                              type="button"
                              className={`ps-color-pill ${pageIsColor ? 'is-color' : 'is-bw'}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                togglePageColor(page);
                              }}
                              title="Clic para alternar entre Color y B/N"
                            >
                              {pageIsColor
                                ? `Color · ${page.cobertura.toFixed(0)}%`
                                : page.esAltaDensidadBN
                                  ? `B/N Alta · ${page.cobertura.toFixed(0)}%`
                                  : `B/N · ${page.cobertura.toFixed(0)}%`}
                            </button>
                            <span className="ps-file-unit-price">
                              ${getPageUnitCost(page).toFixed(2)}
                            </span>
                          </div>
                        </div>

                        <div className="ps-file-actions" onClick={(e) => e.stopPropagation()}>
                          <div className="ps-mini-stepper">
                            <button
                              type="button"
                              onClick={() => updatePageQuantity(page, Math.max(1, (page.quantity || 1) - 1))}
                              disabled={(page.quantity || 1) <= 1}
                              aria-label="Menos copias"
                            >
                              −
                            </button>
                            <span>{page.quantity || 1}</span>
                            <button
                              type="button"
                              onClick={() => updatePageQuantity(page, (page.quantity || 1) + 1)}
                              aria-label="Más copias"
                            >
                              +
                            </button>
                          </div>
                          <button
                            type="button"
                            className="ps-file-remove"
                            onClick={() => {
                              setAnalysisResults((current) =>
                                current.filter(
                                  (item) =>
                                    item.path !== page.path || item.pageIndex !== page.pageIndex
                                )
                              );
                              setSelectedPage((current) =>
                                current &&
                                current.path === page.path &&
                                current.pageIndex === page.pageIndex
                                  ? null
                                  : current
                              );
                            }}
                            title={`Eliminar ${name}`}
                            aria-label={`Eliminar ${name}`}
                          >
                            <TrashIcon size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Compact Dropzone */}
              <div
                className={`ps-dropzone ${isDragOverDropzone ? 'is-drag-over' : ''}`}
                onClick={handleSelectFiles}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOverDropzone(true);
                }}
                onDragLeave={() => setIsDragOverDropzone(false)}
                onDrop={handleDropFiles}
              >
                <div className="ps-dropzone-cta">
                  <UploadIcon size={14} />
                  <span>Arrastra archivos aquí</span>
                </div>
                <span className="ps-dropzone-sub">
                  PDF, Word, Excel, PowerPoint e imágenes
                </span>
              </div>
            </section>

            {/* Resumen de cobro Card */}
            <section className="ps-card ps-summary-card">
              <div className="ps-card-header">
                <div className="ps-card-title-wrap">
                  <ReceiptIcon size={18} className="ps-accent-icon" />
                  <h2 className="ps-card-title">Resumen de cobro</h2>
                </div>
              </div>

              <div className="ps-summary-rows">
                <div className="ps-summary-row">
                  <span>Impresora</span>
                  <strong title={selectedPrinter || 'Sin seleccionar'}>{shortPrinter}</strong>
                </div>
                <div className="ps-summary-row">
                  <span>Hojas a imprimir</span>
                  <strong>
                    {totalSheets} {totalSheets === 1 ? 'hoja' : 'hojas'}
                  </strong>
                </div>
                <div className="ps-summary-row">
                  <span>Modo de tarifa</span>
                  <strong className="ps-text-accent">
                    {pricingMode === 'smart' ? 'Inteligente' : 'Fija'}
                  </strong>
                </div>
                {totalBwImpressions > 0 && (
                  <div className="ps-tier-banner">
                    <span>Escala B/N ({totalBwImpressions} copias)</span>
                    <strong>
                      ${bwTier.rate.toFixed(2)}/u ({bwTier.range})
                    </strong>
                  </div>
                )}
              </div>

              <div className="ps-divider" />

              <div className="ps-summary-rows">
                <div className="ps-summary-row">
                  <span>Subtotal de tinta</span>
                  <strong>${costs.subtotalTinta.toFixed(2)}</strong>
                </div>
                <div className="ps-summary-row">
                  <span>Cargo base</span>
                  <strong>${costs.baseFee.toFixed(2)}</strong>
                </div>
              </div>

              {/* Highlighted Total Box */}
              <div className="ps-total-box">
                <div className="ps-total-info">
                  <span className="ps-total-label">Total a cobrar</span>
                  {isEditingPrice ? (
                    <div className="ps-price-edit-row">
                      <span className="ps-price-currency">$</span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        className="ps-price-edit-input"
                        value={priceCorrectionInput}
                        onChange={(e) => setPriceCorrectionInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleApplyPriceCorrection();
                          if (e.key === 'Escape') setIsEditingPrice(false);
                        }}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="ps-btn ps-btn-primary ps-btn-xs"
                        onClick={handleApplyPriceCorrection}
                      >
                        Guardar
                      </button>
                      <button
                        type="button"
                        className="ps-btn ps-btn-secondary ps-btn-xs"
                        onClick={() => setIsEditingPrice(false)}
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <div className="ps-total-amount">${costs.total.toFixed(2)}</div>
                  )}
                  {correctedTotal !== null && !isEditingPrice && (
                    <span className="ps-total-adjusted">
                      Sugerido: ${costs.calculatedTotal.toFixed(2)} · Ajustado
                    </span>
                  )}
                </div>

                {!isEditingPrice && analysisResults.length > 0 && (
                  <div className="ps-total-actions">
                    <button
                      type="button"
                      className="ps-correct-btn"
                      onClick={() => {
                        setPriceCorrectionInput(costs.total.toFixed(2));
                        setIsEditingPrice(true);
                      }}
                      title="Corregir total (el sistema aprenderá para futuras ocasiones)"
                    >
                      Corregir
                    </button>
                    {correctedTotal !== null && (
                      <button
                        type="button"
                        className="ps-correct-reset"
                        onClick={() => {
                          setCorrectedTotal(null);
                          setPriceCorrectionInput('');
                        }}
                        title="Restablecer precio calculado"
                      >
                        ↺
                      </button>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="ps-btn ps-btn-primary ps-btn-charge"
                disabled={analysisResults.length === 0 || isAnalyzing}
                onClick={handlePrintAndRegister}
              >
                <PrintIcon size={18} />
                <span>Cobrar e imprimir</span>
              </button>

              <div className={`ps-ready-status ${analysisResults.length > 0 ? 'is-ready' : ''}`}>
                {analysisResults.length > 0 ? (
                  <>
                    <CheckIcon size={14} />
                    <span>Listo para imprimir en {shortPrinter}</span>
                  </>
                ) : (
                  <span>Agrega un archivo para habilitar el cobro.</span>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  };

  // ==================== HISTORY / CORTE DIARIO ====================
  const renderHistoryTab = () => (
    <div className="ps-page-view ps-fade-in">
      <header className="ps-job-header">
        <div className="ps-job-heading">
          <span className="ps-eyebrow">CORTE Y REPORTES</span>
          <h1 className="ps-title">Corte diario y reporte</h1>
          <p className="ps-subtitle">
            Resumen de ventas del día, ingresos de tinta y exportación de comprobantes.
          </p>
        </div>
        <div className="ps-job-actions">
          <button
            type="button"
            className="ps-btn ps-btn-secondary ps-btn-lg"
            onClick={handleExportCorteCSV}
          >
            <DownloadIcon size={17} />
            <span>Exportar CSV</span>
          </button>
          <button
            type="button"
            className="ps-btn ps-btn-primary ps-btn-lg"
            onClick={handlePrintCorteTicket}
          >
            <PrintIcon size={17} />
            <span>Imprimir ticket de corte</span>
          </button>
        </div>
      </header>

      <div className="ps-kpi-grid">
        <div className="ps-card ps-kpi-card">
          <span className="ps-kpi-label">Ventas registradas</span>
          <span className="ps-kpi-value accent">{corteSummary.num_ventas || 0}</span>
          <span className="ps-kpi-sub">Operaciones completadas hoy</span>
        </div>
        <div className="ps-card ps-kpi-card">
          <span className="ps-kpi-label">Ingresos de tinta y hojas</span>
          <span className="ps-kpi-value">${(corteSummary.total_tinta || 0).toFixed(2)}</span>
          <span className="ps-kpi-sub">Subtotal sin cargo base</span>
        </div>
        <div className="ps-card ps-kpi-card highlight">
          <span className="ps-kpi-label">Caja total del día</span>
          <span className="ps-kpi-value success">${(corteSummary.total_general || 0).toFixed(2)}</span>
          <span className="ps-kpi-sub">Incluye tinta y cargos base</span>
        </div>
      </div>

      <section className="ps-card ps-table-card">
        <div className="ps-card-header">
          <div className="ps-card-title-wrap">
            <ReportIcon size={18} className="ps-accent-icon" />
            <h2 className="ps-card-title">Historial de ventas</h2>
          </div>
          <span className="ps-pill-badge">
            {corteSales.length} {corteSales.length === 1 ? 'registro' : 'registros'}
          </span>
        </div>

        <div className="ps-table-scroll">
          <table className="ps-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Archivo / Trabajo</th>
                <th>Páginas</th>
                <th>Copias</th>
                <th>Costo tinta</th>
                <th>Cargo base</th>
                <th>Total</th>
                <th>Hora</th>
                <th className="ps-th-right">Acción</th>
              </tr>
            </thead>
            <tbody>
              {corteSales.length === 0 ? (
                <tr>
                  <td colSpan={9} className="ps-table-empty">
                    No hay ventas registradas el día de hoy.
                  </td>
                </tr>
              ) : (
                corteSales.map((sale) => (
                  <tr key={sale.id}>
                    <td className="ps-td-muted">#{sale.id}</td>
                    <td>
                      <div className="ps-table-filename" title={sale.archivo}>
                        {sale.archivo}
                      </div>
                    </td>
                    <td>{sale.paginas}</td>
                    <td>{sale.copias}×</td>
                    <td>${Number(sale.costo_tinta || 0).toFixed(2)}</td>
                    <td>${Number(sale.costo_fijo || 0).toFixed(2)}</td>
                    <td className="ps-td-total">${Number(sale.total || 0).toFixed(2)}</td>
                    <td className="ps-td-muted">
                      {new Date(sale.fecha).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="ps-td-right">
                      <button
                        type="button"
                        className="ps-link-btn"
                        onClick={() => handlePrintHistoryTicket(sale)}
                      >
                        Ver ticket
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );

  return (
    <div className={`ps-shell ${theme === 'light' ? 'theme-light' : 'theme-dark'}`}>
      {/* TOP NAVIGATION BAR (Figma 72px) */}
      <nav className="ps-navbar">
        <div className="ps-brand" onClick={switchToScanTab} role="button" tabIndex={0}>
          <div className="ps-brand-mark">
            <PrintIcon size={20} />
          </div>
          <div className="ps-brand-text">
            <span className="ps-brand-name">PrintStudio Pro</span>
            <span className="ps-brand-sub">Sistema de impresión</span>
          </div>
        </div>

        <div className="ps-nav-pills" role="tablist" aria-label="Módulos principales">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'scan'}
            className={`ps-nav-pill ${activeTab === 'scan' ? 'active' : ''}`}
            onClick={switchToScanTab}
          >
            <ScanIcon size={17} />
            <span>Escáner y precios</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'editor'}
            className={`ps-nav-pill ${activeTab === 'editor' ? 'active' : ''}`}
            onClick={openEditorTab}
          >
            <DocIcon size={17} />
            <span>Editor Word</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            className={`ps-nav-pill ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('history');
              fetchCorteDiario();
            }}
          >
            <ReportIcon size={17} />
            <span>Corte diario y reporte</span>
          </button>
        </div>

        <div className="ps-nav-right">
          <button
            type="button"
            className="ps-server-pill"
            onClick={() => setShowMobileImportModal(true)}
            title="Abrir opciones de servidor móvil y códigos QR"
          >
            <span className="ps-pulse-dot" />
            <span>Servidor móvil activo</span>
          </button>

          <button
            type="button"
            className="ps-theme-btn"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            title={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
            aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          >
            {theme === 'dark' ? <SunIcon size={16} /> : <MoonIcon size={16} />}
          </button>
        </div>
      </nav>

      {/* AUTO-UPDATER BANNER */}
      {updateStatus !== 'idle' && !updateDismissed && (
        <div className={`ps-update-banner status-${updateStatus}`}>
          <div className="ps-update-info">
            <span className="ps-update-dot" />
            <div>
              {updateStatus === 'available' && (
                <>
                  <strong>Nueva versión v{updateVersion} disponible</strong>
                  <span>{updateChangelog || 'Hay una actualización lista para instalar.'}</span>
                </>
              )}
              {updateStatus === 'downloading' && (
                <>
                  <strong>Descargando actualización ({updateProgress}%)</strong>
                  <span>{updateSpeed ? `Velocidad: ${updateSpeed}` : 'Descargando en segundo plano...'}</span>
                </>
              )}
              {updateStatus === 'downloaded' && (
                <>
                  <strong>Actualización v{updateVersion} lista</strong>
                  <span>Reinicia PrintStudio Pro para aplicar los cambios.</span>
                </>
              )}
              {updateStatus === 'error' && (
                <>
                  <strong>Aviso de actualización</strong>
                  <span>No se pudo completar la descarga. Se reintentará más tarde.</span>
                </>
              )}
            </div>
          </div>

          {updateStatus === 'downloading' && (
            <div className="ps-update-progress">
              <div className="ps-update-progress-fill" style={{ width: `${updateProgress}%` }} />
            </div>
          )}

          <div className="ps-update-actions">
            {updateStatus === 'available' && (
              <button type="button" className="ps-btn ps-btn-primary ps-btn-xs" onClick={handleDownloadUpdate}>
                Actualizar ahora
              </button>
            )}
            {updateStatus === 'downloaded' && (
              <button type="button" className="ps-btn ps-btn-primary ps-btn-xs" onClick={handleQuitAndInstall}>
                Reiniciar y aplicar
              </button>
            )}
            {updateStatus !== 'downloading' && (
              <button
                type="button"
                className="ps-icon-close sm"
                onClick={() => setUpdateDismissed(true)}
                aria-label="Cerrar aviso"
              >
                <CloseIcon size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* MAIN CONTENT STAGE */}
      <main className="ps-main">
        {activeTab === 'scan' && renderScanTab()}
        {activeTab === 'history' && renderHistoryTab()}

        {hasOpenedEditor && (
          <div className={`ps-editor-workspace ${activeTab === 'editor' ? 'is-visible' : 'is-hidden'} ${isEditorFullscreen ? 'is-fullscreen' : ''}`}>
            {!isEditorFullscreen && (
              <EditorFilesSidebar
                assets={editorSidebarAssets}
                isSyncing={isSyncingWordCraft}
                onAddFiles={handleSelectFiles}
                onDropExternalFiles={handleAddExternalFilesFromEditorSidebar}
                onCopyImage={handleCopyAssetImage}
                onInsertImage={handleInsertAssetImage}
                onOpenDocument={handleOpenAssetDocument}
                onSyncToPrintManager={handleSyncAndPreviewFromEditor}
              />
            )}
            <WordCraftEditorTab
              ref={wordCraftRef}
              isVisible={activeTab === 'editor'}
              isFullscreen={isEditorFullscreen}
              isSyncing={isSyncingWordCraft}
              onToggleFullscreen={() => setIsEditorFullscreen((prev) => !prev)}
              onSyncAndPreview={handleSyncAndPreviewFromEditor}
              onCanvasDropAsset={handleCanvasDropAsset}
              onDirtyChange={setWordCraftDirty}
            />
          </div>
        )}
      </main>

      {/* BOTTOM STATUS BAR (Figma 36px) */}
      <footer className="ps-statusbar">
        <span>PrintStudio Pro · v{versionManifest.version || '1.2.0'}</span>
        <span>Servidor móvil · Puerto 3500</span>
      </footer>

      {/* FIGMA MODALS */}
      <PricingModal
        isOpen={showPricingModal}
        onClose={() => setShowPricingModal(false)}
        costBase={costBase}
        costBW={costBW}
        costBWHigh={costBWHigh}
        costColor={costColor}
        pricingMode={pricingMode}
        learningModel={learningModel}
        totalBwImpressions={totalBwImpressions}
        onSave={(vals) => {
          setCostBase(vals.costBase);
          setCostBW(vals.costBW);
          setCostBWHigh(vals.costBWHigh);
          setCostColor(vals.costColor);
          setPricingMode(vals.pricingMode);
          setCorrectedTotal(null);
          showToast('Tarifas actualizadas correctamente.', 'success');
        }}
        onResetLearning={handleResetLearning}
      />

      <MobileImportModal
        isOpen={showMobileImportModal}
        onClose={() => setShowMobileImportModal(false)}
        connectionMode={connectionMode}
        setConnectionMode={setConnectionMode}
        hotspotInfo={hotspotInfo}
        isTogglingHotspot={isTogglingHotspot}
        onToggleHotspot={handleToggleHotspot}
        wifiConnectQr={wifiConnectQr}
        hotspotUploadQr={hotspotUploadQr}
        wifiUploadQr={wifiUploadQr}
        tunnelUploadQr={tunnelUploadQr}
        wifiIp={wifiIp}
        hotspotIp={hotspotIp}
        uploadRoute={uploadRoute}
        publicUploadUrl={publicUploadUrl}
        tunnelPassword={tunnelPassword}
        onOpenBigQr={(data) => {
          setBigQrData(data);
          setShowBigQrModal(true);
        }}
        onOpenDualBigQr={openDualBigQrModal}
      />

      <AdvancedSettingsModal
        isOpen={showAdvancedModal}
        onClose={() => setShowAdvancedModal(false)}
        imageLayout={imageLayout}
        fitOption={fitOption}
        selectedRotation={selectedPage?.rotation || 0}
        selectedQuantity={selectedPage?.quantity || 1}
        hasSelectedPage={Boolean(selectedPage)}
        hasAnyPages={analysisResults.length > 0}
        onApply={(vals) => {
          setImageLayout(vals.imageLayout);
          setFitOption(vals.fitOption);
          setPreviewPage(1);
          if (selectedPage) {
            updateSelectedRotation(vals.rotation);
            updateSelectedQuantity(vals.quantity);
          }
          showToast('Ajustes avanzados aplicados.', 'success');
        }}
        onRotateAll={() => rotateAllImages(90)}
        onResetAllRotations={resetAllRotations}
      />

      {/* TICKET / COMPROBANTE MODAL (Figma Confirmation Card style) */}
      {showTicketModal && activeTicketData && (
        <div
          className="ps-modal-backdrop"
          onClick={() => setShowTicketModal(false)}
          role="dialog"
          aria-modal="true"
        >
          <div className="ps-modal ps-ticket-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ps-ticket-top">
              <span className="ps-success-badge">COMPROBANTE REGISTRADO</span>
              <button
                type="button"
                className="ps-icon-close"
                onClick={() => setShowTicketModal(false)}
                aria-label="Cerrar"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <h2 className="ps-modal-title">Comprobante #{activeTicketData.id}</h2>
            <p className="ps-modal-subtitle">
              PrintStudio Pro · {new Date().toLocaleString()}
            </p>

            <div className="ps-ticket-summary-pill">
              <span className="ps-ticket-file" title={activeTicketData.archivo}>
                {activeTicketData.archivo} · {activeTicketData.paginas}{' '}
                {activeTicketData.paginas === 1 ? 'hoja' : 'hojas'} ({activeTicketData.copias}×)
              </span>
              <strong>${Number(activeTicketData.total || 0).toFixed(2)}</strong>
            </div>

            <div className="ps-summary-rows">
              <div className="ps-summary-row">
                <span>Subtotal de tinta</span>
                <strong>${Number(activeTicketData.costo_tinta || 0).toFixed(2)}</strong>
              </div>
              <div className="ps-summary-row">
                <span>Cargo base de servicio</span>
                <strong>${Number(activeTicketData.costo_fijo || 0).toFixed(2)}</strong>
              </div>
            </div>

            {ticketQr && (
              <div className="ps-ticket-qr-box">
                <img src={ticketQr} alt="QR Comprobante Digital" />
                <div className="ps-ticket-qr-text">
                  <strong>Comprobante digital</strong>
                  <span>El cliente puede escanear este QR para ver o guardar su nota en PDF.</span>
                </div>
              </div>
            )}

            <div className="ps-modal-actions">
              <button
                type="button"
                className="ps-btn ps-btn-secondary"
                onClick={() => setShowTicketModal(false)}
              >
                Cerrar
              </button>
              <button
                type="button"
                className="ps-btn ps-btn-primary"
                onClick={handlePhysicalPrint}
              >
                <PrintIcon size={16} />
                <span>Imprimir ticket</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BIG QR COUNTER MODAL */}
      {showBigQrModal && bigQrData && (
        <div
          className="ps-modal-backdrop"
          onClick={() => setShowBigQrModal(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className={`ps-modal ${bigQrData.isDual ? 'ps-modal-wide' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ps-modal-header">
              <div className="ps-modal-title-wrap">
                <div className="ps-modal-icon">
                  <PhoneIcon size={19} />
                </div>
                <h2 className="ps-modal-title">{bigQrData.title}</h2>
              </div>
              <button
                type="button"
                className="ps-icon-close"
                onClick={() => setShowBigQrModal(false)}
                aria-label="Cerrar"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div className="ps-divider" />
            <p className="ps-modal-subtitle">{bigQrData.subtitle}</p>

            {bigQrData.isDual && bigQrData.dualQrs ? (
              <div className="ps-big-qr-dual">
                <div className="ps-big-qr-card">
                  <span className="ps-big-qr-step">{bigQrData.dualQrs.title1}</span>
                  {bigQrData.dualQrs.qr1 ? (
                    <img src={bigQrData.dualQrs.qr1} alt="QR 1 Wi-Fi" />
                  ) : (
                    <div className="ps-qr-placeholder">Zona móvil apagada</div>
                  )}
                  <span className="ps-big-qr-sub">{bigQrData.dualQrs.subtitle1}</span>
                </div>
                <div className="ps-big-qr-card">
                  <span className="ps-big-qr-step">{bigQrData.dualQrs.title2}</span>
                  {bigQrData.dualQrs.qr2 ? (
                    <img src={bigQrData.dualQrs.qr2} alt="QR 2 Subir" />
                  ) : (
                    <div className="ps-qr-placeholder">Sin QR disponible</div>
                  )}
                  <span className="ps-big-qr-sub">{bigQrData.dualQrs.subtitle2}</span>
                </div>
              </div>
            ) : (
              <div className="ps-qr-centered-card">
                {bigQrData.qr && <img src={bigQrData.qr} alt="Código QR grande" className="ps-qr-img lg" />}
                {bigQrData.helpText && <span className="ps-pill-badge">{bigQrData.helpText}</span>}
              </div>
            )}

            {bigQrData.tipText && (
              <div className="ps-alert-card warning">
                <div className="ps-alert-body">
                  <div className="ps-alert-desc">{bigQrData.tipText}</div>
                </div>
              </div>
            )}

            <div className="ps-modal-actions">
              <button
                type="button"
                className="ps-btn ps-btn-primary"
                onClick={() => setShowBigQrModal(false)}
              >
                Cerrar vista grande
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      {toastMessage && (
        <div className={`ps-toast ps-toast-${toastMessage.type}`} role="status">
          <span className="ps-toast-dot" />
          <span>{toastMessage.text}</span>
          <button
            type="button"
            className="ps-toast-close"
            onClick={() => setToastMessage(null)}
            aria-label="Cerrar notificación"
          >
            <CloseIcon size={14} />
          </button>
        </div>
      )}
    </div>
  );
};

export default App;
