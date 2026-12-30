import React, { createContext, useState, useContext, useEffect } from 'react';
import { base44 } from '@/api/base44Client';
import { appParams } from '@/lib/app-params';
import { queryClientInstance } from '@/lib/query-client';
import { rendreListes, viderAppareil } from '@/lib/garde-appareil';
import { createAxiosClient } from '@base44/sdk/dist/utils/axios-client';

const AuthContext = createContext();

// Un serveur qui redémarre, un Codespace qui se réveille, un hébergeur qui
// sort de veille : la première requête échoue ou traîne, sans que la session
// ait bougé. On réessaie avant de conclure — seule une réponse 401/403 vaut
// déconnexion, jamais un réseau muet.
const estRefus = (e) => e?.status === 401 || e?.status === 403;
async function avecReprises(fn, { essais = 4, attente = 800 } = {}) {
  let derniere;
  for (let i = 0; i < essais; i += 1) {
    try {
      return await fn();
    } catch (e) {
      derniere = e;
      if (estRefus(e) || (e?.status >= 400 && e?.status < 500)) throw e;
      await new Promise((r) => setTimeout(r, attente * 2 ** i));
    }
  }
  throw derniere;
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [appPublicSettings, setAppPublicSettings] = useState(null); // Contains only { id, public_settings }

  useEffect(() => {
    checkAppState();
  }, []);

  const checkAppState = async () => {
    try {
      setIsLoadingPublicSettings(true);
      setAuthError(null);
      
      // First, check app public settings (with token if available)
      // This will tell us if auth is required, user not registered, etc.
      const appClient = createAxiosClient({
        baseURL: `${appParams.serverUrl}/api/apps/public`,
        headers: {
          'X-App-Id': appParams.appId
        },
        token: appParams.token, // Include token if available
        interceptResponses: true
      });
      
      // La session se vérifie en même temps que les réglages publics (3 nov. 2026, Jules : « Klocka s'ouvre, je vérifie
      // votre session : c'est super long ») : les deux allers-retours se faisaient l'un après l'autre.
      const moi = appParams.token ? avecReprises(() => base44.auth.me()).then((u) => ({ u }), (e) => ({ e })) : null;
      try {
        const publicSettings = await avecReprises(() =>
          appClient.get(`/prod/public-settings/by-id/${appParams.appId}`)
        );
        setAppPublicSettings(publicSettings);
        
        // If we got the app public settings successfully, check if user is authenticated
        if (moi) {
          await checkUserAuth(moi);
        } else {
          setIsLoadingAuth(false);
          setIsAuthenticated(false);
        }
        setIsLoadingPublicSettings(false);
      } catch (appError) {
        console.error('App state check failed:', appError);
        
        // Handle app-level errors
        if (appError.status === 403 && appError.data?.extra_data?.reason) {
          const reason = appError.data.extra_data.reason;
          if (reason === 'auth_required') {
            setAuthError({
              type: 'auth_required',
              message: 'Authentication required'
            });
          } else if (reason === 'user_not_registered') {
            setAuthError({
              type: 'user_not_registered',
              message: 'User not registered for this app'
            });
          } else {
            setAuthError({
              type: reason,
              message: appError.message
            });
          }
        } else {
          setAuthError({
            type: 'unknown',
            message: appError.message || 'Failed to load app'
          });
        }
        setIsLoadingPublicSettings(false);
        setIsLoadingAuth(false);
      }
    } catch (error) {
      console.error('Unexpected error:', error);
      setAuthError({
        type: 'unknown',
        message: error.message || 'An unexpected error occurred'
      });
      setIsLoadingPublicSettings(false);
      setIsLoadingAuth(false);
    }
  };

  const checkUserAuth = async (dejaLancee = null) => {
    try {
      // Now check if the user is authenticated
      setIsLoadingAuth(true);
      const r = dejaLancee ? await dejaLancee : null;
      if (r?.e) throw r.e;
      const currentUser = r ? r.u : await avecReprises(() => base44.auth.me());
      // Le compte lu ici sert aussi aux autres lectures du compte (useCurrentUser) : plus de second et troisième
      // aller-retour au démarrage de chaque page et de chaque aperçu (18 déc. 2026, Jules, par son clone).
      queryClientInstance.setQueryData(['current-user'], currentUser);
      // Ses dernières listes connues, avant le premier rendu (29 déc. 2026) : les pages les montrent et les relisent.
      await rendreListes(queryClientInstance, currentUser?.id).catch(() => {});
      setUser(currentUser);
      setIsAuthenticated(true);
      setIsLoadingAuth(false);
    } catch (error) {
      console.error('User auth check failed:', error);
      setIsLoadingAuth(false);
      setIsAuthenticated(false);

      if (estRefus(error)) {
        // Le serveur a répondu : la session n'existe plus.
        viderAppareil();
        setAuthError({
          type: 'auth_required',
          message: 'Authentication required'
        });
      } else {
        // Le serveur n'a pas répondu : on ne sait rien de la session, on ne
        // déconnecte pas — on le dit, et on propose de réessayer.
        setAuthError({
          type: 'serveur_injoignable',
          message: error?.message || 'Le serveur ne répond pas'
        });
      }
    }
  };

  const logout = (shouldRedirect = true) => {
    setUser(null);
    setIsAuthenticated(false);
    
    if (shouldRedirect) {
      // Use the SDK's logout method which handles token cleanup and redirect
      base44.auth.logout(window.location.href);
    } else {
      // Just remove the token without redirect
      base44.auth.logout();
    }
  };

  const navigateToLogin = () => {
    // Use the SDK's redirectToLogin method
    base44.auth.redirectToLogin(window.location.href);
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      isAuthenticated, 
      isLoadingAuth,
      isLoadingPublicSettings,
      authError,
      appPublicSettings,
      logout,
      navigateToLogin,
      checkAppState
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

/** Sans erreur hors du fournisseur (un composant partagé, une page publique) : null, ou le contexte. */
export const useAuthPeutEtre = () => useContext(AuthContext) || null;
