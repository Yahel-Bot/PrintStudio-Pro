import React from 'react';
import { FolderIcon, UploadIcon, ImageIcon, DocIcon, CopyIcon, PlusIcon, PrintIcon } from './Icons';

export interface EditorSidebarAsset {
  path: string;
  name: string;
  imagePath?: string;
  isImage: boolean;
  isEditableDoc: boolean;
}

interface EditorFilesSidebarProps {
  assets: EditorSidebarAsset[];
  isSyncing: boolean;
  onAddFiles: () => void;
  onDropExternalFiles: (filePaths: string[]) => void;
  onCopyImage: (filePath: string) => void;
  onInsertImage: (filePath: string) => void;
  onOpenDocument: (filePath: string) => void;
  onSyncToPrintManager: () => void;
}

export const EditorFilesSidebar: React.FC<EditorFilesSidebarProps> = ({
  assets,
  isSyncing,
  onAddFiles,
  onDropExternalFiles,
  onCopyImage,
  onInsertImage,
  onOpenDocument,
  onSyncToPrintManager,
}) => {
  const [isDragOver, setIsDragOver] = React.useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (!e.dataTransfer?.files?.length) return;
    const droppedPaths: string[] = [];
    for (let i = 0; i < e.dataTransfer.files.length; i++) {
      const f = e.dataTransfer.files[i];
      const p = window.electronAPI?.getPathForFile ? window.electronAPI.getPathForFile(f) : '';
      if (p) droppedPaths.push(p);
    }
    if (droppedPaths.length > 0) {
      onDropExternalFiles(droppedPaths);
    }
  };

  return (
    <aside
      className={`ps-card ps-editor-sidebar ${isDragOver ? 'is-drag-over' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="ps-card-header">
        <div className="ps-card-title-wrap">
          <FolderIcon size={18} className="ps-accent-icon" />
          <h3 className="ps-card-title">Archivos</h3>
        </div>
        <span className="ps-pill-badge">
          {assets.length} {assets.length === 1 ? 'archivo' : 'archivos'}
        </span>
      </div>

      <p className="ps-editor-sidebar-hint">
        Arrastra una imagen al editor, insértala con un clic o cópiala para pegar con <strong>Ctrl+V</strong>.
      </p>

      <button
        type="button"
        className="ps-btn ps-btn-primary ps-btn-full"
        onClick={onAddFiles}
      >
        <UploadIcon size={16} />
        <span>Subir archivos</span>
      </button>

      <div className="ps-editor-asset-list">
        {assets.length === 0 ? (
          <div className="ps-editor-empty">
            <div className="ps-empty-icon-box sm">
              <ImageIcon size={22} />
            </div>
            <div className="ps-editor-empty-title">Sin archivos todavía</div>
            <div className="ps-editor-empty-desc">
              Sube archivos, arrástralos aquí o recíbelos desde el celular.
            </div>
          </div>
        ) : (
          assets.map((asset) => (
            <div
              key={asset.path}
              className="ps-editor-asset-card"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'copy';
                e.dataTransfer.setData(
                  'application/x-printstudio-file',
                  JSON.stringify({
                    path: asset.path,
                    name: asset.name,
                    isImage: asset.isImage,
                    isEditableDoc: asset.isEditableDoc,
                  })
                );
              }}
              title={`Arrastra "${asset.name}" al editor o usa los botones`}
            >
              <div className="ps-editor-asset-thumb">
                {asset.imagePath ? (
                  <img src={asset.imagePath} alt={asset.name} draggable={false} />
                ) : (
                  <DocIcon size={18} />
                )}
              </div>

              <div className="ps-editor-asset-meta">
                <div className="ps-editor-asset-name" title={asset.name}>
                  {asset.name}
                </div>
                <div className="ps-editor-asset-actions">
                  {asset.isImage && (
                    <>
                      <button
                        type="button"
                        className="ps-chip-btn primary"
                        onClick={() => onInsertImage(asset.path)}
                        title="Insertar esta imagen directamente en el documento"
                      >
                        <PlusIcon size={12} />
                        <span>Insertar</span>
                      </button>
                      <button
                        type="button"
                        className="ps-chip-btn"
                        onClick={() => onCopyImage(asset.path)}
                        title="Copiar imagen al portapapeles (Ctrl+V en el editor)"
                      >
                        <CopyIcon size={12} />
                        <span>Copiar</span>
                      </button>
                    </>
                  )}
                  {asset.isEditableDoc && (
                    <button
                      type="button"
                      className="ps-chip-btn primary"
                      onClick={() => onOpenDocument(asset.path)}
                      title="Abrir este documento en WordCraft"
                    >
                      <DocIcon size={12} />
                      <span>Abrir</span>
                    </button>
                  )}
                  {!asset.isImage && !asset.isEditableDoc && asset.imagePath && (
                    <button
                      type="button"
                      className="ps-chip-btn"
                      onClick={() => onCopyImage(asset.path)}
                      title="Copiar vista al portapapeles"
                    >
                      <CopyIcon size={12} />
                      <span>Copiar</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="ps-editor-sidebar-footer">
        <button
          type="button"
          className="ps-btn ps-btn-soft ps-btn-full"
          disabled={isSyncing}
          onClick={onSyncToPrintManager}
        >
          <PrintIcon size={16} />
          <span>{isSyncing ? 'Generando vista previa...' : 'Ver vista previa y precio'}</span>
        </button>
      </div>
    </aside>
  );
};
