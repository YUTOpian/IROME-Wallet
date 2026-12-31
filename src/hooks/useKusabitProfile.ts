import { useKusabitExternal } from './useWatchOnly';

export function useKusabitProfile(): boolean {
  return useKusabitExternal();
}
