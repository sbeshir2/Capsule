// notify.jsx - the short black message in the bottom-right corner
// ("Added to your closet"), shared by every screen.
//
//   const notify = useNotify();
//   notify('Saved changes');
//
// Built on Radix Toast: it hides itself after a few seconds, can be swiped
// away, and a new message replaces the old one.
import { createContext, useCallback, useContext, useState } from 'react';
import { Toast } from 'radix-ui';

const NotifyContext = createContext(() => {});

export function NotifyProvider({ children }) {
  const [toast, setToast] = useState(null);
  const notify = useCallback(text => setToast({ text, id: Date.now() }), []);

  return (
    <Toast.Provider swipeDirection="right" label="Notification">
      <NotifyContext.Provider value={notify}>{children}</NotifyContext.Provider>
      {toast && (
        <Toast.Root key={toast.id} className="toast" duration={3500}>
          <Toast.Description className="toast-text">{toast.text}</Toast.Description>
          <Toast.Close className="toast-close" aria-label="Dismiss">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </Toast.Close>
        </Toast.Root>
      )}
      {/* The messages appear here, in the bottom-right corner */}
      <Toast.Viewport className="toast-spot" />
    </Toast.Provider>
  );
}

export const useNotify = () => useContext(NotifyContext);
