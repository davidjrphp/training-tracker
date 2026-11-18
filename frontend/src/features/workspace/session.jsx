import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../../shared/lib/api.js';
import { personaFor } from '../../shared/lib/format.js';

const SessionContext = createContext(null);

export function SessionProvider({ user, onUserChange, children }) {
  const [lookups, setLookups] = useState(null);
  const [lookupsError, setLookupsError] = useState(null);

  const loadLookups = useCallback(async () => {
    try {
      const response = await api.get('/lookups/training');
      setLookups(response.data);
      setLookupsError(null);
    } catch (error) {
      setLookupsError(error);
    }
  }, []);

  useEffect(() => {
    loadLookups();
  }, [loadLookups]);

  const value = useMemo(() => {
    const persona = personaFor(user);

    return {
      user,
      persona,
      isAdmin: persona === 'admin',
      isManager: persona === 'admin' || persona === 'coordinator',
      isTrainer: persona === 'trainer',
      lookups,
      lookupsError,
      reloadLookups: loadLookups,
      setUser: onUserChange,
    };
  }, [user, lookups, lookupsError, loadLookups, onUserChange]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);

  if (!context) {
    throw new Error('useSession must be used inside the staff workspace.');
  }

  return context;
}

/** Districts of a province from the cached geography lookups. */
export function districtsOf(lookups, provinceId) {
  const province = lookups?.geography?.find((item) => String(item.id) === String(provinceId));

  return province?.districts ?? [];
}
