import React, { useState, useEffect, useRef, useContext } from 'react';
// TripContext provides the currently selected trip id across the app
export const TripContext = React.createContext({ currentTripId: null, setCurrentTripId: () => {}, lastVisitedTab: null, setLastVisitedTab: () => {}, lastFiltersPerTab: {}, userId: null });
import { createPortal } from 'react-dom';
import { 
  Users, MapPin, Wallet, Calendar, Plus, Plane, FileText, Trash2, Download, ShieldCheck, Sparkles, Search, X, Navigation, User, Smartphone, ChevronRight, Utensils, CreditCard, Phone
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, addDoc, onSnapshot, doc, updateDoc, deleteDoc, setDoc, getDocs, query, serverTimestamp, arrayUnion, arrayRemove } from 'firebase/firestore';

// Read firebase config from window or Vite env
const firebaseConfig = (typeof window !== 'undefined' && window.__FIREBASE_CONFIG)
  ? window.__FIREBASE_CONFIG
  : (import.meta.env.VITE_FIREBASE_CONFIG ? JSON.parse(import.meta.env.VITE_FIREBASE_CONFIG) : null);

const app = firebaseConfig ? initializeApp(firebaseConfig) : null;
const auth = app ? getAuth(app) : null;
const db = app ? getFirestore(app) : null;
const appId = import.meta.env.VITE_APP_ID || 'default-app-id';
const GOOGLE_PLACES_KEY = import.meta.env.VITE_GOOGLE_PLACES_KEY || (typeof window !== 'undefined' && window.__GOOGLE_PLACES_KEY) || '';

// Gemini API wrapper (key via Vite env)
const callGemini = async (prompt, systemInstruction = "") => {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY || '';
  if (!apiKey) return null;
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          systemInstruction: { parts: [{ text: systemInstruction }] }
        })
      }
    );
    const data = await response.json();
    if (!data.candidates || !data.candidates[0]) throw new Error('No response');
    return data.candidates[0].content.parts[0].text;
  } catch (error) {
    console.error('Gemini API Error:', error);
    return null;
  }
};

// Styles (kept as classes; Tailwind is loaded in index.html)
const liquidCard = "bg-gray-900/40 backdrop-blur-2xl border border-white/10 shadow-[0_8px_32px_0_rgba(0,0,0,0.36)] rounded-[32px]";
const liquidInput = "bg-gray-800/30 backdrop-blur-xl border border-white/10 text-white placeholder-gray-400 rounded-2xl focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all shadow-inner";
const liquidBtn = "backdrop-blur-xl shadow-lg transition-all active:scale-95 select-none cursor-pointer border border-white/5";
const activeTabColor = "text-blue-400 drop-shadow-[0_0_15px_rgba(96,165,250,0.6)]";

// Toast
const Toast = ({ msg, show }) => (
  <div className={`fixed top-6 left-1/2 -translate-x-1/2 z-[100] bg-black/60 backdrop-blur-xl text-white px-6 py-3 rounded-full shadow-2xl border border-white/10 transition-all duration-300 flex items-center gap-2 pointer-events-none ${show ? 'translate-y-0 opacity-100' : '-translate-y-10 opacity-0'}`}>
    <Sparkles size={18} className="text-blue-400" />
    <span className="text-sm font-medium tracking-wide">{msg}</span>
  </div>
);

// Modal
const Modal = ({ isOpen, onClose, title, children }) => {
  if (!isOpen) return null;
  const modalContent = (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
      <div className={`${liquidCard} w-full max-w-md p-6 flex flex-col max-h-[85vh] border-white/20`}>
        <div className="flex justify-between items-center mb-6 flex-shrink-0">
          <h3 className="text-xl font-bold text-white flex items-center gap-2 tracking-tight">{title}</h3>
          <button onClick={onClose} className="p-2 bg-white/5 rounded-full hover:bg-white/10 transition-colors text-gray-400 hover:text-white"><X size={20} /></button>
        </div>
        <div className="overflow-y-auto flex-grow scrollbar-hide space-y-4">{children}</div>
      </div>
    </div>
  );
  if (typeof document !== 'undefined') return createPortal(modalContent, document.body);
  return null;
};

// Error boundary to catch render errors and show diagnostics
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, info: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary caught', error, info);
    this.setState({ error, info });
  }

  reset = () => this.setState({ hasError: false, error: null, info: null });

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6">
          <div className="bg-red-900/80 text-white p-4 rounded-lg">
            <h3 className="text-lg font-bold">Something broke</h3>
            <p className="text-sm mt-2">An error occurred while rendering. Details below.</p>
            <pre className="text-xs mt-3 whitespace-pre-wrap">{String(this.state.error)}</pre>
            <div className="mt-4">
              <button onClick={this.reset} className="px-4 py-2 bg-white text-black rounded">Try Again</button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// --- Vault view (kept minimal) ---
