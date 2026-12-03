// App.jsx - the frame around every signed-in screen.
// It loads who is logged in once, shows the top navigation and footer,
// and swaps the middle of the page depending on the address:
//   /app/today      -> Today (outfit for the weather, the week ahead)
//   /app/closet     -> The Closet
//   /app/builder    -> Outfit Builder
//   /app/planner    -> The Planner (calendar)
//   /app/analytics  -> Wardrobe analytics
//   /app/wishlist   -> The Wishlist
import { useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { getMe } from './api.js';
import { NotifyProvider } from './notify.jsx';
import NavBar from './components/NavBar.jsx';
import Footer from './components/Footer.jsx';
import Today from './pages/Today.jsx';
import Closet from './pages/Closet.jsx';
import Builder from './pages/Builder.jsx';
import Planner from './pages/Planner.jsx';
import Analytics from './pages/Analytics.jsx';
import Wishlist from './pages/Wishlist.jsx';

export default function App() {
  const [user, setUser] = useState(null);

  // Runs once when the app opens. If nobody is logged in, api.js sends
  // the browser to the login page.
  useEffect(() => {
    getMe().then(setUser).catch(() => {});
  }, []);

  return (
    // reducedMotion="user": if someone has "Reduce motion" turned on in their
    // computer or phone settings, the animations are switched off for them.
    <MotionConfig reducedMotion="user">
      {/* NotifyProvider lets any screen show a short message (see notify.jsx) */}
      <NotifyProvider>
        <div className="app">
          <NavBar user={user} />
          <main className="app-main">
            <Routes>
              <Route path="/" element={<Navigate to="/today" replace />} />
              <Route path="/today" element={<Today user={user} />} />
              <Route path="/closet" element={<Closet />} />
              <Route path="/builder" element={<Builder />} />
              <Route path="/planner" element={<Planner />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/wishlist" element={<Wishlist />} />
              <Route path="*" element={<Navigate to="/today" replace />} />
            </Routes>
          </main>
          <Footer />
        </div>
      </NotifyProvider>
    </MotionConfig>
  );
}
