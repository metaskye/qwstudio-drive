import React, { useState, useEffect } from 'react';
import { supabase } from './supabaseClient';
import { Folder, Image as ImageIcon, Film, Music, FileText, Plus, X, Lock, Download, LogOut } from 'lucide-react';

export default function App() {
  // --- AUTH STATE ---
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [authError, setAuthError] = useState('');

  // --- APP STATE ---
  const [activeTab, setActiveTab] = useState('photo-drop');
  const [files, setFiles] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);

  // --- AUTH LOGIC ---
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    
    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setAuthError('Account created! You are now logged in.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (error) {
      setAuthError(error.message);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  // --- THE FETCH LOGIC ---
  useEffect(() => {
    if (session) {
      fetchVaultFiles(activeTab);
      setSelectedFile(null);
    }
  }, [session, activeTab]);

  const fetchVaultFiles = async (tabToFetch) => {
    const { data, error } = await supabase.storage.from(tabToFetch).list();
    if (error) {
      console.error('Error fetching files:', error);
    } else {
      const cleanData = data.filter(file => file.name !== '.emptyFolderPlaceholder');
      cleanData.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      setFiles(cleanData);
    }
  };

  // --- THE AUTO-ROUTER LOGIC ---
  const getTargetBucket = (file) => {
    if (file.type.startsWith('image/')) return 'photo-drop';
    if (file.type.startsWith('video/')) return 'video-drop';
    if (file.type.startsWith('audio/')) return 'audio-drop';
    return 'doc-drop';
  };

  // --- THE UPLOAD LOGIC ---
  const handleUploadSubmit = async () => {
    if (!uploadFile) return;
    setIsUploading(true);
    setStatusMessage('Encrypting & Uploading...');

    const fileExt = uploadFile.name.split('.').pop().toLowerCase();
    const randomString = Math.random().toString(36).substring(2, 9);
    const uniqueFileName = `${Date.now()}-${randomString}.${fileExt}`;
    const targetBucket = getTargetBucket(uploadFile);

    try {
      const { error } = await supabase.storage
        .from(targetBucket)
        .upload(uniqueFileName, uploadFile, { upsert: false });

      if (error) throw error;

      setStatusMessage('Upload Complete!');
      setUploadFile(null);
      
      setActiveTab(targetBucket); 
      await fetchVaultFiles(targetBucket);
      
      setTimeout(() => {
        setIsUploading(false);
        setStatusMessage('');
      }, 1500);

    } catch (error) {
      setStatusMessage(`Error: ${error.message}`);
    }
  };

  const getFileUrl = (fileName) => {
    const { data } = supabase.storage.from(activeTab).getPublicUrl(fileName);
    return data.publicUrl;
  };

  // --- RENDER: LOGIN/SIGNUP SCREEN ---
  if (!session) {
    return (
      <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center p-4 font-mono">
        <div className="max-w-sm w-full bg-black border border-zinc-800 p-8 space-y-6">
          <div className="flex justify-center"><Lock className="text-zinc-500 w-8 h-8" /></div>
          <div className="text-center space-y-2">
            <h1 className="text-xl font-bold tracking-widest text-zinc-100 uppercase">Quantum Vault</h1>
            <p className="text-xs text-zinc-500">Secure access required.</p>
          </div>
          
          <form onSubmit={handleAuth} className="space-y-4">
            <input 
              type="email" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="EMAIL ADDRESS"
              required
              className="w-full bg-zinc-900 border border-zinc-700 text-zinc-100 px-4 py-3 text-center tracking-widest focus:outline-none focus:border-zinc-400 text-sm"
            />
            <input 
              type="password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="PASSWORD"
              required
              className="w-full bg-zinc-900 border border-zinc-700 text-zinc-100 px-4 py-3 text-center tracking-widest focus:outline-none focus:border-zinc-400 text-sm"
            />
            
            {authError && <p className="text-red-400 text-xs text-center">{authError}</p>}
            
            <button type="submit" className="w-full bg-zinc-100 text-black font-bold py-3 hover:bg-white transition-colors">
              {isSignUp ? 'CREATE ACCOUNT' : 'ENTER DRIVE'}
            </button>
          </form>

          <div className="text-center mt-4">
            <button onClick={() => {setIsSignUp(!isSignUp); setAuthError('');}} className="text-xs text-zinc-500 hover:text-white transition-colors border-b border-transparent hover:border-white pb-1">
              {isSignUp ? 'Already have an account? Log in.' : 'Need access? Sign up here.'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- RENDER: THE DASHBOARD ---
  return (
    <div className="flex h-screen bg-zinc-950 text-zinc-100 font-sans overflow-hidden">
      
      {/* SIDEBAR */}
      <div className="w-64 border-r border-zinc-800 bg-black flex flex-col flex-shrink-0">
        <div className="p-6 flex flex-col h-full">
          <h1 className="text-lg font-bold tracking-wider uppercase mb-8">QW Studio Drive</h1>
          
          <button onClick={() => setIsUploading(true)} className="w-full flex items-center justify-center space-x-2 bg-white text-black py-3 rounded-lg font-medium hover:bg-zinc-200 transition-colors mb-8">
            <Plus className="w-5 h-5" />
            <span>New Upload</span>
          </button>

          <div className="space-y-2 text-sm font-medium flex-1">
            <button onClick={() => setActiveTab('photo-drop')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-colors ${activeTab === 'photo-drop' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900'}`}>
              <ImageIcon className="w-5 h-5" /> <span>Photos</span>
            </button>
            <button onClick={() => setActiveTab('video-drop')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-colors ${activeTab === 'video-drop' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900'}`}>
              <Film className="w-5 h-5" /> <span>Videos</span>
            </button>
            <button onClick={() => setActiveTab('audio-drop')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-colors ${activeTab === 'audio-drop' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900'}`}>
              <Music className="w-5 h-5" /> <span>Audio</span>
            </button>
            <button onClick={() => setActiveTab('doc-drop')} className={`w-full flex items-center space-x-3 px-4 py-2 rounded-lg transition-colors ${activeTab === 'doc-drop' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-900'}`}>
              <FileText className="w-5 h-5" /> <span>Documents</span>
            </button>
          </div>

          <div className="mt-auto border-t border-zinc-800 pt-4">
            <p className="text-xs text-zinc-600 truncate mb-4 px-2">{session.user.email}</p>
            <button onClick={handleLogout} className="w-full flex items-center space-x-3 px-4 py-2 rounded-lg text-sm font-medium text-red-400 hover:bg-zinc-900 transition-colors">
              <LogOut className="w-5 h-5" /> <span>Disconnect</span>
            </button>
          </div>
        </div>
      </div>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* THE FILE GRID */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="p-8 border-b border-zinc-800 flex justify-between items-center flex-shrink-0">
            <h2 className="text-2xl font-semibold capitalize">
              {activeTab === 'doc-drop' ? 'Documents' : activeTab.replace('-drop', 's')}
            </h2>
            <span className="text-sm text-zinc-500">{files.length} items</span>
          </div>

          <div className="flex-1 overflow-y-auto p-8">
            {files.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-zinc-600">
                <Folder className="w-16 h-16 mb-4 opacity-50" />
                <p>This vault is currently empty.</p>
              </div>
            ) : (
              <div className={`grid gap-6 ${selectedFile ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 md:grid-cols-4 lg:grid-cols-5'}`}>
                {files.map((file) => (
                  <div key={file.id} onClick={() => setSelectedFile(file)} className={`group border rounded-xl p-4 transition-colors cursor-pointer flex flex-col ${selectedFile?.name === file.name ? 'bg-zinc-800 border-zinc-400' : 'bg-zinc-900 border-zinc-800 hover:border-zinc-500'}`}>
                    <div className="h-24 flex items-center justify-center text-zinc-700 group-hover:text-zinc-400 transition-colors overflow-hidden rounded-lg bg-black/50">
                      {activeTab === 'photo-drop' ? (
                         <img src={getFileUrl(file.name)} alt={file.name} className="object-cover w-full h-full opacity-70 group-hover:opacity-100 transition-opacity" />
                      ) : (
                        <>
                          {activeTab === 'video-drop' && <Film className="w-10 h-10" />}
                          {activeTab === 'audio-drop' && <Music className="w-10 h-10" />}
                          {activeTab === 'doc-drop' && <FileText className="w-10 h-10" />}
                        </>
                      )}
                    </div>
                    <div className="mt-4 truncate text-sm font-medium">{file.name}</div>
                    <div className="text-xs text-zinc-500 mt-1">{(file.metadata.size / 1024 / 1024).toFixed(2)} MB</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* THE PREVIEW PANEL */}
        {selectedFile && (
          <div className="w-96 border-l border-zinc-800 bg-zinc-900/50 flex flex-col flex-shrink-0">
            <div className="p-4 border-b border-zinc-800 flex justify-between items-center bg-black/20">
              <h3 className="font-semibold truncate pr-4 text-sm text-zinc-300">File Preview</h3>
              <button onClick={() => setSelectedFile(null)} className="text-zinc-500 hover:text-white p-1 rounded-md hover:bg-zinc-800 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6 flex flex-col">
              <div className="bg-black rounded-lg overflow-hidden border border-zinc-800 flex items-center justify-center mb-6 min-h-[250px]">
                {activeTab === 'photo-drop' && <img src={getFileUrl(selectedFile.name)} alt={selectedFile.name} className="max-w-full h-auto object-contain" />}
                {activeTab === 'video-drop' && <video src={getFileUrl(selectedFile.name)} controls className="w-full h-auto" />}
                {activeTab === 'audio-drop' && <audio src={getFileUrl(selectedFile.name)} controls className="w-full mt-4" />}
                {activeTab === 'doc-drop' && <div className="flex flex-col items-center text-zinc-500 py-12"><FileText className="w-16 h-16 mb-2 opacity-50" /><p className="text-xs">Preview unavailable for docs</p></div>}
              </div>

              <div className="space-y-4">
                <div><p className="text-xs text-zinc-500 uppercase tracking-wider mb-1">Filename</p><p className="text-sm font-medium break-all">{selectedFile.name}</p></div>
                <div><p className="text-xs text-zinc-500 uppercase tracking-wider mb-1">Size</p><p className="text-sm">{(selectedFile.metadata.size / 1024 / 1024).toFixed(2)} MB</p></div>
                <div><p className="text-xs text-zinc-500 uppercase tracking-wider mb-1">Uploaded</p><p className="text-sm">{new Date(selectedFile.created_at).toLocaleString()}</p></div>
                <div className="pt-6 mt-auto">
                  <a href={getFileUrl(selectedFile.name)} download={selectedFile.name} target="_blank" rel="noreferrer" className="w-full flex items-center justify-center space-x-2 bg-zinc-100 text-black py-3 rounded-lg font-bold hover:bg-white transition-colors">
                    <Download className="w-5 h-5" /> <span>Download File</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* UPLOAD MODAL */}
      {isUploading && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 border border-zinc-700 w-full max-w-md rounded-2xl p-6 shadow-2xl">
            <div className="flex justify-between items-center mb-6">
              <h3 className="font-bold text-lg">Secure Upload</h3>
              <button onClick={() => setIsUploading(false)} className="text-zinc-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-zinc-500 mb-4">Files are automatically sorted into the correct vault.</p>
            <input type="file" onChange={(e) => setUploadFile(e.target.files[0])} className="w-full text-sm text-zinc-400 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-zinc-800 file:text-white hover:file:bg-zinc-700 mb-6" />
            <button onClick={handleUploadSubmit} className="w-full bg-white text-black font-bold py-3 rounded-lg hover:bg-zinc-200 transition-colors">
              {statusMessage || 'Confirm Upload'}
            </button>
          </div>
        </div>
      )}

    </div>
  );
}