const VaultView = ({ setToast }) => {
  const { currentTripId } = useContext(TripContext);
  const tripKey_vault = String(currentTripId || 'global');
  const vaultKey = `vault_${tripKey_vault}`;
  const [docs, setDocs] = useState(() => JSON.parse(localStorage.getItem(vaultKey) || '[]'));
  const [showModal, setShowModal] = useState(false);
  const [newDocName, setNewDocName] = useState('');
  const [newDocType, setNewDocType] = useState('Ticket');
  const fileInputRef = useRef(null);

  useEffect(() => { try { localStorage.setItem(vaultKey, JSON.stringify(docs)); } catch (e) { setToast('Storage full. Could not save.'); } }, [docs, vaultKey]);

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 2000000) { setToast('File too large for Vault (Max 2MB)'); return; }
    const reader = new FileReader();
    reader.onload = (e) => {
      const base64 = e.target.result;
      setDocs([...docs, { id: Date.now(), name: newDocName || file.name, type: newDocType, date: new Date().toISOString(), fileData: base64, fileName: file.name }]);
      setNewDocName(''); setShowModal(false); setToast('Document secured locally');
    };
    reader.readAsDataURL(file);
  };

  const triggerUpload = () => { if (!newDocName) { setToast('Please enter a name first'); return; } fileInputRef.current.click(); };
  const deleteDocItem = (id) => setDocs(docs.filter(d => d.id !== id));
  const downloadDoc = (doc) => { if (!doc.fileData) { setToast('No file attached'); return; } const link = document.createElement('a'); link.href = doc.fileData; link.download = doc.fileName || 'document'; link.click(); };

  return (
    <div className="space-y-6 pb-24 animate-fade-in">
      <div className="flex justify-between items-center pr-16">
        <div>
          <h2 className="text-3xl font-bold text-white tracking-tight">Vault</h2>
          <p className="text-gray-400 text-sm">Secure Local Storage</p>
        </div>
        <button onClick={() => setShowModal(true)} className={`${liquidBtn} p-3 rounded-full bg-blue-500/20 text-blue-300 border-blue-500/30`}><Plus size={24} /></button>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {docs.map(doc => (
          <div key={doc.id} className={`${liquidCard} p-4 flex items-center justify-between group`}>
            <div className="flex items-center gap-4 overflow-hidden">
              <div className={`p-3 rounded-2xl flex-shrink-0 ${doc.type === 'Ticket' ? 'bg-orange-500/20 text-orange-400' : 'bg-purple-500/20 text-purple-400'}`}>
                {doc.type === 'Ticket' ? <Plane size={20}/> : <FileText size={20}/>}
              </div>
              <div className="min-w-0">
                <h4 className="font-bold text-white truncate">{doc.name}</h4>
                <p className="text-xs text-gray-400 uppercase tracking-wider truncate">{doc.type} • {new Date(doc.date).toLocaleDateString()}</p>
              </div>
            </div>
            <div className="flex gap-2">
              {doc.fileData && (<button onClick={() => downloadDoc(doc)} className="p-2 bg-white/5 rounded-full text-blue-400 hover:bg-blue-500/20"><Download size={16}/></button>)}
              <button onClick={() => deleteDocItem(doc.id)} className="p-2 bg-white/5 rounded-full text-gray-400 hover:text-red-400"><Trash2 size={16}/></button>
            </div>
          </div>
        ))}
        {docs.length === 0 && (<div className={`${liquidCard} p-8 text-center border-dashed border-white/10`}><ShieldCheck className="mx-auto text-gray-600 mb-2" size={32} /><p className="text-gray-500">No items in vault.</p></div>)}
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Add to Vault">
        <input placeholder="Document Name (e.g. Flight to Goa)" className={`${liquidInput} w-full p-4`} value={newDocName} onChange={e => setNewDocName(e.target.value)} />
        <div className="flex gap-2">
          {['Ticket', 'ID', 'Booking', 'Other'].map(t => (<button key={t} onClick={() => setNewDocType(t)} className={`flex-1 py-3 rounded-xl text-sm font-medium transition-all ${newDocType === t ? 'bg-blue-600 text-white shadow-lg' : 'bg-white/5 text-gray-400'}`}>{t}</button>))}
        </div>
        <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" accept="image/*,application/pdf" />
        <button onClick={triggerUpload} className="w-full py-4 bg-white text-black font-bold rounded-2xl hover:bg-gray-200 transition-colors flex items-center justify-center gap-2"><UploadSVG/> Upload Document</button>
        <p className="text-[10px] text-gray-500 text-center">Files saved locally on device. Max 2MB.</p>
      </Modal>
    </div>
  );
};

// Simple Upload icon inline to avoid extra imports
const UploadSVG = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 3v12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/><path d="M8 7l4-4 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/><path d="M21 21H3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
);
// Standard pencil icon used across the app for edit actions
const PencilIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/><path d="M20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
);

// small standardized icon button classes
const iconBtn = "p-2 rounded-full bg-white/5 text-gray-300 hover:text-blue-300";
const mobileFriendlyToggle = "py-2 px-3 rounded-md bg-white/5 text-white text-sm touch-manage";

// Explore view (trimmed to keep focus on PWA conversion)
const ExploreView = ({ setToast, user, setActiveTab, profile, showNewTrip, setShowNewTrip }) => {
  const { setCurrentTripId } = useContext(TripContext);
  const [trips, setTrips] = useState([]);
  const shareWatchRef = useRef(null);
  const [sharingTrip, setSharingTrip] = useState(null);
  const [showLiveModal, setShowLiveModal] = useState(false);
  const [liveLocations, setLiveLocations] = useState([]);
  // track last click for deletion confirmation (optional)
  const [showPolls, setShowPolls] = useState(false);
  const [tripMode, setTripMode] = useState('ai');
  const [tripDest, setTripDest] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [expandedTrip, setExpandedTrip] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [pwaPrompt, setPwaPrompt] = useState(null);

  useEffect(() => {
    // Load trips from localStorage; if none, use sensible defaults
    try {
      const stored = JSON.parse(localStorage.getItem('aether_trips') || 'null');
      if (stored && Array.isArray(stored) && stored.length > 0) setTrips(stored);
      else setTrips([
        { id: 1, dest: 'Goa, India', dates: '2025-12-12', end: '2025-12-15', img: 'from-orange-500 to-pink-500', notes: 'Beach vibes & parties' },
        { id: 2, dest: 'Manali, HP', dates: '2026-01-24', end: '2026-01-28', img: 'from-cyan-500 to-blue-600', notes: 'Snow trekking' }
      ]);
    } catch (e) {
      console.warn('Failed to parse stored trips', e);
    }

    // handle PWA install prompt
    const handler = (e) => { e.preventDefault(); setPwaPrompt(e); };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Persist trips to localStorage so they survive refreshes and tab changes
  useEffect(() => { try { localStorage.setItem('aether_trips', JSON.stringify(trips)); } catch (e) { console.warn('Could not persist trips', e); } }, [trips]);

  const installPwa = () => { if (pwaPrompt) { pwaPrompt.prompt(); setPwaPrompt(null); } };

  const handleCreateTrip = async () => {
    if (!tripDest) return;
    setIsGenerating(true);
    let finalItinerary = [];
    if (tripMode === 'ai') {
      const prompt = `Suggest 3 must-visit places in ${tripDest}. Return JSON array of strings.`;
      const res = await callGemini(prompt, 'JSON array of strings only');
      try { const suggestions = JSON.parse(res.replace(/```json/g, '').replace(/```/g, '').trim()); suggestions.forEach((s, i) => finalItinerary.push({ title: s, time: `Day ${i+1} 10:00`, location: tripDest })); } catch(e){}
    } else { finalItinerary.push({ title: 'Arrival', time: `${startDate} 10:00`, location: tripDest }); }

    const newTrip = { id: Date.now(), dest: tripDest, dates: startDate || 'TBD', end: endDate || 'TBD', img: 'from-purple-500 to-indigo-600', notes: tripMode === 'ai' ? 'AI Generated Plan' : 'Manual Trip' };
    const next = [...trips, newTrip];
    setTrips(next);
    try { window.dispatchEvent(new CustomEvent('trips:updated', { detail: next })); } catch(e){}

    // persist trip-scoped itinerary to Firestore when available
    if (db && finalItinerary.length > 0) {
      try {
        for (const item of finalItinerary) {
          await addDoc(collection(db, 'artifacts', appId, 'trips', String(newTrip.id), 'itinerary'), { ...item, completed: false, dates: startDate ? `${startDate} - ${endDate}` : 'TBD' });
        }
      } catch (e) { console.warn('Could not write trip itinerary to Firestore', e); }
    }

    // make the newly created trip the active trip
    try { setCurrentTripId(String(newTrip.id)); } catch(e){}

    setIsGenerating(false); setShowNewTrip(false); setTripDest(''); setStartDate(''); setEndDate(''); setToast(`Trip to ${tripDest} created!`);
  };

  const [liveSuggestions, setLiveSuggestions] = useState([]);
  const [showSuggestionsModal, setShowSuggestionsModal] = useState(false);

  const getLiveSuggestions = async () => {
    setToast('Scanning nearby...');
    if (!navigator || !navigator.geolocation) { setToast('Geolocation not available'); return; }
    try {
      navigator.geolocation.getCurrentPosition(async (pos) => {
        const lat = pos.coords.latitude; const lon = pos.coords.longitude;
        const radius = 3000;
        // search for nearby attractions, parks, restaurants
        const q = `[out:json][timeout:25];(node(around:${radius},${lat},${lon})[tourism=attraction];node(around:${radius},${lat},${lon})[leisure=park];node(around:${radius},${lat},${lon})[amenity=restaurant];);out center;`;
        try {
          if (GOOGLE_PLACES_KEY) {
            const placesUrl = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?key=${GOOGLE_PLACES_KEY}&location=${lat},${lon}&radius=${radius}&keyword=attraction|park|restaurant`;
            const res = await fetch(placesUrl);
            const data = await res.json();
            const elems = (data && data.results) || [];
            const results = elems.slice(0, 20).map(e => ({ id: e.place_id || e.id, name: e.name || 'Unknown', lat: e.geometry?.location?.lat, lon: e.geometry?.location?.lng, tags: {} }));
            if (results.length === 0) { setToast('No nearby suggestions found'); return; }
            setLiveSuggestions(results);
            setShowSuggestionsModal(true);
          } else {
            const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: q, headers: { 'Content-Type': 'text/plain' } });
            const data = await res.json();
            const elems = (data && data.elements) || [];
            const results = elems.slice(0, 20).map(e => ({ id: e.id, name: (e.tags && (e.tags.name || e.tags['addr:street'])) || 'Unknown', lat: e.lat || (e.center && e.center.lat), lon: e.lon || (e.center && e.center.lon), tags: e.tags || {} }));
            if (results.length === 0) { setToast('No nearby suggestions found'); return; }
            setLiveSuggestions(results);
            setShowSuggestionsModal(true);
          }
        } catch (e) { console.warn('Nearby suggestions error', e); setToast('Could not fetch nearby suggestions'); }
      }, (err) => { console.warn('geo err', err); setToast('Location permission denied'); }, { enableHighAccuracy: true, timeout: 10000 });
    } catch (e) { console.warn('Live suggestions failed', e); setToast('Could not fetch location'); }
  };

  // show latest created trips first (assumes `id` increases over time)
  const filteredTrips = [...trips].sort((a,b) => (b.id || 0) - (a.id || 0)).filter(t => t.dest.toLowerCase().includes(searchQuery.toLowerCase()));

  // showNewTrip is controlled by App via props

  return (
    <div className="space-y-8 pb-24 animate-fade-in">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-4xl font-bold text-white tracking-tighter">Welcome, <br/>{(profile && profile.name) || user?.displayName || user?.email?.split('@')[0] || 'Traveler'}</h1>
        </div>
      </div>

      <div className="relative group">
        <div className="absolute -inset-0.5 bg-gradient-to-r from-blue-500 to-purple-600 rounded-2xl opacity-30 group-hover:opacity-50 transition duration-500 blur"></div>
        <div className={`relative flex items-center ${liquidCard} p-0 overflow-hidden`}>
          <Search className="ml-4 text-gray-400" size={20}/>
          <input placeholder="Search your trips..." className="w-full bg-transparent border-none text-white p-4 focus:ring-0 placeholder-gray-500 focus:outline-none" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
        </div>
      </div>

      <button onClick={getLiveSuggestions} className="w-full p-4 rounded-[24px] bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 hover:scale-[1.02] transition-transform"><MapPin size={20} className="animate-pulse"/> What's Near Me Now?</button>

      <Modal isOpen={showSuggestionsModal} onClose={() => setShowSuggestionsModal(false)} title="Nearby Suggestions">
        <div className="space-y-3">
          {liveSuggestions.map(s => (
            <div key={s.id} className={`${liquidCard} p-3 flex justify-between items-center`}>
              <div>
                <div className="font-medium text-white">{s.name}</div>
                <div className="text-xs text-gray-400">{s.tags && s.tags.phone ? s.tags.phone : ''}</div>
              </div>
              <div className="flex gap-2"><button onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}`, '_blank')} className="py-2 px-3 bg-blue-600 rounded text-white">Directions</button></div>
            </div>
          ))}
        </div>
      </Modal>

      <div>
        <div className="flex justify-between items-center mb-4"><h3 className="text-lg font-bold text-white">Upcoming Trips</h3><button onClick={() => setShowNewTrip(true)} className="text-blue-400 text-sm font-medium">+ New Trip</button></div>
        <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide">
          {filteredTrips.map(trip => (
            <div key={trip.id} className={`min-w-[260px] h-40 rounded-3xl bg-gradient-to-br ${trip.img} p-5 relative overflow-hidden flex flex-col justify-end shadow-lg transition-transform`}>
              <div className="absolute inset-0 bg-black/20"></div>
              <div className="absolute top-4 right-4 flex gap-2 z-20">
                <button onClick={() => { setExpandedTrip(trip); }} className="bg-white/20 p-2 rounded-full"><ChevronRight size={18} className="text-white" /></button>
                <button onClick={() => {
                  // delete trip with cleanup
                  const confirmDelete = window.confirm(`Delete trip ${trip.dest}?`);
                  if (!confirmDelete) return;
                  try {
                    const updated = trips.filter(t => t.id !== trip.id);
                    setTrips(updated);
                    try { window.dispatchEvent(new CustomEvent('trips:updated', { detail: updated })); } catch(e){}
                    localStorage.setItem('aether_trips', JSON.stringify(updated));
                    // remove any per-trip data for this trip
                    try {
                      const tripKey = String(trip.id || (trip.dest + '_' + (trip.dates || 'TBD')));
                      const keysToRemove = [
                        'itinerary_' + tripKey,
                        'aether_itinerary_reminders_' + tripKey,
                        'aether_polls_' + tripKey,
                        'vault_' + tripKey,
                        'aether_group_expenses_' + tripKey,
                        'aether_budget_' + tripKey,
                        'aether_shared_locations_' + tripKey
                      ];
                      keysToRemove.forEach(k => { try { localStorage.removeItem(k); } catch(e){} });
                    } catch(e) {}
                    setToast('Trip removed');
                  } catch (e) { console.warn('Failed to delete trip', e); setToast('Could not delete trip'); }
                }} className="bg-white/5 p-2 rounded-full text-red-400 hover:bg-red-400/10"><Trash2 size={16} /></button>
              </div>
              <div className="relative z-10" onClick={() => setExpandedTrip(trip)} style={{cursor:'pointer'}}>
                <h4 className="text-2xl font-bold text-white leading-none">{trip.dest}</h4>
                <p className="text-sm text-white/80 mt-1 font-mono">{trip.dates}</p>
              </div>
            </div>
          ))}
          {filteredTrips.length === 0 && <div className="text-gray-500 italic">No trips found.</div>}
        </div>
      </div>

      {pwaPrompt && (<button onClick={installPwa} className={`${liquidCard} p-4 flex items-center justify-center gap-3 w-full hover:bg-white/5`}><Smartphone size={20} className="text-blue-400"/><span className="font-bold text-white">Install App</span></button>)}

      {/* Vault embedded on Home as requested */}
      <div className="mt-6">
        <h3 className="text-lg font-bold text-white mb-3">Vault</h3>
        <VaultView setToast={setToast} />
      </div>

      {/* Quick access to Polls moved into Explore to be less prominent */}
      <div className="mt-6">
        <h3 className="text-lg font-bold text-white mb-3">Polls</h3>
        <div className={`${liquidCard} p-4`}>
          <div className="font-medium text-white mb-2">Community Polls</div>
          <div className="text-sm text-gray-400 mb-3">Preview of ongoing polls — vote quickly from here.</div>
          <div className="space-y-2">
            <PollsPreview />
          </div>
        </div>
      </div>

      <Modal isOpen={showNewTrip} onClose={() => setShowNewTrip(false)} title="Plan Journey">
        <div className="flex bg-white/5 p-1 rounded-xl mb-6"><button onClick={() => setTripMode('ai')} className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${tripMode === 'ai' ? 'bg-blue-600 text-white' : 'text-gray-400'}`}>AI Auto-Plan</button><button onClick={() => setTripMode('manual')} className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${tripMode === 'manual' ? 'bg-blue-600 text-white' : 'text-gray-400'}`}>Manual</button></div>
        <div className="space-y-4">
          <input placeholder="Destination (e.g. Jaipur)" className={`${liquidInput} w-full p-4`} value={tripDest} onChange={e => setTripDest(e.target.value)} />
          <div className="grid grid-cols-2 gap-2"><div><label className="text-xs text-gray-500 ml-2 mb-1 block">Start</label><input type="date" className={`${liquidInput} w-full p-3`} value={startDate} onChange={e => setStartDate(e.target.value)} /></div><div><label className="text-xs text-gray-500 ml-2 mb-1 block">End</label><input type="date" className={`${liquidInput} w-full p-3`} value={endDate} onChange={e => setEndDate(e.target.value)} /></div></div>
          <button onClick={handleCreateTrip} disabled={isGenerating} className="w-full py-4 bg-gradient-to-r from-purple-600 to-blue-600 rounded-2xl text-white font-bold shadow-lg flex items-center justify-center gap-2">{isGenerating ? 'Generating...' : (tripMode === 'ai' ? 'Generate' : 'Add Trip')}</button>
        </div>
      </Modal>

      <Modal isOpen={showPolls} onClose={() => setShowPolls(false)} title="Polls">
        <VotingView user={user} setToast={setToast} />
      </Modal>

      <Modal isOpen={expandedTrip} onClose={() => setExpandedTrip(null)} title="Trip Details">
        {expandedTrip && (
          <div className="space-y-4">
            <div className={`h-32 w-full rounded-2xl bg-gradient-to-br ${expandedTrip.img} mb-4`}></div>
            <h2 className="text-2xl font-bold text-white">{expandedTrip.dest}</h2>
            <div className="grid grid-cols-2 gap-4"><div className="bg-white/5 p-3 rounded-xl"><p className="text-xs text-gray-500">Start</p><p className="text-white font-mono">{expandedTrip.dates}</p></div><div className="bg-white/5 p-3 rounded-xl"><p className="text-xs text-gray-500">End</p><p className="text-white font-mono">{expandedTrip.end || 'TBD'}</p></div></div>
            <div className="bg-white/5 p-4 rounded-xl"><p className="text-xs text-gray-500 mb-1">Notes</p><p className="text-gray-300">{expandedTrip.notes}</p></div>
            <div className="flex gap-2">
              <button onClick={() => { setExpandedTrip(null); setActiveTab('itinerary'); }} className="flex-1 py-3 bg-white/10 rounded-xl text-blue-300 hover:bg-white/20">View Itinerary</button>
              <button onClick={() => {
                // book flights via google search using trip dates when available
                const dest = expandedTrip.dest;
                const depart = expandedTrip.dates || '';
                const ret = expandedTrip.end || '';
                const q = encodeURIComponent(`flights to ${dest} depart ${depart} return ${ret}`);
                window.open(`https://www.google.com/search?q=${q}`, '_blank');
              }} className="flex-1 py-3 bg-gradient-to-r from-purple-600 to-blue-600 rounded-xl text-white">Book Flight</button>
            </div>
            <div className="flex gap-2">
              <button onClick={() => {
                // booking.com search
                const dest = encodeURIComponent(expandedTrip.dest);
                const checkin = expandedTrip.dates || '';
                const checkout = expandedTrip.end || '';
                let url = `https://www.booking.com/searchresults.html?ss=${dest}`;
                // include dates in search query string (booking.com supports simple search params)
                if (checkin) url += `&checkin=${encodeURIComponent(checkin)}`;
                if (checkout) url += `&checkout=${encodeURIComponent(checkout)}`;
                window.open(url, '_blank');
              }} className="flex-1 py-3 bg-emerald-600 rounded-xl text-white">Book Stay</button>
              <button onClick={async () => {
                const tripKey = expandedTrip.dest + '_' + (expandedTrip.dates || 'TBD');
                if (!navigator.geolocation) { setToast('Geolocation not supported'); return; }
                if (sharingTrip === tripKey) {
                  // stop
                  try { navigator.geolocation.clearWatch(shareWatchRef.current); } catch(e){}
                  shareWatchRef.current = null; setSharingTrip(null); setToast('Stopped sharing location');
                } else {
                  if (!user) { setToast('Sign in or use app anonymously to share'); }
                  setSharingTrip(tripKey);
                  setToast('Sharing location (will update every few seconds)');
                  shareWatchRef.current = navigator.geolocation.watchPosition(async (pos) => {
                    const lat = pos.coords.latitude; const lng = pos.coords.longitude;
                    if (db && user) {
                          try {
                            const docId = `${tripKey}_${user.uid}`;
                            await setDoc(doc(db, 'artifacts', appId, 'trips', tripKey, 'shared_locations', docId), { lat, lng, updatedAt: Date.now(), name: user.displayName || 'Traveler' });
                          } catch (e) { console.warn('Could not update remote location', e); }
                        } else {
                          try { const key = 'aether_shared_locations_' + tripKey; const existing = JSON.parse(localStorage.getItem(key) || '{}'); existing[user?.uid || 'local-user'] = { lat, lng, updatedAt: Date.now(), name: user?.displayName || 'Traveler' }; localStorage.setItem(key, JSON.stringify(existing)); } catch(e){ }
                        }
                  }, (err) => { console.warn('geo err', err); setToast('Could not read location'); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 });
                }
              }} className="py-3 px-4 bg-white/5 rounded-xl text-white">{sharingTrip === (expandedTrip.dest + '_' + (expandedTrip.dates || 'TBD')) ? 'Stop Sharing' : 'Share my live location'}</button>
            </div>
            <div className="flex gap-2">
              <button onClick={async () => {
                // load live locations for this trip
                const tripKey = expandedTrip.dest + '_' + (expandedTrip.dates || 'TBD');
                const locs = [];
                    if (db) {
                    try {
                    const snap = await getDocs(collection(db, 'artifacts', appId, 'trips', tripKey, 'shared_locations'));
                    snap.forEach(d => { locs.push({ id: d.id, ...d.data() }); });
                    } catch(e) { console.warn('Could not fetch remote locations', e); }
                    }
                // local fallback
                try { const key = 'aether_shared_locations_' + tripKey; const stored = JSON.parse(localStorage.getItem(key) || '{}'); for (const k in stored) locs.push({ id: k, ...stored[k] }); } catch(e){}
                setLiveLocations(locs); setShowLiveModal(true);
              }} className="py-3 px-4 bg-white/10 rounded-xl text-blue-300">Show Live Locations</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={showLiveModal} onClose={() => setShowLiveModal(false)} title="Live Locations">
        <div className="space-y-4">
          {liveLocations.length === 0 && <div className="text-gray-400">No shared locations available.</div>}
          {liveLocations.map(l => (<div key={l.id} className={`${liquidCard} p-3`}><div className="flex justify-between items-center"><div><div className="font-bold text-white">{l.name || l.id}</div><div className="text-xs text-gray-400">Updated {new Date(l.updatedAt).toLocaleTimeString()}</div></div><div><button onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lng}`, '_blank')} className="px-3 py-2 bg-blue-600 rounded text-white">Directions</button></div></div></div>))}
        </div>
      </Modal>
    </div>
  );
};

// Minimal Itinerary, Voting and Budget views imported from original but trimmed for brevity
const ItineraryView = ({ user, setToast }) => {
  const [viewMode, setViewMode] = useState('manual'); // 'ai' | 'manual'
  const { currentTripId, setCurrentTripId } = useContext(TripContext);
  const [tripsList, setTripsList] = useState(() => {
    try { return JSON.parse(localStorage.getItem('aether_trips') || '[]'); } catch(e) { return []; }
  });
  const initialKey = (typeof currentTripId === 'string' && currentTripId) || (tripsList.length ? String(tripsList[0].id || (tripsList[0].dest + '_' + (tripsList[0].dates || 'TBD'))) : 'default');
  const [selectedTripKey, setSelectedTripKey] = useState(initialKey);
  const [items, setItems] = useState([]);
  const [reminders, setReminders] = useState(() => JSON.parse(localStorage.getItem('aether_itinerary_reminders_' + (initialKey || 'default')) || '[]'));

  const getItineraryKey = (tripKey) => 'itinerary_' + (tripKey || 'default');
  const getRemindersKey = (tripKey) => 'aether_itinerary_reminders_' + (tripKey || 'default');
  const loadItemsFor = (tripKey) => {
    try {
      const stored = JSON.parse(localStorage.getItem(getItineraryKey(tripKey)) || '[]');
      setItems((stored || []).sort((a,b) => (a.time || '').localeCompare(b.time || '')));
    } catch(e) { setItems([]); }
  };

  useEffect(() => { loadItemsFor(selectedTripKey); }, [selectedTripKey]);

  // sync selectedTripKey to global trip changes
  useEffect(() => {
    if (currentTripId && String(currentTripId) !== String(selectedTripKey)) {
      setSelectedTripKey(String(currentTripId));
      loadItemsFor(String(currentTripId));
    }
  }, [currentTripId]);

  // Basic scheduling for reminders (trip-scoped)
  const scheduleReminderFor = (rem) => {
    try {
      const key = getRemindersKey(selectedTripKey);
      const existing = JSON.parse(localStorage.getItem(key) || '[]');
      const next = existing.concat([rem]);
      localStorage.setItem(key, JSON.stringify(next));
      setReminders(next);
      window.dispatchEvent(new Event('remindersUpdated'));
      setToast('Reminder scheduled');
    } catch(e){ console.warn(e); setToast('Could not schedule reminder'); }
  };

  const saveItems = (newItems) => {
    try { localStorage.setItem(getItineraryKey(selectedTripKey), JSON.stringify(newItems)); setItems(newItems); } catch(e){ console.warn(e); }
  };

  const addOrUpdateItem = async (it) => {
    const now = Date.now();
    if (!it.id) it.id = 'local-' + now;
    const updated = items.filter(x => x.id !== it.id).concat([it]).sort((a,b) => (a.time||'').localeCompare(b.time||''));
    saveItems(updated);
    // try to sync to Firestore too if available (trip-scoped path)
    if (db && user) {
      try { await setDoc(doc(db, 'artifacts', appId, 'trips', selectedTripKey, 'itinerary', it.id), { ...it, tripKey: selectedTripKey, updatedAt: Date.now() }); } catch(e){ console.warn('Could not sync itinerary', e); }
    }
    setToast('Itinerary saved');
  };

  const deleteItem = async (id) => {
    const updated = items.filter(i => i.id !== id);
    saveItems(updated);
    if (db) { try { await deleteDoc(doc(db, 'artifacts', appId, 'trips', selectedTripKey, 'itinerary', id)); } catch(e){} }
    setToast('Removed from itinerary');
  };

  const setReminderForItem = (item) => {
    const minutes = parseInt(prompt('Remind me how many minutes before this activity? (e.g. 10)'), 10);
    const now = Date.now();
    let due = now + (isNaN(minutes) ? 10 : minutes) * 60000;
    try { const parsed = Date.parse(item.time); if (!isNaN(parsed)) due = parsed - (isNaN(minutes) ? 10 : minutes) * 60000; } catch(e){}
    const rem = { id: `it-${item.id}-${Date.now()}`, itemId: item.id, title: item.title, dueAt: due };
    try { const key = getRemindersKey(selectedTripKey); const stored = JSON.parse(localStorage.getItem(key) || '[]'); stored.push(rem); localStorage.setItem(key, JSON.stringify(stored)); setReminders(stored); window.dispatchEvent(new Event('remindersUpdated')); setToast('Reminder saved'); } catch (e) { console.warn(e); setToast('Could not save reminder'); }
  };

  const removeReminder = (id) => {
    const key = getRemindersKey(selectedTripKey);
    const stored = JSON.parse(localStorage.getItem(key) || '[]').filter(r => r.id !== id);
    localStorage.setItem(key, JSON.stringify(stored)); setReminders(stored); window.dispatchEvent(new Event('remindersUpdated')); setToast('Reminder removed');
  };

  // editor state
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ title: '', time: '', location: '', dates: '' });

  useEffect(() => {
    // if trips change, update list
    try {
      const storedTrips = JSON.parse(localStorage.getItem('aether_trips') || '[]');
      setTripsList(storedTrips);
      if (storedTrips.length && !selectedTripKey) {
        const firstKey = String(storedTrips[0].id || (storedTrips[0].dest + '_' + (storedTrips[0].dates || 'TBD')));
        setSelectedTripKey(firstKey);
        if (!currentTripId) setCurrentTripId(firstKey);
      }
    } catch(e){}
  }, []);

  // load reminders for selected trip whenever it changes
  useEffect(() => {
    try {
      const key = getRemindersKey(selectedTripKey);
      const stored = JSON.parse(localStorage.getItem(key) || '[]');
      setReminders(stored || []);
    } catch (e) { setReminders([]); }
  }, [selectedTripKey]);

  useEffect(() => {
    if (editing) {
      const it = items.find(i => i.id === editing);
      if (it) setForm({ title: it.title || '', time: it.time || '', location: it.location || '', dates: it.dates || '' });
    } else setForm({ title: '', time: '', location: '', dates: '' });
  }, [editing]);

  const startEdit = (id) => setEditing(id);
  const cancelEdit = () => { setEditing(null); setForm({ title:'', time:'', location:'', dates:'' }); };
  const saveForm = () => {
    if (!form.title) { setToast('Title required'); return; }
    const it = { id: editing || ('local-' + Date.now()), title: form.title, time: form.time, location: form.location, dates: form.dates };
    addOrUpdateItem(it); setEditing(null); setForm({ title:'', time:'', location:'', dates:'' });
  };

  return (
    <div className="space-y-6 pb-24 animate-fade-in">                                                                                                
      <div className="flex justify-between items-center mb-4">
        <div>
          <h2 className="text-3xl font-bold text-white tracking-tight">{(tripsList.find(t => String(t.id) === String(selectedTripKey))?.dest) || 'Itinerary'}</h2>
          <div className="text-sm text-gray-400">{(tripsList.find(t => String(t.id) === String(selectedTripKey))?.dates) || ''}</div>
        </div>
        <div className="flex items-center gap-3">
          <div className="px-3 py-1 rounded-full text-xs font-mono text-white" style={{background:'var(--trip-accent)'}}>Trip Context</div>
          <div className="bg-white/10 p-1 rounded-full">
            <button onClick={() => setViewMode('ai')} className={`px-3 py-2 text-sm ${viewMode === 'ai' ? 'bg-white text-black rounded' : 'text-gray-300'}`}>AI Plan</button>
            <button onClick={() => setViewMode('manual')} className={`px-3 py-2 text-sm ${viewMode === 'manual' ? 'bg-white text-black rounded' : 'text-gray-300'}`}>Manual</button>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="flex gap-2 items-center">
          <div className="text-sm text-gray-300">Trip: {(tripsList.find(t => String(t.id) === String(currentTripId || selectedTripKey))?.dest) || 'Default'}</div>
          <button onClick={() => { setEditing(null); setForm({ title:'', time:'', location:'', dates:'' }); }} className="py-2 px-3 bg-blue-600 rounded text-white">+ Add Item</button>
        </div>

        {/* editor */}
        <div className={`${liquidCard} p-4`}> 
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="Title" className={`${liquidInput} p-2`} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} />
            <input placeholder="Time (e.g. 09:00 or 2025-12-12T09:00)" className={`${liquidInput} p-2`} value={form.time} onChange={e=>setForm({...form,time:e.target.value})} />
            <input placeholder="Location" className={`${liquidInput} p-2`} value={form.location} onChange={e=>setForm({...form,location:e.target.value})} />
            <input placeholder="Dates or notes" className={`${liquidInput} p-2`} value={form.dates} onChange={e=>setForm({...form,dates:e.target.value})} />
          </div>
          <div className="mt-3 flex gap-2 justify-end"><button onClick={cancelEdit} className="py-2 px-3 bg-white/5 rounded text-white">Cancel</button><button onClick={saveForm} className="py-2 px-3 bg-green-600 rounded text-white">Save</button></div>
        </div>

        <div className="relative pl-4 space-y-8">
          <div className="absolute left-[27px] top-8 bottom-0 w-0.5 bg-gradient-to-b from-blue-500 via-purple-500 to-transparent opacity-30"></div>
          {items.map(item => (
            <div key={item.id} className="relative pl-10">
              <div className={`absolute left-4 top-6 w-6 h-6 rounded-full border-[3px] z-10 bg-gray-900 transition-colors ${item.completed ? 'border-emerald-500' : 'border-blue-500'}`} />
              <div className={`${liquidCard} p-5 group hover:bg-white/5 transition-colors`}>
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-blue-400 font-mono text-xs mb-1 block">{item.time}</span>
                    <h3 className="text-lg font-bold text-white">{item.title}</h3>
                    <p className="text-sm text-gray-400 flex items-center gap-1"><MapPin size={12}/> {item.location}</p>
                    {item.dates && <p className="text-xs text-gray-500 mt-1">{item.dates}</p>}
                  </div>
                  <div className="flex flex-col gap-2">
                    <button onClick={() => window.open(`https://www.google.com/maps/search/${item.location}`, '_blank')} className="p-2 bg-white/5 rounded-full text-gray-400 hover:text-white"><Navigation size={18}/></button>
                    <button onClick={() => setReminderForItem(item)} className="p-2 bg-white/5 rounded-full text-yellow-300 hover:text-yellow-400">🔔</button>
                    <div className="flex gap-2">
                      <button onClick={() => startEdit(item.id)} className={iconBtn} title="Edit"><PencilIcon size={16} /></button>
                      <button onClick={() => deleteItem(item.id)} className="p-2 bg-white/5 rounded-full text-gray-400 hover:text-red-400"><Trash2 size={18}/></button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
          {items.length === 0 && <div className="text-center text-gray-500 mt-10">No plans yet. Add itinerary items above.</div>}
        </div>

        <div className="mt-6">
          <h3 className="text-lg font-bold text-white">Reminders</h3>
          <div className="space-y-2 mt-3">
            {reminders.length === 0 && <div className="text-sm text-gray-500">No reminders scheduled.</div>}
            {reminders.map(r => (
              <div key={r.id} className={`${liquidCard} p-3 flex justify-between items-center`}>
                <div>
                  <div className="text-sm font-medium text-white">{r.title}</div>
                  <div className="text-xs text-gray-400">{new Date(r.dueAt).toLocaleString()}</div>
                </div>
                <div className="flex items-center gap-2"><button onClick={() => removeReminder(r.id)} className="p-2 bg-white/5 rounded-full text-red-400"><Trash2 size={16}/></button></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// PollsPreview component: shows collapsible list, create/edit/delete
function PollsPreview() {
  const { currentTripId } = useContext(TripContext);
  const tripKey_poll = String(currentTripId || 'global');
  const pollsKey = `aether_polls_${tripKey_poll}`;
  const [collapsed, setCollapsed] = useState(false);
  const [polls, setPolls] = useState(() => {
    try { return JSON.parse(localStorage.getItem(pollsKey) || '[]'); } catch(e){ return []; }
  });
  useEffect(() => { try { localStorage.setItem(pollsKey, JSON.stringify(polls)); } catch(e){} }, [polls, pollsKey]);

  const refresh = () => { try { setPolls(JSON.parse(localStorage.getItem(pollsKey) || '[]') || []); } catch(e){ setPolls([]); } };

  // reload polls when trip changes
  useEffect(() => { refresh(); }, [pollsKey]);

  // if per-trip polls are empty but legacy global polls exist, migrate them into this trip automatically
  useEffect(() => {
    try {
      const existing = JSON.parse(localStorage.getItem(pollsKey) || '[]') || [];
      if ((existing || []).length === 0) {
        const legacy = JSON.parse(localStorage.getItem('aether_polls') || 'null');
        if (legacy && Array.isArray(legacy) && legacy.length > 0) {
          localStorage.setItem(pollsKey, JSON.stringify(legacy));
          try { localStorage.removeItem('aether_polls'); } catch(e){}
          setPolls(legacy);
        }
      }
    } catch(e) { /* ignore */ }
  }, [pollsKey]);

  const createPoll = async () => {
    const name = prompt('Poll title (e.g. Where to eat?)');
    if (!name) return;
    const desc = prompt('Short description (optional)') || '';
    const p = { id: Date.now(), name, desc, voters: [] };
    const next = [p, ...(polls || [])];
    setPolls(next);
    try { localStorage.setItem(pollsKey, JSON.stringify(next)); } catch(e){}
  };

  const editPoll = (id) => {
    const p = polls.find(x => x.id === id);
    if (!p) return;
    const name = prompt('Edit poll title', p.name) || p.name;
    const desc = prompt('Edit description', p.desc || '') || p.desc;
    const next = polls.map(x => x.id === id ? { ...x, name, desc } : x);
    setPolls(next);
    try { localStorage.setItem(pollsKey, JSON.stringify(next)); } catch(e){}
  };

  const deletePoll = (id) => {
    if (!confirm('Delete this poll?')) return;
    const next = polls.filter(x => x.id !== id);
    setPolls(next);
    try { localStorage.setItem(pollsKey, JSON.stringify(next)); } catch(e){}
  };

  const toggleVote = (id) => {
    const uid = 'local-user';
    const next = polls.map(p => {
      if (p.id !== id) return p;
      const voters = new Set(p.voters || []);
      if (voters.has(uid)) voters.delete(uid); else voters.add(uid);
      return { ...p, voters: Array.from(voters) };
    });
    setPolls(next);
    try { localStorage.setItem(pollsKey, JSON.stringify(next)); } catch(e){}
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
    <div className="text-sm text-gray-300">Ongoing polls</div>
        <div className="flex items-center gap-2">
          <button onClick={() => { createPoll(); }} className="py-2 px-3 bg-blue-600 rounded-md text-white text-sm">+ New Poll</button>
          <button onClick={() => setCollapsed(prev => !prev)} className={mobileFriendlyToggle} aria-expanded={!collapsed} aria-label={collapsed ? 'Show more polls' : 'Show compact view'}>
            {collapsed ? 'More' : 'Compact'}
          </button>
        </div>
      </div>
      {collapsed ? (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {(polls || []).slice(0,3).map(p => (
            <div key={p.id} className="min-w-[180px] p-3 rounded-lg bg-white/5 flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-white">{p.name}</div>
                {p.desc && <div className="text-xs text-gray-400">{p.desc}</div>}
              </div>
              <div className="flex items-center gap-2">
                <button title="Toggle vote" onClick={() => toggleVote(p.id)} className="py-1 px-2 bg-white/5 rounded text-white text-xs">{(p.voters||[]).length}▸</button>
                <button title="Edit poll" onClick={() => editPoll(p.id)} className={iconBtn}><PencilIcon size={14} /></button>
              </div>
            </div>
          ))}
          {(polls||[]).length === 0 && <div className="text-xs text-gray-500">No active polls yet.</div>}
        </div>
      ) : (
        <div className="space-y-2">
          {(polls || []).map(p => (
            <div key={p.id} className="flex items-center justify-between p-2 rounded-lg bg-white/5">
              <div>
                <div className="text-sm font-medium text-white">{p.name}</div>
                {p.desc && <div className="text-xs text-gray-400">{p.desc}</div>}
              </div>
              <div className="flex items-center gap-2">
                <button title="Toggle vote" onClick={() => toggleVote(p.id)} className="py-1 px-2 bg-white/5 rounded text-white">{(p.voters||[]).length}▸</button>
                <button title="Edit poll" onClick={() => editPoll(p.id)} className={iconBtn}><PencilIcon size={14} /></button>
                <button title="Delete poll" onClick={() => deletePoll(p.id)} className="py-1 px-2 bg-white/5 rounded text-red-400"><Trash2 size={14}/></button>
              </div>
            </div>
          ))}
          {(polls||[]).length === 0 && <div className="text-xs text-gray-500">No active polls yet.</div>}
        </div>
      )}
    </div>
  );
}

// EmergencyContacts: simple per-trip and common emergency contact CRUD
function EmergencyContacts({ setToast }) {
  const { currentTripId } = useContext(TripContext);
  const [scope, setScope] = useState('this'); // 'this' | 'common'
  const keyThis = `aether_emergency_${String(currentTripId || 'global')}`;
  const keyCommon = 'aether_emergency_common';
  const [contacts, setContacts] = useState([]);

  const load = () => {
    try {
      const k = scope === 'this' ? keyThis : keyCommon;
      const arr = JSON.parse(localStorage.getItem(k) || '[]') || [];
      setContacts(arr);
    } catch(e) { setContacts([]); }
  };
  useEffect(() => { load(); }, [scope, currentTripId]);

  const save = (arr) => {
    try { const k = scope === 'this' ? keyThis : keyCommon; localStorage.setItem(k, JSON.stringify(arr)); setContacts(arr); if (setToast) setToast('Saved'); } catch(e) { if (setToast) setToast('Save failed'); }
  };

  const add = () => {
    const name = prompt('Contact name'); if (!name) return;
    const phone = prompt('Phone number (with country code)'); if (!phone) return;
    const next = [{ id: Date.now(), name, phone }, ...contacts];
    save(next);
  };
  const edit = (id) => {
    const c = contacts.find(x => x.id === id); if (!c) return;
    const name = prompt('Name', c.name) || c.name;
    const phone = prompt('Phone', c.phone) || c.phone;
    const next = contacts.map(x => x.id === id ? { ...x, name, phone } : x);
    save(next);
  };
  const remove = (id) => { if (!confirm('Delete contact?')) return; save(contacts.filter(x => x.id !== id)); };

  return (
    <div className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <div className="flex gap-2">
          <button onClick={() => setScope('this')} className={`px-3 py-1 rounded ${scope==='this' ? 'bg-white text-black' : 'bg-white/5 text-gray-300'}`}>This Trip</button>
          <button onClick={() => setScope('common')} className={`px-3 py-1 rounded ${scope==='common' ? 'bg-white text-black' : 'bg-white/5 text-gray-300'}`}>Common</button>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={add} className="py-1 px-3 bg-green-600 rounded text-white text-sm">+ Add Contact</button>
        </div>
      </div>
      <div className="space-y-2">
        {contacts.length === 0 && <div className="text-sm text-gray-500">No contacts saved for this scope.</div>}
        {contacts.map(c => (
          <div key={c.id} className={`${liquidCard} p-3 flex items-center justify-between`}> 
            <div>
              <div className="text-sm font-medium text-white">{c.name}</div>
              <div className="text-xs text-gray-400">{c.phone}</div>
            </div>
            <div className="flex items-center gap-2">
              <a href={`tel:${c.phone}`} className="py-1 px-2 bg-white/5 rounded text-white">Call</a>
              <button onClick={() => edit(c.id)} className={iconBtn}><PencilIcon size={14} /></button>
              <button onClick={() => remove(c.id)} className="py-1 px-2 bg-white/5 rounded text-red-400"><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const VotingView = ({ user, setToast }) => {
  const { currentTripId } = useContext(TripContext);
  const tripKey_vote = String(currentTripId || 'global');
  const pollsKeyLocal = `aether_polls_${tripKey_vote}`;
  const [items, setItems] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [description, setDescription] = useState('');

  // Voting: subscribe to Firestore when available, otherwise load from localStorage
  useEffect(() => {
    if (db && user) {
      try {
        const q = query(collection(db, 'artifacts', appId, 'trips', tripKey_vote, 'voting'));
        return onSnapshot(q, (snap) => setItems(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => (b.voters?.length || 0) - (a.voters?.length || 0))));
      } catch(e) { console.warn('Failed to subscribe to voting collection', e); }
    }
    // fallback to local polls per-trip
    let stored = JSON.parse(localStorage.getItem(pollsKeyLocal) || '[]');
    if ((!stored || stored.length === 0)) {
      try {
        const legacy = JSON.parse(localStorage.getItem('aether_polls') || 'null');
        if (legacy && Array.isArray(legacy) && legacy.length > 0) {
          localStorage.setItem(pollsKeyLocal, JSON.stringify(legacy));
          try { localStorage.removeItem('aether_polls'); } catch(e){}
          stored = legacy;
        }
      } catch(e){}
    }
    setItems(stored);
  }, [user, tripKey_vote, pollsKeyLocal]);

  const toggleVote = async (docId, currentVoters = []) => {
    const uid = user?.uid || 'local-user';
    if (db) {
      const ref = doc(db, 'artifacts', appId, 'trips', tripKey_vote, 'voting', docId);
      if (currentVoters.includes(uid)) {
        await updateDoc(ref, { voters: arrayRemove(uid) });
        setToast('Vote removed');
      } else {
        await updateDoc(ref, { voters: arrayUnion(uid) });
        setToast('Vote recorded');
      }
      return;
    }

    // local fallback
    const updated = items.map(it => {
      if (String(it.id) !== String(docId)) return it;
      const voters = new Set(it.voters || []);
      if (voters.has(uid)) voters.delete(uid);
      else voters.add(uid);
      return { ...it, voters: Array.from(voters) };
    });
    setItems(updated);
    try { localStorage.setItem(pollsKeyLocal, JSON.stringify(updated)); } catch(e) { console.warn(e); }
    setToast('Vote updated');
  };

  const addPlace = async () => {
    if (!searchTerm) return;
    if (db) {
      await addDoc(collection(db, 'artifacts', appId, 'trips', tripKey_vote, 'voting'), { name: searchTerm, desc: description, voters: [], type: 'Place', addedBy: user?.displayName || 'User', createdAt: serverTimestamp() });
      setSearchTerm(''); setDescription(''); setShowAdd(false); setToast('Poll created');
      return;
    }

    // local fallback
    const newPoll = { id: Date.now(), name: searchTerm, desc: description, voters: [], type: 'Place', addedBy: user?.displayName || 'User', createdAt: Date.now() };
    const updated = [newPoll, ...items];
    setItems(updated);
    try { localStorage.setItem(pollsKeyLocal, JSON.stringify(updated)); } catch(e) { console.warn(e); }
    setSearchTerm(''); setDescription(''); setShowAdd(false); setToast('Poll created');
  };

  return (
    <div className="space-y-6 pb-24 animate-fade-in">
      <div className="flex justify-between items-center">
        <h2 className="text-3xl font-bold text-white tracking-tight">Polls</h2>
        <button onClick={() => setShowAdd(true)} className={`${liquidBtn} px-4 py-2 bg-white text-black rounded-full font-bold text-sm`}>+ New Vote</button>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {items.map(item => {
          const hasVoted = item.voters?.includes(user?.uid);
          return (
            <div key={item.id} className={`${liquidCard} p-0 overflow-hidden`}>
              <div className="h-24 bg-gray-800 relative overflow-hidden flex items-end p-4">
                <div className="absolute inset-0 opacity-30 bg-[url('https://upload.wikimedia.org/wikipedia/commons/e/ec/World_map_blank_without_borders.svg')] bg-cover bg-center"></div>
                <div className="relative z-10">
                  <h3 className="text-xl font-bold text-white shadow-black drop-shadow-md leading-none">{item.name}</h3>
                  <p className="text-xs text-gray-300 mt-1 drop-shadow-md">{item.desc || 'No description provided'}</p>
                </div>
              </div>

              <div className="p-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-3xl font-bold text-white">{item.voters?.length || 0}</span>
                  <div className="flex flex-col">
                    <span className="text-xs text-gray-500 uppercase">Votes</span>
                    <span className="text-[10px] text-gray-600">Added by {item.addedBy}</span>
                  </div>
                </div>
                <button
                  onClick={() => toggleVote(item.id, item.voters)}
                  className={`px-6 py-3 rounded-xl font-bold transition-all ${hasVoted ? 'bg-green-500 text-white shadow-green-500/30' : 'bg-white/10 text-gray-400 hover:bg-white/20'}`}
                >
                  {hasVoted ? 'Voted' : 'Vote'}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <Modal isOpen={showAdd} onClose={() => setShowAdd(false)} title="Create Poll">
        <div className="space-y-4">
          <div className="relative">
            <Search className="absolute left-4 top-4 text-gray-400" size={20} />
            <input autoFocus placeholder="Location Name" className={`${liquidInput} w-full pl-12 p-4`} value={searchTerm} onChange={e => setSearchTerm(e.target.value)} />
          </div>
          <textarea placeholder="Why should we go here? (Optional)" className={`${liquidInput} w-full p-4 h-24 resize-none`} value={description} onChange={e => setDescription(e.target.value)} />
          <button onClick={addPlace} className="w-full py-4 bg-blue-600 rounded-2xl text-white font-bold">Start Poll</button>
        </div>
      </Modal>
    </div>
  );
};

// EmergencyMap component using Leaflet (mock search + markers + directions)
  const EmergencyMap = ({ setToast }) => {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const [markers, setMarkers] = useState([]);
  const [center, setCenter] = useState([20.5937, 78.9629]); // India center

  useEffect(() => {
    if (typeof window === 'undefined' || !window.L || !containerRef.current) return;
    const L = window.L;
    try {
      mapRef.current = L.map(containerRef.current, { center, zoom: 5, layers: [L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png')] });
    } catch (e) {
      console.warn('Leaflet init failed', e);
      return;
    }

    // try to use geolocation
    if (navigator && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(pos => {
        const c = [pos.coords.latitude, pos.coords.longitude];
        setCenter(c);
        try { mapRef.current.setView(c, 13); L.marker(c).addTo(mapRef.current).bindPopup('You are here'); } catch(e){}
      }, () => {});
    }

    return () => { try { mapRef.current.remove(); } catch (e) {} };
  }, []);

  const clearMarkers = () => {
    if (!mapRef.current) return;
    markers.forEach(m => { try { mapRef.current.removeLayer(m); } catch(e){} });
    setMarkers([]);
  };

  const mockSearch = (type) => {
    if (!mapRef.current) return;
    const L = window.L;
    clearMarkers();
    const osmtag = type === 'Hospital' ? 'hospital' : type === 'Police' ? 'police' : 'pharmacy';
    const radius = 5000; // meters
    const [lat, lon] = center;
    const newMarkers = [];
    // Use Google Places API if key available, otherwise fallback to Overpass
    if (GOOGLE_PLACES_KEY) {
      const placesUrl = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?key=${GOOGLE_PLACES_KEY}&location=${lat},${lon}&radius=${radius}&type=${osmtag.toLowerCase()}`;
      fetch(placesUrl).then(r => r.json()).then(data => {
        const elems = data && data.results ? data.results.slice(0, 30) : [];
        if (!elems || elems.length === 0) { setToast && setToast(`No ${type} found nearby`); return; }
        elems.forEach(el => {
          const latp = el.geometry && el.geometry.location && el.geometry.location.lat;
          const lonp = el.geometry && el.geometry.location && el.geometry.location.lng;
          const name = el.name || type;
          const marker = L.marker([latp, lonp]).addTo(mapRef.current);
          const phone = el.formatted_phone_number || (el.plus_code && el.plus_code.compound_code) || '';
          marker.bindPopup(`<div style="min-width:180px"><b>${name}</b><br/>${phone ? '📞 ' + phone + '<br/>' : ''}<a href=\"https://www.google.com/maps/dir/?api=1&destination=${latp},${lonp}\" target=\"_blank\">Directions</a></div>`);
          newMarkers.push(marker);
        });
        setMarkers(newMarkers);
        try { const group = L.featureGroup(newMarkers.concat([L.marker(center)])); mapRef.current.fitBounds(group.getBounds().pad(0.5)); } catch (e) {}
      }).catch(e => { console.warn('Places error', e); setToast && setToast('Search failed'); });
      return;
    }

    // Fallback to Overpass
    const query = `[out:json][timeout:25];(node(around:${radius},${lat},${lon})[amenity=${osmtag}];way(around:${radius},${lat},${lon})[amenity=${osmtag}];relation(around:${radius},${lat},${lon})[amenity=${osmtag}];);out center;`;
    const url = 'https://overpass-api.de/api/interpreter';
    fetch(url, { method: 'POST', body: query, headers: { 'Content-Type': 'text/plain' } }).then(r => r.json()).then(data => {
      if (!data || !data.elements) return;
      data.elements.slice(0, 30).forEach(el => {
        const latp = el.lat || (el.center && el.center.lat);
        const lonp = el.lon || (el.center && el.center.lon);
        if (!latp || !lonp) return;
        const name = (el.tags && (el.tags.name || el.tags['addr:street'])) || `${type}`;
        const marker = L.marker([latp, lonp]).addTo(mapRef.current);
        marker.bindPopup(`<div style="min-width:180px"><b>${name}</b><br/>${el.tags && el.tags.phone ? '📞 ' + el.tags.phone + '<br/>' : ''}<a href=\"https://www.google.com/maps/dir/?api=1&destination=${latp},${lonp}\" target=\"_blank\">Directions</a></div>`);
        newMarkers.push(marker);
      });
      if (newMarkers.length === 0) {
        setToast && setToast(`No ${type} found nearby`);
        return;
      }
      setMarkers(newMarkers);
      try { const group = L.featureGroup(newMarkers.concat([L.marker(center)])); mapRef.current.fitBounds(group.getBounds().pad(0.5)); } catch (e) {}
    }).catch(e => { console.warn('Overpass error', e); setToast && setToast('Search failed'); });
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-3">
        {['Hospital','Police','Pharmacy'].map(t => (
          <button key={t} onClick={() => mockSearch(t)} className="flex-1 py-3 rounded-xl text-sm font-bold bg-white/5 text-gray-200 hover:bg-white/10">{t}s</button>
        ))}
      </div>
      <div ref={containerRef} id="emergency-map" style={{ height: 420 }} className="w-full rounded-2xl overflow-hidden border border-white/10" />
    </div>
  );
};

const BudgetView = ({ user, setToast }) => {
  const { currentTripId } = useContext(TripContext);
  const tripKey = String(currentTripId || 'global');
  const budgetKey = `aether_budget_${tripKey}`;
  const groupExpensesKey = `aether_group_expenses_${tripKey}`;
  const [mode, setMode] = useState('group');
  const [amount, setAmount] = useState('');
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState('Food');
  const [editingExpense, setEditingExpense] = useState(null);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [newMember, setNewMember] = useState('');
  const [members, setMembers] = useState(() => JSON.parse(localStorage.getItem('aether_members') || '["You","Rahul","Priya","Amit"]'));
  const [selectedMembers, setSelectedMembers] = useState(members);
  const storedFriends = JSON.parse(localStorage.getItem('aether_friends') || '[]');
  const [groupLog, setGroupLog] = useState([]);
  const [personalLog, setPersonalLog] = useState(() => JSON.parse(localStorage.getItem(budgetKey) || '[]'));
  const [splitMode, setSplitMode] = useState('equal'); // 'equal' or 'custom'
  const [customSplits, setCustomSplits] = useState(() => {
    try {
      const m = JSON.parse(localStorage.getItem('aether_members') || '[]');
      const obj = {};
      (Array.isArray(m) ? m : []).forEach(n => { obj[n] = 0; });
      return obj;
    } catch(e) { return {}; }
  });

  useEffect(() => { try { localStorage.setItem(budgetKey, JSON.stringify(personalLog)); } catch(e){} }, [personalLog, budgetKey]);
  useEffect(() => { localStorage.setItem('aether_members', JSON.stringify(members)); }, [members]);
  useEffect(() => {
    // keep customSplits in sync if members change
    setCustomSplits(prev => {
      const next = { ...prev };
      members.forEach(m => { if (!(m in next)) next[m] = 0; });
      Object.keys(next).forEach(k => { if (!members.includes(k)) delete next[k]; });
      return next;
    });
  }, [members]);

  useEffect(() => {
    const tripPath = String(tripKey);
    if (db && user) {
      try {
        const q = query(collection(db, 'artifacts', appId, 'trips', tripPath, 'expenses'));
        return onSnapshot(q, (snap) => setGroupLog(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0))));
      } catch(e) { console.warn('Failed to subscribe to expenses', e); }
    }
    // fallback to local group expenses for this trip
    try {
      const stored = JSON.parse(localStorage.getItem(groupExpensesKey) || '[]');
      setGroupLog(stored);
    } catch (e) { console.warn('Failed to load group expenses', e); setGroupLog([]); }
  }, [user, tripKey, groupExpensesKey]);

  const handleAdd = async () => {
    if (!amount || !desc) return;
    // if editing, remove the previous record first
    if (editingExpense) {
      try {
        if (editingExpense.mode === 'personal') {
          const stored = JSON.parse(localStorage.getItem(budgetKey) || '[]').filter(x => String(x.id) !== String(editingExpense.id));
          localStorage.setItem(budgetKey, JSON.stringify(stored));
          setPersonalLog(stored);
        } else {
          const stored = JSON.parse(localStorage.getItem(groupExpensesKey) || '[]').filter(x => String(x.id) !== String(editingExpense.id));
          localStorage.setItem(groupExpensesKey, JSON.stringify(stored));
          setGroupLog(stored);
        }
        if (db) {
          try { await deleteDoc(doc(db, 'artifacts', appId, 'trips', tripKey, editingExpense.mode === 'personal' ? 'budget' : 'expenses', String(editingExpense.id))); } catch(e){}
        }
      } catch(e){ console.warn('Could not remove old expense during edit', e); }
      setEditingExpense(null);
    }
    const val = parseFloat(amount);
    if (mode === 'personal') {
      // use local transaction creator
      try {
        const { createLocalTransaction } = await import('./services/TripService');
        const next = createLocalTransaction({ desc, amount: val, category, date: new Date().toISOString() });
        if (next) setPersonalLog(next);
        setToast('Saved to wallet');
      } catch (e) {
        setPersonalLog([{ id: Date.now(), desc, amount: val, category, date: new Date().toISOString() }, ...personalLog]);
        setToast('Saved locally (fallback)');
      }
    } else {
      if (splitMode === 'custom') {
        // build custom splits from customSplits state for selectedMembers
        const splits = selectedMembers.map(m => ({ name: m, amount: parseFloat(customSplits[m] || 0) }));
        const sum = splits.reduce((acc, s) => acc + (s.amount || 0), 0);
        if (Math.abs(sum - val) > 0.01) { setToast('Custom split amounts do not add up to total'); return; }
        if (db) {
          await addDoc(collection(db, 'artifacts', appId, 'trips', tripKey, 'expenses'), { desc, amount: val, category, paidBy: user.displayName || 'You', splitDetails: splits, createdAt: serverTimestamp() });
        } else {
          try {
            const stored = JSON.parse(localStorage.getItem(groupExpensesKey) || '[]');
            const next = [{ id: Date.now(), desc, amount: val, category, paidBy: user?.displayName || 'You', splitDetails: splits, createdAt: Date.now() }, ...stored];
            localStorage.setItem(groupExpensesKey, JSON.stringify(next));
            setGroupLog(next);
          } catch (e) { console.warn('Failed to save group expense locally', e); }
        }
        setToast(`Saved custom split`);
      } else {
        const splitAmount = val / Math.max(1, selectedMembers.length);
        if (db) {
          await addDoc(collection(db, 'artifacts', appId, 'trips', tripKey, 'expenses'), { desc, amount: val, category, paidBy: user.displayName || 'You', splitBetween: selectedMembers, splitAmount, createdAt: serverTimestamp() });
        } else {
          // local fallback: persist to aether_group_expenses
          try {
            const stored = JSON.parse(localStorage.getItem(groupExpensesKey) || '[]');
            const next = [{ id: Date.now(), desc, amount: val, category, paidBy: user?.displayName || 'You', splitBetween: selectedMembers, splitAmount, createdAt: Date.now() }, ...stored];
            localStorage.setItem(groupExpensesKey, JSON.stringify(next));
            setGroupLog(next);
          } catch (e) { console.warn('Failed to save group expense locally', e); }
        }
        setToast(`Split ₹${val} among ${selectedMembers.length}`);
      }
    }
    setAmount(''); setDesc('');
    setEditingExpense(null);
  };

  const addMember = () => {
    const name = (newMember || '').trim();
    if (!name) { if (setToast) setToast('Enter a valid name'); return; }
    if (!members.includes(name)) {
      const next = [...members, name];
      setMembers(next);
      setSelectedMembers(prev => {
        try { return Array.isArray(prev) ? [...prev, name] : [name]; } catch (e) { return [name]; }
      });
      try { localStorage.setItem('aether_members', JSON.stringify(next)); } catch(e){}
      setNewMember('');
      if (setToast) setToast(`${name} added to group`);
    } else {
      setNewMember('');
      if (setToast) setToast(`${name} is already a member`);
    }
  };
  const removeMember = (m) => { setMembers(members.filter(mem => mem !== m)); setSelectedMembers(selectedMembers.filter(mem => mem !== m)); };
  const triggerGPay = (amt = 0) => {
    // Try UPI deep link (will open Google Pay or other UPI apps). Fallback to Google Pay web page.
    try {
      const prof = (() => { try { return JSON.parse(localStorage.getItem('aether_profile') || 'null'); } catch(e){ return null; } })();
      const pa = prof?.upi || 'example@upi';
      const upiLink = `upi://pay?pa=${encodeURIComponent(pa)}&pn=TripSplit&am=${encodeURIComponent(String(amt))}&cu=INR`;
      window.location.href = upiLink;
      setToast('Opening Google Pay...');
      setTimeout(() => { try { window.open('https://pay.google.com', '_blank'); } catch(e){} }, 800);
    } catch (e) {
      window.open('https://pay.google.com', '_blank');
    }
  };
  const toggleMember = (m) => { if (selectedMembers.includes(m)) setSelectedMembers(selectedMembers.filter(x => x !== m)); else setSelectedMembers([...selectedMembers, m]); };
  const total = (mode === 'personal' ? personalLog : groupLog).reduce((acc, curr) => acc + (curr.amount || 0), 0);

  return (
    <div className="space-y-6 pb-24 animate-fade-in">
      <div className={`${liquidCard} p-1 flex rounded-full relative mb-6`}><div className={`absolute top-1 bottom-1 w-1/2 bg-gray-700/50 rounded-full transition-all duration-300 ${mode === 'group' ? 'left-1' : 'left-[49%]'}`}></div><button onClick={() => setMode('group')} className={`relative z-10 flex-1 py-3 text-sm font-bold transition-colors ${mode === 'group' ? 'text-white' : 'text-gray-500'}`}>Group Split</button><button onClick={() => setMode('personal')} className={`relative z-10 flex-1 py-3 text-sm font-bold transition-colors ${mode === 'personal' ? 'text-white' : 'text-gray-500'}`}>My Wallet</button></div>

      <div className={`${liquidCard} p-6 relative overflow-hidden border-t border-white/20`}>
        <div className={`absolute -right-20 -top-20 w-64 h-64 rounded-full blur-3xl opacity-20 ${mode === 'group' ? 'bg-blue-500' : 'bg-emerald-500'} pointer-events-none z-0`}></div>
        <div className="flex justify-between items-start relative z-10">
          <div>
            <span className="text-xs text-gray-400 uppercase tracking-widest">{mode === 'group' ? 'Total Trip Cost' : 'My Spending'}</span>
            <h2 className="text-5xl font-bold text-white mt-2 tracking-tighter">₹{total.toLocaleString()}</h2>
          </div>
          {mode === 'group' && (
            <button type="button" onClick={() => { console.log('open members modal'); setShowMemberModal(true); }} className="p-2 bg-white/10 rounded-full text-blue-300 hover:bg-white/20 relative z-50 pointer-events-auto"><Users size={20} /></button>
          )}
        </div>
        {mode === 'group' && (<button onClick={() => triggerGPay(total)} className="mt-4 flex items-center gap-2 text-xs font-bold text-blue-400 bg-blue-500/10 px-3 py-2 rounded-full hover:bg-blue-500/20 transition-colors"><span>Settle Up (GPay/UPI)</span></button>)}
      </div>

      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-2"><input type="text" placeholder="Description" value={desc} onChange={e => setDesc(e.target.value)} className={`${liquidInput} flex-[2] p-4`} /><input type="number" placeholder="₹" value={amount} onChange={e => setAmount(e.target.value)} className={`${liquidInput} flex-1 p-4 text-center font-bold`} /></div>
        <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide">{['Food','Travel','Stay','Shopping','Misc'].map(c => (<button key={c} onClick={() => setCategory(c)} className={`px-4 py-2 rounded-xl text-sm font-medium transition-all border border-white/5 ${category === c ? 'bg-white text-black' : 'bg-white/5 text-gray-400'}`}>{c}</button>))}</div>
        {mode === 'group' && (
          <div className={`${liquidCard} p-3`}>
            <p className="text-xs text-gray-400 mb-2 ml-1">Split between:</p>
            <div className="flex flex-wrap gap-2 mb-3">
              {members.map(m => (
                <button key={m} onClick={() => toggleMember(m)} className={`px-3 py-1 rounded-full text-xs transition-all ${selectedMembers.includes(m) ? 'bg-blue-500 text-white' : 'bg-white/5 text-gray-500'}`}>{m}</button>
              ))}
            </div>
            <div className="flex items-center gap-4 text-sm text-gray-400 mb-2">
              <label className="flex items-center gap-2"><input type="radio" name="splitMode" checked={splitMode === 'equal'} onChange={() => setSplitMode('equal')} /> <span>Equal split</span></label>
              <label className="flex items-center gap-2"><input type="radio" name="splitMode" checked={splitMode === 'custom'} onChange={() => setSplitMode('custom')} /> <span>Custom split</span></label>
            </div>
            {splitMode === 'custom' && (
              <div className="grid grid-cols-1 gap-2">
                {selectedMembers.map(m => (
                  <div key={m} className="flex items-center gap-2">
                    <div className="text-xs text-gray-300 w-24">{m}</div>
                    <input type="number" className={`${liquidInput} p-2 flex-1`} value={customSplits[m] || ''} onChange={e => setCustomSplits(prev => ({ ...prev, [m]: parseFloat(e.target.value || 0) }))} />
                  </div>
                ))}
                <div className="text-xs text-gray-400">Total custom sum: ₹{Object.values(customSplits).reduce((s,v) => s + (parseFloat(v)||0), 0)}</div>
              </div>
            )}
          </div>
        )}
        <div className="flex gap-2">
          <button onClick={handleAdd} className="flex-1 py-4 bg-gradient-to-r from-blue-600 to-blue-500 rounded-2xl text-white font-bold shadow-lg hover:shadow-blue-500/20 transition-all active:scale-95">{editingExpense ? 'Save Changes' : 'Add Expense'}</button>
          {editingExpense && <button onClick={() => { setEditingExpense(null); setDesc(''); setAmount(''); setCategory('Food'); setSplitMode('equal'); setCustomSplits(prev => { const next = {...prev}; Object.keys(next).forEach(k=>next[k]=0); return next; }); setSelectedMembers(members); }} className="py-4 px-4 bg-white/5 rounded-2xl text-white">Cancel</button>}
        </div>
      </div>

      <div className="space-y-3">
        {(mode === 'personal' ? personalLog : groupLog).map(item => {
          return (
            <div key={item.id} className={`${liquidCard} p-4`}>
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-white`}>
                  {item.category === 'Food' ? <Utensils size={16}/> : item.category === 'Travel' ? <Plane size={16}/> : <CreditCard size={16}/>}
                </div>

                <div className="flex-1">
                  <p className="text-lg font-semibold text-white">{item.desc}</p>
                  <p className="text-sm text-gray-400">{mode === 'group' ? `Paid by: ${item.paidBy}` : new Date(item.date).toLocaleDateString()}</p>
                  {mode === 'group' && item.splitBetween && (
                    <p className="text-xs text-gray-400 mt-1">Split between: {Array.isArray(item.splitBetween) ? item.splitBetween.join(', ') : String(item.splitBetween)}</p>
                  )}
                  {mode === 'group' && item.splitDetails && (
                    <div className="text-xs text-gray-400 mt-1">
                      <div className="font-medium text-gray-200">Split details:</div>
                      <ul className="list-disc pl-5 mt-1">
                        {(item.splitDetails || []).map(s => (<li key={s.name} className="text-xs text-gray-300">{s.name}: ₹{Number(s.amount).toFixed(0)}</li>))}
                      </ul>
                    </div>
                  )}
                  {mode === 'group' && item.splitAmount && (
                    <p className="text-[10px] text-gray-500 mt-1">₹{item.splitAmount?.toFixed(0)} / person</p>
                  )}
                </div>

                <div className="flex flex-col items-end gap-2">
                  <p className="text-2xl font-extrabold text-white">₹{item.amount}</p>
                  {mode === 'group' && (
                    <div className="flex flex-col items-end gap-2">
                      <button onClick={() => {
                        // start edit
                        setEditingExpense({ id: item.id, mode: 'group' });
                        setDesc(item.desc || ''); setAmount(String(item.amount || '')); setCategory(item.category || 'Food');
                        if (item.splitDetails) {
                          setSplitMode('custom');
                          const next = {};
                          (item.splitDetails || []).forEach(s => next[s.name] = s.amount);
                          setCustomSplits(prev => ({ ...prev, ...next }));
                          setSelectedMembers((item.splitDetails || []).map(s => s.name));
                        } else if (item.splitBetween) {
                          setSplitMode('equal'); setSelectedMembers(item.splitBetween || []);
                        }
                      }} className={"mt-2 " + iconBtn} title="Edit"><PencilIcon size={14} /></button>
                      <button onClick={async () => {
                      if (!confirm('Delete this group expense?')) return;
                      try {
                        if (db) {
                          // try to remove from firestore if possible (needs doc id)
                          await deleteDoc(doc(db, 'artifacts', appId, 'trips', tripKey, 'expenses', String(item.id)));
                        } else {
                          const stored = JSON.parse(localStorage.getItem(groupExpensesKey) || '[]').filter(x => String(x.id) !== String(item.id));
                          localStorage.setItem(groupExpensesKey, JSON.stringify(stored));
                          setGroupLog(stored);
                        }
                        setToast('Expense removed');
                      } catch (e) { console.warn('Could not remove expense', e); setToast('Could not remove expense'); }
                    }} className="mt-2 p-2 bg-white/5 rounded-full text-red-400"><Trash2 size={14}/></button>
                    </div>
                  )}
                  {mode === 'personal' && (
                    <div className="flex flex-col items-end gap-2">
                      <button onClick={() => {
                        setEditingExpense({ id: item.id, mode: 'personal' });
                        setDesc(item.desc || ''); setAmount(String(item.amount || '')); setCategory(item.category || 'Food');
                      }} className={"mt-2 " + iconBtn} title="Edit"><PencilIcon size={14} /></button>
                      <button onClick={async () => {
                        if (!confirm('Delete this personal entry?')) return;
                        try {
                          // remove from local personal log
                          const stored = JSON.parse(localStorage.getItem(budgetKey) || '[]').filter(x => String(x.id) !== String(item.id));
                          localStorage.setItem(budgetKey, JSON.stringify(stored));
                          setPersonalLog(stored);
                          setToast('Entry removed');
                        } catch(e){ console.warn(e); setToast('Could not remove entry'); }
                      }} className="mt-2 p-2 bg-white/5 rounded-full text-red-400"><Trash2 size={14}/></button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <Modal isOpen={showMemberModal} onClose={() => setShowMemberModal(false)} title="Manage Group">
        <div className="flex gap-2 mb-4"><input placeholder="New Member Name" value={newMember} onChange={e => setNewMember(e.target.value)} className={`${liquidInput} flex-grow p-3`} /><button onClick={addMember} className="bg-blue-600 p-3 rounded-xl text-white"><Plus size={20}/></button></div>
        <div className="space-y-2">{members.map(m => (<div key={m} className="flex justify-between items-center p-3 bg-white/5 rounded-xl border border-white/5"><span className="text-white">{m}</span>{m !== 'You' && (<button onClick={() => removeMember(m)} className="text-red-400 hover:bg-red-400/10 p-1 rounded"><Trash2 size={16}/></button>)}</div>))}</div>
        <div className="mt-4">
          <h4 className="text-sm text-gray-400 mb-2">Add from Friends</h4>
          <div className="flex flex-wrap gap-2">
            {storedFriends.length === 0 ? (
              <div className="text-gray-500">No friends found.</div>
            ) : (
              storedFriends.map(f => (
                <button key={f} onClick={() => {
                  if (!members.includes(f)) {
                    const next = [...members, f];
                    setMembers(next);
                    setSelectedMembers(prev => Array.isArray(prev) ? [...prev, f] : [f]);
                    try { localStorage.setItem('aether_members', JSON.stringify(next)); } catch (e) {}
                  }
                }} className="px-3 py-1 rounded-full text-xs bg-white/5 text-gray-200">{f}</button>
              ))
            )}
          </div>
        </div>
      </Modal>
      {/* Floating portal button removed to avoid duplicate Users button; inline control retained */}
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState(null);
  const [tripSwitcherOpen, setTripSwitcherOpen] = useState(false);
  const [currentTripId, setCurrentTripId] = useState(() => {
    try {
      if (typeof window === 'undefined') return null;
      const saved = localStorage.getItem('aether_current_trip');
      if (saved) return saved;
      const trips = JSON.parse(localStorage.getItem('aether_trips') || '[]');
      if (Array.isArray(trips) && trips.length > 0) return String(trips[0].id || (trips[0].dest + '_' + (trips[0].dates || 'TBD')));
      return null;
    } catch (e) { return null; }
  });
  useEffect(() => { try { if (typeof window !== 'undefined') localStorage.setItem('aether_current_trip', String(currentTripId || '')); } catch(e){} }, [currentTripId]);
  useEffect(() => {
    try { window.dispatchEvent(new CustomEvent('trip:changed', { detail: { tripId: currentTripId } })); } catch(e){}
    // set CSS accent variable per trip
    try { const accent = currentTripId ? `hsl(${(String(currentTripId).length * 37) % 360} 70% 45%)` : 'hsl(220 12% 18%)'; document.documentElement.style.setProperty('--trip-accent', accent); } catch(e){}
  }, [currentTripId]);
  const [activeTab, setActiveTab] = useState('explore');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState({ msg: '', show: false });
  const [showNewTripGlobal, setShowNewTripGlobal] = useState(false);
  const [knownTrips, setKnownTrips] = useState(() => { try { return JSON.parse(localStorage.getItem('aether_trips') || '[]'); } catch(e){ return []; } });
  const [detectedGlobalKeys, setDetectedGlobalKeys] = useState([]);

  // detect legacy global keys that should be migrated
  useEffect(() => {
    try {
      const candidates = ['aether_polls','aether_docs','aether_budget','aether_group_expenses','aether_itinerary_reminders'];
      const found = candidates.filter(k => localStorage.getItem(k) !== null);
      setDetectedGlobalKeys(found);
      // if there is exactly one trip and there are global keys, auto-migrate into that trip
      const trips = JSON.parse(localStorage.getItem('aether_trips') || '[]');
      if (Array.isArray(trips) && trips.length === 1 && found.length > 0) {
        const tripKey = String(trips[0].id || (trips[0].dest + '_' + (trips[0].dates || 'TBD')));
        migrateGlobalToTrip(tripKey, found);
      }
    } catch(e) { console.warn('Migration detection failed', e); }
  }, []);

  const migrateGlobalToTrip = (tripKey, keysToMigrate) => {
    try {
      const k = tripKey || String(currentTripId || 'global');
      const mapping = {
        'aether_polls': `aether_polls_${k}`,
        'aether_docs': `vault_${k}`,
        'aether_budget': `aether_budget_${k}`,
        'aether_group_expenses': `aether_group_expenses_${k}`,
        'aether_itinerary_reminders': `aether_itinerary_reminders_${k}`
      };
      (keysToMigrate || Object.keys(mapping)).forEach(oldKey => {
        try {
          const value = localStorage.getItem(oldKey);
          if (value !== null) {
            const newKey = mapping[oldKey] || `${oldKey}_${k}`;
            localStorage.setItem(newKey, value);
            localStorage.removeItem(oldKey);
          }
        } catch(e) { console.warn('Could not migrate', oldKey, e); }
      });
      setDetectedGlobalKeys([]);
      setToast('Migration complete');
    } catch(e) { console.warn('Migration failed', e); setToast('Migration failed'); }
  };

  // create a new trip inline (used by TripSwitcher)
  const createTripInline = (trip) => {
    try {
      const trips = JSON.parse(localStorage.getItem('aether_trips') || '[]');
      const newTrip = { id: Date.now(), dest: trip.dest || 'New Trip', dates: trip.dates || 'TBD', end: trip.end || '', img: trip.img || 'from-indigo-500 to-purple-500', notes: trip.notes || '' };
      const next = [newTrip, ...trips];
      localStorage.setItem('aether_trips', JSON.stringify(next));
      setKnownTrips(next);
      try { setCurrentTripId(String(newTrip.id)); } catch(e){}
      setToast(`Created trip ${newTrip.dest}`);
      return newTrip;
    } catch(e) { console.warn('Could not create trip', e); setToast('Could not create trip'); }
    return null;
  };

  // keep knownTrips in sync when other components update localStorage
  useEffect(() => {
    const onStorage = () => { try { setKnownTrips(JSON.parse(localStorage.getItem('aether_trips') || '[]')); } catch(e){} };
    const onTripsUpdated = (e) => { try { setKnownTrips(JSON.parse(localStorage.getItem('aether_trips') || '[]')); } catch(e){} };
    window.addEventListener('storage', onStorage);
    window.addEventListener('trips:updated', onTripsUpdated);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('trips:updated', onTripsUpdated); };
  }, []);

  useEffect(() => {
    const init = async () => {
      if (!auth) return setLoading(false);
      if (typeof window !== 'undefined' && window.__initial_auth_token) await signInWithCustomToken(auth, window.__initial_auth_token);
      else await signInAnonymously(auth);
    };
    init();
    const metaViewport = document.createElement('meta'); metaViewport.name = 'viewport'; metaViewport.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no'; document.head.appendChild(metaViewport);
    const metaCapable = document.createElement('meta'); metaCapable.name = 'mobile-web-app-capable'; metaCapable.content = 'yes'; document.head.appendChild(metaCapable);
    if (auth) return onAuthStateChanged(auth, u => { setUser(u); setLoading(false); });
    setLoading(false);
  }, []);

  const triggerToast = (msg) => { setToast({ msg, show: true }); setTimeout(() => setToast({ msg: '', show: false }), 3000); };

  // Reminders scheduling: load reminders and schedule Notification/timeouts for due reminders
  useEffect(() => {
    const timeouts = [];
    const scheduleAll = () => {
      // clear old
      timeouts.forEach(t => clearTimeout(t));
      timeouts.length = 0;
      let reminders = [];
      try {
        // gather reminders across all trips (keys: aether_itinerary_reminders_<tripKey>)
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (!key) continue;
          if (key.startsWith('aether_itinerary_reminders_')) {
            try { const arr = JSON.parse(localStorage.getItem(key) || '[]'); if (Array.isArray(arr)) reminders = reminders.concat(arr); } catch (e) { /* ignore malformed */ }
          }
        }
      } catch (e) { reminders = []; }
      reminders.forEach(r => {
        const ms = r.dueAt - Date.now();
        if (ms <= 0) {
          // fire immediately
          try { if (Notification && Notification.permission === 'granted') new Notification(r.title || 'Reminder'); else triggerToast(r.title || 'Reminder'); } catch (e) { triggerToast(r.title || 'Reminder'); }
        } else {
          const id = setTimeout(() => {
            try { if (Notification && Notification.permission === 'granted') new Notification(r.title || 'Reminder'); else triggerToast(r.title || 'Reminder'); } catch (e) { triggerToast(r.title || 'Reminder'); }
          }, ms);
          timeouts.push(id);
        }
      });
    };
    // request notification permission once
    if (typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      try { Notification.requestPermission().then(() => {}); } catch(e){}
    }
    scheduleAll();
    const onUpdate = () => scheduleAll();
    window.addEventListener('remindersUpdated', onUpdate);
    return () => { timeouts.forEach(t => clearTimeout(t)); window.removeEventListener('remindersUpdated', onUpdate); };
  }, []);

  // Profile & Friends (localStorage + optional Firestore sync)
  const [profile, setProfile] = useState(() => JSON.parse(localStorage.getItem('aether_profile') || 'null'));
  const [showProfileSidebar, setShowProfileSidebar] = useState(false);
  const [showFriends, setShowFriends] = useState(false);
  const [friends, setFriends] = useState(() => JSON.parse(localStorage.getItem('aether_friends') || '[]'));
  const [friendRequests, setFriendRequests] = useState(() => JSON.parse(localStorage.getItem('aether_friend_requests') || '[]'));

  useEffect(() => { try { localStorage.setItem('aether_profile', JSON.stringify(profile)); } catch(e){} }, [profile]);
  useEffect(() => { try { localStorage.setItem('aether_friends', JSON.stringify(friends)); } catch(e){} }, [friends]);
  useEffect(() => { try { localStorage.setItem('aether_friend_requests', JSON.stringify(friendRequests)); } catch(e){} }, [friendRequests]);

  const saveProfile = (p) => { setProfile(p); setShowProfileSidebar(false); triggerToast('Profile saved'); };
  const sendFriendRequest = (to) => {
    const from = profile?.name || 'You';
    const req = { id: Date.now(), from, to, status: 'pending' };
    setFriendRequests(prev => [req, ...prev]);
    triggerToast('Friend request sent');
  };
  const acceptFriendRequest = (id) => {
    const req = friendRequests.find(r => r.id === id);
    if (!req) return; setFriends(prev => ([...prev, req.from])); setFriendRequests(prev => prev.filter(r => r.id !== id)); triggerToast('Friend added');
  };

  if (loading) return <div className="h-screen w-full bg-black flex items-center justify-center"><div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div></div>;

  return (
    <div className="min-h-screen bg-black text-slate-200 font-sans overflow-hidden relative selection:bg-blue-500/30">
      <div className="fixed inset-0 z-0 pointer-events-none"><div className="absolute top-[-20%] left-[-10%] w-[70%] h-[70%] bg-blue-900/20 rounded-full blur-[120px] animate-pulse duration-[5000ms]"></div><div className="absolute bottom-[-10%] right-[-20%] w-[60%] h-[60%] bg-purple-900/20 rounded-full blur-[120px] animate-pulse duration-[7000ms]"></div></div>
      <Toast msg={toast.msg} show={toast.show} />
      <TripContext.Provider value={{ currentTripId, setCurrentTripId }}>
        <ErrorBoundary>
          <main className="h-screen overflow-y-auto p-6 pr-6 lg:pr-[420px] pb-32 scroll-smooth relative z-10">
            <div className="flex items-center justify-between mb-6 gap-4">
              <div className="flex items-center gap-3">
                  <button onClick={() => setTripSwitcherOpen(true)} className="flex items-center gap-3 px-3 py-2 rounded-full bg-white/5">
                    <div className="text-sm text-white font-medium">{(knownTrips.find(t => String(t.id) === String(currentTripId))?.dest) || 'No Trip'}</div>
                    <div className="text-xs text-gray-400">{(knownTrips.find(t => String(t.id) === String(currentTripId))?.dates) || ''}</div>
                  </button>
                  
                </div>
              <div className="text-sm text-gray-400">Active: {currentTripId || 'None'}</div>
            </div>
            {activeTab === 'explore' && <ExploreView setToast={triggerToast} user={user} setActiveTab={setActiveTab} profile={profile} showNewTrip={showNewTripGlobal} setShowNewTrip={setShowNewTripGlobal} />}
            {activeTab === 'budget' && <BudgetView user={user} setToast={triggerToast} />}
            {activeTab === 'itinerary' && <ItineraryView user={user} setToast={triggerToast} />}
            {activeTab === 'voting' && <VotingView user={user} setToast={triggerToast} />}
            {activeTab === 'emergency' && (
                    <div className="space-y-6 pb-24 animate-fade-in">
                      <h2 className="text-3xl font-bold text-red-500 tracking-tight">Emergency</h2>
                      <EmergencyMap setToast={triggerToast} />
                          <EmergencyContacts setToast={triggerToast} />
                        <div className="grid grid-cols-2 gap-4">
                  {[{l:'Police', n:'100'},{l:'Ambulance', n:'102'},{l:'National', n:'112'},{l:'Women', n:'1091'}].map(s => (
                    <a key={s.n} href={`tel:${s.n}`} className={`${liquidCard} p-6 flex flex-col items-center justify-center hover:bg-red-500/10 transition-colors cursor-pointer z-50 relative`}>
                      <svg className="mb-2" width="24" height="24"><circle cx="12" cy="12" r="10" fill="#ef4444"/></svg>
                      <span className="text-2xl font-bold text-white">{s.n}</span>
                      <span className="text-xs text-red-300">{s.l}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </main>
          <TripSwitcher isOpen={tripSwitcherOpen} onClose={() => setTripSwitcherOpen(false)} trips={knownTrips} onSelect={(id) => { try { setCurrentTripId(String(id)); } catch(e){} }} onCreate={(t) => createTripInline(t)} />
        </ErrorBoundary>
      </TripContext.Provider>

      {/* Profile & Friends modals (global) */}
      <button onClick={() => setShowProfileSidebar(prev => !prev)} className="fixed top-6 right-6 z-50 p-2 rounded-full bg-gradient-to-tr from-indigo-500 via-purple-500 to-pink-500 shadow-lg">
        <div className="w-10 h-10 rounded-full bg-gray-900 flex items-center justify-center"><User size={18} className="text-white"/></div>
      </button>

      {/* Profile Sidebar */}
      <div className={`fixed top-0 right-0 z-[1000] h-full w-full md:w-[360px] bg-gray-900/95 backdrop-blur-lg border-l border-white/10 transform transition-transform pointer-events-auto ${showProfileSidebar ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="p-6 h-full flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-xl font-bold">Profile</h3>
            <button onClick={() => setShowProfileSidebar(false)} className="p-2 bg-white/5 rounded-full"><X size={16} /></button>
          </div>
          <div className="space-y-3 overflow-y-auto">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center overflow-hidden">
                {profile?.avatar ? <img src={profile.avatar} alt="avatar" className="w-full h-full object-cover" /> : <User size={28} />}
              </div>
              <div className="flex-1">
                <input placeholder="Name" className={`${liquidInput} w-full p-2`} value={profile?.name || ''} onChange={e => setProfile({ ...profile, name: e.target.value })} />
                <input placeholder="Contact" className={`${liquidInput} w-full p-2 mt-2`} value={profile?.contact || ''} onChange={e => setProfile({ ...profile, contact: e.target.value })} />
              </div>
            </div>

            <input placeholder="Avatar URL" className={`${liquidInput} w-full p-3`} value={profile?.avatar || ''} onChange={e => setProfile({ ...profile, avatar: e.target.value })} />
            <textarea placeholder="Travel Preferences (comma separated)" className={`${liquidInput} w-full p-3`} value={profile?.preferences || ''} onChange={e => setProfile({ ...profile, preferences: e.target.value })} />

            <div className="mt-4">
              <h4 className="text-sm text-gray-400 mb-2">Payment Methods</h4>
              <p className="text-xs text-gray-500 mb-2">Add default UPI ID or card for quick payments.</p>
              <input placeholder="Default UPI ID (example@upi)" className={`${liquidInput} w-full p-3`} value={profile?.upi || ''} onChange={e => setProfile({ ...profile, upi: e.target.value })} />
            </div>

            <div className="mt-4">
              <h4 className="text-sm text-gray-400 mb-2">Friends & Requests</h4>
              <div className="space-y-2">
                <div className="flex gap-2"><input placeholder="Friend name or email" className={`${liquidInput} flex-1 p-3`} id="friendToSidebar" /><button onClick={() => { const to = document.getElementById('friendToSidebar').value; if (to) sendFriendRequest(to); }} className="py-2 px-3 bg-blue-600 rounded text-white">Send</button></div>
                <div className="space-y-2 mt-2">{friendRequests.map(r => (<div key={r.id} className={`${liquidCard} p-3 flex justify-between items-center`}><div><div className="font-bold text-white">{r.from}</div><div className="text-xs text-gray-400">Requested to {r.to}</div></div><div className="flex gap-2"><button onClick={() => acceptFriendRequest(r.id)} className="py-2 px-3 bg-green-600 rounded text-white">Accept</button><button onClick={() => setFriendRequests(prev => prev.filter(x => x.id !== r.id))} className="py-2 px-3 bg-red-600 rounded text-white">Decline</button></div></div>))}</div>
                <div className="mt-3 space-y-2">{friends.length === 0 && <div className="text-gray-500">No friends yet.</div>}{friends.map(f => (<div key={f} className={`${liquidCard} p-3 flex items-center justify-between`}><div className="flex items-center gap-3"><div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-white">{f[0]}</div><div><div className="font-medium text-white">{f}</div></div></div><div><button onClick={() => setFriends(prev => prev.filter(x => x !== f))} className="py-2 px-3 bg-red-600 rounded text-white">Remove</button></div></div>))}</div>
              </div>
            </div>

            <div className="mt-6 flex gap-2">
              <button onClick={() => saveProfile(profile || {})} className="flex-1 py-3 bg-blue-600 rounded-xl text-white">Save</button>
              <button onClick={() => setShowProfileSidebar(false)} className="flex-1 py-3 bg-white/5 rounded-xl text-white">Close</button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom tab bar */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-3xl bg-black/70 backdrop-blur rounded-3xl p-3 flex items-center justify-between border border-white/5">
        <div className="flex items-center gap-2">
          <button onClick={() => setActiveTab('explore')} className={`p-2 transition-all ${activeTab === 'explore' ? activeTabColor : 'text-gray-500'}`}><Users/></button>
          <button onClick={() => setActiveTab('itinerary')} className={`p-2 transition-all ${activeTab === 'itinerary' ? activeTabColor : 'text-gray-500'}`}><Calendar/></button>
        </div>
        <button onClick={() => setShowNewTripGlobal(true)} className="p-4 rounded-full bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-lg -translate-y-3 transform"><Plus size={20} /></button>
        <div className="flex items-center gap-2">
          <button onClick={() => setActiveTab('budget')} className={`p-2 transition-all ${activeTab === 'budget' ? activeTabColor : 'text-gray-500'}`}><Wallet/></button>
          <button onClick={() => setActiveTab('emergency')} className={`p-2 transition-all ${activeTab === 'emergency' ? activeTabColor : 'text-gray-500'}`}><Phone/></button>
        </div>
      </div>

      <div className="fixed bottom-8 left-6 right-6 z-50">
        <nav className={`${liquidCard} px-4 py-4 flex justify-between items-center bg-gray-900/60 shadow-2xl backdrop-blur-3xl`}>
          <button onClick={() => setActiveTab('explore')} className={`p-2 transition-all duration-500 ${activeTab === 'explore' ? activeTabColor : 'text-gray-500'}`}><HomeIcon/></button>
          <button onClick={() => setActiveTab('itinerary')} className={`p-2 transition-all duration-500 ${activeTab === 'itinerary' ? activeTabColor : 'text-gray-500'}`}><Calendar/></button>
          <button onClick={() => { setActiveTab('explore'); setShowNewTripGlobal(true); }} className="mx-2 -mt-10 w-16 h-16 rounded-full flex items-center justify-center shadow-lg bg-gradient-to-tr from-blue-600 to-purple-600 text-white hover:scale-105 transition-transform border-4 border-black"><Plus size={28} /></button>
          <button onClick={() => setActiveTab('budget')} className={`p-2 transition-all duration-500 ${activeTab === 'budget' ? activeTabColor : 'text-gray-500'}`}><Wallet/></button>
          <button onClick={() => setActiveTab('emergency')} className={`p-2 transition-all duration-500 ${activeTab === 'emergency' ? activeTabColor : 'text-gray-500'}`}><Phone/></button>
        </nav>
      </div>
    </div>
  );
}

// Trip Switcher: full-screen modal to pick/create trips
const TripSwitcher = ({ isOpen, onClose, trips = [], onSelect, onCreate }) => {
  const [filter, setFilter] = useState('active');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [dest, setDest] = useState('');
  const [dates, setDates] = useState('');

  const filtered = (trips || []).filter(t => (t.dest || '').toLowerCase().includes(query.toLowerCase()));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Switch Trip">
      <div className="space-y-4">
        <div className="flex gap-2"><input placeholder="Search trips" value={query} onChange={e=>setQuery(e.target.value)} className={`${liquidInput} p-3 flex-1`} /><div className="flex gap-1"><button onClick={()=>setFilter('active')} className={`px-3 py-2 rounded ${filter==='active'?'bg-blue-600 text-white':'bg-white/5 text-gray-300'}`}>Active</button><button onClick={()=>setFilter('upcoming')} className={`px-3 py-2 rounded ${filter==='upcoming'?'bg-blue-600 text-white':'bg-white/5 text-gray-300'}`}>Upcoming</button><button onClick={()=>setFilter('past')} className={`px-3 py-2 rounded ${filter==='past'?'bg-blue-600 text-white':'bg-white/5 text-gray-300'}`}>Past</button></div></div>
        <div className="grid grid-cols-1 gap-3 max-h-[60vh] overflow-y-auto">
          {filtered.map(t => (
            <div key={t.id} className={`${liquidCard} p-4 flex items-center justify-between`}>
              <div>
                <div className="font-bold text-white">{t.dest}</div>
                <div className="text-xs text-gray-400">{t.dates}</div>
              </div>
              <div className="flex gap-2">
                <button onClick={()=>{ onSelect(String(t.id)); onClose(); }} className="px-3 py-2 bg-blue-600 rounded text-white">Select</button>
              </div>
            </div>
          ))}
        </div>
        <div className="pt-2">
          {creating ? (
            <div className="space-y-2">
              <input placeholder="Destination" value={dest} onChange={e=>setDest(e.target.value)} className={`${liquidInput} p-3 w-full`} />
              <input placeholder="Dates" value={dates} onChange={e=>setDates(e.target.value)} className={`${liquidInput} p-3 w-full`} />
              <div className="flex gap-2"><button onClick={async ()=>{ const nt = onCreate({ dest, dates }); if (nt) { onSelect(String(nt.id)); onClose(); } }} className="px-4 py-2 bg-green-600 rounded text-white">Create Trip</button><button onClick={()=>setCreating(false)} className="px-4 py-2 bg-white/5 rounded text-white">Cancel</button></div>
            </div>
          ) : (
            <div className="flex justify-end"><button onClick={()=>setCreating(true)} className="px-4 py-3 rounded-full bg-gradient-to-r from-purple-600 to-blue-600 text-white font-bold">+ Create Trip</button></div>
          )}
        </div>
      </div>
    </Modal>
  );
};

// Small helper icons not imported earlier
function HomeIcon() { return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 9.5L12 3l9 6.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1V9.5z" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>; }
