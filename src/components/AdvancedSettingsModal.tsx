import React, { useState, useEffect } from 'react';
import { SlidersIcon, CloseIcon, ChevronDownIcon } from './Icons';

interface AdvancedSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  imageLayout: number;
  fitOption: 'fit' | 'fill';
  selectedRotation: number;
  selectedQuantity: number;
  hasSelectedPage: boolean;
  hasAnyPages: boolean;
  onApply: (values: {
    imageLayout: number;
    fitOption: 'fit' | 'fill';
    rotation: number;
    quantity: number;
  }) => void;
  onRotateAll: () => void;
  onResetAllRotations: () => void;
}

export const AdvancedSettingsModal: React.FC<AdvancedSettingsModalProps> = ({
  isOpen,
  onClose,
  imageLayout,
  fitOption,
  selectedRotation,
  selectedQuantity,
  hasSelectedPage,
  hasAnyPages,
  onApply,
  onRotateAll,
  onResetAllRotations,
}) => {
  const [draftLayout, setDraftLayout] = useState(imageLayout);
  const [draftFit, setDraftFit] = useState<'fit' | 'fill'>(fitOption);
  const [draftRotation, setDraftRotation] = useState(selectedRotation);
  const [draftQuantity, setDraftQuantity] = useState(selectedQuantity);

  useEffect(() => {
    if (isOpen) {
      setDraftLayout(imageLayout);
      setDraftFit(fitOption);
      setDraftRotation(((selectedRotation % 360) + 360) % 360);
      setDraftQuantity(Math.max(1, selectedQuantity));
    }
  }, [isOpen, imageLayout, fitOption, selectedRotation, selectedQuantity]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleApply = () => {
    onApply({
      imageLayout: draftLayout,
      fitOption: draftFit,
      rotation: draftRotation,
      quantity: Math.max(1, draftQuantity),
    });
    onClose();
  };

  return (
    <div className="ps-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="advanced-modal-title">
      <div className="ps-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ps-modal-header">
          <div className="ps-modal-title-wrap">
            <div className="ps-modal-icon">
              <SlidersIcon size={19} />
            </div>
            <h2 id="advanced-modal-title" className="ps-modal-title">Ajustes avanzados</h2>
          </div>
          <button type="button" className="ps-icon-close" onClick={onClose} aria-label="Cerrar">
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="ps-divider" />

        <p className="ps-modal-subtitle">
          Controla cómo se distribuyen y ajustan las imágenes en cada hoja.
        </p>

        <div className="ps-field">
          <label className="ps-label" htmlFor="ps-layout-select">Diseño de página</label>
          <div className="ps-select-wrap">
            <select
              id="ps-layout-select"
              className="ps-select"
              value={draftLayout}
              onChange={(e) => setDraftLayout(parseInt(e.target.value, 10) || 1)}
            >
              <option value={1}>1 foto · Página completa (1 × 1)</option>
              <option value={2}>2 fotos por hoja (1 × 2)</option>
              <option value={3}>3 fotos por hoja (1 × 3)</option>
              <option value={4}>4 fotos por hoja (2 × 2 / 3.5×5")</option>
              <option value={5}>5 fotos por hoja</option>
              <option value={6}>6 fotos por hoja (2 × 3 / 4×6")</option>
              <option value={7}>7 fotos por hoja</option>
              <option value={8}>8 fotos por hoja</option>
              <option value={9}>9 fotos · Billetera (3 × 3)</option>
              <option value={10}>10 fotos por hoja (2 × 5)</option>
              <option value={35}>35 fotos · Hoja de contactos</option>
            </select>
            <ChevronDownIcon size={15} className="ps-select-chev" />
          </div>
        </div>

        <div className="ps-field">
          <label className="ps-label" htmlFor="ps-fit-select">Ajuste en la celda</label>
          <div className="ps-select-wrap">
            <select
              id="ps-fit-select"
              className="ps-select"
              value={draftFit}
              onChange={(e) => setDraftFit(e.target.value as 'fit' | 'fill')}
            >
              <option value="fit">Ajustar (completa sin recortar)</option>
              <option value="fill">Rellenar celda (sin bordes)</option>
            </select>
            <ChevronDownIcon size={15} className="ps-select-chev" />
          </div>
        </div>

        <div className="ps-divider" />

        <div className="ps-section-row">
          <span className="ps-section-heading">Imagen seleccionada</span>
          {hasAnyPages && (
            <div className="ps-inline-links">
              <button type="button" className="ps-link-btn" onClick={onRotateAll}>
                Rotar todas +90°
              </button>
              <button type="button" className="ps-link-btn" onClick={onResetAllRotations}>
                Restablecer todas
              </button>
            </div>
          )}
        </div>

        <div className="ps-form-grid-2">
          <div className="ps-field">
            <label className="ps-label" htmlFor="ps-rot-select">Rotación</label>
            <div className="ps-select-wrap">
              <select
                id="ps-rot-select"
                className="ps-select"
                value={draftRotation}
                disabled={!hasSelectedPage}
                onChange={(e) => setDraftRotation(parseInt(e.target.value, 10) || 0)}
              >
                <option value={0}>0°</option>
                <option value={90}>90° (Derecha)</option>
                <option value={180}>180° (Invertido)</option>
                <option value={270}>270° (Izquierda)</option>
              </select>
              <ChevronDownIcon size={15} className="ps-select-chev" />
            </div>
          </div>

          <div className="ps-field">
            <label className="ps-label" htmlFor="ps-qty-input">Cantidad</label>
            <input
              id="ps-qty-input"
              type="number"
              className="ps-input"
              min={1}
              disabled={!hasSelectedPage}
              value={draftQuantity}
              onChange={(e) => setDraftQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))}
            />
          </div>
        </div>

        <p className="ps-field-hint">
          La rotación y la cantidad afectan solo a la imagen seleccionada.
        </p>

        <div className="ps-modal-actions">
          <button type="button" className="ps-btn ps-btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="ps-btn ps-btn-primary" onClick={handleApply}>
            Aplicar ajustes
          </button>
        </div>
      </div>
    </div>
  );
};
