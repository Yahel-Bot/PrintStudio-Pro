import React, { useState, useEffect, useCallback, useRef, useImperativeHandle, forwardRef } from 'react';
import { PrintIcon, FitIcon, RefreshIcon } from './Icons';

export interface RenderedWordCraftPage {
  pageIndex: number;
  base64Png: string;
}

export interface WordCraftRenderResponse {
  ok: boolean;
  title?: string;
  dirty?: boolean;
  pages: RenderedWordCraftPage[];
  error?: string;
}

export interface WordCraftEditorHandle {
  renderPages: () => Promise<WordCraftRenderResponse>;
  insertImageFromPath: (filePath: string) => Promise<boolean>;
  openDocumentFromPath: (filePath: string) => Promise<boolean>;
  isReady: () => boolean;
}

interface WordCraftEditorTabProps {
  isVisible: boolean;
  isFullscreen: boolean;
  isSyncing: boolean;
  serverPort?: number;
  onToggleFullscreen: () => void;
  onSyncAndPreview: () => void;
  onCanvasDropAsset?: (asset: { path: string; name: string; isImage: boolean; isEditableDoc: boolean }) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

export const WordCraftEditorTab = forwardRef<WordCraftEditorHandle, WordCraftEditorTabProps>(({
  isVisible,
  isFullscreen,
  isSyncing,
  serverPort = 3500,
  onToggleFullscreen,
  onSyncAndPreview,
  onCanvasDropAsset,
  onDirtyChange,
}, ref) => {
  const [useWebGL, setUseWebGL] = useState<boolean>(false);
  const [reloadKey, setReloadKey] = useState<number>(0);
  const [isAvailable, setIsAvailable] = useState<boolean | null>(null);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [editorReady, setEditorReady] = useState<boolean>(false);
  const [isDirty, setIsDirty] = useState<boolean>(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const pendingRequests = useRef<Map<string, (data: any) => void>>(new Map());
  const readyRef = useRef<boolean>(false);
  const onCanvasDropRef = useRef(onCanvasDropAsset);
  const onDirtyChangeRef = useRef(onDirtyChange);

  useEffect(() => {
    onCanvasDropRef.current = onCanvasDropAsset;
  }, [onCanvasDropAsset]);

  useEffect(() => {
    onDirtyChangeRef.current = onDirtyChange;
  }, [onDirtyChange]);

  const baseUrl = `http://127.0.0.1:${serverPort}/wordcraft/`;
  const iframeSrc = useWebGL ? `${baseUrl}?webgl` : baseUrl;

  const checkAvailability = useCallback(async () => {
    try {
      const response = await fetch(`http://127.0.0.1:${serverPort}/wordcraft/status`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        setIsAvailable(false);
        return;
      }
      const data = await response.json();
      setIsAvailable(Boolean(data?.available));
    } catch {
      setIsAvailable(false);
    }
  }, [serverPort]);

  useEffect(() => {
    checkAvailability();
  }, [checkAvailability, reloadKey]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;
      if (!data.type.startsWith('printstudio:')) return;

      if (data.type === 'printstudio:ready') {
        readyRef.current = true;
        setEditorReady(true);
        setIsLoaded(true);
        return;
      }

      if (data.type === 'printstudio:dirty') {
        const dirty = Boolean(data.dirty);
        setIsDirty(dirty);
        onDirtyChangeRef.current?.(dirty);
        return;
      }

      if (data.type === 'printstudio:canvas-drop' && data.file) {
        onCanvasDropRef.current?.(data.file);
        return;
      }

      if (data.requestId && pendingRequests.current.has(data.requestId)) {
        const resolve = pendingRequests.current.get(data.requestId)!;
        pendingRequests.current.delete(data.requestId);
        resolve(data);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const sendToIframe = useCallback((payload: Record<string, any>, timeoutMs = 20000): Promise<any> => {
    return new Promise((resolve) => {
      const target = iframeRef.current?.contentWindow;
      if (!target) {
        return resolve({ ok: false, error: 'El editor aún no está listo.' });
      }
      const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const timer = window.setTimeout(() => {
        if (pendingRequests.current.has(requestId)) {
          pendingRequests.current.delete(requestId);
          resolve({ ok: false, error: 'Tiempo de espera agotado al comunicar con el editor.' });
        }
      }, timeoutMs);

      pendingRequests.current.set(requestId, (response) => {
        window.clearTimeout(timer);
        resolve(response);
      });

      target.postMessage({ ...payload, requestId }, '*');
    });
  }, []);

  useImperativeHandle(ref, () => ({
    isReady: () => readyRef.current,

    renderPages: async (): Promise<WordCraftRenderResponse> => {
      if (!iframeRef.current?.contentWindow) {
        return { ok: false, pages: [], error: 'Editor no inicializado' };
      }
      const res = await sendToIframe({ type: 'printstudio:render-pages', scale: 2.0 }, 25000);
      return {
        ok: Boolean(res?.ok),
        title: res?.title,
        dirty: res?.dirty,
        pages: Array.isArray(res?.pages) ? res.pages : [],
        error: res?.error,
      };
    },

    insertImageFromPath: async (filePath: string): Promise<boolean> => {
      if (!window.electronAPI?.readFileBytes) return false;
      const fileData = await window.electronAPI.readFileBytes(filePath, { asPng: true });
      if (!fileData?.success || !fileData.base64) return false;
      const res = await sendToIframe({
        type: 'printstudio:insert-image',
        base64Png: fileData.base64,
      });
      return Boolean(res?.ok);
    },

    openDocumentFromPath: async (filePath: string): Promise<boolean> => {
      if (!window.electronAPI?.readFileBytes) return false;
      const fileData = await window.electronAPI.readFileBytes(filePath);
      if (!fileData?.success || !fileData.base64) return false;
      const binary = atob(fileData.base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const res = await sendToIframe({
        type: 'printstudio:open-file',
        name: fileData.name,
        bytes,
      });
      return Boolean(res?.ok);
    },
  }), [sendToIframe]);

  const handleToggleRenderer = () => {
    readyRef.current = false;
    setEditorReady(false);
    setIsLoaded(false);
    setUseWebGL((prev) => !prev);
  };

  const handleReload = () => {
    readyRef.current = false;
    setEditorReady(false);
    setIsLoaded(false);
    setIsAvailable(null);
    setReloadKey((prev) => prev + 1);
  };

  return (
    <div
      className={`ps-card ps-editor-frame ${isVisible ? 'is-visible' : 'is-hidden'}`}
      aria-hidden={!isVisible}
    >
      <div className="ps-editor-toolbar">
        <div className="ps-editor-status">
          <span
            className={`ps-status-dot ${
              isAvailable === false
                ? 'error'
                : editorReady || isLoaded
                  ? 'ready'
                  : 'loading'
            }`}
          />
          <span>
            {isAvailable === false
              ? 'Editor WordCraft no disponible'
              : editorReady || isLoaded
                ? isDirty
                  ? 'Documento modificado — al volver al Escáner se actualizará la vista previa y el precio'
                  : 'WordCraft listo — tus cambios se conservan al cambiar de pestaña'
                : 'Cargando editor WordCraft...'}
          </span>
        </div>

        <div className="ps-editor-actions">
          <button
            type="button"
            className="ps-btn ps-btn-primary ps-btn-sm"
            disabled={isSyncing}
            onClick={onSyncAndPreview}
            title="Sincronizar páginas del editor con el Escáner para ver vista previa y calcular precio"
          >
            <PrintIcon size={14} />
            <span>{isSyncing ? 'Sincronizando...' : 'Vista previa y precio'}</span>
          </button>
          <button
            type="button"
            className="ps-btn ps-btn-secondary ps-btn-sm"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Mostrar panel lateral de archivos' : 'Ocultar panel lateral para editar a pantalla completa'}
          >
            <FitIcon size={14} />
            <span>{isFullscreen ? 'Mostrar panel' : 'Pantalla completa'}</span>
          </button>
          <button
            type="button"
            className="ps-btn ps-btn-secondary ps-btn-sm"
            onClick={handleToggleRenderer}
            title="Cambiar entre aceleración WebGPU automática y modo compatible WebGL2"
          >
            <span>{useWebGL ? 'WebGL2' : 'WebGPU'}</span>
          </button>
          <button
            type="button"
            className="ps-icon-btn"
            onClick={handleReload}
            title="Recargar el editor"
            aria-label="Recargar el editor"
          >
            <RefreshIcon size={15} />
          </button>
        </div>
      </div>

      {isAvailable === false ? (
        <div className="ps-editor-fallback">
          <h3>No se encontraron los archivos del editor WordCraft</h3>
          <p>
            Verifica que la carpeta <code>wordcraft-web/</code> esté compilada y disponible en la
            instalación de PrintStudio Pro.
          </p>
          <button
            type="button"
            className="ps-btn ps-btn-primary"
            onClick={handleReload}
          >
            <RefreshIcon size={15} />
            <span>Reintentar</span>
          </button>
        </div>
      ) : (
        <iframe
          ref={iframeRef}
          key={`${reloadKey}-${useWebGL ? 'webgl' : 'auto'}`}
          src={iframeSrc}
          title="WordCraft Editor"
          className="ps-editor-iframe"
          allow="fullscreen; clipboard-read; clipboard-write; local-fonts"
          allowFullScreen
          onLoad={() => setIsLoaded(true)}
        />
      )}
    </div>
  );
});

WordCraftEditorTab.displayName = 'WordCraftEditorTab';
