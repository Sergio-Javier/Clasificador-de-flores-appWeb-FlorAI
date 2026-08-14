import React from 'react';
import { motion } from 'framer-motion';
import { Flower, Clock, CircleCheck as CheckCircle2, Share2, Download, AlertTriangle, XCircle, ShieldCheck, ShieldAlert } from 'lucide-react';
import { ProgressBar } from './ProgressBar';
import type { PredictionResult as PredictionResultType } from '../types';
import type { ValidationResult } from '../hooks/useFlowerValidator';

interface PredictionResultProps {
  result: PredictionResultType;
  validation?: ValidationResult;
  onShare?: () => void;
  onDownload?: () => void;
  className?: string;
}

type RejectionDisplay = {
  icon: React.ReactNode;
  title: string;
  description: string;
  color: string;
  bgColor: string;
  borderColor: string;
};

const REJECTION_MESSAGES: Record<string, RejectionDisplay> = {
  not_a_flower: {
    icon: <XCircle className="h-10 w-10" />,
    title: 'No es una flor',
    description:
      'La imagen cargada no parece ser una flor. Por favor, subí una foto clara de una margarita o diente de león.',
    color: 'text-red-700',
    bgColor: 'bg-red-50',
    borderColor: 'border-red-200',
  },
  uncertain_species: {
    icon: <AlertTriangle className="h-10 w-10" />,
    title: 'Flor no identificable',
    description:
      'Se detectó una flor, pero no es posible determinar con certeza si es margarita o diente de león. Intentá con una foto más clara o desde un ángulo diferente.',
    color: 'text-amber-700',
    bgColor: 'bg-amber-50',
    borderColor: 'border-amber-200',
  },
  knn_disagreement: {
    icon: <ShieldAlert className="h-10 w-10" />,
    title: 'Identificación inconsistente',
    description:
      'El clasificador principal y el validador KNN no coinciden en el resultado. La imagen puede ser ambigua o presentar características inusuales. Por favor, intentá con otra foto.',
    color: 'text-orange-700',
    bgColor: 'bg-orange-50',
    borderColor: 'border-orange-200',
  },
};

const getFlowerEmoji = (className: string) =>
  className.toLowerCase().includes('margarita') ? '🌼' : '🌻';

const getConfidenceColor = (confidence: number): 'emerald' | 'amber' | 'red' =>
  confidence >= 80 ? 'emerald' : confidence >= 60 ? 'amber' : 'red';

