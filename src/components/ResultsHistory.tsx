import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  History,
  ListFilter as Filter,
  Calendar,
  Trash2,
  Search,
  ShieldCheck,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { PredictionResult } from './PredictionResult';
import type { PredictionResult as PredictionResultType } from '../types';
import type { ValidationResult } from '../hooks/useFlowerValidator';

interface ResultsHistoryProps {
  results: PredictionResultType[];
  validations?: ValidationResult[];
  onClear?: () => void;
  className?: string;
}

type FilterOption = 'all' | 'margarita' | 'diente' | 'rejected';

export const ResultsHistory: React.FC<ResultsHistoryProps> = ({
  results,
  validations = [],
  onClear,
  className = '',
}) => {
  const [filter, setFilter] = useState<FilterOption>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'confidence'>('newest');

  const paired = results.map((r, i) => ({ result: r, validation: validations[i] ?? null }));

  const filtered = paired
    .filter(({ result, validation }) => {
      if (filter === 'all') return true;
      if (filter === 'rejected') return validation?.rejectionReason != null;
      if (filter === 'margarita')
        return result.className.toLowerCase().includes('margarita');
      if (filter === 'diente')
        return result.className.toLowerCase().includes('diente');
      return false;
    })
    .sort((a, b) => {
      if (sortBy === 'newest')
        return b.result.timestamp.getTime() - a.result.timestamp.getTime();
      return b.result.confidence - a.result.confidence;
    });

  const stats = {
    total: results.length,
    margaritas: results.filter((r) => r.className.toLowerCase().includes('margarita')).length,
    dientes: results.filter((r) => r.className.toLowerCase().includes('diente')).length,
    rejected: validations.filter((v) => v?.rejectionReason != null).length,
    avgConfidence:
      results.length > 0
        ? results.reduce((s, r) => s + r.confidence, 0) / results.length
        : 0,
  };

  if (results.length === 0) {
    return (
      <div className={`text-center py-12 ${className}`}>
        <History className="mx-auto h-16 w-16 text-slate-300 mb-4" />
        <h3 className="text-lg font-semibold text-slate-600 mb-2">Aún no hay resultados</h3>
        <p className="text-slate-500">
          ¡Subí una imagen o usá tu cámara para empezar a identificar flores!
        </p>
      </div>
    );
  }

  const filterOptions: Array<{ id: FilterOption; label: string; count: number }> = [
    { id: 'all', label: 'Todas', count: stats.total },
    { id: 'margarita', label: '🌼 Margaritas', count: stats.margaritas },
    { id: 'diente', label: '🌻 Dientes de León', count: stats.dientes },
    { id: 'rejected', label: '✗ Rechazadas', count: stats.rejected },
  ];

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Stats */}
      <div className="bg-white rounded-xl p-6 shadow-lg border border-slate-200">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <History className="h-6 w-6 text-emerald-600" />
            <h2 className="text-xl font-bold text-slate-800">Historial de Resultados</h2>
          </div>
          {onClear && (
            <motion.button
              onClick={onClear}
              className="flex items-center gap-2 px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg font-medium transition-colors text-sm"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
            >
              <Trash2 className="h-4 w-4" />
              Limpiar Todo
            </motion.button>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard
            value={stats.total}
            label="Total"
            colorClass="bg-slate-50"
            textClass="text-slate-800"
          />
          <StatCard
            value={stats.margaritas}
            label="🌼 Margaritas"
            colorClass="bg-yellow-50"
            textClass="text-yellow-800"
          />
          <StatCard
            value={stats.dientes}
            label="🌻 Dientes de León"
            colorClass="bg-orange-50"
            textClass="text-orange-800"
          />
          <StatCard
            value={`${stats.avgConfidence.toFixed(0)}%`}
            label="Confianza prom."
            colorClass="bg-emerald-50"
            textClass="text-emerald-800"
          />
        </div>

        {/* Validation summary */}
        {validations.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-3 gap-3">
            <ValidationStat
              icon={<ShieldCheck className="h-4 w-4 text-emerald-600" />}
              label="KNN verificado"
              count={validations.filter((v) => v?.knnAgreement === true).length}
              colorClass="bg-emerald-50 text-emerald-700"
            />
            <ValidationStat
              icon={<ShieldAlert className="h-4 w-4 text-orange-600" />}
              label="Desacuerdo KNN"
              count={validations.filter((v) => v?.knnAgreement === false).length}
              colorClass="bg-orange-50 text-orange-700"
            />
            <ValidationStat
              icon={<XCircle className="h-4 w-4 text-red-600" />}
              label="No identificadas"
              count={stats.rejected}
              colorClass="bg-red-50 text-red-700"
            />
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl p-4 shadow-lg border border-slate-200">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Filter className="h-5 w-5 text-slate-500" />
            <span className="text-sm font-medium text-slate-700">Filtrar:</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {filterOptions.map(({ id, label, count }) => (
              <motion.button
                key={id}
                onClick={() => setFilter(id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  filter === id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
              >
                {label}
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full ${
                    filter === id ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </motion.button>
            ))}
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <Calendar className="h-4 w-4 text-slate-500" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'confidence')}
              className="text-sm border border-slate-300 rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
            >
              <option value="newest">Más Recientes</option>
              <option value="confidence">Mayor Confianza</option>
            </select>
          </div>
        </div>
      </div>

      {/* Grid */}
      <AnimatePresence mode="popLayout">
        <motion.div layout className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map(({ result, validation }) => (
            <motion.div
              key={result.id}
              layout
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.3 }}
            >
              <PredictionResult
                result={result}
                validation={validation ?? undefined}
                onShare={() => {
                  if (navigator.share) {
                    navigator.share({
                      title: `FloraIA: ${result.className}`,
                      text: `Identifiqué ${result.className} con ${result.confidence.toFixed(1)}% de confianza.`,
                      url: window.location.href,
                    });
                  }
                }}
                onDownload={() => {
                  const link = document.createElement('a');
                  link.href = result.imageUrl;
                  link.download = `${result.className}-${result.timestamp.toISOString()}.jpg`;
                  link.click();
                }}
              />
            </motion.div>
          ))}
        </motion.div>
      </AnimatePresence>

      {filtered.length === 0 && results.length > 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-center py-12"
        >
          <Search className="mx-auto h-16 w-16 text-slate-300 mb-4" />
          <h3 className="text-lg font-semibold text-slate-600 mb-2">Sin resultados</h3>
          <p className="text-slate-500">Probá ajustar los filtros para ver más resultados.</p>
        </motion.div>
      )}
    </div>
  );
};

const StatCard = ({
  value,
  label,
  colorClass,
  textClass,
}: {
  value: string | number;
  label: string;
  colorClass: string;
  textClass: string;
}) => (
  <div className={`text-center p-3 rounded-lg ${colorClass}`}>
    <div className={`text-2xl font-bold ${textClass}`}>{value}</div>
    <div className={`text-sm ${textClass} opacity-75`}>{label}</div>
  </div>
);

const ValidationStat = ({
  icon,
  label,
  count,
  colorClass,
}: {
  icon: React.ReactNode;
  label: string;
  count: number;
  colorClass: string;
}) => (
  <div className={`flex items-center gap-2 px-3 py-2 rounded-lg ${colorClass}`}>
    {icon}
    <div className="min-w-0">
      <div className="text-sm font-bold leading-none">{count}</div>
      <div className="text-xs opacity-80 truncate">{label}</div>
    </div>
  </div>
);
