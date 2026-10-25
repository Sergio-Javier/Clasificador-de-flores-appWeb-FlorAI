import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Flower2,
  Upload,
  Camera,
  History,
  Zap,
  CircleAlert as AlertCircle,
  CircleCheck as CheckCircle2,
  ShieldCheck,
  Layers,
} from 'lucide-react';
import { ImageUploader } from './components/ImageUploader';
import { CameraCapture } from './components/CameraCapture';
import { PredictionResult } from './components/PredictionResult';
import { ResultsHistory } from './components/ResultsHistory';
import { LoadingSpinner } from './components/LoadingSpinner';
import { useFlowerValidator } from './hooks/useFlowerValidator';
import type { PredictionResult as PredictionResultType } from './types';
import type { ValidationResult } from './hooks/useFlowerValidator';

type Tab = 'subir' | 'camara' | 'historial';

const STATUS_LABELS: Record<string, string> = {
  idle: 'Listo',
  loading: 'Cargando modelos...',
  checking_flower: 'Verificando si es una flor...',
  classifying: 'Clasificando especie...',
  validating_knn: 'Validando con KNN...',
  done: 'Listo',
  error: 'Error',
};

function App() {
  const [activeTab, setActiveTab] = useState<Tab>('subir');
  const [currentImage, setCurrentImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentPrediction, setCurrentPrediction] = useState<PredictionResultType | null>(null);
  const [currentValidation, setCurrentValidation] = useState<ValidationResult | null>(null);
  const [resultsHistory, setResultsHistory] = useState<
    Array<{ result: PredictionResultType; validation: ValidationResult }>
  >([]);

  const { validatorState, validate, knnSampleCount, clearKNNSamples } = useFlowerValidator();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const handleImageProcess = async (imageUrl: string, source: 'subir' | 'camara') => {
    setIsProcessing(true);
    setCurrentImage(imageUrl);
    setCurrentPrediction(null);
    setCurrentValidation(null);

    try {
      if (!validatorState.modelsLoaded) {
        throw new Error('Los modelos todavía se están cargando. Por favor esperá.');
      }

      // Crear elemento imagen para el pipeline
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Error al cargar la imagen'));
        img.src = imageUrl;
      });

      await new Promise((r) => setTimeout(r, 100));

      // Ejecutar pipeline de validación de 3 capas
      const validationResult = await validate(img);

      // Construir objeto PredictionResult compatible con el historial
      const predictionResult: PredictionResultType = {
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        className: validationResult.finalResult ?? validationResult.className ?? 'No identificado',
        confidence: validationResult.confidence,
        timestamp: new Date(),
        imageUrl,
        source,
      };

      setCurrentPrediction(predictionResult);
      setCurrentValidation(validationResult);
      setResultsHistory((prev) => [{ result: predictionResult, validation: validationResult }, ...prev]);
    } catch (error) {
      console.error('Error de procesamiento:', error);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleImageUpload = (_file: File, imageUrl: string) => {
    handleImageProcess(imageUrl, 'subir');
  };

  const handleCameraCapture = (imageUrl: string) => {
    handleImageProcess(imageUrl, 'camara');
  };

  const clearHistory = () => {
    setResultsHistory([]);
  };

  const tabs = [
    { id: 'subir' as const, label: 'Subir', icon: Upload },
    { id: 'camara' as const, label: 'Cámara', icon: Camera },
    { id: 'historial' as const, label: 'Historial', icon: History },
  ];

  const statusLabel = STATUS_LABELS[validatorState.status] ?? 'Listo';
  const isModelLoading = validatorState.status === 'loading';
  const isModelReady = validatorState.modelsLoaded;
  const hasError = !!validatorState.error;

  const processingLabel = STATUS_LABELS[validatorState.status] ?? 'Procesando...';

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/50 to-slate-100">
      <canvas ref={canvasRef} style={{ display: 'none' }} />

      {/* Header */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex items-center gap-3"
            >
              <div className="relative">
                <Flower2 className="h-8 w-8 text-emerald-600" />
                <motion.div
                  className="absolute -top-1 -right-1 w-3 h-3 bg-amber-400 rounded-full"
                  animate={{ scale: [1, 1.2, 1] }}
                  transition={{ duration: 2, repeat: Infinity }}
                />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-800">FloraIA</h1>
                <p className="text-xs text-slate-500">Reconocimiento Inteligente de Flores</p>
              </div>
            </motion.div>

            <div className="flex items-center gap-3">
              {/* KNN sample counter + clear */}
              {knnSampleCount > 0 && (
                <div className="flex items-center gap-1 bg-violet-50 border border-violet-200 rounded-full pl-2.5 pr-1 py-1">
                  <Layers className="h-3.5 w-3.5 text-violet-500 shrink-0" />
                  <span className="text-xs font-medium text-violet-700 mr-1">
                    KNN: {knnSampleCount} Muestras
                  </span>
                  <button
                    onClick={clearKNNSamples}
                    title="Limpiar muestras KNN guardadas"
                    className="flex items-center justify-center w-4 h-4 rounded-full hover:bg-violet-200 text-violet-400 hover:text-violet-700 transition-colors"
                  >
                    <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                      <line x1="2" y1="2" x2="10" y2="10" />
                      <line x1="10" y1="2" x2="2" y2="10" />
                    </svg>
                  </button>
                </div>
              )}

              {/* Model status */}
              <div
                className={`flex items-center gap-2 px-3 py-1.5 rounded-full ${
                  isModelReady
                    ? 'bg-emerald-100'
                    : hasError
                    ? 'bg-red-100'
                    : 'bg-amber-100'
                }`}
              >
                {isModelReady ? (
                  <>
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <span className="text-sm font-medium text-emerald-700">3 modelos listos</span>
                  </>
                ) : hasError ? (
                  <>
                    <AlertCircle className="h-4 w-4 text-red-600" />
                    <span className="text-sm font-medium text-red-700">Error</span>
                  </>
                ) : (
                  <>
                    <Zap className="h-4 w-4 text-amber-600 animate-pulse" />
                    <span className="text-sm font-medium text-amber-700">{statusLabel}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Tab Navigation */}
        <div className="flex justify-center mb-8">
          <div className="bg-white/80 backdrop-blur-sm rounded-xl p-1 shadow-lg border border-slate-200">
            <div className="flex gap-1">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                return (
                  <motion.button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex items-center gap-2 px-6 py-3 rounded-lg font-medium transition-all duration-200 ${
                      activeTab === tab.id
                        ? 'bg-emerald-600 text-white shadow-lg'
                        : 'text-slate-600 hover:text-slate-800 hover:bg-slate-100'
                    }`}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    <Icon className="h-5 w-5" />
                    {tab.label}
                    {tab.id === 'historial' && resultsHistory.length > 0 && (
                      <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        className="absolute -top-1 -right-1 bg-amber-500 text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center"
                      >
                        {resultsHistory.length > 99 ? '99+' : resultsHistory.length}
                      </motion.span>
                    )}
                  </motion.button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Content */}
        <AnimatePresence mode="wait">
          {activeTab === 'subir' && (
            <motion.div
              key="subir"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.3 }}
              className="grid lg:grid-cols-2 gap-8"
            >
              <div className="bg-white/80 backdrop-blur-sm rounded-xl p-6 shadow-lg border border-slate-200">
                <h2 className="text-xl font-bold text-slate-800 mb-4">Subir Imagen</h2>
                <ImageUploader onImageSelect={handleImageUpload} isProcessing={isProcessing} />
              </div>

              <ResultPanel
                isProcessing={isProcessing}
                processingLabel={processingLabel}
                currentImage={currentImage}
                currentPrediction={currentPrediction}
                currentValidation={currentValidation}
                emptyIcon="🌸"
                emptyTitle="Listo para identificar flores"
                emptyBody="Subí una imagen para ver el análisis de 3 capas en acción."
              />
            </motion.div>
          )}

          {activeTab === 'camara' && (
            <motion.div
              key="camara"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.3 }}
              className="grid lg:grid-cols-2 gap-8"
            >
              <div className="bg-white/80 backdrop-blur-sm rounded-xl p-6 shadow-lg border border-slate-200">
                <h2 className="text-xl font-bold text-slate-800 mb-4">Captura con Cámara</h2>
                <CameraCapture onCapture={handleCameraCapture} isProcessing={isProcessing} />
              </div>

              <ResultPanel
                isProcessing={isProcessing}
                processingLabel={processingLabel}
                currentImage={currentImage}
                currentPrediction={
                  currentPrediction?.source === 'camara' ? currentPrediction : null
                }
                currentValidation={
                  currentPrediction?.source === 'camara' ? currentValidation : null
                }
                emptyIcon="📸"
                emptyTitle="Cámara lista"
                emptyBody="Capturá una foto para identificar flores al instante."
              />
            </motion.div>
          )}

          {activeTab === 'historial' && (
            <motion.div
              key="historial"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.3 }}
            >
              <ResultsHistory
                results={resultsHistory.map((r) => r.result)}
                validations={resultsHistory.map((r) => r.validation)}
                onClear={clearHistory}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="bg-white/80 backdrop-blur-sm border-t border-slate-200 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="text-center space-y-3">
            <div className="flex items-center justify-center gap-2 mb-4">
              <div className="relative">
                <Flower2 className="h-5 w-5 text-emerald-600" />
                <motion.div
                  className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 bg-amber-400 rounded-full"
                  animate={{ scale: [1, 1.2, 1] }}
                  transition={{ duration: 2, repeat: Infinity }}
                />
              </div>
              <h3 className="text-base font-semibold text-slate-800">Acerca del Proyecto</h3>
            </div>

            {/* Pipeline info */}
            <div className="flex justify-center gap-2 flex-wrap mb-2">
              {[
                { label: 'MobileNet', desc: 'Detección de flor' },
                { label: 'CNN', desc: 'Clasificación' },
                { label: 'KNN', desc: 'Validación cruzada' },
              ].map(({ label, desc }, i) => (
                <div
                  key={label}
                  className="flex items-center gap-1.5 text-xs text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full"
                >
                  <span className="font-semibold text-emerald-700">{i + 1}.</span>
                  <span className="font-medium">{label}</span>
                  <span className="text-slate-400">—</span>
                  <span>{desc}</span>
                </div>
              ))}
            </div>

            <div className="bg-slate-50 rounded-lg p-4 max-w-4xl mx-auto">
              <div className="grid md:grid-cols-2 gap-4 text-left">
                <div className="space-y-2">
                  <h4 className="font-medium text-slate-800 text-xs uppercase tracking-wide">
                    Información Académica
                  </h4>
                  <div className="space-y-1 text-xs text-slate-600">
                    <p>
                      <span className="font-medium">Materia:</span> Modelizado de Sistemas de IA
                    </p>
                    <p>
                      <span className="font-medium">Grupo:</span> 1
                    </p>
                    <p>
                      <span className="font-medium">Proyecto:</span> Clasificación de flores con
                      pipeline de 3 capas (MobileNet + CNN + KNN)
                    </p>
                  </div>
                </div>
                <div className="space-y-2">
                  <h4 className="font-medium text-slate-800 text-xs uppercase tracking-wide">
                    Integrantes del Equipo
                  </h4>
                  <div className="grid grid-cols-1 gap-1 text-xs text-slate-600">
                    {['Sergio Pascuzzo', 'Lautaro Nuñez', "Nadia T. D'Angelo Batih", 'Martina Fernandez', 'Nhauel Serra'].map(
                      (name) => (
                        <div key={name} className="flex items-center gap-2">
                          <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
                          <span>{name}</span>
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-500 mt-3">
              © 2025 FloraIA — Pipeline MobileNet + CNN + KNN para identificación robusta de flores
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

// ── Panel de resultado reutilizable ──────────────────────────────────────────

interface ResultPanelProps {
  isProcessing: boolean;
  processingLabel: string;
  currentImage: string | null;
  currentPrediction: PredictionResultType | null;
  currentValidation: ValidationResult | null;
  emptyIcon: string;
  emptyTitle: string;
  emptyBody: string;
}

function ResultPanel({
  isProcessing,
  processingLabel,
  currentImage,
  currentPrediction,
  currentValidation,
  emptyIcon,
  emptyTitle,
  emptyBody,
}: ResultPanelProps) {
  return (
    <div className="space-y-6">
      <AnimatePresence mode="wait">
        {isProcessing ? (
          <motion.div
            key="processing"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="bg-white/80 backdrop-blur-sm rounded-xl p-8 shadow-lg border border-slate-200"
          >
            <LoadingSpinner size="lg" text={processingLabel} />
            {currentImage && (
              <div className="mt-6">
                <img
                  src={currentImage}
                  alt="Procesando"
                  className="w-full h-48 object-cover rounded-lg opacity-40"
                />
              </div>
            )}
          </motion.div>
        ) : currentPrediction ? (
          <motion.div
            key="result"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
          >
            <PredictionResult
              result={currentPrediction}
              validation={currentValidation ?? undefined}
              onShare={() => {
                if (navigator.share) {
                  navigator.share({
                    title: `FloraIA: ${currentPrediction.className}`,
                    text: `Identifiqué una ${currentPrediction.className} con ${currentPrediction.confidence.toFixed(1)}% de confianza usando el pipeline de 3 capas.`,
                    url: window.location.href,
                  });
                }
              }}
              onDownload={() => {
                const link = document.createElement('a');
                link.href = currentPrediction.imageUrl;
                link.download = `${currentPrediction.className}-${currentPrediction.timestamp.toISOString()}.jpg`;
                link.click();
              }}
            />
          </motion.div>
        ) : (
          <motion.div
            key="empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bg-white/80 backdrop-blur-sm rounded-xl p-12 shadow-lg border border-slate-200 text-center"
          >
            <div className="text-6xl mb-6">{emptyIcon}</div>
            <h3 className="text-xl font-semibold text-slate-700 mb-3">{emptyTitle}</h3>
            <p className="text-slate-500 mb-6">{emptyBody}</p>
            <div className="flex justify-center gap-2 flex-wrap">
              {['MobileNet', 'CNN', 'KNN'].map((m, i) => (
                <span
                  key={m}
                  className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full font-medium"
                >
                  {i + 1}. {m}
                </span>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
