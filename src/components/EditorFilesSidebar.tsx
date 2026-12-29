import React from 'react';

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
    <div
      className={`editor-sidebar-panel ${isDragOver ? 'drag-over' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="sidebar-group">
        <span className="sidebar-title">ARCHIVOS PARA EL EDITOR</span>
        <p className="editor-sidebar-hint">
          Arrastra una imagen al editor, insértala con un clic o cópiala para pegar con <strong>Ctrl+V</strong>.
        </p>
        <button
          type="button"
          className="button button-primary"
          style={{ width: '100%', padding: '8px 10px', fontSize: '12px' }}
          onClick={onAddFiles}
        >
          ➕ Subir imágenes o documentos
        </button>
      </div>

      <div className="editor-sidebar-list">
        {assets.length === 0 ? (
          <div className="editor-sidebar-empty">
            <span style={{ fontSize: '26px', opacity: 0.7 }}>🖼️</span>
            <div>No hay archivos subidos todavía.</div>
            <small>Sube desde el botón, arrastra aquí o recibe por QR móvil.</small>
          </div>
        ) : (
          assets.map((asset) => (
            <div
              key={asset.path}
              className="editor-asset-card"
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
              <div className="editor-asset-thumb">
                {asset.imagePath ? (
                  <img src={asset.imagePath} alt={asset.name} draggable={false} />
                ) : (
                  <span className="editor-asset-icon">
                    {asset.isEditableDoc ? '📝' : '📄'}
                  </span>
                )}
              </div>

              <div className="editor-asset-meta">
                <div className="editor-asset-name" title={asset.name}>
                  {asset.name}
                </div>
                <div className="editor-asset-actions">
                  {asset.isImage && (
                    <>
                      <button
                        type="button"
                        className="editor-asset-btn primary"
                        onClick={() => onInsertImage(asset.path)}
                        title="Insertar esta imagen directamente en el documento"
                      >
                        ➕ Insertar
                      </button>
                      <button
                        type="button"
                        className="editor-asset-btn"
                        onClick={() => onCopyImage(asset.path)}
                        title="Copiar imagen al portapapeles (Ctrl+V en el editor)"
                      >
                        📋 Copiar
                      </button>
                    </>
                  )}
                  {asset.isEditableDoc && (
                    <button
                      type="button"
                      className="editor-asset-btn primary"
                      onClick={() => onOpenDocument(asset.path)}
                      title="Abrir este documento en WordCraft"
                    >
                      📄 Abrir
                    </button>
                  )}
                  {!asset.isImage && !asset.isEditableDoc && asset.imagePath && (
                    <button
                      type="button"
                      className="editor-asset-btn"
                      onClick={() => onCopyImage(asset.path)}
                      title="Copiar vista al portapapeles"
                    >
                      📋 Copiar
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="editor-sidebar-footer">
        <button
          type="button"
          className="button button-secondary"
          style={{ width: '100%', padding: '9px 10px', fontSize: '12px' }}
          disabled={isSyncing}
          onClick={onSyncToPrintManager}
        >
          {isSyncing ? '⏳ Generando vista previa...' : '🖨️ Ver vista previa y precio'}
        </button>
      </div>
    </div>
  );
};
