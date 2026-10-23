import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { serviceDate } from './queue-store';

export function useServiceDate(): string {
  const [date, setDate] = useState(() => serviceDate());
  useEffect(() => {
    const update = () => setDate(serviceDate());
    const timer = setInterval(update, 30000);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') update(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, []);
  return date;
}
