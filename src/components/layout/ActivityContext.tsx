import { createContext, useContext, type ReactNode } from 'react';
import { useLibraryAlerts } from './useLibraryAlerts';

const Activity = createContext<ReturnType<typeof useLibraryAlerts> | null>(null);

// The bell and dashboard share a single set of live listeners.
export function ActivityProvider({children}: {key?:string; children: ReactNode}) {
  const value = useLibraryAlerts();
  return <Activity.Provider value={value}>{children}</Activity.Provider>;
}

export function useActivity() {
  const value = useContext(Activity);
  if (!value) throw Error('Missing ActivityProvider');
  return value;
}
