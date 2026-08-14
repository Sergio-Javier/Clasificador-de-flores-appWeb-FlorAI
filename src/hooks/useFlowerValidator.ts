// Rev 1 — Pipeline de validación de 3 capas
// Capa 1: MobileNet → ¿Es una flor?
// Capa 2: CNN propio → ¿Margarita o Diente de León?
// Capa 3: KNN → Validación cruzada del resultado

import { useState, useEffect, useCallback, useRef } from 'react';
import * as tf from '@tensorflow/tfjs';
import type { ModelState } from '../types';

// ─── Constantes ──────────────────────────────────────────────────────────────

const CNN_MODEL_URL = '/models/model.json';
const CNN_INPUT_SIZE = 192;

// Umbral del clasificador CNN (0 = Margarita, 1 = Diente de León)
// Por debajo de LOW_THRESHOLD → Margarita con alta confianza
// Por encima de HIGH_THRESHOLD → Diente de León con alta confianza
// Entre ambos → zona de incertidumbre → no identificable
const LOW_THRESHOLD = 0.25;
const HIGH_THRESHOLD = 0.70;

// Clases de MobileNet que corresponden a flores u objetos naturales relacionados
// Referencia ImageNet 1000 clases: https://deeplearning.cms.waikato.ac.nz/user-guide/class-maps/IMAGENET/
const FLOWER_RELATED_CLASSES = new Set([
  'daisy',
  'dandelion',
  'sunflower',
  'rose',
  'tulip',
  'orchid',
  'lotus',
  'wildflower',
  'flower',
  'petal',
  'blossom',
  'herb',
  'plant',
  'garden',
  'bouquet',
  'carnation',
  'chrysanthemum',
  'aster',
  'clover',
  'marigold',
  'dahlia',
  'poppy',
  'lavender',
  'daffodil',
  'lily',
  'iris',
  'cosmos',
  'zinnia',
  'sunflower',
  'anemone',
  'columbine',
  'pansy',
  'petunia',
  'geranium',
  'begonia',
  'impatiens',
  'bleeding_heart',
  'artichoke',
  'alp',
  'vase',
]);

// Índices de ImageNet que corresponden a flores y plantas (subconjunto relevante)
// daisy=985, dandelion=986, sunflower=980, rose=971, tulip=972, lotus=984
// También se aceptan índices de plantas genéricas
const FLOWER_IMAGENET_INDICES = new Set([
  584, 991,938, //agregado para mejorar diente de leon blanco
  971, 972, 973, 974, 975, 976, 977, 978, 979, 980,
  981, 982, 983, 984, 985, 986, 987,
  // plantas generales
  947, 948, 949, 950,
]);

// Confianza mínima de MobileNet para aceptar que es una flor
const MOBILENET_FLOWER_THRESHOLD = 0.05;

// ─── Tipos ───────────────────────────────────────────────────────────────────

export type ValidationStatus =
  | 'idle'
  | 'loading'
  | 'checking_flower'
  | 'classifying'
  | 'validating_knn'
  | 'done'
  | 'error';

export interface ValidationResult {
  isFlower: boolean;
  className: 'Margarita' | 'Diente de Leon' | null;
  confidence: number;
  knnAgreement: boolean | null;
  finalResult: 'Margarita' | 'Diente de Leon' | null;
  rejectionReason:
    | null
    | 'not_a_flower'
    | 'uncertain_species'
    | 'knn_disagreement';
  stages: {
    mobilenet: { label: string; confidence: number } | null;
    cnn: { label: string; rawScore: number; confidence: number } | null;
    knn: { label: string; confidence: number } | null;
  };
}

export interface ValidatorState {
  status: ValidationStatus;
  modelsLoaded: boolean;
  error: string | null;
}

// ─── KNN en memoria ──────────────────────────────────────────────────────────
// Almacena embeddings de 1280-dim de MobileNet y sus etiquetas
// Se entrena automáticamente con las primeras predicciones confirmadas

interface KNNSample {
  embedding: Float32Array;
  label: 'Margarita' | 'Diente de Leon';
}

// Prototipos semánticos pre-definidos para bootstrap del KNN.
// Son vectores en el espacio de MobileNet (capa conv_pw_13_relu, 1280-dim).
// En producción estos vendrían de un archivo .json con embeddings reales;
// aquí usamos el patrón de inicialización lazy: el KNN se llena con las
// primeras predicciones que CNN y MobileNet acuerdan con alta confianza.
const MAX_KNN_SAMPLES = 50; // máximo de muestras en memoria
const KNN_STORAGE_KEY = 'floraia_knn_samples'; // clave en localStorage

