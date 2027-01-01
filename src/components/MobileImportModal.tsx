import React, { useEffect } from 'react';
import { PhoneIcon, CloseIcon, WifiIcon, QrIcon } from './Icons';

interface HotspotInfo {
  supported: boolean;
  state: string;
  ssid?: string;
  password?: string;
  clients?: number;
  ip?: string;
}

interface BigQrPayload {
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
}

interface MobileImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  connectionMode: 'hotspot' | 'wifi' | 'internet';
  setConnectionMode: (mode: 'hotspot' | 'wifi' | 'internet') => void;
  hotspotInfo: HotspotInfo | null;
  isTogglingHotspot: boolean;
  onToggleHotspot: () => void;
  wifiConnectQr: string;
  hotspotUploadQr: string;
  wifiUploadQr: string;
  tunnelUploadQr: string;
  wifiIp: string;
  hotspotIp: string;
  uploadRoute: string;
  publicUploadUrl: string;
  tunnelPassword: string;
  onOpenBigQr: (data: BigQrPayload) => void;
  onOpenDualBigQr: () => void;
}

export const MobileImportModal: React.FC<MobileImportModalProps> = ({
  isOpen,
  onClose,
  connectionMode,
  setConnectionMode,
  hotspotInfo,
  isTogglingHotspot,
  onToggleHotspot,
  wifiConnectQr,
  hotspotUploadQr,
  wifiUploadQr,
  tunnelUploadQr,
  wifiIp,
  hotspotIp,
  uploadRoute,
  publicUploadUrl,
  tunnelPassword,
  onOpenBigQr,
  onOpenDualBigQr,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isHotspotOn = hotspotInfo?.state === 'On';

  return (
    <div className="ps-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="mobile-import-title">
      <div className="ps-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ps-modal-header">
          <div className="ps-modal-title-wrap">
            <div className="ps-modal-icon">
              <PhoneIcon size={19} />
            </div>
            <h2 id="mobile-import-title" className="ps-modal-title">Importar desde celular</h2>
          </div>
          <button type="button" className="ps-icon-close" onClick={onClose} aria-label="Cerrar">
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="ps-divider" />

        <p className="ps-modal-subtitle">
          Elige una conexión para enviar archivos al trabajo de impresión.
        </p>

        {/* Connection mode segmented control */}
        <div className="ps-segmented ps-segmented-modal" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={connectionMode === 'hotspot'}
            className={`ps-seg-btn ${connectionMode === 'hotspot' ? 'active' : ''}`}
            onClick={() => setConnectionMode('hotspot')}
          >
            Sin Wi-Fi
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={connectionMode === 'wifi'}
            className={`ps-seg-btn ${connectionMode === 'wifi' ? 'active' : ''}`}
            onClick={() => setConnectionMode('wifi')}
          >
            Wi-Fi local
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={connectionMode === 'internet'}
            className={`ps-seg-btn ${connectionMode === 'internet' ? 'active' : ''}`}
            onClick={() => setConnectionMode('internet')}
          >
            Datos
          </button>
        </div>

        {connectionMode === 'hotspot' && (
          <div className="ps-mobile-section">
            <div className={`ps-alert-card ${isHotspotOn ? 'success' : 'warning'}`}>
              <div className="ps-alert-icon">
                <WifiIcon size={18} />
              </div>
              <div className="ps-alert-body">
                <div className="ps-alert-title">
                  {isHotspotOn
                    ? `Zona móvil activa · ${hotspotInfo?.ssid || 'PrintStudio'}`
                    : 'Zona móvil de esta PC inactiva'}
                </div>
                <div className="ps-alert-desc">
                  {isHotspotOn
                    ? `${hotspotInfo?.password ? `Clave: ${hotspotInfo.password} · ` : ''}${hotspotInfo?.clients || 0} ${(hotspotInfo?.clients || 0) === 1 ? 'dispositivo conectado' : 'dispositivos conectados'}`
                    : 'Actívala para continuar sin Wi-Fi.'}
                </div>
              </div>
            </div>

            <div className="ps-mobile-action-row">
              <button
                type="button"
                className={`ps-btn ${isHotspotOn ? 'ps-btn-secondary' : 'ps-btn-primary'}`}
                onClick={onToggleHotspot}
                disabled={isTogglingHotspot}
              >
                {isTogglingHotspot
                  ? 'Cambiando estado...'
                  : isHotspotOn
                    ? 'Desactivar zona móvil'
                    : 'Activar zona móvil'}
              </button>
              {isHotspotOn && (wifiConnectQr || hotspotUploadQr) && (
                <button
                  type="button"
                  className="ps-btn ps-btn-soft"
                  onClick={onOpenDualBigQr}
                >
                  Ver QRs en grande
                </button>
              )}
            </div>

            {/* Step 1 */}
            <div
              className={`ps-qr-step-card ${isHotspotOn && wifiConnectQr ? 'clickable' : ''}`}
              onClick={() => {
                if (isHotspotOn && wifiConnectQr) {
                  onOpenBigQr({
                    title: 'Paso 1: Conectar al Wi-Fi de la PC',
                    subtitle: `Escanea con la cámara de tu teléfono para conectarte automáticamente a la red "${hotspotInfo?.ssid || 'de la PC'}". No requiere internet ni router externo.`,
                    qr: wifiConnectQr,
                    helpText: hotspotInfo?.password ? `Contraseña de red: ${hotspotInfo.password}` : undefined,
                    tipText: 'Si tu celular pregunta "¿Mantener conexión sin internet?", selecciona SÍ para vincularlo a la PC.',
                  });
                }
              }}
            >
              <div className="ps-qr-step-thumb">
                {isHotspotOn && wifiConnectQr ? (
                  <img src={wifiConnectQr} alt="QR Conectar Wi-Fi" />
                ) : (
                  <QrIcon size={19} />
                )}
              </div>
              <div className="ps-qr-step-text">
                <div className="ps-qr-step-title">1. Conecta el celular</div>
                <div className="ps-qr-step-desc">
                  Escanea el primer QR para conectarte a la zona móvil de la PC.
                </div>
              </div>
            </div>

            {/* Step 2 */}
            <div
              className={`ps-qr-step-card ${isHotspotOn && hotspotUploadQr ? 'clickable' : ''}`}
              onClick={() => {
                if (isHotspotOn && hotspotUploadQr) {
                  onOpenBigQr({
                    title: 'Paso 2: Subir Archivos a la PC',
                    subtitle: 'Abre la página web de subida en tu teléfono móvil para enviar tus fotos o documentos a imprimir.',
                    qr: hotspotUploadQr,
                    helpText: `Enlace directo: http://${hotspotIp}:3500${uploadRoute}`,
                    tipText: 'Si tienes datos móviles (4G/5G) activos y no carga, desactívalos temporalmente para navegar por la red local de la PC.',
                  });
                }
              }}
            >
              <div className="ps-qr-step-thumb">
                {isHotspotOn && hotspotUploadQr ? (
                  <img src={hotspotUploadQr} alt="QR Subir Archivos" />
                ) : (
                  <QrIcon size={19} />
                )}
              </div>
              <div className="ps-qr-step-text">
                <div className="ps-qr-step-title">2. Envía tus archivos</div>
                <div className="ps-qr-step-desc">
                  Escanea el segundo QR para abrir la página de carga.
                </div>
              </div>
            </div>

            <p className="ps-field-hint">
              {isHotspotOn
                ? 'Haz clic en cualquier código QR para mostrarlo en tamaño grande al cliente.'
                : 'Los códigos QR aparecerán cuando se active la zona móvil.'}
            </p>
          </div>
        )}

        {connectionMode === 'wifi' && (
          <div className="ps-mobile-section">
            <div className="ps-qr-centered-card">
              {wifiUploadQr ? (
                <button
                  type="button"
                  className="ps-qr-big-btn"
                  onClick={() =>
                    onOpenBigQr({
                      title: 'Subir desde la Misma Red Wi-Fi',
                      subtitle: 'Celular y computadora deben estar conectados a la misma red Wi-Fi o módem.',
                      qr: wifiUploadQr,
                      helpText: `Enlace local: http://${wifiIp || 'localhost'}:3500${uploadRoute}`,
                    })
                  }
                  title="Ampliar código QR"
                >
                  <img src={wifiUploadQr} alt="QR Wi-Fi local" className="ps-qr-img" />
                </button>
              ) : (
                <div className="ps-qr-placeholder">
                  <QrIcon size={28} />
                  <span>Sin red Wi-Fi detectada</span>
                </div>
              )}
              <div className="ps-qr-caption">
                Escanea si tu celular y esta PC están en el <strong>mismo Wi-Fi</strong>.
              </div>
              <span className="ps-pill-badge">IP: {wifiIp || 'No conectada'}</span>
            </div>
          </div>
        )}

        {connectionMode === 'internet' && (
          <div className="ps-mobile-section">
            <div className="ps-qr-centered-card">
              {tunnelUploadQr ? (
                <button
                  type="button"
                  className="ps-qr-big-btn"
                  onClick={() =>
                    onOpenBigQr({
                      title: 'Subir por Datos Móviles / Internet',
                      subtitle: 'Para clientes con datos móviles (4G/5G) desde cualquier red.',
                      qr: tunnelUploadQr,
                      helpText: tunnelPassword
                        ? `Si la página solicita contraseña o IP, escribe: ${tunnelPassword}`
                        : publicUploadUrl,
                    })
                  }
                  title="Ampliar código QR"
                >
                  <img src={tunnelUploadQr} alt="QR Internet Túnel" className="ps-qr-img" />
                </button>
              ) : (
                <div className="ps-qr-placeholder">
                  <QrIcon size={28} />
                  <span>Generando túnel público...</span>
                </div>
              )}
              <div className="ps-qr-caption">
                Escanea desde cualquier red o datos móviles 4G/5G.
              </div>
              {tunnelPassword && (
                <span className="ps-pill-badge">Clave túnel: {tunnelPassword}</span>
              )}
            </div>
          </div>
        )}

        <div className="ps-modal-actions">
          <button type="button" className="ps-btn ps-btn-secondary" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
