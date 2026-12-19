import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import { Shield } from 'lucide-react';
import { PublicView } from './components/PublicView';
import { AdminView } from './components/AdminView';
import { ShiftHelpersView } from './components/ShiftHelpersView';
import { MyShiftsView } from './components/MyShiftsView';
import { SwapBoardView } from './components/SwapBoardView';
import { AdminAuthProvider, useAdminAuth } from './lib/adminAuth';

function TopBar() {
  const location = useLocation();
  const { isAdmin, currentAdmin } = useAdminAuth();

  const isHome = location.pathname === '/' || location.pathname.startsWith('/event/');
  const isSwap = location.pathname === '/vagtbytte';
  const isMyShifts = location.pathname === '/mine-vagter';
  const isAdminRoute = location.pathname.startsWith('/admin');

  return (
    <header className="bg-blue-900 text-white border-b border-blue-950/60 no-print">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <Link
          to="/"
          className="flex items-center gap-2.5 text-sm sm:text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          <span className="w-8 h-8 bg-yellow-400 rounded-full flex items-center justify-center font-extrabold text-xs text-blue-950 shrink-0">
            FCS
          </span>
          <span className="hidden md:inline">FC Skanderborg Madbod 2026</span>
          <span className="md:hidden">FCS Madbod</span>
        </Link>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium">
          <Link
            to="/"
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              isHome
                ? 'border-yellow-400 text-white font-semibold'
                : 'border-transparent text-blue-100 hover:text-white'
            }`}
          >
            Vagtplaner
          </Link>
          <Link
            to="/vagtbytte"
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              isSwap
                ? 'border-yellow-400 text-white font-semibold'
                : 'border-transparent text-blue-100 hover:text-white'
            }`}
          >
            Vagtbytte
          </Link>
          <Link
            to="/mine-vagter"
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
              isMyShifts
                ? 'border-yellow-400 text-white font-semibold'
                : 'border-transparent text-blue-100 hover:text-white'
            }`}
          >
            Mine vagter
          </Link>
        </nav>

        {/* Zone 3: Single subtle Admin action */}
        <div className="flex items-center shrink-0">
          <Link
            to="/admin"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isAdminRoute
                ? 'bg-yellow-400 text-blue-950'
                : isAdmin
                  ? 'bg-blue-800 text-yellow-300 border border-yellow-400/40 hover:bg-blue-700'
                  : 'bg-blue-800/80 hover:bg-blue-800 text-blue-100 hover:text-white border border-blue-700/60'
            }`}
            title={isAdmin && currentAdmin ? `Logget ind som ${currentAdmin.name}` : 'Admin login'}
          >
            <Shield className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isAdmin ? 'Admin' : 'Admin'}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}

export default function App() {
  return (
    <AdminAuthProvider>
      <BrowserRouter>
        <div className="min-h-screen bg-slate-50 font-sans text-slate-900 flex flex-col">
          <TopBar />

          <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
            <Routes>
              <Route path="/" element={<PublicView />} />
              <Route path="/event/:eventId" element={<PublicView />} />
              <Route path="/vagtbytte" element={<SwapBoardView />} />
              <Route path="/mine-vagter" element={<MyShiftsView />} />
              <Route path="/admin" element={<AdminView />} />
              <Route path="/shift/:shiftId/helpers" element={<ShiftHelpersView />} />
            </Routes>
          </main>
        </div>
      </BrowserRouter>
    </AdminAuthProvider>
  );
}