export const PredictionResult: React.FC<PredictionResultProps> = ({
  result,
  validation,
  onShare,
  onDownload,
  className = '',
}) => {
  const rejectionReason = validation?.rejectionReason ?? null;
  const isRejected = rejectionReason !== null;
  const rejection = rejectionReason ? REJECTION_MESSAGES[rejectionReason] : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
      className={`bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden ${className}`}
    >
      {/* Imagen */}
      <div className="relative">
        <img
          src={result.imageUrl}
          alt="Imagen analizada"
          className={`w-full h-48 object-cover transition-all duration-300 ${isRejected ? 'grayscale opacity-60' : ''}`}
        />
        <div className="absolute top-4 right-4">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.2 }}
            className={`p-2 rounded-full shadow-lg ${
              isRejected ? 'bg-slate-500' : 'bg-emerald-500'
            } text-white`}
          >
            {isRejected ? (
              <XCircle className="h-5 w-5" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
          </motion.div>
        </div>
        <div className="absolute bottom-4 left-4">
          <div className="bg-black/25 backdrop-blur-sm rounded-lg px-3 py-1">
            <span className="text-white text-xs font-medium">
              {result.source === 'camara' ? 'Cámara' : 'Archivo'}
            </span>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-5">
        {/* ── Caso: Rechazado ───────────────────────────────────────────── */}
        {isRejected && rejection ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className={`rounded-xl border p-5 ${rejection.bgColor} ${rejection.borderColor}`}
          >
            <div className={`flex flex-col items-center text-center gap-3 ${rejection.color}`}>
              <div className="opacity-80">{rejection.icon}</div>
              <div>
                <p className="font-semibold text-base mb-1">{rejection.title}</p>
                <p className="text-sm opacity-80 leading-relaxed">{rejection.description}</p>
              </div>
            </div>
          </motion.div>
        ) : (
          /* ── Caso: Identificado ───────────────────────────────────────── */
          <>
            <div className="text-center space-y-2">
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.3, type: 'spring', stiffness: 200 }}
                className="text-5xl"
              >
                {getFlowerEmoji(result.className)}
              </motion.div>
              <div>
                <h3 className="text-2xl font-bold text-slate-800 mb-1">{result.className}</h3>
                <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Clock className="h-3.5 w-3.5" />
                  <span>{result.timestamp.toLocaleTimeString()}</span>
                </div>
              </div>
            </div>

            <ProgressBar
              value={result.confidence}
              label="Confianza del clasificador"
              color={getConfidenceColor(result.confidence)}
            />

            {/* Badge KNN */}
            {validation?.knnAgreement === true && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                <span className="text-xs text-emerald-700 font-medium">
                  Validado por KNN — ambos clasificadores coinciden
                </span>
              </motion.div>
            )}
          </>
        )}

        {/* ── Etapas de validación (siempre visibles si hay datos) ─────── */}
        {validation && (
          <ValidationStages validation={validation} />
        )}

        {/* ── Acciones ──────────────────────────────────────────────────── */}
        {(onShare || onDownload) && (
          <div className="flex gap-3 pt-2 border-t border-slate-100">
            {onShare && (
              <motion.button
                onClick={onShare}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-medium transition-colors"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <Share2 className="h-4 w-4" />
                Compartir
              </motion.button>
            )}
            {onDownload && (
              <motion.button
                onClick={onDownload}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-100 hover:bg-emerald-200 text-emerald-700 rounded-lg text-sm font-medium transition-colors"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                <Download className="h-4 w-4" />
                Descargar
              </motion.button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
};

// ── Sub-componente: etapas de validación ─────────────────────────────────────

const STAGE_LABELS: Record<string, string> = {
  mobilenet: 'MobileNet — detección de flor',
  cnn: 'CNN — clasificación de especie',
  knn: 'KNN — validación cruzada',
};

const ValidationStages: React.FC<{ validation: ValidationResult }> = ({ validation }) => {
  const stages = [
    {
      key: 'mobilenet',
      data: validation.stages.mobilenet,
      status:
        validation.rejectionReason === 'not_a_flower'
          ? 'rejected'
          : validation.stages.mobilenet
          ? 'passed'
          : 'skipped',
    },
    {
      key: 'cnn',
      data: validation.stages.cnn,
      status:
        validation.rejectionReason === 'uncertain_species'
          ? 'rejected'
          : validation.stages.cnn
          ? 'passed'
          : 'skipped',
    },
    {
      key: 'knn',
      data: validation.stages.knn,
      status:
        validation.rejectionReason === 'knn_disagreement'
          ? 'rejected'
          : validation.stages.knn
          ? validation.knnAgreement
            ? 'passed'
            : 'rejected'
          : 'skipped',
    },
  ];

  const colors: Record<string, string> = {
    passed: 'bg-emerald-100 border-emerald-200 text-emerald-700',
    rejected: 'bg-red-100 border-red-200 text-red-700',
    skipped: 'bg-slate-100 border-slate-200 text-slate-400',
  };

  const icons: Record<string, React.ReactNode> = {
    passed: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
    rejected: <XCircle className="h-3.5 w-3.5 shrink-0" />,
    skipped: <div className="h-3.5 w-3.5 rounded-full border-2 border-slate-300 shrink-0" />,
  };

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
        Etapas de validación
      </p>
      {stages.map(({ key, data, status }, idx) => (
        <motion.div
          key={key}
          initial={{ opacity: 0, x: -8 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.1 * idx }}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${colors[status]}`}
        >
          {icons[status]}
          <span className="font-medium">{STAGE_LABELS[key]}</span>
          {data && (
            <span className="ml-auto opacity-75 tabular-nums">
              {data.confidence != null ? `${data.confidence.toFixed(1)}%` : '—'}
            </span>
          )}
        </motion.div>
      ))}
    </div>
  );
};