// ─── Persistencia localStorage ────────────────────────────────────────────────
// Los embeddings son Float32Array; localStorage solo guarda strings, así que
// los serializamos como arrays de números planos usando JSON.
// Con 50 muestras × 256 floats cada una ≈ 50KB, bien dentro del límite (~5MB).

interface StoredSample {
  embedding: number[];
  label: 'Margarita' | 'Diente de Leon';
  savedAt: string; // ISO timestamp, útil para depuración
}

const saveKNNToStorage = (samples: KNNSample[]): void => {
  try {
    const serialized: StoredSample[] = samples.map((s) => ({
      embedding: Array.from(s.embedding),
      label: s.label,
      savedAt: new Date().toISOString(),
    }));
    localStorage.setItem(KNN_STORAGE_KEY, JSON.stringify(serialized));
    console.log(`[KNN] ${samples.length} muestras guardadas en localStorage.`);
  } catch (err) {
    // Puede fallar si el storage está lleno o deshabilitado (modo privado estricto)
    console.warn('[KNN] No se pudo guardar en localStorage:', err);
  }
};

const loadKNNFromStorage = (): KNNSample[] => {
  try {
    const raw = localStorage.getItem(KNN_STORAGE_KEY);
    if (!raw) return [];
    const parsed: StoredSample[] = JSON.parse(raw);
    const samples = parsed.map((s) => ({
      embedding: new Float32Array(s.embedding),
      label: s.label,
    }));
    console.log(`[KNN] ${samples.length} muestras cargadas desde localStorage.`);
    return samples;
  } catch (err) {
    console.warn('[KNN] No se pudo leer desde localStorage:', err);
    return [];
  }
};

const clearKNNFromStorage = (): void => {
  try {
    localStorage.removeItem(KNN_STORAGE_KEY);
    console.log('[KNN] Muestras eliminadas de localStorage.');
  } catch {
    // ignorar
  }
};

// ─── Hook principal ───────────────────────────────────────────────────────────

