import { useState, useCallback, useMemo } from 'react';
import { useTranslation } from '@/i18n';
import {
  setCurrentLayerId,
  // ADR-358 Phase 9D-5a: id-first reader SSoT (LayerStore lookup + legacy name fallback).
  resolveEntityLayerName,
} from '../../../stores/LayerStore';
// ADR-721 §5 — ΕΝΑ leaf πάνω στο LayerStore, όχι χειρόγραφο useSyncExternalStore ανά καταναλωτή.
import { useLayerStoreSnapshot } from '../../../stores/useLayerStore';
// ADR-721 §7 — μόνιμη αλλαγή flag = μία πόρτα (έγγραφο + runtime προβολή).
import { toggleLayerFlag } from '../../../services/layer-flags-writer';
// ADR-557 — live current-level scene via the `useCurrentLevelScene()` SSoT hook (Level interface has no `scene` field; storage lives in `LevelsSystem.sceneManagerRef`).
import { useCurrentLevelScene } from '../../../systems/levels/useCurrentLevelScene';
// ADR-358 Q8 — η επιλογή «τρέχον layer» γράφεται ΜΟΝΟ στην ανθρώπινη ενέργεια (μία πόρτα).
import { persistCurrentLayerChoice, useCurrentLayerScope } from '../layer-picker/current-layer-choice';
import type { SceneLayer, AecLayerCategory, AnySceneEntity } from '../../../types/entities';
import type { Layer, Category, LayerManagerState, LayerManagerActions } from './types';

export interface LayerManagerStateHook {
  state: LayerManagerState;
  actions: LayerManagerActions;
  layers: Layer[];
  categories: Category[];
}

function sceneLayerToUi(layer: SceneLayer, isCurrent: boolean, elementCount: number): Layer {
  return {
    id: layer.id ?? layer.name,
    name: layer.name,
    category: layer.category ?? 'general',
    visible: layer.visible,
    elements: elementCount,
    isCurrent,
  };
}

function getUniqueCategories(layers: readonly SceneLayer[]): Set<AecLayerCategory> {
  const cats = new Set<AecLayerCategory>();
  for (const layer of layers) {
    const cat = (layer.category ?? 'general') as AecLayerCategory;
    cats.add(cat);
  }
  return cats;
}

export function useLayerManagerState(): LayerManagerStateHook {
  const { t } = useTranslation(['dxf-viewer-shell']);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isConnected, setIsConnected] = useState(true);
  const [lastSyncTime] = useState(new Date());

  const storeSnapshot = useLayerStoreSnapshot();

  const scene = useCurrentLevelScene();

  const layers = useMemo<Layer[]>(() => {
    if (storeSnapshot.layers.length === 0) return [];

    return storeSnapshot.layers.map((layer) => {
      const elementCount = scene
        // ADR-358 Phase 9D-5a: id-first resolution via LayerStore (post-rename stale-name guard).
        ? scene.entities.filter((e: AnySceneEntity) => resolveEntityLayerName(e) === layer.name).length
        : 0;
      const isCurrent = storeSnapshot.currentLayerId === (layer.id ?? layer.name);
      return sceneLayerToUi(layer, isCurrent, elementCount);
    });
  }, [storeSnapshot.layers, storeSnapshot.currentLayerId, scene]);

  const categories = useMemo<Category[]>(() => {
    const uniqueCats = getUniqueCategories(storeSnapshot.layers);
    const result: Category[] = [
      { value: 'all', label: t('layerPicker.category.all') || 'All' },
    ];
    uniqueCats.forEach((cat) => {
      const key = `layerPicker.category.${cat}`;
      result.push({ value: cat, label: t(key) || cat });
    });
    return result;
  }, [storeSnapshot.layers, t]);

  /**
   * ADR-721 §7 — γράφει στο **έγγραφο** (και, ατομικά, στη runtime προβολή) αντί για σκέτο
   * `upsertLayer`.
   *
   * Πριν, το κουμπί έκρυβε το layer αλλά τίποτα δεν αποθηκευόταν: το επόμενο hydration από
   * το έγγραφο το επανέφερε. Πρακτικά «κρύψε → σχεδίασε οτιδήποτε → το layer ξαναφάνηκε».
   *
   * Το `fallbackWhenUnset: true` κωδικοποιεί ότι `visible: undefined` σημαίνει **αναμμένο**
   * (§1) — το παλιό `!target.visible` έδινε `!undefined === true`, δηλαδή ζητούσε «άναψέ το»
   * ενώ ήταν ήδη αναμμένο, και το πρώτο κλικ έμοιαζε νεκρό.
   */
  const toggleLayerVisibility = useCallback((layerId: string) => {
    toggleLayerFlag(layerId, 'visible', true);
  }, []);

  const currentLayerScope = useCurrentLayerScope();
  const setCurrentLayer = useCallback(
    (layerId: string) => {
      setCurrentLayerId(layerId);
      persistCurrentLayerChoice(currentLayerScope);
    },
    [currentLayerScope],
  );

  const updateSearchQuery = useCallback((query: string) => {
    setSearchQuery(query);
  }, []);

  const updateSelectedCategory = useCallback((category: string) => {
    setSelectedCategory(category);
  }, []);

  const updateConnectionStatus = useCallback((connected: boolean) => {
    setIsConnected(connected);
  }, []);

  const state: LayerManagerState = {
    searchQuery,
    selectedCategory,
    isConnected,
    lastSyncTime,
  };

  const actions: LayerManagerActions = {
    setSearchQuery: updateSearchQuery,
    setSelectedCategory: updateSelectedCategory,
    setIsConnected: updateConnectionStatus,
    toggleLayerVisibility,
    setCurrentLayer,
  };

  return {
    state,
    actions,
    layers,
    categories,
  };
}
