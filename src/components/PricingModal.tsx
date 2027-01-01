import React, { useState, useEffect } from 'react';
import { TagIcon, CloseIcon, ChevronDownIcon } from './Icons';

interface LearningModel {
  tier1_rate: number;
  tier2_rate: number;
  tier3_rate: number;
  tier4_rate: number;
  color_rate: number;
  color_high_rate: number;
  cost_bw_high: number;
  cost_base: number;
  tuning_factor: number;
  total_corrections: number;
}

interface PricingModalProps {
  isOpen: boolean;
  onClose: () => void;
  costBase: number;
  costBW: number;
  costBWHigh: number;
  costColor: number;
  pricingMode: 'fixed' | 'smart';
  learningModel: LearningModel;
  totalBwImpressions: number;
  onSave: (values: {
    costBase: number;
    costBW: number;
    costBWHigh: number;
    costColor: number;
    pricingMode: 'fixed' | 'smart';
  }) => void;
  onResetLearning: () => void;
}

export const PricingModal: React.FC<PricingModalProps> = ({
  isOpen,
  onClose,
  costBase,
  costBW,
  costBWHigh,
  costColor,
  pricingMode,
  learningModel,
  totalBwImpressions,
  onSave,
  onResetLearning,
}) => {
  const [draftBase, setDraftBase] = useState(costBase);
  const [draftBW, setDraftBW] = useState(costBW);
  const [draftBWHigh, setDraftBWHigh] = useState(costBWHigh);
  const [draftColor, setDraftColor] = useState(costColor);
  const [draftMode, setDraftMode] = useState<'fixed' | 'smart'>(pricingMode);

  useEffect(() => {
    if (isOpen) {
      setDraftBase(costBase);
      setDraftBW(costBW);
      setDraftBWHigh(costBWHigh);
      setDraftColor(costColor);
      setDraftMode(pricingMode);
    }
  }, [isOpen, costBase, costBW, costBWHigh, costColor, pricingMode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSave = () => {
    onSave({
      costBase: Math.max(0, draftBase),
      costBW: Math.max(0, draftBW),
      costBWHigh: Math.max(0, draftBWHigh),
      costColor: Math.max(0, draftColor),
      pricingMode: draftMode,
    });
    onClose();
  };

  return (
    <div className="ps-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="pricing-modal-title">
      <div className="ps-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ps-modal-header">
          <div className="ps-modal-title-wrap">
            <div className="ps-modal-icon">
              <TagIcon size={19} />
            </div>
            <h2 id="pricing-modal-title" className="ps-modal-title">Precios y tarifas</h2>
          </div>
          <button type="button" className="ps-icon-close" onClick={onClose} aria-label="Cerrar">
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="ps-divider" />

        <p className="ps-modal-subtitle">
          Configura el cargo base, las tarifas por página y el modelo de cobro.
        </p>

        <div className="ps-form-grid-2">
          <div className="ps-field">
            <label className="ps-label" htmlFor="ps-cost-base">Cargo base ($)</label>
            <input
              id="ps-cost-base"
              type="number"
              className="ps-input"
              min={0}
              step="0.5"
              value={draftBase}
              onChange={(e) => setDraftBase(Math.max(0, parseFloat(e.target.value) || 0))}
            />
          </div>
          <div className="ps-field">
            <label className="ps-label" htmlFor="ps-cost-bw">Pág. B/N ($)</label>
            <input
              id="ps-cost-bw"
              type="number"
              className="ps-input"
              min={0}
              step="0.1"
              value={draftBW}
              onChange={(e) => setDraftBW(Math.max(0, parseFloat(e.target.value) || 0))}
            />
          </div>
          <div className="ps-field">
            <label className="ps-label" htmlFor="ps-cost-bw-high">B/N alta densidad ($)</label>
            <input
              id="ps-cost-bw-high"
              type="number"
              className="ps-input"
              min={0}
              step="0.5"
              value={draftBWHigh}
              onChange={(e) => setDraftBWHigh(Math.max(0, parseFloat(e.target.value) || 0))}
            />
          </div>
          <div className="ps-field">
            <label className="ps-label" htmlFor="ps-cost-color">Pág. color ($)</label>
            <input
              id="ps-cost-color"
              type="number"
              className="ps-input"
              min={0}
              step="0.5"
              value={draftColor}
              onChange={(e) => setDraftColor(Math.max(0, parseFloat(e.target.value) || 0))}
            />
          </div>
        </div>

        <div className="ps-field">
          <label className="ps-label" htmlFor="ps-pricing-mode">Modelo de cobro</label>
          <div className="ps-select-wrap">
            <select
              id="ps-pricing-mode"
              className="ps-select"
              value={draftMode}
              onChange={(e) => setDraftMode(e.target.value as 'fixed' | 'smart')}
            >
              <option value="smart">Tarifa inteligente (por cobertura)</option>
              <option value="fixed">Tarifa fija (estándar)</option>
            </select>
            <ChevronDownIcon size={15} className="ps-select-chev" />
          </div>
          <p className="ps-field-hint">
            {draftMode === 'smart'
              ? 'Calcula el precio según la cobertura de tinta y el porcentaje de color.'
              : 'Se cobra precio fijo por color o B/N sin importar cuánta tinta se use.'}
          </p>
        </div>

        <div className="ps-volume-box">
          <div className="ps-volume-header">
            <span className="ps-volume-title">Escala B/N por volumen</span>
            <span className="ps-volume-badge">
              {learningModel.total_corrections || 0} aprendidas
            </span>
          </div>

          <div className="ps-volume-grid">
            <div className={`ps-volume-tier ${totalBwImpressions >= 1 && totalBwImpressions <= 50 ? 'active' : ''}`}>
              <span className="ps-tier-range">1–50 copias</span>
              <span className="ps-tier-price">${(learningModel.tier1_rate ?? 1.0).toFixed(2)}</span>
            </div>
            <div className={`ps-volume-tier ${totalBwImpressions >= 51 && totalBwImpressions <= 100 ? 'active' : ''}`}>
              <span className="ps-tier-range">51–100 copias</span>
              <span className="ps-tier-price">${(learningModel.tier2_rate ?? 0.8).toFixed(2)}</span>
            </div>
            <div className={`ps-volume-tier ${totalBwImpressions >= 101 && totalBwImpressions <= 200 ? 'active' : ''}`}>
              <span className="ps-tier-range">101–200 copias</span>
              <span className="ps-tier-price">${(learningModel.tier3_rate ?? 0.5).toFixed(2)}</span>
            </div>
            <div className={`ps-volume-tier ${totalBwImpressions >= 201 ? 'active' : ''}`}>
              <span className="ps-tier-range">201+ copias</span>
              <span className="ps-tier-price">${(learningModel.tier4_rate ?? 0.4).toFixed(2)}</span>
            </div>
          </div>

          <button
            type="button"
            className="ps-link-btn"
            onClick={onResetLearning}
            disabled={(learningModel.total_corrections || 0) === 0}
          >
            Restablecer aprendizaje IA
          </button>
        </div>

        <div className="ps-modal-actions">
          <button type="button" className="ps-btn ps-btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="ps-btn ps-btn-primary" onClick={handleSave}>
            Guardar tarifas
          </button>
        </div>
      </div>
    </div>
  );
};