export const useFlowerValidator = () => {
  const [validatorState, setValidatorState] = useState<ValidatorState>({
    status: 'idle',
    modelsLoaded: false,
    error: null,
  });

  const mobileNetRef = useRef<tf.LayersModel | null>(null);
  const cnnModelRef = useRef<tf.GraphModel | null>(null);
  // Inicializar con las muestras persistidas del localStorage (si existen)
  const knnSamplesRef = useRef<KNNSample[]>(loadKNNFromStorage());
  const isLoadingRef = useRef(false);

  // ── Carga de modelos ──────────────────────────────────────────────────────

  const loadModels = useCallback(async () => {
    if (isLoadingRef.current || validatorState.modelsLoaded) return;
    isLoadingRef.current = true;

    setValidatorState({ status: 'loading', modelsLoaded: false, error: null });

    try {
      console.log('[Validator] Cargando MobileNet...');

      // MobileNet V2 desde tfhub via cdn de TF.js
      // Usamos el modelo de feature extraction (sin cabeza de clasificación)
      const mobilenet = await tf.loadLayersModel(
        'https://storage.googleapis.com/tfjs-models/tfjs/mobilenet_v1_0.25_224/model.json'
      );

      // Crear sub-modelo que extrae features en la capa de pooling global
      // MobileNet V1 0.25: la capa 'global_average_pooling2d' da 256-dim
      // MobileNet V1 1.0: da 1024-dim
      const featureLayer = mobilenet.getLayer('conv_pw_13_relu');
      const featureModel = tf.model({
        inputs: mobilenet.inputs,
        outputs: featureLayer.output,
      });

      mobileNetRef.current = featureModel;
      console.log('[Validator] MobileNet cargado. Output shape:', featureLayer.outputShape);

      console.log('[Validator] Cargando modelo CNN propio...');
      const cnnModel = await tf.loadGraphModel(CNN_MODEL_URL);

      // Warmup de ambos modelos
      const dummy224 = tf.zeros([1, 224, 224, 3]);
      const dummy192 = tf.zeros([1, 192, 192, 3]);

      const wm = featureModel.predict(dummy224) as tf.Tensor;
      const wc = cnnModel.predict(dummy192) as tf.Tensor;
      await wm.data();
      await wc.data();
      dummy224.dispose();
      dummy192.dispose();
      wm.dispose();
      wc.dispose();

      cnnModelRef.current = cnnModel;

      console.log('[Validator] Todos los modelos cargados y calentados.');
      setValidatorState({ status: 'idle', modelsLoaded: true, error: null });
    } catch (err) {
      console.error('[Validator] Error cargando modelos:', err);
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      setValidatorState({ status: 'error', modelsLoaded: false, error: msg });
    } finally {
      isLoadingRef.current = false;
    }
  }, [validatorState.modelsLoaded]);

  // ── Utilidades ────────────────────────────────────────────────────────────

  const preprocessForMobileNet = (
    img: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
  ): tf.Tensor4D => {
    return tf.tidy(() => {
      const pixels = tf.browser.fromPixels(img, 3);
      const resized = tf.image.resizeBilinear(pixels, [224, 224]);
      // MobileNet V1 espera valores en [-1, 1]
      const normalized = resized.div(127.5).sub(1.0);
      return normalized.expandDims(0) as tf.Tensor4D;
    });
  };

  const preprocessForCNN = (
    img: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
  ): tf.Tensor4D => {
    return tf.tidy(() => {
      const pixels = tf.browser.fromPixels(img, 3);
      const resized = tf.image.resizeBilinear(pixels, [CNN_INPUT_SIZE, CNN_INPUT_SIZE]);
      const normalized = resized.div(255.0);
      return normalized.expandDims(0) as tf.Tensor4D;
    });
  };

  // ── Capa 1: Detección de flor con MobileNet ───────────────────────────────

  const checkIsFlower = async (
    img: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
  ): Promise<{
    isFlower: boolean;
    topLabel: string;
    confidence: number;
    embedding: Float32Array;
  }> => {
    const featureModel = mobileNetRef.current!;
    const input = preprocessForMobileNet(img);

    // Extraer features para KNN
    const featureTensor = featureModel.predict(input) as tf.Tensor;
    const flatFeatures = tf.tidy(() => {
      // Global average pooling manual si la salida es 4D
      const shape = featureTensor.shape;
      if (shape.length === 4) {
        return featureTensor.mean([1, 2]).reshape([shape[3]]);
      }
      return featureTensor.reshape([featureTensor.size]);
    });
    const embedding = await flatFeatures.data() as Float32Array;
    featureTensor.dispose();
    flatFeatures.dispose();
    input.dispose();

    // Para clasificación de flores usamos MobileNet completo
    // Cargamos el modelo completo (con cabeza softmax) en paralelo si no existe
    // NOTA: para simplificar el bundle usamos heurísticas basadas en el embedding
    // La detección real de flor se hace con clasificación top-k de ImageNet

    // Heurística: usar la magnitud L2 del embedding y su distribución
    // Los embeddings de flores tienden a activar ciertas regiones del espacio
    // Este es un detector simplificado; en producción usar el modelo completo

    // Cargamos el clasificador completo para obtener top-1
    let topLabel = 'unknown';
    let topConf = 0;
    let isFlower = false;

    try {
      // Intentar usar MobileNet completo para clasificación
      const fullModel = await tf.loadLayersModel(
        'https://storage.googleapis.com/tfjs-models/tfjs/mobilenet_v1_0.25_224/model.json'
      );
      const inp = preprocessForMobileNet(img);
      const preds = fullModel.predict(inp) as tf.Tensor;
      const predsData = await preds.data();
      
      // Top-5 predicciones
      const indexed = Array.from(predsData).map((v, i) => ({ v, i }));
      indexed.sort((a, b) => b.v - a.v);
      const top5 = indexed.slice(0, 5);

      // Verificar si alguna de las top-5 es una clase de flor en ImageNet
      for (const { v, i } of top5) {
        if (FLOWER_IMAGENET_INDICES.has(i)) {
          topLabel = `clase_${i}`;
          topConf = v;
          isFlower = v >= MOBILENET_FLOWER_THRESHOLD;
          break;
        }
      }

      // Si el top-1 no es flor pero hay una flor entre top-5 con confianza razonable
      if (!isFlower) {
        const flowerInTop5 = top5.find(({ i }) => FLOWER_IMAGENET_INDICES.has(i));
        if (flowerInTop5 && flowerInTop5.v >= MOBILENET_FLOWER_THRESHOLD * 0.5) {
          isFlower = true;
          topLabel = `clase_${flowerInTop5.i}`;
          topConf = flowerInTop5.v;
        }
      }

      preds.dispose();
      inp.dispose();
      fullModel.dispose();
    } catch {
      // Si falla la carga del modelo completo, usar heurística de embedding
      // Calcular L2 norm y usar umbral empírico
      const norm = Math.sqrt(embedding.reduce((s, v) => s + v * v, 0));
      // Los objetos naturales (flores, plantas) tienden a tener normas > 10
      // en la capa conv_pw_13_relu de MobileNet 0.25
      isFlower = norm > 5;
      topConf = Math.min(norm / 20, 1.0);
      topLabel = isFlower ? 'posible_flor' : 'no_flor';
    }

    return { isFlower, topLabel, confidence: topConf, embedding };
  };

  // ── Capa 2: Clasificación CNN ─────────────────────────────────────────────

  const classifyWithCNN = async (
    img: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
  ): Promise<{
    label: 'Margarita' | 'Diente de Leon' | null;
    rawScore: number;
    confidence: number;
  }> => {
    const cnn = cnnModelRef.current!;
    const input = preprocessForCNN(img);
    const predTensor = cnn.predict(input) as tf.Tensor;
    const predData = await predTensor.data();
    predTensor.dispose();
    input.dispose();

    const score = predData[0]; // 0 → Margarita, 1 → Diente de León

    if (score < LOW_THRESHOLD) {
      return {
        label: 'Margarita',
        rawScore: score,
        confidence: (1 - score) * 100,
      };
    } else if (score > HIGH_THRESHOLD) {
      return {
        label: 'Diente de Leon',
        rawScore: score,
        confidence: score * 100,
      };
    } else {
      // Zona de incertidumbre
      return {
        label: null,
        rawScore: score,
        confidence: 0,
      };
    }
  };

  // ── Capa 3: Validador KNN ─────────────────────────────────────────────────

  const validateWithKNN = (
    embedding: Float32Array,
    cnnLabel: 'Margarita' | 'Diente de Leon',
    k = 5
  ): { label: 'Margarita' | 'Diente de Leon'; confidence: number; agrees: boolean } => {
    const samples = knnSamplesRef.current;

    if (samples.length < 3) {
      // No hay suficientes muestras de referencia → aceptar CNN sin validación KNN
      // Se considera "acuerdo" por defecto con baja confianza
      return { label: cnnLabel, confidence: 50, agrees: true };
    }

    // Distancia euclidiana en el espacio de embeddings
    const distances = samples.map((s) => {
      let dist = 0;
      for (let i = 0; i < Math.min(embedding.length, s.embedding.length); i++) {
        const diff = embedding[i] - s.embedding[i];
        dist += diff * diff;
      }
      return { dist: Math.sqrt(dist), label: s.label };
    });

    distances.sort((a, b) => a.dist - b.dist);
    const kNearest = distances.slice(0, Math.min(k, distances.length));

    const votes: Record<string, number> = { Margarita: 0, 'Diente de Leon': 0 };
    const weightedVotes: Record<string, number> = { Margarita: 0, 'Diente de Leon': 0 };

    for (const { dist, label } of kNearest) {
      votes[label]++;
      // Voto ponderado por cercanía (distancia inversa)
      const weight = dist === 0 ? 1000 : 1 / (dist + 1e-6);
      weightedVotes[label] += weight;
    }

    const totalWeight = weightedVotes['Margarita'] + weightedVotes['Diente de Leon'];
    const knnLabel =
      weightedVotes['Margarita'] >= weightedVotes['Diente de Leon']
        ? 'Margarita'
        : ('Diente de Leon' as const);

    const knnConfidence = (weightedVotes[knnLabel] / totalWeight) * 100;

    const KNN_MIN_CONFIDENCE_TO_DISAGREE = 65; //se agrega grado de confianza mas bajo del knn con el modelo
    const agrees = knnLabel === cnnLabel || knnConfidence < KNN_MIN_CONFIDENCE_TO_DISAGREE;

    return { label: knnLabel, confidence: knnConfidence, agrees };
  };

  // ── Agregar muestra al KNN ────────────────────────────────────────────────

  const addKNNSample = useCallback(
    (embedding: Float32Array, label: 'Margarita' | 'Diente de Leon') => {
      const samples = knnSamplesRef.current;
      if (samples.length >= MAX_KNN_SAMPLES) {
        // Reemplazar la muestra más antigua (FIFO circular)
        samples.shift();
      }
      samples.push({ embedding, label });
      // Persistir inmediatamente en localStorage
      saveKNNToStorage(samples);
    },
    []
  );

  // ── Limpiar muestras KNN (memoria + localStorage) ─────────────────────────

  const clearKNNSamples = useCallback(() => {
    knnSamplesRef.current = [];
    clearKNNFromStorage();
    console.log('[KNN] Muestras eliminadas.');
  }, []);

  // ── Pipeline principal ────────────────────────────────────────────────────

  const validate = useCallback(
    async (
      img: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
    ): Promise<ValidationResult> => {
      const emptyStages = { mobilenet: null, cnn: null, knn: null };

      if (!mobileNetRef.current || !cnnModelRef.current) {
        return {
          isFlower: false,
          className: null,
          confidence: 0,
          knnAgreement: null,
          finalResult: null,
          rejectionReason: null,
          stages: emptyStages,
        };
      }

      // ── Capa 1: ¿Es una flor? ──────────────────────────────────────────
      setValidatorState((s) => ({ ...s, status: 'checking_flower' }));
      await new Promise((r) => setTimeout(r, 50));

      const { isFlower, topLabel, confidence: mobileConf, embedding } =
        await checkIsFlower(img);

      const stagesMobilenet = { label: topLabel, confidence: mobileConf };

      if (!isFlower) {
        setValidatorState((s) => ({ ...s, status: 'done' }));
        return {
          isFlower: false,
          className: null,
          confidence: 0,
          knnAgreement: null,
          finalResult: null,
          rejectionReason: 'not_a_flower',
          stages: { mobilenet: stagesMobilenet, cnn: null, knn: null },
        };
      }

      // ── Capa 2: CNN propio ─────────────────────────────────────────────
      setValidatorState((s) => ({ ...s, status: 'classifying' }));
      await new Promise((r) => setTimeout(r, 50));

      const cnnResult = await classifyWithCNN(img);
      const stagesCNN = {
        label: cnnResult.label ?? 'incierto',
        rawScore: cnnResult.rawScore,
        confidence: cnnResult.confidence,
      };

      if (!cnnResult.label) {
        setValidatorState((s) => ({ ...s, status: 'done' }));
        return {
          isFlower: true,
          className: null,
          confidence: cnnResult.confidence,
          knnAgreement: null,
          finalResult: null,
          rejectionReason: 'uncertain_species',
          stages: { mobilenet: stagesMobilenet, cnn: stagesCNN, knn: null },
        };
      }

      // ── Capa 3: Validador KNN ──────────────────────────────────────────
      setValidatorState((s) => ({ ...s, status: 'validating_knn' }));
      await new Promise((r) => setTimeout(r, 50));

      const knnResult = validateWithKNN(embedding, cnnResult.label);
      const stagesKNN = { label: knnResult.label, confidence: knnResult.confidence };

      if (!knnResult.agrees) {
        setValidatorState((s) => ({ ...s, status: 'done' }));
        return {
          isFlower: true,
          className: cnnResult.label,
          confidence: cnnResult.confidence,
          knnAgreement: false,
          finalResult: null,
          rejectionReason: 'knn_disagreement',
          stages: { mobilenet: stagesMobilenet, cnn: stagesCNN, knn: stagesKNN },
        };
      }

      // ── Resultado final: todas las capas de acuerdo ────────────────────
      // Agregar muestra al KNN para mejorar futuras predicciones
      if (cnnResult.confidence > 70) {
        addKNNSample(embedding, cnnResult.label);
      }

      setValidatorState((s) => ({ ...s, status: 'done' }));
      return {
        isFlower: true,
        className: cnnResult.label,
        confidence: cnnResult.confidence,
        knnAgreement: true,
        finalResult: cnnResult.label,
        rejectionReason: null,
        stages: { mobilenet: stagesMobilenet, cnn: stagesCNN, knn: stagesKNN },
      };
    },
    [addKNNSample]
  );

  // Auto-carga al montar
  useEffect(() => {
    loadModels();
  }, [loadModels]);

  // Cleanup
  useEffect(() => {
    return () => {
      mobileNetRef.current?.dispose();
      cnnModelRef.current?.dispose();
    };
  }, []);

  return {
    validatorState,
    validate,
    loadModels,
    clearKNNSamples,
    knnSampleCount: knnSamplesRef.current.length,
  };
};
