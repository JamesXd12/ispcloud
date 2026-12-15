import { useSyncExternalStore } from 'react';
import { getAppData, subscribeToAppData } from '@/lib/repository';

export function useAppData() {
  return useSyncExternalStore(subscribeToAppData, getAppData, getAppData);
}
